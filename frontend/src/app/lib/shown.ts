import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router-dom';

/**
 * The address whose page is on screen. It follows the real one a moment later, inside a
 * view transition, so the old page fades out while the new one comes in.
 */
export function useShownLocation() {
  const location = useLocation();
  const [shown, setShown] = useState(location);
  useLayoutEffect(() => {
    if (location === shown) return;
    const show = () => flushSync(() => setShown(location));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (location.pathname === shown.pathname || still || !document.startViewTransition) {
      setShown(location);
      return;
    }
    // Rejects when it is skipped, for example in a hidden tab. The page has changed by then all the same.
    document.startViewTransition(show).ready.catch(() => {});
  }, [location]);
  return shown;
}
