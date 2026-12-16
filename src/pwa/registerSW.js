export function registerServiceWorker({ onUpdating } = {}) {
  if (!('serviceWorker' in navigator)) return () => {};

  let registrationRef = null;
  let hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;

  const activateWaiting = (reg) => {
    if (reg?.waiting && navigator.serviceWorker.controller) {
      onUpdating?.();
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  };

  const checkForUpdate = () => {
    if (registrationRef) {
      registrationRef.update().catch(() => {});
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      checkForUpdate();
    }
  };

  const onControllerChange = () => {
    // Do not reload on first-ever SW claim; only reload when upgrading from a previous version
    if (!hadController) {
      hadController = true;
      return;
    }
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none'
      });
      registrationRef = reg;

      // Immediately check server for a newer sw.js
      reg.update().catch(() => {});

      if (reg.waiting && navigator.serviceWorker.controller) {
        activateWaiting(reg);
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            activateWaiting(reg);
          }
        });
      });

      const interval = setInterval(checkForUpdate, 5 * 60 * 1000);
      return () => clearInterval(interval);
    } catch (err) {
      console.warn('Service worker registration failed:', err);
      return () => {};
    }
  };

  let cleanupInterval = () => {};
  if (document.readyState === 'complete') {
    register().then((fn) => {
      if (typeof fn === 'function') cleanupInterval = fn;
    });
  } else {
    window.addEventListener(
      'load',
      () => {
        register().then((fn) => {
          if (typeof fn === 'function') cleanupInterval = fn;
        });
      },
      { once: true }
    );
  }

  return () => {
    cleanupInterval();
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}

export function applyServiceWorkerUpdate(registration) {
  if (registration?.waiting) {
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  }
}
