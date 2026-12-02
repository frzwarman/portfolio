/**
 * Pure maths for the curling order chit (ported from docs/superpowers/studies/paper-gl.html).
 *
 * Units: the sheet is 1 wide and SHEET_H tall, centred on the origin. x runs right, y runs up the
 * counter, z points up off the counter (the counter is z = 0). Nothing here touches the DOM or WebGL,
 * so all of it is unit tested; the vertex shader in PaperCanvas.tsx mirrors `bend` line for line.
 */

/** Sheet height for a width of 1. Matches the fallback chit's CSS aspect-ratio (1000 / 1280). */
export const SHEET_H = 1.28;
/** The sheet's width as a fraction of the square stage. Matches `--sheet: 60cqi` in PaperGL.module.css. */
export const SHEET_FRACTION = 0.6;

/** A curl: [arc length rolled up, cylinder radius, direction angle in radians]. */
export type Pose = readonly [arc: number, radius: number, angle: number];

/** Resting: a corner barely lifted, as a chit lies after it was torn off the pad. */
export const REST: Pose = [0.13, 0.36, -0.82];
/** "Lift corner": the bottom-right corner rolled back far enough to show the carbon copy below. */
export const CURL: Pose = [0.56, 0.11, -0.86];
/** Radius while a hand holds the sheet. */
export const R_DRAG = 0.12;
/** Spring rates (1/s): follow the hand, settle back, lift on the button. Calibration knobs. */
export const W_FOLLOW = 22;
export const W_SETTLE = 7;
export const W_LIFT = 5.5;

const finite = (n: number, fallback: number) => (Number.isFinite(n) ? n : fallback);

/**
 * One step of a critically damped spring per channel, in place. Closed form, so it is exact for any
 * dt and never overshoots a target it starts toward from rest. Returns whether anything still moves
 * (more than ~0.1px). Non-finite state snaps to the target; a non-finite or negative dt does nothing.
 */
export function springStep(x: Float64Array, v: Float64Array, target: Float64Array, w: number, dt: number): boolean {
  if (!(dt > 0) || !Number.isFinite(dt) || !(w > 0)) return false;
  const e = Math.exp(-w * dt);
  let moving = false;
  for (let i = 0; i < x.length; i++) {
    const t = finite(target[i], finite(x[i], 0));
    target[i] = t;
    if (!Number.isFinite(x[i]) || !Number.isFinite(v[i])) {
      x[i] = t;
      v[i] = 0;
      continue;
    }
    const c1 = x[i] - t;
    const c2 = v[i] + w * c1;
    x[i] = t + (c1 + c2 * dt) * e;
    v[i] = (c2 - w * (c1 + c2 * dt)) * e;
    if (Math.abs(x[i] - t) > 4e-4 || Math.abs(v[i]) > 2e-3) moving = true;
  }
  if (!moving) {
    x.set(target);
    v.fill(0);
  }
  return moving;
}

/** The angle equal to `a` modulo a full turn that is nearest `ref`, so a spring never spins the long way. */
export function unwrap(a: number, ref: number): number {
  if (!Number.isFinite(a)) return finite(ref, 0);
  if (!Number.isFinite(ref)) return a;
  return a + 2 * Math.PI * Math.round((ref - a) / (2 * Math.PI));
}

/** Distance from the centre to the fold line, measured along the curl direction. */
export function foldLine(pose: Pose, h = SHEET_H): number {
  const [arc, , angle] = pose;
  return Math.abs(Math.cos(angle)) * 0.5 + Math.abs(Math.sin(angle)) * h * 0.5 - arc;
}

export type Bent = { x: number; y: number; z: number; nx: number; ny: number; nz: number };

/**
 * Arc-length-preserving cylinder wrap. The part of the sheet past the fold line rolls up around a
 * cylinder of radius r lying on the counter; anything past half a turn lies back over the sheet at 2r.
 * (dx, dy) is the unit curl direction. Same maths as the vertex shader.
 */
export function bend(px: number, py: number, dx: number, dy: number, fold: number, r: number): Bent {
  const rr = r > 1e-4 ? r : 1e-4;
  const d = px * dx + py * dy - fold;
  if (!(d > 0)) return { x: px, y: py, z: 0, nx: 0, ny: 0, nz: 1 };
  const a = Math.min(d / rr, Math.PI);
  const along = fold + rr * Math.sin(a) - Math.max(d - Math.PI * rr, 0);
  const side = -px * dy + py * dx;
  return {
    x: dx * along - dy * side,
    y: dy * along + dx * side,
    z: rr * (1 - Math.cos(a)),
    nx: -dx * Math.sin(a),
    ny: -dy * Math.sin(a),
    nz: Math.cos(a),
  };
}

/**
 * The curl direction for a grab at sheet-local (x, y): toward the nearest edge, turning diagonal
 * near a corner. Returns null when the point is off the sheet (with a little slack round the edge).
 */
export function grabAngle(x: number, y: number, h = SHEET_H): number | null {
  const u = x / 0.5;
  const q = y / (h / 2);
  if (!Number.isFinite(u) || !Number.isFinite(q) || Math.abs(u) > 1.12 || Math.abs(q) > 1.1) return null;
  return Math.atan2(Math.sign(q) * Math.abs(q) ** 4 * (h / 2), Math.sign(u) * Math.abs(u) ** 4 * 0.5);
}

/**
 * The arc length to roll up so the grabbed point sits under the hand. `delta` is how far the hand has
 * pulled back from the grab point along the curl direction, `edge` is the edge's distance from the
 * centre and `grab` the grab point's. Solves delta = s - r sin(s / r) by bisection (flat past half a turn).
 */
export function followArc(delta: number, grab: number, edge: number, r = R_DRAG): number {
  const dl = Math.max(0, finite(delta, 0));
  const g = finite(grab, 0);
  const e = Math.max(0, finite(edge, 0));
  let s: number;
  if (dl >= Math.PI * r) s = (dl + Math.PI * r) / 2;
  else {
    let lo = 0;
    let hi = Math.PI * r;
    s = hi / 2;
    for (let i = 0; i < 24; i++) {
      s = (lo + hi) / 2;
      if (s - r * Math.sin(s / r) < dl) lo = s;
      else hi = s;
    }
  }
  return Math.min(Math.max(s, 0.75 * r) + Math.max(0, e - g), 1.76 * e);
}

/** Camera looking down at the counter: tilted back from straight down, framing the sheet. */
export type Camera = {
  vp: Float32Array;
  eye: [number, number, number];
  fwd: [number, number, number];
  up: [number, number, number];
  aspect: number;
  tanHalf: number;
};

/**
 * View-projection for a camera at `dist` from the origin, tilted `tilt` radians from vertical, with
 * vertical field of view `fov`. Column-major, ready for uniformMatrix4fv.
 */
export function makeCamera(aspect: number, dist: number, tilt: number, fov: number): Camera {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  const eye: [number, number, number] = [0, -dist * Math.sin(tilt), dist * Math.cos(tilt)];
  const fwd: [number, number, number] = [0, Math.sin(tilt), -Math.cos(tilt)];
  const right = [1, 0, 0];
  const up: [number, number, number] = [0, Math.cos(tilt), Math.sin(tilt)];
  const f = 1 / Math.tan(fov / 2);
  const n = 0.1;
  const far = 20;
  const dot = (p: readonly number[], q: readonly number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const V = [right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0, -dot(right, eye), -dot(up, eye), dot(fwd, eye), 1];
  const P = [f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + n) / (n - far), -1, 0, 0, (2 * far * n) / (n - far), 0];
  const vp = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 4; i++)
      vp[c * 4 + i] = P[i] * V[c * 4] + P[4 + i] * V[c * 4 + 1] + P[8 + i] * V[c * 4 + 2] + P[12 + i] * V[c * 4 + 3];
  return { vp, eye, fwd, up, aspect: a, tanHalf: Math.tan(fov / 2) };
}

/** Camera distance that draws the sheet (1 wide) at `SHEET_FRACTION` of a square stage's width. */
export function fitDistance(fov: number, fraction = SHEET_FRACTION): number {
  return 1 / (fraction * 2 * Math.tan(fov / 2));
}

/**
 * A point on the canvas in normalised device coordinates (-1..1, y up) to a sheet-local point on the
 * counter, undoing the sheet's yaw. Null when the ray misses the counter or the input is not finite.
 */
export function pickCounter(cam: Camera, nx: number, ny: number, yaw: number): [number, number] | null {
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  const { eye, fwd, up, aspect, tanHalf } = cam;
  const sx = nx * tanHalf * aspect;
  const sy = ny * tanHalf;
  const dx = fwd[0] + sx + up[0] * sy;
  const dy = fwd[1] + up[1] * sy;
  const dz = fwd[2] + up[2] * sy;
  if (dz >= -1e-6) return null;
  const k = -eye[2] / dz;
  const wx = eye[0] + dx * k;
  const wy = eye[1] + dy * k;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [c * wx + s * wy, -s * wx + c * wy];
}
