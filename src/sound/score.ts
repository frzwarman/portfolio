/**
 * What the laptop plays: eight slow bars in C sharp minor, written for this site, and how loud each player is along the
 * page. Pure data and pure functions, no Web Audio (engine.ts plays it), so the harmony can be checked by rule.
 *
 * Time is counted in ticks (sixteenth notes, dead straight), pitch in MIDI numbers (60 is middle C).
 *
 * Every part has to work over every other, because the scroll decides who is playing. Three rules see to that:
 * - each chord names one major pentatonic scale, which has no semitones in it, and every part except the wall and the
 *   bass takes its notes from that scale (snap);
 * - a note that would sit a semitone, or a semitone and some octaves, from a note of the chord is left out (fits);
 * - a part's notes stop when the chord changes, so nothing rings on over the wrong harmony. Only the tune holds over, on
 *   notes that fit both chords.
 */
import { BEATS, type BeatId } from "@/laptop/beats";
import { night, opened, WORLDS, type World } from "@/laptop/worlds";
import { clamp01, window01 } from "@/motion/progress";

export const BPM = 76;
/** One tick, in seconds. */
export const TICK = 60 / BPM / 4;
/** The loop: eight bars of sixteen ticks. Everything comes back after one, the tune after two. */
export const LOOP = 128;
export const LAYERS = ["drums", "bass", "wall", "tune", "swell", "air", ...WORLDS] as const;
export type Layer = (typeof LAYERS)[number];
/** The sounds the engine makes. A layer may use several, and two layers may share one. */
export type Voice = "kick" | "snare" | "hat" | "bass" | "wall" | "breath" | "swell" | "pick" | "string" | "pulse" | "glass" | "cap" | "click";
/** What each world is played on. */
export const PLAYER: Record<World, Voice> = { forma: "cap", takar: "pick", arus: "string", siteos: "pulse", pixy: "glass" };

/** pitch is a MIDI number; at (from the tick it belongs to) and len are in ticks; vel is 0 to 1. */
export type Note = { layer: Layer; voice: Voice; pitch: number; at: number; len: number; vel: number };

type Chord = { at: number; root: number; keys: readonly number[]; scale: number };
/**
 * at: the tick it starts on. root: its bottom note, for the wall. keys: how the guitars hold it above that, voiced so that
 * every string moves a step or two to the next chord, or not at all. scale: where the pentatonic that goes with it starts
 * (0 is C). The bottom climbs by semitones, A, A sharp, B, C sharp, while C sharp and G sharp go through all four.
 */
export const CHORDS: readonly Chord[] = [
  { at: 0, root: 49, keys: [56, 61, 64, 75], scale: 11 }, // C sharp minor, with the second on top
  { at: 32, root: 45, keys: [52, 61, 68, 71], scale: 4 }, // A major 9
  { at: 64, root: 46, keys: [54, 61, 68, 70], scale: 6 }, // F sharp with a second, over its third: the one warm chord
  { at: 96, root: 47, keys: [54, 61, 64, 71], scale: 4 }, // B suspended, which leans back to the first
];

/** The chord sounding at a tick, and the tick (counted from the same start) at which the next one takes over. */
export function chordAt(tick: number): { chord: Chord; until: number } {
  const t = ((tick % LOOP) + LOOP) % LOOP;
  let i = CHORDS.length - 1;
  while (CHORDS[i].at > t) i--;
  return { chord: CHORDS[i], until: tick - t + (CHORDS[i + 1]?.at ?? LOOP) };
}

/** Two pitches clash when the upper one is a semitone above the lower one, give or take octaves. A major seventh does not: two of these chords are built on it. */
export const clash = (a: number, b: number) => Math.abs(a - b) % 12 === 1;

const PENTATONIC = [0, 2, 4, 7, 9];
const fits = (pitch: number, { keys, scale }: Chord) => PENTATONIC.includes((((pitch - scale) % 12) + 12) % 12) && !keys.some((k) => clash(pitch, k));

/** The pitch nearest to the one asked for that fits the chord (the upper of two as near). */
export function snap(pitch: number, chord: Chord): number {
  for (let d = 0; ; d++) for (const p of [pitch + d, pitch - d]) if (fits(p, chord)) return p;
}

/** The pushed parts play between these pitches. */
const PART = { low: 60, high: 89 };
/**
 * The pitch of part `index` of `count` over the chord at a tick. A few parts are spread over the whole range. A lot of
 * them (a keyboard) climb the scale one step per part and start again at the bottom, so a hand drawn along a row of keys
 * plays a run.
 */
export function noteFor(index: number, count: number, tick = 0): number {
  const { chord } = chordAt(tick);
  const ladder: number[] = [];
  for (let p = PART.low; p <= PART.high; p++) if (fits(p, chord)) ladder.push(p);
  const i = Math.max(0, Math.round(index)) || 0;
  const last = Math.max(1, count - 1);
  return ladder[count > ladder.length ? i % ladder.length : Math.round((Math.min(i, last) / last) * (ladder.length - 1))];
}

/** How far up each player holds a chord, in semitones: where the rest of its part lies. */
const UP: Record<World, number> = { forma: 12, takar: 0, arus: 0, siteos: 12, pixy: 24 };
/** What a world's number key plays when it is pressed: the chord at a tick, lowest first, in that world's register and in notes that fit. */
export function chordFor(world: World, tick: number): number[] {
  const { chord } = chordAt(tick);
  return chord.keys.map((pitch) => snap(pitch + UP[world], chord));
}

// ---------- the parts ----------

/** [tick, pitch, length], one bar to a line: the root and little else, then a step towards the next one. */
const BASS: readonly (readonly [number, number, number])[] = [
  [0, 37, 6], [6, 37, 2], [8, 37, 6], [14, 44, 2],
  [16, 37, 6], [22, 37, 2], [24, 37, 4], [28, 35, 4],
  [32, 33, 6], [38, 33, 2], [40, 33, 6], [46, 40, 2],
  [48, 33, 6], [54, 33, 2], [56, 33, 4], [60, 40, 4],
  [64, 34, 6], [70, 34, 2], [72, 34, 6], [78, 42, 2],
  [80, 34, 6], [86, 34, 2], [88, 30, 4], [92, 34, 4],
  [96, 35, 6], [102, 35, 2], [104, 35, 6], [110, 42, 2],
  [112, 35, 6], [118, 35, 2], [120, 42, 4], [124, 35, 4],
];
/** When the wall is struck, [tick of the bar, length, loudness]: a bar that leans forward and a bar that stands still in turn. */
const STRUM: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0, 10, 1], [10, 6, 0.8]],
  [[0, 16, 0.95]],
];
/** The tune, [tick, pitch, length], a chord to a line. Two of them take turns, so it is sixteen bars before anything comes back. */
const TUNES: readonly (readonly (readonly [number, number, number])[])[] = [
  // up to C sharp and down again, each time from somewhere else
  [
    [6, 68, 6], [12, 71, 4], [16, 73, 14],
    [36, 71, 6], [42, 68, 6], [48, 66, 14],
    [68, 68, 6], [74, 70, 6], [80, 73, 14],
    [100, 71, 6], [106, 66, 6], [112, 68, 20],
  ],
  // later, longer and lower, until there is only breath left
  [
    [12, 73, 8], [20, 75, 11],
    [44, 73, 6], [50, 71, 12],
    [76, 70, 6], [82, 68, 20],
    [108, 66, 6], [114, 64, 12],
  ],
];
/** Drums, two bars each, a character to a tick: a digit is how hard, a dot is a rest. The last number is how long they ring, in ticks. */
const DRUMS: readonly (readonly [Layer, Voice, number, number, string])[] = [
  ["drums", "kick", 60, 3, "9.....6...8.....9.....6...8...4."],
  ["drums", "snare", 60, 6, "....9.......9.......9.......9..."],
  ["drums", "hat", 60, 2, "..4...4...4...4...4...4...4...4."],
  ["drums", "hat", 48, 12, "7..............................."], // the same cymbal, slower: a big one
  ["siteos", "kick", 67, 1, "9.......9.......9.......9.....5."], // and a machine: the same drums faster, cut short
  ["siteos", "snare", 70, 1, "....8.......8.......8.......8..5"],
  ["siteos", "hat", 74, 1, "5.3.5.335.3.5.335.3.5.335.3.5333"],
];
/** The players' own figures, two bars each: [tick, pitch, length, loudness, voice if it is not the player's own]. snap() bends a pitch to each chord. */
const FIGURES: Partial<Record<World, readonly (readonly [number, number, number, number, Voice?])[]>> = {
  // the caps themselves, as guests come in: first one here and one there, then from all over the hall at once. Off the bar
  // line, where everybody else is: a phone only has so many notes (engine.test.ts)
  forma: [
    [2, 61, 4, 1], [7, 68, 3, 0.6], [11, 73, 3, 0.7],
    [18, 66, 3, 0.9], [20, 75, 2, 0.5], [21, 71, 2, 0.65], [23, 80, 2, 0.55], [24, 68, 2, 0.9], [25, 78, 2, 0.6], [26, 73, 2, 0.75], [27, 83, 2, 0.8], [28, 85, 2, 1],
  ],
  // a bass guitar high up its neck, in even eighths
  takar: [
    [0, 56, 2, 1], [2, 56, 2, 0.7], [4, 61, 2, 0.8], [6, 63, 2, 0.8], [8, 66, 4, 1], [12, 63, 2, 0.7], [14, 61, 2, 0.8],
    [16, 56, 2, 1], [18, 56, 2, 0.7], [20, 61, 2, 0.8], [22, 59, 2, 0.8], [24, 68, 2, 1], [26, 66, 2, 0.8], [28, 63, 2, 0.8], [30, 59, 2, 0.7],
  ],
  // a row of twelve steps against bars of sixteen, on a machine that does not care
  siteos: Array.from({ length: 32 }, (_, i) => [i, [68, 80, 73, 68, 78, 71, 68, 85, 73, 80, 66, 78][i % 12], 1, i % 4 ? 0.65 : 0.9] as const),
  // glass, far apart, and between two of them something that swells backwards
  pixy: [
    [0, 92, 14, 0.9], [6, 87, 8, 0.6], [14, 85, 18, 0.7], [20, 90, 12, 0.5],
    [2, 80, 12, 0.9, "swell"], [18, 85, 14, 0.9, "swell"],
  ],
};

/** Every note that starts on a tick, for all the layers. The engine leaves out the layers nobody can hear. */
export function notesAt(tick: number): Note[] {
  const t = ((tick % LOOP) + LOOP) % LOOP;
  const { chord, until } = chordAt(t);
  const notes: Note[] = [];
  const add = (layer: Layer, voice: Voice, pitch: number, len: number, vel: number, at = 0) => notes.push({ layer, voice, pitch, at, len, vel });

  for (const [layer, voice, pitch, len, bars] of DRUMS) {
    const hit = Number(bars[t % 32]);
    // the player's snare drags a little behind the beat, the machine's does not
    if (hit) add(layer, voice, pitch, len, hit / 9, layer === "drums" && voice === "snare" ? 0.07 : 0);
  }
  for (const [at, pitch, len] of BASS) if (at === t) add("bass", "bass", pitch, len, len > 2 ? 0.9 : 0.65);
  for (const [at, len, vel] of STRUM[(t >> 4) & 1])
    // struck lowest string first, as a hand would
    if (at === t % 16) [chord.root, ...chord.keys].forEach((pitch, i) => add("wall", "wall", pitch, len, vel, i * 0.12));
  for (const [at, pitch, len] of TUNES[Math.floor(tick / LOOP) & 1]) if (at === t) add("tune", "breath", pitch, len, 0.95);
  // out of nothing and gone at the bar line: first the top of the chord, then the open fifth that all of them share
  if (t % 16 === 0) for (const pitch of t % 32 ? [68, 73] : chord.keys.slice(-2)) add("swell", "swell", pitch, 16, 0.8);

  for (const world of WORLDS)
    for (const [at, pitch, len, vel, voice = PLAYER[world]] of FIGURES[world] ?? []) if (at === t % 32) add(world, voice, snap(pitch, chord), Math.min(len, until - t), vel);
  // plucked strings in one unbroken wave: up and down two octaves every twelve ticks, so its crest falls on a different
  // beat each time round, like water against a wall
  const wave = (1 - Math.cos((t * Math.PI) / 6)) / 2;
  add("arus", "string", snap(Math.round(61 + 24 * wave), chord), Math.min(6, until - t), t % 3 ? 0.55 : 0.8);
  return notes;
}

// ---------- the mix ----------

export type Place = "film" | "about" | "rest";
/** cutoff and low: the highest and lowest frequency let through, in Hz. room: how much reverb. level: overall. gain: each player, 1 being its usual loudness. */
export type Mix = { cutoff: number; low: number; room: number; level: number; gain: Record<Layer, number> };

//             cutoff  low  room  level drums bass  wall  tune  swell air   the five players together
type Row = readonly [number, number, number, number, number, number, number, number, number, number, number];
/** The small amplifier on the shelf, in a room at night. */
const ABOUT: Row = [3400, 280, 1.08, 0.72, 0.6, 0.9, 1, 0.8, 0.6, 1, 0];
/** The next morning, the page below About: everybody is still there, a little softer than on the desk, and the caps of HELLO ring over them. */
const REST: Row = [16000, 20, 0.61, 0.8, 0.9, 1, 0.9, 0.9, 0.6, 0.5, 0.3];
/**
 * The film: a row holds from one beat to another, and from there to the next row it is a straight line (an even glide in
 * pitch for the two frequencies). It breathes: every world with drums has one without beside it.
 */
const FILM: readonly (readonly [BeatId, BeatId, Row])[] = [
  ["shut", "shut", [640, 20, 0.41, 0.48, 0.9, 1, 1, 0.6, 0.4, 0.5, 0]], // behind a closed lid, but not so far that a phone, which has nothing under 450 Hz, seems silent at the first press
  ["open", "open", [2600, 20, 0.47, 0.76, 0.9, 1, 1, 0.7, 0.5, 0.5, 0]],
  ["booted", "booted", [9000, 20, 0.54, 1, 1, 1, 0.9, 0.8, 0.5, 0.5, 0]],
  ["desk", "desk", [16000, 20, 0.54, 1, 1, 1, 0.9, 0.9, 0.5, 0.5, 0.25]], // the five windows are on the screen: their players tune up
  ["bang", "bang.hold", [16000, 20, 1.22, 0.95, 0, 0, 0.5, 0.4, 1, 0.5, 0.35]], // apart: no drums, no bass, nothing holds it down
  ["forma", "forma.hold", [16000, 20, 1, 1, 0, 0.3, 0.15, 0, 0.4, 0.5, 0]], // from here one player at a time (presence). The event: a hall that fills up, and no drummer yet
  ["takar", "takar.hold", [16000, 20, 0.27, 1, 0.5, 0.6, 0.15, 0, 0.2, 0.5, 0]], // lunch: close and dry
  ["arus", "arus.hold", [16000, 20, 0.81, 1, 0, 0.25, 0.2, 0, 0.6, 0.5, 0]], // on the water: wide, and nothing keeps time but the waves
  ["siteos", "siteos.hold", [16000, 20, 0.2, 1, 0, 0.45, 0.1, 0, 0, 0.5, 0]], // in the shop: the smallest room, and a machine for a drummer
  ["pixy", "shutter", [16000, 20, 1.22, 1, 0, 0.3, 0.25, 0.3, 0.7, 0.5, 0]], // sunset: slow and far
  ["fold", "fold", [12000, 20, 0.61, 0.92, 1, 1, 1.3, 0.9, 0.6, 0.4, 0.5]], // back together, all of them at once, and the wall at its loudest
  ["end", "end", [640, 20, 0.41, 0.48, 0.9, 1, 1, 0.6, 0.4, 0.5, 0.3]], // the lid is shut
  ["room", "room", ABOUT], // and the last picture has grown into the About section: there is no seam
];

/** How much a world's player has the stage to itself: it comes as the world opens and goes as the next one (or the night) covers it, the two as one crossfade of even power. */
function presence(i: number, p: number): number {
  const come = opened(WORLDS[i], p);
  const stay = 1 - (i + 1 < WORLDS.length ? opened(WORLDS[i + 1], p) : night(p));
  return Math.sin((come * Math.PI) / 2) * Math.sin((stay * Math.PI) / 2);
}

/** The mix at the film's progress p, or for a place further down the page, where p no longer matters. Continuous in p. */
export function mixAt(p: number, place: Place): Mix {
  const q = clamp01(p);
  let row: readonly number[] = place === "about" ? ABOUT : REST;
  if (place === "film") {
    const j = FILM.findIndex(([, to]) => BEATS[to] >= q);
    const [from, , b] = FILM[j];
    const [, left, a] = FILM[Math.max(0, j - 1)];
    const x = window01(q, BEATS[left], BEATS[from]);
    row = a.map((v, i) => (i < 2 ? v * (b[i] / v) ** x : v + (b[i] - v) * x));
  }
  const [cutoff, low, room, level, drums, bass, wall, tune, swell, air, together] = row;
  const worlds = Object.fromEntries(WORLDS.map((w, i) => [w, place === "film" ? Math.max(together, presence(i, q)) : together])) as Record<World, number>;
  return { cutoff, low, room, level, gain: { drums, bass, wall, tune, swell, air, ...worlds } };
}
