'use client';

import { useEffect, useState } from 'react';

/**
 * Is the browser's own connection up?
 *
 * WHY THIS EXISTS
 *
 * The guest menu polls for status, and a dead connection shows up as silence
 * rather than an error. `navigator.onLine` answers the browser's view of the
 * network and flips with the operating system's online/offline events, which
 * is enough to tell a guest "you are offline, your cart is safe" the moment
 * the wifi drops instead of after the next failed poll.
 *
 * It is deliberately conservative: `undefined` means "unknown" (server render,
 * or a browser without the API), and callers show nothing rather than a wrong
 * claim. It never says the *server* is reachable -- only the device's network.
 */
export function useOnlineStatus(): boolean | undefined {
  const [online, setOnline] = useState<boolean | undefined>(() => {
    if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') return undefined;
    return navigator.onLine;
  });

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return online;
}
