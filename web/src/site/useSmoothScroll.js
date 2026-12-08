import { useEffect } from 'react';
import Lenis from 'lenis';
import { useSiteStore } from './store.js';

/** Inertial page scrolling, disabled when the visitor prefers reduced motion. */
export function useSmoothScroll() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const lenis = new Lenis({ lerp: .085, wheelMultiplier: .9, touchMultiplier: 1.4 });
    useSiteStore.getState().set({ lenis });
    let frame = requestAnimationFrame(function loop(time) { lenis.raf(time); frame = requestAnimationFrame(loop); });
    return () => { cancelAnimationFrame(frame); lenis.destroy(); useSiteStore.getState().set({ lenis: null }); };
  }, []);
}
