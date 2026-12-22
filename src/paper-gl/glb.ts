/**
 * A small binary glTF (.glb) reader for the folding papers (design/blender/counter.blend) and the laptop
 * (public/models/mbp13.glb), plus the pose maths to scrub them. Pure: nothing here touches the DOM or WebGL.
 *
 * It reads what those files contain and no more: triangle meshes with one UV set and an optional COLOR_0,
 * vertex attributes as float or as (normalized) 8/16-bit integers (KHR_mesh_quantization), strided buffer
 * views, node names, extras and hierarchies, skins, embedded images, metallic-roughness material factors
 * (emissive scaled by KHR_materials_emissive_strength, KHR_materials_clearcoat's two factors, base colour and
 * emissive textures, alpha mode),
 * and LINEAR / STEP animation of translation, rotation and scale.
 * Any other extension in extensionsRequired throws; extensions that are only used are ignored.
 * ponytail: no sparse accessors, morph targets, cameras, texture transforms or CUBICSPLINE; each throws or
 * is ignored. Add them here if a model ever needs them.
 *
 * Two pose paths: poseAt allocates fresh matrices (fine for a paper), restLocals + worldMatrices write
 * into arrays the caller keeps (for a scene that poses every frame).
 *
 * glTF is y-up and its matrices are column-major, ready for uniformMatrix4fv.
 */

export type Mat4 = Float32Array;
type Vec = readonly number[];

export type Primitive = {
  position: Float32Array;
  normal: Float32Array | null;
  uv: Float32Array | null;
  /** Four joint indices per vertex (into the skin's joint list), or null for a rigid mesh. */
  joints: Uint16Array | null;
  weights: Float32Array | null;
  index: Uint16Array | Uint32Array;
  /** The node that carries the mesh. A rigid mesh moves with it; a skinned one ignores it. */
  node: number;
  skin: number | null;
  /** Base colour factor, linear RGBA. Same as material.color. */
  color: [number, number, number, number];
  /** Index into `Model.images`, or null for a plain colour. Same as material.image. */
  image: number | null;
  /** The primitive's material, or one shared default object when it has none. */
  material: Material;
  /** The glTF mesh it came from: nodes that share a mesh can share GPU buffers. */
  mesh: number;
  /** Vertex colour, four floats per vertex (RGB gets alpha 1), or null. */
  color0: Float32Array | null;
};

export type Material = {
  name: string;
  /** Base colour factor, linear RGBA. */
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  /** Linear, already multiplied by KHR_materials_emissive_strength. */
  emissive: [number, number, number];
  /** Index into `Model.images` of the base colour texture. */
  image: number | null;
  /** Index into `Model.images` of the emissive texture. */
  emissiveImage: number | null;
  alphaMode: "OPAQUE" | "MASK" | "BLEND";
  alphaCutoff: number;
  doubleSided: boolean;
  /** KHR_materials_clearcoat: the coat's strength (0 = none, the glTF default) and roughness. Textures are ignored. */
  clearcoat: number;
  clearcoatRoughness: number;
};

export type Track = {
  node: number;
  path: "translation" | "rotation" | "scale";
  interpolation: "LINEAR" | "STEP";
  times: Float32Array;
  values: Float32Array;
};
export type Node = {
  /** "" when the file gives none. */
  name: string;
  /** The node's glTF extras when they are an object (Blender custom properties land here), else null. */
  extras: Record<string, unknown> | null;
  /** -1 for a root. */
  parent: number;
  t: Vec;
  r: Vec;
  s: Vec;
  matrix: Mat4 | null;
  children: number[];
};

export type Model = {
  nodes: Node[];
  roots: number[];
  /** Every node once, parents before children: the walk order of worldMatrices. */
  order: Int32Array;
  materials: Material[];
  prims: Primitive[];
  skins: { joints: number[]; inverseBind: Float32Array }[];
  images: { mime: string; bytes: Uint8Array }[];
  tracks: Track[];
  /** Seconds: the last key of any track. */
  duration: number;
};

const GLTF = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as const;
/** The largest value of each normalizable component type: glTF 2.0 section 3.11. */
const NORM_MAX: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
/** Required extensions this reader honours. */
const SUPPORTED = new Set(["EXT_texture_webp", "KHR_materials_emissive_strength", "KHR_mesh_quantization"]);

const DEFAULT_MATERIAL: Material = readMaterial({}, () => null);

function readMaterial(m: any, source: (texture: any) => number | null): Material {
  const pbr = m.pbrMetallicRoughness ?? {};
  const e: number[] = m.emissiveFactor ?? [0, 0, 0];
  const k: number = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
  const cc = m.extensions?.KHR_materials_clearcoat ?? {};
  return {
    name: m.name ?? "",
    color: pbr.baseColorFactor ?? [1, 1, 1, 1],
    metallic: pbr.metallicFactor ?? 1,
    roughness: pbr.roughnessFactor ?? 1,
    emissive: [e[0] * k, e[1] * k, e[2] * k],
    image: source(pbr.baseColorTexture),
    emissiveImage: source(m.emissiveTexture),
    alphaMode: m.alphaMode ?? "OPAQUE",
    alphaCutoff: m.alphaCutoff ?? 0.5,
    doubleSided: m.doubleSided ?? false,
    clearcoat: cc.clearcoatFactor ?? 0,
    clearcoatRoughness: cc.clearcoatRoughnessFactor ?? 0,
  };
}

export function parseGlb(buf: ArrayBuffer): Model {
  const dv = new DataView(buf);
  if (dv.byteLength < 20 || dv.getUint32(0, true) !== GLTF) throw new Error("glb: not a binary glTF file");
  let json: any = null;
  let bin: ArrayBuffer | null = null;
  for (let off = 12; off + 8 <= dv.byteLength; ) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    if (off + 8 + len > dv.byteLength) throw new Error("glb: truncated chunk");
    const body = buf.slice(off + 8, off + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(body));
    else if (type === BIN_CHUNK) bin = body;
    off += 8 + len;
  }
  if (!json || !bin) throw new Error("glb: missing JSON or BIN chunk");
  const data = bin;
  for (const ext of json.extensionsRequired ?? [])
    if (!SUPPORTED.has(ext)) throw new Error(`glb: required extension ${ext} is not supported`);

  const view = (i: number) => {
    const v = json.bufferViews?.[i];
    if (!v) throw new Error(`glb: no bufferView ${i}`);
    return v as { byteOffset?: number; byteLength: number; byteStride?: number };
  };
  function accessor(i: number) {
    const a = json.accessors?.[i];
    const Ctor = ARRAYS[a?.componentType as keyof typeof ARRAYS];
    const width = WIDTH[a?.type];
    if (!a || !Ctor || !width || a.sparse || a.bufferView === undefined) throw new Error(`glb: unsupported accessor ${i}`);
    const v = view(a.bufferView);
    const elem = width * Ctor.BYTES_PER_ELEMENT;
    const stride = v.byteStride ?? elem; // quantized attributes are padded to four bytes, so a stride is common
    if (stride < elem) throw new Error(`glb: accessor ${i} is wider than its stride`);
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (a.count && start + (a.count - 1) * stride + elem > data.byteLength) throw new Error(`glb: accessor ${i} runs past the buffer`);
    if (stride === elem) return new Ctor(data.slice(start, start + a.count * elem)); // slice: the copy is aligned whatever the offset was
    const packed = new Uint8Array(a.count * elem);
    const src = new Uint8Array(data);
    for (let k = 0; k < a.count; k++) packed.set(src.subarray(start + k * stride, start + k * stride + elem), k * elem);
    return new Ctor(packed.buffer);
  }
  const floats = (i: number) => {
    const a = accessor(i);
    if (!(a instanceof Float32Array)) throw new Error(`glb: accessor ${i} is not float`);
    return a;
  };
  /** A vertex attribute as floats: integers are normalized as the glTF spec says, or cast when not normalized. */
  const attribute = (i: number) => {
    const raw = accessor(i);
    if (raw instanceof Float32Array) return raw;
    const out = Float32Array.from(raw);
    const { componentType, normalized } = json.accessors[i];
    if (!normalized) return out;
    const max = NORM_MAX[componentType];
    if (!max) throw new Error(`glb: accessor ${i} cannot be normalized`);
    const signed = componentType === 5120 || componentType === 5122;
    for (let k = 0; k < out.length; k++) out[k] = signed ? Math.max(out[k] / max, -1) : out[k] / max;
    return out;
  };
  const rgba = (i: number) => {
    const c = attribute(i);
    if (json.accessors[i].type === "VEC4") return c;
    const out = new Float32Array((c.length / 3) * 4);
    for (let v = 0; v < c.length / 3; v++) out.set([c[v * 3], c[v * 3 + 1], c[v * 3 + 2], 1], v * 4);
    return out;
  };

  const nodes: Node[] = (json.nodes ?? []).map((n: any) => ({
    name: n.name ?? "",
    extras: n.extras && typeof n.extras === "object" && !Array.isArray(n.extras) ? n.extras : null,
    parent: -1,
    t: n.translation ?? [0, 0, 0],
    r: n.rotation ?? [0, 0, 0, 1],
    s: n.scale ?? [1, 1, 1],
    matrix: n.matrix ? Float32Array.from(n.matrix) : null,
    children: n.children ?? [],
  }));

  nodes.forEach((n, i) => n.children.forEach((c) => nodes[c] && (nodes[c].parent = i)));
  // Parents before children, from every parentless node (not only the scene's roots); `seen` breaks cycles.
  const order: number[] = [];
  const seen = new Set<number>();
  const walk = (i: number) => {
    if (!nodes[i] || seen.has(i)) return;
    seen.add(i);
    order.push(i);
    nodes[i].children.forEach(walk);
  };
  nodes.forEach((n, i) => n.parent < 0 && walk(i));

  const imageOf = (textureInfo: any): number | null => {
    if (textureInfo?.index === undefined) return null;
    const tex = json.textures?.[textureInfo.index];
    return tex?.extensions?.EXT_texture_webp?.source ?? tex?.source ?? null;
  };
  const materials: Material[] = (json.materials ?? []).map((m: any) => readMaterial(m, imageOf));

  const prims: Primitive[] = [];
  (json.nodes ?? []).forEach((n: any, node: number) => {
    if (n.mesh === undefined) return;
    for (const p of json.meshes[n.mesh].primitives) {
      if ((p.mode ?? 4) !== 4 || p.attributes.POSITION === undefined) continue; // triangles only
      const position = attribute(p.attributes.POSITION);
      const rawIndex = p.indices === undefined ? Uint32Array.from({ length: position.length / 3 }, (_, i) => i) : accessor(p.indices);
      const material = materials[p.material] ?? DEFAULT_MATERIAL;
      const skinned = n.skin !== undefined && p.attributes.JOINTS_0 !== undefined && p.attributes.WEIGHTS_0 !== undefined;
      prims.push({
        position,
        normal: p.attributes.NORMAL === undefined ? null : attribute(p.attributes.NORMAL),
        uv: p.attributes.TEXCOORD_0 === undefined ? null : attribute(p.attributes.TEXCOORD_0),
        joints: skinned ? Uint16Array.from(accessor(p.attributes.JOINTS_0)) : null,
        weights: skinned ? attribute(p.attributes.WEIGHTS_0) : null,
        index: rawIndex instanceof Uint32Array ? rawIndex : Uint16Array.from(rawIndex),
        node,
        skin: skinned ? n.skin : null,
        color: material.color,
        image: material.image,
        material,
        mesh: n.mesh,
        color0: p.attributes.COLOR_0 === undefined ? null : rgba(p.attributes.COLOR_0),
      });
    }
  });

  const skins = (json.skins ?? []).map((s: any) => ({ joints: s.joints as number[], inverseBind: floats(s.inverseBindMatrices) }));

  const images = (json.images ?? []).map((im: any) => {
    const v = view(im.bufferView);
    const start = v.byteOffset ?? 0;
    return { mime: (im.mimeType as string) ?? "image/png", bytes: new Uint8Array(data.slice(start, start + v.byteLength)) };
  });

  const tracks: Track[] = [];
  for (const anim of json.animations ?? [])
    for (const ch of anim.channels) {
      const s = anim.samplers[ch.sampler];
      const path = ch.target.path;
      if (ch.target.node === undefined || (path !== "translation" && path !== "rotation" && path !== "scale")) continue;
      if (s.interpolation === "CUBICSPLINE") throw new Error("glb: CUBICSPLINE animation is not supported");
      const interpolation = s.interpolation === "STEP" ? "STEP" : "LINEAR";
      tracks.push({ node: ch.target.node, path, interpolation, times: floats(s.input), values: floats(s.output) });
    }
  let duration = 0;
  for (const tr of tracks) if (tr.times.length) duration = Math.max(duration, tr.times[tr.times.length - 1]);

  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? [];
  return { nodes, roots, order: Int32Array.from(order), materials, prims, skins, images, tracks, duration };
}

/** The index of the node called `name`, or -1. */
export function nodeIndex(model: Model, name: string): number {
  return model.nodes.findIndex((n) => n.name === name);
}

/** Writes the matrix of the TRS at l[o..o+10) (translation 3, rotation x y z w, scale 3) to out[at..at+16). */
function composeAt(l: ArrayLike<number>, o: number, out: Float32Array, at: number) {
  const x = l[o + 3], y = l[o + 4], z = l[o + 5], w = l[o + 6];
  const sx = l[o + 7], sy = l[o + 8], sz = l[o + 9];
  const xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z;
  const xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z;
  const wx = 2 * w * x, wy = 2 * w * y, wz = 2 * w * z;
  out[at] = (1 - yy - zz) * sx; out[at + 1] = (xy + wz) * sx; out[at + 2] = (xz - wy) * sx; out[at + 3] = 0;
  out[at + 4] = (xy - wz) * sy; out[at + 5] = (1 - xx - zz) * sy; out[at + 6] = (yz + wx) * sy; out[at + 7] = 0;
  out[at + 8] = (xz + wy) * sz; out[at + 9] = (yz - wx) * sz; out[at + 10] = (1 - xx - yy) * sz; out[at + 11] = 0;
  out[at + 12] = l[o]; out[at + 13] = l[o + 1]; out[at + 14] = l[o + 2]; out[at + 15] = 1;
  return out;
}

function compose(t: Vec, r: Vec, s: Vec): Mat4 {
  return composeAt([...t, ...r, ...s], 0, new Float32Array(16), 0);
}

/** Floats per node in a locals array: translation 3, rotation 4 (x y z w), scale 3. */
export const TRS = 10;

/** Every node's rest TRS, TRS floats per node, into `out` when given (it must hold nodes * TRS floats). */
export function restLocals(model: Model, out?: Float32Array): Float32Array {
  const l = out ?? new Float32Array(model.nodes.length * TRS);
  model.nodes.forEach((n, i) => {
    l.set(n.t, i * TRS);
    l.set(n.r, i * TRS + 3);
    l.set(n.s, i * TRS + 7);
  });
  return l;
}

const parentScratch = new Float32Array(16);
const localScratch = new Float32Array(16);

/**
 * Every node's world matrix (16 floats per node, column-major) from `locals` (TRS floats per node), into `out`.
 * Allocates nothing, so it can run every frame. A node that carries a `matrix` keeps it and ignores its locals.
 * ponytail: a show file cannot move a matrix node; decompose the matrix at parse if one ever needs to.
 */
export function worldMatrices(model: Model, locals: Float32Array, out: Float32Array): Float32Array {
  const { nodes, order } = model;
  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    const n = nodes[i];
    if (n.matrix) localScratch.set(n.matrix);
    else composeAt(locals, i * TRS, localScratch, 0);
    if (n.parent < 0) {
      out.set(localScratch, i * 16);
      continue;
    }
    for (let c = 0; c < 16; c++) parentScratch[c] = out[n.parent * 16 + c];
    multiply(parentScratch, localScratch, out, i * 16);
  }
  return out;
}

/** out = a * b, column-major. `at` and `bAt` are offsets into `out` and `b`. */
export function multiply(a: ArrayLike<number>, b: ArrayLike<number>, out: Float32Array, at = 0, bAt = 0) {
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 4; i++)
      out[at + c * 4 + i] = a[i] * b[bAt + c * 4] + a[4 + i] * b[bAt + c * 4 + 1] + a[8 + i] * b[bAt + c * 4 + 2] + a[12 + i] * b[bAt + c * 4 + 3];
  return out;
}

/** A track's value at time t: clamped at both ends, held (STEP) or lerped between keys (quaternions by the short way). */
function sample(tr: Track, t: number): number[] {
  const w = tr.path === "rotation" ? 4 : 3;
  const n = tr.times.length;
  let k = 0;
  while (k < n - 1 && tr.times[k + 1] <= t) k++;
  const a = Array.from(tr.values.subarray(k * w, k * w + w));
  if (k >= n - 1 || !(t > tr.times[k]) || tr.interpolation === "STEP") return a;
  const f = (t - tr.times[k]) / (tr.times[k + 1] - tr.times[k]);
  const b = tr.values.subarray((k + 1) * w, (k + 1) * w + w);
  let sign = 1;
  if (w === 4 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) sign = -1;
  const out = a.map((v, i) => v + (sign * b[i] - v) * f);
  if (w === 4) {
    const len = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
    for (let i = 0; i < 4; i++) out[i] /= len;
  }
  return out;
}

/** Every node's world matrix at `time` seconds into the animation. A non-finite time reads as 0. */
export function poseAt(model: Model, time: number): Mat4[] {
  const t = Number.isFinite(time) ? time : 0;
  const local = model.nodes.map((n) => ({ t: n.t, r: n.r, s: n.s, matrix: n.matrix }));
  for (const tr of model.tracks) {
    if (!tr.times.length || !local[tr.node]) continue;
    const v = sample(tr, t);
    const l = local[tr.node];
    l.matrix = null;
    if (tr.path === "translation") l.t = v;
    else if (tr.path === "rotation") l.r = v;
    else l.s = v;
  }
  const world: Mat4[] = new Array(model.nodes.length);
  const visit = (i: number, parent: Mat4 | null) => {
    const l = local[i];
    if (!l || world[i]) return; // unknown index, or a cycle
    const m = l.matrix ?? compose(l.t, l.r, l.s);
    world[i] = parent ? multiply(parent, m, new Float32Array(16)) : m;
    for (const c of model.nodes[i].children) visit(c, world[i]);
  };
  for (const r of model.roots) visit(r, null);
  for (let i = 0; i < world.length; i++) world[i] ??= compose(local[i].t, local[i].r, local[i].s);
  return world;
}

/** The skin's joint matrices (16 floats per joint, in joint order) for a pose from `poseAt`. */
export function jointMatrices(model: Model, skin: number, world: readonly Mat4[]): Float32Array {
  const { joints, inverseBind } = model.skins[skin];
  const out = new Float32Array(joints.length * 16);
  joints.forEach((j, i) => multiply(world[j], inverseBind, out, i * 16, i * 16));
  return out;
}

/** The box round every vertex in a pose, in glTF's y-up coordinates. Used to frame a model. */
export function bounds(model: Model, world: readonly Mat4[]): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of model.prims) {
    const jm = p.skin === null ? null : jointMatrices(model, p.skin, world);
    for (let v = 0; v < p.position.length / 3; v++) {
      const x = p.position[v * 3], y = p.position[v * 3 + 1], z = p.position[v * 3 + 2];
      const q = [0, 0, 0];
      const add = (m: ArrayLike<number>, at: number, w: number) => {
        for (let i = 0; i < 3; i++) q[i] += w * (m[at + i] * x + m[at + 4 + i] * y + m[at + 8 + i] * z + m[at + 12 + i]);
      };
      if (jm && p.joints && p.weights) for (let k = 0; k < 4; k++) add(jm, p.joints[v * 4 + k] * 16, p.weights[v * 4 + k]);
      else add(world[p.node], 0, 1);
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], q[i]);
        max[i] = Math.max(max[i], q[i]);
      }
    }
  }
  return { min, max };
}
