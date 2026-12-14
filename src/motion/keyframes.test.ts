import { describe, expect, expectTypeOf, it } from "vitest";
import {
  EASE,
  applyEase,
  keyTimes,
  sampleClip,
  sampleTrack,
  type Clip,
  type Ease,
  type Track,
} from "./keyframes";

describe("applyEase", () => {
  it("linear is the identity", () => {
    expect(applyEase("linear", 0.3)).toBe(0.3);
  });

  it("hold stays at 0 until the end", () => {
    expect(applyEase("hold", 0.99)).toBe(0);
    expect(applyEase("hold", 1)).toBe(1);
  });

  it("steps jump at the end of each step", () => {
    expect(applyEase({ steps: 4 }, 0.26)).toBe(0.25);
    expect(applyEase({ steps: 4 }, 1)).toBe(1);
  });

  it("a steps count that is not finite or not positive behaves as one step", () => {
    for (const steps of [NaN, Infinity, -Infinity, 0, -3]) {
      expect(applyEase({ steps }, 0.5)).toBe(0);
      expect(applyEase({ steps }, 0.99)).toBe(0);
      expect(applyEase({ steps }, 1)).toBe(1);
    }
  });

  it("every named ease is an Ease", () => {
    expectTypeOf(EASE).toMatchTypeOf<Record<string, Ease>>();
    for (const ease of Object.values(EASE)) expect(applyEase(ease, 0.5)).toBeGreaterThanOrEqual(0);
  });

  it("a straight bezier is close to linear", () => {
    expect(Math.abs(applyEase({ bezier: [0, 0, 1, 1] }, 0.37) - 0.37)).toBeLessThan(0.001);
  });

  it("the paper ease is mostly done by the middle", () => {
    const y = applyEase(EASE.paper, 0.5);
    expect(y).toBeGreaterThan(0.9);
    expect(y).toBeLessThan(1);
  });

  const all: (Ease | undefined)[] = [undefined, "linear", "hold", { steps: 4 }, ...Object.values(EASE)];

  it("every ease returns 0 at 0 and 1 at 1", () => {
    for (const ease of all) {
      expect(applyEase(ease, 0)).toBe(0);
      expect(applyEase(ease, 1)).toBe(1);
    }
  });

  it("clamps out-of-range input and treats NaN as 0", () => {
    for (const ease of all) {
      expect(applyEase(ease, -0.5)).toBe(0);
      expect(applyEase(ease, 1.5)).toBe(1);
      expect(applyEase(ease, NaN)).toBe(0);
    }
  });
});

describe("sampleTrack", () => {
  const track: Track = {
    id: "x",
    keys: [
      { t: 0.2, v: 10 },
      { t: 0.6, v: 30 },
    ],
  };

  it("holds the first value before the first key and the last after the last", () => {
    expect(sampleTrack(track, 0)).toBe(10);
    expect(sampleTrack(track, 0.2)).toBe(10);
    expect(sampleTrack(track, 0.4)).toBeCloseTo(20, 10);
    expect(sampleTrack(track, 0.6)).toBe(30);
    expect(sampleTrack(track, 1)).toBe(30);
  });

  it("returns a one-key track's value everywhere", () => {
    const one: Track = { id: "one", keys: [{ t: 0.5, v: 7 }] };
    for (const p of [-1, 0, 0.5, 1, 2, NaN]) expect(sampleTrack(one, p)).toBe(7);
  });

  it("two keys at the same t give the later value at and after t, never NaN", () => {
    const jump: Track = {
      id: "jump",
      keys: [
        { t: 0, v: 0 },
        { t: 0.5, v: 1 },
        { t: 0.5, v: 5 },
        { t: 1, v: 9 },
      ],
    };
    expect(sampleTrack(jump, 0.5)).toBe(5);
    expect(sampleTrack(jump, 0.75)).toBe(7);
    for (const p of [-1, 0, 0.25, 0.5, 0.75, 1, 2, NaN]) {
      expect(Number.isFinite(sampleTrack(jump, p))).toBe(true);
    }
  });

  it("returns finite values for out-of-range and NaN progress", () => {
    expect(sampleTrack(track, -1)).toBe(10);
    expect(sampleTrack(track, 2)).toBe(30);
    expect(sampleTrack(track, NaN)).toBe(10);
  });
});

describe("sampleClip and keyTimes", () => {
  const clip: Clip = {
    tracks: [
      { id: "a", keys: [{ t: 0, v: 0 }, { t: 1, v: 10, ease: "hold" }] },
      { id: "b", keys: [{ t: 0.25, v: 4, ease: EASE.step3 }, { t: 0.75, v: 8 }] },
    ],
  };

  it("returns one entry per track id", () => {
    const out = sampleClip(clip, 0.5);
    expect(Object.keys(out).sort()).toEqual(["a", "b"]);
    expect(out.a).toBe(5);
  });

  it("fills and returns the given out object", () => {
    const out: Record<string, number> = {};
    expect(sampleClip(clip, 1, out)).toBe(out);
    expect(out).toEqual({ a: 10, b: 8 });
  });

  it("lists each track's key times", () => {
    expect(keyTimes(clip)).toEqual([
      { id: "a", times: [0, 1] },
      { id: "b", times: [0.25, 0.75] },
    ]);
  });
});
