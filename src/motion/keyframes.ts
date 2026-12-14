import { clamp01 } from "./progress";

export type Ease =
  | "linear"
  | "hold"
  | { steps: number }
  | { bezier: readonly [number, number, number, number] };

/** t is progress 0..1; ease shapes the segment from this key to the next (default "linear"). */
export type Key = { t: number; v: number; ease?: Ease };
/** Keys must be sorted by t. Equal t is allowed and makes a jump. */
export type Track = { id: string; keys: readonly Key[] };
export type Clip = { tracks: readonly Track[] };

export const EASE = {
  paper: { bezier: [0.16, 1, 0.3, 1] },
  lift: { bezier: [0.33, 0, 0.2, 1] },
  drop: { bezier: [0.7, 0, 0.84, 0] },
  step3: { steps: 3 },
  step6: { steps: 6 },
} as const satisfies Record<string, Ease>;

// Cubic polynomial with endpoints 0 and 1, in Horner form: ((a t + b) t + c) t.
function cubic(a: number, b: number, c: number, t: number): number {
  return ((a * t + b) * t + c) * t;
}

function cubicSlope(a: number, b: number, c: number, t: number): number {
  return (3 * a * t + 2 * b) * t + c;
}

/** CSS cubic-bezier(x1, y1, x2, y2) at x: solve x(t) = x, return y(t). */
function bezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = cubic(ax, bx, cx, t) - x;
    if (Math.abs(err) < 1e-7) return cubic(ay, by, cy, t);
    const slope = cubicSlope(ax, bx, cx, t);
    if (Math.abs(slope) < 1e-6) break;
    t -= err / slope;
    if (t < 0 || t > 1) break;
  }

  // Newton stalled or left 0..1: bisection always converges because x(t) is monotonic for x1, x2 in 0..1.
  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 40; i++) {
    const err = cubic(ax, bx, cx, t) - x;
    if (Math.abs(err) < 1e-7) break;
    if (err > 0) hi = t;
    else lo = t;
    t = (lo + hi) / 2;
  }
  return cubic(ay, by, cy, t);
}

export function applyEase(ease: Ease | undefined, x: number): number {
  const u = clamp01(x);
  if (u === 0 || u === 1) return u;
  if (ease === undefined || ease === "linear") return u;
  if (ease === "hold") return 0;
  if ("steps" in ease) {
    // A non-finite or non-positive count behaves as one step.
    const n = Number.isFinite(ease.steps) ? Math.max(1, Math.floor(ease.steps)) : 1;
    return Math.floor(u * n) / n;
  }
  const [x1, y1, x2, y2] = ease.bezier;
  return bezier(x1, y1, x2, y2, u);
}

export function sampleTrack(track: Track, p: number): number {
  const keys = track.keys;
  const n = keys.length;
  if (n === 0) return 0;
  const q = clamp01(p);

  // Last key with t <= q. With equal t the later key wins, and the next key is strictly later, so span > 0.
  let i = -1;
  while (i + 1 < n && keys[i + 1].t <= q) i++;
  if (i < 0) return keys[0].v;
  if (i === n - 1) return keys[i].v;

  const a = keys[i];
  const b = keys[i + 1];
  return a.v + (b.v - a.v) * applyEase(a.ease, (q - a.t) / (b.t - a.t));
}

/** Samples every track at p. Pass out to reuse one object per frame. */
export function sampleClip(clip: Clip, p: number, out: Record<string, number> = {}): Record<string, number> {
  const tracks = clip.tracks;
  for (let i = 0; i < tracks.length; i++) out[tracks[i].id] = sampleTrack(tracks[i], p);
  return out;
}

export function keyTimes(clip: Clip): { id: string; times: number[] }[] {
  return clip.tracks.map((track) => ({ id: track.id, times: track.keys.map((k) => k.t) }));
}
