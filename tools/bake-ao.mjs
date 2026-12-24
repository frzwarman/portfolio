#!/usr/bin/env node
// Bakes ambient occlusion into a GLB's COLOR_0 (r = g = b = occlusion, a = 1, unsigned bytes) for the renderer in
// src/paper-gl/scene.ts, which multiplies its light by COLOR_0.r.
//
//   node tools/bake-ao.mjs [model.glb] [show.json] [assembled beat] [apart beat]
//   defaults: public/models/mbp13.glb public/models/mbp13.json desk bang.hold
//
// The laptop is seen two ways: assembled (shut to desk) and pulled apart into layers (bang to the last project). The
// tool places the parts as the show file poses them at both beats (the same TRS rows show.ts applies) and bakes each.
// A part keeps the pose where it is seen: the keyboard deck (plate, top case; the keys in part) the assembled one, for the
// contact shade round every key; every other part whichever pose leaves it more open, so the boards and cells
// hidden inside the shut case are shaded as they hang in the air, not as they sit packed in the dark.
// Each vertex casts RAYS cosine-weighted rays over its normal's hemisphere against every triangle of that pose
// (a BVH); a hit within REACH darkens it the more the nearer it is. Only front faces count, so a vertex buried inside
// another part is not blackened. Lit (emissive) materials keep 1. Same input, same output: the ray pattern is
// fixed, and an earlier bake's COLOR_0 is dropped before the new one is written.
import { readFileSync } from "node:fs";
import { dropAccessors, readAccessor, readGlb, writeGlb } from "./glb-io.mjs";

const [file = "public/models/mbp13.glb", showFile = "public/models/mbp13.json", together = "desk", apart = "bang.hold"] = process.argv.slice(2);

// Calibration knobs, in model units (metres). Tuned by eye on the hero at desk and bang.
const RAYS = 96;
const REACH = 0.01; // how far a gap still darkens: key wells, the hinge, seams
const BIAS = 0.00012; // ray start off the surface, against self-hits on curved faces
const STRENGTH = 0.75; // how dark full occlusion gets; applied to sqrt(raw), so a narrow gap (raw 0.1) still reads
const FLOOR = 0.35; // darkest value written: deep holes stay readable
const LONG = 0.03; // a vertex whose triangles are longer than this smears across big flat faces: its darkening fades out
const DECK = /^Lp_(Key_|KeyPlate$|TopCase$)/; // always baked assembled
const CAPS = /^Lp_Key_/, WELL = 0.35; // but the caps leave their wells and are seen large in the air: they keep this share of the wells' shade

const glb = readGlb(file);
const show = JSON.parse(readFileSync(showFile, "utf8"));
const { json } = glb;
for (const b of [together, apart]) if (!show.poses?.[b]) throw new Error(`${showFile} has no beat "${b}"`);

// ---- drop an earlier bake, so a second run gives the same file
const old = new Set();
for (const m of json.meshes) for (const p of m.primitives) if (p.attributes.COLOR_0 !== undefined) old.add(p.attributes.COLOR_0);
if (old.size) dropAccessors(glb, old);
const nodes = json.nodes;

// ---- every drawn primitive in mesh space, read once
const lit = (m) => !!m && (m.emissiveTexture !== undefined || (m.emissiveFactor ?? [0, 0, 0]).some((v) => v > 0));
// tucked away at both beats (the displays of Forma's phones, the ink on esc): baked there, they would get the shade of a speck inside a cap
const tucked = (n) => [together, apart].every((beat) => (show.poses[beat][show.nodes.indexOf(n.name)]?.[7] ?? n.scale?.[0] ?? 1) <= 0.001);
const prims = [];
nodes.forEach((n, node) => {
  if (n.mesh === undefined || tucked(n)) return;
  json.meshes[n.mesh].primitives.forEach((p, prim) => {
    if ((p.mode ?? 4) !== 4) return;
    const P = readAccessor(glb, p.attributes.POSITION);
    const N = p.attributes.NORMAL === undefined ? null : readAccessor(glb, p.attributes.NORMAL);
    const idx = p.indices === undefined ? Uint32Array.from({ length: P.length / 3 }, (_, i) => i) : readAccessor(glb, p.indices);
    prims.push({ node, mesh: n.mesh, prim, P, N, idx, lit: lit(json.materials?.[p.material]) });
  });
});

// ---- pose maths: rest TRS, the beat's rows (t, q, uniform s) over it, parents before children
function compose({ t, r, s, m }) {
  if (m) return Float64Array.from(m);
  const [x, y, z, w] = r;
  const [sx, sy, sz] = s;
  return Float64Array.from([
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + w * z) * sx, 2 * (x * z - w * y) * sx, 0,
    2 * (x * y - w * z) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + w * x) * sy, 0,
    2 * (x * z + w * y) * sz, 2 * (y * z - w * x) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0], t[1], t[2], 1,
  ]);
}
function mul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) o[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3];
  return o;
}
function worldAt(beat) {
  const local = nodes.map((n) => ({ t: n.translation ?? [0, 0, 0], r: n.rotation ?? [0, 0, 0, 1], s: n.scale ?? [1, 1, 1], m: n.matrix ?? null }));
  show.nodes.forEach((name, row) => {
    const i = nodes.findIndex((n) => n.name === name);
    if (i < 0) throw new Error(`show node ${name} is not in the model`);
    const [tx, ty, tz, qx, qy, qz, qw, s] = show.poses[beat][row];
    const l = Math.hypot(qx, qy, qz, qw);
    local[i] = { t: [tx, ty, tz], r: [qx / l, qy / l, qz / l, qw / l], s: [s, s, s], m: null };
  });
  const world = new Array(nodes.length);
  const visit = (i, parent) => {
    world[i] = parent ? mul(parent, compose(local[i])) : compose(local[i]);
    for (const c of nodes[i].children ?? []) visit(c, world[i]);
  };
  const isChild = new Set(nodes.flatMap((n) => n.children ?? []));
  nodes.forEach((_, i) => isChild.has(i) || visit(i, null));
  return world;
}

// ---- the fixed ray pattern: Hammersley points, cosine-weighted, in the normal's frame
const PATTERN = new Float64Array(RAYS * 3);
for (let i = 0; i < RAYS; i++) {
  let bits = i, inv = 0, f = 0.5;
  while (bits) (inv += (bits & 1) * f), (bits >>= 1), (f /= 2);
  const u = (i + 0.5) / RAYS, r = Math.sqrt(u), phi = 2 * Math.PI * inv;
  PATTERN.set([r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - u)], i * 3);
}

/** Raw occlusion 0..1 per vertex of every primitive, the parts posed at `beat`. */
function bake(beat) {
  const world = worldAt(beat);
  // primitives in world space; a part scaled to nothing in this pose neither shades nor is shaded
  const placed = prims.map((pr) => {
    const w = world[pr.node];
    const det = w[0] * (w[5] * w[10] - w[9] * w[6]) - w[4] * (w[1] * w[10] - w[9] * w[2]) + w[8] * (w[1] * w[6] - w[5] * w[2]);
    const nv = pr.P.length / 3;
    const pos = new Float64Array(nv * 3), nrm = new Float64Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      const x = pr.P[v * 3], y = pr.P[v * 3 + 1], z = pr.P[v * 3 + 2];
      for (let k = 0; k < 3; k++) pos[v * 3 + k] = w[k] * x + w[4 + k] * y + w[8 + k] * z + w[12 + k];
      if (!pr.N) continue;
      const a = pr.N[v * 3], b = pr.N[v * 3 + 1], c = pr.N[v * 3 + 2];
      const q = [0, 1, 2].map((k) => w[k] * a + w[4 + k] * b + w[8 + k] * c);
      const l = Math.hypot(...q) || 1;
      for (let k = 0; k < 3; k++) nrm[v * 3 + k] = q[k] / l;
    }
    return { pos, nrm, hidden: Math.abs(det) < 1e-9 };
  });

  // triangles: a, e1, e2 and the geometric normal turned to agree with the vertex normals
  const TA = [];
  const cent = [];
  prims.forEach((pr, pi) => {
    const { pos, nrm, hidden } = placed[pi];
    if (hidden) return;
    for (let k = 0; k < pr.idx.length; k += 3) {
      const [i0, i1, i2] = [pr.idx[k], pr.idx[k + 1], pr.idx[k + 2]];
      const a = [pos[i0 * 3], pos[i0 * 3 + 1], pos[i0 * 3 + 2]];
      const e1 = [pos[i1 * 3] - a[0], pos[i1 * 3 + 1] - a[1], pos[i1 * 3 + 2] - a[2]];
      const e2 = [pos[i2 * 3] - a[0], pos[i2 * 3 + 1] - a[1], pos[i2 * 3 + 2] - a[2]];
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(...n);
      if (l < 1e-14) continue;
      n = n.map((x) => x / l);
      let s = 0;
      for (const v of [i0, i1, i2]) s += n[0] * nrm[v * 3] + n[1] * nrm[v * 3 + 1] + n[2] * nrm[v * 3 + 2];
      if (s < 0) n = n.map((x) => -x);
      TA.push(...a, ...e1, ...e2, ...n);
      cent.push(a[0] + (e1[0] + e2[0]) / 3, a[1] + (e1[1] + e2[1]) / 3, a[2] + (e1[2] + e2[2]) / 3);
    }
  });
  const T = cent.length / 3;
  const tri = Float64Array.from(TA);

  // BVH: median split on the centroids' longest axis, leaves of up to 4 triangles
  const order = Int32Array.from({ length: T }, (_, i) => i);
  const box = [];
  const kids = [];
  const build = (first, count) => {
    const id = box.length / 6;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const clo = [Infinity, Infinity, Infinity], chi = [-Infinity, -Infinity, -Infinity];
    for (let k = first; k < first + count; k++) {
      const o = order[k] * 12;
      for (let c = 0; c < 3; c++) {
        const p0 = tri[o + c], p1 = p0 + tri[o + 3 + c], p2 = p0 + tri[o + 6 + c];
        lo[c] = Math.min(lo[c], p0, p1, p2);
        hi[c] = Math.max(hi[c], p0, p1, p2);
        clo[c] = Math.min(clo[c], cent[order[k] * 3 + c]);
        chi[c] = Math.max(chi[c], cent[order[k] * 3 + c]);
      }
    }
    box.push(...lo, ...hi);
    kids.push(0, 0);
    if (count <= 4) {
      kids[id * 2] = -first - 1;
      kids[id * 2 + 1] = count;
      return id;
    }
    const ax = [0, 1, 2].reduce((m, i) => (chi[i] - clo[i] > chi[m] - clo[m] ? i : m), 0);
    const part = Array.from(order.subarray(first, first + count)).sort((x, y) => cent[x * 3 + ax] - cent[y * 3 + ax] || x - y);
    order.set(part, first);
    const half = count >> 1;
    kids[id * 2] = build(first, half);
    kids[id * 2 + 1] = build(first + half, count - half);
    return id;
  };
  build(0, T);
  const BOX = Float64Array.from(box);
  const KID = Int32Array.from(kids);
  const stack = new Int32Array(128);

  /** Nearest front-face hit in (BIAS, REACH), or REACH. */
  const trace = (ox, oy, oz, dx, dy, dz) => {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    let best = REACH, sp = 0;
    stack[sp++] = 0;
    while (sp) {
      const nd = stack[--sp];
      const b = nd * 6;
      let t0 = (BOX[b] - ox) * ix, t1 = (BOX[b + 3] - ox) * ix;
      let tmin = Math.min(t0, t1), tmax = Math.max(t0, t1);
      t0 = (BOX[b + 1] - oy) * iy;
      t1 = (BOX[b + 4] - oy) * iy;
      tmin = Math.max(tmin, Math.min(t0, t1));
      tmax = Math.min(tmax, Math.max(t0, t1));
      t0 = (BOX[b + 2] - oz) * iz;
      t1 = (BOX[b + 5] - oz) * iz;
      tmin = Math.max(tmin, Math.min(t0, t1));
      tmax = Math.min(tmax, Math.max(t0, t1));
      if (tmax < Math.max(tmin, 0) || tmin > best) continue;
      const k0 = KID[nd * 2], k1 = KID[nd * 2 + 1];
      if (k0 >= 0) {
        stack[sp++] = k0;
        stack[sp++] = k1;
        continue;
      }
      for (let k = -k0 - 1; k < -k0 - 1 + k1; k++) {
        const o = order[k] * 12;
        if (tri[o + 9] * dx + tri[o + 10] * dy + tri[o + 11] * dz >= 0) continue; // a back face
        // Moller-Trumbore
        const e1x = tri[o + 3], e1y = tri[o + 4], e1z = tri[o + 5], e2x = tri[o + 6], e2y = tri[o + 7], e2z = tri[o + 8];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-18) continue;
        const inv = 1 / det;
        const sx = ox - tri[o], sy = oy - tri[o + 1], sz = oz - tri[o + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t > BIAS && t < best) best = t;
      }
    }
    return best;
  };

  return prims.map((pr, pi) => {
    const { pos, nrm, hidden } = placed[pi];
    const nv = pos.length / 3;
    const raw = new Float64Array(nv);
    if (hidden || pr.lit || !pr.N) return raw;
    for (let v = 0; v < nv; v++) {
      const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
      // Duff et al. 2017: an orthonormal basis from a unit normal
      const sign = nz >= 0 ? 1 : -1, a = -1 / (sign + nz), b = nx * ny * a;
      const tx = 1 + sign * nx * nx * a, ty = sign * b, tz = -sign * nx;
      const bx = b, by = sign + ny * ny * a, bz = -ny;
      const ox = pos[v * 3] + nx * BIAS, oy = pos[v * 3 + 1] + ny * BIAS, oz = pos[v * 3 + 2] + nz * BIAS;
      let occ = 0;
      for (let i = 0; i < RAYS; i++) {
        const u = PATTERN[i * 3], w = PATTERN[i * 3 + 1], h = PATTERN[i * 3 + 2];
        const t = trace(ox, oy, oz, tx * u + bx * w + nx * h, ty * u + by * w + ny * h, tz * u + bz * w + nz * h);
        occ += 1 - t / REACH; // 0 for a miss; nearer walls darken more, a soft edge instead of a step at REACH
      }
      raw[v] = occ / RAYS;
    }
    return raw;
  });
}

// ---- bake both poses, keep each part's, and write
const started = Date.now();
const rawTogether = bake(together);
const rawApart = bake(apart);
const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(a.length, 1);
let darkest = 1;
prims.forEach((pr, pi) => {
  const name = nodes[pr.node].name;
  const raw = CAPS.test(name) ? rawTogether[pi].map((v, i) => v * WELL + rawApart[pi][i] * (1 - WELL)) : DECK.test(name) || mean(rawTogether[pi]) <= mean(rawApart[pi]) ? rawTogether[pi] : rawApart[pi];
  const nv = raw.length;
  // the longest edge at each vertex: per-vertex values smear across long triangles, so those vertices darken less
  const edge = new Float64Array(nv);
  for (let k = 0; k < pr.idx.length; k += 3)
    for (let e = 0; e < 3; e++) {
      const i = pr.idx[k + e], j = pr.idx[k + ((e + 1) % 3)];
      const l = Math.hypot(pr.P[i * 3] - pr.P[j * 3], pr.P[i * 3 + 1] - pr.P[j * 3 + 1], pr.P[i * 3 + 2] - pr.P[j * 3 + 2]);
      edge[i] = Math.max(edge[i], l);
      edge[j] = Math.max(edge[j], l);
    }
  const bytes = new Uint8Array(nv * 4);
  for (let v = 0; v < nv; v++) {
    const keep = Math.min(1, LONG / Math.max(edge[v], 1e-9));
    const ao = Math.max(FLOOR, 1 - STRENGTH * keep * Math.sqrt(raw[v]));
    darkest = Math.min(darkest, ao);
    const q = Math.round(ao * 255);
    bytes.set([q, q, q, 255], v * 4);
  }
  glb.views.push(bytes);
  json.bufferViews.push({ buffer: 0, byteLength: bytes.length, target: 34962 });
  json.accessors.push({ bufferView: glb.views.length - 1, componentType: 5121, normalized: true, count: nv, type: "VEC4" });
  json.meshes[pr.mesh].primitives[pr.prim].attributes.COLOR_0 = json.accessors.length - 1;
});
// a primitive on no node gets no COLOR_0 and reads as 1
writeGlb(file, glb);
console.log(`bake-ao: ${prims.length} primitives, ${RAYS} rays, darkest ${darkest.toFixed(2)}, ${((Date.now() - started) / 1000).toFixed(1)}s -> ${file}`);
