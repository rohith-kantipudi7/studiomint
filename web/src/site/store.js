import { create } from 'zustand';

/** Shared state between the public page's 3D scene and its DOM sections. */
export const useSiteStore = create(set => ({
  status: 'loading', // loading | live | fallback
  progress: 0,
  captures: null, // { before, after } same-camera renders
  lighting: null, // null follows the scroll story; 'day' | 'evening' overrides it
  exploring: false,
  lenis: null,
  set: patch => set(patch),
}));

export function scrollToId(id) {
  const { lenis } = useSiteStore.getState();
  const target = document.getElementById(id);
  if (!target) return;
  if (lenis) lenis.scrollTo(target, { offset: 0, duration: 1.6 });
  else target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
