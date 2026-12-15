export function registerServiceWorker({ onUpdateReady } = {}) {
  if (!('serviceWorker' in navigator)) return () => {};

  let registrationRef = null;

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none'
      });
      registrationRef = reg;

      if (reg.waiting && navigator.serviceWorker.controller) {
        onUpdateReady?.(reg);
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            onUpdateReady?.(reg);
          }
        });
      });

      // Periodically check for SW updates in the background
      const interval = setInterval(() => {
        reg.update().catch(() => {});
      }, 30 * 60 * 1000);

      return () => clearInterval(interval);
    } catch (err) {
      console.warn('Service worker registration failed:', err);
      return () => {};
    }
  };

  let refreshing = false;
  const onControllerChange = () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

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
    void registrationRef;
  };
}

export function applyServiceWorkerUpdate(registration) {
  if (registration?.waiting) {
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  }
}
