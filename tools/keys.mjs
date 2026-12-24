#!/usr/bin/env node
// Builds every keycap of the laptop (the Lp_Key_* nodes): sculpted caps with a dish in the top, letters laid into it, and
// their colours. Black caps with bone letters; the wide and the named keys in bone with black letters; esc and the number
// keys 1 to 5 in the colours of their worlds (src/laptop/worlds.ts), as src/styles/tokens.css has them.
//
//   node tools/keys.mjs [public/models/mbp13.glb]     then node tools/bake-ao.mjs, tools/stickers/make.mjs (it lays them on
//                                                     the baked lid), tools/film.mjs (it reads where they lie), and raise
//                                                     VERSION in src/laptop/load.ts
//
// It takes each cap's footprint from the model and puts the new mesh in the old one's place; nodes, names and transforms
// stay. Running it again gives the same file. Caps of one size share their points and triangles. The letters' outlines
// are in tools/keys-legends.json (tools/keys-legends.swift reads them out of the site's Geist). Millimetres up to the end.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dropAccessors, dropMaterials, readGlb, writeGlb } from "./glb-io.mjs";
import { linear } from "./tokens.mjs";

const file = process.argv[2] ?? fileURLToPath(new URL("../public/models/mbp13.glb", import.meta.url));
const FONT = JSON.parse(readFileSync(new URL("keys-legends.json", import.meta.url), "utf8"));

// ---- the shape
const FOOT = -1.1; // the underside: what the wells and the poses are made for
const CREST = 3.2; // the highest point of the rim
const CORNER = 2; // the footprint's corner radius; it grows with the taper, so the top is rounder than the foot
const SEGMENTS = 8; // a corner's
const FILLET = 5; // steps from the side round into the top
const FRONT = 1.2; // the front side leans this much more than the others
const LIFT = 0.04; // a letter's height over the dish
/** Taper of the sides, radius of the fillet and depth of the dish (under 0: a crown), by the cap's depth from front to back. */
const cut = (hz, crown) => (hz < 4 ? { taper: 0.75, round: 0.7, dish: 0.2 } : hz < 6 ? { taper: 1, round: 0.8, dish: 0.3 } : { taper: 1.3, round: 0.9, dish: crown ? -0.35 : 0.45 });

// ---- which key says what
const words = { r0_13: "delete", r1_00: "tab", r2_00: "caps lock", r2_12: "return", r3_00: "shift", r3_11: "shift", r4_00: "fn", r4_01: "control", r4_02: "option", r4_03: "command", r4_05: "command", r4_06: "option" };
const signs = { r0_00: "`~", ...Object.fromEntries([..."6^7&8*9(0)"].flatMap((c, i, all) => (i % 2 ? [] : [[`r0_${String(c === "0" ? 10 : c).padStart(2, "0")}`, c + all[i + 1]]]))), r0_11: "-_", r0_12: "=+", r1_11: "[{", r1_12: "]}", r1_13: "\\|", r2_10: ";:", r2_11: "'\"", r3_08: ",<", r3_09: ".>", r3_10: "/?" };
const letters = Object.fromEntries(["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].flatMap((row, r) => [...row].map((c, i) => [`r${r + 1}_${String(i + 1).padStart(2, "0")}`, c])));
const worlds = { esc: "blood", r0_01: "indelible", r0_02: "oxblood", r0_03: "abyss", r0_04: "slate", r0_05: "ash" };

// ---- small vectors
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

/** A cap `hx` by `hz` (half its footprint): its mesh, and where its top is under (x, z). */
function cap(hx, hz, crown) {
  const { taper, round, dish } = cut(hz, crown), wide = hx > hz * 1.2 && hz > 6;
  const lean = Math.atan(taper / (CREST - FOOT)); // of the sides
  const middle = (round + (CREST - round - FOOT) * Math.sin(lean)) / Math.cos(lean); // how far in the fillet's centre is
  const ax = hx - middle, az = hz - middle; // the dish is measured where the fillet ends
  let floor = 0;
  const slope = (x, z) => [wide ? 0 : (2 * dish * x) / ax ** 2, (2 * dish * (z + shift(middle))) / az ** 2];
  const top = (x, z) => floor + dish * ((wide ? 0 : (x / ax) ** 2) + ((z + shift(middle)) / az) ** 2);
  const shift = (d) => ((FRONT - 1) / 2) * d; // the front leans more: what is d in sits this much further back

  // the outline, point by point: a corner and an angle, or t of the way from one corner's end to the next one's beginning
  const along = [];
  for (let k = 0; k < 4; k++) {
    const from = (k * Math.PI) / 2, sides = Math.max(2, Math.ceil((2 * (k % 2 ? hx : hz)) / 13));
    for (let i = 1; i < sides; i++) along.push({ k: (k + 3) % 4, next: k, angle: from, t: i / sides });
    for (let i = 0; i <= SEGMENTS; i++) along.push({ k, next: k, angle: from + (i / SEGMENTS) * (Math.PI / 2), t: 0 });
  }
  const corner = (k, angle, d) => {
    const x = hx - d, z = hz - d * ((1 + FRONT) / 2), r = Math.min(CORNER + d * 0.55, z * 0.92);
    return [[1, -1, -1, 1][k] * (x - r) + r * Math.cos(angle), [1, 1, -1, -1][k] * (z - r) + r * Math.sin(angle) - shift(d)];
  };
  const at = ({ k, next, angle, t }, d) => { const [a, b] = [corner(k, angle, d), corner(next, angle, d)]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };

  const P = [], N = [], I = [];
  const point = (p, n) => (P.push(p), N.push(n), P.length - 1);
  /** Triangles face the way their points' normals do. */
  const tri = (a, b, c) => {
    const n = cross(sub(P[b], P[a]), sub(P[c], P[a]));
    if (Math.hypot(...n) < 1e-9) return;
    I.push(a, ...(dot(n, N[a]) + dot(n, N[b]) + dot(n, N[c]) < 0 ? [c, b] : [b, c]));
  };
  /** Fills between two rings that run the same way round; the inner one may have fewer points, `u` says where along. */
  const band = (outer, inner) => {
    for (let i = 0, j = 0; i < outer.length || j < inner.length; ) {
      const a = outer[i % outer.length], b = inner[j % inner.length], u = (ring, k) => (ring[k % ring.length].u + (k >= ring.length ? 1 : 0));
      if (j >= inner.length || (i < outer.length && u(outer, i + 1) <= u(inner, j + 1))) tri(a.i, outer[++i % outer.length].i, b.i);
      else tri(a.i, inner[++j % inner.length].i, b.i);
    }
  };

  /** The way over the edge at one point of the outline: from the foot, up the side, round the fillet, to where the top begins. */
  const over = (place) => {
    const out = [Math.cos(place.angle), Math.sin(place.angle)], rim = at(place, middle);
    const [sx, sz] = slope(...rim), down = -Math.atan(-(sx * out[0] + sz * out[1])); // how the top falls away inwards
    const centre = top(...rim) - round * Math.cos(down), side = [-out[1], sx * -out[1] + sz * out[0], out[0]];
    const ways = [{ d: 0, y: FOOT, turn: lean, w: 0 }];
    for (let i = 0; i <= FILLET; i++) { const turn = lean + ((Math.PI / 2 + down - lean) * i) / FILLET; ways.push({ d: middle - round * Math.cos(turn), y: centre + round * Math.sin(turn), turn, w: 1 }); }
    return ways.map(({ d, y, turn, w }) => {
      const [x, z] = at(place, d), up = [out[0] * Math.cos(turn), Math.sin(turn), out[1] * Math.cos(turn)];
      const go = [side[0], side[1] * w, side[2]]; // along the outline; the normal stands square to it
      return { p: [x, y, z], n: unit(sub(up, go.map((v) => (v * dot(up, go)) / dot(go, go)))), crest: centre + round };
    });
  };
  floor = CREST - Math.max(dish < 0 ? 0 : -9, ...along.map((a) => over(a)[0].crest)); // the highest point stands at CREST
  const lines = along.map(over), rings = lines[0].map((_, r) => lines.map((l, i) => ({ i: point(l[r].p, l[r].n), u: i / along.length })));
  for (let r = 1; r < rings.length; r++) band(rings[r - 1], rings[r]);

  // the top: two rings with fewer points, then the middle, a point or a line
  const seam = I.length, spine = Math.max(0, ax - az), rim = rings.at(-1);
  const inner = (share, keep) => rim.filter((_, i) => keep(along[i])).map(({ i, u }) => {
    const [x, , z] = P[i], mid = [Math.max(-spine, Math.min(spine, x)), -shift(middle)], v = [x - mid[0], z - mid[1]], l = Math.hypot(...v) || 1;
    const long = share * (l * 0.35 + az * 0.65), [px, pz] = [mid[0] + (v[0] / l) * long, mid[1] + (v[1] / l) * long], [sx, sz] = slope(px, pz);
    return { i: point([px, top(px, pz), pz], unit([-sx, 1, -sz])), u };
  });
  const step = (n) => ({ t, angle }) => t > 0 || Math.round((angle / (Math.PI / 2)) * SEGMENTS) % n === 0;
  const [far, near] = [inner(0.64, step(SEGMENTS / 2)), inner(0.3, step(SEGMENTS))], core = inner(0, step(SEGMENTS));
  band(rim, far);
  band(far, near);
  band(near, core);
  const face = I.slice(seam);

  // the underside
  const under = lines.map((l) => point(l[0].p, [0, -1, 0]));
  for (let i = 1; i + 1 < under.length; i++) tri(under[0], under[i], under[i + 1]);

  /** The height of the top as it is drawn, so that a letter is never under it. */
  const height = (x, z) => {
    for (let i = 0; i < face.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => P[face[i + k]]), area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      const v = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
      if (v > -1e-6 && w > -1e-6 && v + w < 1 + 1e-6) return a[1] + v * (b[1] - a[1]) + w * (c[1] - a[1]);
    }
    throw new Error(`a letter runs over the edge of its cap at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  };
  // points nothing uses (the middle's, where they fall together) stay out
  const used = [...new Set(I)].sort((a, b) => a - b), to = new Map(used.map((v, i) => [v, i]));
  return { P: used.map((i) => P[i]), N: used.map((i) => N[i]), I: I.map((i) => to.get(i)), height, slope, half: [ax, az], back: -shift(middle) };
}

// ---- letters
/** An SVG path as closed outlines of points, its curves in steps that stay within 0.012 mm at `k` mm to a font unit. */
function outlines(d, k) {
  const out = [];
  let ring;
  for (const [, op, rest] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const v = (rest.match(/-?[\d.]+/g) ?? []).map((n) => Number(n) * k), q = [];
    for (let i = 0; i < v.length; i += 2) q.push([v[i], -v[i + 1]]); // the page's down is the reader's side of the key
    if (op === "M") out.push((ring = [q[0]]));
    else if (op === "L") ring.push(q[0]);
    else if (op !== "Z") {
      const c = [ring.at(-1), ...q], bend = Math.max(...c.slice(2).map((p, i) => Math.hypot(c[i][0] - 2 * c[i + 1][0] + p[0], c[i][1] - 2 * c[i + 1][1] + p[1])));
      const n = Math.max(1, Math.ceil(Math.sqrt((bend * (op === "C" ? 0.75 : 0.25)) / 0.012)));
      for (let i = 1; i <= n; i++) { let p = c; while (p.length > 1) p = p.slice(1).map((b, j) => b.map((w, a) => p[j][a] + ((w - p[j][a]) * i) / n)); ring.push(p[0]); }
    }
  }
  return out.map((r) => r.filter((p, i) => Math.hypot(...sub(p, r[(i + r.length - 1) % r.length])) > 1e-4));
}
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const inside = (r, [x, y]) => r.reduce((odd, a, i) => { const b = r[(i + 1) % r.length]; return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !odd : odd; }, false);

/** Outlines with holes as triangles: each hole is joined to its outline by a cut, then the best-shaped ear goes first. */
function fill(rings) {
  const P = rings.flat(), T = [], first = [];
  rings.reduce((n, r, i) => ((first[i] = n), n + r.length), 0);
  const id = rings.map((r, i) => r.map((_, k) => first[i] + k)), depth = rings.map((r, i) => rings.filter((o, j) => j !== i && inside(o, r[0])).length);
  const crosses = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
  rings.forEach((outer, o) => {
    if (depth[o] % 2) return;
    let ring = area(outer) > 0 ? [...id[o]] : [...id[o]].reverse();
    const holes = rings.flatMap((h, i) => (depth[i] === depth[o] + 1 && inside(outer, h[0]) ? [area(h) < 0 ? [...id[i]] : [...id[i]].reverse()] : []));
    while (holes.length) {
      const lines = [ring, ...holes].flatMap((r) => r.map((a, i) => [P[a], P[r[(i + 1) % r.length]]]));
      const [, h, i, j] = holes.flatMap((r, h) => r.flatMap((a, j) => ring.map((b, i) => [Math.hypot(...sub(P[a], P[b])), h, i, j]))).sort((a, b) => a[0] - b[0])
        .find(([, h, i, j]) => !lines.some(([c, d]) => crosses(P[ring[i]], P[holes[h][j]], c, d)));
      const [hole] = holes.splice(h, 1);
      ring = [...ring.slice(0, i + 1), ...hole.slice(j), ...hole.slice(0, j + 1), ...ring.slice(i)];
    }
    while (ring.length > 2) {
      let best = -1, score = -Infinity;
      for (let i = 0; i < ring.length; i++) {
        const v = [ring.at(i - 1), ring[i], ring[(i + 1) % ring.length]], [a, b, c] = v.map((n) => P[n]), w = turn(a, b, c);
        if (w < 1e-9) continue;
        const shape = w / Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(...sub(p, q)))) ** 2;
        if (shape > score && !ring.some((n) => !v.includes(n) && P[n].some((q, k) => q !== a[k]) && P[n].some((q, k) => q !== c[k]) && turn(a, b, P[n]) >= -1e-9 && turn(b, c, P[n]) >= -1e-9 && turn(c, a, P[n]) >= -1e-9)) (best = i), (score = shape);
      }
      if (best < 0) { // what is left has no width
        if (Math.abs(area(ring.map((n) => P[n]))) > 1e-3) throw new Error("an outline does not fill");
        break;
      }
      T.push([ring.at(best - 1), ring[best], ring[(best + 1) % ring.length]]);
      ring.splice(best, 1);
    }
  });
  const want = rings.reduce((s, r, i) => s + Math.abs(area(r)) * (depth[i] % 2 ? -1 : 1), 0), got = T.reduce((s, [a, b, c]) => s + turn(P[a], P[b], P[c]) / 2, 0);
  if (Math.abs(got / want - 1) > 1e-3) throw new Error(`an outline is filled to ${(got / want).toFixed(3)}`);
  return { P, T };
}
/** Halves what is longer than `most`, on both sides of an edge alike, so that a letter follows the dish without a gap. */
function finer({ P, T }, most) {
  const mids = new Map(), long = (a, b) => Math.hypot(...sub(P[a], P[b]));
  const mid = (a, b) => { const k = a < b ? `${a} ${b}` : `${b} ${a}`; if (!mids.has(k)) mids.set(k, P.push(P[a].map((v, i) => (v + P[b][i]) / 2)) - 1); return mids.get(k); };
  for (let i = 0; i < T.length; ) {
    const t = T[i], edge = [0, 1, 2].reduce((m, k) => (long(t[k], t[(k + 1) % 3]) > long(t[m], t[(m + 1) % 3]) + 1e-9 ? k : m), 0), [a, b, c] = [0, 1, 2].map((k) => t[(edge + k) % 3]);
    if (long(a, b) <= most) { i++; continue; }
    const m = mid(a, b);
    T[i] = [a, m, c];
    T.push([m, b, c]);
  }
  return { P, T };
}
/**
 * Turns every edge two triangles share the way that keeps both widest (Delaunay). A letter's triangles bend with the dish: a
 * sliver, with three corners almost in a line, tips over sideways there, and the renderer draws it in shadow, as a scratch.
 */
function flip({ P, T }) {
  const cot = (a, b, c) => ((P[a][0] - P[c][0]) * (P[b][0] - P[c][0]) + (P[a][1] - P[c][1]) * (P[b][1] - P[c][1])) / Math.max(turn(P[a], P[b], P[c]), 1e-12);
  for (let again = true; again; ) {
    again = false;
    const sides = new Map(); // edge "a b": the triangle that has it, turned so that it starts with a, b
    for (let i = 0; i < T.length; i++) {
      for (let k = 0; k < 3; k++) {
        const [a, b, c] = [0, 1, 2].map((j) => T[i][(k + j) % 3]), o = sides.get(`${b} ${a}`);
        if (o && T[o.i] === o.t && cot(a, b, c) + cot(b, a, o.c) < -1e-6 && turn(P[c], P[a], P[o.c]) > 1e-6 && turn(P[o.c], P[b], P[c]) > 1e-6) {
          (T[i] = [c, a, o.c]), (T[o.i] = [o.c, b, c]), (again = true);
          break;
        }
        sides.set(`${a} ${b}`, { i, c, t: T[i] });
      }
    }
  }
  return { P, T };
}
/** A text's outlines, `high` mm capitals, its box's middle (or its own edge, `side` -1 or 1) at (x, z). */
function text(s, high, x, z, { side = 0, middle = [0, FONT.cap] } = {}) {
  const k = high / FONT.cap, rings = outlines(FONT.paths[s], k), xs = rings.flat().map((p) => p[0]), lo = Math.min(...xs), hi = Math.max(...xs);
  const dx = x - (side < 0 ? lo : side > 0 ? hi : (lo + hi) / 2), dz = z + (k * (middle[0] + middle[1])) / 2;
  return rings.map((r) => r.map((p) => [p[0] + dx, p[1] + dz]));
}
const breadth = (s) => { const xs = outlines(FONT.paths[s], 1).flat().map((p) => p[0]); return Math.max(...xs) - Math.min(...xs); };

/** A sign in a row `high` mm deep round z, on its baseline, but pushed or shrunk into the row where it hangs out of it. */
function row(s, high, z) {
  const deep = (r) => r.flat().map((p) => p[1]), tall = Math.max(...deep(text(s, high, 0, 0))) - Math.min(...deep(text(s, high, 0, 0)));
  const r = text(s, Math.min(high, (high * high) / tall), 0, z), lo = Math.min(...deep(r)), hi = Math.max(...deep(r)), by = Math.max(0, z - high / 2 - lo) - Math.max(0, hi - z - high / 2);
  return r.map((o) => o.map((p) => [p[0], p[1] + by]));
}

/** What stands on a key, as outlines on its top, whose middle is at z = `back`. */
function legend(name, [ax, az], back) {
  if (letters[name]) return text(letters[name], 7.5, 0, back);
  if (/^r0_0[1-5]$/.test(name)) return text(name.at(-1), 10, 0, back);
  if (signs[name]) return [...row(signs[name][0], 4.7, back + 2.75), ...row(signs[name][1], 3.9, back - 3)];
  const lower = [0, FONT.x];
  if (name === "esc") return text("esc", ((2 * ax - 2.4) / breadth("esc")) * FONT.cap, 0, back, { middle: lower });
  if (words[name]) {
    const s = words[name], room = 2 * ax - 1, high = Math.min(3.1, (room / breadth(s)) * FONT.cap), side = ax > 9 ? (/_(00|03)$/.test(name) ? -1 : 1) : 0;
    return text(s, high, side * (ax - 1.1), back, { side, middle: lower });
  }
  const arrow = /^arrow_(\w+)/.exec(name);
  if (arrow) { const [c, s] = { up: [1, 0], right: [0, 1], down: [-1, 0], left: [0, -1] }[arrow[1]]; return [[[0, -1.35], [1.65, 1.35], [-1.65, 1.35]].map(([x, z]) => [x * c - z * s, x * s + z * c + back])]; }
  return null; // the space bar
}

// ---- into the model
const glb = readGlb(file), { json, views } = glb;
const keys = json.nodes.filter((n) => n.name.startsWith("Lp_Key_"));
const foot = (n, axis) => Math.round(Math.max(...json.meshes[n.mesh].primitives.map((p) => json.accessors[p.attributes.POSITION].max[axis])) * 2e4) / 20;
const sizes = keys.map((n) => [foot(n, 0), foot(n, 2)]);
const paint = (name, rgb) => {
  const at = json.materials.findIndex((m) => m.name === name);
  const m = { name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: 0, roughnessFactor: 0.45 } }; // double-sided like the rest of the model: one draw call
  return at < 0 ? json.materials.push(m) - 1 : ((json.materials[at] = m), at);
};
// a black cap is a little lighter than the page's black, so that its shape shows on it
const BLACK = { cap: paint("Lp_KeySoot", linear("soot", 11)), letter: paint("Lp_LegendBone", linear("bone")) }, PALE = { cap: paint("Lp_KeyBone", linear("bone", -2)), letter: paint("Lp_LegendSoot", linear("soot")) };

dropAccessors(glb, new Set(keys.flatMap((n) => json.meshes[n.mesh].primitives.flatMap((p) => [...Object.values(p.attributes), p.indices]))));
const add = (numbers, type, target) => {
  const Kind = type === "SCALAR" ? Uint16Array : Float32Array, width = type === "SCALAR" ? 1 : 3, data = Kind.from(numbers);
  glb.views.push(new Uint8Array(data.buffer));
  json.bufferViews.push({ buffer: 0, byteLength: data.byteLength, target });
  const axis = (f) => [0, 1, 2].map((k) => data.reduce((m, v, i) => (i % 3 === k ? f(m, v) : m), data[k]));
  return json.accessors.push({ bufferView: glb.views.length - 1, componentType: type === "SCALAR" ? 5123 : 5126, count: data.length / width, type, ...(target === 34962 && { min: axis(Math.min), max: axis(Math.max) }) }) - 1;
};
const mesh = ({ P, N, I }) => ({ attributes: { POSITION: add(P.flat().map((v) => v / 1000), "VEC3", 34962), NORMAL: add(N.flat(), "VEC3", 34962) }, indices: add(I, "SCALAR", 34963) });

const shapes = new Map();
let triangles = 0;
keys.forEach((n, i) => {
  const name = n.name.slice(7), [hx, hz] = sizes[i], crown = name === "r4_04", id = `${hx} ${hz} ${crown}`;
  if (!shapes.has(id)) { const c = cap(hx, hz, crown); shapes.set(id, { c, prim: mesh(c) }); }
  const { c, prim } = shapes.get(id), look = worlds[name] ? { cap: paint(`Lp_Cap_${n.name}`, linear(worlds[name])), letter: (worlds[name] === "ash" ? PALE : BLACK).letter } : words[name] || crown || name.startsWith("arrow") ? PALE : BLACK;
  const prims = [{ attributes: { ...prim.attributes }, indices: prim.indices, material: look.cap }], rings = legend(name, c.half, c.back);
  triangles += c.I.length / 3;
  if (rings) {
    const { P, T } = flip(finer(flip(fill(rings)), 2.6)), on = P.map(([x, z]) => [x, c.height(x, z) + LIFT, z]);
    prims.push({ ...mesh({ P: on, N: P.map(([x, z]) => { const [sx, sz] = c.slope(x, z); return unit([-sx, 1, -sz]); }), I: T.flatMap(([a, b, d]) => [a, d, b]) }), material: look.letter });
    triangles += T.length;
  }
  json.meshes[n.mesh].primitives = prims;
});
dropMaterials(glb);
writeGlb(file, glb);
console.log(`keys: ${keys.length} caps in ${shapes.size} sizes (one unit: ${shapes.get("8.15 7.95 false")?.c.I.length / 3} triangles), ${triangles} triangles in all -> ${file}`);
