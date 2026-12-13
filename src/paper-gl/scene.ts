/**
 * The laptop's renderer: a model from glb.ts posed by a show file from show.ts, drawn with hand-written
 * WebGL2 and lit only by the studio's lighting atlas (public/models/mbp13-env.png). Framework-free: the
 * caller owns layout, the device pixel ratio and the frame loop; the scene never reads the DOM.
 *
 * Draw calls stay few however many primitives the file has: at load every primitive is merged into one
 * vertex buffer per (texture pair, alpha pass, culling) with a node index and a material index on each
 * vertex. The vertex shader reads the node's world matrix from a float texture (4 RGBA32F texels per node,
 * one row per node, so worldMatrices' output uploads as it is), refreshed once per frame. Material factors
 * live in a second small float texture rather than on every vertex: 23 materials of 3 texels each, written
 * once, keep the vertices lean and let one draw cover many materials.
 *
 * Shading, in linear light: base colour x texture, metallic-roughness factors, emissive x texture,
 * COLOR_0.r as ambient occlusion; image-based light from the atlas (specular from the two nearest blurred
 * levels, diffuse from the last), a roughness-aware Schlick fresnel and Karis's analytic environment BRDF;
 * then exposure, a neutral tone curve and the sRGB encode, written premultiplied on a transparent canvas.
 * ponytail: no shadows and no punctual lights; the atlas carries all the light. Add a shadow pass if a
 * part floating over another ever needs to darken it.
 */
import { multiply, restLocals, worldMatrices, type Material, type Model } from "./glb";
import { lookAt, perspective, projectToCss } from "./math3d";
import { newCamera, sampleCamera, sampleShow, type Show } from "./show";

/** Exposure on top of show.env.exposure, picked by eye against the path-traced stills. A calibration knob. */
export const EXPOSURE = 1.0;
/**
 * How far the specular lookup is pushed toward the roughest level. The atlas blurs the same in every direction, where a real
 * reflection stretches at a glancing angle, so an exact lookup shades the lid dark at the front and bright at the back.
 * A calibration knob, 0 = exact; 0.35 measured against the stills on the silver lid.
 */
export const SPREAD = 0.35;
const NEAR = 0.02;
const FAR = 20;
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
export const MATERIAL_TEXELS = 3;
const MODE = { OPAQUE: 0, MASK: 1, BLEND: 2 } as const;

/** The material texture's floats: [r g b a] [emissive r g b, metallic] [roughness, alphaCutoff, mode, 0]. */
export function materialTexels(materials: readonly Material[]): Float32Array {
  const out = new Float32Array(materials.length * MATERIAL_TEXELS * 4);
  materials.forEach((m, i) => {
    out.set([...m.color, ...m.emissive, m.metallic, m.roughness, m.alphaCutoff, MODE[m.alphaMode], 0], i * MATERIAL_TEXELS * 4);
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

/** True when a projected quad (top-left, top-right, bottom-right, bottom-left in CSS px, y down) turns clockwise: its front faces the viewer. */
export function quadFaces(q: ArrayLike<number>): boolean {
  return (q[2] - q[0]) * (q[5] - q[3]) - (q[3] - q[1]) * (q[4] - q[2]) > 0;
}

/** The pixel ratio to pass to resize: the device's, capped lower on touch screens. */
export function sceneDpr(): number {
  return Math.min(window.devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
}

const VS = `#version 300 es
precision highp float; precision highp int;
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNormal; layout(location = 2) in vec2 aUv;
layout(location = 3) in float aAo; layout(location = 4) in uvec2 aIds;
uniform highp sampler2D uNodes; uniform mat4 uVP;
out vec3 vW; out vec3 vN; out vec2 vUv; out float vAo; flat out uint vMat;
void main() {
  int n = int(aIds.x);
  mat4 m = mat4(texelFetch(uNodes, ivec2(0, n), 0), texelFetch(uNodes, ivec2(1, n), 0), texelFetch(uNodes, ivec2(2, n), 0), texelFetch(uNodes, ivec2(3, n), 0));
  vec4 w = m * vec4(aPos, 1.0);
  vW = w.xyz; vN = mat3(m) * aNormal; vUv = aUv; vAo = aAo; vMat = aIds.y; // uniform scale: the upper 3x3 turns normals
  gl_Position = uVP * w;
}
`;
const FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vW; in vec3 vN; in vec2 vUv; in float vAo; flat in uint vMat; out vec4 o;
uniform highp sampler2D uMats; uniform sampler2D uEnv; uniform sampler2D uBase; uniform sampler2D uEmit;
uniform vec3 uEye; uniform float uExposure; uniform float uScale; uniform float uSpread;
uniform vec3 uAtlas; // level height, atlas height, level count
uniform float uRough[${MAX_LEVELS}];
#define PI 3.14159265
// One level of the atlas: equirectangular, v = 0 at the level's top row, clamped half a texel in so levels never bleed.
vec3 env(vec3 d, float level) {
  float u = atan(d.z, d.x) / (2.0 * PI) + 0.5;
  float v = acos(clamp(d.y, -1.0, 1.0)) / PI;
  float y = level * uAtlas.x + clamp(v * uAtlas.x, 0.5, uAtlas.x - 0.5);
  vec3 t = texture(uEnv, vec2(u, y / uAtlas.y)).rgb;
  return t * t * uScale; // stored as sqrt(L / scale)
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
  vec4 c0 = texelFetch(uMats, ivec2(0, m), 0), c1 = texelFetch(uMats, ivec2(1, m), 0), c2 = texelFetch(uMats, ivec2(2, m), 0);
  vec4 base = c0 * texture(uBase, vUv); // the texture is SRGB8_ALPHA8, decoded by the sampler
  if (c2.z == 1.0 && base.a < c2.y) discard;
  float alpha = c2.z == 2.0 ? base.a : 1.0;
  float metal = c1.w, rough = clamp(c2.x, 0.03, 1.0);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uEye - vW);
  float NoV = max(dot(N, V), 1e-4);
  vec3 F0 = mix(vec3(0.04), base.rgb, metal);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NoV, 5.0);
  vec2 ab = envBRDF(NoV, rough);
  // The stills' aluminium is brushed: its reflection spreads wider than its roughness alone gives. uSpread widens the lookup, for metals only.
  vec3 spec = envRough(reflect(-V, N), mix(rough, 1.0, uSpread * metal)) * (F0 * ab.x + ab.y);
  vec3 diff = env(N, uAtlas.z - 1.0) * base.rgb * (1.0 - metal) * (1.0 - F);
  // Glass: the diffuse part is scaled by alpha (already premultiplied); its reflection is added in full.
  // ponytail: premultiplied before the tone curve and encode, close enough for thin glass.
  vec3 c = (diff * alpha + spec) * vAo + c1.rgb * texture(uEmit, vUv).rgb;
  // Premultiplied output must keep rgb <= alpha, or the browser's compositing is undefined: a glass highlight covers the ground
  // as much as it brightens it. Opaque and MASK fragments already have alpha 1.
  vec3 rgb = srgb(neutral(c * uExposure));
  o = vec4(rgb, max(alpha, max(rgb.r, max(rgb.g, rgb.b))));
}
`;

export type SceneStats = { calls: number; triangles: number; nodes: number; textures: number };
export type Scene = {
  /** The only place the canvas's backing size changes. CSS px and the ratio to use. */
  resize(cssW: number, cssH: number, dpr: number): void;
  /** Pose and draw progress p, synchronously. Allocates nothing. */
  frame(p: number): void;
  /** A point in a node's mesh space to out = [xCss, yCss, ndcDepth, clipW], from the last frame. */
  project(node: string | number, x: number, y: number, z: number, out: Float32Array): Float32Array;
  /** show.screen's corners in CSS px (top-left, top-right, bottom-right, bottom-left) into out8; true when all are in front of the eye and the screen faces it. */
  screenQuad(out8: Float32Array): boolean;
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
};

type Gpu = {
  prog: WebGLProgram;
  shaders: WebGLShader[];
  buffers: WebGLBuffer[];
  vaos: WebGLVertexArrayObject[];
  textures: WebGLTexture[];
  nodeTex: WebGLTexture;
  white: WebGLTexture;
  images: (WebGLTexture | null)[];
  uVP: WebGLUniformLocation | null;
  uEye: WebGLUniformLocation | null;
};

/** Throws when WebGL2 is missing or a shader does not compile; the caller shows its text fallback. */
export function createScene(canvas: HTMLCanvasElement, opts: SceneOptions): Scene {
  const { model, show, env, images, onState } = opts;
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) throw new Error("scene: WebGL2 is not available");
  const g = gl;
  const { batches, materials } = mergePrims(model);
  const matData = materialTexels(materials);
  const nNodes = model.nodes.length;
  // project() runs per anchor per frame: names resolve once here. The first node of a name wins, as in nodeIndex.
  const byName = new Map<string, number>();
  model.nodes.forEach((n, i) => byName.has(n.name) || byName.set(n.name, i));
  const blendParts: { batch: number; part: Part }[] = [];
  batches.forEach((b, i) => b.blend && b.parts.forEach((part) => blendParts.push({ batch: i, part })));

  // Per-frame state, allocated once.
  const locals = restLocals(model);
  const world = new Float32Array(nNodes * 16);
  const cam = newCamera();
  const view = new Float32Array(16);
  const proj = new Float32Array(16);
  const vp = new Float32Array(16);
  const p4 = new Float32Array(4);
  const order = new Int32Array(blendParts.length);
  const depth = new Float32Array(blendParts.length);
  const exposure = (Number.isFinite(show.file.env?.exposure) ? show.file.env.exposure : 1) * EXPOSURE;

  let gpu: Gpu | null = null;
  let live = false;
  let dead = false;
  let drawn = false;
  let lastP = 0;
  let cssW = canvas.clientWidth || canvas.width;
  let cssH = canvas.clientHeight || canvas.height;
  let calls = 0;
  let triangles = 0;

  function build(): Gpu {
    const shaders: WebGLShader[] = [];
    const prog = g.createProgram();
    if (!prog) throw new Error("scene: program");
    for (const [type, src] of [
      [g.VERTEX_SHADER, VS],
      [g.FRAGMENT_SHADER, FS],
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
    const vaos = batches.map((b) => {
      const vao = g.createVertexArray();
      if (!vao) throw new Error("scene: vao");
      g.bindVertexArray(vao);
      ([[0, b.position, 3], [1, b.normal, 3], [2, b.uv, 2], [3, b.ao, 1]] as const).forEach(([loc, data, width]) => {
        buffer(g.ARRAY_BUFFER, data);
        g.enableVertexAttribArray(loc);
        g.vertexAttribPointer(loc, width, g.FLOAT, false, 0, 0);
      });
      buffer(g.ARRAY_BUFFER, b.ids);
      g.enableVertexAttribArray(4);
      g.vertexAttribIPointer(4, 2, g.UNSIGNED_SHORT, 0, 0);
      buffer(g.ELEMENT_ARRAY_BUFFER, b.index);
      return vao;
    });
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

    // units: 0 atlas, 1 node matrices, 2 materials, 3 base colour, 4 emissive
    texture(0, g.LINEAR, g.REPEAT); // no mipmaps: the atlas levels are the blur
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, env);
    const nodeTex = texture(1, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, 4, nNodes, 0, g.RGBA, g.FLOAT, null);
    texture(2, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, MATERIAL_TEXELS, materials.length, 0, g.RGBA, g.FLOAT, matData);
    const white = texture(3, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.SRGB8_ALPHA8, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    const used = new Set(batches.flatMap((b) => [b.image, b.emissiveImage]));
    const imgs = images.map((im, i) => {
      if (!im || !used.has(i)) return null;
      const t = texture(3, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
      g.texImage2D(g.TEXTURE_2D, 0, g.SRGB8_ALPHA8, g.RGBA, g.UNSIGNED_BYTE, im);
      g.generateMipmap(g.TEXTURE_2D);
      return t;
    });

    g.uniform1i(u("uEnv"), 0);
    g.uniform1i(u("uNodes"), 1);
    g.uniform1i(u("uMats"), 2);
    g.uniform1i(u("uBase"), 3);
    g.uniform1i(u("uEmit"), 4);
    const e = show.file.env;
    const levels = Math.min(e.levels, MAX_LEVELS);
    g.uniform3f(u("uAtlas"), e.levelHeight, e.levelHeight * e.levels, levels);
    const rough = new Float32Array(MAX_LEVELS);
    rough.set(e.roughness.slice(0, levels));
    g.uniform1fv(u("uRough"), rough);
    g.uniform1f(u("uScale"), e.scale);
    g.uniform1f(u("uExposure"), exposure);
    g.uniform1f(u("uSpread"), SPREAD);

    g.clearColor(0, 0, 0, 0);
    g.enable(g.DEPTH_TEST);
    g.depthFunc(g.LEQUAL);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); // premultiplied; opaque fragments write alpha 1
    g.viewport(0, 0, canvas.width, canvas.height);
    live = false;
    return { prog, shaders, buffers, vaos, textures, nodeTex, white, images: imgs, uVP: u("uVP"), uEye: u("uEye") };
  }

  function bindTextures(r: Gpu, b: Batch) {
    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_2D, (b.image !== null && r.images[b.image]) || r.white);
    g.activeTexture(g.TEXTURE4);
    g.bindTexture(g.TEXTURE_2D, (b.emissiveImage !== null && r.images[b.emissiveImage]) || r.white);
  }

  function frame(p: number) {
    lastP = p;
    drawn = true;
    const r = gpu;
    if (!r || dead || g.isContextLost()) return;
    sampleShow(show, p, locals);
    worldMatrices(model, locals, world);
    sampleCamera(show, p, cssW / Math.max(cssH, 1), cam);
    lookAt(view, cam.eye, cam.target, cam.up);
    perspective(proj, cam.fovY, cssW / Math.max(cssH, 1), NEAR, FAR);
    multiply(proj, view, vp);

    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, r.nodeTex);
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 4, nNodes, g.RGBA, g.FLOAT, world);
    g.uniformMatrix4fv(r.uVP, false, vp);
    g.uniform3fv(r.uEye, cam.eye);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    calls = 0;
    triangles = 0;

    for (let i = 0; i < batches.length; i++) {
      const b = batches[i];
      if (b.blend) continue;
      if (b.doubleSided) g.disable(g.CULL_FACE);
      else g.enable(g.CULL_FACE);
      bindTextures(r, b);
      g.bindVertexArray(r.vaos[i]);
      g.drawElements(g.TRIANGLES, b.index.length, g.UNSIGNED_INT, 0);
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
      for (let k = 0; k < blendParts.length; k++) {
        const { batch, part } = blendParts[order[k]];
        const b = batches[batch];
        if (b.doubleSided) g.disable(g.CULL_FACE);
        else g.enable(g.CULL_FACE);
        bindTextures(r, b);
        g.bindVertexArray(r.vaos[batch]);
        g.drawElements(g.TRIANGLES, part.count, g.UNSIGNED_INT, part.first * 4);
        calls++;
        triangles += part.count / 3;
      }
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
    r.vaos.forEach((v) => g.deleteVertexArray(v));
    r.buffers.forEach((b) => g.deleteBuffer(b));
    r.textures.forEach((t) => g.deleteTexture(t));
    r.shaders.forEach((s) => g.deleteShader(s));
    g.deleteProgram(r.prog);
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
      if (drawn) frame(lastP);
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
      const i = typeof node === "number" ? node : (byName.get(node) ?? -1);
      if (i < 0 || i >= nNodes) {
        out.fill(0);
        return out;
      }
      return projectToCss(out, vp, world, x, y, z, cssW, cssH, i * 16);
    },
    screenQuad(out8) {
      const s = show.screen;
      if (!s) return false;
      let front = true;
      for (let k = 0; k < 4; k++) {
        projectToCss(p4, vp, world, s.corners[k * 3], s.corners[k * 3 + 1], s.corners[k * 3 + 2], cssW, cssH, s.node * 16);
        out8[k * 2] = p4[0];
        out8[k * 2 + 1] = p4[1];
        if (!(p4[3] > 0)) front = false;
      }
      return front && quadFaces(out8);
    },
    stats() {
      return { calls, triangles, nodes: nNodes, textures: gpu ? gpu.textures.length : 0 };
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
