/**
 * Detect mobile / touch-coarse viewports so heavy WebGL shadows, high DPR
 * framebuffers, and hover raycasting stay lightweight on mobile GPUs.
 */
export function isCoarseOrMobileViewport() {
  if (typeof window === 'undefined') return false;
  const smallScreen = window.innerWidth < 768;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return smallScreen || coarsePointer;
}

export function isMobileScreenWidth() {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768;
}
