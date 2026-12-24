#!/usr/bin/env node
// Writes the film's own beats into the show file: the five worlds, the number keys between them, the tongue and the end.
//
//   node tools/film.mjs [--out public/models/mbp13.json]
//
// The machine's own poses (shut, open, boot, booted, login, desk, bang, bang.hold, fold, end) came from Blender and are
// kept as they are; every other beat is written here, from src/laptop/timeline.json, so running it twice changes nothing.
// World units are metres, as in the show file; a pose is one [t, q, s] per moving node, in its parent's space.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readGlb } from "./glb-io.mjs";

const at$ = (p) => new URL(`../${p}`, import.meta.url);
const SHOW = at$("public/models/mbp13.json");
const FILE = JSON.parse(readFileSync(SHOW, "utf8"));
const TIMELINE = JSON.parse(readFileSync(at$("src/laptop/timeline.json"), "utf8"));
const GLB = readGlb(fileURLToPath(at$("public/models/mbp13.glb"))), MODEL = GLB.json;
const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : SHOW;

// the phones' displays (tools/ballot.mjs) are younger than the poses that came from Blender: off in all of them
for (const { name, translation, rotation } of MODEL.nodes) if (/^Lp_Ballot/.test(name) && !FILE.nodes.includes(name)) {
  FILE.nodes.push(name);
  FILE.stagger.push(0);
  for (const rows of Object.values(FILE.poses)) rows.push([...translation, ...rotation, 0.001]);
}
const NAMES = FILE.nodes;
const row = (n) => NAMES.indexOf(n);

// ---- vectors, quaternions, rigid transforms with one scale
const rad = (d) => (d * Math.PI) / 180;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a, b) => add(a, mul(b, -1));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, b, t) => add(a, mul(sub(b, a), t));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qrot = (q, v) => {
  const u = [q[0], q[1], q[2]];
  const t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
};
const qaxis = (axis, deg) => {
  const s = Math.sin(rad(deg) / 2);
  return [...mul(norm(axis), s), Math.cos(rad(deg) / 2)];
};
/** The turn whose x, y and z axes land on these three. */
const qbasis = (x, y, z) => {
  const m = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  const t = m[0] + m[4] + m[8];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
  if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
  if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
  const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
  return [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s];
};
const FLAT = [0, 0, 0, 1];
const T = (t = [0, 0, 0], q = FLAT, s = 1) => ({ t, q, s });
const add$ = (p, v) => ({ ...p, t: add(p.t, v) });
const comp = (a, b) => ({ t: add(a.t, qrot(a.q, mul(b.t, a.s))), q: qmul(a.q, b.q), s: a.s * b.s });
const inv = (a) => {
  const q = [-a.q[0], -a.q[1], -a.q[2], a.q[3]];
  return { t: mul(qrot(q, a.t), -1 / a.s), q, s: 1 / a.s };
};
const fromRow = (r) => T([r[0], r[1], r[2]], [r[3], r[4], r[5], r[6]], r[7]);
const near$ = (v, d) => +v.toFixed(d);
/** A row of the show file: to the hundredth of a millimetre, or coarser for what is only passing through. */
const toRow = (p, d = 5) => [...p.t.map((v) => near$(v, d)), ...p.q.map((v) => near$(v, Math.min(d, 4))), near$(p.s, 4)];
/** Where a part stands in the machine by the model itself. */
const HOME = (n) => MODEL.nodes.find((m) => m.name === n).translation;
const rest = (n) => fromRow(FILE.poses.shut[row(n)]);
const mm = (v) => v / 1000;

// ---- cameras
/** A camera from where it looks: target, azimuth (0 is in front), elevation, distance, roll, lens (vertical degrees at `aspect`). */
function cam({ target, az = 0, el = 20, dist = 1, roll = 0, fov = 20, aspect = 1.6, shift = [0, 0] }) {
  const [a, e, r] = [rad(az), rad(el), rad(roll)];
  const back = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  const flat = [Math.cos(a), 0, -Math.sin(a)];
  const top = cross(back, flat);
  const right = add(mul(flat, Math.cos(r)), mul(top, Math.sin(r)));
  const up = add(mul(top, Math.cos(r)), mul(flat, -Math.sin(r)));
  const to = add(add(target, mul(right, shift[0])), mul(up, shift[1]));
  return { eye: add(to, mul(back, dist)), target: to, up, right, back, fovY: fov, aspect, dist };
}
/** A camera that puts the point `pt` at (x%, y%) of its frame. `turned` is the same shot with `by` added to its angles: that point stays. */
function aim(o, pt, x, y) {
  const hh = o.dist * Math.tan(rad(o.fov / 2));
  return {
    ...cam({ ...o, target: pt, shift: [-(x / 50 - 1) * hh * (o.aspect ?? 1.6), -(1 - y / 50) * hh] }),
    turned: (by) => aim({ ...o, ...Object.fromEntries(Object.entries(by).map(([k, v]) => [k, (o[k] ?? 0) + v])) }, pt, x, y),
  };
}
const distFor = (width, fov, aspect = 1.6) => width / aspect / 2 / Math.tan(rad(fov / 2));
/** The world point at (x%, y%) of the frame, `depth` in front of the eye. */
function at(c, x, y, depth) {
  const hh = depth * Math.tan(rad(c.fovY) / 2);
  return add(add(add(c.eye, mul(c.back, -depth)), mul(c.right, (x / 50 - 1) * hh * c.aspect)), mul(c.up, (1 - y / 50) * hh));
}
/** Where a world point falls in the frame: [x%, y%, depth]. */
function seen(c, p) {
  const v = sub(p, c.eye), z = -dot(v, c.back), hh = z * Math.tan(rad(c.fovY) / 2);
  return [50 + (dot(v, c.right) / (hh * c.aspect)) * 50, 50 - (dot(v, c.up) / hh) * 50, z];
}
/** A pose t of the way from one to the other, as math3d's mixTRS mixes them. */
const between = (a, b, t) => {
  const d = a.q.reduce((n, v, i) => n + v * b.q[i], 0), o = Math.acos(Math.min(1, Math.abs(d))), sin = Math.sin(o) || 1;
  const [u, v] = o < 1e-3 ? [1 - t, t] : [Math.sin((1 - t) * o) / sin, Math.sin(t * o) / sin];
  return T(mix(a.t, b.t, t), a.q.map((n, i) => n * u + b.q[i] * (d < 0 ? -v : v)), a.s + (b.s - a.s) * t);
};
/** The camera t of the way (eased) from one to the other, as sampleCamera mixes them. */
function camBetween(a, b, t) {
  const eye = mix(a.eye, b.eye, t), target = mix(a.target, b.target, t), back = norm(sub(eye, target));
  const right = norm(cross(mix(a.up, b.up, t), back));
  return { eye, target, back, right, up: cross(back, right), fovY: a.fovY + (b.fovY - a.fovY) * t, aspect: a.aspect + (b.aspect - a.aspect) * t, dist: Math.hypot(...sub(eye, target)) };
}
/** The same, but never lower than `floor`: what is low in the frame comes nearer to the lens instead. */
function above(c, x, y, depth, floor = 0.03) {
  const ray = sub(at(c, x, y, 1), c.eye);
  return at(c, x, y, ray[1] < 0 ? Math.min(depth, (floor - c.eye[1]) / ray[1]) : depth);
}
/** World metres in one percent of the frame's width at this depth. */
const pct = (c, depth) => (2 * depth * Math.tan(rad(c.fovY) / 2) * c.aspect) / 100;
/** The turn that lays a flat part (its face is +y, its top edge -z) square to the lens, then rolled, yawed and pitched there. */
function facing(c, roll = 0, yaw = 0, pitch = 0) {
  let q = qbasis(c.right, c.back, mul(c.up, -1));
  if (yaw) q = qmul(qaxis(c.up, yaw), q);
  if (pitch) q = qmul(qaxis(c.right, pitch), q);
  if (roll) q = qmul(qaxis(c.back, roll), q);
  return q;
}
/** Written at the show file's aspect with the same width in frame, so it holds from the picture's shape down to a narrower one (fitFovY). */
const camera = (c, aspect) => ({
  eye: c.eye.map((v) => +v.toFixed(5)),
  target: c.target.map((v) => +v.toFixed(5)),
  up: c.up.map((v) => +v.toFixed(5)),
  fovY: +((Math.atan((Math.tan(rad(c.fovY / 2)) * c.aspect) / aspect) * 360) / Math.PI).toFixed(4),
  aspect,
});

// ---- the machine's parts
const KEYS = NAMES.filter((n) => /^Lp_Key_/.test(n));
const LETTERS = Object.fromEntries(["1234567890", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].flatMap((letters, r) => [...letters].map((ch, i) => [ch, `Lp_Key_r${r}_${String(i + 1).padStart(2, "0")}`])));
const key = (ch) => LETTERS[ch];
const word = (s) => [...s].map(key);
const NUMBERS = word("12345");
const ESC = "Lp_Key_esc";
/** Caps wider than one unit, in mm; the rest are 16.3 square. */
const WIDE = { Lp_Key_r4_04: 92.3, Lp_Key_r3_00: 40, Lp_Key_r3_11: 40, Lp_Key_r2_00: 30.5, Lp_Key_r2_12: 30.5, Lp_Key_r1_00: 25.8, Lp_Key_r0_13: 25.8, Lp_Key_r4_03: 21.1, Lp_Key_r4_05: 21.1 };
const widthOf = (k) => mm(WIDE[k] ?? 16.3);
const UNIT = KEYS.filter((k) => !(k in WIDE) && !/arrow|esc/.test(k)); // the square caps
const G = {
  board: ["Lp_LogicBoard", "Lp_NandA", "Lp_NandB", "Lp_WifiShield", "Lp_Pmic", "Lp_TbtA", "Lp_TbtB", "Lp_AudioShield", "Lp_Passives", "Lp_Inductors", "Lp_Connectors"],
  soc: ["Lp_SoC_Frame", "Lp_SoC_Die", "Lp_SoC_RamA", "Lp_SoC_RamB"],
  fan: ["Lp_FanHousing", "Lp_FanBlades"],
  heat: ["Lp_FinStack", "Lp_HeatPipe"],
  base: ["Lp_BottomCase", "Lp_Foot_0", "Lp_Foot_1", "Lp_Foot_2", "Lp_Foot_3"],
  screws: [0, 1, 2, 3, 4, 5].map((i) => `Lp_Screw_${i}`),
  cells: ["Lp_Cell_L_front", "Lp_Cell_L_back", "Lp_Cell_C_left", "Lp_Cell_C_right", "Lp_Cell_R_front", "Lp_Cell_R_back"],
  deck: ["Lp_TopCase", "Lp_KeyPlate"],
  track: ["Lp_TrackPlate", "Lp_TapEngine"],
  bar: ["Lp_TouchBar", "Lp_TouchID"],
  small: ["Lp_Ribbons", "Lp_BatteryBoard"],
};
/** The windows hang from the lid through a node at the display's middle. */
const DISPLAY = T([0, 0.00078, 0.1093], [1, 0, 0, 0]);

class Pose {
  constructor(from) { this.m = new Map(NAMES.map((n, i) => [n, fromRow(FILE.poses[from][i])])); }
  get(n) { return this.m.get(n); }
  set(n, p) { this.m.set(n, p); return this; }
  /** A window, placed in the world. */
  win(slug, p) { return this.set(`Lp_Win_${slug}`, comp(inv(comp(this.get("Lp_LidPivot"), DISPLAY)), p)); }
  /** Parts that move as one: the point `pivot` of their rest pose lands on t, turned and scaled about it. */
  group(names, pivot, t, q = FLAT, s = 1) { const g = comp(T(t, q, s), T(mul(pivot, -1))); names.forEach((n) => this.set(n, comp(g, rest(n)))); return this; }
  /** Not in this object: packed inside it at `place`, too small to see, so that it bursts out of there. */
  off(names, place) { names.forEach((n) => this.set(n, T(place, FLAT, 0.001))); return this; }
  rows(d, fine = []) { return NAMES.map((n) => toRow(this.get(n), fine.includes(n) ? 5 : d)); }
}
/** What moves as one laptop, shut or open: base, deck and trackpad (the lid is on its own). */
const HULL = [...G.base, ...G.deck, "Lp_Trackpad"];
/** Everything but the base, the lid and the windows. */
const INSIDES = [...KEYS, ...G.deck, ...G.track, ...G.cells, ...G.small, ...G.board, ...G.bar, ...G.screws, ...G.fan, ...G.heat, ...G.soc, "Lp_Trackpad", "Lp_Speaker_L", "Lp_Speaker_R"];

/** The square caps that are free for a world to use: not in its word, not a number key. */
const free = (letters) => UNIT.filter((k) => !word(letters).includes(k) && !NUMBERS.includes(k));
const RICE = free("LUNCH").slice(0, 15), SEA = free("FLOW"), FAR = SEA.slice(0, 21);
const NEAR = ["Lp_Key_r2_12", "Lp_Key_r3_00", SEA[22], SEA[23], "Lp_Key_r0_13", SEA[24], SEA[25], "Lp_Key_r1_00", ...SEA.slice(26, 32)];
const TALL = 375 / 812; // the tall cameras are composed on a phone
/*
 * What each world hands over: its pose, the place its unused parts are packed (heart), its two shots, and `drift`, the angles
 * (in degrees) by which the shot has turned either way at the two ends of the hold, so that scrolling through it moves something.
 * `fit`: a tall stage wider than this shape shows the whole height of the tall picture, smaller, and does not cut its ends off.
 * `low`: the parts that stand elsewhere on a tall stage, by name, as this shot of it needs them: so near to the lens that its turn would carry them out.
 */

// ---- 1. Forma: the hall it was made for. The lid is the screen over the stage, the base its floor, the caps the seats, seen from the back
/** The first row, as at any public event: the wide white ones, for the guests of honour. */
const SOFAS = ["Lp_Key_r4_03", "Lp_Key_r1_00", "Lp_Key_r2_00", "Lp_Key_r3_00", "Lp_Key_r3_11", "Lp_Key_r2_12", "Lp_Key_r0_13", "Lp_Key_r4_05"];
const CROWD = free("VOTE").filter((k) => !/r4_/.test(k));
const PHONES = NAMES.filter((n) => /^Lp_Ballot_/.test(n)), holder = (n) => n.replace("Ballot", "Key");
/** The rows behind them, each on an arc round the stage: how far from it, how many seats, and by how many seats its middle is to the right: every other row looks through the gaps. */
const ROWS = [[0.119, 11, 0], [0.149, 13, 1.5], [0.179, 15, 2]];
/** Who has just jumped up in the picture that is held. */
const JUMPER = CROWD[22];
function forma() {
  const heart = [0, 0.09, -0.13]; // behind the screen
  const p = new Pose("shut").off(INSIDES, heart);
  const [fov, el, s] = [40, 22, 2.24];
  p.group(G.base, [0, 0, 0], [0, 0, 0.012], FLAT, 1.36);
  const hinge = [0, 0.0111, -0.1024], lean = qaxis([1, 0, 0], -(90 + el)); // the lid stands square to the lens, so the recording is no trapeze
  p.set("Lp_LidPivot", T(hinge, lean));
  const screen = add(hinge, qrot(lean, [0, 0.0008, 0.1093]));
  const c = aim({ el, dist: distFor((0.128 * s) / 0.43, fov), fov }, screen, 24, 28.8);
  p.win("forma", T(add(screen, mul(c.back, 0.004)), facing(c), s));
  /** A seat `off` in front of the stage and `along` metres from its middle, on an arc struck from `bow` behind it. */
  const stage = -0.055, bow = 0.15;
  const seat = (k, off, along, s) => {
    const R = off + bow, a = along / R;
    p.set(k, T([Math.sin(a) * R, 0.0105 * s, stage - bow + Math.cos(a) * R], qmul(qaxis([0, 1, 0], (a * 180) / Math.PI), qaxis([1, 0, 0], 76)), s));
  };
  const gap = 0.0034;
  let x = -SOFAS.reduce((n, k) => n + widthOf(k) + gap, -gap) / 2;
  for (const k of SOFAS) { seat(k, 0.089, x + widthOf(k) / 2, 1); x += widthOf(k) + gap; }
  const rows = [];
  let n = 0;
  for (const [off, count, right] of ROWS) {
    rows.push(CROWD.slice(n, n + count));
    rows.at(-1).forEach((k, i) => seat(k, off, (i - (count - 1) / 2 + right) * 0.0224, 1.08));
    n += count;
  }
  const seated = p.get(JUMPER);
  p.set(JUMPER, { ...seated, t: add(seated.t, [0, 0.021, 0]), q: qmul(seated.q, qaxis([0, 1, 0], 15)) });
  // a phone each, held up at the left shoulder, its display to the holder and so to us
  PHONES.forEach((n, i) => { const k = p.get(holder(n)); p.set(n, comp(inv(k), T(add(k.t, add(mul(c.up, 0.0125), add(mul(c.right, -0.0095), mul(c.back, 0.007)))), facing(c, -12 + 24 * golden(i)), 0.112))); });
  word("VOTE").forEach((k, i) => p.set(k, T([(i - 1.5) * 0.044075, 0.0197, stage + 0.018], qaxis([1, 0, 0], 78), 2.15)));
  // near the lens, in the corner of the floor: esc, its hand up with its own phone, the trackpad
  p.set("Lp_Trackpad", T(at(c, 60, 54, 0.4), facing(c, -84), 0.74));
  p.set("Lp_Ballot", { ...p.get("Lp_Ballot"), s: 1 });
  p.set(ESC, T(at(c, 60, 77.2, 0.385), facing(c, 4, 0, -14), 2.6));
  // on a tall stage the two stand on the right of the word: x%, y% and how many % of the width they take. That seat is at the picture's edge there: nobody jumps
  const low = (t) => {
    const near = (d, [x, y, w], wide, ...turn) => T(at(t, x, y, d), facing(t, ...turn), (w * pct(t, d)) / wide);
    return { Lp_Trackpad: near(0.3, [88.5, 78.6, 17.5], 0.082, -84), [ESC]: near(0.29, [87.4, 85.6, 14.8], 0.0163, 4, 0, -14), [JUMPER]: seated };
  };
  return { pose: p, heart, wide: c, tall: aim({ el, dist: distFor((0.128 * s) / 0.92, 36, TALL), fov: 36, aspect: TALL }, screen, 50, 55.2), fit: 0.485, low, drift: { az: 1 }, rows };
}

// ---- 2. Takar means to measure out: the machine packed as a lunch box, seen from straight above
function takar() {
  const heart = [0, -0.03, 0]; // under the tray
  const p = new Pose("shut").off(INSIDES, heart);
  const floor = 0.002;
  const lay = (n, x, z, s = 1, turn = 0, y = 0.009) => p.set(n, T([mm(x), floor + y, mm(z)], qaxis([0, 1, 0], turn), s));
  G.base.forEach((n) => p.set(n, rest(n))); // the tray
  const dish = [mm(-33), floor + 0.014, mm(-29)];
  p.set("Lp_LidPivot", add$(rest("Lp_LidPivot"), [0, -0.0175, 0])); // the lid flat under it, out of sight
  p.win("takar", T(dish, FLAT, 1.76));
  p.group(G.fan, rest("Lp_FanHousing").t, [mm(117), floor + 0.006, mm(-74)]);
  p.group(G.soc, rest("Lp_SoC_Frame").t, [mm(117), floor + 0.006, mm(-28)], FLAT, 1.6);
  const letters = word("LUNCH");
  letters.forEach((k, i) => lay(k, -127 + i * 37.4, 71, 2.06));
  lay(ESC, 62.5, 71, 2.5); // the egg
  RICE.forEach((k, i) => lay(k, 99.5 + (i % 3) * 17.6, 5 + Math.floor(i / 3) * 19.2, 0.98));
  p.set("Lp_TouchBar", T([mm(-171), floor + 0.012, mm(26)], qaxis([0, 1, 0], 91.5), 0.94)); // the chopsticks
  p.set("Lp_BatteryBoard", T([mm(-185), floor + 0.012, mm(30)], qaxis([0, 1, 0], 87.5), 1.84));
  return {
    pose: p, heart,
    wide: aim({ el: 90, dist: distFor(0.512, 18), fov: 18, roll: -5 }, [0, floor, 0], 68.6, 58.5),
    tall: aim({ el: 90, dist: distFor(0.256, 30, TALL), fov: 30, roll: -4, aspect: TALL }, dish, 47.5, 30.5),
    drift: { roll: 1 },
  };
}

// ---- 3. Arus means current: the open laptop as a boat on a sea of its own caps, seen from the water
function arus() {
  const heart = [0, 0.006, -0.02]; // in the hull
  const p = new Pose("open").off(INSIDES.filter((n) => !HULL.includes(n)), heart);
  const [fov, el, s] = [44, 1.5, 2.24];
  const hinge = [0, 0.0111, -0.1024], lean = qaxis([1, 0, 0], -(90 + el));
  p.set("Lp_LidPivot", T(hinge, lean));
  const sail = add(hinge, qrot(lean, [0, 0.0008, 0.1093]));
  const c = aim({ el, dist: distFor((0.128 * s) / 0.46, fov), fov }, sail, 28.5, 34);
  p.win("arus", T(add(sail, mul(c.back, 0.004)), facing(c), s));
  p.set(ESC, T([0.1145, 0.0275, 0.045], facing(c, 0, 0, -32), 2.1)); // on deck, looking over the W
  /** Caps on a sine wave from x0%, each tilted to its slope; returns where the row ends. */
  const wave = (caps, depth, y, height, length, phase, scale, x0) => {
    let x = x0;
    for (const k of caps) {
      const w = ((widthOf(k) + 0.0022) * scale) / pct(c, depth);
      const a = ((x + w / 2) / length) * 2 * Math.PI + phase;
      const slope = (Math.cos(a) * height * 2 * Math.PI * 0.625) / length;
      p.set(k, T(at(c, x + w / 2, y - Math.sin(a) * height, depth), facing(c, (Math.atan(slope) * 180) / Math.PI, 0, -34), scale));
      x += w;
    }
    return x;
  };
  wave(FAR, 0.6, 61.2, 0.7, 17, 0.4, 1, 49);
  const near = (caps, scale, x) => wave(caps, 0.255, 69, 1.9, 34, 0.7, scale, x);
  near(NEAR.slice(1, 12), 1.05, near(word("FLOW"), 1.5, near(NEAR.slice(0, 1), 1.25, -3.5)));
  wave(NEAR.slice(12), 0.15, 97, 2, 60, 1.4, 1.35, 82); // two big ones cut by the corner
  return { pose: p, heart, wide: c, tall: aim({ el: 11, dist: distFor(0.326, 40, TALL), fov: 40, aspect: TALL }, sail, 50, 24.4), drift: { az: 1 } };
}

// ---- 4. SiteOS builds a page from sections: the parts stacked into a shop front, seen square on through a long lens
function siteos() {
  const heart = [0, 0.09, -0.13]; // behind the shop window
  const p = new Pose("shut").off(INSIDES.filter((n) => !HULL.includes(n)), heart); // the hull is the pavement
  const [fov, el, s, wall, ground] = [8, 10, 1.965, -0.09, 0.0115];
  const height = 0.08 * s;
  const pane = [0, ground + 0.004 + height / 2, wall];
  const c = aim({ el, dist: distFor(0.585, fov), fov }, pane, 69.5, 62.5);
  const front = (n, x, y, z, k, pitch = 0) => p.set(n, T([x, y, z], facing(c, 0, 0, pitch), k));
  const [k, signY, gap] = [1.72, ground + 0.004 + height + 0.0165, 0.0024];
  let x = -((2 * 0.04 + 4 * 0.0163 + 5 * gap) * k) / 2;
  for (const n of ["Lp_Key_r3_00", ...word("OPEN"), "Lp_Key_r3_11"]) { // the sign
    const w = widthOf(n) * k;
    front(n, x + w / 2, signY + 0.0045, wall + 0.038, k, -20); // out at the awning's edge, in the light
    x += w + gap * k;
  }
  const lean = qaxis([1, 0, 0], 7);
  p.set("Lp_LidPivot", T(add([0, signY + 0.019, wall + 0.045], qrot(lean, [0, 0, -0.2145])), lean)); // the awning
  p.win("siteos", T(pane, facing(c), s));
  front("Lp_Speaker_L", 0.1395, pane[1], wall + 0.004, 1.96); // the columns
  front("Lp_Speaker_R", -0.1395, pane[1], wall + 0.004, 1.96);
  front(ESC, 0.08, ground + 0.012, 0.018, 2.3, -30); // at the door
  return { pose: p, heart, wide: c, tall: aim({ el, dist: distFor(0.2858, 14, TALL), fov: 14, aspect: TALL }, pane, 50, 72.3), fit: 0.492, drift: { az: 1.5 } };
}

// ---- 5. Pixy edits photos: the base plate, the fan and esc as an instant camera, the lid as the print coming out of it
function pixy() {
  const dist = 1, c = aim({ el: 74, dist, fov: 26 }, [0, 0.2, 0], 50, 50);
  const heart = at(c, 48.5, 50, dist + 0.12); // behind the print
  const p = new Pose("shut").off(INSIDES, heart);
  const s = (44 * pct(c, dist)) / 0.128, unit = s / 1.76;
  const lie = facing(c, 5), middle = at(c, 48.5, 57.5, dist);
  /** On the print, in mm right and up of the picture's middle. */
  const onPrint = (x, y, lift = 0) => add(middle, add(qrot(lie, [mm(x) * unit, 0, -mm(y) * unit]), mul(c.back, lift)));
  const size = 0.845 * unit;
  p.set("Lp_LidPivot", T(add(onPrint(0, -9.5, -0.012), qrot(lie, mul([0, 0, -0.1093], size))), lie, size));
  p.win("pixy", T(onPrint(0, 0, 0.004), lie, s));
  word("SMILE").forEach((n, i) => p.set(n, T(onPrint((i - 2) * 29, -84, 0.004), lie, 1.42 * unit)));
  const near = 0.95, body = at(c, 48.5, 11.2, near), turn = facing(c, 2); // in front of the print, which comes out from behind it a little more askew
  const big = 0.88; // so it is as large in the picture as at 1.1 m
  const onBody = (x, y, lift) => add(body, add(qrot(turn, [mm(x) * big, 0, -mm(y) * big]), mul(c.back, lift)));
  p.group(G.base, rest("Lp_BottomCase").t, body, turn, 1.02 * big);
  // low on the body: a 16:9 or a 9:16 stage cuts it off right above them
  p.group(G.fan, rest("Lp_FanHousing").t, onBody(0, -56, 0.02), turn, 1.85 * big); // the lens
  p.set("Lp_Trackpad", T(onBody(-104, -40, 0.012), turn, 0.5 * big)); // the flash
  p.set(ESC, T(onBody(104, -38, 0.012), turn, 2.5 * big)); // the shutter
  return { pose: p, heart, wide: c, tall: aim({ el: 74, dist: distFor(0.3695, 40, TALL), fov: 40, aspect: TALL }, middle, 50, 34), fit: 0.523, drift: { roll: 1 }, press: mul(c.back, -0.006), turn };
}

// ---- the travels
// On the way to a world the old object bursts to the edges of the frame while esc hops onto the next number key; the
// world opens out of that key (worlds.ts) and the new object is put together in front of it, esc last.
const cues = {}, starts = {}, upright = { poses: {}, starts: {} };
/** A part's own way into a beat: its share of the travel, its ease, an arc it flies (metres, full half way) and a spin [axis, turns]. */
const cue = (beat, names, from, to, ease = "inOut", arc, spin) => [names].flat().forEach((n) => ((cues[beat] ??= {})[n] = [near$(from, 3), near$(to, 3), ease, ...(arc || spin ? [(arc ?? []).map((v) => near$(v, 4))] : []), ...(spin ? [spin.map((v) => near$(v, 2))] : [])]));
/** Where a part sets out from instead of the beat before; it must be out of sight at both. */
const start = (beat, name, p) => ((starts[beat] ??= {})[name] = toRow(p, 3));
/** Where a part stands at a beat, or sets out from, on a tall stage. */
const low = (kind, beat, name, p) => ((upright[kind][beat] ??= {})[name] = toRow(p, kind === "poses" ? 5 : 3));

const ORDER = ["forma", "takar", "arus", "siteos", "pixy"];
/** As in src/laptop/worlds.ts. */
const WORD = { forma: "VOTE", takar: "LUNCH", arus: "FLOW", siteos: "OPEN", pixy: "SMILE" };
/** Must match KEY in src/laptop/worlds.ts: the world opens as this square. */
const KEY = { wide: 20, tall: 34 };
const CHILDREN = NAMES.filter((n) => /^Lp_(LidShell|Glass|Diffuser|ScreenMark|Boot|Stk_|Win_|Ballot)/.test(n));
const SHELLS = ["Lp_LidPivot", ...G.base, ...G.deck];
/** Dark plates and crumbs: they leave the frame with the shells, so the ring is caps and parts one can name. */
const CRUMBS = [...G.cells, ...G.track, "Lp_LogicBoard", "Lp_Ribbons", "Lp_Passives", "Lp_Inductors", "Lp_Connectors"];
/** How large a loose part is in the frame round a number key, against its size in the machine. */
const LOOSE = [[/Key_r4_04/, 0.8], [/Key/, 1.75], [/Trackpad|LogicBoard|TouchBar|Ribbons|TrackPlate/, 0.55], [/Cell/, 0.8], [/Speaker|BatteryBoard|Passives|Inductors|Connectors|HeatPipe/, 0.9], [/./, 1.4]];
const golden = (i, k = 0.618034) => (i * k) % 1;
/** The point t (0..1, from the left's middle over the top) of the way round the frame's border, in % from its middle; the short sides take fewer parts. */
function border(t) {
  const side = 0.075, long = 0.5 - 2 * side, u = t < 0.5 ? t : t - 0.5, k = t < 0.5 ? 1 : -1;
  const [x, y] = u < side ? [-50, -(u / side) * 50] : u < side + long ? [((u - side) / long) * 100 - 50, -50] : [50, ((u - side - long) / side) * 50 - 50];
  return [x * k, y * k];
}

/** The number key's beat: the key square to the lens, esc on top of it, every loose part round the frame's edges. */
function number(beat, n, view, from, letters, edge, fresh) {
  const c = cam({ target: [0, 0.05, 0], ...view }), D = view.dist, p = new Pose("shut");
  const one = key(String(n)), size = (KEY.wide * pct(c, D)) / 0.0163;
  letters = letters.filter((name) => !fresh.includes(name));
  const loose = NAMES.filter((name) => !CHILDREN.includes(name) && !SHELLS.includes(name) && name !== ESC && name !== one && !letters.includes(name));
  // round the frame in the order they sit round the old object's heart, so that each leaves the way it points; what was packed inside fills the gaps
  const heart = seen(from.wide, from.heart);
  const turn = (name, i) => {
    const q = from.pose.get(name), [x, y] = seen(from.wide, q.t);
    return q.s < 0.01 ? golden(i) * 2 * Math.PI - Math.PI : Math.atan2((y - heart[1]) * 0.6, x - heart[0]);
  };
  const away = {}, hidden = [...CRUMBS, ...fresh];
  for (const far of [0, 3]) {
    const ring = loose.filter((name) => hidden.includes(name) === !!far).map((name, i) => [name, turn(name, i)]).sort((a, b) => a[1] - b[1]);
    ring.forEach(([name], i) => {
      const [x, y] = border((i + 0.5) / ring.length), k = far || 0.8 + golden(i) * 0.26;
      // wide sees the frame's own border; a phone sees its middle and twice its height, so every other part above and below goes on up or down
      const [u, v] = !far && Math.abs(y) === 50 && i % 2 ? [x * 0.52, Math.sign(y) * (58 + golden(i, 0.7548) * 40)] : [x * k, y * k];
      const t = above(c, 50 + u, 50 + v, D * (1 + golden(i, 0.5698) * 0.3)), depth = seen(c, t)[2];
      const s = (LOOSE.find(([like]) => like.test(name))[1] * pct(c, depth)) / 0.00612;
      p.set(name, T(t, facing(c, ((i * 47) % 70) - 35, ((i * 29) % 70) - 35, ((i * 17) % 70) - 35), s));
      away[name] = [50 + u * 2.4, 50 + v * 2.4, depth];
    });
  }
  // the letters of the word to come stand in line at the edge they will drop from
  letters.forEach((name, i) => {
    const x = (i - (letters.length - 1) / 2) * 9.5, t = above(c, 50 + x, edge + golden(i) * 5, D);
    p.set(name, T(t, facing(c, golden(i + 1) * 30 - 15, 0, -8), (2.5 * pct(c, seen(c, t)[2])) / 0.00612));
  });
  // its foot is its outline in the picture: that is what fills KEY's share, and the top stands nearer to the lens
  p.set(one, T(add(at(c, 50, 50, D), qrot(facing(c, 0, 0, -8), [0, mm(1.1) * size, 0])), facing(c, 0, 0, -8), size));
  p.set(ESC, T(at(c, 50, 50 - 10 * 1.6 * 0.975 - 7.4, D), facing(c, -4, 0, -8), size * 0.42));
  // the tall lens: the same key, KEY.tall of a phone's width
  const fov = (Math.atan((Math.tan(rad(view.fov / 2)) * 1.6 * KEY.wide) / KEY.tall / TALL) * 360) / Math.PI;
  return { pose: p, heart: c.target, wide: c, tall: cam({ target: [0, 0.05, 0], ...view, fov, aspect: TALL }), away, one, beat };
}

/** Puts parts that hold together at (x%, y%) of the number key's wide frame, `far` times as deep as the key and never lower than `floor`, turned as they were. */
function leave(k, from, names, pivot, x, y, far, floor = 0.08) {
  const g = comp(T(above(k.wide, x, y, k.wide.dist * far, floor)), T(mul(from.pose.get(pivot).t, -1)));
  names.forEach((n) => k.pose.set(n, comp(g, from.pose.get(n))));
  cue(k.beat, names, 0, 0.9, "inOut");
}
/** The same for a window, which goes its own way. */
function leaveWin(k, from, slug, x, y, far) {
  const w = comp(comp(from.pose.get("Lp_LidPivot"), DISPLAY), from.pose.get(`Lp_Win_${slug}`));
  k.pose.win(slug, { ...w, t: at(k.wide, x, y, k.wide.dist * far) });
  cue(k.beat, `Lp_Win_${slug}`, 0, 0.9, "inOut");
}
// on wide the machine comes home and shuts clear of the closing words, in the middle under the last print
Object.assign(FILE.cameras.wide.fold, { eye: [0.50759, 0.74336, 1.3418], target: [-0.0958, 0.14399, -0.01344] });
Object.assign(FILE.cameras.wide.end, { eye: [-0.63195, 0.57378, 0.7036], target: [-0.04545, 0.02378, -0.04708] });
/** A Blender camera of the show file as one of ours. */
function kept(id) {
  const { eye, target, up, fovY, aspect } = FILE.cameras.wide[id];
  return camBetween(...[0, 0].map(() => ({ eye, target, up, fovY: (Math.atan((Math.tan(rad(fovY / 2)) * aspect) / 1.6) * 360) / Math.PI, aspect: 1.6 })), 0);
}
const smooth = (t) => t * t * t * (t * (6 * t - 15) + 10);
/** How the camera eases into a beat where it is not inOut: at the bang it is out of the way before the parts fly; at night it is back at once, so the machine is clear of the last words. */
const GLIDE = { bang: "out", fold: "out" };
const EASES = { inOut: smooth, out: (t) => 1 - (1 - t) ** 3, linear: (t) => t, drop: (t) => (t / 0.7) ** 2 }; // as show.ts has them; a drop up to where it lands
/** When, 0..1, an ease is t of the way. */
const when = (ease, t) => { let [a, b] = [0, 1]; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (EASES[ease](m) < t) a = m; else b = m; } return a; };
/**
 * A part flies across the picture from where it was at `a` (or `at0`) to where it is at `b`. The camera moves under it, so its
 * way is solved for the picture at a third and at two thirds of the way: `hang` says how far along the straight line it is by
 * then (0 at first: it waits where it was in the frame), `lift` how many % of the frame's height above that line, `near` how
 * many times as close to the lens. Or `via` names those two points itself, in the picture (two numbers) or in the world (three). `turns` are cartwheels: it spins in the plane of its own face.
 */
function fly(beat, a, b, name, from, to, ease, { lift = 0, near = 1, hang = [1 / 3, 2 / 3], at0 = a.pose.get(name).t, via, turns } = {}) {
  const at1 = b.pose.get(name).t, p = seen(a.wide, at0), q = seen(b.wide, at1);
  const [u, v] = [1 / 3, 2 / 3].map((t, i) => {
    const w = 8 / 9, c = camBetween(a.wide, b.wide, EASES[GLIDE[beat] ?? "inOut"](from + (to - from) * when(ease, t)));
    const [x, y, z] = via ? [...via[i], q[2]] : add(mix(p, q, hang[i]), [0, -lift * w, 0]);
    return sub(via?.[i].length === 3 ? via[i] : at(c, x, y, z * (1 + (near - 1) * w)), mix(at0, at1, t));
  });
  cue(beat, name, from, to, ease, [...mul(add(u, v), 9 / 16), ...mul(sub(u, v), 27 / 16)], turns && [0, 1, 0, turns]);
}
/** They wait at the edge of the frame, then drop into place one after the other. */
const drop = (beat, k, w, names, late, each, near) => names.forEach((n, i) => fly(beat, k, w, n, late + i * each, Math.min(1, late + i * each + 0.72), "drop", { near, hang: [0.02, 0.42], turns: -1 }));

const W = { forma: forma(), takar: takar(), arus: arus(), siteos: siteos(), pixy: pixy() };
for (const slug of ORDER) for (const o of ORDER) if (o !== slug) W[slug].pose.set(`Lp_Win_${o}`, { ...W[slug].pose.get(`Lp_Win_${o}`), s: 0.001 });

/** id -> its pose (rows) and its two cameras. */
const beats = {};
const put = (id, { pose, wide, tall, fit = 9 / 16, low: stood = {} }, extra = {}, rough) => (Object.entries(stood).forEach(([n, p]) => low("poses", id, n, p)), beats[id] = { rows: pose.rows(rough, rough && [ESC, ...NUMBERS]), wide: camera(wide, 16 / 9), tall: camera(tall, fit), ...extra });
const keep = (id, from = id, extra = {}) => (beats[id] = { rows: FILE.poses[from], wide: FILE.cameras.wide[from], tall: FILE.cameras.tall[from], ...extra });
const was = Object.fromEntries(FILE.beats.map((b) => [b.id, { ease: b.ease, spread: b.spread }]));

for (const id of ["open", "boot", "booted", "login", "desk"]) keep(id, id, was[id]);
// under the shut lid the caps sit down in their wells: as they stand on the deck they would be in the glass
const SINK = 0.0025;
const sunken = (id) => { const pose = new Pose(id); KEYS.forEach((n) => { const { t } = pose.get(n); pose.set(n, T([t[0], HOME(n)[1] - SINK, t[2]])); }); return pose; };
for (const id of ["shut", "end"]) keep(id, id, { ...was[id], rows: sunken(id).rows() });
keep("room", "end", { rows: beats.end.rows });
/** From left to right over the keyboard, each cap for `takes` of the travel into the beat; `over` is how far it shoots past its place. */
const ripple = (beat, from, to, takes, ease, over = 0) => KEYS.forEach((n) => { const when = from + ((HOME(n)[0] + 0.13) / 0.26) * (to - takes - from); cue(beat, n, when, when + takes, ease, over && [0, over, 0]); });
ripple("end", 0.02, 0.5, 0.16, "in"); // down again before the lid is there

// the bang: esc is the first part to leave, and floats over the rest while it comes apart
const esc = (c, x, y, depth, share, ...turn) => T(at(c, x, y, depth), facing(c, ...turn), (share * pct(c, depth)) / 0.0163);
const desk = { pose: new Pose("desk"), wide: kept("desk") };
/** Where the windows hang, two on the left and three on the right: their middles in the frame, and how deep. The upper ones low enough for their name tags to stand over them on a 16:9 screen. */
const HANG = {
  bang: { forma: [24.5, 22.8, 1.73], takar: [23.7, 55.2, 1.73], arus: [73.1, 20.4, 1.73], siteos: [73.6, 45, 1.73], pixy: [73.1, 69.5, 1.73] },
  "bang.hold": { forma: [22.7, 21.4, 1.632], takar: [21.4, 55.6, 1.64], arus: [74.7, 20.2, 1.595], siteos: [74.8, 45.3, 1.6], pixy: [74.2, 70.3, 1.61] },
};
const [bang, burst] = [["bang", 41, 15, -16], ["bang.hold", 43, 12, -7]].map(([id, x, y, roll]) => {
  const wide = kept(id), beat = { pose: new Pose(id).set(ESC, esc(wide, x, y, wide.dist * 0.7, 8, roll, 14, -12)), wide, heart: [0, 0.12, 0] };
  const lid = inv(comp(beat.pose.get("Lp_LidPivot"), DISPLAY));
  for (const [o, spot] of Object.entries(HANG[id])) beat.pose.set(`Lp_Win_${o}`, { ...beat.pose.get(`Lp_Win_${o}`), t: comp(lid, T(at(wide, ...spot))).t });
  keep(id, id, { ...was[id], ease: GLIDE[id], rows: beat.pose.rows() });
  return beat;
});
fly("bang", desk, bang, ESC, 0, 0.72, "linear", { lift: 4, near: 0.75, turns: -1 });
cue("bang", "*", 0.08, 1);

// the tongue: the lid ajar, esc out of the front edge
{
  const [shut, open] = ["shut", "open"].map((id) => fromRow(FILE.poses[id][row("Lp_LidPivot")]));
  const t = 0.035, sign = Math.sign(shut.q.reduce((n, v, i) => n + v * open.q[i], 0)) || 1;
  const q = shut.q.map((v, i) => v * (1 - t) + sign * open.q[i] * t), l = Math.hypot(...q);
  const pose = sunken("shut").set("Lp_LidPivot", T(shut.t, q.map((v) => v / l))).set(ESC, T([0.05, 0.0165, 0.117], qmul(qaxis([0, 1, 0], -14), qaxis([1, 0, 0], 16)), 2.8));
  keep("tongue", "shut", { rows: pose.rows() });
  ripple("open", 0.36, 0.86, 0.2, "out", 0.0016); // they pop up as soon as the lid is out of the way
  cue("open", ESC, 0.34, 0.96, "inOut", [0, 0.08, 0], [0, 1, 0, 1]); // it waits for the lid, then hops over the keys to its own place
}

/** What comes in from outside the frame, not out of the ring: the travel gives it a start of its own, so it must be gone at the number key. */
const FRESH = {
  forma: ["Lp_Trackpad"],
  takar: ["Lp_TouchBar", "Lp_BatteryBoard", ...G.fan, ...G.soc, ...RICE],
  arus: [...word("FLOW"), ...FAR, ...NEAR, "Lp_Trackpad"],
  siteos: ["Lp_Speaker_L", "Lp_Speaker_R", "Lp_Key_r3_00", "Lp_Key_r3_11"],
  pixy: [...G.fan, "Lp_Trackpad", ...word("SMILE")],
};
/** By when the loose parts a world does not need have left the frame. */
const GONE = 0.44;
/** How high esc jumps onto each number key and off it into the object (% of the frame), and how near to the lens it comes. */
const HOP = {
  forma: { out: { lift: 14, near: 0.9, turns: -1 }, in: { lift: 16, near: 0.5, turns: -1 }, wait: 0.3 },
  takar: { out: { lift: 30, near: 0.85, turns: -1 }, in: { lift: 34, near: 0.8, turns: -1 }, wait: 0.3 },
  arus: { out: { lift: 30, near: 0.85, turns: -1 }, in: { lift: 26, near: 0.9, turns: -1 } },
  siteos: { out: { lift: 26, near: 0.85, turns: -1 }, in: { lift: 34, near: 0.85, turns: -1 } },
  pixy: { out: { lift: 34, near: 0.85, turns: -1 }, in: { lift: -8, near: 0.8, turns: 1 } },
};
const VIEWS = { forma: { el: 45, fov: 24, dist: 0.9 }, takar: { el: 45, fov: 24, dist: 0.9 }, arus: { el: 45, fov: 24, dist: 0.9, roll: -2 }, siteos: { el: 45, fov: 20, dist: 1.1 }, pixy: { el: 42, fov: 14, dist: 1.7 } };

/** How each object's large parts leave the frame, given the next number key's beat k. The windows hang from the lid. */
const BREAK = {
  bang(k, from) {
    leave(k, from, ["Lp_LidPivot"], "Lp_LidPivot", 62, -120, 1.5);
    leave(k, from, G.deck, "Lp_TopCase", 175, 70, 1.4);
    leave(k, from, G.base, "Lp_BottomCase", 30, 240, 1.2, 0.003); // out from under the loose parts: any higher it comes up through them
    for (const [o, x, y] of [["forma", -110, -60], ["takar", -120, 130], ["arus", 200, -70], ["siteos", 215, 45], ["pixy", 210, 160]]) leaveWin(k, from, o, x, y, 1.2);
  },
  forma(k, from) { // the crowd stays, round the next key
    leave(k, from, ["Lp_LidPivot", "Lp_TrackPlate"], "Lp_LidPivot", 20, -170, 1.4); // the plate stays packed behind the screen: it would come out through its face
    leave(k, from, G.base, "Lp_BottomCase", 10, 260, 1.2, 0.003); // out from under them
    leave(k, from, ["Lp_Trackpad"], "Lp_Trackpad", 210, 110, 1);
    k.away.Lp_Trackpad = [210, 110, k.away.Lp_Trackpad[2]]; // and stays out there
    cue(k.beat, ["Lp_Ballot", ...PHONES], 0, 0.12, "in");
  },
  takar(k, from) {
    leave(k, from, [...G.base, "Lp_LidPivot"], "Lp_BottomCase", 220, 80, 1.2);
    leaveWin(k, from, "takar", 60, -150, 1.1);
  },
  arus(k, from) {
    leave(k, from, ["Lp_LidPivot"], "Lp_LidPivot", -40, -160, 1.5);
    leave(k, from, HULL, "Lp_BottomCase", 10, 260, 1.2);
  },
  siteos(k, from) {
    leave(k, from, ["Lp_LidPivot"], "Lp_LidPivot", 70, -190, 1.4);
    leave(k, from, HULL, "Lp_BottomCase", 70, 260, 1.2);
    leaveWin(k, from, "siteos", 230, 40, 1.2);
  },
};
/** How each object is put together, given its number key's beat k and its own w. */
const BUILD = {
  // the floor slides in, the screen comes down over it, the guests of honour sit down, then row after row from the front;
  // V O T E lands on the stage, the phones light up, and esc comes last and catches its own
  forma(k, w) {
    const { up, back } = w.wide;
    G.base.forEach((n) => { start("forma", n, add$(w.pose.get(n), [-0.1, -0.02, 0.95])); cue("forma", n, 0, 0.42, "out"); });
    const lid = w.pose.get("Lp_LidPivot");
    start("forma", "Lp_LidPivot", add$(lid, add(mul(up, 0.62), mul(back, -0.2)))); // behind the caps that hang there
    start("forma", "Lp_Win_forma", w.pose.get("Lp_Win_forma"));
    cue("forma", "Lp_LidPivot", 0.24, 0.64, "out");
    const sit = (names, from, each) => names.forEach((n, i) => fly("forma", k, w, n, from + Math.abs(i - (names.length - 1) / 2) * each, Math.min(1, from + 0.42 + Math.abs(i - (names.length - 1) / 2) * each), "inOut", { lift: 12, near: 0.8 }));
    sit(SOFAS, 0.16, 0.012);
    w.rows.forEach((names, r) => sit(names, 0.18 + r * 0.06, 0.012));
    drop("forma", k, w, word("VOTE"), 0.06, 0.05, 0.75);
    PHONES.forEach((n, i) => cue("forma", n, 0.8 + i * 0.015, 0.86 + i * 0.015, "out"));
    // the phone comes up from under the picture, turning over once, and is on when esc has it
    const pad = w.pose.get("Lp_Trackpad"), below = (p, c) => ({ ...p, t: add(p.t, mul(c.up, -0.42)) });
    start("forma", "Lp_Trackpad", below(pad, w.wide));
    low("starts", "forma", "Lp_Trackpad", below(w.low.Lp_Trackpad, w.tall));
    cue("forma", "Lp_Trackpad", 0.5, 0.94, "out", null, [1, 0, 0, 1]);
    cue("forma", "Lp_Ballot", 0.8, 0.94, "out");
  },
  // the tray slides in under everything, the dish lands on it, the compartments fill, L U N C H drops, the chopsticks click together
  takar(k, w) {
    const slide = [0.85, 0, 0.02], tray = [...G.base, "Lp_LidPivot"];
    tray.forEach((n) => start("takar", n, add$(w.pose.get(n), slide)));
    cue("takar", tray, 0.05, 0.46, "out");
    const dish = w.pose.get("Lp_Win_takar"); // in the lid's own space: its y points down
    start("takar", "Lp_Win_takar", { ...dish, t: add(dish.t, [-0.1, -0.2, 0.62]) });
    cue("takar", "Lp_Win_takar", 0.26, 0.6, "out");
    const pour = (n, from, takes, spin) => { // out of the right edge
      const q = w.pose.get(n);
      start("takar", n, { ...q, t: add(q.t, [0.62, 0.04, 0.02]), q: qmul(qaxis([0, 1, 0], spin), q.q) });
      cue("takar", n, from, from + takes, "out", [0, 0.05, 0]);
    };
    G.fan.forEach((n) => pour(n, 0.42, 0.3, 200));
    G.soc.forEach((n) => pour(n, 0.48, 0.3, 0));
    RICE.forEach((n, i) => pour(n, 0.52 + i * 0.014, 0.26, 90 + golden(i) * 180));
    drop("takar", k, w, word("LUNCH"), 0.06, 0.05, 0.75);
    ["Lp_TouchBar", "Lp_BatteryBoard"].forEach((n, i) => {
      const q = w.pose.get(n);
      start("takar", n, { ...q, t: add(q.t, [i ? 0.16 : 0.18, 0.3, -0.9]), q: qmul(qaxis([0, 1, 0], i ? 5 : -7), q.q) });
      cue("takar", n, 0.52 + i * 0.1, 0.84 + i * 0.1, "out");
    });
  },
  // the whole boat sails in, bow first; the caps run in as the far wave, then the near one; F L O W last
  arus(k, w) {
    const boat = [...HULL, "Lp_LidPivot"], bow = T([0, 0, 0], qaxis([0, 0, 1], 7)), off = T([-1.15, -0.02, 0]);
    boat.forEach((n) => start("arus", n, comp(comp(off, bow), w.pose.get(n))));
    start("arus", "Lp_Win_arus", w.pose.get("Lp_Win_arus"));
    cue("arus", boat, 0.04, 0.62, "out");
    const right = w.wide.right;
    FAR.forEach((n, i) => { start("arus", n, add$(w.pose.get(n), mul(right, 0.62))); cue("arus", n, 0.2 + i * 0.016, 0.52 + i * 0.016, "out", [0, 0.02, 0]); });
    NEAR.forEach((n, i) => { start("arus", n, add$(w.pose.get(n), mul(right, 0.55))); cue("arus", n, 0.32 + i * 0.024, 0.62 + i * 0.024, "out", [0, 0.012, 0]); });
    word("FLOW").forEach((n, i) => {
      const q = w.pose.get(n), high = add(q.t, [0, 0.9, 0]), [x, y] = seen(w.wide, q.t);
      start("arus", n, { ...q, t: high, q: qmul(qaxis([1, 0, 0], 50 - i * 30), q.q) });
      fly("arus", k, w, n, 0.42 + i * 0.055, 0.8 + i * 0.055, "drop", { at0: high, via: [[x, -14], [x, y * 0.42]] });
    });
  },
  // from the ground up, each part flush with the last: pavement, columns, window and awning, the sign, O P E N
  siteos(k, w) {
    HULL.forEach((n) => { start("siteos", n, add$(w.pose.get(n), [0, 0, 0.9])); cue("siteos", n, 0, 0.36, "out"); });
    ["Lp_Speaker_L", "Lp_Speaker_R"].forEach((n, i) => { start("siteos", n, add$(w.pose.get(n), [i ? -0.6 : 0.5, 0, 0])); cue("siteos", n, 0.14 + i * 0.05, 0.42 + i * 0.05, "out"); });
    const lid = w.pose.get("Lp_LidPivot"), up = { ...lid, t: add(lid.t, [0, 0.62, 0]), q: qmul(qaxis([1, 0, 0], -78), lid.q) };
    start("siteos", "Lp_LidPivot", up);
    const pane = comp(comp(lid, DISPLAY), w.pose.get("Lp_Win_siteos"));
    start("siteos", "Lp_Win_siteos", comp(inv(comp(up, DISPLAY)), add$(pane, [0, 0.62, 0])));
    cue("siteos", ["Lp_LidPivot", "Lp_Win_siteos"], 0.24, 0.6, "out");
    ["Lp_Key_r3_00", "Lp_Key_r3_11"].forEach((n, i) => { start("siteos", n, add$(w.pose.get(n), [i ? 0.7 : -0.7, 0, 0.1])); cue("siteos", n, 0.28 + i * 0.05, 0.62 + i * 0.05, "out"); });
    drop("siteos", k, w, word("OPEN"), 0.04, 0.04, 0.92);
  },
  // the camera comes down from the top, the lens, the flash and the shutter click on, the print slides out, S M I L E lands on it
  pixy(k, w) {
    const { up } = w.wide;
    G.base.forEach((n) => { start("pixy", n, add$(w.pose.get(n), mul(up, 0.45))); cue("pixy", n, 0, 0.5, "inOut", mul(up, -0.19)); }); // it drops in, dips and settles
    const { right, back } = w.wide;
    G.fan.forEach((n) => { const q = w.pose.get(n); start("pixy", n, { ...q, t: add(q.t, mul(right, 0.8)), q: qmul(qaxis(back, -250), q.q) }); cue("pixy", n, 0.24, 0.58, "out"); }); // the lens rolls in
    start("pixy", "Lp_Trackpad", add$(w.pose.get("Lp_Trackpad"), mul(right, -0.8)));
    cue("pixy", "Lp_Trackpad", 0.32, 0.62, "out");
    // the print: as large as the body in the picture and right behind it, then down out of it
    const lid = w.pose.get("Lp_LidPivot");
    start("pixy", "Lp_LidPivot", { t: add(lid.t, mul(up, 0.7)), q: qmul(qaxis(back, -7), lid.q), s: lid.s * 0.76 });
    start("pixy", "Lp_Win_pixy", w.pose.get("Lp_Win_pixy"));
    cue("pixy", "Lp_LidPivot", 0.3, 0.86, "out");
    // the caps roll in along its margin like wheels, the last letter first, clear of the words under it on a phone
    word("SMILE").forEach((n, i) => { start("pixy", n, add$(w.pose.get(n), mul(right, -0.75))); cue("pixy", n, 0.6 - i * 0.035, 0.96 - i * 0.035, "out", null, [0, 1, 0, -4]); });
  },
};

/** A world as its hold begins (-1) or ends (1). */
const hung = (w, side) => {
  const by = Object.fromEntries(Object.entries(w.drift).map(([angle, v]) => [angle, v * side]));
  const most = Object.fromEntries(Object.entries(by).map(([angle, v]) => [angle, v * 0.88]));
  return { ...w, wide: w.wide.turned(by), tall: w.tall.turned(by), low: w.low?.(w.tall.turned(most)) };
};
let from = burst;
ORDER.forEach((slug, i) => {
  const beat = `${slug}.key`, w = hung(W[slug], -1), k = number(beat, i + 1, VIEWS[slug], from, word(WORD[slug]), slug === "pixy" ? 90 : 5, FRESH[slug]);
  for (const o of ORDER) k.pose.set(`Lp_Win_${o}`, { ...from.pose.get(`Lp_Win_${o}`) });
  for (const n of SHELLS) k.pose.set(n, from.pose.get(n)); // what is packed away stays packed
  BREAK[ORDER[i - 1] ?? "bang"](k, from);
  CHILDREN.filter((n) => !/Win_/.test(n)).forEach((n) => {
    k.pose.set(n, rest(n));
    if (/Ballot/.test(n)) return; // a phone is on where its world says so
    const bare = slug === "pixy" && /Stk_/.test(n); // the print has a clean margin
    w.pose.set(n, bare ? { ...rest(n), s: 0.001 } : rest(n));
    if (bare) start(slug, n, w.pose.get(n));
  });
  for (const o of ORDER) if (o !== slug) start(slug, `Lp_Win_${o}`, w.pose.get(`Lp_Win_${o}`)); // out of the frame since the burst
  // out: esc jumps and comes down on the number key, which rises to meet it
  fly(beat, from, k, ESC, 0, 0.94, "inOut", HOP[slug].out);
  cue(beat, k.one, 0.12, 0.88, "out");
  cue(beat, "*", 0, 1, "out");
  put(beat, k, { spread: 0.12 }, 3); // loose parts round the edges: a millimetre is enough
  // in: the key goes down into the ground it opens, what the new object does not need flies on past the edges, the rest is put together
  const used = new Set(NAMES.filter((n) => w.pose.get(n).s > 0.01)), gone = camBetween(k.wide, w.wide, smooth(GONE));
  const past = slug === "forma" ? above : at; // over the floor of the hall, which is there before they are gone
  for (const [n, spot] of Object.entries(k.away)) if (!used.has(n)) w.pose.set(n, T(past(gone, ...spot).map((v) => +v.toFixed(3)), FLAT, 0.001));
  cue(slug, "*", 0, GONE, "inOut");
  for (const n of SHELLS) if (!used.has(n)) w.pose.set(n, { ...k.pose.get(n), s: 0.001 });
  const sunk = camBetween(k.wide, w.wide, smooth(0.3));
  w.pose.set(k.one, T(at(sunk, 50, 50, sunk.dist), facing(sunk), 0.001));
  cue(slug, k.one, 0, 0.3, "inOut");
  BUILD[slug](k, w);
  fly(slug, k, w, ESC, HOP[slug].wait ?? 0.04, 1, "inOut", HOP[slug].in);
  put(slug, w, { spread: 0.2 });
  // while it is held, what is not in it is packed inside it again, to burst out of there
  const held = Object.assign(new Pose("shut"), { m: new Map(w.pose.m) });
  held.off([...INSIDES, ...SHELLS].filter((n) => !used.has(n)), w.heart);
  from = { ...hung(W[slug], 1), pose: held };
  put(`${slug}.hold`, from, { ease: "linear" }); // it turns with the scroll, evenly
});
// the picture is taken: esc jumps, comes down on the shutter, the lens turns one blade
const taken = Object.assign(new Pose("shut"), { m: new Map(from.pose.m) });
{
  const { press, turn, wide } = from, blades = taken.get("Lp_FanBlades"), button = taken.get(ESC);
  taken.set(ESC, add$(button, press));
  taken.set("Lp_FanBlades", { ...blades, q: qmul(qaxis(qrot(turn, [0, 1, 0]), 40), blades.q) });
  fly("shutter", from, { pose: taken, wide }, ESC, 0, 1, "linear", { lift: -10, near: 0.72 });
  cue("shutter", "Lp_FanBlades", 0.6, 1, "in");
  put("shutter", { ...from, pose: taken }, { ease: "in" });
}
// then every part flies home out of the night, layer by layer; the print turns over and is the lid again; esc clicks in last
{
  const a = { pose: taken, wide: from.wide }, b = { pose: new Pose("fold"), wide: kept("fold") };
  /** One after the other between two moments, each taking `takes`; what was packed away comes in from the sides, clear of the lens and of the display, and from the right alone once the closing words stand on the left. */
  const home = (names, from, to, takes, ease = "out") => names.forEach((n, i) => {
    const q = b.pose.get(n), when = from + ((to - takes - from) * i) / Math.max(1, names.length - 1), side = i % 2 || from > 0.3 ? 1 : -1;
    if (taken.get(n).s < 0.01) start("fold", n, T(add(q.t, [side * 1.5, 0.25 + golden(i, 0.7548) * 0.35, golden(i) * 0.85 - 0.5]), qmul(qaxis([golden(i) - 0.5, 0.4, side], 150), q.q), q.s));
    cue("fold", n, when, when + takes, ease, [0, 0.06, 0]);
  });
  const apps = ORDER.map((o) => `Lp_Win_${o}`), caps = KEYS.filter((n) => n !== ESC).sort((m, n) => b.pose.get(m).t[0] - b.pose.get(n).t[0]);
  const behind = [-0.12, -0.3].map((k) => mul(a.wide.back, k)); // the card falls back at once, to turn over behind the word on its margin
  cue("fold", [...G.base, ...apps], 0.02, 0.5);
  cue("fold", "Lp_LidPivot", 0.02, 0.5, "inOut", behind.flat());
  { // the picture lifts off the print, up and away from the word, while the card turns over behind it, and lands in its place on the screen
    const [n, l] = ["Lp_Win_pixy", "Lp_LidPivot"], [w0, w1] = [a, b].map(({ pose }) => comp(comp(pose.get(l), DISPLAY), pose.get(n)).t);
    const [u, v] = [1 / 3, 2 / 3].map((t, i) => {
      const c = camBetween(a.wide, b.wide, EASES[GLIDE.fold](0.02 + 0.48 * when("inOut", t))), lid = add$(between(a.pose.get(l), b.pose.get(l), t), mul(add(behind[0], mul(behind[1], 1 - 2 * t)), 8 / 9));
      return sub(comp(inv(comp(lid, DISPLAY)), T(add(mix(w0, w1, t), add(mul(c.back, 0.12), mul(a.wide.up, [0.13, 0.02][i]))))).t, mix(a.pose.get(n).t, b.pose.get(n).t, t));
    });
    cue("fold", n, 0.02, 0.5, "inOut", [...mul(add(u, v), 9 / 16), ...mul(sub(u, v), 27 / 16)]);
  }
  cue("fold", G.fan, 0.1, 0.56);
  home([...G.cells, ...G.board, ...G.soc, ...G.heat, ...G.screws, ...G.small, "Lp_Speaker_L", "Lp_Speaker_R", ...G.track], 0.12, 0.58, 0.32);
  cue("fold", G.deck, 0.34, 0.64, "out");
  start("fold", "Lp_TopCase", add$(b.pose.get("Lp_TopCase"), [0, 0, 1.6]));
  start("fold", "Lp_KeyPlate", add$(b.pose.get("Lp_KeyPlate"), [0, 0, 1.6]));
  cue("fold", "Lp_Trackpad", 0.04, 0.42);
  home([...G.bar, ...caps], 0.4, 0.76, 0.22);
  fly("fold", a, b, ESC, 0.18, 1, "drop", { via: [[0.04, 0.3, 0.1], [-0.05, 0.17, 0.04]], turns: -2 }); // last, down past the display, and one hop as it clicks in
  keep("fold", "fold", { ease: GLIDE.fold });
}

// ---- the points the page hangs its own things on; the rest of the file's anchors stay as they are
/** Where a part's own mesh begins and ends, over all its pieces. */
const box = (name) => MODEL.meshes[MODEL.nodes.find((n) => n.name === name).mesh].primitives.map((p) => MODEL.accessors[p.attributes.POSITION])
  .reduce(([lo, hi], { min, max }) => [lo.map((v, i) => Math.min(v, near$(min[i], 5))), hi.map((v, i) => Math.max(v, near$(max[i], 5)))], [[9, 9, 9], [-9, -9, -9]]);
/** The corners of the picture on a sticker, which lies askew in its own space: three of its points say where its u and v run. */
function pictured(slug) {
  const node = `Lp_Stk_${slug}`, { attributes: a } = MODEL.meshes[MODEL.nodes.find((n) => n.name === node).mesh].primitives.find((p) => MODEL.materials[p.material].name === `Lp_StkMat_${slug}`);
  const read = (acc, n) => {
    const { bufferView, byteOffset = 0, count } = MODEL.accessors[acc], view = GLB.views[bufferView], data = new DataView(view.buffer, view.byteOffset);
    return Array.from({ length: count }, (_, i) => Array.from({ length: n }, (_, k) => data.getFloat32(byteOffset + i * (MODEL.bufferViews[bufferView].byteStride ?? n * 4) + k * 4, true)));
  };
  const P = read(a.POSITION, 3), U = read(a.TEXCOORD_0, 2), far = (f) => U.reduce((best, _, i) => (f(i) > f(best) ? i : best), 0);
  const turn = (i, j) => (U[i][0] - U[0][0]) * (U[j][1] - U[0][1]) - (U[i][1] - U[0][1]) * (U[j][0] - U[0][0]);
  const i = far((n) => Math.hypot(U[n][0] - U[0][0], U[n][1] - U[0][1])), j = far((n) => Math.abs(turn(i, n))), area = turn(i, j);
  return Object.fromEntries(Object.entries({ tl: [0, 0], tr: [1, 0], br: [1, 1], bl: [0, 1] }).map(([c, [u, v]]) => {
    const [x, y] = [u - U[0][0], v - U[0][1]], m = (x * (U[j][1] - U[0][1]) - y * (U[j][0] - U[0][0])) / area, n = ((U[i][0] - U[0][0]) * y - (U[i][1] - U[0][1]) * x) / area;
    return [`stk.${slug}.${c}`, { node, at: add(P[0], add(mul(sub(P[i], P[0]), m), mul(sub(P[j], P[0]), n))).map((q) => near$(q, 5)) }];
  }));
}
const { node: display, corners: lit } = FILE.screen;
const anchors = {
  ...FILE.anchors,
  esc: { node: ESC, at: [0, box(ESC)[1][1], 0] },
  lens: { node: "Lp_FanHousing", at: [0, box("Lp_FanHousing")[1][1], 0] },
  ...Object.fromEntries(["tl", "tr", "br", "bl"].map((c, i) => [`screen.${c}`, { node: display, at: lit[i] }])),
  ...Object.assign({}, ...ORDER.map((slug) => {
    const caps = word(WORD[slug]), [lo, hi] = box(caps[0]), y = hi[1];
    const cap = (c, node, x, z) => ({ [`word.${slug}.${c}`]: { node, at: [x, y, z] } });
    return { ...cap("tl", caps[0], lo[0], lo[2]), ...cap("tr", caps.at(-1), hi[0], lo[2]), ...cap("br", caps.at(-1), hi[0], hi[2]), ...cap("bl", caps[0], lo[0], hi[2]), ...pictured(slug) };
  })),
};

const ids = Object.keys(TIMELINE);
const missing = ids.filter((id) => !beats[id]);
if (missing.length || Object.keys(beats).length !== ids.length) throw new Error(`film: timeline and beats differ: ${missing.join(", ") || Object.keys(beats).filter((id) => !(id in TIMELINE)).join(", ")}`);
const show = {
  ...FILE,
  beats: ids.map((id) => ({ id, at: +(TIMELINE[id] / TIMELINE.room).toFixed(4), ...(beats[id].ease && { ease: beats[id].ease }), ...(beats[id].spread && { spread: beats[id].spread }) })),
  poses: Object.fromEntries(ids.map((id) => [id, beats[id].rows])),
  cues, starts, tall: upright, anchors,
  cameras: { wide: Object.fromEntries(ids.map((id) => [id, beats[id].wide])), tall: Object.fromEntries(ids.map((id) => [id, beats[id].tall])) },
};
writeFileSync(OUT, JSON.stringify(show));
console.log(`film: ${ids.length} beats, ${Math.round(JSON.stringify(show).length / 1000)} kB -> ${OUT instanceof URL ? "public/models/mbp13.json" : OUT}`);
