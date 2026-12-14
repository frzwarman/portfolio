/** Clamp to 0..1. NaN becomes 0. */
export function clamp01(x: number): number {
  return x > 0 ? (x < 1 ? x : 1) : 0;
}

/**
 * Progress through a tall sticky section: 0 while its top is at or below the
 * viewport top, 1 once its bottom reaches the viewport bottom, linear between.
 * A section no taller than the viewport is a step at its top.
 */
export function sectionProgress(
  scrollY: number,
  sectionTop: number,
  sectionHeight: number,
  viewportHeight: number,
): number {
  const range = sectionHeight - viewportHeight;
  if (range <= 0) return scrollY >= sectionTop ? 1 : 0;
  return clamp01((scrollY - sectionTop) / range);
}

/** The scroll position at which sectionProgress returns p. */
export function scrollForProgress(
  p: number,
  sectionTop: number,
  sectionHeight: number,
  viewportHeight: number,
): number {
  return sectionTop + clamp01(p) * Math.max(0, sectionHeight - viewportHeight);
}

/** Map p in start..end to 0..1. An empty window is a step at start. */
export function window01(p: number, start: number, end: number): number {
  if (end <= start) return p >= start ? 1 : 0;
  return clamp01((p - start) / (end - start));
}
