const CACHE_VERSION = 'v2.10';
const SHELL_CACHE = `bridgeonnet-shell-${CACHE_VERSION}`;
const ASSETS_CACHE = `bridgeonnet-assets-${CACHE_VERSION}`;
const FONTS_CACHE = `bridgeonnet-fonts-${CACHE_VERSION}`;
const VALID_CACHES = new Set([SHELL_CACHE, ASSETS_CACHE, FONTS_CACHE]);

const PRECACHE_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192.svg'
];

// Explicit cache-control TTLs (ms) when origin omits or has permissive headers
const ASSET_DEFAULT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const FONT_DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const SHELL_DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const TIMESTAMP_HEADER = 'x-sw-cached-at';

// Live Firebase RTDB, Auth, and Google API hosts must never be served from SW cache
const BYPASS_HOSTS = [
  'firebaseio.com',
  'firebasedatabase.app',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'www.googleapis.com'
];

function parseCacheControl(headerVal) {
  const directives = {};
  if (!headerVal) return directives;
  headerVal
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .forEach((part) => {
      const [key, val] = part.split('=');
      directives[key.trim()] = val !== undefined ? val.trim() : true;
    });
  return directives;
}

function shouldBypassRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (BYPASS_HOSTS.some((h) => url.hostname.endsWith(h))) return true;
  if (url.pathname === '/sw.js') return true;

  const reqCC = parseCacheControl(request.headers.get('cache-control'));
  if (reqCC['no-store']) return true;
  return false;
}

function isResponseCacheable(response) {
  if (!response || !response.ok) return false;
  if (response.type !== 'basic' && response.type !== 'cors') return false;
  const resCC = parseCacheControl(response.headers.get('cache-control'));
  if (resCC['no-store']) return false;
  return true;
}

async function stampAndPut(cacheName, cacheKey, response) {
  if (!isResponseCacheable(response)) return;
  const headers = new Headers(response.headers);
  headers.set(TIMESTAMP_HEADER, String(Date.now()));
  const body = await response.clone().arrayBuffer();
  const stamped = new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
  const cache = await caches.open(cacheName);
  await cache.put(cacheKey, stamped);
}

function isEntryFresh(cachedResponse, fallbackMaxAgeMs) {
  if (!cachedResponse) return false;
  const resCC = parseCacheControl(cachedResponse.headers.get('cache-control'));
  if (resCC['no-cache'] || resCC['must-revalidate']) {
    // Allow offline fallback, but consider stale when online
    return false;
  }
  const maxAgeSec = resCC['max-age'] !== undefined ? Number(resCC['max-age']) : NaN;
  const effectiveMaxAgeMs = Number.isFinite(maxAgeSec) ? maxAgeSec * 1000 : fallbackMaxAgeMs;
  if (effectiveMaxAgeMs <= 0) return false;

  const cachedAt = Number(cachedResponse.headers.get(TIMESTAMP_HEADER));
  if (!Number.isFinite(cachedAt)) return true;
  return Date.now() - cachedAt < effectiveMaxAgeMs;
}

async function networkFirstNavigation(request) {
  try {
    const networkResponse = await fetch(request, { cache: 'no-cache' });
    if (isResponseCacheable(networkResponse)) {
      await stampAndPut(SHELL_CACHE, '/index.html', networkResponse);
    }
    return networkResponse;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    const cachedShell = (await cache.match('/index.html')) || (await cache.match('/'));
    if (cachedShell) return cachedShell;
    return new Response('Offline — please reconnect to load Grand Slam Bridge.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }
}

async function cacheFirstWithControl(request, cacheName, maxAgeMs) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached && isEntryFresh(cached, maxAgeMs)) {
    return cached;
  }

  try {
    const networkResponse = await fetch(request);
    if (isResponseCacheable(networkResponse)) {
      await stampAndPut(cacheName, request, networkResponse);
    }
    return networkResponse;
  } catch {
    if (cached) return cached;
    throw new Error('Asset unavailable offline');
  }
}

async function staleWhileRevalidate(request, cacheName, maxAgeMs) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then(async (networkResponse) => {
      if (isResponseCacheable(networkResponse)) {
        await stampAndPut(cacheName, request, networkResponse);
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cached && isEntryFresh(cached, maxAgeMs)) {
    return cached;
  }

  if (cached) {
    // Return stale immediately while revalidating in background
    networkPromise.catch(() => {});
    return cached;
  }

  const net = await networkPromise;
  if (net) return net;
  return new Response('', { status: 504 });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async () => {
      await Promise.all(
        PRECACHE_SHELL.map(async (url) => {
          try {
            const resp = await fetch(url, { cache: 'no-cache' });
            if (isResponseCacheable(resp)) {
              await stampAndPut(SHELL_CACHE, url, resp);
            }
          } catch {
            // Skip missing optional precache entries
          }
        })
      );
      await self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !VALID_CACHES.has(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (shouldBypassRequest(request, url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request, FONTS_CACHE, FONT_DEFAULT_MAX_AGE_MS));
    return;
  }

  if (url.origin === self.location.origin) {
    const isImmutableBundle = url.pathname.startsWith('/assets/');
    if (isImmutableBundle) {
      event.respondWith(cacheFirstWithControl(request, ASSETS_CACHE, ASSET_DEFAULT_MAX_AGE_MS));
    } else if (url.pathname === '/manifest.webmanifest' || url.pathname.startsWith('/icons/')) {
      event.respondWith(staleWhileRevalidate(request, SHELL_CACHE, SHELL_DEFAULT_MAX_AGE_MS));
    } else {
      event.respondWith(staleWhileRevalidate(request, ASSETS_CACHE, SHELL_DEFAULT_MAX_AGE_MS));
    }
  }
});
