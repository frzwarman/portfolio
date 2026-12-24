/**
 * The "show file" exported from Blender next to a model (public/models/mbp13.json): named beats along
 * progress 0..1, a pose of the moving nodes at each beat, and a camera per beat. prepareShow checks it once
 * against the loaded model; sampleShow and sampleCamera then turn a progress value p into a frame with no
 * allocation. Same p, same frame: nothing here reads time or scroll speed.
 */
import { clamp01 } from "@/motion/progress";
import { nodeIndex, TRS, type Model } from "./glb";
import { fitFovY, mixTRS } from "./math3d";

type V3 = [number, number, number];
export type ShowEase = "inOut" | "out" | "in" | "linear" | "drop";
export type ShowCamera = { eye: V3; target: V3; up: V3; fovY: number; aspect: number };

/**
 * How one part travels into a beat: from and to (its share of the travel, 0..1), its ease, the arc it flies (three numbers, or
 * six for one that leans) and how it spins on the way: an axis of its own and a whole number of turns.
 */
export type ShowCue = [from: number, to: number, ease?: ShowEase, arc?: number[], spin?: [x: number, y: number, z: number, turns: number]];

/** The JSON as written. */
export type ShowFile = {
  version: 1;
  model: string;
  /** Ascending `at` in 0..1. `ease` is the ease into this beat; `spread` (0..0.8) how far stagger spreads the parts. */
  beats: { id: string; at: number; ease?: ShowEase; spread?: number }[];
  /** glTF node names; the row order of every pose. */
  nodes: string[];
  /** Per beat id, one [tx,ty,tz, qx,qy,qz,qw, s] row per node: local TRS in the parent's space. */
  poses: Record<string, number[][]>;
  /** One 0..1 per node: how late that part starts inside a segment with spread. */
  stagger?: number[];
  /**
   * Per beat id and node name, the parts that travel into that beat in their own way. "*" is every part not named (they
   * still set out one after the other when the beat has a spread); without it they keep to the beat's ease. An arc is a shift in the parent's space: nothing at both ends of the part's way, full half way; its
   * second three numbers are added on the way up and taken off on the way down, so a curve can go through any two points.
   */
  cues?: Record<string, Record<string, ShowCue>>;
  /** Per beat id and node name, the row a part sets out from instead of the beat before: it changes sides while it is out of the picture. */
  starts?: Record<string, Record<string, number[]>>;
  /** On a tall stage, the parts that stand elsewhere than on a wide one, or set out from elsewhere: rows in place of those in `poses` and `starts`. */
  tall?: Partial<Record<"poses" | "starts", Record<string, Record<string, number[]>>>>;
  /** Per set, per beat id. fovY is the vertical angle in degrees at `aspect`. */
  cameras: { wide: Record<string, ShowCamera>; tall?: Record<string, ShowCamera> };
  // ponytail: env is passed through unchecked; the renderer that reads the atlas owns its checks.
  env: { src: string; width: number; levelHeight: number; levels: number; roughness: number[]; scale: number; encoding: "sqrt"; exposure: number };
  /** The lit area of the display in that node's mesh space: top-left, top-right, bottom-right, bottom-left. */
  screen?: { node: string; corners: V3[] };
  /** Named points in a node's mesh space that DOM elements follow. */
  anchors?: Record<string, { node: string; at: V3 }>;
};

export type Show = {
  file: ShowFile;
  beats: { id: string; at: number; ease: ShowEase; spread: number }[];
  /** Model node index of each row. */
  nodes: number[];
  /** Per beat, TRS floats per row. */
  poses: Float32Array[];
  /** Per beat, where its travel sets out from: the pose before it (the same array), but for the parts in the file's `starts`. */
  starts: Float32Array[];
  /** The same two on a tall stage, where the file has rows of its own for one; else these very arrays. */
  tall: Pick<Show, "poses" | "starts">;
  stagger: Float32Array;
  /** Per beat, CUE numbers per row: when the part sets out and how long it takes (shares of the travel), its ease, its arc, its spin (axis, half turns in radians). */
  cues: Float64Array[];
  /** Per beat; `tall` is null when the file has no portrait set. */
  cameras: { wide: ShowCamera[]; tall: ShowCamera[] | null };
  screen: { node: number; corners: Float32Array } | null;
  anchors: Record<string, { node: number; at: Float32Array }>;
};

/**
 * Below this viewport aspect (width / height) the show uses its tall cameras. A near-square window (1:1 up to 8:7)
 * gets the portrait framing, whose card sits under the laptop, not beside it where the window would cover it.
 * The CSS layouts (LaptopHero, LaptopStage) and the posters' <source media> use the same 8/7 (a test keeps them in step).
 */
export const TALL_BELOW = 8 / 7;

/** sampleCamera's output: fovY in radians, fitted to the viewport. Make one with newCamera and reuse it. */
export type CameraSample = { eye: Float32Array; target: Float32Array; up: Float32Array; fovY: number };
export const newCamera = (): CameraSample => ({ eye: new Float32Array(3), target: new Float32Array(3), up: new Float32Array(3), fovY: 0 });

const EASES: Record<ShowEase, (t: number) => number> = {
  inOut: (t) => t * t * t * (t * (6 * t - 15) + 10), // smootherstep
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) * (1 - t) * (1 - t),
  linear: (t) => t,
  drop: (t) => (t < 0.7 ? (t / 0.7) ** 2 : 1 - 2 * (t - 0.7) * (1 - t)), // falls, lands, hops back up once by a twentieth
};
const EASE_NAMES = Object.keys(EASES) as ShowEase[];
const CURVES = EASE_NAMES.map((name) => EASES[name]);
/** Numbers per row in Show.cues. */
const CUE = 13;

const fail = (msg: string): never => {
  throw new Error(`show file: ${msg}`);
};
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const nums = (x: unknown, n: number, where: string): number[] =>
  Array.isArray(x) && x.length === n && x.every(isNum) ? x : fail(`${where} must be ${n} finite numbers`);

const easeOf = (x: ShowEase, where: string): ShowEase => (EASE_NAMES.includes(x) ? x : fail(`${where} "${x}" must be one of ${EASE_NAMES.join(", ")}`));

function nodeOf(model: Model, name: unknown, where: string): number {
  if (typeof name !== "string") return fail(`${where} must be a node name`);
  const i = nodeIndex(model, name);
  return i >= 0 ? i : fail(`${where} names "${name}", which is not a node in the model`);
}

function camera(c: unknown, where: string): ShowCamera {
  const o = (c ?? fail(`${where} is missing; every beat needs a camera in every set`)) as ShowCamera;
  nums(o.eye, 3, `${where}.eye`);
  nums(o.target, 3, `${where}.target`);
  nums(o.up, 3, `${where}.up`);
  if (!(isNum(o.fovY) && o.fovY > 0 && o.fovY < 180)) fail(`${where}.fovY must be degrees between 0 and 180`);
  if (!(isNum(o.aspect) && o.aspect > 0)) fail(`${where}.aspect must be a positive number`);
  return o;
}

/** Check a parsed show file against the model it drives and pack it for sampling. Throws an Error that says what to fix. */
export function prepareShow(file: unknown, model: Model): Show {
  if (typeof file !== "object" || file === null) return fail("expected a JSON object");
  const f = file as ShowFile;
  if (f.version !== 1) fail(`version is ${JSON.stringify(f.version)}; this reader knows version 1`);

  if (!Array.isArray(f.beats) || f.beats.length === 0) fail("beats must be a non-empty list");
  const beats = f.beats.map((b, i) => {
    const where = `beats[${i}]`;
    if (typeof b?.id !== "string" || !b.id) fail(`${where}.id must be a name`);
    if (f.beats.findIndex((o) => o.id === b.id) !== i) fail(`beat id "${b.id}" is used twice`);
    if (!(isNum(b.at) && b.at >= 0 && b.at <= 1)) fail(`${where}.at must be a number in 0..1`);
    if (i > 0 && !(b.at > f.beats[i - 1].at)) fail(`${where}.at (${b.at}) must be greater than beats[${i - 1}].at (${f.beats[i - 1].at})`);
    const ease = easeOf(b.ease ?? "inOut", `${where}.ease`);
    const spread = b.spread ?? 0;
    if (!(isNum(spread) && spread >= 0 && spread <= 0.8)) fail(`${where}.spread must be a number in 0..0.8`);
    return { id: b.id, at: b.at, ease, spread };
  });

  if (!Array.isArray(f.nodes) || f.nodes.length === 0) fail("nodes must be a non-empty list of node names");
  const nodes = f.nodes.map((name, r) => nodeOf(model, name, `nodes[${r}]`));
  nodes.forEach((n, r) => nodes.indexOf(n) !== r && fail(`nodes[${r}] "${f.nodes[r]}" is listed twice`));

  const pack = (out: Float32Array, r: number, row: unknown, where: string) => {
    const [tx, ty, tz, qx, qy, qz, qw, s] = nums(row, 8, where);
    const len = Math.hypot(qx, qy, qz, qw);
    if (!(len > 1e-6)) fail(`${where} has a zero rotation quaternion`);
    out.set([tx, ty, tz, qx / len, qy / len, qz / len, qw / len, s, s, s], r * TRS);
  };
  const poses = beats.map(({ id }) => {
    const rows = f.poses?.[id];
    if (!Array.isArray(rows) || rows.length !== nodes.length) fail(`poses.${id} must have one row per node (${nodes.length})`);
    const out = new Float32Array(nodes.length * TRS);
    rows.forEach((row, r) => pack(out, r, row, `poses.${id}[${r}]`));
    return out;
  });

  const stagger = new Float32Array(nodes.length);
  if (f.stagger !== undefined) {
    nums(f.stagger, nodes.length, `stagger (one per node, ${nodes.length})`);
    f.stagger.forEach((v, r) => (v >= 0 && v <= 1 ? (stagger[r] = v) : fail(`stagger[${r}] must be in 0..1`)));
  }

  /** A part named in cues or starts, as its row. */
  const rowOf = (name: string, where: string) => {
    const r = f.nodes.indexOf(name);
    return r >= 0 ? r : fail(`${where} is not one of nodes`);
  };
  const { poses: stood = {}, starts: left = {} } = f.tall ?? {};
  for (const id of [...Object.keys(stood), ...Object.keys(left)]) if (!beats.some((b) => b.id === id)) fail(`tall.${id} is not a beat`);
  for (const key of ["cues", "starts"] as const)
    for (const id of Object.keys(f[key] ?? {})) if (!beats.some((b, i) => i > 0 && b.id === id)) fail(`${key}.${id} is not a beat something travels to`);
  const cues = beats.map(({ id, ease, spread }) => {
    const read = (cue: ShowCue, where: string) => {
      const [from, to] = nums(Array.isArray(cue) ? cue.slice(0, 2) : cue, 2, where);
      if (!(from >= 0 && to <= 1 && from < to)) fail(`${where} must run from one share of the travel to a later one, in 0..1`);
      const arc = cue[3] ?? [], [x, y, z, turns] = nums(cue[4] ?? [1, 0, 0, 0], 4, `${where} spin`), len = Math.hypot(x, y, z);
      if (!Number.isInteger(turns) || !(len > 1e-6)) fail(`${where} spin must be an axis and a whole number of turns, or the part would not land as posed`);
      if (arc.length) nums(arc, arc.length === 6 ? 6 : 3, `${where} arc`);
      return [from, to - from, EASE_NAMES.indexOf(easeOf(cue[2] ?? ease, `${where} ease`)), ...Array.from({ length: 6 }, (_, k) => arc[k] ?? 0), x / len, y / len, z / len, turns * Math.PI];
    };
    const { "*": rest = [0, 1] as ShowCue, ...own } = f.cues?.[id] ?? {};
    const [from, takes, ...way] = read(rest, `cues.${id}.*`);
    const out = new Float64Array(nodes.length * CUE);
    for (let r = 0; r < nodes.length; r++) out.set([from + takes * stagger[r] * spread, takes * (1 - spread), ...way], r * CUE);
    for (const [name, cue] of Object.entries(own)) out.set(read(cue, `cues.${id}.${name}`), rowOf(name, `cues.${id}.${name}`) * CUE);
    return out;
  });
  /** These rows, with those named in `over` in their places. */
  const lay = (base: Float32Array, over: Record<string, number[]> | undefined, where: string) => {
    const rows = Object.entries(over ?? {});
    if (!rows.length) return base;
    const out = base.slice();
    for (const [name, row] of rows) pack(out, rowOf(name, `${where}.${name}`), row, `${where}.${name}`);
    return out;
  };
  const starts = beats.map(({ id }, i) => lay(poses[Math.max(i - 1, 0)], f.starts?.[id], `starts.${id}`));
  const upright = beats.map(({ id }, i) => lay(poses[i], stood[id], `tall.poses.${id}`));
  const tall = { poses: upright, starts: beats.map(({ id }, i) => lay(upright[Math.max(i - 1, 0)], { ...f.starts?.[id], ...left[id] }, `tall.starts.${id}`)) };

  const set = (name: "wide" | "tall") => beats.map(({ id }) => camera(f.cameras?.[name]?.[id], `cameras.${name}.${id}`));
  const cameras = { wide: set("wide"), tall: f.cameras?.tall ? set("tall") : null };

  let screen: Show["screen"] = null;
  if (f.screen !== undefined) {
    const c = f.screen?.corners;
    if (!Array.isArray(c) || c.length !== 4) fail("screen.corners must be four [x, y, z] points");
    screen = { node: nodeOf(model, f.screen.node, "screen.node"), corners: Float32Array.from(c.flatMap((p, i) => nums(p, 3, `screen.corners[${i}]`))) };
  }

  const anchors: Show["anchors"] = {};
  for (const [name, a] of Object.entries(f.anchors ?? {}))
    anchors[name] = { node: nodeOf(model, a?.node, `anchors.${name}.node`), at: Float32Array.from(nums(a?.at, 3, `anchors.${name}.at`)) };

  return { file: f, beats, nodes, poses, starts, tall, stagger, cues, cameras, screen, anchors };
}

/** The last beat at or before q (0 when q is before the first beat). */
function segmentOf(show: Show, q: number): number {
  let i = 0;
  while (i + 1 < show.beats.length && show.beats[i + 1].at <= q) i++;
  return i;
}

/** How far q is from beat i to beat i + 1, 0..1; 0 at and past the last beat and before the first. */
function fractionIn(show: Show, i: number, q: number): number {
  const b = show.beats;
  return i + 1 < b.length ? clamp01((q - b[i].at) / (b[i + 1].at - b[i].at)) : 0;
}

/**
 * Overwrite the moving nodes' TRS in `locals` (10 floats per model node, e.g. from restLocals) for
 * progress p, on a wide stage or a tall one. p is clamped to 0..1 and NaN reads as 0. At a beat the pose is that beat's exactly.
 */
export function sampleShow(show: Show, p: number, locals: Float32Array, tall: boolean): void {
  const q = clamp01(p);
  const i = segmentOf(show, q);
  const j = Math.min(i + 1, show.beats.length - 1);
  const f = fractionIn(show, i, q);
  const { poses, starts } = tall ? show.tall : show;
  const a = f > 0 ? starts[j] : poses[i], b = poses[j], cue = show.cues[j];
  for (let r = 0; r < show.nodes.length; r++) {
    const c = r * CUE, o = show.nodes[r] * TRS;
    const t = CURVES[cue[c + 2]](clamp01((f - cue[c]) / cue[c + 1]));
    mixTRS(locals, o, a, r * TRS, b, r * TRS, t);
    const w = 4 * t * (1 - t), lean = w * (1 - 2 * t);
    for (let k = 0; k < 3; k++) locals[o + k] += cue[c + 3 + k] * w + cue[c + 6 + k] * lean;
    if (cue[c + 12]) { // the spin, about the part's own axis: turned as it is, then spun
      const s = Math.sin(cue[c + 12] * t), sx = cue[c + 9] * s, sy = cue[c + 10] * s, sz = cue[c + 11] * s, sw = Math.cos(cue[c + 12] * t);
      const x = locals[o + 3], y = locals[o + 4], z = locals[o + 5], v = locals[o + 6];
      locals[o + 3] = v * sx + x * sw + y * sz - z * sy;
      locals[o + 4] = v * sy - x * sz + y * sw + z * sx;
      locals[o + 5] = v * sz + x * sy - y * sx + z * sw;
      locals[o + 6] = v * sw - x * sx - y * sy - z * sz;
    }
  }
}

/** Which segment p is in and how far through it, linearly (for labels and progress UI). */
export function beatAt(show: Show, p: number): { index: number; id: string; local: number } {
  const q = clamp01(p);
  const index = segmentOf(show, q);
  return { index, id: show.beats[index].id, local: fractionIn(show, index, q) };
}

/**
 * The camera at progress p for a viewport of `aspect`: the "tall" set when aspect < TALL_BELOW and the file has
 * one, else "wide"; the two beats' cameras mixed with the segment's ease (no stagger), and fovY fitted
 * with fitFovY so the authored horizontal coverage survives a narrower viewport.
 */
export function sampleCamera(show: Show, p: number, aspect: number, out: CameraSample): CameraSample {
  const set = aspect < TALL_BELOW && show.cameras.tall ? show.cameras.tall : show.cameras.wide;
  const q = clamp01(p);
  const i = segmentOf(show, q);
  const j = Math.min(i + 1, show.beats.length - 1);
  const t = EASES[show.beats[j].ease](fractionIn(show, i, q));
  const a = set[i], b = set[j];
  for (let k = 0; k < 3; k++) {
    out.eye[k] = a.eye[k] + (b.eye[k] - a.eye[k]) * t;
    out.target[k] = a.target[k] + (b.target[k] - a.target[k]) * t;
    out.up[k] = a.up[k] + (b.up[k] - a.up[k]) * t; // lookAt normalises and survives a degenerate up
  }
  const fov = a.fovY + (b.fovY - a.fovY) * t;
  out.fovY = fitFovY(fov, a.aspect + (b.aspect - a.aspect) * t, aspect);
  return out;
}
