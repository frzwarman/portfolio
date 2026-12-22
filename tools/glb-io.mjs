// Read and write a binary glTF as { json, views }: views[i] is bufferView i's bytes. writeGlb repacks the one
// buffer from the views in order (4-byte aligned), so a tool edits bytes per view and never tracks offsets.
// Node only, no dependencies. ponytail: one buffer, no external .bin; what tools/ needs for mbp13.glb.
import { readFileSync, writeFileSync } from "node:fs";

const GLTF = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;

export function readGlb(file) {
  const buf = readFileSync(file);
  if (buf.readUInt32LE(0) !== GLTF) throw new Error(`${file}: not a binary glTF`);
  let json = null, bin = null;
  for (let off = 12; off + 8 <= buf.length; ) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(body.toString("utf8"));
    else if (type === BIN_CHUNK) bin = body;
    off += 8 + len;
  }
  if (!json || !bin) throw new Error(`${file}: missing JSON or BIN chunk`);
  if ((json.buffers ?? []).length !== 1 || json.buffers[0].uri) throw new Error(`${file}: expected one embedded buffer`);
  const views = json.bufferViews.map((v) => Uint8Array.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)));
  return { json, views };
}

export function writeGlb(file, { json, views }) {
  const pad4 = (n) => (n + 3) & ~3;
  let off = 0;
  views.forEach((bytes, i) => {
    json.bufferViews[i].byteOffset = off;
    json.bufferViews[i].byteLength = bytes.length;
    off = pad4(off + bytes.length);
  });
  json.buffers[0].byteLength = off;
  const bin = Buffer.alloc(off);
  views.forEach((bytes, i) => bin.set(bytes, json.bufferViews[i].byteOffset));
  const text = Buffer.from(JSON.stringify(json), "utf8");
  const jsonChunk = Buffer.alloc(pad4(text.length), 0x20);
  text.copy(jsonChunk);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(GLTF, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
  const ch = (len, type) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(len, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  writeFileSync(file, Buffer.concat([head, ch(jsonChunk.length, JSON_CHUNK), jsonChunk, ch(bin.length, BIN_CHUNK), bin]));
}

/**
 * Drop the accessors in `drop` (a Set of indices) and every bufferView only they used; renumbers the references in
 * meshes, skins and animations. It does not know sparse accessors, morph targets or compressed meshes (this model has none).
 */
export function dropAccessors(glb, drop) {
  const { json } = glb;
  const accMap = [];
  json.accessors = json.accessors.filter((a, i) => (drop.has(i) ? (accMap[i] = -1, false) : (accMap[i] = i - [...drop].filter((d) => d < i).length, true)));
  const fixAcc = (i) => (i === undefined ? i : accMap[i]);
  for (const m of json.meshes ?? [])
    for (const p of m.primitives) {
      for (const k of Object.keys(p.attributes)) {
        if (accMap[p.attributes[k]] < 0) delete p.attributes[k];
        else p.attributes[k] = accMap[p.attributes[k]];
      }
      p.indices = fixAcc(p.indices);
    }
  for (const s of json.skins ?? []) s.inverseBindMatrices = fixAcc(s.inverseBindMatrices);
  for (const a of json.animations ?? []) for (const s of a.samplers) (s.input = fixAcc(s.input)), (s.output = fixAcc(s.output));
  // views nobody references any more go too
  const used = new Set([...json.accessors.map((a) => a.bufferView), ...(json.images ?? []).map((im) => im.bufferView)]);
  const viewMap = [];
  let n = 0;
  json.bufferViews.forEach((_, i) => (viewMap[i] = used.has(i) ? n++ : -1));
  json.bufferViews = json.bufferViews.filter((_, i) => viewMap[i] >= 0);
  glb.views = glb.views.filter((_, i) => viewMap[i] >= 0);
  for (const a of json.accessors) a.bufferView = viewMap[a.bufferView];
  for (const im of json.images ?? []) im.bufferView = viewMap[im.bufferView];
}

/** Drop the materials no part is made of; renumbers the references. */
export function dropMaterials({ json }) {
  const parts = json.meshes.flatMap((m) => m.primitives), used = json.materials.filter((_, i) => parts.some((p) => p.material === i));
  for (const p of parts) if (p.material !== undefined) p.material = used.indexOf(json.materials[p.material]);
  json.materials = used;
}

/** Read an accessor as a Float32Array (floats only; the tools read POSITION, NORMAL and indices). */
export function readAccessor({ json, views }, i) {
  const a = json.accessors[i];
  const v = json.bufferViews[a.bufferView];
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const Ctor = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
  const elem = width * Ctor.BYTES_PER_ELEMENT, stride = v.byteStride ?? elem;
  const src = views[a.bufferView];
  const out = new Ctor(a.count * width);
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const get = { 5121: "getUint8", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
  for (let k = 0; k < a.count; k++)
    for (let c = 0; c < width; c++) out[k * width + c] = dv[get]((a.byteOffset ?? 0) + k * stride + c * Ctor.BYTES_PER_ELEMENT, true);
  return out;
}
