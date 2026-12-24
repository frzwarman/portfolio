import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BEATS, BEAT_SLACK, STEPS, STILLS, newStillMix, stepAt, stillMix, stillOf, stillSrc, type BeatId } from "./beats";
import { WORLDS } from "./worlds";

const file = JSON.parse(readFileSync(path.join(process.cwd(), "public/models/mbp13.json"), "utf8")) as {
  beats: { id: string; at: number }[];
  nodes: string[];
  poses: Record<string, number[][]>;
};

describe("BEATS", () => {
  it("matches the show file beat for beat, in order", () => {
    expect(Object.entries(BEATS)).toEqual(file.beats.map((b) => [b.id, b.at]));
  });

  it("starts each project at its number key, and the last step when it is night", () => {
    const from = Object.fromEntries(STEPS.map((s) => [s.id, s.from]));
    expect(from.intro).toBe(BEATS.shut);
    expect(from.work).toBe(BEATS.bang);
    for (const w of WORLDS) expect(from[w], w).toBe(BEATS[`${w}.key`]);
    expect(from.outro).toBeCloseTo((BEATS.shutter + BEATS.fold) / 2, 3);
  });
});

describe("a project's hold", () => {
  it("brings its own window forward and tucks the other four away (tools/film.mjs)", () => {
    const windows = file.nodes.flatMap((name, row) => (name.startsWith("Lp_Win_") ? [{ slug: name.slice("Lp_Win_".length), row }] : []));
    expect(windows.map((w) => w.slug).sort()).toEqual(["arus", "forma", "pixy", "siteos", "takar"]);
    for (const held of windows)
      for (const beat of [held.slug, `${held.slug}.hold`])
        for (const w of windows) {
          const scale = file.poses[beat][w.row][7];
          if (w === held) expect(scale, `${w.slug} at ${beat}`).toBeGreaterThan(1);
          else expect(scale, `${w.slug} at ${beat}`).toBeLessThan(0.01);
        }
  });
});

describe("stepAt", () => {
  it("is the last step whose from is at or before p", () => {
    STEPS.forEach((step, i) => {
      expect(stepAt(step.from), step.id).toBe(step.id);
      if (i) expect(stepAt(step.from - 2 * BEAT_SLACK), `before ${step.id}`).toBe(STEPS[i - 1].id);
    });
    expect(stepAt(BEATS.desk)).toBe("intro"); // the boot and the desktop play before Work
    for (const w of WORLDS) for (const beat of [w, `${w}.hold`] as const) expect(stepAt(BEATS[beat]), beat).toBe(w);
    expect(stepAt(1)).toBe("outro");
  });

  it("clamps and reads NaN as 0", () => {
    expect(stepAt(-1)).toBe("intro");
    expect(stepAt(NaN)).toBe("intro");
    expect(stepAt(7)).toBe("outro");
  });
});

describe("boot", () => {
  it("opens, boots and logs in, in that order, before the desktop", () => {
    expect(BEATS.shut).toBeLessThan(BEATS.tongue);
    expect(BEATS.tongue).toBeLessThan(BEATS.open);
    expect(BEATS.open).toBeLessThan(BEATS.boot);
    expect(BEATS.boot).toBeLessThan(BEATS.booted);
    expect(BEATS.booted).toBeLessThan(BEATS.login);
    expect(BEATS.login).toBeLessThan(BEATS.desk);
    expect(BEATS.desk).toBeLessThan(BEATS.bang);
  });
});

describe("stills", () => {
  it("are the eleven rendered pictures, in the show's order", () => {
    expect(STILLS).toEqual(["shut", "open", "boot", "desk", "bang", "forma", "takar", "arus", "siteos", "pixy", "fold"]);
  });

  it("maps every beat to the still that shows it", () => {
    const want: Record<BeatId, string> = {
      shut: "shut", tongue: "shut", open: "open", boot: "open", booted: "boot", login: "boot", desk: "desk", bang: "bang", "bang.hold": "bang",
      "forma.key": "bang", forma: "forma", "forma.hold": "forma", "takar.key": "forma", takar: "takar", "takar.hold": "takar", "arus.key": "takar", arus: "arus", "arus.hold": "arus",
      "siteos.key": "arus", siteos: "siteos", "siteos.hold": "siteos", "pixy.key": "siteos", pixy: "pixy", "pixy.hold": "pixy",
      shutter: "pixy", fold: "fold", end: "shut", room: "shut",
    };
    for (const id of Object.keys(BEATS) as BeatId[]) expect(stillOf(id), id).toBe(want[id]);
  });

  it("names a rendered still for every beat", () => {
    for (const id of Object.keys(BEATS) as BeatId[]) expect(STILLS, id).toContain(stillOf(id));
  });
});

// the pictures are cached for a day (next.config.mjs): redone under the same address, the old one went on showing
describe("stillSrc", () => {
  it("gives a still an address that names its render", () => {
    expect(stillSrc("wide", "arus")).toMatch(/^\/laptop\/wide\/arus\.webp\?v=\d+$/);
    expect(stillSrc("tall", "shut")).toMatch(/^\/laptop\/tall\/shut\.webp\?v=\d+$/);
  });
});

describe("stillMix", () => {
  const at = (p: number) => ({ ...stillMix(p, newStillMix()) });

  it("is one still at a beat", () => {
    expect(at(0)).toEqual({ a: "shut", b: "shut", weight: 0 });
    expect(at(BEATS.takar)).toEqual({ a: "takar", b: "takar", weight: 0 });
    expect(at(1)).toEqual({ a: "shut", b: "shut", weight: 0 });
  });

  const ids = Object.keys(BEATS) as BeatId[];
  const travels = ids.slice(1).map((to, i) => ({ from: ids[i], to, mid: (BEATS[ids[i]] + BEATS[to]) / 2 }));

  it("holds one still between two beats that share one: through a hold, and on to the next number key", () => {
    const still = travels.filter(({ from, to }) => stillOf(from) === stillOf(to));
    for (const w of WORLDS) expect(still.map((t) => t.from), w).toContain(w);
    for (const { from, mid } of still) expect(at(mid), from).toEqual({ a: stillOf(from), b: stillOf(from), weight: 0 });
  });

  it("cross-fades linearly between two beats' stills: each world's comes in after its number key", () => {
    const fades = travels.filter(({ from, to }) => stillOf(from) !== stillOf(to));
    for (const w of WORLDS) expect(fades.map((t) => t.from), w).toContain(`${w}.key`);
    for (const { from, to, mid } of fades) expect(at(mid), `${from} to ${to}`).toEqual({ a: stillOf(from), b: stillOf(to), weight: expect.closeTo(0.5, 6) });
  });

  it("is safe outside 0..1 and for NaN", () => {
    expect(at(-3)).toEqual({ a: "shut", b: "shut", weight: 0 });
    expect(at(NaN)).toEqual({ a: "shut", b: "shut", weight: 0 });
    expect(at(4)).toEqual({ a: "shut", b: "shut", weight: 0 });
  });

  it("writes into the object it is given and returns it", () => {
    const out = newStillMix();
    expect(stillMix(0.5, out)).toBe(out);
    expect(stillMix(0.1, out)).toBe(out);
  });
});

