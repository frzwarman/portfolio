import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BEATS, LENGTH, STEPS } from "./beats";
import { arrived, dropped, grown, night, opened, star, sunk, textAt, WORD, worldAt, WORLDS } from "./worlds";

const steps = Array.from({ length: 1801 }, (_, i) => i / 1800);

describe("the five worlds", () => {
  it("each opens from its key to its arrival, and covers the stage before its object is complete", () => {
    for (const w of WORLDS) {
      expect(opened(w, BEATS[`${w}.key`])).toBe(0);
      expect(opened(w, BEATS[w])).toBe(1);
      expect(arrived(w, BEATS[`${w}.key`])).toBe(0);
      expect(arrived(w, BEATS[w])).toBe(1);
      for (const v of steps) if (opened(w, v) >= 1) expect(v).toBeGreaterThan(BEATS[`${w}.key`]);
    }
  });

  it("never run backwards along the film", () => {
    for (const f of [star, night, dropped, grown, ...WORLDS.map((w) => (v: number) => opened(w, v))])
      steps.slice(1).forEach((v, i) => expect(f(v)).toBeGreaterThanOrEqual(f(steps[i])));
  });

  it("Pixy's key opens in its own pink: the sun comes up after that, stands through the hold and sets", () => {
    for (const v of steps) if (opened("pixy", v) < 0.8) expect(sunk(v), String(v)).toBe(1);
    expect([BEATS.pixy, BEATS["pixy.hold"], BEATS.fold].map(sunk)).toEqual([0, 0, 1]);
  });

  it("are held one at a time, and the night comes after the last", () => {
    expect(worldAt(BEATS.bang)).toBeNull();
    for (const w of WORLDS) for (const v of [BEATS[w], BEATS[`${w}.hold`]]) expect(worldAt(v)).toBe(w);
    expect(night(BEATS["pixy.hold"])).toBe(0);
    expect(night(BEATS.fold)).toBe(1);
    expect(worldAt(BEATS.fold)).toBeNull();
    expect(grown(1)).toBe(1);
  });
});

describe("the words", () => {
  it("of a project show only on its own ground, all through its hold", () => {
    for (const v of steps) {
      const t = textAt(v);
      const w = WORLDS.find((x) => x === t);
      if (w) {
        expect(worldAt(v), String(v)).toBe(w);
        expect(opened(w, v), String(v)).toBeGreaterThan(0.95);
      }
      if (t === "outro") expect(night(v), String(v)).toBeCloseTo(1, 6);
    }
    for (const w of WORLDS) for (const v of [BEATS[w], BEATS[`${w}.hold`]]) expect(textAt(v)).toBe(w);
  });

  it("come in the order of the track, each once, with a cut between projects", () => {
    const seen = steps.map(textAt).filter((t, i, all) => t !== all[i - 1]);
    expect(seen.filter(Boolean)).toEqual(STEPS.map((s) => s.id));
    expect(seen).toEqual(["intro", "", "work", "", "forma", "", "takar", "", "arus", "", "siteos", "", "pixy", "", "outro", ""]);
  });

  it("signed on each object can be spelled with the laptop's own caps, every letter once", () => {
    for (const word of Object.values(WORD)) expect(new Set(word).size, word).toBe(word.length);
  });
});

it("the pin's length in CSS is the film's", () => {
  expect(readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8")).toContain(`--laptop-len: ${LENGTH}svh`);
});
