import { useEffect, useRef } from 'react';
// Rafraîchissement seulement lorsque la page est visible, sans requêtes superposées.
export function useRefresh(fn, interval = 15000) {
  const latest = useRef(fn); latest.current = fn;
  useEffect(() => {
    let running = false, last = 0;
    const refresh = async () => {
      if (running || navigator.onLine === false || document.visibilityState !== 'visible' || Date.now() - last < 2000) return;
      running = true; last = Date.now();
      try { await latest.current(); } catch (_) { /* l'écran conserve ses erreurs */ }
      finally { running = false; }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = window.setInterval(refresh, interval);
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', onVisible); };
  }, [interval]);
}
