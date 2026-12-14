import { clamp01 } from "@/motion/progress";

/**
 * The laptop hero's timeline. p runs 0..1 over the scroll length of the pinned section on the home page.
 *
 * BEATS mirrors the `at` of every beat in public/models/mbp13.json, the show file the renderer samples. The file is
 * the one the scene draws from; this table exists so the page can lay its text out against the same moments.
 * STEPS are the blocks of text that scroll over the stage: a step's text docks at `from` and holds there until the
 * next step pushes it away. A project's `from` is the middle of the picture's travel to it (between the previous hold's
 * end and its own arrival), so the card swaps as its window crosses the screen, not half a step after the previous
 * window left; the intro and Work keep their beat.
 */
export const BEATS = {
  shut: 0,
  open: 0.1, // the owner's mark cuts in on the dark display just before this, as the lid settles
  boot: 0.12, // the progress bar appears
  booted: 0.175, // the bar is full; the camera has come down to the screen
  login: 0.18, // cut to the desktop
  desk: 0.215,
  bang: 0.285,
  "bang.hold": 0.315,
  takar: 0.375,
  "takar.hold": 0.445,
  arus: 0.505,
  "arus.hold": 0.575,
  siteos: 0.635,
  "siteos.hold": 0.705,
  pixy: 0.765,
  "pixy.hold": 0.835,
  fold: 0.93,
  end: 1,
} as const;

export type BeatId = keyof typeof BEATS;

const mid = (a: number, b: number) => Number(((a + b) / 2).toFixed(4));

export const STEPS = [
  { id: "intro", from: BEATS.shut }, // the statement, while the lid opens and the four windows appear
  { id: "work", from: BEATS.bang }, // the machine is apart and the windows have scattered
  { id: "takar", from: mid(BEATS["bang.hold"], BEATS.takar) }, // each project's window has come forward
  { id: "arus", from: mid(BEATS["takar.hold"], BEATS.arus) },
  { id: "siteos", from: mid(BEATS["arus.hold"], BEATS.siteos) },
  { id: "pixy", from: mid(BEATS["siteos.hold"], BEATS.pixy) },
  { id: "outro", from: mid(BEATS["pixy.hold"], BEATS.fold) }, // back together, the lid closing
] as const;

/**
 * Where the picture and the text agree and may rest: the desktop, then each beat from its arrival to the end of its
 * hold, then the folded outro. Everything between two of these is a grey area, where the picture is part way
 * between two states.
 */
export const SETTLED: readonly (readonly [number, number])[] = [
  [BEATS.desk, BEATS.desk],
  [BEATS.bang, BEATS["bang.hold"]],
  [BEATS.takar, BEATS["takar.hold"]],
  [BEATS.arus, BEATS["arus.hold"]],
  [BEATS.siteos, BEATS["siteos.hold"]],
  [BEATS.pixy, BEATS["pixy.hold"]],
  [BEATS.fold, BEATS.end],
];

/**
 * Where a scroll that stopped at p should settle: null when p is already resting (or still in the boot, which is
 * left to the visitor's hand), else the nearer edge of the two resting spans around it.
 */
export function settleAt(p: number): number | null {
  if (!(p > BEATS.desk)) return null;
  for (let i = 0; i < SETTLED.length; i++) {
    const [from, to] = SETTLED[i];
    if (p >= from && p <= to) return null;
    const next = SETTLED[i + 1];
    if (next && p > to && p < next[0]) return p - to <= next[0] - p ? to : next[0];
  }
  return null;
}

export type StepId = (typeof STEPS)[number]["id"];

/** The step whose text is docked at p: the last step whose `from` is at or before p. p is clamped; NaN reads as 0. */
/** Whole-pixel scrolling lands a hair below a beat; this much below still counts as on it. */
export const BEAT_SLACK = 0.0005;

export function stepAt(p: number): StepId {
  const q = clamp01(p + BEAT_SLACK);
  let i = 0;
  while (i + 1 < STEPS.length && STEPS[i + 1].from <= q) i++;
  return STEPS[i].id;
}

/**
 * The ten pictures rendered in Cycles from the same cameras and poses, at public/laptop/{wide,tall}/<name>.webp
 * (1440x810 and 810x1440, with alpha). They stand in for the live scene when it cannot run.
 */
export const STILLS = ["shut", "open", "boot", "desk", "bang", "takar", "arus", "siteos", "pixy", "fold"] as const;
export type StillId = (typeof STILLS)[number];

/** The still that shows a beat: "x.hold" shows x, end looks like shut; the boot still covers booted and login. */
export function stillOf(beat: BeatId): StillId {
  if (beat === "end") return "shut";
  if (beat === "boot") return "open";
  if (beat === "booted" || beat === "login") return "boot";
  return beat.replace(/\.hold$/, "") as StillId;
}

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
