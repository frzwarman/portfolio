import { describe, expect, it } from "vitest";
import { CURL, REST, R_DRAG, W_SETTLE, bend, fitDistance, foldLine, followArc, grabAngle, makeCamera, pickCounter, springStep, unwrap } from "./curl";

describe("springStep", () => {
  it("settles on the target without overshoot", () => {
    const x = Float64Array.from(CURL);
    const v = new Float64Array(3);
    const t = Float64Array.from(REST);
    const sign = Array.from(x).map((xi, i) => Math.sign(xi - t[i]));
    let frames = 0;
    while (springStep(x, v, t, W_SETTLE, 1 / 60)) {
      frames++;
      for (let i = 0; i < 3; i++) expect(Math.sign(x[i] - t[i]) * sign[i]).toBeGreaterThanOrEqual(0);
      expect(frames).toBeLessThan(600);
    }
    expect(Array.from(x)).toEqual([...REST]);
    expect(Array.from(v)).toEqual([0, 0, 0]);
  });

  it("approaches monotonically: the distance to the target never grows", () => {
    const x = Float64Array.of(1);
    const v = Float64Array.of(0);
    const t = Float64Array.of(0);
    let prev = 1;
    for (let i = 0; i < 200; i++) {
      springStep(x, v, t, 7, 1 / 30);
      expect(Math.abs(x[0])).toBeLessThanOrEqual(prev);
      prev = Math.abs(x[0]);
    }
  });

  it("is NaN-safe", () => {
    const x = Float64Array.of(NaN, 1);
    const v = Float64Array.of(0, Infinity);
    const t = Float64Array.of(0.5, NaN);
    springStep(x, v, t, 7, 1 / 60);
    expect(Array.from(x).every(Number.isFinite)).toBe(true);
    expect(Array.from(v).every(Number.isFinite)).toBe(true);
    expect(springStep(x, v, t, 7, NaN)).toBe(false);
    expect(springStep(x, v, t, NaN, 1 / 60)).toBe(false);
  });
});

describe("bend", () => {
  const dir = [Math.cos(-0.86), Math.sin(-0.86)] as const;
  const r = 0.11;
  const fold = 0.1;

  it("keeps arc length: a line across the fold is as long rolled as it was flat", () => {
    const n = 4000;
    const start = fold - 0.2;
    const end = fold + 2 * Math.PI * r + 0.1; // past half a turn, into the flat run back over the sheet
    let length = 0;
    let prev = bend(dir[0] * start, dir[1] * start, dir[0], dir[1], fold, r);
    for (let i = 1; i <= n; i++) {
      const s = start + ((end - start) * i) / n;
      const p = bend(dir[0] * s, dir[1] * s, dir[0], dir[1], fold, r);
      length += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
      prev = p;
    }
    expect(length).toBeCloseTo(end - start, 4);
  });

  it("leaves the sheet before the fold flat and lays the far part at twice the radius", () => {
    expect(bend(-0.3, 0.2, dir[0], dir[1], fold, r)).toEqual({ x: -0.3, y: 0.2, z: 0, nx: 0, ny: 0, nz: 1 });
    const far = fold + Math.PI * r + 0.05;
    expect(bend(dir[0] * far, dir[1] * far, dir[0], dir[1], fold, r).z).toBeCloseTo(2 * r, 9);
  });

  it("returns unit normals and finite numbers for NaN or zero radius", () => {
    const p = bend(0.4, -0.5, dir[0], dir[1], fold, r);
    expect(Math.hypot(p.nx, p.ny, p.nz)).toBeCloseTo(1, 9);
    for (const q of [bend(0.4, -0.5, dir[0], dir[1], fold, 0), bend(0.4, -0.5, dir[0], dir[1], fold, NaN)]) {
      expect(Object.values(q).every(Number.isFinite)).toBe(true);
    }
  });
});

describe("drag maths", () => {
  it("rolls up more the further the hand pulls back, and stays finite", () => {
    let prev = -1;
    for (const d of [0, 0.05, 0.2, 0.5, 1]) {
      const s = followArc(d, 0.3, 0.75);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
    expect(Number.isFinite(followArc(NaN, NaN, NaN))).toBe(true);
    expect(followArc(10, 0.3, 0.75)).toBeLessThanOrEqual(1.76 * 0.75);
    expect(followArc(0, 0.75, 0.75)).toBeCloseTo(0.75 * R_DRAG, 9);
  });

  it("grabs toward the nearest edge and ignores points off the sheet", () => {
    expect(grabAngle(0.45, 0)).toBeCloseTo(0, 9);
    expect(grabAngle(0, -0.6)).toBeCloseTo(-Math.PI / 2, 9);
    expect(grabAngle(2, 0)).toBeNull();
    expect(grabAngle(NaN, 0)).toBeNull();
  });

  it("unwraps to the nearest turn", () => {
    expect(unwrap(-0.82 + 2 * Math.PI, -0.8)).toBeCloseTo(-0.82, 9);
    expect(unwrap(NaN, 1)).toBe(1);
  });

  it("puts the rest fold inside the sheet", () => {
    const f = foldLine(REST);
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThan(1);
  });

  it("picks the centre of the stage as the centre of the sheet, and misses on NaN", () => {
    const fov = (17 * Math.PI) / 180;
    const cam = makeCamera(1, fitDistance(fov), (30 * Math.PI) / 180, fov);
    const hit = pickCounter(cam, 0, 0, 0.045);
    expect(hit?.[0]).toBeCloseTo(0, 9);
    expect(hit?.[1]).toBeCloseTo(0, 9);
    expect(pickCounter(cam, NaN, 0, 0)).toBeNull();
  });
});
