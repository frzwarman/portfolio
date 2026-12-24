/**
 * The laptop as a toy: how its parts answer a pointer, a finger, the visitor's own keyboard and a world's word button,
 * and the one thing that breathes when a world has just arrived. All of it is offsets on top of the pose the show file
 * gives (scene.ts calls `nudge` between posing the parts and drawing them), so the scroll always has the last word.
 * stage.ts passes the input on and calls `step` once per frame.
 *
 * Every motion is a damped spring that is kicked, or given another place to rest, and solved exactly for any frame time.
 * So a trick can be played again half way through without a jump, and everything comes to rest by itself: step then
 * returns false and nothing is drawn. The only clock is the frames', so a hidden tab stops it.
 *
 * No allocation per frame. Lengths are the scene's metres; the pointer's are shares of half the picture's height.
 */
import { clamp01 } from "@/motion/progress";
import { nodeIndex, TRS, type Model } from "@/paper-gl/glb";
import type { Scene } from "@/paper-gl/scene";
import { TALL_BELOW, type Show } from "@/paper-gl/show";
import { BEATS, type BeatId } from "./beats";
import { PART, type PartEvent } from "./film";
import { FIRST, WORD, WORLDS, type World } from "./worlds";

// ---------- how things feel: swings a second, and damping (0 rings for ever, 1 never swings past)
type Feel = readonly [swings: number, damping: number];
const KEY: Feel = [5.2, 0.32]; // a cap under a finger: down, up, and a small hop past its place
const PUSHED: Feel = [2.2, 0.75]; // a loose part getting out of the pointer's way
const DRIFT: Feel = [0.55, 0.5]; // and floating back
const WAG: Feel = [3, 0.13];
const POKE: Feel = [2.6, 0.32];
const BOAT: Feel = [0.75, 0.2];
const AWNING: Feel = [1.5, 0.6];
const LENS: Feel = [1.1, 0.8];
const HOP: Record<World, Feel> = { forma: [2.6, 0.34], takar: [2.6, 0.34], arus: [1.15, 0.24], siteos: [2, 0.42], pixy: [1.15, 0.72] };
/** An offset this small, and as slow, is at rest. */
const REST = 5e-4;

// ---------- how far
const PRESS = { travel: 0.003, shrink: 0.17, tilt: 0.36 }; // a cap all the way down: metres at its own size, share of its size, radians towards the finger
const FIELD = { reach: 0.62, push: 0.36, turn: 2.2 }; // the pointer in the loose parts: how near, how far they go, how much they turn as they do
const GIVES = 0.018; // a part this big or smaller gives way fully, a bigger one less
const TONGUE = { near: 0.6, lean: 0.4, out: 0.03, back: 0.005, grow: 0.25, root: 0.6 }; // reach of the hand (of half the picture's height), radians, metres out and in (deeper, it comes through the lid), share of its size, where it swings about
/** Nothing moves by itself for longer than this, in seconds (WCAG 2.2.2). */
export const BREATH = 4.8;
const ROCK = { turn: (1.1 * Math.PI) / 180, every: 4 }; // the boat, by itself
/** A finger finds a cap within this many px of its middle, however small it is drawn. */
const FINGER = 22;

const { PI, abs, acos, cos, exp, hypot, max, min, sin, sqrt } = Math;
const within = (x: number) => max(-1, min(1, x));

/** What a spring does to its offset and speed in dt seconds, as four factors into m. Exact, so the same at any frame rate. */
export function swing(m: Float64Array, [f, z]: Feel, dt: number): Float64Array {
  const w = 2 * PI * f;
  const d = w * sqrt(1 - z * z);
  const e = exp(-z * w * dt);
  const c = cos(d * dt);
  const s = sin(d * dt) / d;
  m[0] = e * (c + z * w * s);
  m[1] = e * s;
  m[2] = -e * w * w * s;
  m[3] = e * (c - z * w * s);
  return m;
}
/** The speed that carries a resting spring out by `size` before it turns back. */
export const kick = ([f, z]: Feel, size: number) => size * 2 * PI * f * exp((z * acos(z)) / sqrt(1 - z * z));

/** A row of springs: how far each is out (x), how fast it goes (v, per second) and where it rests (to). */
type Springs = { x: Float32Array; v: Float32Array; to: Float32Array };
const springs = (n: number): Springs => ({ x: new Float32Array(n), v: new Float32Array(n), to: new Float32Array(n) });
const still = ({ x, v, to }: Springs) => void (x.fill(0), v.fill(0), to.fill(0));
/** Moves spring i on by the time in m; true when it moved, its last step into rest included. */
function run(s: Springs, i: number, m: Float64Array): boolean {
  const d = s.x[i] - s.to[i];
  const v = s.v[i];
  if (d === 0 && v === 0) return false;
  const x = m[0] * d + m[1] * v;
  const u = m[2] * d + m[3] * v;
  const done = abs(x) < REST && abs(u) < REST * 20;
  s.x[i] = s.to[i] + (done ? 0 : x);
  s.v[i] = done ? 0 : u;
  return true;
}

// ---------- offsets on one part's row (l, from o): place 3, turn 4, size 3
/** Turns it about its own middle by a rotation vector in radians, given in the world's axes or in its own. */
function turn(l: Float32Array, o: number, rx: number, ry: number, rz: number, own = false) {
  const a = hypot(rx, ry, rz);
  if (a < 1e-6) return;
  const s = sin(a / 2) / a, x = rx * s, y = ry * s, z = rz * s, w = cos(a / 2), k = own ? -1 : 1;
  const p = l[o + 3], q = l[o + 4], r = l[o + 5], t = l[o + 6];
  l[o + 3] = w * p + x * t + k * (y * r - z * q);
  l[o + 4] = w * q + y * t + k * (z * p - x * r);
  l[o + 5] = w * r + z * t + k * (x * q - y * p);
  l[o + 6] = w * t - x * p - y * q - z * r;
}
/** (x, y, z) of the part's own axes in its parent's, turned by the row at o, into out. */
function own(l: Float32Array, o: number, x: number, y: number, z: number, out: Float32Array) {
  const a = l[o + 3], b = l[o + 4], c = l[o + 5], w = l[o + 6];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  out[0] = x + w * tx + b * tz - c * ty;
  out[1] = y + w * ty + c * tx - a * tz;
  out[2] = z + w * tz + a * ty - b * tx;
}
function grow(l: Float32Array, o: number, k: number) {
  for (let i = 7; i < 10; i++) l[o + i] *= k;
}

// ---------- when
const span = (v: number, from: number, to: number) => clamp01((v - from) / (to - from));
const between = (a: BeatId, b: BeatId, t: number) => BEATS[a] + (BEATS[b] - BEATS[a]) * t;
/** Under this the lid is over the keys and only the tongue can be reached; past the other one it is shut again. */
const LID_OFF = between("tongue", "open", 0.5);
const LID_ON = between("fold", "end", 0.5);
/** Each world's hold, and how far into the travel on either side of it its object is still nearly whole. */
const HOLDS = WORLDS.map((world, i) => {
  const next: BeatId = i + 1 < WORLDS.length ? `${WORLDS[i + 1]}.key` : "shutter";
  return { world, from: BEATS[world], to: BEATS[`${world}.hold`], before: between(`${world}.key`, world, 0.65), after: between(`${world}.hold`, next, 0.35) };
});
/** 0..1: the machine is in loose pieces, for the pointer to stir. */
const loosened = (v: number) => min(span(v, between("desk", "bang", 0.6), BEATS.bang), 1 - span(v, BEATS["bang.hold"], between("bang.hold", FIRST, 0.4)));

/** The letters as they lie on the keyboard: row r, from key 1. */
const LEGENDS = ["1234567890", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const keyOf = (letter: string) => {
  const r = LEGENDS.findIndex((row) => row.includes(letter));
  return `Lp_Key_r${r}_${String(LEGENDS[r].indexOf(letter) + 1).padStart(2, "0")}`;
};

type Cap = { node: number; index: number; count: number };

export type Play = {
  /** The picture's size in CSS px, which project answers in. */
  size(w: number, h: number): void;
  /** The pointer is at (x, y) in the picture at t ms: it stirs loose parts and, if nothing lies over the picture there (on), presses the caps it crossed on its way. */
  hand(x: number, y: number, t: number, on: boolean): void;
  /** A press or a tap there: the cap under it, or for a finger the nearest one in reach. */
  tap(x: number, y: number, finger: boolean): void;
  /** The pointer is not on the picture any more. */
  leave(): void;
  /** The pointer is over the app's window: what moves by itself waits, but not Forma's guests. They would hang in the air. */
  watch(on: boolean): void;
  /** A letter typed on the visitor's keyboard, upper case. */
  type(letter: string): void;
  /** Plays a world's trick, from its start, if that world is the one on show. */
  trick(world: string): void;
  /** Number key n (1 to 5) goes down. */
  number(n: number): void;
  /** One frame on: dt seconds, the picture at v. True while there is something to draw. */
  step(dt: number, v: number): boolean;
  /** Puts the offsets on the parts: Nudge in scene.ts. */
  nudge(locals: Float32Array, view: Float32Array, fovY: number): void;
  /** Where a point of a part is in the world with no offsets, into out: for things that must not follow a part about. */
  home(node: number, at: ArrayLike<number>, out: Float32Array): void;
  /** True while this anchor's part is behind another: Pixy's print inside the camera. */
  hidden(anchor: string): boolean;
};

export function createPlay(model: Model, show: Show, project: Scene["project"]): Play {
  const n = model.nodes.length;
  const at = (name: string) => nodeIndex(model, name);

  // ---- the parts: half of each one's box, and the caps with their places from left to right in their row
  const half = new Float32Array(n * 3);
  for (const p of model.prims)
    for (let k = 0; k < p.position.length; k++) half[p.node * 3 + (k % 3)] = max(half[p.node * 3 + (k % 3)], abs(p.position[k]));
  const rows = new Map<string, Cap[]>();
  model.nodes.map(({ name }, node) => ({ name, node })).sort((a, b) => (a.name < b.name ? -1 : 1)).forEach(({ name, node }) => {
    const row = /^Lp_Key_(r\d|arrow|esc)/.exec(name)?.[1];
    if (row) rows.set(row, [...(rows.get(row) ?? []), { node, index: 0, count: 1 }]);
  });
  rows.forEach((row) => row.forEach((cap, i) => Object.assign(cap, { index: i, count: row.length })));
  const caps = Array.from(rows.values()).flat();
  const capAt = (node: number) => caps.find((c) => c.node === node)!;
  const esc = capAt(at("Lp_Key_esc"));
  Object.assign(esc, { index: 1, count: 2 }); // it is alone on its row: the top note
  const words = Object.fromEntries(WORLDS.map((w) => [w, Array.from(WORD[w], (letter) => at(keyOf(letter)))])) as Record<World, number[]>;
  const lid = at("Lp_LidPivot");
  const lens = at("Lp_FanBlades");
  const ink = at("Lp_Ink"); // on the end of esc
  const shop = at("Lp_Win_siteos"); // SiteOS's window, on a holder on the lid
  const [, holderY, holderZ] = model.nodes[model.nodes[shop].parent].t;
  const numbers = WORLDS.map((_, i) => at(keyOf(String(i + 1))));
  /** Parts that stand by themselves. All but the lid can be loose; all but the caps, with esc on deck, are Arus's boat. */
  const roots = show.nodes.filter((i) => model.nodes[i].parent < 0);
  const loose = roots.filter((i) => i !== lid);
  const boat = roots.filter((i) => i === esc.node || !caps.some((c) => c.node === i));
  const gives = loose.map((i) => max(0.14, min(1, GIVES / hypot(half[i * 3], half[i * 3 + 1], half[i * 3 + 2]))));

  // ---- the springs
  const dip = springs(n); // a cap's press: 1 is all the way down, under 0 it is hopping
  const hop = springs(n); // a part's way out in a trick: 1 is the end of `way`
  const push = springs(n * 2); // the pointer's field: right and up in the picture
  const tongue = springs(2); // esc out of the shut lid: its wag, and how far it is poked out
  const deck = springs(2); // the boat: its roll, and how high it rides
  const awning = springs(1);
  const blades = springs(1);
  const lean = new Float32Array(n * 2); // where on a cap the last press was, -1 to 1 across and down
  /** Per part, what a hop of 1 does: a shift in the world's axes, a share of its size, a turn about its own y, and a roll with its speed. */
  const way = new Float32Array(n * 6);
  const m = Array.from({ length: 9 }, () => new Float64Array(4));

  // ---- the frame being shown
  const pose = new Float32Array(n * TRS); // every part with no offsets
  const spot = new Float32Array(n * 2); // the loose parts' places in the picture, in half-heights from its middle
  let width = 1, height = 1;
  let shown = 0; // the picture's progress
  let world: World | null = null; // the world whose object is whole, or nearly
  let grip = 0; // how whole: 1 all through its hold
  let breath = 0; // seconds it has moved by itself since it arrived
  let watched = false;
  let greeted = false; // the tongue has wagged once by itself
  let voted = false; // in Forma's hall, as everybody may once: the ink does not wash off

  // ---- the hand, in the picture's px and in half-heights
  let hx = NaN, hy = NaN, ht = 0;
  let near = false; // it is by the tongue
  const on = new Uint8Array(caps.length); // the caps under it
  const met = new Float32Array(caps.length); // when on its last way it met each cap, 0 to 1; 2 is never
  const a = new Float32Array(4), b = new Float32Array(4), c = new Float32Array(4), v3 = new Float32Array(3);

  // ---- the trick being played: what happens when, in seconds from its start
  let score: [when: number, play: () => void][] = [];
  let clock = 0;
  let next = 0;
  let typed = "";

  const say = (index: number, count: number, strength: number) =>
    window.dispatchEvent(new CustomEvent(PART, { detail: { index, count, strength: clamp01(strength) } }) satisfies PartEvent);
  /** Presses a cap: it dips towards (u, w) on its face, and its note sounds: its place in the world's word, or in its row. */
  function press(cap: Cap, strength: number, u = 0, w = 0) {
    dip.v[cap.node] = min(dip.v[cap.node] + kick(KEY, 0.55 + 0.45 * strength), kick(KEY, 1.3));
    lean[cap.node * 2] = u;
    lean[cap.node * 2 + 1] = w;
    const i = world ? words[world].indexOf(cap.node) : -1;
    if (i < 0) say(cap.index, cap.count, strength);
    else say(i, words[world!].length, strength);
  }
  const seen = (node: number) => pose[node * TRS + 7] > 0.01; // the parts a world has no use for are tiny
  const reachable = (cap: Cap) => seen(cap.node) && (shown < LID_OFF ? cap === esc : shown < LID_ON);

  /** A point of a part in the world as the show has it, with no offsets, into out. */
  function home(node: number, x: number, y: number, z: number, out: Float32Array) {
    const o = node * TRS, s = pose[o + 7];
    own(pose, o, x * s, y * s, z * s, out);
    for (let q = 0; q < 3; q++) out[q] += pose[o + q];
  }
  /** A point of a cap in the picture. The tongue is where it is seen; any other cap where it rests, so it cannot dodge the hand or be met twice. */
  function spotOf(node: number, x: number, y: number, z: number, out: Float32Array) {
    if (shown < LID_OFF) return project(node, x, y, z, out);
    home(node, x, y, z, v3);
    return project(null, v3[0], v3[1], v3[2], out);
  }
  /** A cap's face in the picture: its middle into a, its half-sides across and down into b and c, in px. False: it is edge on, turned away or a speck. */
  function face({ node }: Cap): boolean {
    const x = half[node * 3], y = half[node * 3 + 1], z = half[node * 3 + 2];
    spotOf(node, 0, y, 0, a);
    if (!(a[3] > 0)) return false;
    spotOf(node, x, y, 0, b);
    spotOf(node, 0, y, z, c);
    for (let i = 0; i < 2; i++) {
      b[i] -= a[i];
      c[i] -= a[i];
    }
    return b[0] * c[1] - b[1] * c[0] > 6;
  }
  /** (x, y) on the face last measured, -1 to 1 across and down it. */
  const across = (x: number, y: number) => ((x - a[0]) * c[1] - (y - a[1]) * c[0]) / (b[0] * c[1] - b[1] * c[0]);
  const down = (x: number, y: number) => (b[0] * (y - a[1]) - b[1] * (x - a[0])) / (b[0] * c[1] - b[1] * c[0]);

  /** Keeps of the stretch from..to of the hand's way what is between -1 and 1 of a face, going from p by d. */
  let from = 0, to = 1;
  function cut(p: number, d: number) {
    if (d === 0) {
      if (abs(p) > 1) to = -1;
      return;
    }
    from = max(from, min((-1 - p) / d, (1 - p) / d));
    to = min(to, max((-1 - p) / d, (1 - p) / d));
  }

  function hand(x: number, y: number, t: number, free: boolean) {
    const x0 = Number.isNaN(hx) ? x : hx, y0 = Number.isNaN(hy) ? y : hy;
    const speed = hypot(x - x0, y - y0) / max(t - ht, 4); // px a ms
    for (let i = 0; i < caps.length; i++) {
      met[i] = 2;
      if (!reachable(caps[i]) || !face(caps[i])) {
        on[i] = 0;
        continue;
      }
      // the way from the last place to this one, cut to the cap's face
      const u = across(x0, y0), w = down(x0, y0), du = across(x, y) - u, dw = down(x, y) - w;
      from = 0;
      to = 1;
      cut(u, du);
      cut(w, dw);
      if (free && from <= to && !on[i]) met[i] = from;
      on[i] = max(abs(u + du), abs(w + dw)) <= 1 ? 1 : 0;
    }
    // in the order it met them, so a hand drawn along a row plays a run
    for (;;) {
      let first = -1;
      for (let i = 0; i < caps.length; i++) if (met[i] < 2 && (first < 0 || met[i] < met[first])) first = i;
      if (first < 0) break;
      met[first] = 2;
      face(caps[first]);
      if (caps[first] === esc && shown < LID_OFF) poke(0.45);
      else press(caps[first], 0.35 + speed / 3, within(across(x, y)), within(down(x, y)));
    }
    hx = x;
    hy = y;
    ht = t;
    lure(x, y);
  }
  /** The tongue wags when a hand comes near; then it points at it, and comes out a little to meet it. */
  function lure(x: number, y: number) {
    const was = near;
    near = shown < LID_OFF && face(esc) && hypot(x - a[0], y - a[1]) < (TONGUE.near * height) / 2;
    if (near && !was) tongue.v[0] += kick(WAG, x < a[0] ? -0.8 : 0.8);
    tongue.to[0] = near ? within(((x - a[0]) / height) * 4) : 0;
    tongue.to[1] = near ? 0.35 : 0;
  }
  function poke(strength: number) {
    tongue.v[1] += kick(POKE, strength * 1.5);
    tongue.v[0] += kick(WAG, tongue.v[0] < 0 ? -0.7 : 0.7);
    say(esc.index, esc.count, strength);
  }

  // ---------- the tricks
  const hopOf = (w: World, node: number, size = 1) => void (hop.v[node] += kick(HOP[w], size));
  /** What a hop does to a part. (x, y, z) is in its own axes, or in the world's. */
  function aim(node: number, x: number, y: number, z: number, more: { size?: number; twist?: number; roll?: number; world?: boolean } = {}) {
    if (more.world) v3.set([x, y, z]);
    else own(pose, node * TRS, x, y, z, v3);
    way.set([v3[0], v3[1], v3[2], more.size ?? 0, more.twist ?? 0, more.roll ?? 0], node * 6);
  }
  /** The caps on show, but for `not`, from left to right in the picture: [node, x px]. */
  const inOrder = (not: readonly number[] = []) =>
    caps.filter((cap) => cap !== esc && !not.includes(cap.node) && seen(cap.node)).map(({ node }) => [node, project(node, 0, 0, 0, a)[0]] as const).sort((p, q) => p[1] - q[1]);

  const TRICKS: Record<World, () => typeof score> = {
    // the letters jump on the stage, then the wave goes through the hall from the right, and esc is the last one up, its phone in the air
    forma() {
      const word = words.forma;
      const hall = inOrder(word).filter(([, x]) => x > 0 && x < width).reverse();
      const late = [esc.node, at("Lp_Trackpad")];
      const first = hall[0][1], wide = first - hall[hall.length - 1][1];
      word.forEach((node) => aim(node, 0, 0.022, 0, { size: 0.1, world: true }));
      hall.forEach(([node], i) => aim(node, 0, 0.026, 0, { twist: i % 2 ? 0.25 : -0.25, world: true }));
      late.forEach((node) => aim(node, 0, 0.02, 0, { world: true }));
      return [
        ...word.map((node, i): (typeof score)[number] => [i * 0.11, () => (hopOf("forma", node), say(i, word.length, 0.8))]),
        ...hall.map(([node, x], i): (typeof score)[number] => [0.5 + (0.85 * (first - x)) / wide, () => (hopOf("forma", node), say(i, hall.length, 0.5))]),
        [1.5, () => (late.forEach((node) => hopOf("forma", node)), say(esc.index, esc.count, 0.9), void (voted = true))],
      ];
    },
    // each part of the meal hops out of its place and back; on the H the chopsticks click
    takar() {
      const word = words.takar;
      const grains = inOrder(word);
      const bits = [["Lp_FanHousing", "Lp_FanBlades"], ["Lp_SoC_Frame", "Lp_SoC_Die", "Lp_SoC_RamA", "Lp_SoC_RamB"]].map((names) => names.map(at));
      [...word, esc.node].forEach((node, i) => aim(node, 0, 0.05, -0.012, { size: 0.24, twist: i % 2 ? 0.2 : -0.2 }));
      grains.forEach(([node], i) => aim(node, 0, 0.04, -0.006, { size: 0.3, twist: i % 2 ? 0.35 : -0.35 }));
      bits.flat().forEach((node) => aim(node, 0, 0.03, 0, { size: 0.16 }));
      const [bar, board] = [at("Lp_TouchBar"), at("Lp_BatteryBoard")];
      aim(bar, -0.004, 0, 0, { twist: 0.035, world: true });
      aim(board, 0.004, 0, 0, { twist: -0.045, world: true });
      const click = (size: number) => () => {
        hopOf("takar", bar, size);
        hopOf("takar", board, size);
      };
      return [
        ...word.map((node, i): (typeof score)[number] => [i * 0.12, () => (hopOf("takar", node), say(i, word.length, 0.8))]),
        [0.48, click(1.2)],
        [0.68, click(0.9)],
        [0.62, () => (hopOf("takar", esc.node), say(esc.index, esc.count, 0.9))],
        ...grains.map(([node], i): (typeof score)[number] => [0.76 + i * 0.035, () => (hopOf("takar", node), say(i, grains.length, 0.5))]),
        ...bits.map((nodes, i): (typeof score)[number] => [
          1.3 + i * 0.12,
          () => {
            nodes.forEach((node) => hopOf("takar", node));
            if (!i) blades.to[0] += PI;
            say(i, 3, 0.7);
          },
        ]),
      ];
    },
    // a wave runs from the F to the right edge, and the boat rides over it
    arus() {
      const row = inOrder().filter(([, x]) => x < width * 1.05);
      const start = project(words.arus[0], 0, 0, 0, a)[0];
      const played = row.filter(([, x]) => x >= start - 1);
      played.forEach(([node]) => aim(node, 0, 0.018, 0, { size: 0.08, roll: -0.045, world: true }));
      aim(esc.node, 0, 0.03, 0, { size: 0.12, twist: 0.3 });
      const crossing = (1.25 * width) / (width - start);
      return [
        [0, () => void (deck.v[1] += kick(BOAT, 1))],
        [0.1, () => void (deck.v[0] -= kick(BOAT, 1))],
        [0.35, () => (hopOf("arus", esc.node), say(esc.index, esc.count, 0.8))],
        ...played.map(([node, x], i): (typeof score)[number] => [((x - start) / width) * crossing, () => (hopOf("arus", node), say(i, played.length, 0.45 + 0.4 * (1 - i / played.length)))]),
      ];
    },
    // the awning rolls up out of the way, the letters jump out of the sign and drop back in one by one, and it rolls out again
    siteos() {
      const word = words.siteos;
      const up = width / height < TALL_BELOW ? 0.075 : 0.17;
      word.forEach((node, i) => aim(node, 0, up, 0, { twist: i % 2 ? 0.5 : -0.5, world: true }));
      aim(esc.node, 0, 0.008, 0, { twist: 0.35 });
      return [
        [0, () => (void (awning.to[0] = 1), say(0, 3, 0.4))],
        ...word.map((node, i): (typeof score)[number] => [i * 0.03, () => void (hop.to[node] = 1)]),
        ...word.map((node, i): (typeof score)[number] => [0.5 + i * 0.15, () => void (hop.to[node] = 0)]),
        ...word.map((node, i): (typeof score)[number] => [0.67 + i * 0.15, () => (void (dip.v[node] += kick(KEY, 0.7)), say(i, word.length, 0.9))]),
        [1.1, () => void (awning.to[0] = 0)],
        [1.35, () => (hopOf("siteos", esc.node), say(esc.index, esc.count, 0.8))],
      ];
    },
    // esc goes down on the shutter, the lens turns a blade, the print goes back into the camera and comes out again
    pixy() {
      const word = words.pixy;
      const print = [lid, ...word];
      const o = lid * TRS;
      own(pose, o, 0, -0.34, -0.33, v3); // behind the camera, then up inside it
      const x = v3[0], y = v3[1], z = v3[2];
      // it is wider than the camera, so it shrinks on its way, and all as one: each part closes in on the print's middle
      const less = 0.34;
      for (const node of print) {
        const p = node * TRS;
        aim(node, x + (pose[o] - pose[p]) * less, y + (pose[o + 1] - pose[p + 1]) * less, z + (pose[o + 2] - pose[p + 2]) * less, { size: -less, world: true });
      }
      return [
        [0, () => press(esc, 1)],
        [0.05, () => void (blades.to[0] += (2 * PI) / 9)],
        [0.12, () => print.forEach((node) => void (hop.to[node] = 1))],
        [0.72, () => print.forEach((node) => void (hop.to[node] = 0))],
        ...word.map((node, i): (typeof score)[number] => [1.05 + i * 0.11, () => (void (dip.v[node] -= kick(KEY, 0.8)), say(i, word.length, 0.8))]),
      ];
    },
  };

  function trick(name: string) {
    if (name !== world || grip < 1) return;
    if (next < score.length) hop.to.fill(0); // cut short: whatever was held out comes back while it starts again
    score = TRICKS[world]().sort((p, q) => p[0] - q[0]);
    clock = next = 0;
  }

  /** Another world, or none: nothing of the last one's trick is left when it is out of sight. */
  function enter(w: World | null) {
    if (w === world) return;
    world = w;
    breath = 0;
    score = [];
    next = 0;
    typed = "";
    [hop, deck, awning, blades].forEach(still);
  }

  return {
    size(w, h) {
      width = w;
      height = h;
    },
    hand,
    tap(x, y, finger) {
      let best: Cap | null = null;
      let least = Infinity;
      for (const cap of caps) {
        if (!reachable(cap) || !face(cap)) continue;
        const u = across(x, y), w = down(x, y);
        const far = hypot(x - a[0], y - a[1]);
        const inside = max(abs(u), abs(w)) <= 1;
        if (!inside && !(finger && far < FINGER)) continue;
        const d = inside ? a[3] : 1e3 + far; // on a cap, the one in front; beside them, the nearest
        if (d < least) [best, least] = [cap, d];
      }
      if (best === esc && shown < LID_OFF) poke(1);
      else if (best && face(best)) press(best, 0.8, within(across(x, y)), within(down(x, y)));
      if (!finger) return;
      // the finger is still down: a sweep goes on from here, and does not press the first cap twice
      hx = x;
      hy = y;
      caps.forEach((cap, i) => (on[i] = cap === best ? 1 : 0));
      lure(x, y);
    },
    leave() {
      hx = hy = NaN;
      near = false;
      tongue.to.fill(0);
      on.fill(0);
    },
    watch(over) {
      watched = over;
    },
    type(letter) {
      if (!world || grip < 1) return;
      const cap = caps.find((x) => x.node === at(keyOf(letter)));
      if (cap && seen(cap.node)) press(cap, 0.7);
      typed = (typed + letter).slice(-WORD[world].length);
      if (typed !== WORD[world]) return;
      typed = "";
      trick(world);
    },
    trick,
    number(i) {
      dip.v[numbers[i - 1]] += kick(KEY, 1.1);
    },
    step(dt, v) {
      shown = v;
      let w: World | null = null;
      grip = 0;
      for (let i = 0; i < HOLDS.length; i++) {
        const h = HOLDS[i];
        if (!(v > h.before && v < h.after)) continue;
        w = h.world;
        grip = min(span(v, h.before, h.from), 1 - span(v, h.to, h.after));
      }
      enter(w);

      let moved = false;
      if (w && w !== "siteos" && grip === 1 && breath < BREATH && (!watched || w === "forma")) {
        breath = min(BREATH, breath + dt);
        moved = true;
      }
      if (next < score.length) {
        clock += dt;
        moved = true;
        while (next < score.length && score[next][0] <= clock) score[next++][1]();
      }
      if (!greeted && v >= BEATS.tongue * 0.98) {
        greeted = true;
        if (v < LID_OFF) tongue.v[0] += kick(WAG, 1);
      }

      swing(m[0], KEY, dt);
      swing(m[1], HOP[w ?? WORLDS[0]], dt);
      for (let i = 0; i < n; i++) {
        moved = run(dip, i, m[0]) || moved;
        moved = run(hop, i, m[1]) || moved;
      }
      moved = run(tongue, 0, swing(m[2], WAG, dt)) || moved;
      moved = run(tongue, 1, swing(m[3], POKE, dt)) || moved;
      swing(m[4], BOAT, dt);
      moved = run(deck, 0, m[4]) || moved;
      moved = run(deck, 1, m[4]) || moved;
      moved = run(awning, 0, swing(m[5], AWNING, dt)) || moved;
      moved = run(blades, 0, swing(m[6], LENS, dt)) || moved;

      // the pointer in the loose parts: each is pushed straight away from it, less the farther it is, and floats back
      const g = Number.isNaN(hx) ? 0 : loosened(v);
      const fx = (hx - width / 2) / (height / 2), fy = (height / 2 - hy) / (height / 2);
      swing(m[7], PUSHED, dt);
      swing(m[8], DRIFT, dt);
      for (let k = 0; k < loose.length; k++) {
        const i = loose[k] * 2;
        let f = 0;
        if (g > 0) {
          const dx = spot[i] - fx, dy = spot[i + 1] - fy, d = hypot(dx, dy) / FIELD.reach;
          f = d < 1 ? (FIELD.push * g * gives[k] * (1 - d * d) ** 2) / (FIELD.reach * (d + 0.08)) : 0;
          push.to[i] = dx * f;
          push.to[i + 1] = dy * f;
        } else push.to[i] = push.to[i + 1] = 0;
        moved = run(push, i, m[f > 0 ? 7 : 8]) || moved;
        moved = run(push, i + 1, m[f > 0 ? 7 : 8]) || moved;
      }
      return moved;
    },
    nudge(l, view, fovY) {
      pose.set(l);
      const tan = Math.tan(fovY / 2);
      if (loosened(shown) > 0)
        for (let k = 0; k < loose.length; k++) {
          const i = loose[k], o = i * TRS;
          const x = l[o], y = l[o + 1], z = l[o + 2];
          const unit = -(view[2] * x + view[6] * y + view[10] * z + view[14]) * tan; // metres in half the picture's height, there
          spot[i * 2] = (view[0] * x + view[4] * y + view[8] * z + view[12]) / unit;
          spot[i * 2 + 1] = (view[1] * x + view[5] * y + view[9] * z + view[13]) / unit;
          const px = push.x[i * 2], py = push.x[i * 2 + 1];
          if (px === 0 && py === 0) continue;
          for (let q = 0; q < 3; q++) l[o + q] += (view[q * 4] * px + view[q * 4 + 1] * py) * unit;
          // and blown over: about the line across its way
          const t = FIELD.turn;
          turn(l, o, (view[1] * px - view[0] * py) * t, (view[5] * px - view[4] * py) * t, (view[9] * px - view[8] * py) * t);
        }

      if (world) {
        for (let i = 0; i < n; i++) {
          if (hop.x[i] === 0 && hop.v[i] === 0) continue;
          const o = i * TRS, w = i * 6;
          const x = (way[w + 5] ? hop.x[i] : abs(hop.x[i])) * grip; // a cap in the wave dips under; any other bounces off what it stands on
          for (let q = 0; q < 3; q++) l[o + q] += way[w + q] * x;
          grow(l, o, 1 + way[w + 3] * x);
          turn(l, o, 0, way[w + 4] * x, 0, true);
          turn(l, o, 0, 0, way[w + 5] * hop.v[i] * grip);
        }
        const turned = clamp01(breath / BREATH);
        // a vote, and another one: whoever has just cast one jumps up, once each while the count on the screen goes up
        if (world === "forma" && turned < 1)
          for (let i = 0; i < caps.length; i += 2) {
            const { node } = caps[i], t = (breath - ((i * 0.618) % 1) * 4.2) / 0.5;
            if (t > 0 && t < 1 && node !== esc.node && !words.forma.includes(node)) l[node * TRS + 1] += 0.072 * t * (1 - t) * grip;
          }
        const spin = blades.x[0] + (world === "arus" || turned === 1 ? 0 : 2 * PI * turned * turned * (3 - 2 * turned)); // one whole turn
        if (spin) turn(l, lens * TRS, 0, spin * grip, 0, true);
        if (world === "arus") {
          // the boat rolls about the waterline, everything on it with it: the lid carries the app's window along
          const roll = (ROCK.turn * sin((2 * PI * breath) / ROCK.every) * (1 - turned) + deck.x[0] * 0.075) * grip;
          const s = sin(roll), k = cos(roll);
          for (let i = 0; i < boat.length; i++) {
            const o = boat[i] * TRS, x = l[o], y = l[o + 1];
            l[o] = k * x - s * y;
            l[o + 1] = s * x + k * y + deck.x[1] * 0.011 * grip;
            turn(l, o, 0, 0, roll);
          }
        }
        if (world === "siteos" && awning.x[0] !== 0) {
          // the lid turns about its back edge until it is edge on; the shop's window hangs from it, and stays where it is
          const r = -0.25 * awning.x[0] * grip;
          const o = shop * TRS;
          turn(l, lid * TRS, r, 0, 0, true);
          const s = sin(-r), k = cos(-r), y = l[o + 1] - holderY, z = l[o + 2] - holderZ;
          l[o + 1] = holderY + k * y - s * z;
          l[o + 2] = holderZ + s * y + k * z;
          turn(l, o, -r, 0, 0);
        }
      }

      for (let i = 0; i < caps.length; i++) {
        const node = caps[i].node, x = dip.x[node];
        if (x === 0) continue;
        const o = node * TRS;
        own(l, o, 0, -PRESS.travel * x * l[o + 7], 0, v3);
        for (let q = 0; q < 3; q++) l[o + q] += v3[q];
        grow(l, o, 1 - PRESS.shrink * x);
        turn(l, o, lean[node * 2 + 1] * PRESS.tilt * x, 0, -lean[node * 2] * PRESS.tilt * x, true);
      }

      if (voted) l.fill(1, ink * TRS + 7, ink * TRS + 10);
      // the tongue: esc swings about the place where it leaves the lid, and slides out and in
      const out = 1 - span(shown, BEATS.tongue, LID_OFF);
      if (out > 0 && (tongue.x[0] !== 0 || tongue.x[1] !== 0)) {
        const o = esc.node * TRS;
        const r = tongue.x[0] * TONGUE.lean * out;
        grow(l, o, 1 + TONGUE.grow * max(0, tongue.x[1]) * out);
        const back = -half[esc.node * 3 + 2] * l[o + 7] * TONGUE.root;
        own(l, o, 0, 0, back, v3);
        for (let q = 0; q < 3; q++) l[o + q] += v3[q];
        turn(l, o, 0, r, 0, true);
        own(l, o, 0, 0, max(-TONGUE.back, tongue.x[1] * TONGUE.out) * out - back, v3);
        for (let q = 0; q < 3; q++) l[o + q] += v3[q];
      }
    },
    home: (node, p, out) => home(node, p[0], p[1], p[2], out),
    hidden: (anchor) => world === "pixy" && hop.x[lid] > 0.06 && anchor.startsWith("win."),
  };
}
