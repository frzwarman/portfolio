"use client";

import { useEffect, useRef } from "react";
import { BEATS, LENGTH } from "@/laptop/beats";
import { onFilm, type Frame } from "@/laptop/film";
import { sharpest } from "@/laptop/stage";
import { arrived, blown, KEY, night, opened, shock, star, textAt, turned, walled, WORLDS, type World } from "@/laptop/worlds";
import { HOME, LAND, LEAN, SUN } from "./globe";
import styles from "./HeroLiquid.module.css";
import { BLADES } from "./Worlds";

const SIM = 128; // velocity grid (short side)
const DYE = 256; // ink grid (short side): the character grid reads it a few times per cell, so it needs little detail
const PRESSURE_STEPS = 8;
const IDLE = 3000; // ms after the last stir: the ink has thinned below the lightest glyph by then, and what it pushed is back
const COAST = 4500; // ms the characters go on moving once the film stands still, slower and slower: under five seconds
const PICTURES = 12; // a second, while they do: character animation goes in steps
const LINES = 32; // the most boxes of words that the characters keep clear of: a card with more lines gets one round them all
const WEIGHTS = [200, 400, 700, 900]; // the atlas has a row of each: a shape is shaded by the weight of its letters
const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");

/** What can lie behind the laptop, in the film's order; each opens over the one before. */
const GROUNDS = ["page", ...WORLDS, "night"] as const;
type Ground = (typeof GROUNDS)[number];
type Look = {
  /** The token of its one flat ink. */
  ink: string;
  /** What the cursor draws on it, from the blank to the densest. */
  ramp: string;
  /** What its shape is set in. */
  word?: string;
};
const LOOKS: Record<Ground, Look> = {
  page: { ink: "--bone", ramp: " .:-=+*#%@", word: "PAPERWORK." }, // the word the statement sees replaced: a wall of it, and the burst that tears through
  forma: { ink: "--bone", ramp: " .':iHA", word: "HADIR." }, // the rest of the hall in the dark: "present", which is what a guest book says
  takar: { ink: "--bone", ramp: " .':~*%", word: "LUNCH." }, // steam off the lunch box
  arus: { ink: "--name-arus", ramp: " .-~=+$", word: "_.-~'\"" }, // the water: a wave from its trough to its crest
  atlas: { ink: "--bone", ramp: " .:-+*oO@", word: "ESCAPE." }, // the Earth: land in letters, and the sea in dots
  night: { ink: "--screen-soft", ramp: " .'+*" }, // stars
};

/** The grounds on show at v: the one that lies there, and the one that is opening over it, until it covers the stage. */
export function groundsAt(v: number): [under: Ground, over: Ground | null] {
  const open = [1, ...WORLDS.map((w) => opened(w, v)), night(v)];
  const top = open.findLastIndex((o) => o > 0);
  return open[top] < 1 ? [GROUNDS[top - 1], GROUNDS[top]] : [GROUNDS[top], null];
}

/** Share of a quantity left after dt seconds, given the share left after one second: frame-rate independent decay. */
export const keep = (perSecond: number, dt: number) => Math.pow(perSecond, dt);

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const SHARDS = 46; // the blades, and splinters at chance angles between them

/**
 * The burst as the film has it: eight numbers a shard, in halves of the burst's box. Its direction (2), how far out it
 * starts and how long it is; half its width at the root, where it is folded, 1 for a blade and 0 for a splinter, and a spare.
 */
export function shards(gone: number, time: number): number[] {
  return Array.from({ length: SHARDS }, (_, j) => {
    const [angle, long, half, fold] = BLADES[j] ?? [((j * 2.4 + 0.7 * hash(j)) * 180) / Math.PI, 0.55 + 0.8 * hash(j + 3) ** 2, 0.012 + 0.022 * hash(j + 7), 1];
    const a = (angle * Math.PI) / 180;
    return [Math.cos(a), Math.sin(a), gone * (1.4 + 0.9 * hash(j + 5)), long * (1 + 0.05 * Math.sin(time * 1.7 + j * 2.4)), half, fold, Number(j < BLADES.length), 0];
  }).flat();
}

/**
 * The shock: strips of the word out of a shredder, whole cells, thrown out in two rings that fall apart on the way.
 * One byte for each cell of the grid, from the lower left: 0 for none, 255 for a filled strip, less for a plain one.
 */
export function strips(cols: number, rows: number, front: number, gone: number, place: { mid: number[]; cell: number[]; burstHalf: number[]; u: number }): Uint8Array {
  const map = new Uint8Array(cols * rows);
  if (front <= 0) return map;
  for (let i = 0; i < 72; i++) {
    const far = (front * 2.3 + gone - (i < 36 ? 0 : 1.08)) * (0.86 + 0.36 * hash(i + 20) ** 1.5);
    if (far < 0.1) continue;
    const a = ((i + hash(i)) / 36) * Math.PI * 2;
    const [w, h] = [Math.floor(1 + 7 * hash(i + 40) ** 1.6), hash(i + 60) > 0.85 ? 2 : 1];
    const [x, y] = [Math.cos(a), Math.sin(a)].map((d, k) => Math.floor((place.mid[k] + d * far * place.burstHalf[k] * place.u) / place.cell[k] - [w, h][k] / 2));
    for (let row = Math.max(0, y); row < Math.min(rows, y + h); row++) map.fill(hash(i + 80) > 0.3 ? 255 : 155, row * cols + Math.min(cols, Math.max(0, x)), row * cols + Math.min(cols, Math.max(0, x + w)));
  }
  return map;
}

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv, vL, vR, vT, vB;
out vec4 o;
`;
const VERT = `#version 300 es
precision highp float;
in vec2 aPos;
uniform vec2 texel;
out vec2 vUv, vL, vR, vT, vB;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vL = vUv - vec2(texel.x, 0.0); vR = vUv + vec2(texel.x, 0.0);
  vT = vUv + vec2(0.0, texel.y); vB = vUv - vec2(0.0, texel.y);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;
/** The cursor's ink: a stable-fluids solver. The ink's red is how much there is; green and blue say how far the ground under it has been pushed. */
const FLUID = {
  splat: `uniform sampler2D uTarget; uniform float aspect, radius; uniform vec3 color; uniform vec2 point;
void main() { vec2 p = vUv - point; p.x *= aspect; o = vec4(texture(uTarget, vUv).xyz + exp(-dot(p, p) / radius) * color, 1.0); }`,
  advect: `uniform sampler2D uVelocity; uniform vec2 texel; uniform float dt, fade;
void main() { o = fade * texture(uVelocity, vUv - dt * texture(uVelocity, vUv).xy * texel); }`,
  carry: `uniform sampler2D uVelocity, uDye; uniform vec2 texel; uniform float dt, fade, heal;
void main() { vec2 back = dt * texture(uVelocity, vUv).xy * texel; vec3 was = texture(uDye, vUv - back).xyz; o = vec4(fade * was.x, heal * (was.yz - back), 1.0); }`,
  divergence: `uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).x, R = texture(uVelocity, vR).x, T = texture(uVelocity, vT).y, B = texture(uVelocity, vB).y;
  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) L = -C.x; if (vR.x > 1.0) R = -C.x; if (vT.y > 1.0) T = -C.y; if (vB.y < 0.0) B = -C.y;
  o = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`,
  curl: `uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).y, R = texture(uVelocity, vR).y, T = texture(uVelocity, vT).x, B = texture(uVelocity, vB).x;
  o = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`,
  vorticity: `uniform sampler2D uVelocity, uCurl; uniform float curl, dt;
void main() {
  float L = texture(uCurl, vL).x, R = texture(uCurl, vR).x, T = texture(uCurl, vT).x, B = texture(uCurl, vB).x, C = texture(uCurl, vUv).x;
  vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  f = f / (length(f) + 0.0001) * curl * C; f.y *= -1.0;
  o = vec4(clamp(texture(uVelocity, vUv).xy + f * dt, -1000.0, 1000.0), 0.0, 1.0);
}`,
  pressure: `uniform sampler2D uPressure, uDivergence; uniform float start;
void main() {
  float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x, T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
  o = vec4(((L + R + B + T) * start - texture(uDivergence, vUv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
  gradient: `uniform sampler2D uPressure, uVelocity;
void main() {
  float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x, T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
  o = vec4(texture(uVelocity, vUv).xy - vec2(R - L, T - B), 0.0, 1.0);
}`,
};
const FIELD = {
  // One pixel for each cell of the character grid: which glyph stands in it, how much of the ink shows, the weight, and
  // whether it is a dark letter on a filled cell. Places (q) are in Worlds.module.css's units, from the middle of the stage, y up.
  cells: `uniform sampler2D uDye, uStrips, uLand;
const int ${GROUNDS.map((ground, i) => `${ground.toUpperCase()} = ${i}`).join(", ")};
uniform int look, letters, steps, word[10], ramp[10], lines;
uniform vec2 cell, res, mid, burstHalf; uniform vec3 earth; uniform vec4 words[${LINES}], edge[16];
uniform vec4 shard[${SHARDS * 2}]; uniform vec2 spin;
uniform float u, tall, svh, time, pop, front, gone, come, crowded, sea, steam, turn, tone, pale, stars, wall, wallTone;
const float TAU = 6.2831853;
float hash(float n) { return fract(sin(n * 127.1 + 11.7) * 43758.5453); }
float hash2(vec2 p) { vec3 a = fract(p.xyx * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
// the burst at a cell's six samples: each shard is asked once for the whole cell, and only the few that are near it six times
void burst(vec2 q[6], inout float s[6]) {
  vec2 e[6], m = vec2(0.); float reach = 0.;
  for (int k = 0; k < 6; k++) { e[k] = vec2(spin.x * q[k].x + spin.y * q[k].y, spin.x * q[k].y - spin.y * q[k].x) / burstHalf / pop; m += e[k] / 6.; }
  for (int k = 0; k < 6; k++) reach = max(reach, distance(e[k], m));
  for (int i = 0; i < ${SHARDS}; i++) {
    vec4 a = shard[i * 2], b = shard[i * 2 + 1];
    float t = dot(m, a.xy) - a.z;
    if (t < -reach || t > a.w + reach || abs(a.x * m.y - a.y * m.x) > b.x * (1. - max(t - reach, 0.) / a.w) + reach) continue;
    for (int k = 0; k < 6; k++) {
      float at = (dot(e[k], a.xy) - a.z) / a.w, across = a.x * e[k].y - a.y * e[k].x, w = b.x * (1. - at);
      if (at < 0. || abs(across) >= w) continue;
      // folded along its length: a lit face and a dark one
      s[k] = max(s[k], b.z < .5 ? mix(.9, .25, at) : across > w * b.y ? mix(1.5, .5, at) : mix(.6, .14, at));
    }
  }
  float r = length(m), shock = 1.;
  vec2 past = (r * pop - front * 2.3 + vec2(.12, 1.2)) / .07; // the shock on its way through
  shock = (1. + .9 * exp(-past.x * past.x)) * (1. + .9 * exp(-past.y * past.y));
  for (int k = 0; k < 6; k++) s[k] = shock * max(s[k], 1.5 - 1.5 * smoothstep(.2, .27, length(e[k]) + gone * 2.));
}
// how high the water stands in this cell, 0 for none: rows of waves under a level line, longer and further apart towards the eye
float water(vec2 at) {
  float n = floor((mid.y - sea * u) / cell.y - at.y - .5);
  for (float k = 0.; k < 15. * come; k++) if (k + floor(k * k / 9.) == n) {
    float len = 9. + 2.5 * k, way = mod(k, 2.) * 2. - 1.; // one row runs against the next
    float x = at.x + floor(way * (svh * (1. + .178082 * k) + time * (2. + .4 * k))) + floor(hash(k) * 90.);
    return noise(vec2(x / len * .8 + k * 3., k * 5.)) < .3 ? 0. : .01 + .99 * (.5 + .5 * sin(x / len * TAU));
  }
  return 0.;
}
float crowd(vec2 q) { // the back of the hall in the dark, lit from the stage: big heads and shoulders, and in the gaps the smaller ones of the row before them; they come in one by one
  q = (q - vec2(0., crowded)) / (tall > .5 ? 2.6 : 1.22);
  for (float k = 0.; k < 2.; k++) {
    float i = floor(q.x / 16.5 + .5 * k), n = i * 7.3 + k * 31., late = clamp(come * 1.7 - hash(n) * .7, 0., 1.);
    vec2 e = (q - vec2((i + .5 - .5 * k) * 16.5 + 1.2 * (hash(n + 3.) - .5), 2.6 * k - 20. * (1. - late) - 1.4 * hash(n + 9.) - .25 * sin(time * 1.6 + svh * .0665362 + n))) / (1. - .36 * k);
    vec2 chest = e + vec2(0., 13.2);
    float head = length(e / vec2(3.5, 4.3)), body = min(length(chest / vec2(7.9, 7.6)), length((e + vec2(0., 5.)) / vec2(1.7, 2.6)));
    if (min(head, body) < 1.) return mix(.4 + .5 * smoothstep(-.5, .9, head < 1. ? dot(e, vec2(-.23, .1)) : dot(chest, vec2(-.1, .07))), .24, k);
    if (head < 1.24 || body < 1.12) return 0.; // their outline, dark on who is behind
  }
  return 0.;
}
float vapour(vec2 q) { // thick plumes that waver as they climb, and wash out
  float ink = 0., big = tall > .5 ? 1.5 : 1., n = tall > .5 ? 3. : 4., h = (q.y - steam) / (tall > .5 ? 44. : 24.);
  if (h < 0. || h > 1.05 * come) return 0.;
  for (float k = 0.; k < n; k++) {
    float climb = h * 8. - svh * .0665362 - time * 1.1 + k * 2.4;
    float x = q.x - mix(-9., 49., (k + .5 + .5 * (hash(k) - .5)) / n) - big * (sin(climb) * (.7 + 2. * h) + sin(climb * .43 + k) * 3. * h);
    float across = abs(x) / (big * (1.6 + 1.2 * hash(k + 2.) + 2.5 * h) * (.45 + 1.1 * noise(vec2(climb * .9, k * 9.))));
    if (across < 1.) ink = max(ink, (1.05 - .9 * h) * (1. - .5 * across * across));
  }
  return ink;
}
float day = 0.; // the light on the Earth in this cell, 0 off it
float ground(vec2 q) { // its land, as globe.ts has it, brighter towards the sun
  vec2 p = (q - earth.xy) / earth.z; float r = dot(p, p);
  if (r >= 1.) return 0.;
  vec3 n = vec3(p, sqrt(1. - r));
  float east = n.x * ${Math.cos(LEAN).toFixed(4)} + n.y * ${Math.sin(LEAN).toFixed(4)}, north = n.y * ${Math.cos(LEAN).toFixed(4)} - n.x * ${Math.sin(LEAN).toFixed(4)};
  day = max(0., dot(n, vec3(${SUN.join(", ")})));
  return step(.5, texture(uLand, vec2(atan(east, n.z) / TAU + .5 + turn, .5 - asin(north) / TAU * 2.)).r) * 1.05 * smoothstep(0., .7, day);
}

void main() {
  vec2 at = floor(gl_FragCoord.xy), here = (at + .5) * cell;
  float clear = 1.;
  for (int i = 0; i < lines; i++) { // small text keeps its ground clear, and a few cells round it
    vec2 off = max(words[i].xy - here, here - words[i].zw);
    clear = min(clear, smoothstep(1., look == ATLAS ? 2.5 : 4., max(off.x, off.y) / cell.y));
  }
  vec3 ink = texture(uDye, here / res).xyz;
  vec2 from = at + floor(ink.yz * res / cell + .5); // the cell whose content the cursor has pushed here

  float s[6] = float[6](0., 0., 0., 0., 0., 0.), sum = 0., low = 9., top = 0., torn[6]; vec2 q[6];
  for (int i = 0; i < 6; i++) { // two samples across, three down: enough to tell a slash from a corner
    vec2 p = (at + vec2((float(i % 2) + .5) / 2., 1. - (float(i / 2) + .5) / 3.)) * cell;
    vec3 wet = texture(uDye, p / res).xyz; // the cursor pushes a shape about, and where it has gone deepest the shape is torn open
    q[i] = (p + wet.yz * res - mid) / u; torn[i] = clear * (1. - smoothstep(.12, .4, wet.x));
  }
  if (look == PAGE && pop > 0.) burst(q, s);
  for (int i = 0; i < 6; i++) {
    s[i] = torn[i] * (look == PAGE ? s[i] : look == FORMA ? crowd(q[i]) : look == TAKAR ? vapour(q[i]) : look == ATLAS ? ground(q[i]) : 0.);
    sum += s[i] / 6.; low = min(low, s[i]); top = max(top, s[i]);
  }
  if (look == PAGE && sum < .6) {
    float strip = texelFetch(uStrips, ivec2(from), 0).r;
    if (strip > 0.) { sum = strip * 1.3; low = 1.; }
  }

  int glyph = 0, weight = 1; float shows = tone, dark = 0.;
  if (wall > 0. && sum <= 0.) { // the wall of the word, where the burst has not been
    vec2 e = (here - mid) / u / burstHalf;
    float mist = noise(vec2(at.x / 30. + time * .15, at.y / 11. - time * .08 + svh * .0332681)), scrap = noise(at / vec2(5., 1.6));
    float up = smoothstep(0., .22, wall * 1.22 - here.y / res.y); // it rises from the foot, faint at its upper edge
    float whole = smoothstep(0., .3, length(e) + .5 * scrap - pop * .55 - gone * 2.6) * (1. - gone);
    float d = clear * up * whole * (1. - smoothstep(.12, .4, ink.x));
    if (d > .04) { sum = .22; low = 1.; shows = wallTone * d * mix(.2, 1.15, mist) * mix(1.2, .8, here.y / res.y); }
  }
  if (sum > 0. && low > 0.) { // all of the cell is covered: a letter, as heavy as the shape is bright here
    glyph = word[int(mod(from.x + floor(hash(at.y) * 10.), float(letters)))];
    sum += (hash2(at) - .5) * .16;
    weight = sum > .7 ? 3 : sum > .48 ? 2 : sum > .3 ? 1 : 0;
    shows *= sum > .48 ? 1. : sum > .3 ? .7 : .45;
    if (sum < .14) glyph = 14; // a dot
    if (look == PAGE && sum > .92) dark = 1.;
  } else if (sum > 0.) { // an edge: the glyph whose own ink lies most like it, for the way its six places are covered
    int covered = 0;
    for (int k = 0; k < 6; k++) if (s[k] > .001) covered |= 1 << k;
    glyph = int(edge[covered >> 2][covered & 3]); weight = top > .6 || look == PAGE ? 3 : 1; shows *= top > .5 ? 1. : .55;
  } else if (look == ARUS) {
    float h = water(from) * step(.5, clear);
    if (h > 0.) glyph = word[int(h * float(letters) * .999)];
  } else if (look == ATLAS) { // the sea
    float d = torn[0] * smoothstep(0., .6, day);
    if (d > .02) { glyph = 14; shows *= .8 * d; }
  }
  if (glyph == 0) { // nothing stands here but what the cursor has drawn; at night it lights more stars
    float d = clear * (1. - exp(-3. * ink.x)), h = hash2(at);
    if (look == NIGHT) d = clear * step(1. - stars - .3 * d, h) * (.3 + .69 * fract(h * 917.));
    glyph = ramp[min(steps - 1, int(d * float(steps)))]; weight = 1; shows = look == NIGHT ? 1. : pale;
  }
  o = vec4(float(glyph) / 255., shows, float(weight) / 255., dark);
}`,
  // the glyphs themselves. The ground that opens over another is cut to the pixel as its poster is: a box with round corners, or the night's circle
  show: `uniform sampler2D uAtlas, uUnder, uOver; uniform vec2 cell; uniform vec4 opening; uniform float corner; uniform vec3 inkUnder, inkOver;
void main() {
  ivec2 size = ivec2(cell), p = ivec2(gl_FragCoord.xy), at = p / size, px = p - at * size;
  bool over = length(max(abs(gl_FragCoord.xy - opening.xy) - opening.zw + corner, 0.)) <= corner;
  vec4 c = over ? texelFetch(uOver, at, 0) : texelFetch(uUnder, at, 0);
  float a = texelFetch(uAtlas, ivec2(int(c.r * 255. + .5) * size.x + px.x, (int(c.b * 255. + .5) + 1) * size.y - 1 - px.y), 0).a;
  a = c.g * (c.a > .5 ? 1. - a : a);
  o = vec4((over ? inkOver : inkUnder) * a, a);
}`,
};

/**
 * The Earth at v, in the posters' units from the middle of the stage: its middle, y up, and its radius; and the meridian in
 * its middle, in whole turns. The world opens on its horizon, and from there it falls away to its place behind the machine.
 * It turns under a plane that flies west: half way through the hold Jakarta is in the middle.
 */
export function earthAt(v: number, [x, y, r]: number[]) {
  const left = 1 - opened("atlas", v);
  const far = r * (1 + 2 * left);
  return {
    earth: [x * (1 - left), (y + r) * (1 - left) + 5 * left - far, far],
    turn: HOME + ((BEATS.atlas + BEATS["atlas.hold"]) / 2 - v) * LENGTH * 0.0012 + 0.35 * left,
  };
}

/** How far the Earth has come in over the ground of Atlas's words once they are gone (textAt), in lines of characters: one for each hundredth of a screen. */
export const risen = (v: number) => Math.max(0, v - BEATS["atlas.hold"] - (BEATS.takeoff - BEATS["atlas.hold"]) * 0.3) * LENGTH;

type Pass = keyof typeof FLUID | keyof typeof FIELD;
type Values = Record<string, number | number[] | WebGLTexture>;
type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
type Pair = { read: Target; write: Target };
const NOWHERE = [[-1e5, -1e5, -1e5, -1e5]];
const codes = (text = " ") => Array.from(text, (x) => x.charCodeAt(0) - 32);

/** Draws the field on c for as long as show(true) stands. Null where the browser cannot: the posters keep their still ones. */
function mountField(c: HTMLCanvasElement, pin: HTMLElement) {
  const gl = c.getContext("webgl2", { alpha: true, premultipliedAlpha: true, depth: false, stencil: false, antialias: false });
  if (!gl) return null;
  const box = c.parentElement!;
  // ponytail: asked once; a mouse plugged in later stirs nothing until the next visit
  const fluid = matchMedia("(pointer: fine)").matches && gl.getExtension("EXT_color_buffer_float") !== null;

  // ---- GL plumbing (init runs again after a lost context comes back) -----------------------------------------------
  let programs: Partial<Record<Pass, { program: WebGLProgram; put: Record<string, (x: number[]) => void> }>>;
  let atlas: WebGLTexture, map: WebGLTexture, torn: WebGLTexture, dry: Target;
  let grid: Target[] = [];
  let vel: Pair | undefined, dye: Pair, prs: Pair, div: Target, crl: Target;
  const texture = () => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    return tex;
  };
  const target = (w: number, h: number, float: boolean): Target => {
    const tex = texture();
    if (float) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const t = { tex, fbo: gl.createFramebuffer()!, w, h };
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    wipe(t);
    return t;
  };
  const drop = (...all: Target[]) => all.forEach((t) => (gl.deleteTexture(t.tex), gl.deleteFramebuffer(t.fbo)));
  const wipe = (t: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t && t.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };
  const init = () => {
    if (fluid) gl.getExtension("EXT_color_buffer_float"); // again, after a loss
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const vert = shader(gl.VERTEX_SHADER, VERT);
    const build = (frag: string) => {
      const program = gl.createProgram()!;
      gl.attachShader(program, vert);
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, HEAD + frag));
      gl.bindAttribLocation(program, 0, "aPos");
      gl.linkProgram(program);
      return program;
    };
    // all of them first, then the questions: the driver builds them side by side
    const built = Object.entries({ ...FIELD, ...(fluid && FLUID) }).map(([name, frag]) => [name, build(frag)] as const);
    programs = Object.fromEntries(
      built.map(([name, program]) => {
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? name);
        const put: Record<string, (x: number[]) => void> = {};
        for (let i = 0, n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i < n; i++) {
          const { name: key, type } = gl.getActiveUniform(program, i)!;
          const at = gl.getUniformLocation(program, key);
          const set = type === gl.FLOAT ? "uniform1fv" : type === gl.FLOAT_VEC2 ? "uniform2fv" : type === gl.FLOAT_VEC3 ? "uniform3fv" : type === gl.FLOAT_VEC4 ? "uniform4fv" : "uniform1iv";
          put[key.replace("[0]", "")] = (x) => gl[set](at, x);
        }
        return [name, { program, put }];
      }),
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
    atlas = texture();
    torn = texture();
    map = texture(); // smooth between two places, so a coast is no staircase, and round the Earth without an end
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, LAND.cols, LAND.rows, 0, gl.RED, gl.UNSIGNED_BYTE, LAND.map);
    dry = target(1, 1, false);
    grid = [];
    vel = undefined;
    size = "";
  };
  /** One pass: this program with these numbers and pictures, onto a target or the canvas. */
  const pass = (name: Pass, to: Target | null, values: Values) => {
    const { program, put } = programs[name]!;
    gl.useProgram(program);
    let unit = 0;
    for (const key in values) {
      const x = values[key];
      if (typeof x === "number") put[key]?.([x]);
      else if (Array.isArray(x)) put[key]?.(x);
      else {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, x);
        put[key]?.([unit++]);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to && to.fbo);
    gl.viewport(0, 0, to ? to.w : c.width, to ? to.h : c.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // ---- settings from tokens, the glyph atlas and the sizes -----------------------------------------------------------
  let size = ""; // what everything below was made for
  let set: Record<"curl" | "splat" | "fade" | "drag" | "heal" | "strength" | "world", number>;
  let place: Values & Parameters<typeof strips>[4];
  let hole: (over: Ground) => { opening: number[]; corner: number };
  const inks = {} as Record<Ground, number[]>;
  const tones = {} as Record<Ground, number>;
  const read = () => {
    const { width: w, height: h } = box.getBoundingClientRect();
    const stage = box.parentElement!.getBoundingClientRect().height; // the machine is centred in this; the ground goes on under a phone's toolbar
    const dpr = Math.min(2, window.devicePixelRatio || 1, sharpest(w, h));
    const now = [w, h, stage, dpr].join();
    if (now === size) return;
    size = now;
    const cs = getComputedStyle(c);
    const num = (name: string) => parseFloat(cs.getPropertyValue(name)) || 0; // --fluid-strength: 0 switches the ink off
    set = { curl: num("--fluid-curl"), splat: num("--fluid-splat"), fade: num("--fluid-fade"), drag: num("--fluid-drag"), heal: num("--fluid-heal"), strength: num("--fluid-strength"), world: num("--fluid-strength-world") };
    c.width = Math.max(2, Math.round(w * dpr));
    c.height = Math.max(2, Math.round(h * dpr));

    // the atlas: a row for each weight, every printable character in a cell, white on clear (only alpha is read)
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const ch = Math.max(2, Math.round(num("--fluid-cell") * rem * dpr));
    const font = (weight: number) => `${weight} ${ch / 1.05}px ${cs.getPropertyValue("--f-mono").trim() || "monospace"}`;
    const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    g.font = font(400);
    const cw = Math.max(2, Math.round(g.measureText("M").width));
    for (const ground of GROUNDS) {
      // paint each token colour into a pixel and read it back: works for oklch too
      g.fillStyle = cs.getPropertyValue(LOOKS[ground].ink).trim();
      g.fillRect(0, 0, 1, 1);
      inks[ground] = Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3), (x) => x / 255);
      tones[ground] = num(`--fluid-tone-${ground}`) || 1;
    }
    g.canvas.width = cw * ASCII.length;
    g.canvas.height = ch * WEIGHTS.length;
    g.fillStyle = "#fff";
    g.textAlign = "center";
    WEIGHTS.forEach((weight, row) => {
      g.font = font(weight);
      Array.from(ASCII, (glyph, i) => {
        g.save();
        g.beginPath();
        g.rect(i * cw, row * ch, cw, ch); // a glyph keeps out of its neighbours' cells
        g.clip();
        g.fillText(glyph, (i + 0.5) * cw, (row + 0.78) * ch);
        g.restore();
      });
    });
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas);

    // and which glyph stands best on the edge of a shape: the heaviest row's, by where in its cell its ink is, in two parts
    // across and three down, for each way that those six can be covered
    const { data } = g.getImageData(0, (WEIGHTS.length - 1) * ch, g.canvas.width, ch);
    const part = (i: number, k: number) => {
      let sum = 0;
      let n = 0;
      for (let y = Math.floor((Math.floor(k / 2) * ch) / 3); y < Math.floor(((Math.floor(k / 2) + 1) * ch) / 3); y++)
        for (let x = Math.floor(((k % 2) * cw) / 2); x < Math.floor((((k % 2) + 1) * cw) / 2); x++, n++) sum += data[(y * g.canvas.width + i * cw + x) * 4 + 3];
      return sum / n / 255;
    };
    const inked = Array.from(ASCII, (_, i) => Array.from({ length: 6 }, (_, k) => part(i, k)));
    const most = Math.max(...inked.flat());
    const edge = Array.from({ length: 64 }, (_, covered) => {
      const miss = inked.map((ink) => ink.reduce((sum, x, k) => sum + (x / most - ((covered >> k) & 1)) ** 2, 0));
      return miss.indexOf(Math.min(...miss));
    });

    // where the shapes are, in the posters' own numbers (Worlds.module.css), y up
    const u = Math.min(w, stage * num("--pic-ratio")) / 100;
    const tall = matchMedia("(aspect-ratio < 8/7)").matches;
    place = {
      edge,
      cell: [cw, ch],
      res: [c.width, c.height],
      mid: [c.width / 2, (h - stage / 2) * dpr],
      u: u * dpr,
      tall: Number(tall),
      burstHalf: [num("--star-w") / 2, num("--star-h") / 2],
      earth: [num("--atlas-earth-x"), -num("--atlas-earth-y"), num("--atlas-earth") / 2],
      crowded: num("--forma-crowd"),
      sea: num("--arus-sea"),
      steam: num("--takar-steam"),
      pale: num("--fluid-tone"),
      stars: num("--fluid-stars"),
      wallTone: num("--fluid-tone-wall"),
    };
    hole = (over) => {
      if (over === "night") {
        const r = (night(v) * num("--night-full") * Math.hypot(w, h)) / Math.SQRT2 / 100;
        const own = Math.min(w, stage * num("--night-ratio")) / 100;
        return { opening: [w / 2 + num("--night-x") * own, h - stage / 2 - num("--night-y") * own, r, r].map((x) => x * dpr), corner: r * dpr };
      }
      const k = 1 - opened(over as World, v);
      const half = (tall ? KEY.tall : KEY.wide) * 50 * u;
      const top = h - k * (stage / 2 - half * KEY.ratio);
      const foot = k * (h - stage / 2 - half * KEY.ratio);
      return { opening: [w / 2, (top + foot) / 2, w / 2 - k * (w / 2 - half), (top - foot) / 2].map((x) => x * dpr), corner: k * num("--world-key-r") * u * dpr };
    };

    drop(...grid);
    grid = [0, 1].map(() => target(Math.ceil(c.width / cw), Math.ceil(c.height / ch), false));
    if (!fluid) return;
    if (vel) drop(vel.read, vel.write, dye.read, dye.write, prs.read, prs.write, div, crl);
    const pair = (short: number): Pair => {
      const a = w / h;
      const [x, y] = a >= 1 ? [Math.round(short * a), short] : [short, Math.round(short / a)];
      return { read: target(x, y, true), write: target(x, y, true) };
    };
    vel = pair(SIM);
    prs = pair(SIM);
    ({ read: div, write: crl } = pair(SIM));
    dye = pair(DYE);
  };

  // ---- the cursor's ink ------------------------------------------------------------------------------------------------
  const swap = (pair: Pair) => ([pair.read, pair.write] = [pair.write, pair.read]);
  const splat = (x: number, y: number, dx: number, dy: number, amount: number) => {
    const stroke = { aspect: c.width / c.height, point: [x, y], radius: set.splat / 100 };
    pass("splat", vel!.write, { uTarget: vel!.read.tex, color: [dx, dy, 0], ...stroke });
    swap(vel!);
    pass("splat", dye.write, { uTarget: dye.read.tex, color: [amount, 0, 0], ...stroke });
    swap(dye);
  };
  const flow = (dt: number) => {
    const texel = [1 / vel!.read.w, 1 / vel!.read.h];
    pass("curl", crl, { texel, uVelocity: vel!.read.tex });
    pass("vorticity", vel!.write, { texel, uVelocity: vel!.read.tex, uCurl: crl.tex, curl: set.curl, dt });
    swap(vel!);
    pass("divergence", div, { texel, uVelocity: vel!.read.tex });
    for (let i = 0; i < PRESSURE_STEPS; i++) {
      pass("pressure", prs.write, { texel, uPressure: prs.read.tex, uDivergence: div.tex, start: i ? 1 : 0.8 });
      swap(prs);
    }
    pass("gradient", vel!.write, { texel, uPressure: prs.read.tex, uVelocity: vel!.read.tex });
    swap(vel!);
    pass("advect", vel!.write, { texel, uVelocity: vel!.read.tex, dt, fade: keep(set.drag, dt) });
    swap(vel!);
    pass("carry", dye.write, { texel, uVelocity: vel!.read.tex, uDye: dye.read.tex, dt, fade: keep(set.fade, dt), heal: keep(set.heal, dt) });
    swap(dye);
  };

  // ---- one picture -----------------------------------------------------------------------------------------------------
  let v = 0; // the film
  let time = 0; // what moves without it, in seconds
  let wet = false; // there is ink on the ground
  let blank = true; // nothing is on the canvas
  /** The ground a step's small text keeps clear: a box round it, out to the side of the stage it stands at, in the canvas's own pixels from its lower left. The docks do not move, so it is read once. */
  const words = new Map<string, number[][]>();
  const wordsOf = (step: string) => {
    let at = words.get(step);
    if (at) return at;
    const lines = Array.from(pin.querySelectorAll(`[data-step="${step}"] :is(h3, p, ol, summary)`)).filter((el) => el.checkVisibility?.() ?? true);
    // asked for while the words are still to come: put for a moment where they will show (LaptopHero.module.css)
    const dock = lines[0]?.closest<HTMLElement>("[data-step] > div");
    if (dock) Object.assign(dock.style, { transition: "none", position: "fixed", marginTop: "0" });
    const range = document.createRange();
    /** An element's text, line by line, without what is only there to be heard. */
    const each = (node: Node): DOMRect[] => {
      if (node instanceof Element) return node.getBoundingClientRect().width > 1 ? Array.from(node.childNodes).flatMap(each) : [];
      range.selectNode(node);
      return Array.from(range.getClientRects());
    };
    const own = step === "atlas"; // its Earth comes up close beside the words: every line has its own box, open to the left and upwards
    const boxes = (own ? lines.flatMap(each) : lines.map((el) => el.getBoundingClientRect())).filter((r) => r.width > 1);
    if (dock) Object.assign(dock.style, { transition: "", position: "", marginTop: "" });
    at = NOWHERE;
    if (boxes.length) {
      const all = box.getBoundingClientRect();
      const k = c.width / all.width;
      const left = (Math.min(...boxes.map((r) => r.left)) - all.left) * k;
      const right = (Math.max(...boxes.map((r) => r.right)) - all.left) * k;
      const atLeft = left < c.width - right;
      at = own && boxes.length <= LINES
        ? boxes.map((r) => [-1e5, (all.bottom - r.bottom) * k, (r.right - all.left) * k, 1e5])
        : [[atLeft ? -1e5 : left, (all.bottom - Math.max(...boxes.map((r) => r.bottom))) * k, atLeft ? right : 1e5, (all.bottom - Math.min(...boxes.map((r) => r.top))) * k]];
    }
    words.set(step, at);
    return at;
  };
  const cells = (ground: Ground, to: Target) => {
    const { word, ramp } = LOOKS[ground];
    const gone = blown(v);
    if (ground === "page") {
      gl.bindTexture(gl.TEXTURE_2D, torn);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, to.w, to.h, 0, gl.RED, gl.UNSIGNED_BYTE, strips(to.w, to.h, shock(v), gone, place));
    }
    const world = ground === "page" || ground === "night" ? null : ground;
    const come = world ? 1 - (1 - arrived(world, v)) ** 3 : 1;
    // the Earth is where Atlas's words are not: whole before they come, and when they are gone it comes up from the lower right
    const free = ground === "page" ? (textAt(v) === "intro" && walled(v) <= 0 ? wordsOf("intro") : NOWHERE) : ground === "atlas" && v < BEATS.atlas && textAt(v) !== ground ? NOWHERE : wordsOf(world ?? "outro");
    const rise = ground === "atlas" ? risen(v) * place.cell[1] : 0;
    pass("cells", to, {
      ...place,
      uDye: wet ? dye.read.tex : dry.tex, uStrips: torn, uLand: map, ...(ground === "page" && { shard: shards(gone, time) }),
      look: GROUNDS.indexOf(ground), word: codes(word), letters: word?.length ?? 1, ramp: codes(ramp), steps: ramp.length,
      svh: v * LENGTH, time, pop: star(v), spin: [Math.cos(turned(v)), Math.sin(turned(v))], front: shock(v), come, gone,
      ...(ground === "atlas" && earthAt(v, place.earth as number[])),
      wall: ground === "page" ? walled(v) : 0,
      tone: tones[ground], words: free.flatMap(([l, b, r, t]) => [l, b + rise, r - rise, t]), lines: free.length,
    });
  };
  const draw = () => {
    const [under, over] = groundsAt(v);
    if (under === "page" && !over && !wet && walled(v) <= 0) {
      if (!blank) wipe(null); // the first screens: nothing stands on the page before the machine starts
      return void (blank = true);
    }
    blank = false;
    cells(under, grid[0]);
    if (over) cells(over, grid[1]);
    pass("show", null, {
      uAtlas: atlas, uUnder: grid[0].tex, uOver: grid[1].tex, cell: place.cell, inkUnder: inks[under], inkOver: inks[over ?? under],
      ...(over ? hole(over) : { opening: NOWHERE[0], corner: 0 }),
    });
  };

  // ---- the film, the loop and the cursor -------------------------------------------------------------------------------
  let on = false;
  let lost = false;
  let onScreen = true;
  let covered = false; // the film is over: the next section lies on the stage
  let raf = 0;
  let last = 0; // the last tick
  let drawn = ""; // what the canvas shows
  let told = -1e5; // when the film last had a new picture
  let stirred = -1e5;
  let pointer: [x: number, y: number] | null = null;

  const tick = (now: number) => {
    const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
    last = now;
    time += dt * Math.max(0, 1 - (now - told) / COAST) ** 2;
    if (wet && now - stirred > IDLE) {
      wet = false;
      [vel!.read, dye.read, prs.read].forEach(wipe);
      drawn = "";
    }
    const next = `${v} ${Math.floor(time * PICTURES)}`;
    if (!wet && next === drawn) return;
    drawn = next;
    if (wet) flow(dt);
    draw();
  };
  const loop = (now: number) => {
    raf = 0;
    if (now - told > 50) tick(now); // while the film runs it draws in the film's own frames
    kick();
  };
  const kick = () => {
    const now = performance.now();
    if (!raf && on && !lost && onScreen && !covered && (wet || now - told < COAST)) raf = requestAnimationFrame(loop);
  };
  // drawn at once, not a frame later: the characters are cut where the opening world's poster is
  const film = (frame: Frame) => {
    covered = frame.p >= 1;
    if (frame.v === v && drawn) return;
    v = frame.v;
    told = performance.now();
    if (on && !lost && onScreen) tick(told);
    kick();
  };
  const move = (e: PointerEvent) => {
    const at = box.getBoundingClientRect();
    const [x, y] = [e.clientX - at.left, e.clientY - at.top];
    const [dx, dy] = pointer ? [x - pointer[0], y - pointer[1]] : [0, 0];
    pointer = [x, y];
    if (!on || lost || covered || !onScreen || !(dx || dy)) return;
    splat(x / at.width, 1 - y / at.height, dx * 5, -dy * 5, walled(v) > 0 ? set.world : set.strength); // faint on the bare page, deep in a shape
    stirred = performance.now();
    wet = true;
    kick();
  };
  const leave = () => void (pointer = null);
  const reset = () => {
    words.clear();
    drawn = "";
  };
  const fold = () => {
    reset(); // a card's facts opened or shut on a phone: its words take more room, or less
    tick(performance.now());
  };

  const lose = (e: Event) => {
    e.preventDefault();
    lost = true;
    show(on);
  };
  const restore = () => {
    try {
      init();
      lost = false;
      show(on);
    } catch {
      // it will not build again: the still ones stay
    }
  };
  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((es) => {
          onScreen = es[es.length - 1].isIntersecting;
          if (onScreen && on && !lost) tick(performance.now());
          kick();
        })
      : null;

  const show = (next: boolean) => {
    on = next;
    const live = on && !lost;
    c.hidden = !live;
    pin.toggleAttribute("data-field", live); // the posters' still shapes and the flat star go (Worlds.module.css)
    if (!live) return;
    read();
    reset();
    blank = false;
    if (onScreen) tick(performance.now());
    kick();
  };
  try {
    init();
  } catch {
    return null; // a shader the driver will not build
  }
  const offFilm = onFilm(film);
  if (fluid) {
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
  }
  pin.addEventListener("toggle", fold, true);
  c.addEventListener("webglcontextlost", lose);
  c.addEventListener("webglcontextrestored", restore);
  io?.observe(pin);
  return {
    show,
    end() {
      on = false;
      cancelAnimationFrame(raf);
      offFilm();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      pin.removeEventListener("toggle", fold, true);
      c.removeEventListener("webglcontextlost", lose);
      c.removeEventListener("webglcontextrestored", restore);
      io?.disconnect();
      pin.removeAttribute("data-field");
    },
  };
}

/**
 * What stands behind the laptop is drawn in characters, on a grid that never moves while the shapes go through it: the
 * wall of the replaced word and the burst that tears it as the machine comes apart, then each world's own (LOOKS). One small pass picks a glyph for every cell of the
 * grid, a second one draws them all. The film moves them; once it stands still they come to rest within five seconds.
 * With a mouse a small GPU fluid lies over them: it leaves characters where it goes, and pushes the shapes' about.
 * Only in the pinned layouts with motion allowed; elsewhere, and without WebGL2, the posters keep their still ones.
 * Settings come from tokens (--fluid-*).
 */
export function HeroLiquid() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    const pin = c?.closest<HTMLElement>("[data-laptop-pin]");
    if (!c || !pin || typeof matchMedia !== "function") return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let field: ReturnType<typeof mountField> | undefined;
    let ready = false;
    const sync = () => {
      if (!ready) return;
      const on = !calm.matches && getComputedStyle(pin).getPropertyValue("--worlds").trim() === "block"; // where the posters show
      if (on && field === undefined) field = mountField(c, pin); // no GL context before there is something to draw
      field?.show(on);
    };
    let gone = false;
    const start = () => {
      ready = !gone;
      sync();
    };
    window.addEventListener("resize", sync);
    calm.addEventListener?.("change", sync);
    // the atlas is drawn in the site's mono face, so wait for it
    (document.fonts?.load(`1em ${getComputedStyle(c).getPropertyValue("--f-mono")}`) ?? Promise.resolve()).then(start, start);
    return () => {
      gone = true;
      ready = false;
      window.removeEventListener("resize", sync);
      calm.removeEventListener?.("change", sync);
      field?.end();
    };
  }, []);

  return (
    <div className={styles.field} aria-hidden="true">
      <canvas ref={canvas} className={styles.ink} hidden />
    </div>
  );
}
