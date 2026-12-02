import { describe, expect, it } from "vitest";
import { clamp01, scrollForProgress, sectionProgress, window01 } from "./progress";

describe("clamp01", () => {
  it("clamps and treats NaN as 0", () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(NaN)).toBe(0);
  });
});

describe("sectionProgress", () => {
  it("runs from the section top reaching the viewport top to its bottom reaching the viewport bottom", () => {
    expect(sectionProgress(0, 1000, 3000, 1000)).toBe(0);
    expect(sectionProgress(1000, 1000, 3000, 1000)).toBe(0);
    expect(sectionProgress(2000, 1000, 3000, 1000)).toBe(0.5);
    expect(sectionProgress(3000, 1000, 3000, 1000)).toBe(1);
    expect(sectionProgress(9999, 1000, 3000, 1000)).toBe(1);
  });

  it("is a step at the section top when the section is no taller than the viewport", () => {
    expect(sectionProgress(999, 1000, 800, 1000)).toBe(0);
    expect(sectionProgress(1000, 1000, 800, 1000)).toBe(1);
  });
});

describe("scrollForProgress", () => {
  it("inverts sectionProgress", () => {
    expect(scrollForProgress(0.5, 1000, 3000, 1000)).toBe(2000);
    for (const p of [0, 0.25, 1]) {
      expect(sectionProgress(scrollForProgress(p, 1000, 3000, 1000), 1000, 3000, 1000)).toBe(p);
    }
  });
});

describe("window01", () => {
  it("maps a sub-range of progress to 0..1", () => {
    expect(window01(0.5, 0.25, 0.75)).toBe(0.5);
    expect(window01(0.1, 0.25, 0.75)).toBe(0);
    expect(window01(0.9, 0.25, 0.75)).toBe(1);
  });

  it("is a step at start when the window is empty", () => {
    expect(window01(0.5, 0.5, 0.5)).toBe(1);
    expect(window01(0.49, 0.5, 0.5)).toBe(0);
  });
});
