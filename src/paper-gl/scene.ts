/**
 * The laptop's renderer: a model from glb.ts posed by a show file from show.ts, drawn with raw
 * WebGL2 and lit by the studio's lighting atlas (public/models/mbp13-env.png) and one key light that casts shadows.
 * Framework-free: the caller owns layout, the device pixel ratio and the frame loop; the scene never reads the DOM.
 *
 * Draw calls stay few however many primitives the file has: at load every primitive goes into one vertex buffer, in
 * batches of one (texture pair, alpha pass, culling), with a node index and a material index on each vertex. A batch is
 * one draw, and the shadow map, which needs no textures, takes all the solid ones in a single draw. The vertex shader
 * reads the node's world matrix from a float texture (4 RGBA32F texels per node, one row per node, so worldMatrices'
 * output uploads as it is), refreshed once per frame. Material factors live in a second small float texture rather than on every vertex: a few dozen materials of 4 texels each,
 * written once, keep the vertices lean and let one draw cover many materials.
 *
 * Shading, in linear light: base colour x texture, metallic-roughness factors, emissive x texture,
 * COLOR_0.r as ambient occlusion (baked by tools/bake-ao.mjs); image-based light from the atlas (specular from
 * the two nearest blurred levels, diffuse from the last), a roughness-aware Schlick fresnel and Karis's analytic
 * environment BRDF; the key light's diffuse part and its highlight (GGX); a clearcoat layer where the material has one (the
 * display glass, and the stickers' vinyl); then exposure, a neutral tone curve and the sRGB encode, written premultiplied on
 * a transparent canvas. A window (a lit picture) mirrors nothing and nothing shades it: the page lays the app's recording
 * over it in the same place, and that has no sheen. When the camera orbits
 * (look), the atlas turns the other way by ENV_TURN, so highlights slide across the lid and deck.
 *
 * Shadows: one depth map seen from the key light, fitted every frame to the parts in the picture (fitSun) and drawn first. A
 * fragment asks it how far off its shadow's caster is and softens the edge to match: crisp where a cap stands on the deck,
 * wide under a part in the air. Aluminium has next to no diffuse part to lose, so a shadow also takes a share of what a
 * surface reflects (CAST). Without a depth texture the scene draws as if nothing stood in the light.
 *
 * Grounding: before the laptop, one quad on the floor under the base, a rounded box of the base's footprint
 * whose edge softens and whose ink thins as the base lifts (one more draw).
 * Depth: near and far planes hug the posed parts every frame, so the display's layers, under a millimetre apart,
 * never trade places.
 */
import { multiply, restLocals, worldMatrices, type Material, type Model } from "./glb";
import { lookAt, perspective, projectToCss } from "./math3d";
import { newCamera, sampleCamera, sampleShow, TALL_BELOW, type Show } from "./show";

/** Exposure on top of show.env.exposure, picked by eye against the path-traced stills. A calibration knob. */
export const EXPOSURE = 1.0;
/**
 * How far the specular lookup is pushed toward the roughest level. The atlas blurs the same in every direction, where a real
 * reflection stretches at a glancing angle. A calibration knob, 0 = exact; low, so that the light still sweeps over the lid
 * from dark to bright, as over metal in a dark studio.
 */
export const SPREAD = 0.12;
/** How far the environment turns against a camera orbit, as a share of the orbit's angle. A calibration knob, 0 = fixed. */
export const ENV_TURN = 1;
/** Scales every material's clearcoat. Below 1 keeps the display glass's sheen from veiling what it shows. A calibration knob. */
export const COAT = 0.3;
/** Holds back the atlas's bright panels in what metal and vinyl mirror, so a lid keeps its silver instead of going white under them. 0 = as painted. */
export const KNEE = 0.2;
/** Light the floor throws back, which the atlas has none of: without it the machine's front and the caps' skirts are as black as the page. */
export const FLOOR = 0.9;
/**
 * The key light, which moves with the camera as a lamp on its rig does, so that every shot is lit from the picture's upper left:
 * direction to it (right, up and towards the reader, as the picture has them), its colour, its strength on matt colour (diffuse) and in
 * highlights (gloss). ambient is the share of the atlas's diffuse light that stays beside it: the two together keep a cap that
 * faces the reader as bright as the page's flat colour. Much key and little ambient: hard light in a dark room.
 */
export const SUN = { dir: [-0.6, 0.5, 0.75] as const, colour: [1.04, 1, 0.93] as const, diffuse: 0.74, gloss: 0.7, ambient: 0.56 };
/**
 * Shadows. metal and matt: the share of its reflected and ambient light a surface loses in full shadow. turned: how much of that
 * a face loses that looks away from the light. near and far: an edge's half width in metres where the caster touches, and at
 * most; grow: how much it widens per metre between the two. size and taps: the map's side and samples per fragment, on a
 * computer and on a touch screen.
 */
export const CAST = { metal: 0.62, matt: 0.3, turned: 0.4, near: 0.0005, far: 0.007, grow: 0.12, size: [2048, 1024], taps: [9, 7] } as const;
/** Matt plastic: the share of the atlas it mirrors (1 = fog over dark caps), a sheen of its own colour at grazing angles, and how much stronger its highlight is, which is what shows a dark cap's shape. */
export const MATT = { mirror: 0.5, sheen: 0.25, gloss: 2.2 };
/** Blasted aluminium: how far a grain tilts the surface, how much brighter or darker one is, and the pattern's width in metres. */
export const GRAIN = { tilt: 0.03, tone: 0.05, tile: 0.009 };
/** Stickers: the gloss on the print (a clearcoat's strength and roughness), and how thick shadows take the vinyl to be, in metres. */
export const VINYL = { coat: 0.22, rough: 0.3, lift: 0.0008 };
/** The floor shadow, in model units (metres): edge softness on the floor, extra softness per metre of lift, darkest ink. */
export const SHADOW = { soft: 0.019, spread: 0.8, ink: 0.42, lift: 0.03, corner: 0.012, tall: 0.016 };
/** The shadow's colour when the caller gives none: --shade (oklch 5% 0.01 285) in sRGB. */
const SHADE: [number, number, number] = [0.001, 0.001, 0.004];
/** Depth range limits, in model units, round whatever the parts span. */
const NEAR_MIN = 0.01;
const DEPTH_PAD = 0.02;
const MAX_LEVELS = 8;

/** A part of a batch: one primitive's index range, its node and the centre of its box in mesh space. */
export type Part = { node: number; first: number; count: number; centre: [number, number, number] };
export type Batch = {
  image: number | null;
  emissiveImage: number | null;
  blend: boolean;
  doubleSided: boolean;
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  /** COLOR_0.r per vertex, 1 where the primitive has no vertex colour. */
  ao: Float32Array;
  /** Two per vertex: node index, material index. */
  ids: Uint16Array;
  index: Uint32Array;
  parts: Part[];
};

/**
 * Every primitive merged into batches that share textures, alpha pass and culling, opaque batches first.
 * Materials are collected by identity, so primitives without one share glb's default.
 * ponytail: skins are ignored (the laptop is rigid); a missing normal reads as +y.
 */
export function mergePrims(model: Model): { batches: Batch[]; materials: Material[] } {
  const materials: Material[] = [];
  const groups = new Map<string, Model["prims"]>();
  for (const p of model.prims) {
    const m = p.material;
    if (!materials.includes(m)) materials.push(m);
    const key = `${m.alphaMode === "BLEND"}|${m.image}|${m.emissiveImage}|${m.doubleSided}`;
    const g = groups.get(key);
    if (g) g.push(p);
    else groups.set(key, [p]);
  }
  const batches = Array.from(groups.values(), (prims): Batch => {
    const m = prims[0].material;
    let nv = 0;
    let ni = 0;
    for (const p of prims) {
      nv += p.position.length / 3;
      ni += p.index.length;
    }
    const b: Batch = {
      image: m.image,
      emissiveImage: m.emissiveImage,
      blend: m.alphaMode === "BLEND",
      doubleSided: m.doubleSided,
      position: new Float32Array(nv * 3),
      normal: new Float32Array(nv * 3),
      uv: new Float32Array(nv * 2),
      ao: new Float32Array(nv).fill(1),
      ids: new Uint16Array(nv * 2),
      index: new Uint32Array(ni),
      parts: [],
    };
    let v0 = 0;
    let i0 = 0;
    for (const p of prims) {
      const n = p.position.length / 3;
      b.position.set(p.position, v0 * 3);
      if (p.normal) b.normal.set(p.normal, v0 * 3);
      else for (let v = 0; v < n; v++) b.normal[(v0 + v) * 3 + 1] = 1;
      if (p.uv) b.uv.set(p.uv, v0 * 2);
      if (p.color0) for (let v = 0; v < n; v++) b.ao[v0 + v] = p.color0[v * 4];
      const mat = materials.indexOf(p.material);
      for (let v = 0; v < n; v++) {
        b.ids[(v0 + v) * 2] = p.node;
        b.ids[(v0 + v) * 2 + 1] = mat;
      }
      for (let k = 0; k < p.index.length; k++) b.index[i0 + k] = p.index[k] + v0;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < p.position.length; k++) {
        lo[k % 3] = Math.min(lo[k % 3], p.position[k]);
        hi[k % 3] = Math.max(hi[k % 3], p.position[k]);
      }
      b.parts.push({ node: p.node, first: i0, count: p.index.length, centre: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] });
      v0 += n;
      i0 += p.index.length;
    }
    return b;
  });
  batches.sort((a, b) => Number(a.blend) - Number(b.blend));
  return { batches, materials };
}

/** Texels per material in the material texture, one row per material. */
export const MATERIAL_TEXELS = 4;
const MODE = { OPAQUE: 0, MASK: 1, BLEND: 2 } as const;

/** The material texture's floats: [r g b a] [emissive r g b, metallic] [roughness, alphaCutoff, mode, clearcoat] [clearcoat roughness, 1 for a lit picture, a sticker's thickness for shadows, 0]. */
export function materialTexels(materials: readonly Material[]): Float32Array {
  const out = new Float32Array(materials.length * MATERIAL_TEXELS * 4);
  materials.forEach((m, i) => {
    const vinyl = m.name.startsWith("Lp_Stk");
    out.set(
      [...m.color, ...m.emissive, m.metallic, m.roughness, m.alphaCutoff, MODE[m.alphaMode], vinyl ? VINYL.coat : m.clearcoat, vinyl ? VINYL.rough : m.clearcoatRoughness, m.emissiveImage === null ? 0 : 1, vinyl ? VINYL.lift : 0, 0],
      i * MATERIAL_TEXELS * 4,
    );
  });
  return out;
}

/** Sort order[0..n) so the largest key comes first (farthest from the eye). Insertion sort: few parts, no allocation. */
export function sortBackToFront(order: Int32Array, key: Float32Array, n: number): void {
  for (let i = 1; i < n; i++) {
    const o = order[i];
    let j = i - 1;
    while (j >= 0 && key[order[j]] < key[o]) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = o;
  }
}

/** The pixel ratio to pass to resize: the device's, capped lower on touch screens. */
export function sceneDpr(): number {
  return Math.min(window.devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
}

/** The light's own axes in the camera's frame: across the shadow map, up it, and towards the light; rows of a rotation. */
const RIG = (() => {
  const [x, y, z] = SUN.dir, l = Math.hypot(x, y, z), h = Math.hypot(x, z);
  return [z / h, 0, -x / h, (-x * y) / h / l, h / l, (-y * z) / h / l, x / l, y / l, z / l];
})();
/** The same axes in the world, for a camera's view matrix. Allocates nothing. */
export function aimSun(axes: Float32Array, view: Float32Array): void {
  for (let a = 0; a < 3; a++) for (let k = 0; k < 3; k++) axes[a * 3 + k] = RIG[a * 3] * view[k * 4] + RIG[a * 3 + 1] * view[k * 4 + 1] + RIG[a * 3 + 2] * view[k * 4 + 2];
}
let spans = new Float64Array(0); // six a node: lo and hi along each of the light's axes
/** Notes in spans how far a node's box reaches along the light's axes. */
function along(axes: Float32Array, boxes: Float32Array, world: Float32Array, n: number) {
  const b = n * 6, m = n * 16;
  for (let a = 0; a < 3; a++) {
    const ax = axes[a * 3], ay = axes[a * 3 + 1], az = axes[a * 3 + 2];
    let c = world[m + 12] * ax + world[m + 13] * ay + world[m + 14] * az, r = 0;
    for (let k = 0; k < 3; k++) {
      const d = world[m + k * 4] * ax + world[m + k * 4 + 1] * ay + world[m + k * 4 + 2] * az;
      c += (d * (boxes[b + k] + boxes[b + 3 + k])) / 2;
      r += (Math.abs(d) * (boxes[b + 3 + k] - boxes[b + k])) / 2;
    }
    spans[b + a * 2] = c - r;
    spans[b + a * 2 + 1] = c + r;
  }
}
/**
 * Fits the shadow map to what the camera sees: writes to out the matrix (column-major) from the world to the map, 0 to 1 across
 * and 0 to 1 away from the light. Across, it covers the parts in the picture, cut to the picture's own reach; in depth, every
 * part that stands over that patch, in the picture or not. The two sides grow in steps and the middle moves in whole texels,
 * so an edge does not crawl while parts move. False when no part is in the picture. Allocates nothing after a model's first frame.
 */
export function fitSun(
  out: Float32Array, axes: Float32Array, boxes: Float32Array, hasBox: Uint8Array, world: Float32Array,
  view: Float32Array, tanX: number, tanY: number, near: number, far: number, size: number,
): boolean {
  const n = hasBox.length, sx = Math.hypot(tanX, 1), sy = Math.hypot(tanY, 1);
  if (spans.length < n * 6) spans = new Float64Array(n * 6); // once a model
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!hasBox[i]) continue;
    along(axes, boxes, world, i);
    // the box's ball against the four sides of the view
    const b = i * 6, m = i * 16;
    const bx = (boxes[b] + boxes[b + 3]) / 2, by = (boxes[b + 1] + boxes[b + 4]) / 2, bz = (boxes[b + 2] + boxes[b + 5]) / 2;
    const wx = world[m] * bx + world[m + 4] * by + world[m + 8] * bz + world[m + 12];
    const wy = world[m + 1] * bx + world[m + 5] * by + world[m + 9] * bz + world[m + 13];
    const wz = world[m + 2] * bx + world[m + 6] * by + world[m + 10] * bz + world[m + 14];
    const rx = boxes[b + 3] - bx, ry = boxes[b + 4] - by, rz = boxes[b + 5] - bz;
    const r = Math.sqrt((world[m] ** 2 + world[m + 1] ** 2 + world[m + 2] ** 2) * (rx * rx + ry * ry + rz * rz));
    const d = -(view[2] * wx + view[6] * wy + view[10] * wz + view[14]);
    if (r === 0 || d + r < near) continue;
    if (Math.abs(view[0] * wx + view[4] * wy + view[8] * wz + view[12]) > d * tanX + r * sx) continue;
    if (Math.abs(view[1] * wx + view[5] * wy + view[9] * wz + view[13]) > d * tanY + r * sy) continue;
    x0 = Math.min(x0, spans[b]); x1 = Math.max(x1, spans[b + 1]);
    y0 = Math.min(y0, spans[b + 2]); y1 = Math.max(y1, spans[b + 3]);
  }
  if (!(x1 > x0 && y1 > y0)) return false;
  // the picture's reach: the eight corners of the view between near and far
  const ex = -(view[0] * view[12] + view[1] * view[13] + view[2] * view[14]);
  const ey = -(view[4] * view[12] + view[5] * view[13] + view[6] * view[14]);
  const ez = -(view[8] * view[12] + view[9] * view[13] + view[10] * view[14]);
  let fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
  for (let k = 0; k < 8; k++) {
    const d = k & 4 ? far : near, r = (k & 1 ? d : -d) * tanX, u = (k & 2 ? d : -d) * tanY;
    const x = ex + view[0] * r + view[1] * u - view[2] * d, y = ey + view[4] * r + view[5] * u - view[6] * d, z = ez + view[8] * r + view[9] * u - view[10] * d;
    const lx = x * axes[0] + y * axes[1] + z * axes[2], ly = x * axes[3] + y * axes[4] + z * axes[5];
    fx0 = Math.min(fx0, lx); fx1 = Math.max(fx1, lx);
    fy0 = Math.min(fy0, ly); fy1 = Math.max(fy1, ly);
  }
  x0 = Math.max(x0, fx0) - CAST.far; x1 = Math.min(x1, fx1) + CAST.far;
  y0 = Math.max(y0, fy0) - CAST.far; y1 = Math.min(y1, fy1) + CAST.far;
  const step = (v: number) => 2 ** (Math.ceil(Math.log2(v) * 4) / 4); // a fifth larger each time
  const w = step(Math.max(x1 - x0, 0.01) * (1 + 2 / size)), h = step(Math.max(y1 - y0, 0.01) * (1 + 2 / size));
  const cx = Math.round((((x0 + x1) / 2) * size) / w) * (w / size), cy = Math.round((((y0 + y1) / 2) * size) / h) * (h / size);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const b = i * 6;
    if (!hasBox[i] || spans[b + 1] < cx - w / 2 || spans[b] > cx + w / 2 || spans[b + 3] < cy - h / 2 || spans[b + 2] > cy + h / 2) continue;
    lo = Math.min(lo, spans[b + 4]); hi = Math.max(hi, spans[b + 5]);
  }
  hi += 0.002; // room for the stickers' thickness
  const deep = hi - lo + 0.002;
  for (let k = 0; k < 3; k++) {
    out[k * 4] = axes[k] / w;
    out[k * 4 + 1] = axes[3 + k] / h;
    out[k * 4 + 2] = -axes[6 + k] / deep;
    out[k * 4 + 3] = 0;
  }
  out[12] = 0.5 - cx / w; out[13] = 0.5 - cy / h; out[14] = hi / deep; out[15] = 1;
  return true;
}

/** The grain of the metal: a square of noise that repeats, three channels round their middle. The same on every visit. */
function grain(side: number): Uint8Array {
  const px = new Uint8Array(side * side * 4);
  for (let i = 0, s = 1; i < px.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    px[i] = s >>> 24;
  }
  return px;
}

const num = (v: number) => v.toFixed(6);

const VS = `#version 300 es
precision highp float; precision highp int;
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNormal; layout(location = 2) in vec2 aUv;
layout(location = 3) in float aAo; layout(location = 4) in uvec2 aIds;
uniform highp sampler2D uNodes; uniform highp sampler2D uMats; uniform mat4 uVP; uniform vec3 uEye;
out vec3 vW; out vec3 vN; out vec3 vL; out vec3 vLn; out vec2 vUv; out float vAo; flat out uint vMat;
void main() {
  int n = int(aIds.x);
  mat4 m = mat4(texelFetch(uNodes, ivec2(0, n), 0), texelFetch(uNodes, ivec2(1, n), 0), texelFetch(uNodes, ivec2(2, n), 0), texelFetch(uNodes, ivec2(3, n), 0));
  vec4 w = m * vec4(aPos, 1.0);
  vW = w.xyz; vN = mat3(m) * aNormal; vL = aPos; vLn = aNormal; vUv = aUv; vAo = aAo; vMat = aIds.y; // uniform scale: the upper 3x3 turns normals
  gl_Position = uVP * w;
  // A sticker is depth-tested as thick as its vinyl, as in the shadow map: between two scenes it dips a fifth of a millimetre into
  // the lid, and without this it vanishes there and leaves its shadow behind. One step for the whole part keeps its layers in order.
  float lift = texelFetch(uMats, ivec2(3, int(aIds.y)), 0).z;
  vec4 a = uVP * m[3];
  if (lift > 0.0 && a.w > 0.02) {
    vec3 e = normalize(uEye - m[3].xyz);
    vec4 b = uVP * vec4(m[3].xyz + e * (lift / max(abs(dot(e, normalize(m[1].xyz))), 0.2)), 1.0);
    gl_Position.z += (b.z / b.w - a.z / a.w) * a.w;
  }
}
`;
// The shadow map's pass: the same parts seen from the light, depth only. A sticker counts as thick as its vinyl.
const DEPTH_VS = `#version 300 es
precision highp float; precision highp int;
layout(location = 0) in vec3 aPos; layout(location = 4) in uvec2 aIds;
uniform highp sampler2D uNodes; uniform highp sampler2D uMats; uniform mat4 uSun; uniform vec3 uL;
void main() {
  int n = int(aIds.x);
  mat4 m = mat4(texelFetch(uNodes, ivec2(0, n), 0), texelFetch(uNodes, ivec2(1, n), 0), texelFetch(uNodes, ivec2(2, n), 0), texelFetch(uNodes, ivec2(3, n), 0));
  vec4 w = m * vec4(aPos, 1.0);
  w.xyz += uL * texelFetch(uMats, ivec2(3, int(aIds.y)), 0).z;
  gl_Position = vec4((uSun * w).xyz * 2.0 - 1.0, 1.0);
}
`;
const DEPTH_FS = `#version 300 es
void main() {}
`;
/** n places spread evenly over a disc of radius 1 (a sunflower's), from `first` of a ring on. */
const disc = (n: number, first: number) => Array.from({ length: n }, (_, i) => [Math.cos(i * 2.39996 + first), Math.sin(i * 2.39996 + first)].map((v) => v * Math.sqrt((i + 0.5) / n)));
/** One question to the shadow map. */
const tap = ([x, y]: number[]) => `  d = spin * vec2(${num(x)}, ${num(y)}); s += textureLod(uMap, vec3(at.xy + d * uPer.xy, at.z + (dot(slope, d) - bias) * uPer.z), 0.0);`;
/**
 * The picture's shader; taps = 0 leaves the shadows out. cutout: some material has holes in its texture. Without one there is
 * no discard in the text, which lets a phone's or a Mac's GPU drop hidden surfaces before it shades them.
 */
const FS = (taps: number, cutout: boolean) => `#version 300 es
precision highp float; precision highp int;
in vec3 vW; in vec3 vN; in vec3 vL; in vec3 vLn; in vec2 vUv; in float vAo; flat in uint vMat; out vec4 o;
uniform highp sampler2D uMats; uniform sampler2D uEnv; uniform sampler2D uBase; uniform sampler2D uEmit;
uniform vec3 uEye; uniform float uExposure; uniform float uScale; uniform float uSpread; uniform float uCoat;
uniform mat3 uEnvRot; // turns lookups: the environment answers a camera orbit
uniform vec3 uAtlas; // level height, atlas height, level count
uniform float uRough[${MAX_LEVELS}];
uniform sampler2D uGrain;
#define PI 3.14159265
uniform vec3 uL; // towards the key light
const vec3 SUN = vec3(${SUN.colour.map(num).join(", ")});
#if ${taps}
uniform highp sampler2DShadow uMap; uniform highp sampler2D uDepth; // one map, asked two ways: lit or not, and how deep
uniform mat4 uSun; uniform mat3 uAxes; uniform vec3 uPer; uniform vec2 uTexel; // the light's axes; how much of the map a metre along each takes; a texel in metres
// How much of the key light arrives at w, 0 to 1. The surface's own plane tells how deep each sample should lie, so a wide
// edge needs no bias to speak of and a cap's shadow starts at its foot. The samples' places are worked out beforehand
// (disc) and turned by one angle a pixel, which leaves an even grain in a soft edge instead of rings.
float sun(vec3 w, vec3 face) {
  vec3 at = (uSun * vec4(w, 1.0)).xyz, f = face * uAxes; // the plane as the light has it
  vec2 slope = f.xy / (abs(f.z) < 0.08 ? (f.z < 0.0 ? -0.08 : 0.08) : f.z); // metres deeper per metre across
  float bias = dot(abs(slope), uTexel + 0.00004) + 0.00006;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  // the caster's height over this point, from four samples
  float gap = 0.0, hits = 0.0, over; vec2 d;
${disc(4, 1).map(([x, y], i) => `  d = spin * vec2(${num(x * CAST.far * (i < 2 ? 0.5 : 0.8))}, ${num(y * CAST.far * (i < 2 ? 0.5 : 0.8))});
  over = (at.z - textureLod(uDepth, at.xy + d * uPer.xy, 0.0).r) / uPer.z + dot(slope, d) - bias;
  if (over > 0.0) { gap += over; hits += 1.0; }`).join("\n")}
  float s = 0.0;
  if (hits == 0.0) {
    // in the open: enough to find a crisp edge close by
    spin *= ${num(CAST.near)};
${disc(4, 0).map(tap).join("\n")}
    return s * 0.25;
  }
  spin *= clamp(gap / hits * ${num(CAST.grow)}, ${num(CAST.near)}, ${num(CAST.far)});
${disc(taps, 0).map(tap).join("\n")}
  return s * ${num(1 / Math.max(taps, 1))};
}
#endif
// The key light's highlight: GGX with Schlick's fresnel. The lamp has a size, so a polished edge gets a glint and not a spark.
vec3 gloss(vec3 N, vec3 V, float NoV, float NoL, float r, vec3 F0) {
  vec3 H = normalize(V + uL);
  float a = r * r + 0.03, NoH = max(dot(N, H), 0.0), a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  float vis = 0.5 / mix(2.0 * NoL * NoV, NoL + NoV, a);
  return (F0 + (1.0 - F0) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0)) * (a2 / (PI * d * d) * vis * NoL);
}
// One level of the atlas, as greys (it was painted with a cyan and a pink rim): equirectangular, v = 0 at the level's top row,
// clamped half a texel in so levels never bleed; and the floor's light from below.
vec3 env(vec3 d, float level) {
  d = uEnvRot * d;
  float u = atan(d.z, d.x) / (2.0 * PI) + 0.5;
  float v = acos(clamp(d.y, -1.0, 1.0)) / PI;
  float y = level * uAtlas.x + clamp(v * uAtlas.x, 0.5, uAtlas.x - 0.5);
  vec3 t = texture(uEnv, vec2(u, y / uAtlas.y)).rgb;
  return vec3(dot(t * t, vec3(0.2126, 0.7152, 0.0722)) * uScale + max(-d.y, 0.0) * ${num(FLOOR)}); // stored as sqrt(L / scale)
}
// The two levels whose blur brackets this roughness, blended.
vec3 envRough(vec3 d, float r) {
  int last = int(uAtlas.z) - 1;
  float k = 0.0;
  for (int i = 0; i < ${MAX_LEVELS - 1}; i++) {
    if (i >= last) break;
    if (r > uRough[i]) k = float(i) + clamp((r - uRough[i]) / max(uRough[i + 1] - uRough[i], 1e-4), 0.0, 1.0);
  }
  float k0 = floor(k);
  return mix(env(d, k0), env(d, min(k0 + 1.0, float(last))), k - k0);
}
// Light over 1 held back by KNEE, for a share of it.
vec3 calm(vec3 c, float share) {
  return c / (1.0 + ${num(KNEE)} * share * max(dot(c, vec3(0.2126, 0.7152, 0.0722)) - 1.0, 0.0));
}
// Karis, "Physically Based Shading on Mobile" (2014): the split-sum BRDF fitted analytically.
vec2 envBRDF(float NoV, float r) {
  vec4 q = r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(q.x * q.x, exp2(-9.28 * NoV)) * q.x + q.y;
  return vec2(-1.04, 1.04) * a + q.zw;
}
// Khronos PBR Neutral: linear below 0.76, a soft shoulder above it that keeps hues.
vec3 neutral(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < 0.76) return c;
  float top = 1.0 - 0.0576 / (peak - 0.52);
  c *= top / peak;
  return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
}
vec3 srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  int m = int(vMat);
  vec4 c0 = texelFetch(uMats, ivec2(0, m), 0), c1 = texelFetch(uMats, ivec2(1, m), 0), c2 = texelFetch(uMats, ivec2(2, m), 0), c3 = texelFetch(uMats, ivec2(3, m), 0);
  vec4 base = c0 * texture(uBase, vUv); // the texture is SRGB8_ALPHA8, decoded by the sampler
  vec3 emit = c1.rgb * texture(uEmit, vUv).rgb;
  vec3 V = normalize(uEye - vW), across = dFdx(vW), down = dFdy(vW), gx = dFdx(vL), gy = dFdy(vL), nx = dFdx(vN), ny = dFdy(vN);
${cutout ? "  if (c2.z == 1.0 && base.a < c2.y) discard;\n" : ""}  // A project's window (no base colour, all emission) is a picture, not a lit thing: it skips light and tone curve, so its
  // recording takes over in the page without a step in brightness.
  if (c0.rgb == vec3(0.0) && c1.rgb == vec3(1.0)) { o = vec4(srgb(emit), 1.0); return; }
  float coat = c2.w * uCoat;
  float alpha = c2.z == 2.0 ? base.a : 1.0;
  float metal = c1.w, rough = clamp(c2.x, 0.03, 1.0);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  // where a thin edge turns within a pixel its highlight widens to match, instead of flickering
  float bend = min((dot(nx, nx) + dot(ny, ny)) / max(dot(vN, vN), 1e-12), 0.5);
  rough = min(sqrt(sqrt(rough * rough * rough * rough + bend * 0.25)), 1.0);
  float tone = 1.0;
  if (metal > 0.5) {
    // the grain lies on the part, on whichever of its three planes the surface faces; its mipmaps fade it out with distance
    vec3 f = abs(vLn);
    vec3 g = (f.y >= f.x && f.y >= f.z ? textureGrad(uGrain, vL.xz * ${num(1 / GRAIN.tile)}, gx.xz * ${num(1 / GRAIN.tile)}, gy.xz * ${num(1 / GRAIN.tile)})
      : f.x >= f.z ? textureGrad(uGrain, vL.yz * ${num(1 / GRAIN.tile)}, gx.yz * ${num(1 / GRAIN.tile)}, gy.yz * ${num(1 / GRAIN.tile)})
      : textureGrad(uGrain, vL.xy * ${num(1 / GRAIN.tile)}, gx.xy * ${num(1 / GRAIN.tile)}, gy.xy * ${num(1 / GRAIN.tile)})).rgb - 0.5;
    N = normalize(N + g * ${num(GRAIN.tilt)});
    tone += (g.x + g.y) * ${num(GRAIN.tone)};
  }
  float NoV = clamp(dot(N, V), 1e-4, 1.0), NoL = max(dot(N, uL), 0.0);
  // What glows more than it reflects (the display, the letters) is never darkened.
  bool glows = dot(emit, vec3(1.0)) > dot(base.rgb, vec3(1.0));
  float facing = smoothstep(0.1, 0.35, NoL), s = 1.0;
#if ${taps}
  if (!glows && facing > 0.0) s = sun(vW + uL * c3.z, normalize(cross(across, down)));
#endif
  float left = glows ? 1.0 : mix(${num(1 - CAST.turned)}, s, facing);
  vec3 key = glows ? vec3(0.0) : SUN * (s * facing * sqrt(vAo));
  vec3 F0 = mix(vec3(0.04), base.rgb, metal);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NoV, 5.0);
  vec2 ab = envBRDF(NoV, rough);
  float matt = (1.0 - metal) * smoothstep(0.2, 0.45, rough);
  // The stills' aluminium is brushed: its reflection spreads wider than its roughness alone gives. uSpread widens the lookup, for metals only.
  vec3 seen = calm(envRough(reflect(-V, N), mix(rough, 1.0, uSpread * metal)), metal);
  vec3 spec = seen * (F0 * ab.x + ab.y) * (tone * mix(1.0, ${num(MATT.mirror)}, matt) * (1.0 - c3.y));
  // a mirror shows what is in it whether or not the light reaches it; the blurrier the reflection, the more a shadow takes
  spec *= mix(1.0, left, mix(${num(CAST.matt)}, ${num(CAST.metal)}, metal) * smoothstep(0.1, 0.35, rough));
  vec3 around = env(N, uAtlas.z - 1.0);
  vec3 matte = base.rgb * (1.0 - metal) * (1.0 - F);
  vec3 diff = matte * (around * (${num(SUN.ambient)} * mix(1.0, left, ${num(CAST.matt)})) * vAo + key * (NoL * ${num(SUN.diffuse)}));
  diff += matte * around * (${num(MATT.sheen)} * matt * pow(1.0 - NoV, 3.0) * left * vAo);
  // Glass: the diffuse part is scaled by alpha (already premultiplied); its reflection is added in full.
  // ponytail: premultiplied before the tone curve and encode, close enough for thin glass.
  vec3 c = diff * alpha + spec * vAo + key * gloss(N, V, NoV, NoL, rough, F0) * (tone * ${num(SUN.gloss)} * mix(1.0, ${num(MATT.gloss)}, matt)) + emit;
  if (coat > 0.0) {
    // KHR_materials_clearcoat: a dielectric layer (F0 0.04) over everything under it, emission included
    float cr = clamp(c3.x, 0.03, 1.0);
    vec2 cab = envBRDF(NoV, cr);
    float Fc = 0.04 * cab.x + cab.y;
    c = c * (1.0 - coat * Fc) + coat * Fc * calm(envRough(reflect(-V, N), cr), c3.z > 0.0 ? 2.0 : 0.0) * vAo;
    if (c3.z > 0.0) c += key * gloss(N, V, NoV, NoL, cr, vec3(0.04)) * coat * ${num(SUN.gloss)};
  }
  // Premultiplied output must keep rgb <= alpha, or the browser's compositing is undefined: a glass highlight covers the ground
  // as much as it brightens it. Opaque and MASK fragments already have alpha 1.
  vec3 rgb = srgb(neutral(c * uExposure));
  o = vec4(rgb, max(alpha, max(rgb.r, max(rgb.g, rgb.b))));
}
`;

// The floor shadow: a quad on the floor (y = uFloor.y) round the base's footprint, drawn first, before the laptop.
// Corners come from gl_VertexID, so it needs no buffer. vP is the fragment's place in the footprint's frame, in metres.
const SHADOW_VS = `#version 300 es
precision highp float;
uniform mat4 uVP; uniform vec3 uFloor; uniform vec2 uAxis; uniform vec2 uHalf; uniform float uSoft;
out vec2 vP;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vP = c * (uHalf + uSoft);
  vec2 xz = uFloor.xz + uAxis * vP.x + vec2(-uAxis.y, uAxis.x) * vP.y;
  gl_Position = uVP * vec4(xz.x, uFloor.y, xz.y, 1.0);
  gl_Position.z = 0.0; // never clipped by the tight depth range; drawn without a depth test, under the laptop
}
`;
const SHADOW_FS = `#version 300 es
precision highp float;
in vec2 vP; out vec4 o;
uniform vec2 uHalf; uniform float uSoft; uniform float uInk; uniform float uCorner; uniform vec3 uShade;
void main() {
  vec2 q = abs(vP) - uHalf + uCorner;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCorner; // rounded box, < 0 inside
  float w = clamp(1.0 - d / uSoft, 0.0, 1.0);
  float a = uInk * w * w * (3.0 - 2.0 * w); // smooth to nothing at the quad's edge
  o = vec4(uShade * a, a);
}
`;

/** A small camera orbit about its target, in radians: yaw about the up axis, pitch about the camera's right axis. */
export type Look = { yaw: number; pitch: number };
/**
 * Moves parts off their places for the frame being drawn. `locals` holds every node's own TRS (glb.ts) as the show file
 * has it at this progress; view is the world-to-camera matrix and fovY the lens, in radians. The show file writes its
 * rows again for every frame, so offsets never add up, and all that follows the parts (the depth range, the floor
 * shadow, project) follows the offsets too. It runs once per frame: allocate nothing.
 */
export type Nudge = (locals: Float32Array, view: Float32Array, fovY: number) => void;

/** Turns eye about target in place. Allocates nothing. */
export function orbit(eye: Float32Array, target: Float32Array, up: Float32Array, yaw: number, pitch: number): void {
  let x = eye[0] - target[0], y = eye[1] - target[1], z = eye[2] - target[2];
  const ul = Math.hypot(up[0], up[1], up[2]) || 1;
  const ux = up[0] / ul, uy = up[1] / ul, uz = up[2] / ul;
  // Rodrigues: v cos + (k x v) sin + k (k.v)(1 - cos), first about up, then about the right axis up x v
  let c = Math.cos(yaw), s = Math.sin(yaw), d = ux * x + uy * y + uz * z;
  let rx = x * c + (uy * z - uz * y) * s + ux * d * (1 - c);
  let ry = y * c + (uz * x - ux * z) * s + uy * d * (1 - c);
  let rz = z * c + (ux * y - uy * x) * s + uz * d * (1 - c);
  x = rx; y = ry; z = rz;
  let ax = uy * z - uz * y, ay = uz * x - ux * z, az = ux * y - uy * x;
  const al = Math.hypot(ax, ay, az);
  if (al > 1e-6) {
    ax /= al; ay /= al; az /= al;
    c = Math.cos(pitch); s = Math.sin(pitch); d = ax * x + ay * y + az * z;
    rx = x * c + (ay * z - az * y) * s + ax * d * (1 - c);
    ry = y * c + (az * x - ax * z) * s + ay * d * (1 - c);
    rz = z * c + (ax * y - ay * x) * s + az * d * (1 - c);
    x = rx; y = ry; z = rz;
  }
  eye[0] = target[0] + x; eye[1] = target[1] + y; eye[2] = target[2] + z;
}

export type SceneStats = { calls: number; triangles: number; nodes: number; textures: number };
export type Scene = {
  /** The only place the canvas's backing size changes. CSS px and the ratio to use. */
  resize(cssW: number, cssH: number, dpr: number): void;
  /** Pose and draw progress p, synchronously. Allocates nothing. `look` orbits the camera about its target; omit it for the authored camera. `nudge` moves parts off the show's rows. */
  frame(p: number, look?: Look, nudge?: Nudge): void;
  /** A point in a node's mesh space (null: in the world) to out = [xCss, yCss, ndcDepth, clipW], from the last frame. */
  project(node: string | number | null, x: number, y: number, z: number, out: Float32Array): Float32Array;
  stats(): SceneStats;
  /** Deletes every GPU object and listener; the context stays alive for the next scene on this canvas. */
  destroy(): void;
};
export type SceneOptions = {
  model: Model;
  show: Show;
  env: ImageBitmap | HTMLImageElement;
  /** Decoded model.images, by index; null where an image failed. */
  images: (ImageBitmap | null)[];
  onState?: (s: "live" | "lost") => void;
  /** The floor shadow's colour, sRGB 0..1. Default: --shade. */
  shadowColor?: readonly [number, number, number];
};

type Gpu = {
  prog: WebGLProgram;
  shadow: WebGLProgram;
  su: Record<"uVP" | "uFloor" | "uAxis" | "uHalf" | "uSoft" | "uInk", WebGLUniformLocation | null>;
  uEnvRot: WebGLUniformLocation | null;
  shaders: WebGLShader[];
  buffers: WebGLBuffer[];
  vao: WebGLVertexArrayObject;
  /** The shadow map: its pass, target and sampler. Null where the device cannot make one. */
  sun: { prog: WebGLProgram; uSun: WebGLUniformLocation | null; uL: WebGLUniformLocation | null; map: WebGLTexture; target: WebGLFramebuffer; raw: WebGLSampler; size: number } | null;
  textures: WebGLTexture[];
  nodeTex: WebGLTexture;
  white: WebGLTexture;
  images: (WebGLTexture | null)[];
  uVP: WebGLUniformLocation | null;
  uSun: WebGLUniformLocation | null;
  uAxes: WebGLUniformLocation | null;
  uPer: WebGLUniformLocation | null;
  uTexel: WebGLUniformLocation | null;
  uL: WebGLUniformLocation | null;
  uEye: WebGLUniformLocation | null;
};

/** Throws when WebGL2 is missing or a shader does not compile; the caller shows its text fallback. */
export function createScene(canvas: HTMLCanvasElement, opts: SceneOptions): Scene {
  const { model, show, env, images, onState } = opts;
  const shade = opts.shadowColor ?? SHADE;
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) throw new Error("scene: WebGL2 is not available");
  const g = gl;
  const { batches, materials } = mergePrims(model);
  const matData = materialTexels(materials);
  const nNodes = model.nodes.length;
  // project() runs per anchor per frame: names resolve once here. The first node of a name wins, as in nodeIndex.
  const byName = new Map<string, number>();
  model.nodes.forEach((n, i) => byName.has(n.name) || byName.set(n.name, i));
  // All batches share one vertex and one index buffer; each starts at its own place in the latter, the solid ones first.
  const starts: number[] = [];
  let nIndex = 0, nSolid = 0;
  for (const b of batches) {
    starts.push(nIndex);
    nIndex += b.index.length;
    if (!b.blend) nSolid = nIndex;
  }
  const blendParts: { batch: number; part: Part }[] = [];
  batches.forEach((b, i) => b.blend && b.parts.forEach((part) => blendParts.push({ batch: i, part })));

  // Per-frame state, allocated once.
  const locals = restLocals(model);
  const world = new Float32Array(nNodes * 16);
  const cam = newCamera();
  const view = new Float32Array(16);
  const proj = new Float32Array(16);
  const vp = new Float32Array(16);
  const sun = new Float32Array(16);
  const axes = new Float32Array(9);
  const order = new Int32Array(blendParts.length);
  const depth = new Float32Array(blendParts.length);
  const exposure = (Number.isFinite(show.file.env?.exposure) ? show.file.env.exposure : 1) * EXPOSURE;
  const envRot = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  // Each node's box in its mesh space (lo xyz, hi xyz), for the depth range; nodes without a mesh are skipped.
  const boxes = new Float32Array(nNodes * 6);
  const hasBox = new Uint8Array(nNodes);
  for (const pr of model.prims) {
    const o = pr.node * 6;
    if (!hasBox[pr.node]) boxes.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], o);
    hasBox[pr.node] = 1;
    for (let k = 0; k < pr.position.length; k++) {
      boxes[o + (k % 3)] = Math.min(boxes[o + (k % 3)], pr.position[k]);
      boxes[o + 3 + (k % 3)] = Math.max(boxes[o + 3 + (k % 3)], pr.position[k]);
    }
  }
  // The floor shadow follows the base; the floor is where the base's underside rests at p = 0.
  const base = byName.get("Lp_BottomCase") ?? -1;
  let floorY = 0;
  if (base >= 0 && hasBox[base]) {
    sampleShow(show, 0, locals, false);
    worldMatrices(model, locals, world);
    const b = base * 6, m = base * 16;
    floorY = world[m + 1] * (boxes[b] + boxes[b + 3]) * 0.5 + world[m + 5] * boxes[b + 1] + world[m + 9] * (boxes[b + 2] + boxes[b + 5]) * 0.5 + world[m + 13];
  }

  let gpu: Gpu | null = null;
  let live = false;
  let dead = false;
  let drawn = false;
  let lastP = 0;
  const held: Look = { yaw: 0, pitch: 0 }; // the last frame's look, for the redraw after a resize
  let cssW = canvas.clientWidth || canvas.width;
  let cssH = canvas.clientHeight || canvas.height;
  let calls = 0;
  let triangles = 0;

  /** The shadow map's pass and target; null where the device cannot draw into a depth texture. */
  function shadowMap(program: (vs: string, fs: string) => WebGLProgram, size: number): Gpu["sun"] {
    const map = g.createTexture(), target = g.createFramebuffer(), raw = g.createSampler();
    g.activeTexture(g.TEXTURE5);
    g.bindTexture(g.TEXTURE_2D, map);
    g.texStorage2D(g.TEXTURE_2D, 1, g.DEPTH_COMPONENT16, size, size);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE);
    g.bindFramebuffer(g.FRAMEBUFFER, target);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, map, 0);
    g.drawBuffers([g.NONE]);
    g.readBuffer(g.NONE);
    const ok = map && target && raw && g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    if (!ok) {
      g.deleteTexture(map);
      g.deleteFramebuffer(target);
      g.deleteSampler(raw);
      return null;
    }
    // unit 6 reads the same map as plain depths
    g.activeTexture(g.TEXTURE6);
    g.bindTexture(g.TEXTURE_2D, map);
    g.samplerParameteri(raw, g.TEXTURE_MIN_FILTER, g.NEAREST);
    g.samplerParameteri(raw, g.TEXTURE_MAG_FILTER, g.NEAREST);
    g.samplerParameteri(raw, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.samplerParameteri(raw, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.bindSampler(6, raw);
    const prog = program(DEPTH_VS, DEPTH_FS);
    g.useProgram(prog);
    g.uniform1i(g.getUniformLocation(prog, "uNodes"), 1);
    g.uniform1i(g.getUniformLocation(prog, "uMats"), 2);
    return { prog, uSun: g.getUniformLocation(prog, "uSun"), uL: g.getUniformLocation(prog, "uL"), map, target, raw, size };
  }

  function build(): Gpu {
    const shaders: WebGLShader[] = [];
    const program = (vs: string, fs: string) => {
      const prog = g.createProgram();
      if (!prog) throw new Error("scene: program");
      for (const [type, src] of [
        [g.VERTEX_SHADER, vs],
        [g.FRAGMENT_SHADER, fs],
      ] as const) {
        const sh = g.createShader(type);
        if (!sh) throw new Error("scene: shader");
        g.shaderSource(sh, src);
        g.compileShader(sh);
        if (!g.getShaderParameter(sh, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(`scene: ${g.getShaderInfoLog(sh)}`);
        g.attachShader(prog, sh);
        shaders.push(sh);
      }
      g.linkProgram(prog);
      if (!g.getProgramParameter(prog, g.LINK_STATUS) && !g.isContextLost()) throw new Error(`scene: ${g.getProgramInfoLog(prog)}`);
      return prog;
    };
    const shadow = program(SHADOW_VS, SHADOW_FS);
    g.useProgram(shadow);
    const s = (name: string) => g.getUniformLocation(shadow, name);
    const su = { uVP: s("uVP"), uFloor: s("uFloor"), uAxis: s("uAxis"), uHalf: s("uHalf"), uSoft: s("uSoft"), uInk: s("uInk") };
    g.uniform1f(s("uCorner"), SHADOW.corner);
    g.uniform3f(s("uShade"), shade[0], shade[1], shade[2]);
    const touch = matchMedia("(pointer: coarse)").matches ? 1 : 0;
    const map = shadowMap(program, CAST.size[touch]);
    const prog = program(VS, FS(map ? CAST.taps[touch] : 0, materials.some((m) => m.alphaMode === "MASK")));
    g.useProgram(prog);
    const u = (name: string) => g.getUniformLocation(prog, name);

    const buffers: WebGLBuffer[] = [];
    const buffer = (target: number, data: ArrayBufferView) => {
      const b = g.createBuffer();
      if (!b) throw new Error("scene: buffer");
      g.bindBuffer(target, b);
      g.bufferData(target, data, g.STATIC_DRAW);
      buffers.push(b);
    };
    const vao = g.createVertexArray();
    if (!vao) throw new Error("scene: vao");
    g.bindVertexArray(vao);
    const every = <T extends Float32Array | Uint16Array>(all: T, of: (b: Batch) => T) => {
      let at = 0;
      for (const b of batches) {
        all.set(of(b), at);
        at += of(b).length;
      }
      return all;
    };
    const nv = batches.reduce((n, b) => n + b.ao.length, 0);
    ([[0, (b) => b.position, 3], [1, (b) => b.normal, 3], [2, (b) => b.uv, 2], [3, (b) => b.ao, 1]] as [number, (b: Batch) => Float32Array, number][]).forEach(([loc, of, width]) => {
      buffer(g.ARRAY_BUFFER, every(new Float32Array(nv * width), of));
      g.enableVertexAttribArray(loc);
      g.vertexAttribPointer(loc, width, g.FLOAT, false, 0, 0);
    });
    buffer(g.ARRAY_BUFFER, every(new Uint16Array(nv * 2), (b) => b.ids));
    g.enableVertexAttribArray(4);
    g.vertexAttribIPointer(4, 2, g.UNSIGNED_SHORT, 0, 0);
    const index = new Uint32Array(nIndex);
    let v0 = 0;
    batches.forEach((b, i) => {
      for (let k = 0; k < b.index.length; k++) index[starts[i] + k] = b.index[k] + v0;
      v0 += b.ao.length;
    });
    buffer(g.ELEMENT_ARRAY_BUFFER, index);
    g.bindVertexArray(null);

    const textures: WebGLTexture[] = [];
    const texture = (unit: number, filter: number, wrap: number) => {
      const t = g.createTexture();
      if (!t) throw new Error("scene: texture");
      g.activeTexture(g.TEXTURE0 + unit);
      g.bindTexture(g.TEXTURE_2D, t);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter === g.NEAREST ? g.NEAREST : g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, wrap);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      textures.push(t);
      return t;
    };
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);

    // units: 0 atlas, 1 node matrices, 2 materials, 3 base colour, 4 emissive, 5 and 6 the shadow map (shadowMap), 7 the metal's grain
    texture(0, g.LINEAR, g.REPEAT); // no mipmaps: the atlas levels are the blur
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, env);
    const nodeTex = texture(1, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, 4, nNodes, 0, g.RGBA, g.FLOAT, null);
    texture(2, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, MATERIAL_TEXELS, materials.length, 0, g.RGBA, g.FLOAT, matData);
    const white = texture(3, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.SRGB8_ALPHA8, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    texture(7, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.REPEAT);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 128, 128, 0, g.RGBA, g.UNSIGNED_BYTE, grain(128));
    g.generateMipmap(g.TEXTURE_2D);
    const used = new Set(batches.flatMap((b) => [b.image, b.emissiveImage]));
    const slant = g.getExtension("EXT_texture_filter_anisotropic"); // keeps the lid's stickers sharp when they lie nearly flat
    const imgs = images.map((im, i) => {
      if (!im || !used.has(i)) return null;
      const t = texture(3, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
      g.texImage2D(g.TEXTURE_2D, 0, g.SRGB8_ALPHA8, g.RGBA, g.UNSIGNED_BYTE, im);
      g.generateMipmap(g.TEXTURE_2D);
      if (slant) g.texParameterf(g.TEXTURE_2D, slant.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    });

    g.uniform1i(u("uEnv"), 0);
    g.uniform1i(u("uNodes"), 1);
    g.uniform1i(u("uMats"), 2);
    g.uniform1i(u("uBase"), 3);
    g.uniform1i(u("uEmit"), 4);
    g.uniform1i(u("uMap"), 5);
    g.uniform1i(u("uDepth"), 6);
    g.uniform1i(u("uGrain"), 7);
    const e = show.file.env;
    const levels = Math.min(e.levels, MAX_LEVELS);
    g.uniform3f(u("uAtlas"), e.levelHeight, e.levelHeight * e.levels, levels);
    const rough = new Float32Array(MAX_LEVELS);
    rough.set(e.roughness.slice(0, levels));
    g.uniform1fv(u("uRough"), rough);
    g.uniform1f(u("uScale"), e.scale);
    g.uniform1f(u("uExposure"), exposure);
    g.uniform1f(u("uSpread"), SPREAD);
    g.uniform1f(u("uCoat"), COAT);
    g.uniformMatrix3fv(u("uEnvRot"), false, envRot);

    g.clearColor(0, 0, 0, 0);
    g.enable(g.DEPTH_TEST);
    g.depthFunc(g.LEQUAL);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); // premultiplied; on only where something shows through, so that solid parts can hide what is behind them unshaded
    g.viewport(0, 0, canvas.width, canvas.height);
    live = false;
    return { prog, shadow, su, sun: map, uSun: u("uSun"), uAxes: u("uAxes"), uPer: u("uPer"), uTexel: u("uTexel"), uL: u("uL"), uEnvRot: u("uEnvRot"), shaders, buffers, vao, textures, nodeTex, white, images: imgs, uVP: u("uVP"), uEye: u("uEye") };
  }

  function bindTextures(r: Gpu, b: Batch) {
    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_2D, (b.image !== null && r.images[b.image]) || r.white);
    g.activeTexture(g.TEXTURE4);
    g.bindTexture(g.TEXTURE_2D, (b.emissiveImage !== null && r.images[b.emissiveImage]) || r.white);
  }

  function frame(p: number, look?: Look, nudge?: Nudge) {
    lastP = p;
    const yaw = look ? look.yaw : 0, pitch = look ? look.pitch : 0;
    held.yaw = yaw;
    held.pitch = pitch;
    drawn = true;
    const r = gpu;
    if (!r || dead || g.isContextLost()) return;
    sampleCamera(show, p, cssW / Math.max(cssH, 1), cam);
    lookAt(view, cam.eye, cam.target, cam.up);
    aimSun(axes, view); // before the orbit: shadows hold still while the reader looks round
    if (yaw !== 0 || pitch !== 0) {
      orbit(cam.eye, cam.target, cam.up, yaw, pitch);
      lookAt(view, cam.eye, cam.target, cam.up);
    }
    sampleShow(show, p, locals, cssW / Math.max(cssH, 1) < TALL_BELOW);
    nudge?.(locals, view, cam.fovY);
    worldMatrices(model, locals, world);
    // near and far round the posed parts: every corner of every node's box, measured along the view direction
    const ex = cam.eye[0], ey = cam.eye[1], ez = cam.eye[2];
    let fx = cam.target[0] - ex, fy = cam.target[1] - ey, fz = cam.target[2] - ez;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    let lo = Infinity, hi = -Infinity;
    for (let n = 0; n < nNodes; n++) {
      if (!hasBox[n]) continue;
      const b = n * 6, m = n * 16;
      for (let k = 0; k < 8; k++) {
        const x = boxes[b + (k & 1 ? 3 : 0)], y = boxes[b + 1 + (k & 2 ? 3 : 0)], z = boxes[b + 2 + (k & 4 ? 3 : 0)];
        const d = (world[m] * x + world[m + 4] * y + world[m + 8] * z + world[m + 12] - ex) * fx +
          (world[m + 1] * x + world[m + 5] * y + world[m + 9] * z + world[m + 13] - ey) * fy +
          (world[m + 2] * x + world[m + 6] * y + world[m + 10] * z + world[m + 14] - ez) * fz;
        if (d < lo) lo = d;
        if (d > hi) hi = d;
      }
    }
    const near = Math.max(lo - DEPTH_PAD, NEAR_MIN);
    const far = Math.max(hi + DEPTH_PAD, near * 2), aspect = cssW / Math.max(cssH, 1);
    perspective(proj, cam.fovY, aspect, near, far);
    multiply(proj, view, vp);
    // the environment turns against the orbit: lookups turn with it (y, then x), so the light turns the other way
    const ca = Math.cos(yaw * ENV_TURN), sa = Math.sin(yaw * ENV_TURN), cb = Math.cos(pitch * ENV_TURN), sb = Math.sin(pitch * ENV_TURN);
    envRot[0] = ca; envRot[1] = 0; envRot[2] = -sa;
    envRot[3] = sa * sb; envRot[4] = cb; envRot[5] = ca * sb;
    envRot[6] = sa * cb; envRot[7] = -sb; envRot[8] = ca * cb;

    calls = 0;
    triangles = 0;
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, r.nodeTex);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 4, nNodes, g.RGBA, g.FLOAT, world);

    if (r.sun) {
      const tan = Math.tan(cam.fovY / 2);
      const shades = fitSun(sun, axes, boxes, hasBox, world, view, tan * aspect, tan, near, far, r.sun.size);
      g.bindFramebuffer(g.FRAMEBUFFER, r.sun.target);
      g.viewport(0, 0, r.sun.size, r.sun.size);
      g.clear(g.DEPTH_BUFFER_BIT);
      if (shades) {
        g.useProgram(r.sun.prog);
        g.uniformMatrix4fv(r.sun.uSun, false, sun);
        g.uniform3f(r.sun.uL, axes[6], axes[7], axes[8]);
        g.disable(g.CULL_FACE);
        g.bindVertexArray(r.vao);
        g.drawElements(g.TRIANGLES, nSolid, g.UNSIGNED_INT, 0);
        calls++;
        triangles += nSolid / 3;
      }
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.viewport(0, 0, canvas.width, canvas.height);
      g.useProgram(r.prog);
      g.uniformMatrix4fv(r.uSun, false, sun);
      g.uniformMatrix3fv(r.uAxes, false, axes);
      const px = Math.hypot(sun[0], sun[4], sun[8]), py = Math.hypot(sun[1], sun[5], sun[9]);
      g.uniform3f(r.uPer, px, py, Math.hypot(sun[2], sun[6], sun[10]));
      g.uniform2f(r.uTexel, 1 / (px * r.sun.size), 1 / (py * r.sun.size));
    }
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);

    if (base >= 0 && hasBox[base]) {
      // the floor shadow: the base's footprint dropped to the floor, softer and fainter the higher the base is
      const b = base * 6, m = base * 16;
      const cx = (boxes[b] + boxes[b + 3]) * 0.5, cz = (boxes[b + 2] + boxes[b + 5]) * 0.5;
      const lift = Math.max(world[m + 1] * cx + world[m + 5] * boxes[b + 1] + world[m + 9] * cz + world[m + 13] - floorY, 0);
      const scale = Math.hypot(world[m], world[m + 1], world[m + 2]);
      const ax = world[m] / (Math.hypot(world[m], world[m + 2]) || 1), az = world[m + 2] / (Math.hypot(world[m], world[m + 2]) || 1);
      g.useProgram(r.shadow);
      g.enable(g.BLEND);
      g.disable(g.DEPTH_TEST);
      g.disable(g.CULL_FACE);
      g.uniformMatrix4fv(r.su.uVP, false, vp);
      // it falls away from the light, by the body's own height and a little of what it hovers at
      const away = -(SHADOW.tall + Math.min(lift, SHADOW.lift)) / Math.max(axes[7], 0.3);
      g.uniform3f(r.su.uFloor, away * axes[6] + world[m] * cx + world[m + 4] * boxes[b + 1] + world[m + 8] * cz + world[m + 12], floorY, world[m + 2] * cx + world[m + 6] * boxes[b + 1] + world[m + 10] * cz + world[m + 14] + away * axes[8]);
      g.uniform2f(r.su.uAxis, ax, az);
      g.uniform2f(r.su.uHalf, ((boxes[b + 3] - boxes[b]) / 2) * scale, ((boxes[b + 5] - boxes[b + 2]) / 2) * scale);
      g.uniform1f(r.su.uSoft, SHADOW.soft + lift * SHADOW.spread);
      g.uniform1f(r.su.uInk, SHADOW.ink / (1 + lift / SHADOW.lift));
      g.bindVertexArray(null);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      calls++;
      g.disable(g.BLEND);
      g.enable(g.DEPTH_TEST);
      g.useProgram(r.prog);
    }

    g.uniformMatrix4fv(r.uVP, false, vp);
    g.uniform3fv(r.uEye, cam.eye);
    g.uniform3f(r.uL, axes[6], axes[7], axes[8]);
    g.uniformMatrix3fv(r.uEnvRot, false, envRot);

    g.bindVertexArray(r.vao);
    for (let i = 0; i < batches.length; i++) {
      const b = batches[i];
      if (b.blend) continue;
      if (b.doubleSided) g.disable(g.CULL_FACE);
      else g.enable(g.CULL_FACE);
      bindTextures(r, b);
      g.drawElements(g.TRIANGLES, b.index.length, g.UNSIGNED_INT, starts[i] * 4);
      calls++;
      triangles += b.index.length / 3;
    }

    if (blendParts.length) {
      for (let k = 0; k < blendParts.length; k++) {
        const { node, centre } = blendParts[k].part;
        const m = node * 16;
        const dx = world[m] * centre[0] + world[m + 4] * centre[1] + world[m + 8] * centre[2] + world[m + 12] - cam.eye[0];
        const dy = world[m + 1] * centre[0] + world[m + 5] * centre[1] + world[m + 9] * centre[2] + world[m + 13] - cam.eye[1];
        const dz = world[m + 2] * centre[0] + world[m + 6] * centre[1] + world[m + 10] * centre[2] + world[m + 14] - cam.eye[2];
        depth[k] = dx * dx + dy * dy + dz * dz;
        order[k] = k;
      }
      sortBackToFront(order, depth, blendParts.length);
      g.depthMask(false);
      g.enable(g.BLEND);
      for (let k = 0; k < blendParts.length; k++) {
        const { batch, part } = blendParts[order[k]];
        const b = batches[batch];
        if (b.doubleSided) g.disable(g.CULL_FACE);
        else g.enable(g.CULL_FACE);
        bindTextures(r, b);
        g.drawElements(g.TRIANGLES, part.count, g.UNSIGNED_INT, (starts[batch] + part.first) * 4);
        calls++;
        triangles += part.count / 3;
      }
      g.disable(g.BLEND);
      g.depthMask(true);
    }
    g.bindVertexArray(null);
    if (!live) {
      live = true;
      onState?.("live");
    }
  }

  function release(r: Gpu) {
    if (g.isContextLost()) return;
    g.deleteVertexArray(r.vao);
    if (r.sun) {
      g.deleteTexture(r.sun.map);
      g.deleteFramebuffer(r.sun.target);
      g.deleteSampler(r.sun.raw);
      g.deleteProgram(r.sun.prog);
    }
    r.buffers.forEach((b) => g.deleteBuffer(b));
    r.textures.forEach((t) => g.deleteTexture(t));
    r.shaders.forEach((s) => g.deleteShader(s));
    g.deleteProgram(r.prog);
    g.deleteProgram(r.shadow);
  }

  const onLost = (e: Event) => {
    e.preventDefault(); // allows webglcontextrestored
    gpu = null;
    live = false;
    onState?.("lost");
  };
  const onRestored = () => {
    if (dead) return;
    try {
      gpu = build();
      if (drawn) frame(lastP, held);
    } catch {
      gpu = null; // stays "lost"
    }
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  try {
    gpu = build();
  } catch (err) {
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    throw err;
  }

  return {
    resize(w, h, dpr) {
      if (!(w > 0 && h > 0)) return;
      cssW = w;
      cssH = h;
      const d = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
      const bw = Math.round(w * d), bh = Math.round(h * d);
      // assigning the size clears the drawing buffer even when it is unchanged, so only assign a real change
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
      if (!g.isContextLost()) g.viewport(0, 0, canvas.width, canvas.height);
    },
    frame,
    project(node, x, y, z, out) {
      if (node === null) return projectToCss(out, vp, null, x, y, z, cssW, cssH);
      const i = typeof node === "number" ? node : (byName.get(node) ?? -1);
      if (i < 0 || i >= nNodes) {
        out.fill(0);
        return out;
      }
      return projectToCss(out, vp, world, x, y, z, cssW, cssH, i * 16);
    },
    stats() {
      return { calls, triangles, nodes: nNodes, textures: gpu ? gpu.textures.length + (gpu.sun ? 1 : 0) : 0 };
    },
    destroy() {
      dead = true;
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (gpu) release(gpu);
      gpu = null;
      // the context is left alive: React's strict mode re-runs the effect on this same canvas
    },
  };
}
