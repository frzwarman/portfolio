#!/usr/bin/env node
// Draws the statement's last word in characters: a solid wall of them with the letters of Dx Sitrus cut out.
//
//   node tools/word-art.mjs
//
// Needs Google Chrome, as tools/capture-stills.mjs does, and hb-subset (HarfBuzz). It writes
//   src/components/home/word-art.json   the rows of characters, one block for each layout
//   src/fonts/GeistMono-ascii.ttf       the characters themselves, so they need not wait for the whole face
// and says how big each block is in the word's own em, for --word-* in src/styles/tokens.css.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openPage } from "./capture-stills.mjs";

/**
 * The blocks. In characters: how wide, the room at both sides and over and under the letters, and how tall a capital is;
 * `next` is from one row of letters to the next, `grow` how much a letter is thickened, so its hairlines stay whole.
 */
const BLOCKS = {
  wide: { text: ["PAPERWORK."], cols: 230, side: 3, air: 4, cap: 19, grow: 0.36 }, // a wide window's stage
  small: { text: ["PAPERWORK."], cols: 170, side: 2, air: 3, cap: 14, grow: 0.36 }, // a tablet's, and the layout without a stage
  fold: { text: ["PAPER", "WORK."], cols: 124, side: 2, air: 4, cap: 19, next: 23, grow: 0.4 }, // a phone's, in two rows
};
/** Typed into the wall here and there, for whoever looks closely. */
const WORDS = ["ALL WORK AND NO PLAY", "PC LOAD LETTER", "TPS REPORT", "FORM 27B/6", "IN TRIPLICATE", "LOST AGAIN", "DO NOT FOLD", "STAPLE HERE", "COFFEE STAIN", "CARBON COPY", "SIGN HERE", "LOST", "FOUND"];
const SOLID = "@";
/** What the letters' edges are drawn with: no brackets or bars, they stand out as bright stitches. */
const EDGES = " .:-=+*#%@'`^\"";
const WEIGHT = 900;

const at = (file) => fileURLToPath(new URL(`../src/${file}`, import.meta.url));
const MONO = at("fonts/GeistMono-ascii.ttf");
execFileSync("hb-subset", [at("fonts/GeistMono-latin-var.woff2"), "--face-loader=ft", `--variations=wght=${WEIGHT}`, `--text=${EDGES + SOLID + "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"}`, "--no-hinting", "--layout-features=", "--name-IDs=", "--drop-tables+=GDEF,GPOS,GSUB,STAT,cvt,fpgm,gasp,prep", "-o", MONO]);

/** Runs in the page: every cell gets the character whose own picture is the nearest to what the block shows there. */
async function draw(blocks, words, solid, edges) {
  const FINE = 12; // samples across a cell
  const CAP = 0.707; // the height of a Dx Sitrus capital, in em
  const [ADVANCE, ASCENT, DESCENT] = [0.6, 1.005, 0.295]; // Geist Mono's
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same numbers every time
  const canvas = (width, height) => Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true });
  // a little blur, twice: a character that is nearly in place counts as near
  const soft = (src, w, h) => {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 0], [0, 1]]) {
      const was = src;
      const px = (x, y) => was[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
      src = was.map((v, i) => (v + px((i % w) - dx, ((i / w) | 0) - dy) + px((i % w) + dx, ((i / w) | 0) + dy)) / 3);
    }
    return src;
  };
  const alpha = (g) => soft(Float32Array.from({ length: g.canvas.width * g.canvas.height }, ((d) => (_, i) => d[i * 4 + 3] / 255)(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data)), g.canvas.width, g.canvas.height);

  return Object.fromEntries(
    Object.entries(blocks).map(([name, { text, cols, side, air, cap, next = 0, grow }]) => {
      const measure = canvas(1, 1);
      measure.font = "1000px Sitrus";
      const em = ((cols - side * 2) * ADVANCE * 1000) / Math.max(...text.map((t) => measure.measureText(t).width)); // the word's, in the characters' own
      const line = (CAP * em) / cap; // so the capitals stand between two rows
      const rows = air + cap + next * (text.length - 1) + air;
      const [w, h] = [FINE, Math.round((FINE / ADVANCE) * line)];

      const g = canvas(cols * w, rows * h);
      g.fillRect(0, 0, cols * w, rows * h);
      g.globalCompositeOperation = "destination-out";
      g.setTransform(w / ADVANCE, 0, 0, h / line, 0, 0);
      Object.assign(g, { font: `${em}px Sitrus`, textAlign: "center", lineJoin: "round", lineWidth: grow * 2 * ADVANCE });
      text.forEach((t, i) => ["fillText", "strokeText"].forEach((put) => g[put](t, (cols * ADVANCE) / 2, (air + cap + i * next) * line)));
      const wall = alpha(g);

      const glyphs = Array.from(new Set(edges + solid), (sign) => {
        const c = canvas(w * 3, h * 3);
        c.font = `${w / ADVANCE}px Mono`;
        c.fillText(sign, w, h * 1.5 + ((ASCENT - DESCENT) / 2) * (w / ADVANCE)); // a line box centres the two
        const all = alpha(c);
        return { sign, ink: Float32Array.from({ length: w * h }, (_, i) => all[(((i / w) | 0) + h) * w * 3 + (i % w) + w]) };
      });
      const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
      const full = mean(glyphs.find(({ sign }) => sign === solid).ink);

      const block = Array.from({ length: rows }, (_, y) =>
        Array.from({ length: cols }, (_, x) => {
          const cell = Float32Array.from({ length: w * h }, (_, i) => wall[(y * h + ((i / w) | 0)) * cols * w + x * w + (i % w)] * full);
          if (mean(cell) > full * 0.93) return solid;
          if (mean(cell) < full * 0.06) return " ";
          const far = ({ ink }) => ink.reduce((s, v, i) => s + (v - cell[i]) ** 2, 0);
          return glyphs.reduce((a, b) => (far(b) < far(a) ? b : a)).sign;
        }),
      );
      // each word as far from the others as sixty tries can put it
      const put = [];
      for (const word of words) {
        let best;
        for (let i = 0; i < 60; i++) {
          const [x, y] = [1 + Math.floor(random() * (cols - word.length - 1)), Math.floor(random() * rows)];
          if (block[y].slice(x - 1, x + word.length + 1).some((sign) => sign !== solid)) continue;
          const room = Math.min(1e9, ...put.map((q) => Math.hypot(Math.max(0, q.x - x - word.length, x - q.x - q.word.length) * ADVANCE, (q.y - y) * line * 2)));
          if (!best || room > best.room) best = { x, y, word, room };
        }
        if (!best || best.room < 4) continue;
        put.push(best);
        block[best.y].splice(best.x, word.length, ...word);
      }
      return [name, { rows: block.map((row) => row.join("")), size: [(cols * ADVANCE) / em, (rows * line) / em], line, words: put.length }];
    }),
  );
}

const page = await openPage("about:blank", { width: 800, height: 600 });
try {
  const face = (name, file, type) => `new FontFace("${name}", "url(data:font/${type};base64,${readFileSync(file).toString("base64")})").load().then((f) => document.fonts.add(f))`;
  await page.run(`Promise.all([${face("Sitrus", at("fonts/DxSitrus-Expanded.otf"), "otf")}, ${face("Mono", MONO, "ttf")}]).then(() => 1)`);
  const drawn = await page.run(`(${draw})(${[BLOCKS, WORDS, SOLID, EDGES].map((v) => JSON.stringify(v))})`);
  writeFileSync(at("components/home/word-art.json"), `${JSON.stringify(Object.fromEntries(Object.entries(drawn).map(([name, { rows }]) => [name, rows])), null, 1)}\n`);
  for (const [name, { rows, size, line, words }] of Object.entries(drawn)) console.log(`${name}: ${rows[0].length} x ${rows.length} characters, ${size.map((v) => v.toFixed(3)).join(" x ")} em, a row is ${line.toFixed(3)} of the characters' size, ${words} words`);
} finally {
  await page.close();
}
process.exit(0);
