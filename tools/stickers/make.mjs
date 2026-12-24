#!/usr/bin/env node
// Draws the four lid stickers and puts them on the laptop.
//
//   node tools/stickers/make.mjs public/models/mbp13.glb [--sheet look.png] [--url http://localhost:3000/lab]
//
// Each <slug>.svg here is drawn inside the running site, so its colours are the site's tokens and its word is in the
// project's own face. Then it is cut out like a patch: a black field round the outline of the drawing, a bone line round
// that, a black rim. The renderer draws sticker pictures without alpha, so the cut is geometry: the plate (Lp_StkEdge) is
// the outline as a polygon, and the picture lies on it. Raise VERSION in src/laptop/load.ts after a run.
//
// On the <svg>: data-mm is the width of its viewBox on the lid, data-turn its angle in degrees, clockwise seen from above,
// data-at how far its middle is from the part's own, in mm to the right and to the front.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openPage } from "../capture-stills.mjs";
import { dropAccessors, readAccessor, readGlb, writeGlb } from "../glb-io.mjs";

/**
 * From the lowest on the lid to the highest: where two overlap, the later one lies over the earlier. The later one's part must
 * be the nearer to the lid's front left corner: seen nearly edge-on from there, the renderer's depth step puts that one in front.
 */
const SLUGS = ["arus", "atlas", "takar", "forma"];
/** The black field round a drawing, the bone line round that and the black rim, in mm on the lid. */
const FIELD = 2.2, LINE = 1, RIM = 1.5;
/** How wide the plate's "works on my machine" is, in mm. */
const WORDS = 66;
/** Where the plate with the initials lies, like data-at: in the corner the drawings leave free. */
const INITIALS = [-132, 3];
/** The picture's px for each mm of the lid, and its height as a share of the true one: the lid is only ever seen at a slant. */
const SHARP = 8.6, SQUASH = 0.8;
const STYLE = `
.sticker { position: fixed; top: 0; left: 0; }
.sticker svg { display: block; overflow: visible; }
.sticker .esc { font-family: var(--font-sans); font-weight: 800; fill: var(--bone); stroke: var(--bone); stroke-width: 2.4; text-anchor: middle; }
.sticker .word { text-anchor: middle; }
.sticker .back { fill: var(--soot); stroke: var(--soot); stroke-width: 34; stroke-linejoin: round; }
.sticker .front { fill: var(--bone); }
.sticker .dark { fill: var(--soot); }`;

/** In the page: cuts the drawing (a PNG) out. Returns the picture and the two outlines, all in px of the PNG. */
async function cut(art, field, line, rim, sharp, squash) {
  const image = await createImageBitmap(new Blob([Uint8Array.from(atob(art), (c) => c.charCodeAt(0))]));
  const pad = Math.ceil(field + line + rim + 4), W = image.width + 2 * pad, H = image.height + 2 * pad;
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext("2d");
  g.drawImage(image, pad, pad);
  const [soot, bone] = ["--soot", "--bone"].map((token) => getComputedStyle(document.documentElement).getPropertyValue(token));
  // how far each pixel is from the drawing: Felzenszwalb's exact distance transform, columns then rows
  const alpha = g.getImageData(0, 0, W, H).data, far = 1e12, d = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = alpha[i * 4 + 3] > 127 ? 0 : far;
  const pass = (n, at) => {
    const f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let q = 0; q < n; q++) f[q] = d[at(q)];
    let k = 0;
    z[0] = -far; z[1] = far;
    for (let q = 1; q < n; q++) {
      let s;
      while ((s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])) <= z[k]) k--;
      v[++k] = q; z[k] = s; z[k + 1] = far;
    }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; d[at(q)] = (q - v[j]) ** 2 + f[v[j]]; }
  };
  for (let x = 0; x < W; x++) pass(H, (y) => y * W + x);
  for (let y = 0; y < H; y++) pass(W, (x) => y * W + x);
  for (let i = 0; i < W * H; i++) d[i] = Math.sqrt(d[i]);
  // the outline at a distance: walk the grid's cells round the level (marching squares), keep the longest way round
  const outline = (level) => {
    const r = level + 0.00731; // distances along a straight edge are whole numbers: never meet one exactly, or the walk breaks off
    const next = new Map(), key = (x, y) => x.toFixed(3) + "," + y.toFixed(3);
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const i = y * W + x, a = r - d[i], b = r - d[i + 1], c = r - d[i + W + 1], e = r - d[i + W];
      const at = (a > 0) | ((b > 0) << 1) | ((c > 0) << 2) | ((e > 0) << 3);
      if (at === 0 || at === 15) continue;
      const T = [x + a / (a - b), y], R = [x + 1, y + b / (b - c)], B = [x + e / (e - c), y + 1], L = [x, y + a / (a - e)];
      for (const [p, q] of { 1: [[L, T]], 2: [[T, R]], 3: [[L, R]], 4: [[R, B]], 5: [[L, T], [R, B]], 6: [[T, B]], 7: [[L, B]], 8: [[B, L]], 9: [[B, T]], 10: [[T, R], [B, L]], 11: [[B, R]], 12: [[R, L]], 13: [[R, T]], 14: [[T, L]] }[at]) next.set(key(...p), q);
    }
    let best = [];
    while (next.size) {
      const loop = [];
      for (let k = next.keys().next().value; next.has(k); ) { const q = next.get(k); next.delete(k); loop.push(q); k = key(...q); }
      if (loop.length > best.length) best = loop;
    }
    const [a, b] = [best[0], best[best.length - 1]];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 2) throw new Error("the outline does not close");
    return best;
  };
  const plate = outline(field + line + rim), face = outline(field + line + rim / 2);
  // the picture: black everywhere (nothing else can bleed in at the edge), the bone line, black inside it, the drawing
  const fill = (r, colour) => { g.globalCompositeOperation = "source-over"; g.fillStyle = colour; g.fill(new Path2D("M" + outline(r).map((p) => p.map((v) => v + 0.5).join(" ")).join("L") + "Z")); };
  g.fillStyle = soot; g.fillRect(0, 0, W, H);
  fill(field + line, bone), fill(field, soot);
  g.drawImage(image, pad, pad);
  const xs = face.map((p) => p[0]), ys = face.map((p) => p[1]), box = [Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2];
  const w = box[2] - box[0], h = box[3] - box[1], out = new OffscreenCanvas(Math.round(w * sharp), Math.round(h * sharp * squash)), o = out.getContext("2d");
  o.imageSmoothingQuality = "high";
  o.drawImage(canvas, box[0] + 0.5, box[1] + 0.5, w, h, 0, 0, out.width, out.height);
  const bytes = new Uint8Array(await (await out.convertToBlob({ type: "image/png" })).arrayBuffer());
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return { png: btoa(text), size: [out.width, out.height], plate, face, box };
}

/** Fewer points for the same line: Douglas and Peucker, on a closed loop. */
function simplify(loop, eps) {
  const keep = (a, b) => {
    let at = -1, most = eps;
    const [x0, y0] = loop[a], [x1, y1] = loop[b % loop.length], l = Math.hypot(x1 - x0, y1 - y0) || 1;
    for (let i = a + 1; i < b; i++) {
      const off = Math.abs((loop[i][0] - x0) * (y1 - y0) - (loop[i][1] - y0) * (x1 - x0)) / l;
      if (off > most) (most = off), (at = i);
    }
    return at < 0 ? [loop[a]] : [...keep(a, at), ...keep(at, b)];
  };
  const half = loop.length >> 1;
  return [...keep(0, half), ...keep(half, loop.length)];
}

/** Triangles of a simple polygon by cutting ears off; indices, each turning the way the polygon does. */
function triangles(poly) {
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const way = Math.sign(poly.reduce((n, p, i) => { const q = poly[(i + 1) % poly.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0));
  const left = poly.map((_, i) => i), out = [];
  for (let i = 0, idle = 0; left.length > 3; ) {
    const n = left.length, [a, b, c] = [left[(i + n - 1) % n], left[i % n], left[(i + 1) % n]], [A, B, C] = [poly[a], poly[b], poly[c]];
    const ear = cross(A, B, C) * way > 0 && !left.some((k) => k !== a && k !== b && k !== c && cross(A, B, poly[k]) * way >= 0 && cross(B, C, poly[k]) * way >= 0 && cross(C, A, poly[k]) * way >= 0);
    if (ear) (out.push(a, b, c), left.splice(i % n, 1), (idle = 0));
    else if (++idle > n) throw new Error("the outline crosses itself");
    i = (ear ? i + n - 2 : i + 1) % left.length;
  }
  return [...out, ...left];
}

/** Gives a primitive new flat geometry, facing up: points [x, z] in metres at height y, and their place in the picture. */
function lay(glb, prim, points, y, uv) {
  const { json, views } = glb;
  const add = (data, type, extra = {}) => {
    json.bufferViews.push({ buffer: 0, target: type === "SCALAR" ? 34963 : 34962 });
    views.push(new Uint8Array(data.buffer));
    return json.accessors.push({ bufferView: views.length - 1, componentType: data instanceof Uint16Array ? 5123 : 5126, count: data.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type], type, ...extra }) - 1;
  };
  const index = triangles(points);
  const up = (([ax, az], [bx, bz], [cx, cz]) => (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0)(...index.slice(0, 3).map((i) => points[i]));
  if (!up) index.reverse();
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
  const [min, max] = [Math.min, Math.max].map((f) => [Math.fround(f(...xs)), Math.fround(y), Math.fround(f(...zs))]);
  prim.attributes = {
    POSITION: add(new Float32Array(points.flatMap(([x, z]) => [x, y, z])), "VEC3", { min, max }),
    NORMAL: add(new Float32Array(points.flatMap(() => [0, 1, 0])), "VEC3"),
    TEXCOORD_0: add(new Float32Array(uv.flat()), "VEC2"),
  };
  prim.indices = add(new Uint16Array(index), "SCALAR");
}

async function main() {
  const [file, ...rest] = process.argv.slice(2);
  const o = Object.fromEntries(rest.flatMap((v, i) => (v.startsWith("--") ? [[v.slice(2), rest[i + 1]]] : [])));
  if (!file) throw new Error("usage: node tools/stickers/make.mjs <model.glb> [--sheet look.png] [--url page]");
  const tmp = mkdtempSync(path.join(tmpdir(), "stickers-"));
  const page = await openPage("about:blank", { width: 1400, height: 1600 });
  try {
    // only the page's tokens and faces are used, not its scripts: they would load it again when a file is saved meanwhile
    await page.cdp("Network.enable");
    await page.cdp("Network.setBlockedURLs", { urls: ["*/_next/static/chunks/*"] });
    await page.cdp("Page.navigate", { url: o.url ?? "http://localhost:3000/lab" });
    while (!(await page.run(`document.readyState === "complete"`))) await new Promise((r) => setTimeout(r, 100));
    const glb = readGlb(file), { json } = glb;
    // everything of the page out of the way, but not out of the document: its tokens and faces are used
    await page.run(`document.head.insertAdjacentHTML("beforeend", ${JSON.stringify(`<style>html,body{background:none!important}body>*:not(.sticker){display:none!important}${STYLE}</style>`)})`);
    const sheet = [];
    for (const [level, slug] of SLUGS.entries()) {
      const svg = readFileSync(new URL(`${slug}.svg`, import.meta.url), "utf8");
      const attr = (name) => svg.match(new RegExp(`data-${name}="([^"]+)"`))[1].split(" ").map(Number);
      const [, , vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number), scale = 1300 / Math.max(vw, vh);
      // a token or a face that did not come would be drawn as black or in the system's face: stop instead
      await page.run(`(async () => {
        document.querySelector(".sticker")?.remove();
        document.body.insertAdjacentHTML("beforeend", ${JSON.stringify(`<div class="sticker">${svg}</div>`)});
        const s = document.querySelector(".sticker svg"), css = getComputedStyle(s);
        s.setAttribute("width", ${vw * scale});
        s.setAttribute("height", ${vh * scale});
        for (const name of ${JSON.stringify([...new Set((svg + STYLE).match(/--[\w-]+/g))])}) if (!css.getPropertyValue(name)) throw new Error("the page has no " + name);
        for (const t of s.querySelectorAll("text")) if (!(await document.fonts.load("100px " + getComputedStyle(t).fontFamily, t.textContent)).length) throw new Error("no face came for " + t.textContent);
      })()`);
      const px = 2, art = await page.png({ x: 0, y: 0, width: vw * scale, height: vh * scale, scale: px });
      const mm = attr("mm")[0] / (vw * scale * px); // of the lid, per px of the cut
      const got = await page.run(`(${cut})(${JSON.stringify(art.toString("base64"))}, ${FIELD / mm}, ${LINE / mm}, ${RIM / mm}, ${SHARP * mm}, ${SQUASH})`);
      const png = path.join(tmp, `${slug}.png`), webp = path.join(tmp, `${slug}.webp`);
      writeFileSync(png, Buffer.from(got.png, "base64"));
      execFileSync("cwebp", ["-quiet", "-near_lossless", "40", "-z", "9", png, "-o", webp]);
      // on the lid: about the middle of its box, turned
      const [x0, y0, x1, y1] = got.box, a = (attr("turn")[0] * Math.PI) / 180, [right, front] = attr("at"), y = level * 0.00004;
      const place = ([x, y]) => { const u = ((x - (x0 + x1) / 2) * mm) / 1000, v = ((y - (y0 + y1) / 2) * mm) / 1000; return [right / 1000 + u * Math.cos(a) - v * Math.sin(a), front / 1000 + u * Math.sin(a) + v * Math.cos(a)]; };
      const [plate, face] = [got.plate, got.face].map((loop) => simplify(loop, 0.06 / mm));
      const node = json.nodes.find((n) => n.name === `Lp_Stk_${slug}`), prims = json.meshes[node.mesh].primitives;
      const prim = (name) => prims.find((p) => json.materials[p.material].name === name);
      lay(glb, prim("Lp_StkEdge"), plate.map(place), y - 0.00002, plate.map(() => [0, 0]));
      lay(glb, prim(`Lp_StkMat_${slug}`), face.map(place), y, face.map(([x, y]) => [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)]));
      const image = json.images.find((im) => im.name === `stk_${slug}`), bytes = readFileSync(webp);
      glb.views[image.bufferView] = Uint8Array.from(bytes);
      console.log(`${slug}: ${((x1 - x0) * mm).toFixed(1)} x ${((y1 - y0) * mm).toFixed(1)} mm, ${plate.length} + ${face.length} points, picture ${got.size.join("x")}, ${bytes.length} bytes`);
      sheet.push({ png: got.png, face: got.face, box: got.box });
    }
    // the two dark plates are of the same family: a bone line round each, and bone letters (not lit like the boot screen's)
    const material = (name) => json.materials.findIndex((m) => m.name === name);
    const prims = (node) => json.meshes[json.nodes.find((n) => n.name === node).mesh].primitives;
    for (const [node, line] of [["Lp_Stk_fw", "Lp_FwMark"], ["Lp_Stk_meme", "Lp_StkEdge"]]) for (const p of prims(node)) if (p.material === material(line)) p.material = material("Lp_StkInk");
    /** Moves the points of a part on the lid. */
    const move = (i, to) => {
      const a = json.accessors[i], at = readAccessor(glb, i);
      for (let k = 0; k < at.length; k += 3) [at[k], at[k + 2]] = to(at[k], at[k + 2]);
      glb.views[a.bufferView].set(new Uint8Array(at.buffer), a.byteOffset ?? 0);
      for (const end of [a.min, a.max]) [end[0], end[2]] = to(end[0], end[2]).map(Math.fround);
    };
    // the words plate's words as wide as the plate lets them be: they are its last part, and cannot be read otherwise
    const words = prims("Lp_Stk_meme").at(-1).attributes.POSITION, { min, max } = json.accessors[words], grow = WORDS / 1000 / (max[0] - min[0]);
    move(words, (x, z) => [x * grow, z * grow]);
    for (const { attributes } of prims("Lp_Stk_fw")) {
      const { min, max } = json.accessors[attributes.POSITION], [right, front] = [0, 2].map((k, i) => INITIALS[i] / 1000 - (min[k] + max[k]) / 2);
      move(attributes.POSITION, (x, z) => [x + right, z + front]);
    }
    const used = new Set(json.meshes.flatMap((m) => m.primitives.flatMap((p) => [...Object.values(p.attributes), p.indices])));
    dropAccessors(glb, new Set(json.accessors.map((_, i) => i).filter((i) => !used.has(i))));
    writeGlb(file, glb);
    if (o.sheet) {
      // large, then at the size they have on the shut laptop, on something as grey as the lid
      const one = (s, w) => { const [x0, y0, x1, y1] = s.box, h = (w * (y1 - y0)) / (x1 - x0), at = s.face.filter((_, i) => i % 4 === 0).map(([x, y]) => `${(((x - x0) / (x1 - x0)) * 100).toFixed(2)}% ${(((y - y0) / (y1 - y0)) * 100).toFixed(2)}%`); return `<img src="data:image/png;base64,${s.png}" style="width:${w}px;height:${h}px;clip-path:polygon(${at})">`; };
      await page.run(`(async () => { document.querySelector(".sticker")?.remove(); document.body.insertAdjacentHTML("beforeend", ${JSON.stringify(`<div class="sticker" style="inset:0;background:var(--ash);display:flex;flex-wrap:wrap;gap:30px;padding:30px;align-items:center;align-content:center;justify-content:center">${sheet.map((s) => one(s, 610)).join("")}${sheet.map((s) => one(s, 120)).join("")}${sheet.map((s) => one(s, 60)).join("")}</div>`)}); await Promise.all([...document.querySelectorAll(".sticker img")].map((i) => i.decode())); })()`);
      writeFileSync(o.sheet, await page.png());
    }
  } finally {
    await page.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] === (await import("node:url")).fileURLToPath(import.meta.url)) {
  await main();
  process.exit(0);
}
