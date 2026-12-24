import { describe, expect, it } from "vitest";
import { BEATS } from "@/laptop/beats";
import { WORLDS } from "@/laptop/worlds";
import { chordAt, chordFor, CHORDS, clash, LAYERS, LOOP, mixAt, noteFor, notesAt, PLAYER, snap, type Mix } from "./score";

const ticks = Array.from({ length: LOOP * 2 }, (_, t) => t); // twice round: the tune has two halves
const pitched = ticks.flatMap((t) => notesAt(t).filter((n) => !["kick", "snare", "hat"].includes(n.voice)).map((n) => ({ ...n, from: t, to: t + n.len })));
const sounding = (t: number) => pitched.filter((n) => n.from <= t && n.to > t);
/** Everything among these pitches that clashes with what sounds at a tick, in words. */
const clashes = (t: number, pitches: readonly number[]) => sounding(t).flatMap((n) => pitches.filter((p) => clash(p, n.pitch)).map((p) => `tick ${t}: ${p} and ${n.layer} ${n.pitch}`));
const numbers = (m: Mix) => [Math.log(m.cutoff), Math.log(m.low), m.room, m.level, ...LAYERS.map((l) => m.gain[l])];

describe("the harmony", () => {
  it("has no semitone in it at any moment, whoever is playing", () => {
    expect(Math.min(...ticks.map((t) => sounding(t).length))).toBeGreaterThan(0);
    expect(ticks.flatMap((t) => clashes(t, sounding(t).map((n) => n.pitch)))).toEqual([]);
  });

  it("keeps the open fifth of the swells in every chord, and hands the tune over on notes that fit both", () => {
    for (const c of CHORDS) expect([68, 73].map((p) => snap(p, c))).toEqual([68, 73]);
    const held = pitched.filter((n) => n.layer === "tune" && n.to > chordAt(n.from).until);
    expect(held.length).toBeGreaterThan(0);
    for (const n of held) expect([n.from, n.to - 1].map((t) => snap(n.pitch, chordAt(t).chord))).toEqual([n.pitch, n.pitch]);
  });

  it("is played dead straight: only the snare drags, and only the wall is strummed", () => {
    for (const t of ticks) for (const n of notesAt(t)) if (n.voice !== "snare" && n.layer !== "wall") expect(n.at).toBe(0);
  });

  it("lets no note ring into the next chord", () => {
    for (const n of pitched) if (n.layer !== "bass" && n.layer !== "tune") expect(n.to, `${n.layer} at ${n.from}`).toBeLessThanOrEqual(chordAt(n.from).until);
  });

  it("counts Atlas down and lifts it off at the end of its bars: every note sooner, higher and fainter than the last, and in tune with the next chord, which its echo runs into", () => {
    for (const { at } of CHORDS) {
      const run = ticks.slice(at + 16, at + 32).flatMap((t) => notesAt(t).filter((n) => n.layer === "atlas" && n.voice === PLAYER.atlas).map((n) => ({ ...n, from: t })));
      const steps = (of: (n: (typeof run)[number]) => number) => run.slice(1).map((n, i) => of(n) - of(run[i]));
      expect(steps((n) => n.from)).toEqual([5, 4, 3, 2, 1]);
      expect(Math.min(...steps((n) => n.pitch))).toBeGreaterThan(0);
      expect(Math.max(...steps((n) => n.vel))).toBeLessThan(0);
      for (const n of run) for (const c of CHORDS) expect(snap(n.pitch, c)).toBe(n.pitch);
    }
  });

  it("has a note for every part of the machine, and a chord for every number key, that fit whatever is sounding", () => {
    for (const at of CHORDS.flatMap((c) => [c.at, c.at + LOOP])) {
      const pressed = [...ticks.map((i) => noteFor(i, 78, at)), ...[0, 1, 2, 3, 4].map((i) => noteFor(i, 5, at)), noteFor(9, 5, at), noteFor(-1, 0, at), ...WORLDS.flatMap((w) => chordFor(w, at))];
      expect(Math.min(...pressed)).toBeGreaterThan(50); // and every one of them is a number
      expect(clashes(at, pressed)).toEqual([]);
    }
  });

  it("climbs along a row of caps, and spreads a short word over the whole range", () => {
    const row = [0, 1, 2, 3, 4, 5].map((i) => noteFor(i, 66));
    expect([...row].sort((a, b) => a - b)).toEqual(row);
    expect(new Set(row).size).toBe(6);
    expect(noteFor(4, 5) - noteFor(0, 5)).toBeGreaterThan(24);
  });
});

describe("the mix", () => {
  it("has no jumps along the film: a quarter of the step moves it by far less", () => {
    const largest = (steps: number) => {
      const rows = Array.from({ length: steps + 1 }, (_, i) => numbers(mixAt(i / steps, "film")));
      return rows.slice(1).flatMap((row, i) => row.map((v, k) => Math.abs(v - rows[i][k]))).reduce((a, b) => Math.max(a, b)); // too many for Math.max(...)
    };
    expect(largest(8000)).toBeLessThan(largest(2000) / 2);
    expect(largest(8000)).toBeLessThan(0.05);
  });

  it("is muffled and quiet while the lid is shut, at both ends", () => {
    const desk = mixAt(BEATS.desk, "film");
    for (const beat of [BEATS.shut, BEATS.end]) {
      const shut = mixAt(beat, "film");
      expect(shut.cutoff).toBeLessThan(desk.cutoff / 16);
      expect(shut.level).toBeLessThan(desk.level / 2);
    }
  });

  it("lets the drums and the bass go when the machine comes apart and when the plane has left the ground, and gives each world to its own player", () => {
    for (const beat of [BEATS.bang, BEATS["bang.hold"], BEATS.takeoff]) expect(mixAt(beat, "film").gain).toMatchObject({ drums: 0, bass: 0, swell: 1 });
    for (const w of WORLDS)
      for (const beat of [BEATS[w], BEATS[`${w}.hold`]]) {
        const { gain } = mixAt(beat, "film");
        for (const other of WORLDS) expect(gain[other], `${other} in ${w}`).toBeCloseTo(other === w ? 1 : 0, 6);
      }
    expect(new Set(Object.values(PLAYER)).size).toBe(WORLDS.length);
  });

  it("breathes: a world without drums, then one with them, in turn", () => {
    const drums = WORLDS.map((w) => mixAt(BEATS[w], "film").gain.drums > 0);
    expect(drums).toEqual(WORLDS.map((_, i) => i % 2 === 1));
  });

  it("has the wall at its loudest when everything folds back together", () => {
    const steps = Array.from({ length: 1001 }, (_, i) => mixAt(i / 1000, "film").gain.wall);
    expect(mixAt(BEATS.fold, "film").gain.wall).toBeGreaterThan(1);
    expect(Math.max(...steps)).toBeLessThanOrEqual(mixAt(BEATS.fold, "film").gain.wall);
  });

  it("arrives at the end of the film where About begins, and reads anything else as the nearest end", () => {
    expect(mixAt(1, "film")).toEqual(mixAt(0, "about"));
    expect(mixAt(2, "film")).toEqual(mixAt(1, "film"));
    expect(mixAt(NaN, "film")).toEqual(mixAt(0, "film"));
  });

  it("plays About through a small speaker, and opens up again below it, where everybody joins in", () => {
    const [desk, about, rest] = [mixAt(BEATS.desk, "film"), mixAt(1, "about"), mixAt(1, "rest")];
    expect(about.cutoff).toBeLessThan(desk.cutoff / 2);
    expect(about.low).toBeGreaterThan(200);
    expect(rest).toMatchObject({ cutoff: desk.cutoff, low: desk.low });
    for (const w of WORLDS) expect(rest.gain[w]).toBeGreaterThan(0);
  });
});
