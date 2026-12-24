/**
 * The five worlds the film goes through, and when each part of them happens. The red esc key gets out of the laptop
 * and has a day out: an event in the morning (Forma), lunch (Takar), an afternoon on the water (Arus), a shop (SiteOS),
 * a photo at sunset (Pixy), then night, which is where About begins. Each world is one object built from the laptop's own parts, signed with a word in
 * its loose caps; it opens out of its number key's own square and covers the world before it.
 *
 * Everything here is a pure function of the picture's progress v (stage.ts onProgress), so the page, the scene and the
 * sound agree on the moment.
 */
import { clamp01 } from "@/motion/progress";
import { BEATS, type BeatId, type StepId } from "./beats";

export const WORLDS = ["forma", "takar", "arus", "siteos", "pixy"] as const;
export type World = (typeof WORLDS)[number];

export const WORD: Record<World, string> = { forma: "VOTE", takar: "LUNCH", arus: "FLOW", siteos: "OPEN", pixy: "SMILE" };

/**
 * The number key at its beat: square to the lens in the middle of the picture, `wide` or `tall` of the picture's width
 * across and `ratio` of that high. tools/film.mjs poses the cap to these numbers and the world's opening starts as this square.
 */
export const KEY = { wide: 0.2, tall: 0.34, ratio: 0.975 } as const;

/**
 * The room at night, seen from behind the person at the desk: the last print's picture and the first frame of About.
 * The number goes up with every new render: browsers keep these files for a day (next.config.mjs).
 */
export const ROOM = { src: "/laptop/night.webp?v=4", small: "/laptop/night-960.webp?v=4", width: 1440, height: 810 } as const;

const span = (v: number, from: number, to: number) => clamp01((v - from) / (to - from));
/** The point t of the way from one beat to another. */
const between = (a: BeatId, b: BeatId, t: number) => BEATS[a] + (BEATS[b] - BEATS[a]) * t;
const out = (t: number) => 1 - (1 - t) ** 3;
const inOut = (t: number) => t * t * (3 - 2 * t);

/** 0 until the world's number key is pressed, 1 once the world covers the stage. */
export const opened = (w: World, v: number) => out(span(v, BEATS[`${w}.key`], between(`${w}.key`, w, 0.72)));
/** 0..1 while the world's object is put together: the letters of its name arrive over this, linearly. */
export const arrived = (w: World, v: number) => span(v, between(`${w}.key`, w, 0.3), BEATS[w]);
/** The world whose ground covers the stage's middle at v; null before the first one opens and once it is night. */
export function worldAt(v: number): World | null {
  if (night(v) >= 1) return null;
  for (let i = WORLDS.length - 1; i >= 0; i--) if (v > BEATS[`${WORLDS[i]}.key`]) return WORLDS[i];
  return null;
}

/** The wall of the replaced word behind the machine: 0 to 1 as it builds up from the foot, while the machine starts. */
export const walled = (v: number) => inOut(span(v, between("boot", "booted", 0.4), between("login", "desk", 0.6)));

const BURST = between("desk", "bang", 0.72);
/** The burst behind the machine as it comes apart: 0 not there, 1 full. */
export const star = (v: number) => out(span(v, BURST, between("bang", "bang.hold", 0.2)));
/** How far it has turned, in radians: it spins in, then turns on as the parts hang there. */
export const turned = (v: number) => (1 - star(v)) * -0.6 + (v - (BEATS.bang + BEATS["bang.hold"]) / 2) * 5.68;
/** Where the first world begins: the machine is no longer just apart. */
export const FIRST: BeatId = `${WORLDS[0]}.key`;
/** Its shock front on the way outwards, 0..1; and its blades flying off, 0..1: the first world opens over a bare ground. */
export const shock = (v: number) => 1 - (1 - span(v, BURST, BEATS[FIRST])) ** 2.2;
export const blown = (v: number) => span(v, between("bang", "bang.hold", 0.85), BEATS[FIRST]) ** 1.7;
/** Pixy's flash: it comes as the world arrives, so its key opens on the bare ground, and goes as night falls. 0 there, 1 gone. */
export const sunk = (v: number) => 1 - out(arrived("pixy", v)) + inOut(span(v, BEATS["pixy.hold"], between("shutter", "fold", 0.4)));
/** Night opening out of the camera's lens: 0 not yet, 1 all of the stage. */
export const night = (v: number) => inOut(span(v, BEATS.shutter, between("shutter", "fold", 0.5)));
/** The last print: 0..1 as it drops in, then 0..1 as it grows to fill the stage and becomes About's scene. */
export const dropped = (v: number) => out(span(v, between("shutter", "fold", 0.45), BEATS.fold));
export const grown = (v: number) => inOut(span(v, BEATS.end, BEATS.room));

/** Which step's words may show at v: a project's only while its own ground is behind them, "" while the film cuts. */
export function textAt(v: number): StepId | "" {
  if (v < BEATS.booted) return "intro"; // the statement's last word is still falling past the machine as it boots
  if (v >= between("desk", "bang", 0.8) && v < between("bang.hold", FIRST, 0.3)) return "work";
  for (let i = 0; i < WORLDS.length; i++) {
    const w = WORLDS[i];
    const leaves = i + 1 < WORLDS.length ? between(`${w}.hold`, `${WORLDS[i + 1]}.key`, 0.12) : between("pixy.hold", "shutter", 0.3);
    if (v >= between(`${w}.key`, w, 0.62) && v < leaves) return w;
  }
  return v >= between("shutter", "fold", 0.5) && v < between("end", "room", 0.15) ? "outro" : "";
}
