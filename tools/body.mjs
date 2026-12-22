#!/usr/bin/env node
// Builds the laptop's body and insides in public/models/mbp13.glb: every part but the keys, the pictures and the stickers.
//
//   node tools/body.mjs                (then as after tools/keys.mjs)
//   node tools/body.mjs --print x.png  only paints the print sheet, to look at
//
// Outside: the cut edges, the speaker grilles, the ports, the Touch Bar, the hinge and the metal. Inside: battery pouches, the
// board, chips, the fan (it is also Pixy's lens and Takar's dial), speakers and the tray they lie in.
// What is physical is black, bone or metal: soot, bone, ash, slate and oxblood out of the site's tokens, and a gold gone dull.
// Everything printed (labels, traces, the grilles' dots) is one picture, PRINT, painted here with the site's own fonts and token
// colours, so all of it is one more draw call. Names, order and places of the nodes stay. A part's old geometry goes when its
// new one comes, so running it twice gives the same file. Needs Google Chrome and cwebp, like tools/capture-stills.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openPage } from "./capture-stills.mjs";
import { dropAccessors, dropMaterials, readAccessor, readGlb, writeGlb } from "./glb-io.mjs";
import { linear, oklch } from "./tokens.mjs";

const FILE = new URL("../public/models/mbp13.glb", import.meta.url).pathname;
/** What the print sheet is painted with. The board is lighter than the black page, or it would be lost on it. */
const INKS = { soot: oklch("soot"), bone: oklch("bone"), dust: oklch("dust"), mask: oklch("soot", 11), pour: oklch("soot", 17), trace: oklch("ash", -24), gold: "oklch(72% 0.075 85)" };

// ---- the print sheet: [x, y, width, height] in px of a square SHEET wide
const SHEET = 1024;
const AT = {
  grille: [0, 0, 1024, 84],
  board: [0, 88, 1024, 240],
  strip: [0, 332, 1024, 40],
  speaker: [0, 376, 800, 84],
  power: [0, 466, 300, 320],
  poles: [306, 466, 300, 320],
  fan: [612, 466, 412, 412],
  tape: [0, 792, 606, 228],
  nand: [612, 884, 180, 136],
  ram: [798, 884, 130, 94],
  wifi: [934, 884, 88, 66],
};

/** Runs in the page: paints the sheet and returns it as a PNG data address. `c` holds INKS. */
async function paint(SHEET, AT, c, fonts) {
  for (const [name, data] of Object.entries(fonts)) document.fonts.add(await new FontFace(name, `url(data:font/woff2;base64,${data})`, { weight: "100 900" }).load());
  const g = Object.assign(document.createElement("canvas"), { width: SHEET, height: SHEET }).getContext("2d", { willReadFrequently: true });
  g.fillStyle = "white";
  g.fillRect(0, 0, SHEET, SHEET);
  /** Draws a region in its own px, cut off at its edge. */
  const on = (name, draw) => {
    const [x, y, w, h] = AT[name];
    g.save(), g.beginPath(), g.rect(x, y, w, h), g.clip(), g.translate(x, y);
    draw(w, h), g.restore();
  };
  const fill = (colour, ...box) => ((g.fillStyle = colour), g.fillRect(...box));
  const round = (colour, x, y, w, h, r) => ((g.fillStyle = colour), g.beginPath(), g.roundRect(x, y, w, h, r), g.fill());
  const dot = (colour, x, y, r) => ((g.fillStyle = colour), g.beginPath(), g.arc(x, y, r, 0, 7), g.fill());
  const line = (colour, width, ...points) => ((g.strokeStyle = colour), (g.lineWidth = width), (g.lineJoin = g.lineCap = "round"), g.beginPath(), points.forEach(([x, y]) => g.lineTo(x, y)), g.stroke());
  /** One line of text, as large as `size` or as fits in `room`. */
  const say = (text, x, y, size, colour, { room = 1e9, align = "center", font = "Geist", weight = 850 } = {}) => {
    g.font = `${weight} ${size}px ${font}`;
    const wide = g.measureText(text).width;
    if (wide > room) g.font = `${weight} ${(size * room) / wide}px ${font}`;
    Object.assign(g, { fillStyle: colour, textAlign: align, textBaseline: "alphabetic" });
    g.fillText(text, x, y);
  };
  const bolt = (x, y, s, colour) => ((g.fillStyle = colour), g.beginPath(), [[0.12, -1], [-0.6, 0.16], [-0.08, 0.16], [-0.2, 1], [0.6, -0.24], [0.06, -0.24], [0.4, -1]].forEach(([p, q]) => g.lineTo(x + p * s, y + q * s)), g.fill());

  // a grille: rows of dots, every second one shifted
  on("grille", (w, h) => {
    for (let r = 0; r < 8; r++) for (let x = 7 + (r % 2) * 5; x < w - 4; x += 10) dot(c.soot, x, 7 + r * 10, 3.1);
  });

  // the logic board: 196 x 46 mm. Black, a lighter pour, ash traces with 45 degree turns, dull gold pads
  const { mask, pour, trace, gold } = c;
  on("board", (w, h) => {
    fill(mask, 0, 0, w, h);
    round(pour, 500, 12, 250, 216, 10), round(pour, 130, 60, 190, 150, 10);
    for (let i = 0; i < 9; i++) line(trace, 2.4, [330, 60 + i * 9], [410 + i * 6, 60 + i * 9], [440 + i * 6, 90 + i * 9], [500, 90 + i * 9]);
    for (let i = 0; i < 7; i++) line(gold, 2.4, [560 + i * 12, 240], [560 + i * 12, 214 - i * 4], [600 + i * 12, 174 - i * 4], [600 + i * 12, 130]);
    for (let i = 0; i < 6; i++) line(trace, 2.4, [24, 52 + i * 10], [80 + i * 8, 52 + i * 10], [110 + i * 8, 22 + i * 10], [200 + i * 20, 22 + i * 10]);
    for (let i = 0; i < 8; i++) line(trace, 2.4, [760, 30 + i * 8], [800 - i * 5, 30 + i * 8], [820 - i * 5, 50 + i * 8], [1010, 50 + i * 8]), dot(gold, 1008, 50 + i * 8, 3.2);
    for (const x of [14, w - 14]) for (const y of [14, h - 14]) dot(gold, x, y, 8), dot(mask, x, y, 4);
    for (let i = 0; i < 34; i++) round(gold, 236 + i * 15, h - 17, 9, 14, 2);
    say("it’s a feature", 912, 168, 44, c.bone, { room: 196 });
    line(c.bone, 3, [816, 180], [1008, 180]);
    say("not a bug  ✓", 912, 206, 20, c.bone, { font: "Mono", weight: 700 });
    say("rev. 42", 72, 214, 22, c.bone, { font: "Mono", weight: 700 });
  });
  // the battery's little board, 120 x 4.6 mm
  on("strip", (w, h) => {
    fill(mask, 0, 0, w, h);
    line(trace, 3, [20, 12], [w - 20, 12]), line(trace, 3, [20, 28], [w - 20, 28]);
    for (let x = 40; x < w; x += 62) round(gold, x, 7, 30, 26, 5);
  });
  on("speaker", (w, h) => {
    fill(c.soot, 0, 0, w, h);
    say("goes to 11", w / 2, 66, 76, c.bone, { room: w - 40 });
  });

  // battery labels: black, printed in bone
  on("power", (w, h) => {
    fill(c.soot, 0, 0, w, h);
    say("1.21", w / 2, 124, 116, c.bone, { room: w - 52 }), say("GW", w / 2, 192, 66, c.bone);
    line(c.bone, 4, [24, 214], [w - 24, 214]);
    bolt(54, 264, 38, c.bone);
    say("great scott!", 94, 260, 32, c.bone, { align: "left", room: 184 }), say("Li-ght speed", 94, 292, 22, c.dust, { align: "left", font: "Mono", weight: 700 });
  });
  on("poles", (w, h) => {
    fill(c.soot, 0, 0, w, h);
    g.strokeStyle = c.bone, g.lineWidth = 10, g.beginPath(), g.arc(w / 2, 120, 86, 0, 7), g.stroke();
    bolt(w / 2, 120, 66, c.bone);
    say("+", 38, 72, 72, c.bone), say("−", w - 38, 72, 72, c.bone);
    round(c.bone, 22, 234, w - 44, 62, 6), say("do not lick", w / 2, 277, 40, c.soot, { room: w - 76 });
  });

  // the fan from above, 47 mm across: the lens ring's letters
  on("fan", (w) => {
    fill(c.soot, 0, 0, w, w);
    g.translate(w / 2, w / 2);
    /** Letters round the ring, upright at the top (or, `under`, at the bottom), starting `from` degrees off it. */
    const arc = (text, size, colour, middle, r, under = false) => {
      g.font = `850 ${size}px Geist`;
      Object.assign(g, { fillStyle: colour, textAlign: "center", textBaseline: "middle" });
      const wide = [...text].map((ch) => (g.measureText(ch).width + size * 0.08) / r);
      let a = (middle * Math.PI) / 180 - ((under ? -1 : 1) * wide.reduce((s, v) => s + v, 0)) / 2;
      [...text].forEach((ch, i) => {
        const s = under ? -1 : 1;
        a += (s * wide[i]) / 2;
        g.save(), g.rotate(a), g.translate(0, -r), under && g.rotate(Math.PI), g.fillText(ch, 0, 0), g.restore();
        a += (s * wide[i]) / 2;
      });
    };
    arc("brrr", 35, c.bone, 180, 189, true);
    arc("f/1.21", 24, c.bone, 0, 188), arc("60 fps", 24, c.bone, -62, 188), arc("∞ m", 24, c.bone, 62, 188);
    for (let d = 0; d < 360; d += 7.5) if ((d > 95 && d < 152) || (d > 208 && d < 265)) g.save(), g.rotate((d * Math.PI) / 180), round(c.dust, -1.8, -200, 3.6, d % 15 ? 12 : 22, 1), g.restore();
  });

  // the tape across the trackpad's plate
  on("tape", (w, h) => {
    fill(c.bone, 0, 0, w, h);
    for (const y of [0, h - 30]) for (let x = -40; x < w + 40; x += 48) (g.fillStyle = c.soot), g.beginPath(), [[x, y + 30], [x + 24, y + 30], [x + 54, y], [x + 30, y]].forEach((p) => g.lineTo(...p)), g.fill();
    say("WARRANTY VOID", w / 2, 108, 74, c.soot, { room: w - 56 }), say("if you smile :)", w / 2, 172, 62, c.soot, { room: w - 90 });
  });
  const chip = (name, big, small) => on(name, (w, h) => {
    fill(c.mask, 0, 0, w, h);
    dot(c.trace, 14, 14, 5);
    say(big, w / 2, h * 0.58, h * 0.5, c.bone, { room: w - 22 }), say(small, w / 2, h * 0.85, h * 0.19, c.dust, { room: w - 20 });
  });
  chip("nand", "2 TB", "of memes"), chip("ram", "640K", "is enough");
  on("wifi", (w, h) => {
    for (const r of [16, 30, 44]) (g.strokeStyle = c.soot), (g.lineWidth = 7), (g.lineCap = "round"), g.beginPath(), g.arc(w / 2, h - 12, r, -2.35, -0.79), g.stroke();
    dot(c.soot, w / 2, h - 13, 6);
  });
  return g.canvas.toDataURL("image/png");
}

const font = (file) => readFileSync(new URL(`../src/fonts/${file}`, import.meta.url)).toString("base64");
const page = await openPage("about:blank", { width: 400, height: 400 });
const dir = mkdtempSync(path.join(tmpdir(), "print-"));
let print, sheetOnly = process.argv[2] === "--print";
try {
  const args = [SHEET, AT, INKS, { Geist: font("Geist-latin-var.woff2"), Mono: font("GeistMono-latin-var.woff2") }];
  const png = Buffer.from((await page.run(`(${paint})(...${JSON.stringify(args)})`)).split(",")[1], "base64");
  if (sheetOnly) writeFileSync(process.argv[3], png);
  writeFileSync(path.join(dir, "p.png"), png);
  execFileSync("cwebp", ["-quiet", "-q", "82", "-m", "6", "-sharp_yuv", path.join(dir, "p.png"), "-o", path.join(dir, "p.webp")]);
  print = new Uint8Array(readFileSync(path.join(dir, "p.webp")));
} finally {
  await page.close();
  rmSync(dir, { recursive: true, force: true });
}
if (sheetOnly) process.exit(0);

// ---- shapes, in millimetres of the part's own space (y up)
const RAD = Math.PI / 180;
/** Lays a region of the sheet over a face hx by hz round (cx, cz), read from above with -z at its top; `turn` runs it along z. */
const over = (name, hx, hz, { cx = 0, cz = 0, turn = 0 } = {}) => ([x, , z]) => {
  let u = (x - cx) / hx / 2 + 0.5, v = (z - cz) / hz / 2 + 0.5;
  if (turn > 0) [u, v] = [v, 1 - u];
  if (turn < 0) [u, v] = [1 - v, u];
  // no clamping: it would bend the print on a part that is larger than its picture
  if ([u, v].some((t) => t < -1e-6 || t > 1 + 1e-6)) throw new Error(`a part is larger than its print, ${name}`);
  const [x0, y0, w, h] = AT[name];
  return [(x0 + 0.5 + u * (w - 1)) / SHEET, (y0 + 0.5 + v * (h - 1)) / SHEET];
};

class Shape {
  P = []; N = []; UV = []; I = [];
  /** `uv(p)` gives a corner's place on the sheet; `place(p)` moves what is built from its own space to the part's (turns by `swing` too). */
  constructor({ uv = null, place = (p) => p, swing = (n) => n } = {}) { Object.assign(this, { uv, place, swing }); }
  corner(p, n) {
    const q = this.place(p);
    this.P.push(...q), this.N.push(...this.swing(n));
    if (this.uv) this.UV.push(...this.uv(q));
    return this.P.length / 3 - 1;
  }
  /** A triangle, wound the way its corners' normals look. */
  tri(a, b, c) {
    const at = (A, i) => A.slice(i * 3, i * 3 + 3), [p, q, r] = [a, b, c].map((i) => at(this.P, i));
    const [u, v] = [q, r].map((s) => s.map((x, k) => x - p[k])), n = at(this.N, a).map((x, k) => x + this.N[b * 3 + k] + this.N[c * 3 + k]);
    const face = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
    this.I.push(...(face < 0 ? [a, c, b] : [a, b, c]));
  }
  /** A flat face: a convex outline of [x, z] at height y. */
  face(points, y, up = 1) {
    const ids = points.map(([x, z]) => this.corner([x, y, z], [0, up, 0]));
    for (let i = 2; i < ids.length; i++) this.tri(ids[0], ids[i - 1], ids[i]);
    return this;
  }
  /**
   * A profile swept round an outline: [offset outward, height] pairs from the top's middle, over the edge and down. Steps that
   * turn by less than 40 degrees are shaded as one curve. `top` and `bottom` close the first and the last ring. `like` names the
   * step whose slope shades all of them: a cut edge's flanks are thinner than a pixel, and shaded by themselves they break into dashes.
   */
  sweep(outline, profile, { top = false, bottom = false, skip = () => false, closed = true, like } = {}) {
    const slope = profile.slice(1).map(([o, y], i) => { const [a, b] = [o - profile[i][0], y - profile[i][1]], l = Math.hypot(a, b); return [-b / l, a / l]; });
    const soft = (i, j) => (like !== undefined ? slope[like] : slope[j] && slope[i][0] * slope[j][0] + slope[i][1] * slope[j][1] > 0.766 ? slope[i].map((v, k) => v + slope[j][k]) : slope[i]);
    const ring = (k, [a, b]) => { const l = Math.hypot(a, b), [o, y] = profile[k]; return outline.map(({ x, z, nx, nz }) => this.corner([x + nx * o, y, z + nz * o], [(nx * a) / l, b / l, (nz * a) / l])); };
    slope.forEach((_, i) => {
      const [from, to] = [ring(i, soft(i, i - 1)), ring(i + 1, soft(i, i + 1))];
      for (let k = 0; k < outline.length - (closed ? 0 : 1); k++) {
        const n = (k + 1) % outline.length;
        if (skip(outline[k], outline[n])) continue;
        this.tri(from[k], to[k], to[n]), this.tri(from[k], to[n], from[n]);
      }
    });
    const cap = ([o, y], up) => this.face(outline.map(({ x, z, nx, nz }) => [x + nx * o, z + nz * o]), y, up);
    if (top) cap(profile[0], 1);
    if (bottom) cap(profile.at(-1), -1);
    return this;
  }
}

/** A rounded rectangle's outline round (cx, cz): half sizes, corner radius, steps per corner. A radius of 0 with half sizes 0 is a lathe. */
const rect = (hx, hz, r, steps = 6, cx = 0, cz = 0) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sz], q) => Array.from({ length: steps + 1 }, (_, i) => {
  const a = (q + i / steps) * 90 * RAD, nx = Math.cos(a), nz = Math.sin(a);
  return { x: cx + sx * (hx - r) + nx * r, z: cz + sz * (hz - r) + nz * r, nx, nz };
}));
const circle = (steps, cx = 0, cz = 0) => Array.from({ length: steps }, (_, i) => { const a = (i / steps) * 2 * Math.PI; return { x: cx, z: cz, nx: Math.cos(a), nz: Math.sin(a) }; });
/** A block with a rounded top edge. */
const block = (hx, hz, lo, hi, r, edge, options = {}, steps = 4) => new Shape(options).sweep(rect(hx, hz, r, steps, options.cx, options.cz), [[-edge, hi], [-edge * 0.3, hi - edge * 0.3], [0, hi - edge], [0, lo]], { top: true, bottom: true });

// ---- the file: materials by name, and a part's geometry put in place of its old one
const glb = readGlb(FILE), { json, views } = glb;
const gone = new Set();
const node = (name) => json.nodes.find((n) => n.name === name);
const material = (name, rgb, metallicFactor, roughnessFactor, { coat = 0, printed = false, glow } = {}) => {
  const m = { name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor, roughnessFactor } };
  if (printed) m.pbrMetallicRoughness.baseColorTexture = { index: sheet };
  if (coat) m.extensions = { KHR_materials_clearcoat: { clearcoatFactor: coat, clearcoatRoughnessFactor: 0.12 } };
  if (glow) m.emissiveFactor = glow;
  const at = json.materials.findIndex((o) => o.name === name);
  return at < 0 ? json.materials.push(m) - 1 : ((json.materials[at] = m), at);
};
const view = (bytes, target) => (views.push(bytes), json.bufferViews.push({ buffer: 0, byteLength: bytes.length, ...(target && { target }) }) - 1);
const accessor = (numbers, type, Kind, target, more) => json.accessors.push({ bufferView: view(new Uint8Array(Kind.from(numbers).buffer), target), componentType: Kind === Float32Array ? 5126 : 5123, count: numbers.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type], type, ...more }) - 1;
/** Gives a part its shapes: [shape, material] pairs. `keep` names the materials of the old geometry that stays. */
function put(name, pairs, keep = []) {
  const mesh = json.meshes[node(name).mesh];
  mesh.primitives = mesh.primitives.filter((p) => {
    if (keep.includes(json.materials[p.material].name)) return true;
    [...Object.values(p.attributes), p.indices].forEach((a) => gone.add(a));
    return false;
  });
  // shapes of one material are one primitive
  const by = new Map();
  for (const [shape, mat] of pairs) by.set(mat, [...(by.get(mat) ?? []), shape]);
  for (const [mat, shapes] of by) {
    const [P, N, UV, I] = [[], [], [], []];
    const known = new Map(); // corners that say the same are one
    for (const s of shapes) for (const i of s.I) {
      const p = s.P.slice(i * 3, i * 3 + 3).map((v) => +(v / 1000).toFixed(7)), l = Math.hypot(...s.N.slice(i * 3, i * 3 + 3));
      const n = s.N.slice(i * 3, i * 3 + 3).map((v) => +(v / l).toFixed(4)), uv = s.UV.slice(i * 2, i * 2 + 2), id = [...p, ...n, ...uv].join();
      if (!known.has(id)) known.set(id, P.length / 3), P.push(...p), N.push(...n), UV.push(...uv);
      I.push(known.get(id));
    }
    const axis = (f) => [0, 1, 2].map((k) => Math.fround(P.reduce((m, v, i) => (i % 3 === k ? f(m, v) : m), f === Math.min ? Infinity : -Infinity)));
    const attributes = { POSITION: accessor(P, "VEC3", Float32Array, 34962, { min: axis(Math.min), max: axis(Math.max) }), NORMAL: accessor(N, "VEC3", Float32Array, 34962) };
    if (UV.length) attributes.TEXCOORD_0 = accessor(UV, "VEC2", Float32Array, 34962);
    mesh.primitives.push({ attributes, indices: accessor(I, "SCALAR", Uint16Array, 34963), material: mat });
  }
}

// ---- the sheet as the model's last picture and texture
const sheet = (() => {
  const at = json.images.findIndex((m) => m.name === "print");
  if (at >= 0) return (views[json.images[at].bufferView] = print), json.textures.findIndex((t) => t.extensions?.EXT_texture_webp?.source === at);
  const source = json.images.push({ bufferView: view(print), mimeType: "image/webp", name: "print" }) - 1;
  return json.textures.push({ extensions: { EXT_texture_webp: { source } }, sampler: 0 }) - 1;
})();

// ---- materials
const SILVER = [0.72, 0.725, 0.74], METAL = 0.68;
// a cool, darkish silver. Two thirds metal: it mirrors the studio, and the rest lets the key light show the sides, which mirror only the dark floor
const alu = material("Lp_Alu", SILVER, METAL, 0.4);
const grille = material("Lp_AluPrint", SILVER, METAL, 0.4, { printed: true });
material("Lp_Trackpad", SILVER, METAL, 0.36);
const cut = material("Lp_Cut", [1, 0.995, 0.985], 0.8, 0.12);
const dark = material("Lp_Dark", [0.012, 0.012, 0.015], 0, 0.6);
const shield = material("Lp_Shield", [0.86, 0.85, 0.83], 0.7, 0.36);
const gold = material("Lp_Gold", [0.46, 0.35, 0.17], 0.75, 0.32);
const nickel = material("Lp_Nickel", [0.4, 0.4, 0.42], 0.75, 0.28);
const chipDark = material("Lp_Chip", [0.022, 0.024, 0.032], 0, 0.36);
const screw = material("Lp_Screw", [0.8, 0.79, 0.77], 0.8, 0.24);
const passive = material("Lp_Passive", linear("dust"), 0.2, 0.45);
const black = material("Lp_BlackPlastic", [0.02, 0.021, 0.027], 0, 0.42);
const hinge = material("Lp_HingeBlack", [0.03, 0.03, 0.034], 0, 0.36);
const paper = material("Lp_Print", [1, 1, 1], 0, 0.42, { coat: 0.35, printed: true });
const foil = material("Lp_PrintFoil", [0.88, 0.87, 0.85], 0.7, 0.34, { printed: true });
const lensGlass = material("Lp_LensGlass", linear("soot", -3), 0, 0.06, { coat: 1 });
const blade = material("Lp_Blade", linear("soot", 24), 0.3, 0.32, { coat: 0.4 });
const flat = Object.fromEntries(["soot", "bone", "ash", "slate", "oxblood"].map((t) => [t, material(`Lp_Flat_${t}`, linear(t, t === "soot" ? 6 : 0), 0, 0.42, { coat: 0.3 })]));
/** What a lit part has to send out so that the renderer's tone curve (neutral() in src/paper-gl/scene.ts) shows the token itself. */
const shine = (token, lift) => { const rgb = linear(token, lift), low = Math.min(...rgb), by = low < 0.04 ? Math.sqrt(low / 6.25) - low : 0.04; return rgb.map((v) => +(v + by).toFixed(4)); };
const glow = Object.fromEntries(["bone", "blood"].map((t) => [t, material(`Lp_Glow_${t}`, [0, 0, 0], 0, 0.4, { glow: shine(t, t === "blood" ? 4 : 0) })]));
// what stays as it was modelled gets its colours here too: the ribbons, the lit screen with the mark on it, the boot screen, the
// chip's lit face and its letters, the windows' backs, and the lid's plates with their print
material("Lp_Flex", linear("dust", -20), 0, 0.38, { coat: 0.4 });
for (const name of ["Lp_ScreenLit", "Lp_ScreenInk"]) material(name, [0, 0, 0], 0, 0.1, { glow: shine("soot") });
for (const name of ["Lp_FwMark", "Lp_BootWhite", "Lp_DieLit"]) material(name, [0, 0, 0], 0, 0.3, { glow: shine("bone") });
material("Lp_BootGrey", [0, 0, 0], 0, 0.3, { glow: shine("soot", 16) });
material("Lp_DieInk", linear("soot"), 0, 0.35);
for (const name of ["Lp_WinBack", "Lp_LCD", "Lp_Lens"]) material(name, linear("soot", 4), 0, 0.35);
for (const [name, t] of [["Lp_StkEdge", "soot"], ["Lp_StkDark", "soot"], ["Lp_StkInk", "bone"]]) material(name, linear(t), 0, 0.9);

// ---- the deck: flat to its edge, a cut edge round it, grilles, ports
{
  const p = json.meshes[node("Lp_TopCase").mesh].primitives.find((q) => json.materials[q.material].name === "Lp_Alu");
  const P = readAccessor(glb, p.attributes.POSITION), N = readAccessor(glb, p.attributes.NORMAL);
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - 0.00436) < 2e-5 && N[i + 1] > 0.5) N.set([0, 1, 0], i);
  views[json.accessors[p.attributes.NORMAL].bufferView] = new Uint8Array(N.buffer);

  const NOTCH = 42.4, SLOT = 116; // half the thumb's scoop, where the edge has its own line, and half the hinge's slot, where there is none
  const edge = rect(152.1, 106.2, 10.55, 12), at = (x, nz) => ({ x, z: 106.2 * nz, nx: 0, nz });
  edge.splice(39, 0, at(-SLOT, -1), at(SLOT, -1)), edge.splice(13, 0, at(NOTCH, 1), at(-NOTCH, 1));
  const gap = (a, b) => Math.abs(a.z) > 106 && a.z === b.z && Math.abs(a.x) === Math.abs(b.x) && Math.abs(a.x) < 120;
  const rim = new Shape().sweep(edge, [[-0.95, 4.34], [-0.55, 4.5], [0.14, 3.86], [0.01, 3.8]], { skip: gap, like: 1 });
  // under the hinge: a dark floor and a low back wall, so that no light shows past the barrel
  const floor = new Shape().face([[-SLOT, -98.4], [SLOT, -98.4], [SLOT, -106], [-SLOT, -106]], -2.7);
  const [a, b, c, d] = [[-SLOT, -2.7], [SLOT, -2.7], [SLOT, -0.5], [-SLOT, -0.5]].map(([x, y]) => floor.corner([x, y, -106], [0, 0, 1]));
  floor.tri(a, b, c), floor.tri(a, c, d);
  // the scoop is a circle's arc through (0, 102.5) and (42.4, 106.2)
  const R = (NOTCH ** 2 + 3.7 ** 2) / 7.4, half = Math.asin(NOTCH / R);
  const scoop = Array.from({ length: 33 }, (_, i) => { const a = (i / 16 - 1) * half; return { x: Math.sin(a) * R, z: 102.5 + R - Math.cos(a) * R, nx: -Math.sin(a), nz: Math.cos(a) }; });
  const lip = new Shape().sweep(scoop, [[-0.4, 4.38], [0.5, 3.4]], { closed: false });

  const dots = [-1, 1].map((s) => new Shape({ uv: over("grille", 3.6, 43.9, { cx: s * 144.6, cz: -36, turn: s }) }).face(rect(3.6, 43.9, 1.2, 3, s * 144.6, -36).map(({ x, z }) => [x, z]), 4.375));

  // a port: built lying on its back (y out of the wall), then stood up against the side
  const port = (side, z, hz, hy, deep) => {
    const at = { place: ([x, y, w]) => [side * (152.1 + y), -x, z + w], swing: ([x, y, w]) => [side * y, -x, w] };
    const slot = rect(hy, hz, hy, 8);
    return [
      [new Shape(at).sweep(slot, [[0.42, 0], [0.34, 0.07], [0, 0.07], [-0.08, -0.4]]), cut],
      [new Shape(at).sweep(slot, [[-0.08, -deep], [-0.08, -0.4]].reverse()), dark],
      [new Shape(at).face(slot.map(({ x, z: w }) => [x, w]), -deep), dark],
      ...(hz > hy ? [
        [block(0.36, 2.7, -deep, -0.9, 0.3, 0.12, at, 2), chipDark],
        ...[-1, 1].flatMap((s) => [-1.8, -0.6, 0.6, 1.8].map((w) => [new Shape(at).sweep(rect(0.05, 0.32, 0.02, 1, s * 0.37, w), [[0, -1.1], [0, -deep]], { top: true }), gold])),
      ] : [[new Shape(at).sweep(circle(20), [[1.62, -1], [1.3, -0.9], [1.24, -deep]]), gold]]),
    ];
  };
  put("Lp_TopCase", [[rim, cut], [lip, cut], [floor, dark], ...dots.map((d) => [d, grille]), ...port(-1, -84.7, 4.2, 1.56, 2.45), ...port(-1, -68.7, 4.2, 1.56, 2.45), ...port(1, -84.7, 2.1, 2.1, 2.45)], ["Lp_Alu"]);
}

// ---- the lid: a cut edge round its back and round the display; the trackpad: a hairline; the hinge: one clean barrel
put("Lp_LidShell", [
  [new Shape().sweep(rect(152.1, 106.2, 10.55, 12), [[-1.25, 2.02], [-0.95, 2.13], [0.08, 1.12], [0, 0.7]], { like: 1 }), cut],
  [new Shape().sweep(rect(152.1, 106.2, 10.55, 12), [[0, -1.5], [0.1, -1.8], [-0.35, -2.2], [-0.75, -2.1]], { like: 1 }), cut],
], ["Lp_Alu"]);
put("Lp_Trackpad", [[new Shape().sweep(rect(67.5, 41, 4, 9), [[-0.55, 1.46], [-0.42, 1.5], [0.02, 1.2], [0, 0.9]], { like: 1 }), cut]], ["Lp_Trackpad"]);
{
  const along = { place: ([x, y, z]) => [y, x, z], swing: ([x, y, z]) => [y, x, z] }; // the lathe's axis is the hinge's
  const end = [[0.001, 114], [2.5, 114], [3.2, 113.6], [3.6, 112.8]];
  put("Lp_HingeBarrel", [
    [new Shape(along).sweep(circle(32), [[3.6, 111.6], [3.6, -111.6]]), hinge],
    ...[1, -1].flatMap((s) => {
      const turned = { place: ([x, y, z]) => [s * y, x, z], swing: ([x, y, z]) => [s * y, x, z] };
      return [[new Shape(turned).sweep(circle(32), end), hinge], [new Shape(turned).sweep(circle(32), [[3.6, 112.8], [3.72, 112.6], [3.72, 111.8], [3.6, 111.6]]), cut]];
    }),
  ]);
}

// ---- the Touch Bar plays a song: where esc used to be is a gap, and a small key runs for it
{
  const y = 1.15, lit = [];
  const add = (colour, ...points) => lit.push([new Shape().face(points, y), glow[colour]]);
  const bar = (colour, x, z, hx, hz, r = Math.min(hx, hz) * 0.7) => lit.push([new Shape().face(rect(hx, hz, r, 3, x, z).map((p) => [p.x, p.z]), y), glow[colour]]);
  // the empty place, a dashed outline
  for (const x of [-113, -109.6, -106.2]) bar("bone", x, -3.1, 1.1, 0.24), bar("bone", x, 3.1, 1.1, 0.24);
  for (const x of [-115.2, -104]) bar("bone", x, -1.4, 0.24, 0.8), bar("bone", x, 1.4, 0.24, 0.8);
  // the runner: speed lines, a red cap, two legs in full stride
  for (const [x, z, l] of [[-97, -2, 2.4], [-98.4, 0, 3.4], [-96.6, 2, 1.7]]) bar("bone", x, z, l, 0.26);
  bar("blood", -87, -1.7, 4.2, 2.2, 0.9);
  const leg = (x, z, u, w) => { const l = Math.hypot(u - x, w - z), [a, b] = [((w - z) / l) * 0.5, ((x - u) / l) * 0.5]; add("bone", [x + a, z + b], [u + a, w + b], [u - a, w - b], [x - a, z - b]); };
  leg(-89, 0.3, -90.6, 2.6), leg(-90.4, 2.3, -93.4, 2.3), leg(-85, 0.3, -82.6, 2), leg(-82.8, 1.6, -83.2, 4.3), leg(-83.5, 4, -81.4, 4);
  // play
  add("bone", [-72.6, -3.7], [-66, 0], [-72.6, 3.7]);
  // the song: 50 bars
  for (let i = 0; i < 50; i++) {
    const beat = 0.56 + 0.3 * Math.sin(i * 0.83) + 0.2 * Math.sin(i * 2.17 + 1) + 0.14 * Math.sin(i * 0.31);
    const h = Math.max(0.2, Math.min(1, beat)) * 4.3;
    bar("bone", -58 + i * 3.1, 0, 1.02, h, 0.6);
  }
  // on to the next song
  add("bone", [105.2, -3.5], [110.8, 0], [105.2, 3.5]), bar("bone", 111.7, 0, 0.55, 3.5, 0.2);
  put("Lp_TouchBar", lit, ["Lp_GlassBlack"]);
  put("Lp_TouchID", [[new Shape().sweep(rect(8.15, 5, 1.6, 5), [[-0.42, 0.9], [-0.3, 0.98], [0.02, 0.72]]), cut]], ["Lp_GlassBlack"]);
}

// ---- the tray: a hairline inside its wall and screws with a cross slot; it is Takar's lunch box and the front of Pixy's camera
{
  const crossed = (cx, cz, r, y, turn, size = 1, way = {}) => {
    const c = Math.cos(turn * RAD), s = Math.sin(turn * RAD), slot = (a, b) => [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]);
    return [
      [new Shape(way).sweep(circle(18, cx, cz), [[r * 0.7, y + 0.5 * size], [r * 0.93, y + 0.36 * size], [r, y]], { top: true }), screw],
      [new Shape(way).face(slot(r * 0.56, r * 0.13), y + 0.52 * size), dark], [new Shape(way).face(slot(r * 0.13, r * 0.56), y + 0.525 * size), dark],
      [new Shape(way).sweep(circle(18, cx, cz), [[r + 0.45, y + 0.015], [r, y + 0.015]].reverse()), dark],
    ];
  };
  const holes = [[-144.25, -98.35], [-144.25, -12], [-144.25, 98.35], [144.25, -98.35], [144.25, -12], [144.25, 98.35]];
  const line = (inset, wide) => new Shape().sweep(rect(150 - inset, 104.1 - inset, 8.5, 10), [[-wide, -0.24], [0, -0.24]]);
  put("Lp_BottomCase", [
    [new Shape().sweep(rect(152.1, 106.2, 10.55, 12), [[-2.3, -0.26], [-1.5, 1.32], [-0.24, 1.32], [-0.08, 1.1]], { like: 1 }), cut], // inside the wall: a lip that stands out is thinner than a pixel, and sparkles
    [line(3.4, 0.35), cut],
    ...holes.flatMap(([x, z], i) => crossed(x, z, 2.7, -0.3, 20 + i * 47)),
  ], ["Lp_Alu"]);
  // the six loose ones go in from below: head down, thread up
  const down = { place: ([x, y, z]) => [x, -y, -z], swing: ([x, y, z]) => [x, -y, -z] };
  for (let i = 0; i < 6; i++) put(`Lp_Screw_${i}`, crossed(0, 0, 1.6, -0.28, 10 + i * 37, 1, down).slice(0, 3).concat([[new Shape(down).sweep(circle(10), [[0.75, 0], [0.75, -2.4], [0.3, -2.8]], { bottom: true }), screw]]));
}

// ---- battery pouches: a foil seam, a soft body, a black label on it, two tabs
for (const [name, hx, hz, colour, label] of [
  ["Lp_Cell_L_front", 30, 34, "bone", "power"], ["Lp_Cell_L_back", 30, 32, "slate", "poles"],
  ["Lp_Cell_C_left", 32, 25, "ash", "power"], ["Lp_Cell_C_right", 32, 25, "oxblood", "poles"],
  ["Lp_Cell_R_back", 30, 32, "soot", "power"], ["Lp_Cell_R_front", 30, 34, "oxblood", "poles"],
]) {
  const body = rect(hx - 1.5, hz - 1.5, 3.4, 5), wide = Math.min(hx, hz * 0.94) - 6, high = wide * 1.067;
  const pouch = new Shape().sweep(body, [[-1.7, 2], [-0.8, 1.8], [-0.2, 1.3], [0, 0.6], [0, -1.7]], { top: true });
  const print = new Shape({ uv: over(label, wide, high) }).face(rect(wide, high, 0.8, 2).map(({ x, z }) => [x, z]), 2.03);
  put(name, [
    [pouch, flat[colour]], [print, paper],
    [new Shape().sweep(rect(hx, hz, 2, 4), [[-3, -1.35], [0, -1.35], [0, -1.7], [-3, -2]], { bottom: true, like: 0 }), shield],
    ...[-1, 1].map((s) => [block(4, 1.4, -1.6, 0.3, 0.4, 0.3, { cx: s * hx * 0.45, cz: -hz + 1.2 }, 2), gold]),
  ]);
}

// ---- the board and what sits on it
put("Lp_LogicBoard", [[new Shape({ uv: over("board", 98, 23) }).sweep(rect(98, 23, 3, 5), [[0, 0.4], [0, -0.4]], { top: true, bottom: true }), paper]]);
put("Lp_BatteryBoard", [[new Shape({ uv: over("strip", 60, 2.3) }).sweep(rect(60, 2.3, 1, 3), [[-0.1, 0.32], [0, 0.22], [0, -0.32]], { top: true, bottom: true }), paper]]);
/** A chip with a printed face. */
const chip = (name, hx, hz, h, label, body = chipDark, face = paper) => put(name, [
  [new Shape().sweep(rect(hx, hz, 0.7, 3), [[-0.35, h], [0, h - 0.3], [0, -h]]), body],
  [new Shape({ uv: over(label, hx, hz) }).face(rect(hx - 0.35, hz - 0.35, 0.4, 3).map(({ x, z }) => [x, z]), h), face],
]);
/** Many plain boxes in one shape: [x, z, half width, half depth] each, from lo to hi. */
const boxes = (list, lo, hi) => list.reduce((s, [x, z, a, b]) => s.sweep([[1, 0], [0, 1], [-1, 0], [0, -1]].flatMap(([p, q]) => [-1, 1].map((e) => ({ x: x + (p ? p : -q * e) * a, z: z + (q ? q : p * e) * b, nx: p, nz: q }))), [[0, hi], [0, lo]], { top: true }), new Shape());
const row = (n, x, z, dx, dz, a, b) => Array.from({ length: n }, (_, i) => [x + i * dx, z + i * dz, a, b]);
put("Lp_Passives", [[boxes([ // places are the board's, less the 1 mm between the two parts' middles
  ...row(13, -2, -15.6, 2.5, 0, 0.55, 0.95), ...row(13, -2, 11.6, 2.5, 0, 0.55, 0.95), ...row(8, -7, -11, 0, 2.6, 0.95, 0.55), ...row(8, -10.4, -11, 0, 2.6, 0.95, 0.55),
  ...row(13, -61, -6, 2.6, 0, 0.55, 0.95), ...row(13, -61, 14, 2.6, 0, 0.55, 0.95), ...row(7, -87, 4.4, 2.6, 0, 0.55, 0.95), ...row(12, 62, -18, 2.6, 0, 0.55, 0.95), ...row(4, 83, -9, 3, 0, 0.95, 0.55), ...row(4, 83, -5.4, 3, 0, 0.95, 0.55),
], -0.25, 0.45), passive]]);
put("Lp_Inductors", [...row(5, 20.6, -13.5, 0, 5.4), ...row(5, 26, -13.5, 0, 5.4), ...row(3, -40.6, -15.6, 5.4, 0)].map(([x, z]) => [block(2.1, 2.1, -0.5, 1, 0.6, 0.35, { cx: x, cz: z }, 1), chipDark]));
chip("Lp_NandA", 8.2, 6.4, 0.5, "nand");
chip("Lp_NandB", 8.2, 6.4, 0.5, "nand");
chip("Lp_SoC_RamA", 4.3, 3.12, 0.25, "ram");
chip("Lp_SoC_RamB", 4.3, 3.12, 0.25, "ram");
chip("Lp_WifiShield", 8, 6, 0.65, "wifi", shield, foil);

// cooling fins, and the plate under the trackpad with its tape
put("Lp_FinStack", [
  [block(15.2, 5, -1.8, -1.3, 0.6, 0.1), nickel],
  [boxes(row(16, -14.4, 0, 1.92, 0, 0.38, 4.9), -1.4, 1.8), nickel],
]);
put("Lp_TrackPlate", [
  [new Shape().sweep(rect(65.5, 39, 4, 6), [[-0.5, 0.5], [0, 0.1], [0, -0.5]], { top: true, bottom: true }), alu],
  [new Shape({ uv: over("tape", 50, 18.8) }).face(rect(50, 18.8, 2, 4).map(({ x, z }) => [x, z]), 0.53), paper],
  ...[-1, 1].flatMap((s) => [-1, 1].map((t) => [new Shape().sweep(circle(20, s * 58, t * 31.5), [[1.7, 0.9], [2.5, 0.75], [2.7, 0.5]], { top: true }), screw])),
]);

// ---- the fan: a lens from the front. Its ring is printed, its blades show between ring and hub, its middle is dark glass
{
  const R = 23.5, across = { uv: over("fan", R, R) };
  put("Lp_FanHousing", [
    [new Shape(across).sweep(circle(64), [[19.4, 2], [23, 2]]), paper],
    [new Shape().sweep(circle(64), [[23, 2], [23.5, 1.6], [23.5, -2], [0.001, -2]]), black],
    [new Shape().sweep(circle(64), [[18.9, 1.3], [19.4, 2.06], [19.75, 2.03]]), cut],
    [new Shape().sweep(circle(64), [[0.001, -1.45], [18.9, -1.45], [18.9, 1.3]].map(([o, y]) => [o, y])), dark],
  ]);
  const swirl = new Shape(), BLADES = 19, STEPS = 5;
  for (let b = 0; b < BLADES; b++) {
    const row = Array.from({ length: STEPS + 1 }, (_, i) => {
      const t = i / STEPS, r = 9.6 + t * 8.7, a = (b / BLADES) * 2 * Math.PI + t * 0.62, wide = 0.115 + 0.02 * t;
      const n = [-Math.sin(a) * 0.62, 0.78, Math.cos(a) * 0.62];
      return [[a - wide, 1.05], [a + wide, -0.95]].map(([q, y]) => swirl.corner([Math.cos(q) * r, y, Math.sin(q) * r], n));
    });
    for (let i = 0; i < STEPS; i++) swirl.tri(row[i][0], row[i][1], row[i + 1][1]), swirl.tri(row[i][0], row[i + 1][1], row[i + 1][0]);
  }
  put("Lp_FanBlades", [
    [swirl, blade],
    [new Shape().sweep(circle(40), [[8, 1.95], [8.5, 2.1], [9.7, 1.9], [10.2, 1.2], [10.2, -1.4]]), flat.bone],
    [new Shape().sweep(circle(40), [[7.4, 1.5], [8, 1.98]]), cut],
    // the glass: a bulge with two coats that show as rings
    [new Shape().sweep(circle(40), [[0.001, 2.05], [1.6, 2.02], [3, 1.95]]), lensGlass],
    [new Shape().sweep(circle(40), [[3, 1.95], [3.5, 1.91]]), flat.ash],
    [new Shape().sweep(circle(40), [[3.5, 1.91], [4.6, 1.82], [5.6, 1.7]]), lensGlass],
    [new Shape().sweep(circle(40), [[5.6, 1.7], [6, 1.64]]), flat.slate],
    [new Shape().sweep(circle(40), [[6, 1.64], [7.4, 1.5]]), lensGlass],
  ]);
}

// ---- speakers: two cones and the volume; SiteOS stands them up as the columns of its shop
for (const name of ["Lp_Speaker_L", "Lp_Speaker_R"]) {
  const cone = (z, colour) => [
    [new Shape().sweep(circle(24, 0, z), [[3.1, 2.3], [3.55, 2.35], [3.8, 2.1], [3.8, 1.7]]), cut],
    [new Shape().sweep(circle(24, 0, z), [[2.6, 2], [2.85, 2.32], [3.1, 2.3]]), black],
    [new Shape().sweep(circle(24, 0, z), [[1.2, 1.84], [2.6, 2]]), flat[colour]],
    [new Shape().sweep(circle(24, 0, z), [[0.001, 2.4], [0.6, 2.3], [1.05, 2.05], [1.2, 1.84]]), black],
  ];
  put(name, [
    [block(4.3, 40, -1.8, 1.8, 1.6, 0.5), black],
    [new Shape({ uv: over("speaker", 3.1, 29, { turn: -1 }) }).face(rect(3.1, 23.4, 0.4, 2).map(({ x, z }) => [x, z]), 1.83), paper],
    ...cone(-34, "oxblood"), ...cone(34, "oxblood"), ...cone(-26.2, "ash"), ...cone(26.2, "ash"),
  ]);
}

// two meshes may read the same numbers: what is still in use stays
for (const m of json.meshes) for (const p of m.primitives) [...Object.values(p.attributes), p.indices].forEach((a) => gone.delete(a));
dropAccessors(glb, gone);
dropMaterials(glb);
writeGlb(FILE, glb);
const triangles = json.meshes.reduce((n, m) => n + m.primitives.reduce((k, p) => k + json.accessors[p.indices].count / 3, 0), 0);
console.log(`body: ${triangles} triangles, ${json.materials.length} materials, print ${print.length} bytes, ${readFileSync(FILE).length} bytes in all`);
