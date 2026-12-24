import { clamp01 } from "@/motion/progress";
import timeline from "./timeline.json";

/**
 * The laptop hero's timeline. p runs 0..1 over the scroll length of the pinned section on the home page.
 *
 * timeline.json says when each beat falls, in hundredths of a screen height of scroll. It is the one source: BEATS are
 * those numbers as shares of the whole, tools/film.mjs writes the same shares into the show file the renderer samples
 * (public/models/mbp13.json), and the pin's length in CSS (--laptop-len) is LENGTH in svh.
 *
 * The film: the red esc key sticks out of the shut lid (tongue), the machine opens, boots and comes apart (bang).
 * Then it is packed into five objects, one per project. On the way to each, esc lands on that project's number key
 * (<slug>.key), and the project's world opens out of the key (worlds.ts). Pixy's camera takes the last picture
 * (shutter), the machine goes back together (fold, end), and the picture grows into the About section (room).
 */
export type BeatId = keyof typeof timeline;
/** The film's length: this many svh of scroll. */
export const LENGTH = timeline.room;
export const BEATS = Object.fromEntries(Object.entries(timeline).map(([id, at]) => [id, Number((at / LENGTH).toFixed(4))])) as Record<BeatId, number>;

const mid = (a: number, b: number) => Number(((a + b) / 2).toFixed(4));

/** The blocks of text on the track. A step's dock reaches its line at `from`; when its words show is textAt (worlds.ts). */
export const STEPS = [
  { id: "intro", from: BEATS.shut }, // the statement, while the lid opens and the five windows appear
  { id: "work", from: BEATS.bang }, // the machine is apart and the windows have scattered
  { id: "forma", from: BEATS["forma.key"] }, // each project from its number key on
  { id: "takar", from: BEATS["takar.key"] },
  { id: "arus", from: BEATS["arus.key"] },
  { id: "siteos", from: BEATS["siteos.key"] },
  { id: "pixy", from: BEATS["pixy.key"] },
  { id: "outro", from: mid(BEATS.shutter, BEATS.fold) }, // it is night; the machine goes back together
] as const;

export type StepId = (typeof STEPS)[number]["id"];

/** Whole-pixel scrolling lands a hair below a beat; this much below still counts as on it. */
export const BEAT_SLACK = 0.0005;

/** The step whose text is docked at p: the last step whose `from` is at or before p. p is clamped; NaN reads as 0. */
export function stepAt(p: number): StepId {
  const q = clamp01(p + BEAT_SLACK);
  let i = 0;
  while (i + 1 < STEPS.length && STEPS[i + 1].from <= q) i++;
  return STEPS[i].id;
}

/** Where in the film a step's words show, for a reader who tabs into them or turns the phone at them. */
export const landing = (step: StepId) =>
  step === "intro" ? 0 : step === "work" ? BEATS["bang.hold"] : step === "outro" ? BEATS.end : (BEATS[step] + BEATS[`${step}.hold`]) / 2;

/**
 * The eleven pictures taken from the live scene by tools/capture-stills.mjs, at public/laptop/{wide,tall}/<name>.webp
 * (1440x810 and 810x1440, with alpha). They stand in for it when it cannot run.
 */
export const STILLS = ["shut", "open", "boot", "desk", "bang", "forma", "takar", "arus", "siteos", "pixy", "fold"] as const;
export type StillId = (typeof STILLS)[number];

/** The render the stills came from: bump it whenever one of them is redone, or browsers keep showing the old one they cached (for a day, next.config.mjs). */
const RENDER = 7;
/** A still's address: `wide` for a landscape stage, `tall` for a portrait one. */
export const stillSrc = (shape: "wide" | "tall", name: string) => `/laptop/${shape}/${name}.webp?v=${RENDER}`;

/** Beats that share another beat's still. The stills have no number keys: each world's still fades in as the world opens. */
const SHOWN: Partial<Record<BeatId, StillId>> = {
  tongue: "shut", boot: "open", booted: "boot", login: "boot",
  "forma.key": "bang", "takar.key": "forma", "arus.key": "takar", "siteos.key": "arus", "pixy.key": "siteos",
  shutter: "pixy", end: "shut", room: "shut",
};
/** The still that shows a beat: its own, or "x.hold" shows x. */
export const stillOf = (beat: BeatId): StillId => SHOWN[beat] ?? (beat.replace(/\.hold$/, "") as StillId);

/** stillMix's output: show `a`, with `b` over it at opacity `weight`. Make one with newStillMix and reuse it. */
export type StillMix = { a: StillId; b: StillId; weight: number };
export const newStillMix = (): StillMix => ({ a: "shut", b: "shut", weight: 0 });

const AT = Object.values(BEATS) as number[];
const SHOWS = (Object.keys(BEATS) as BeatId[]).map(stillOf);

/**
 * The two stills to cross-fade at p and the weight of the second, written into `out`: linear between two beats,
 * 0 at a beat and all through a hold, and then b is a. A pure function of p that
 * allocates nothing. p is clamped; NaN reads as 0.
 */
export function stillMix(p: number, out: StillMix): StillMix {
  const q = clamp01(p);
  let i = 0;
  while (i + 1 < AT.length && AT[i + 1] <= q) i++;
  const j = Math.min(i + 1, AT.length - 1);
  const w = j > i && SHOWS[j] !== SHOWS[i] ? (q - AT[i]) / (AT[j] - AT[i]) : 0;
  out.a = SHOWS[i];
  out.b = w > 0 ? SHOWS[j] : SHOWS[i]; // nothing to fade to: report one still, so a change of b always means a new picture
  out.weight = w;
  return out;
}
