/**
 * The word machine: the laptop's keyboard, whose caps fly out and spell a word over it. It draws with the same renderer
 * and the same model as the home page's film (paper-gl/scene.ts); the film's poses are not used. Here every cap is a small
 * state of its own, written into the one pose of a show made for this page, and frames are drawn only while a cap moves.
 *
 * What the screen looks like is the page's business: CSS lays out the box for the word and the band for the keyboard,
 * and the camera is worked out from those two, so the keyboard and the word sit there on any screen.
 */
import { PART, type PartEvent } from "@/laptop/film";
import type { LaptopAssets } from "@/laptop/load";
import { clamp01 } from "@/motion/progress";
import { nodeIndex, TRS, type Model, type Primitive } from "@/paper-gl/glb";
import { mixTRS } from "@/paper-gl/math3d";
import { createScene, type Scene } from "@/paper-gl/scene";
import { prepareShow } from "@/paper-gl/show";
import { CAPS, copyOf, ESC, setWord, type Place } from "./word";

export type Box = { x: number; y: number; w: number; h: number };
/** The page in CSS px: the stage, the box the word stands in, and the band the keys lie in. */
export type Layout = { w: number; h: number; word: Box; keys: Box };

const ESC_NODE = "Lp_Key_esc";
const LETTERS = ["1234567890", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const nodeOf = new Map<string, string>([
  ...LETTERS.flatMap((row, r) => Array.from(row, (ch, i): [string, string] => [ch, `Lp_Key_r${r}_${String(i + 1).padStart(2, "0")}`])),
  ["esc", ESC_NODE],
]);
/** The keys that do something else than type their letter. */
const DOES: Record<string, string> = { Lp_Key_r4_04: " ", Lp_Key_r0_13: "Backspace", Lp_Key_r2_12: "Enter" };

const CAP = 0.0163; // a cap's width, in metres
const TOP = 0.0145; // the height of the caps' tops
const LEGEND = 0.0025; // and of a letter in its dish, from the cap's middle; a shade under it, so that it stays over the dish as it grows
/** In the word every sign is as high as a letter is on its cap: a digit with a sign over it grows, one that has its cap to itself (1 to 4) shrinks. */
const GROW = { letter: 1, digit: 1.6, numeral: 0.76, esc: 1 };
/** What is drawn of the laptop: the deck with its keys, and the hinge at its back edge. No lid, no screen, no insides. */
const SHOWN = /^Lp_(TopCase|KeyPlate|TouchBar|TouchID|Trackpad|HingeBarrel|Key_)/;
/** The keys are lit from below in the ground's own colour, so a hole looks right through the machine: this high, in metres. */
const LIGHT_Y = 0.0097;
/** The keys' block on the deck, middle and size, in metres; a portrait screen shows the letters and lets the rest run off. */
const BLOCK = { z: -0.041, depth: 0.104, wide: { x: 0, across: 0.292 }, tall: { x: -0.0186, across: 0.2 } };
const FOV = (26 * Math.PI) / 180;
/** The word stands this far along the way from the lens to the keys, leaning back a little so the caps' front edges show. */
const NEARER = 0.62;
const LEAN_BACK = (-13 * Math.PI) / 180;

const FLIGHT = 540; // ms, from the keyboard to the word or back
const HOP = 300;
const RING = 520; // how long a cap rings after it lands
const FOLLOW = 75; // the word closes up, or makes room, as a spring of this time constant

type Cap = {
  /** Rows in the pose: the cap, its letter, and the sign over a digit. */
  row: number; face: number; sign: number;
  /** How large the letter gets, and how far off the cap's middle it is printed. */
  grow: number; off: number;
  home: Float32Array;
  /** Where it set out from, where it goes, and where that place itself is heading; TRS each, in the world. */
  from: Float32Array; to: Float32Array; goal: Float32Array;
  /** The flight's two handles. */
  a: Float32Array; b: Float32Array;
  /** Its place in the word, or -1 at home. */
  at: number;
  t0: number; dur: number; flying: boolean;
  /** 0 on the keyboard, 1 in the word: how far the letter has grown, and where that was as it set out. */
  big: number; big0: number;
  hop0: number; hopH: number;
  ring0: number; ring: number;
};

const q = new Float32Array(4);
/** out = a * b, quaternions xyzw. */
function turn(out: Float32Array, at: number, ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number) {
  out[at] = aw * bx + ax * bw + ay * bz - az * by;
  out[at + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[at + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[at + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/** The renderer's tone curve (`neutral` in paper-gl/scene.ts). */
function neutral(c: number[]): number[] {
  const x = Math.min(...c);
  const a = c.map((v) => v - (x < 0.08 ? x - 6.25 * x * x : 0.04));
  const peak = Math.max(...a);
  if (peak < 0.76) return a;
  const top = 1 - 0.0576 / (peak - 0.52);
  const white = 1 - 1 / (0.15 * (peak - top) + 1);
  return a.map((v) => ((v * top) / peak) * (1 - white) + top * white);
}
/** The light which that curve turns into a colour of the page (0 to 255), found by trying: what one try misses, the next adds. */
export function toLight(rgb: number[]): number[] {
  const want = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  let c = want;
  for (let i = 0; i < 400; i++) {
    const got = neutral(c);
    c = c.map((v, k) => Math.max(v + want[k] - got[k], 0));
  }
  return c;
}

/**
 * Makes the machine out of the laptop: keeps what is shown, adds the spare caps, gives every letter a node of its own so it
 * can grow on its cap, and lays a light under the keys for each ground. The model is this page's own copy (loadLaptop).
 */
function addSpares(model: Model, grounds: number[][]) {
  const names: string[] = [];
  model.prims = model.prims.filter((p) => SHOWN.test(model.nodes[p.node].name));
  const add = (name: string, parent: number, prims: Primitive[]) => {
    const node = model.nodes.length;
    model.nodes.push({ name, extras: null, parent, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], matrix: null, children: [] });
    model.prims.push(...prims.map((p) => ({ ...p, node })));
    names.push(name);
    return node;
  };
  /** A legend's triangles above or below its cap's middle: from 6 to 0 a digit has its sign over it. */
  const half = (p: Primitive, low: boolean): Primitive => {
    const index: number[] = [];
    for (let i = 0; i < p.index.length; i += 3) {
      const z = [0, 1, 2].reduce((sum, k) => sum + p.position[p.index[i + k] * 3 + 2], 0);
      if (z > 0 === low) index.push(p.index[i], p.index[i + 1], p.index[i + 2]);
    }
    return { ...p, index: new Uint16Array(index) };
  };
  const plate = model.prims.find((p) => p.node === nodeIndex(model, "Lp_KeyPlate"))!;
  grounds.forEach((rgb, i) => {
    const [x, z] = [0.139, 0.0532]; // the key plate's half width and depth
    add(`light.${i + 1}`, -1, [{
      ...plate, uv: null, index: new Uint16Array([0, 1, 2, 2, 1, 3]),
      position: new Float32Array([-x, 0, -z, -x, 0, z, x, 0, -z, x, 0, z]), normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
      color0: new Float32Array(16), // no other light falls on it
      material: { ...plate.material, name: "light", emissive: toLight(rgb) as [number, number, number] },
    }]);
  });
  const caps = Array.from(nodeOf, ([ch, name]) => {
    const node = nodeIndex(model, name);
    const own = model.prims.filter((p) => p.node === node);
    const digit = ch <= "9" && own.every((p) => !p.material.name.startsWith("Lp_Cap_")); // with a sign over it: the caps in a world's colour (tools/keys.mjs) have none
    const legend = own.filter((p) => /Legend/.test(p.material.name));
    const body = own.filter((p) => !legend.includes(p));
    // esc glows a little: upright in the word's shade its red would turn to brown
    if (ch === "esc") for (const p of body) p.material = { ...p.material, emissive: [p.color[0] * 0.3, p.color[1] * 0.3, p.color[2] * 0.3] };
    model.prims = model.prims.filter((p) => !legend.includes(p));
    const face = digit ? legend.map((p) => half(p, true)) : legend;
    const sign = digit ? legend.map((p) => half(p, false)) : [];
    let lo = Infinity, hi = -Infinity;
    for (const p of face) for (const i of Array.from(p.index)) [lo, hi] = [Math.min(lo, p.position[i * 3 + 2]), Math.max(hi, p.position[i * 3 + 2])];
    return Array.from({ length: ch === "esc" ? 1 : CAPS }, (_, copy) => {
      const id = copy ? `${name}#${copy}` : name;
      if (copy) add(id, -1, body);
      else names.push(id);
      const at = copy ? model.nodes.length - 1 : node;
      add(`${id}.face`, at, face);
      if (digit) add(`${id}.sign`, at, sign);
      return { ch, id, grow: ch === "esc" ? GROW.esc : digit ? GROW.digit : ch <= "9" ? GROW.numeral : GROW.letter, off: (lo + hi) / 2 };
    });
  }).flat();
  model.order = Int32Array.from([...Array.from(model.order), ...Array.from({ length: model.nodes.length - model.order.length }, (_, i) => model.order.length + i)]);
  return { caps, names };
}

export type Machine = {
  /** Spell this word. `arriving`: the caps set out one after another, not as they are typed. */
  spell(word: string, arriving?: boolean): void;
  /** esc stomps, and as it lands `then` runs and a wave goes through the word. */
  stomp(then: (from: Box) => void): void;
  /** What is under this point of the stage: a key's letter, "Backspace", "Enter", "Escape", or a cap in the word by its place. */
  at(x: number, y: number): string | number | null;
  hop(place: number): void;
  /** Lights the keys from below in this ground's colour (1 to 4). */
  light(c: number): void;
  layOut(to: Layout, dpr: number): void;
  /** Draws the word at rest at this size and hands the picture to `use`, then puts the stage back. */
  picture(to: Layout, use: (canvas: HTMLCanvasElement) => void): void;
  destroy(): void;
};

export function createMachine(
  canvas: HTMLCanvasElement,
  { model, show: film, env, images }: LaptopAssets,
  /** The four grounds' colours, 0 to 255. */
  grounds: number[][],
  on: { state: (s: "live" | "lost") => void; landed: (place: number) => void; still: () => boolean },
): Machine {
  const { caps: made, names } = addSpares(model, grounds);
  const rest = (id: string) => {
    const [x, y, z] = model.nodes[nodeIndex(model, id.replace(/#.*/, ""))].t;
    return [x, id.includes("#") ? 0.005 : y, z, 0, 0, 0, 1, 1]; // the spares lie under the plate, below their letter's hole
  };
  const nodes = names;
  const rows = nodes.map((id) => (/^light/.test(id) ? [0, 0.004, -0.0405, 0, 0, 0, 1, 1] : /\.(face|sign)$/.test(id) ? [0, 0, 0, 0, 0, 0, 1, 1] : rest(id)));
  const camera = { eye: [0, 1, 1], target: [0, 0, 0], up: [0, 1, 0], fovY: (FOV * 180) / Math.PI, aspect: 1 } as { eye: [number, number, number]; target: [number, number, number]; up: [number, number, number]; fovY: number; aspect: number };
  const show = prepareShow(
    { version: 1, model: film.file.model, beats: [{ id: "word", at: 0 }], nodes, poses: { word: rows }, cameras: { wide: { word: camera } }, env: film.file.env },
    model,
  );
  const pose = show.poses[0];
  const scene: Scene = createScene(canvas, { model, show, env, images, onState: on.state });

  const newCap = (id: string, grow: number, off: number): Cap => {
    const row = nodes.indexOf(id);
    const home = pose.slice(row * TRS, row * TRS + TRS);
    return {
      row, face: nodes.indexOf(`${id}.face`), sign: nodes.indexOf(`${id}.sign`), grow, off, home,
      from: home.slice(), to: home.slice(), goal: home.slice(), a: new Float32Array(3), b: new Float32Array(3),
      at: -1, t0: 0, dur: 0, flying: false, big: 0, big0: 0, hop0: 0, hopH: 0, ring0: 0, ring: 0,
    };
  };
  const letters = new Map<string, Cap[]>();
  for (const { ch, id, grow, off } of made) letters.set(ch, [...(letters.get(ch) ?? []), newCap(id, grow, off)]);
  const all = Array.from(letters.values()).flat();
  const esc = letters.get("esc")![0];
  /** The cap at each place of the word (null: a space). */
  let line: (Cap | null)[] = [];
  let word = "";

  // ---------- the stage: where a point of the page is in the world ----------
  let stage: Layout | null = null;
  let ratio = 1;
  let el = 0.7, D = 0.5; // the camera's height angle and distance
  const eye = new Float32Array(3), up = new Float32Array(3), back = new Float32Array(3);
  let mpp = 0; // metres to a px at the word
  let size = 0; // a cap in the word, in px

  /** The camera looks straight down the deck's middle, from as high as makes the five rows fill their band. */
  function look({ w, h, keys }: Layout) {
    const { x, across } = BLOCK[w / h < 8 / 7 ? "tall" : "wide"];
    const half = Math.tan(FOV / 2), m = across / keys.w; // metres to a px at the rows' middle
    const to = [0, 0, 0];
    let rise = 0.6, dy = (keys.y + keys.h / 2 - h / 2) * m;
    D = (h * m) / (2 * half);
    /** Where a line across the deck shows, in px from the top. */
    const shows = (z: number) => {
      const vy = TOP - eye[1], vz = z - eye[2];
      return h / 2 - ((vy * up[1] + vz * up[2]) / -(vy * back[1] + vz * back[2]) / half) * (h / 2);
    };
    for (let i = 0; i < 12; i++) {
      el = Math.asin(rise);
      back.set([0, rise, Math.cos(el)]);
      up.set([0, Math.cos(el), -rise]);
      to[0] = x + (w / 2 - (keys.x + keys.w / 2)) * m;
      to[1] = TOP + up[1] * dy;
      to[2] = BLOCK.z + up[2] * dy;
      for (let k = 0; k < 3; k++) eye[k] = to[k] + back[k] * D;
      const top = shows(BLOCK.z - BLOCK.depth / 2), foot = shows(BLOCK.z + BLOCK.depth / 2);
      rise = Math.min(Math.max((rise * keys.h) / (foot - top), 0.4), 0.88);
      dy += (keys.y + keys.h / 2 - (top + foot) / 2) * m;
    }
    const cam = show.cameras.wide[0];
    cam.eye = [eye[0], eye[1], eye[2]];
    cam.target = [to[0], to[1], to[2]];
    cam.up = [up[0], up[1], up[2]];
    cam.aspect = w / h;
    mpp = (2 * D * NEARER * half) / h;
  }

  /** The place of a cap in the word as a TRS in the world. */
  function stand(p: Place, scale: number, out: Float32Array) {
    const { w, h, word: box } = stage!;
    const x = (box.x + box.w / 2 + p.x * size - w / 2) * mpp, y = (h / 2 - (box.y + box.h / 2 + p.y * size)) * mpp;
    for (let k = 0; k < 3; k++) out[k] = eye[k] - back[k] * D * NEARER + up[k] * y;
    out[0] += x;
    const tip = (Math.PI / 2 - el + LEAN_BACK) / 2, roll = (-p.lean * Math.PI) / 360, s = Math.sin(roll);
    turn(out, 3, back[0] * s, back[1] * s, back[2] * s, Math.cos(roll), Math.sin(tip), 0, 0, Math.cos(tip));
    out[7] = out[8] = out[9] = (size * mpp * scale) / CAP;
  }

  /** Gives every cap in the word, and esc, the place it heads for. `now` is false when it should close up smoothly. */
  function place(now: boolean) {
    if (!stage) return;
    const { places, esc: end, w, h } = setWord(word, stage.w / stage.h < 8 / 7);
    size = Math.min(stage.word.w / w, stage.word.h / h);
    line.forEach((cap, i) => {
      if (!cap) return;
      stand(places[i]!, 1, cap.goal);
      if (now) cap.to.set(cap.goal);
    });
    stand(end, ESC / 1.08, esc.goal);
    if (now) esc.to.set(esc.goal);
  }

  // ---------- motion ----------
  let raf = 0;
  let last = 0;
  let dead = false;
  let idle = 0;
  let hops = 0;
  let after: ((from: Box) => void) | null = null;

  /** Sends a cap off to where it is due. It leaves a key straight up, and comes down on its place from above. */
  function launch(c: Cap, at: number, wait: number, dur: number, high = 1) {
    const t0 = performance.now() + wait;
    c.from.set(pose.subarray(c.row * TRS, c.row * TRS + TRS));
    if (at < 0 && c !== esc) c.goal.set(c.home);
    c.to.set(c.goal);
    c.big0 = c.big;
    const lift = size * mpp * high;
    const left = c.at >= 0 || c === esc, lands = at >= 0 || c === esc; // up is the picture's in the word, the deck's on the keyboard
    for (let k = 0; k < 3; k++) {
      c.a[k] = (left ? up[k] : k === 1 ? 1 : 0) * lift * (left ? 1 : 1.4);
      c.b[k] = (lands ? up[k] : k === 1 ? 1 : 0) * lift * (lands ? 1.1 : 1.6);
    }
    c.at = at;
    c.t0 = t0;
    c.dur = dur;
    c.flying = true;
    c.hopH = c.ring = 0;
  }
  const hopUp = (c: Cap, high: number, wait: number) => {
    if (c.flying) return;
    c.hop0 = performance.now() + wait;
    c.hopH = high;
  };
  const ring = (c: Cap | null | undefined, now: number, strength: number) => {
    if (!c || c.flying) return;
    c.ring0 = now;
    c.ring = strength;
  };
  const tell = (index: number, strength: number) =>
    window.dispatchEvent(new CustomEvent(PART, { detail: { index: Math.max(index, 0), count: Math.max(word.length, 1), strength } }) satisfies PartEvent);

  function land(c: Cap, now: number) {
    c.flying = false;
    if (c === esc) {
      ring(c, now, 0.5);
      after?.(boxOf(esc));
      after = null;
      return;
    }
    if (c.at < 0) return tell(word.length, 0.25);
    ring(c, now, 1);
    ring(line[c.at - 1], now, 0.45);
    ring(line[c.at + 1] ?? esc, now, 0.45);
    tell(c.at, 0.8);
    on.landed(c.at);
  }

  /** Keeps a row's rotation in q, to be turned in place. */
  function hold(o: number) {
    for (let i = 0; i < 4; i++) q[i] = pose[o + 3 + i];
  }
  /** One cap's pose at this moment. True while it is moving. */
  function step(c: Cap, now: number, k: number): boolean {
    const o = c.row * TRS;
    let moving = false;
    if (c.at >= 0 || c === esc) {
      // its place may itself be moving, as the word closes up round a letter
      let d = 0;
      for (let i = 0; i < TRS; i++) {
        const gap = c.goal[i] - c.to[i];
        c.to[i] += gap * k;
        d = Math.max(d, Math.abs(gap));
      }
      if (d > 1e-5) moving = true;
      else c.to.set(c.goal);
    }
    if (c.flying) {
      const t = clamp01((now - c.t0) / c.dur);
      const e = t * t * (3 - 2 * t);
      mixTRS(pose, o, c.from, 0, c.to, 0, e);
      const u = 1 - t, w0 = u * u * (u + 3 * t), w1 = t * t * (t + 3 * u), wa = 3 * u * u * t, wb = 3 * u * t * t;
      for (let i = 0; i < 3; i++) pose[o + i] = c.from[i] * w0 + c.to[i] * w1 + c.a[i] * wa + c.b[i] * wb;
      if (c !== esc) {
        // over once, end over end, on the way
        const spin = -Math.PI * e;
        hold(o);
        turn(pose, o + 3, q[0], q[1], q[2], q[3], Math.sin(spin), 0, 0, Math.cos(spin));
      }
      c.big = c.big0 + ((c.at < 0 && c !== esc ? 0 : 1) - c.big0) * e;
      moving = true;
      if (t >= 1) land(c, now);
    } else {
      for (let i = 0; i < TRS; i++) pose[o + i] = c.to[i];
      if (c.hopH) {
        const t = clamp01((now - c.hop0) / HOP);
        const y = 4 * t * (1 - t) * c.hopH * size * mpp;
        for (let i = 0; i < 3; i++) pose[o + i] += up[i] * y;
        moving = true;
        if (t >= 1) {
          c.hopH = 0;
          ring(c, now, 0.6);
          if (c !== esc) tell(c.at, 0.5);
        }
      }
      if (c.ring) {
        const t = now - c.ring0;
        const left = c.ring * Math.exp(-t / 110);
        const roll = (left * Math.sin(t / 26) * 0.16) / 2, s = Math.sin(roll);
        hold(o);
        turn(pose, o + 3, back[0] * s, back[1] * s, back[2] * s, Math.cos(roll), q[0], q[1], q[2], q[3]);
        const dip = left * Math.cos(t / 40) * 0.07 * size * mpp;
        for (let i = 0; i < 3; i++) pose[o + i] -= up[i] * dip;
        moving = true;
        if (t > RING) c.ring = 0;
      }
    }
    {
      // the letter grows about its own middle, which slides to the cap's as it does; the sign over a digit steps aside
      const g = 1 + (c.grow - 1) * c.big, f = c.face * TRS;
      pose[f + 1] = LEGEND * (1 - g);
      pose[f + 2] = c.off * (1 - c.big) - c.off * g;
      pose[f + 7] = pose[f + 8] = pose[f + 9] = g;
      if (c.sign >= 0) pose[c.sign * TRS + 7] = pose[c.sign * TRS + 8] = pose[c.sign * TRS + 9] = Math.max(1 - c.big * 1.6, 0.001);
    }
    return moving;
  }

  function draw(now: number): boolean {
    const k = 1 - Math.exp(-Math.min(Math.max(now - last, 0), 100) / FOLLOW);
    last = now;
    let moving = false;
    for (let i = 0; i < all.length; i++) if (step(all[i], now, k)) moving = true;
    scene.frame(0);
    return moving;
  }
  function tick(now: number) {
    raf = 0;
    if (dead || !stage) return;
    if (draw(now)) raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (raf || dead || !stage) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  /** esc hops on the spot three times, as a caret blinks, and then waits quietly. */
  function wait() {
    window.clearTimeout(idle);
    if (on.still()) return;
    idle = window.setTimeout(() => {
      hopUp(esc, 0.22, 0);
      wake();
      if (++hops < 3) wait();
    }, 1300);
  }
  /** Everything where it is due, at once, with one note for all that lands. */
  function settle() {
    let landed = -1;
    for (const c of all) {
      if (c.at >= 0 || c === esc) c.to.set(c.goal);
      else c.to.set(c.home);
      const wasFlying = c.flying;
      c.flying = false;
      c.hopH = c.ring = 0;
      c.big = c.at >= 0 || c === esc ? 1 : 0;
      if (wasFlying && c.at >= 0) on.landed((landed = c.at));
    }
    if (landed >= 0) tell(landed, 0.8);
  }
  function boxOf(c: Cap): Box {
    const { esc: p } = setWord(word, stage!.w / stage!.h < 8 / 7);
    const box = stage!.word, w = size * (c === esc ? ESC / 1.08 : 1), h = c === esc ? (w * 10) / 16.3 : w;
    return { x: box.x + box.w / 2 + p.x * size - w / 2, y: box.y + box.h / 2 + p.y * size - h / 2, w, h };
  }

  // ---------- what lies under a point ----------
  const deck = model.nodes
    .map((n, i) => ({ n, i }))
    .filter(({ n }) => /^Lp_Key_(r\d_\d\d|esc)$/.test(n.name))
    .map(({ n, i }) => {
      let half = 0;
      for (const p of model.prims) if (p.node === i) for (let k = 0; k < p.position.length; k += 3) half = Math.max(half, p.position[k]);
      const letter = Array.from(nodeOf).find(([, name]) => name === n.name)?.[0];
      return { does: letter ?? DOES[n.name] ?? null, x: n.t[0], z: n.t[2], w: half + 0.0014, d: (n.name === ESC_NODE ? 0.005 : 0.008) + 0.0014 };
    });

  return {
    spell(next, arriving = false) {
      const caps = Array.from(next, (ch, i) => (ch === " " ? null : letters.get(ch)![copyOf(next, i)]));
      const was = line;
      word = next;
      line = caps;
      hops = 0;
      place(false);
      if (!stage) return;
      const gone = was.filter((c): c is Cap => c !== null && !caps.includes(c));
      gone.forEach((c, i) => launch(c, -1, i * 40, FLIGHT, 0.7));
      let n = 0;
      const gap = arriving ? Math.min(120, 1500 / Math.max(next.length, 1)) : 45;
      caps.forEach((c, i) => {
        if (!c) return;
        if (c.at < 0) launch(c, i, n++ * gap, FLIGHT);
        else c.at = i;
      });
      launch(esc, -1, 0, HOP, 0.55);
      if (on.still()) {
        settle();
        draw(performance.now());
      }
      wake();
      wait();
    },
    stomp(then) {
      const wave = () => {
        for (let i = 0; i < line.length; i++) if (line[line.length - 1 - i]) hopUp(line[line.length - 1 - i]!, 0.34, i * 42);
      };
      hops = 0;
      if (!stage || on.still()) {
        then(stage ? boxOf(esc) : { x: 0, y: 0, w: 0, h: 0 });
        return;
      }
      after = (from) => {
        then(from);
        wave();
      };
      launch(esc, -1, 0, HOP, 1.1);
      wake();
      wait();
    },
    at(x, y) {
      if (!stage) return null;
      const { places } = setWord(word, stage.w / stage.h < 8 / 7);
      const cx = stage.word.x + stage.word.w / 2, cy = stage.word.y + stage.word.h / 2;
      for (let i = 0; i < places.length; i++) {
        const p = places[i];
        if (p && Math.abs(x - cx - p.x * size) < size / 2 && Math.abs(y - cy - p.y * size) < size / 2) return i;
      }
      const e = boxOf(esc);
      if (x > e.x && x < e.x + e.w && y > e.y && y < e.y + e.h) return "Enter";
      // the ray through this point, down to the tops of the caps
      const m = (2 * Math.tan(FOV / 2)) / stage.h, rx = (x - stage.w / 2) * m, ry = (stage.h / 2 - y) * m;
      const dy = -back[1] + up[1] * ry, dz = -back[2] + up[2] * ry;
      if (dy >= 0) return null;
      const t = (TOP - eye[1]) / dy, wx = eye[0] + rx * t, wz = eye[2] + dz * t;
      return deck.find((c) => Math.abs(wx - c.x) < c.w && Math.abs(wz - c.z) < c.d)?.does ?? null;
    },
    hop(i) {
      const c = line[i];
      if (!c || on.still()) return;
      hopUp(c, 0.4, 0);
      hops = 0;
      wake();
      wait();
    },
    light(c) {
      grounds.forEach((_, i) => (pose[nodes.indexOf(`light.${i + 1}`) * TRS + 1] = i + 1 === c ? LIGHT_Y : 0.004));
      wake();
    },
    layOut(to, dpr) {
      stage = to;
      ratio = dpr;
      scene.resize(to.w, to.h, dpr);
      look(to);
      place(true);
      const now = performance.now();
      last = now;
      if (draw(now)) wake(); // resizing clears the canvas, so it is drawn again before this frame shows
    },
    picture(to, use) {
      const back$ = stage!;
      settle();
      stage = to;
      scene.resize(to.w, to.h, 1);
      look(to);
      place(true);
      draw(performance.now());
      use(canvas);
      stage = back$;
      scene.resize(back$.w, back$.h, ratio);
      look(back$);
      place(true);
      draw(performance.now());
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(idle);
      scene.destroy();
    },
  };
}
