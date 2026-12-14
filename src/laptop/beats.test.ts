import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BEATS, SETTLED, STEPS, settleAt, STILLS, newStillMix, stepAt, stillMix, stillOf, type BeatId } from "./beats";

const file = JSON.parse(readFileSync(path.join(process.cwd(), "public/models/mbp13.json"), "utf8")) as { beats: { id: string; at: number }[] };

describe("BEATS", () => {
  it("matches the show file beat for beat, in order", () => {
    expect(Object.entries(BEATS)).toEqual(file.beats.map((b) => [b.id, b.at]));
  });

  it("starts the intro and Work on a beat, and each project's card mid-way through its picture's travel", () => {
    const ats = Object.values(BEATS) as number[];
    for (const s of STEPS.slice(0, 2)) expect(ats, s.id).toContain(s.from);
    const hold = (id: string) => BEATS[`${id}.hold` as keyof typeof BEATS];
    const arrive = (id: string) => BEATS[id as keyof typeof BEATS];
    const prev = ["bang", "takar", "arus", "siteos", "pixy"];
    ["takar", "arus", "siteos", "pixy", "fold"].forEach((id, i) => {
      const step = STEPS.find((s) => s.id === (id === "fold" ? "outro" : id))!;
      expect(step.from, id).toBeCloseTo((hold(prev[i]) + arrive(id)) / 2, 4);
    });
  });
});

describe("stepAt", () => {
  it("is the last step whose from is at or before p", () => {
    expect(stepAt(0)).toBe("intro");
    expect(stepAt(0.2)).toBe("intro"); // the boot and the desktop play under the statement
    expect(stepAt(0.284)).toBe("intro");
    expect(stepAt(0.285)).toBe("work");
    expect(stepAt(0.344)).toBe("work");
    expect(stepAt(0.375)).toBe("takar"); // takar's picture has arrived and its card has been up since .345
    expect(stepAt(0.474)).toBe("takar");
    expect(stepAt(0.475)).toBe("arus");
    expect(stepAt(0.6)).toBe("arus"); // arus's window is leaving, its card not yet
    expect(stepAt(0.65)).toBe("siteos");
    expect(stepAt(0.8)).toBe("pixy");
    expect(stepAt(0.93)).toBe("outro");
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
    expect(BEATS.shut).toBeLessThan(BEATS.open);
    expect(BEATS.open).toBeLessThan(BEATS.boot);
    expect(BEATS.boot).toBeLessThan(BEATS.booted);
    expect(BEATS.booted).toBeLessThan(BEATS.login);
    expect(BEATS.login).toBeLessThan(BEATS.desk);
    expect(BEATS.desk).toBeLessThan(BEATS.bang);
  });
});

describe("stills", () => {
  it("are the ten rendered pictures, in the show's order", () => {
    expect(STILLS).toEqual(["shut", "open", "boot", "desk", "bang", "takar", "arus", "siteos", "pixy", "fold"]);
  });

  it("maps every beat to the still that shows it", () => {
    const want: Record<BeatId, string> = {
      shut: "shut", open: "open", boot: "open", booted: "boot", login: "boot", desk: "desk", bang: "bang", "bang.hold": "bang",
      takar: "takar", "takar.hold": "takar", arus: "arus", "arus.hold": "arus", siteos: "siteos", "siteos.hold": "siteos",
      pixy: "pixy", "pixy.hold": "pixy", fold: "fold", end: "shut",
    };
    for (const id of Object.keys(BEATS) as BeatId[]) expect(stillOf(id), id).toBe(want[id]);
  });

  it("names a rendered still for every beat", () => {
    for (const id of Object.keys(BEATS) as BeatId[]) expect(STILLS, id).toContain(stillOf(id));
  });
});

describe("stillMix", () => {
  const at = (p: number) => ({ ...stillMix(p, newStillMix()) });

  it("is one still at a beat", () => {
    expect(at(0)).toEqual({ a: "shut", b: "shut", weight: 0 });
    expect(at(0.375)).toEqual({ a: "takar", b: "takar", weight: 0 });
    expect(at(1)).toEqual({ a: "shut", b: "shut", weight: 0 });
  });

  it("holds one still through a hold, and through open..boot and booted..login, which share a still", () => {
    expect(at(0.11)).toEqual({ a: "open", b: "open", weight: 0 }); // the black display before the bar appears
    expect(at(0.178)).toEqual({ a: "boot", b: "boot", weight: 0 }); // the full bar, before the cut to the desktop
    for (const p of [0.3, 0.4, 0.54, 0.67, 0.8]) expect(at(p).weight, String(p)).toBe(0);
    expect(at(0.4).a).toBe("takar");
  });

  it("cross-fades linearly between two beats' stills", () => {
    expect(at(0.05)).toEqual({ a: "shut", b: "open", weight: expect.closeTo(0.5, 6) });
    expect(at(0.1475)).toEqual({ a: "open", b: "boot", weight: expect.closeTo(0.5, 6) });
    expect(at(0.1975)).toEqual({ a: "boot", b: "desk", weight: expect.closeTo(0.5, 6) });
    expect(at(0.25)).toEqual({ a: "desk", b: "bang", weight: expect.closeTo(0.5, 6) });
    expect(at(0.475)).toEqual({ a: "takar", b: "arus", weight: expect.closeTo(0.5, 6) });
    expect(at(0.8825)).toEqual({ a: "pixy", b: "fold", weight: expect.closeTo(0.5, 6) });
    expect(at(0.965)).toEqual({ a: "fold", b: "shut", weight: expect.closeTo(0.5, 6) });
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

describe("settleAt", () => {
  it("leaves the boot, the resting spans and the outro where they are", () => {
    for (const p of [0, 0.1, BEATS.login, BEATS.desk, BEATS.bang, 0.3, BEATS["takar.hold"], BEATS.arus, 0.95, 1, NaN]) expect(settleAt(p)).toBeNull();
  });
  it("sends a stop in a grey area to the nearer edge of the spans around it", () => {
    expect(settleAt(0.46)).toBe(BEATS["takar.hold"]);
    expect(settleAt(0.49)).toBe(BEATS.arus);
    expect(settleAt(0.23)).toBe(BEATS.desk);
    expect(settleAt(0.28)).toBe(BEATS.bang);
    expect(settleAt(0.9)).toBe(BEATS.fold);
  });
  it("only ever lands on a resting point", () => {
    const edges = new Set(SETTLED.flat());
    for (let k = 0; k <= 1000; k++) {
      const to = settleAt(k / 1000);
      if (to !== null) expect(edges.has(to)).toBe(true);
    }
  });
});
