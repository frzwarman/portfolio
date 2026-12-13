import { describe, expect, it } from "vitest";
import { multiply } from "./glb";
import { fitFovY, growQuad, lookAt, mixTRS, perspective, projectToCss, quadMatrix3d, slerp, transformPoint } from "./math3d";

const close = (got: ArrayLike<number>, want: ArrayLike<number>, digits = 6) => {
  expect(got.length).toBe(want.length);
  for (let i = 0; i < want.length; i++) expect(got[i], `index ${i}`).toBeCloseTo(want[i], digits);
};
const finite = (a: ArrayLike<number>) => Array.from(a).every(Number.isFinite);

describe("perspective", () => {
  it("is the GL frustum: near plane to ndc z -1, far to +1, edges of the view to ±1", () => {
    const m = perspective(new Float32Array(16), Math.PI / 2, 2, 1, 10);
    const p = new Float32Array(4);
    transformPoint(p, m, 0, 0, -1);
    expect(p[2] / p[3]).toBeCloseTo(-1, 5);
    transformPoint(p, m, 0, 0, -10);
    expect(p[2] / p[3]).toBeCloseTo(1, 5);
    transformPoint(p, m, 2, 1, -1); // fov 90: at depth 1 the top edge is y = 1, the right edge x = aspect
    expect(p[0] / p[3]).toBeCloseTo(1, 6);
    expect(p[1] / p[3]).toBeCloseTo(1, 6);
  });

  it("falls back to sane values for garbage input", () => {
    expect(finite(perspective(new Float32Array(16), NaN, 0, -1, NaN))).toBe(true);
  });
});

describe("lookAt", () => {
  it("puts the eye at the origin looking down -z with up as +y", () => {
    const v = lookAt(new Float32Array(16), [1, 2, 5], [1, 2, 0], [0, 1, 0]);
    const p = new Float32Array(4);
    transformPoint(p, v, 1, 2, 0);
    close(p, [0, 0, -5, 1]);
    transformPoint(p, v, 1, 3, 5);
    close(p, [0, 1, 0, 1]);
    transformPoint(p, v, 2, 2, 5);
    close(p, [1, 0, 0, 1]);
  });

  it("survives up parallel to the view and eye on the target", () => {
    const v = lookAt(new Float32Array(16), [0, 5, 0], [0, 0, 0], [0, 1, 0]);
    expect(finite(v)).toBe(true);
    const p = transformPoint(new Float32Array(4), v, 0, 0, 0);
    close(p, [0, 0, -5, 1]);
    close(lookAt(new Float32Array(16), [1, 1, 1], [1, 1, 1], [0, 1, 0]), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });
});

describe("projectToCss", () => {
  const view = lookAt(new Float32Array(16), [0, 0, 5], [0, 0, 0], [0, 1, 0]);
  const vp = multiply(perspective(new Float32Array(16), Math.PI / 2, 2, 0.1, 100), view, new Float32Array(16));
  const out = new Float32Array(4);

  it("maps the target to the canvas centre and +y to up the page", () => {
    projectToCss(out, vp, null, 0, 0, 0, 800, 400);
    close(out.subarray(0, 2), [400, 200], 3);
    expect(out[3]).toBeCloseTo(5, 5);
    projectToCss(out, vp, null, 0, 5, 0, 800, 400); // top edge of a 90° view at depth 5
    close(out.subarray(0, 2), [400, 0], 3);
  });

  it("applies a node's world matrix read at an offset", () => {
    const worlds = new Float32Array(32);
    worlds.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 5, 0, 1], 16); // translate (10, 5, 0)
    projectToCss(out, vp, worlds, -10, -5, 0, 800, 400, 16);
    close(out.subarray(0, 2), [400, 200], 3);
  });

  it("reports a point behind the eye with clipW <= 0 and stays finite on NaN", () => {
    projectToCss(out, vp, null, 0, 0, 10, 800, 400);
    expect(out[3]).toBeLessThanOrEqual(0);
    projectToCss(out, vp, null, NaN, 0, 0, NaN, 400);
    expect(finite(out)).toBe(true);
  });
});

describe("quadMatrix3d", () => {
  /** Where the CSS matrix3d sends the element point (x, y). */
  const apply = (m: number[], x: number, y: number) => {
    const w = m[3] * x + m[7] * y + m[15];
    return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
  };

  it("lands each corner of the box on its point for an arbitrary convex quad", () => {
    const quad = [112.5, 40, 610, 95.25, 540, 470, 80, 380];
    const m = quadMatrix3d(320, 200, quad)!;
    expect(m).toHaveLength(16);
    const corners = [[0, 0], [320, 0], [320, 200], [0, 200]];
    corners.forEach(([x, y], i) => close(apply(m, x, y), [quad[i * 2], quad[i * 2 + 1]], 6));
  });

  it("gives the obvious matrices for a translate and a scale", () => {
    close(quadMatrix3d(100, 50, [10, 20, 110, 20, 110, 70, 10, 70])!, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 0, 1]);
    close(quadMatrix3d(100, 50, [0, 0, 200, 0, 200, 150, 0, 150])!, [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it("returns null for a bow tie, a zero-area quad, an empty box or NaN", () => {
    expect(quadMatrix3d(100, 100, [0, 0, 100, 0, 0, 100, 100, 100])).toBeNull();
    expect(quadMatrix3d(100, 100, [0, 0, 100, 0, 200, 0, 300, 0])).toBeNull();
    expect(quadMatrix3d(0, 100, [0, 0, 100, 0, 100, 100, 0, 100])).toBeNull();
    expect(quadMatrix3d(100, 100, [NaN, 0, 100, 0, 100, 100, 0, 100])).toBeNull();
    expect(quadMatrix3d(100, 100, [0, 0, 100, 0, 20, 20, 0, 100])).toBeNull(); // concave: a dent at the third corner
  });
});

describe("slerp", () => {
  const s = Math.SQRT1_2;
  it("rotates at constant speed: halfway between identity and 90° about y is 45°", () => {
    const out = slerp(new Float32Array(4), 0, [0, 0, 0, 1], 0, [0, s, 0, s], 0, 0.5);
    close(out, [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)]);
  });

  it("takes the short way when the quaternions are on opposite hemispheres", () => {
    const out = slerp(new Float32Array(4), 0, [0, 0, 0, 1], 0, [0, -s, 0, -s], 0, 0.5);
    close(out, [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)]);
  });

  it("returns unit length when nearly parallel, and the identity for garbage", () => {
    const out = slerp(new Float32Array(4), 0, [0, 0, 0, 1], 0, [0, 1e-5, 0, 1], 0, 0.5);
    expect(Math.hypot(out[0], out[1], out[2], out[3])).toBeCloseTo(1, 6);
    close(slerp(new Float32Array(4), 0, [NaN, 0, 0, 1], 0, [0, 0, 0, 0], 0, 0.5), [0, 0, 0, 1]);
  });
});

describe("mixTRS", () => {
  const s = Math.SQRT1_2;
  const a = [1, 2, 3, 0, 0, 0, 1, 1, 1, 1];
  const b = [3, 2, 1, 0, s, 0, s, 2, 2, 2];

  it("lerps translation and scale and slerps rotation, at offsets", () => {
    const out = new Float32Array(20);
    mixTRS(out, 10, [0, ...a], 1, b, 0, 0.5);
    const c = Math.cos(Math.PI / 8), sn = Math.sin(Math.PI / 8);
    close(out.subarray(10), [2, 2, 2, 0, sn, 0, c, 1.5, 1.5, 1.5]);
    expect(Array.from(out.subarray(0, 10))).toEqual(new Array(10).fill(0));
  });

  it("copies an end exactly at t = 0 and t = 1, and reads NaN t as 0", () => {
    const out = new Float32Array(10);
    expect(Array.from(mixTRS(out, 0, a, 0, b, 0, 0))).toEqual(Array.from(Float32Array.from(a)));
    expect(Array.from(mixTRS(out, 0, a, 0, b, 0, 1))).toEqual(Array.from(Float32Array.from(b)));
    expect(Array.from(mixTRS(out, 0, a, 0, b, 0, NaN))).toEqual(Array.from(Float32Array.from(a)));
  });
});

describe("fitFovY", () => {
  const rad = (d: number) => (d * Math.PI) / 180;
  it("keeps the angle in a viewport at least as wide as the authored frame", () => {
    expect(fitFovY(20, 16 / 9, 16 / 9)).toBeCloseTo(rad(20), 12);
    expect(fitFovY(20, 16 / 9, 3)).toBeCloseTo(rad(20), 12);
  });

  it("widens a narrower viewport so the authored horizontal coverage stays", () => {
    const got = fitFovY(20, 16 / 9, 9 / 16);
    expect(Math.tan(got / 2)).toBeCloseTo(Math.tan(rad(10)) * (16 / 9) / (9 / 16), 10);
  });

  it("falls back on garbage", () => {
    expect(fitFovY(NaN, 1, 1)).toBeCloseTo(rad(45), 12);
    expect(fitFovY(20, NaN, 0)).toBeCloseTo(rad(20), 12);
  });
});

describe("growQuad", () => {
  it("grows a quad smaller than the minimum about its centre until its shorter side reaches it, and leaves a big one alone", () => {
    const q = Float32Array.from([10, 10, 50, 10, 50, 32, 10, 32]); // 40 x 22, centred on (30, 21)
    growQuad(q, 44);
    expect(Array.from(q)).toEqual([-10, -1, 70, -1, 70, 43, -10, 43].map((v) => expect.closeTo(v, 4)));
    const big = Float32Array.from([0, 0, 100, 0, 100, 60, 0, 60]);
    growQuad(big, 44);
    expect(Array.from(big)).toEqual([0, 0, 100, 0, 100, 60, 0, 60]);
    const flat = Float32Array.from([5, 5, 5, 5, 5, 5, 5, 5]);
    growQuad(flat, 44);
    expect(Array.from(flat)).toEqual([5, 5, 5, 5, 5, 5, 5, 5]); // nothing to scale: quadMatrix3d refuses it after
  });
});
