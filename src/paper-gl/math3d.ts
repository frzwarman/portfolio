/**
 * The 3D maths the laptop renderer and the hero's DOM overlay share. Pure: no DOM, no WebGL, and nothing
 * allocated inside a function that takes `out`, so it can run every frame.
 *
 * Matrices are column-major 16-float arrays like glb.ts (`multiply(a, b, out)` is out = a * b).
 * A TRS record is 10 floats: translation 3, rotation quaternion xyzw 4, scale 3.
 * Non-finite input never turns into NaN output where a sane fallback exists; each function says which.
 */
import { clamp01 } from "@/motion/progress";

type Vec = ArrayLike<number>;
type Out = { [i: number]: number; length: number };

const fin = (x: number, fallback: number) => (Number.isFinite(x) ? x : fallback);

function identity<T extends Out>(out: T): T {
  for (let i = 0; i < 16; i++) out[i] = i % 5 === 0 ? 1 : 0;
  return out;
}

/**
 * The right-handed GL projection (camera looks down -z, ndc z -1 at near and +1 at far).
 * Fallbacks: a fovY outside 0..pi reads as 45°, a non-positive aspect as 1, a non-positive near as 0.01,
 * a far not beyond near as near * 1000.
 */
export function perspective<T extends Out>(out: T, fovYRad: number, aspect: number, near: number, far: number): T {
  const fov = fovYRad > 0 && fovYRad < Math.PI ? fovYRad : Math.PI / 4;
  const a = aspect > 0 && aspect < Infinity ? aspect : 1;
  const n = near > 0 && near < Infinity ? near : 0.01;
  const f = far > n && far < Infinity ? far : n * 1000;
  const t = 1 / Math.tan(fov / 2);
  for (let i = 0; i < 16; i++) out[i] = 0;
  out[0] = t / a;
  out[5] = t;
  out[10] = (f + n) / (n - f);
  out[11] = -1;
  out[14] = (2 * f * n) / (n - f);
  return out;
}

/**
 * The view matrix of an eye at `eye` looking at `target`. Fallbacks: eye on the target (or non-finite)
 * gives the identity; an `up` parallel to the view is swapped for the world axis least along the view.
 */
export function lookAt<T extends Out>(out: T, eye: Vec, target: Vec, up: Vec): T {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  const zl = Math.hypot(zx, zy, zz);
  if (!(zl > 1e-12) || zl === Infinity) return identity(out);
  zx /= zl; zy /= zl; zz /= zl;
  let ux = up[0], uy = up[1], uz = up[2];
  // x = up × z
  let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
  let xl = Math.hypot(xx, xy, xz);
  if (!(xl > 1e-9) || xl === Infinity) {
    // up is parallel to the view or garbage: use y unless the view is nearly vertical, then z.
    ux = 0; uy = Math.abs(zy) < 0.9 ? 1 : 0; uz = 1 - uy;
    xx = uy * zz - uz * zy; xy = uz * zx - ux * zz; xz = ux * zy - uy * zx;
    xl = Math.hypot(xx, xy, xz);
  }
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const ex = eye[0], ey = eye[1], ez = eye[2];
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * ex + xy * ey + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;
  return out;
}

/** out[0..3] = m * (x, y, z, 1), m read from `at`. A non-finite coordinate reads as 0. */
export function transformPoint<T extends Out>(out: T, m: Vec, x: number, y: number, z: number, at = 0): T {
  const px = fin(x, 0), py = fin(y, 0), pz = fin(z, 0);
  for (let i = 0; i < 4; i++) out[i] = m[at + i] * px + m[at + 4 + i] * py + m[at + 8 + i] * pz + m[at + 12 + i];
  return out;
}

/**
 * A point in a node's mesh space (world = that node's matrix, read from `worldAt`; null for a world-space
 * point) to out = [xCss, yCss, ndcDepth, clipW]: CSS px from the canvas's top-left, y down.
 * clipW <= 0 means the point is behind the eye; x and y are then still divided by w (so they flip, which
 * is what makes quadMatrix3d reject a quad that crosses the eye). Fallbacks: a non-finite canvas size reads
 * as 0, w == 0 divides by a tiny number, and a non-finite w (garbage matrices) gives [0, 0, 0, 0].
 */
export function projectToCss<T extends Out>(
  out: T, viewProj: Vec, world: Vec | null, x: number, y: number, z: number, cssW: number, cssH: number, worldAt = 0,
): T {
  let px = fin(x, 0), py = fin(y, 0), pz = fin(z, 0);
  if (world) {
    const a = worldAt;
    const wx = world[a] * px + world[a + 4] * py + world[a + 8] * pz + world[a + 12];
    const wy = world[a + 1] * px + world[a + 5] * py + world[a + 9] * pz + world[a + 13];
    const wz = world[a + 2] * px + world[a + 6] * py + world[a + 10] * pz + world[a + 14];
    px = wx; py = wy; pz = wz;
  }
  const m = viewProj;
  const cx = m[0] * px + m[4] * py + m[8] * pz + m[12];
  const cy = m[1] * px + m[5] * py + m[9] * pz + m[13];
  const cz = m[2] * px + m[6] * py + m[10] * pz + m[14];
  const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
  if (!Number.isFinite(cx + cy + cz + cw)) {
    out[0] = out[1] = out[2] = out[3] = 0;
    return out;
  }
  const iw = 1 / (cw !== 0 ? cw : 1e-12);
  out[0] = (cx * iw * 0.5 + 0.5) * fin(cssW, 0);
  out[1] = (0.5 - cy * iw * 0.5) * fin(cssH, 0);
  out[2] = cz * iw;
  out[3] = cw;
  return out;
}

/**
 * The CSS matrix3d (16 numbers in the order CSS writes them) that maps an element of own size w x h, with
 * transform-origin 0 0, onto quad = [x0,y0, x1,y1, x2,y2, x3,y3] (top-left, top-right, bottom-right,
 * bottom-left). It is the square-to-quad homography (Heckbert 1989) with the box scaled to the unit square.
 * Returns null for an empty box, a non-finite point, or a quad that is not strictly convex (zero area, a bow
 * tie, or a point that went behind the eye). Either winding is accepted: a mirrored quad is a mirrored map.
 */
export function quadMatrix3d(w: number, h: number, quad: Vec): number[] | null {
  if (!(w > 0 && h > 0 && w < Infinity && h < Infinity)) return null;
  const [x0, y0, x1, y1, x2, y2, x3, y3] = [quad[0], quad[1], quad[2], quad[3], quad[4], quad[5], quad[6], quad[7]];
  if (!Number.isFinite(x0 + y0 + x1 + y1 + x2 + y2 + x3 + y3)) return null;
  // Strictly convex: the turn at every corner has the same, non-zero sign.
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = i * 2, b = ((i + 1) % 4) * 2, c = ((i + 2) % 4) * 2;
    const turn = (quad[b] - quad[a]) * (quad[c + 1] - quad[b + 1]) - (quad[b + 1] - quad[a + 1]) * (quad[c] - quad[b]);
    if (turn === 0 || (sign !== 0 && Math.sign(turn) !== sign)) return null;
    sign = Math.sign(turn);
  }
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1; // non-zero for a strictly convex quad
  const g = (sx * dy2 - dx2 * sy) / den;
  const k = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3;
  const d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  // Unit square (u, v) = (x / w, y / h). Columns: x, y, z (untouched), translation.
  return [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
}

/**
 * Spherical interpolation of unit quaternions (xyzw) the short way, written to out at outAt. t is clamped
 * to 0..1 (NaN reads as 0) and t = 0 or 1 copies that end exactly. Nearly parallel ends fall back to a
 * normalised lerp; a zero or non-finite result gives the identity quaternion.
 */
export function slerp<T extends Out>(out: T, outAt: number, a: Vec, aAt: number, b: Vec, bAt: number, t: number): T {
  const u = clamp01(t);
  if (u === 0 || u === 1) {
    const src = u === 0 ? a : b, at = u === 0 ? aAt : bAt;
    for (let i = 0; i < 4; i++) out[outAt + i] = src[at + i];
    return out;
  }
  const ax = a[aAt], ay = a[aAt + 1], az = a[aAt + 2], aw = a[aAt + 3];
  let bx = b[bAt], by = b[bAt + 1], bz = b[bAt + 2], bw = b[bAt + 3];
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    bx = -bx; by = -by; bz = -bz; bw = -bw; dot = -dot;
  }
  let ka = 1 - u, kb = u;
  if (dot < 0.9995) {
    const theta = Math.acos(Math.min(dot, 1));
    const s = Math.sin(theta);
    ka = Math.sin(ka * theta) / s;
    kb = Math.sin(kb * theta) / s;
  }
  const x = ka * ax + kb * bx, y = ka * ay + kb * by, z = ka * az + kb * bz, w = ka * aw + kb * bw;
  const len = Math.hypot(x, y, z, w);
  if (!(len > 1e-12) || len === Infinity) {
    out[outAt] = out[outAt + 1] = out[outAt + 2] = 0;
    out[outAt + 3] = 1;
  } else {
    out[outAt] = x / len; out[outAt + 1] = y / len; out[outAt + 2] = z / len; out[outAt + 3] = w / len;
  }
  return out;
}

/** Mix two TRS records: translation and scale lerped, rotation slerped. t as in slerp (clamped, NaN = 0, ends exact). */
export function mixTRS<T extends Out>(out: T, outAt: number, a: Vec, aAt: number, b: Vec, bAt: number, t: number): T {
  const u = clamp01(t);
  if (u === 0 || u === 1) {
    const src = u === 0 ? a : b, at = u === 0 ? aAt : bAt;
    for (let i = 0; i < 10; i++) out[outAt + i] = src[at + i];
    return out;
  }
  for (let i = 0; i < 3; i++) {
    out[outAt + i] = a[aAt + i] + (b[bAt + i] - a[aAt + i]) * u;
    out[outAt + 7 + i] = a[aAt + 7 + i] + (b[bAt + 7 + i] - a[aAt + 7 + i]) * u;
  }
  return slerp(out, outAt + 3, a, aAt + 3, b, bAt + 3, u);
}

/**
 * The vertical angle in radians for a viewport of `aspect`, given a shot framed at `authoredAspect` with
 * `fovYDeg`: unchanged when the viewport is at least as wide, otherwise widened so the authored horizontal
 * coverage is kept. Fallbacks: a fovYDeg outside 0..180 reads as 45; a non-positive or non-finite aspect
 * (either one) leaves the angle unchanged.
 */
export function fitFovY(fovYDeg: number, authoredAspect: number, aspect: number): number {
  const fov = ((fovYDeg > 0 && fovYDeg < 180 ? fovYDeg : 45) * Math.PI) / 180;
  const ok = (x: number) => x > 0 && x < Infinity;
  if (!ok(authoredAspect) || !ok(aspect) || aspect >= authoredAspect) return fov;
  return 2 * Math.atan(Math.tan(fov / 2) * (authoredAspect / aspect));
}

/** Scales quad about its centre until its bounding box is at least min px on each side: a tap target never smaller than --hit. */
export function growQuad(quad: Float32Array, min: number): void {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < 8; i += 2) {
    x0 = Math.min(x0, quad[i]);
    x1 = Math.max(x1, quad[i]);
    y0 = Math.min(y0, quad[i + 1]);
    y1 = Math.max(y1, quad[i + 1]);
  }
  const f = min / Math.min(x1 - x0, y1 - y0);
  if (!(f > 1 && f < Infinity)) return;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  for (let i = 0; i < 8; i += 2) {
    quad[i] = cx + (quad[i] - cx) * f;
    quad[i + 1] = cy + (quad[i + 1] - cy) * f;
  }
}
