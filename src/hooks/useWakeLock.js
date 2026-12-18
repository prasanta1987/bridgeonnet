import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Keeps the device screen awake via the Screen Wake Lock API while enabled,
 * automatically re-acquiring if the tab loses and regains visibility.
 */
export function useWakeLock(enabled) {
  const sentinelRef = useRef(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const requestWakeLock = useCallback(async () => {
    if (!enabled || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return false;
    if (document.visibilityState !== 'visible') return false;
    if (sentinelRef.current && !sentinelRef.current.released) return true;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setWakeLockActive(false);
        }
      });
      return true;
    } catch {
      setWakeLockActive(false);
      return false;
    }
  }, [enabled]);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    setWakeLockActive(false);
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // ignore release errors
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      releaseWakeLock();
      return undefined;
    }

    requestWakeLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      } else {
        releaseWakeLock();
      }
    };

    const onGesture = () => {
      requestWakeLock();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pointerdown', onGesture, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointerdown', onGesture);
      releaseWakeLock();
    };
  }, [enabled, releaseWakeLock, requestWakeLock]);

  return { wakeLockActive, requestWakeLock };
}
