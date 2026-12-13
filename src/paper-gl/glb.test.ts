import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TRS, bounds, jointMatrices, nodeIndex, parseGlb, poseAt, restLocals, worldMatrices, type Model } from "./glb";

/** The real exports from design/blender/counter.blend. */
function load(name: string) {
  const file = readFileSync(path.resolve(__dirname, "../../public/models", `${name}.glb`));
  return parseGlb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
}
const size = (b: ReturnType<typeof bounds>) => b.max.map((v, i) => v - b.min[i]);

describe("parseGlb", () => {
  it("reads the banner: one skinned sheet of two panels, its texture and a two-second fold", () => {
    const m = load("siteos");
    expect(m.prims).toHaveLength(1);
    const [sheet] = m.prims;
    expect(sheet.position).toHaveLength(6 * 3);
    expect(sheet.index).toHaveLength(2 * 6);
    expect(sheet.uv).toHaveLength(6 * 2);
    expect(sheet.joints).toHaveLength(6 * 4);
    expect(m.skins[0].joints).toHaveLength(2);
    expect(m.images[sheet.image ?? -1].mime).toBe("image/webp");
    expect(m.duration).toBeCloseTo(2, 3);
  });

  it("reads the exported paper", () => {
    for (const name of ["siteos"]) {
      const m = load(name);
      expect(m.prims.length, name).toBeGreaterThan(0);
      for (const p of m.prims) expect(Math.max(...Array.from(p.index)), name).toBeLessThan(p.position.length / 3);
    }
  });

  it("rejects what is not a GLB", () => {
    expect(() => parseGlb(new ArrayBuffer(8))).toThrow(/not a binary glTF/);
    expect(() => parseGlb(new Uint8Array(64).buffer)).toThrow(/not a binary glTF/);
    const cut = readFileSync(path.resolve(__dirname, "../../public/models/siteos.glb"));
    expect(() => parseGlb(cut.buffer.slice(cut.byteOffset, cut.byteOffset + 200) as ArrayBuffer)).toThrow(/truncated/);
  });
});

describe("poseAt", () => {
  it("folds the banner: flat at rest, standing mid-way, lying over itself at the end", () => {
    const m = load("siteos");
    const [w0, , d0] = size(bounds(m, poseAt(m, 0)));
    const [, hMid] = size(bounds(m, poseAt(m, m.duration / 2)));
    const [w1, h1, d1] = size(bounds(m, poseAt(m, m.duration)));
    expect(w0).toBeCloseTo(0.433, 2); // a 42 x 26 cm sheet turned 3 degrees on the counter
    expect(size(bounds(m, poseAt(m, 0)))[1]).toBeLessThan(1e-4);
    expect(hMid).toBeGreaterThan(0.05);
    expect(h1).toBeLessThan(0.02);
    expect(d1).toBeLessThan(d0 * 0.75);
    expect(w1).toBeCloseTo(w0, 2);
  });

  it("clamps outside the clip and survives a non-finite time", () => {
    const m = load("siteos");
    expect(Array.from(poseAt(m, -5)[m.skins[0].joints[1]])).toEqual(Array.from(poseAt(m, 0)[m.skins[0].joints[1]]));
    expect(Array.from(poseAt(m, 99)[m.skins[0].joints[1]])).toEqual(Array.from(poseAt(m, m.duration)[m.skins[0].joints[1]]));
    for (const v of poseAt(m, NaN).flatMap((x) => Array.from(x))) expect(Number.isFinite(v)).toBe(true);
  });

  it("moves both panels as one sheet at rest: every joint matrix is the same placement", () => {
    const m = load("siteos");
    const jm = jointMatrices(m, 0, poseAt(m, 0));
    expect(jm).toHaveLength(2 * 16);
    for (let i = 0; i < 16; i++) expect(jm[16 + i]).toBeCloseTo(jm[i], 5);
  });
});

/** Wraps a JSON object and a binary blob into a GLB, each chunk padded to four bytes as the spec asks. */
function glb(json: object, bin: Uint8Array): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jlen = Math.ceil(text.length / 4) * 4;
  const blen = Math.ceil(bin.length / 4) * 4;
  const out = new Uint8Array(28 + jlen + blen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, jlen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jlen);
  out.set(text, 20);
  dv.setUint32(20 + jlen, blen, true);
  dv.setUint32(24 + jlen, 0x004e4942, true);
  out.set(bin, 28 + jlen);
  return out.buffer;
}

/**
 * One triangle in quantized form, the way KHR_mesh_quantization writes it: int16 positions (not normalized,
 * padded to an 8-byte stride), int8 normals, uint8 UVs and uint16 RGB colours (normalized), uint8 indices.
 * Nodes: 0 "Root" (extras, children [1]), 1 unnamed and STEP-animated, 2 a matrix node. 0 and 1 share mesh 0,
 * whose second primitive has no material.
 */
function quantized(json: Record<string, unknown> = {}): ArrayBuffer {
  const bin = new Uint8Array(108);
  const dv = new DataView(bin.buffer);
  [[1, 2, -3], [4, 5, 6], [0, 0, 0]].forEach((v, k) => v.forEach((c, i) => dv.setInt16(k * 8 + i * 2, c, true)));
  [[127, 0, -128], [-64, 0, 0], [0, 127, 0]].forEach((v, k) => v.forEach((c, i) => dv.setInt8(24 + k * 4 + i, c)));
  [[255, 0], [51, 255], [0, 0]].forEach((v, k) => v.forEach((c, i) => dv.setUint8(36 + k * 4 + i, c)));
  [[65535, 0, 32768], [0, 0, 0], [0, 0, 0]].forEach((v, k) => v.forEach((c, i) => dv.setUint16(48 + k * 8 + i * 2, c, true)));
  [0, 1, 2].forEach((c, i) => dv.setUint8(72 + i, c));
  [0, 1].forEach((c, i) => dv.setFloat32(76 + i * 4, c, true));
  [0, 0, 0, 1, 2, 3].forEach((c, i) => dv.setFloat32(84 + i * 4, c, true));
  const attributes = { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 };
  return glb(
    {
      asset: { version: "2.0" },
      extensionsUsed: ["KHR_mesh_quantization", "KHR_materials_emissive_strength"],
      extensionsRequired: ["KHR_mesh_quantization"],
      scene: 0,
      scenes: [{ nodes: [0, 2] }],
      nodes: [
        { name: "Root", extras: { part: "lid" }, children: [1], mesh: 0, translation: [0, 1, 0], rotation: [0, 0.7071068, 0, 0.7071068] },
        { mesh: 0, translation: [2, 0, 0], scale: [2, 2, 2] },
        { name: "Fixed", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1] },
      ],
      meshes: [{ primitives: [{ attributes, indices: 4, material: 0 }, { attributes, indices: 4 }] }],
      materials: [
        {
          name: "Glow",
          emissiveFactor: [0.5, 0.25, 1],
          extensions: { KHR_materials_emissive_strength: { emissiveStrength: 2 } },
          alphaMode: "BLEND",
          doubleSided: true,
          pbrMetallicRoughness: { metallicFactor: 0 },
        },
      ],
      buffers: [{ byteLength: 108 }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 24, byteStride: 8 },
        { buffer: 0, byteOffset: 24, byteLength: 12, byteStride: 4 },
        { buffer: 0, byteOffset: 36, byteLength: 12, byteStride: 4 },
        { buffer: 0, byteOffset: 48, byteLength: 24, byteStride: 8 },
        { buffer: 0, byteOffset: 72, byteLength: 3 },
        { buffer: 0, byteOffset: 76, byteLength: 8 },
        { buffer: 0, byteOffset: 84, byteLength: 24 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5122, count: 3, type: "VEC3" },
        { bufferView: 1, componentType: 5120, normalized: true, count: 3, type: "VEC3" },
        { bufferView: 2, componentType: 5121, normalized: true, count: 3, type: "VEC2" },
        { bufferView: 3, componentType: 5123, normalized: true, count: 3, type: "VEC3" },
        { bufferView: 4, componentType: 5121, count: 3, type: "SCALAR" },
        { bufferView: 5, componentType: 5126, count: 2, type: "SCALAR" },
        { bufferView: 6, componentType: 5126, count: 2, type: "VEC3" },
      ],
      animations: [
        { channels: [{ sampler: 0, target: { node: 1, path: "translation" } }], samplers: [{ input: 5, output: 6, interpolation: "STEP" }] },
      ],
      ...json,
    },
    bin,
  );
}

const near = (a: ArrayLike<number>, b: ArrayLike<number>, eps = 1e-6) => {
  expect(a.length).toBe(b.length);
  for (let i = 0; i < a.length; i++) expect(Math.abs(a[i] - b[i]), `index ${i}`).toBeLessThan(eps);
};

describe("nodes", () => {
  it("keeps names, extras and parents, and finds a node by name", () => {
    const m = parseGlb(quantized());
    expect(m.nodes.map((n) => n.name)).toEqual(["Root", "", "Fixed"]);
    expect(m.nodes[0].extras).toEqual({ part: "lid" });
    expect(m.nodes[1].extras).toBeNull();
    expect(m.nodes.map((n) => n.parent)).toEqual([-1, 0, -1]);
    expect(nodeIndex(m, "Fixed")).toBe(2);
    expect(nodeIndex(m, "Nope")).toBe(-1);
  });
});

describe("materials", () => {
  it("reads factors with glTF defaults, folds emissive strength in and shares one default", () => {
    const m = parseGlb(quantized());
    expect(m.materials).toHaveLength(1);
    expect(m.materials[0]).toEqual({
      name: "Glow",
      color: [1, 1, 1, 1],
      metallic: 0,
      roughness: 1,
      emissive: [1, 0.5, 2],
      image: null,
      emissiveImage: null,
      alphaMode: "BLEND",
      alphaCutoff: 0.5,
      doubleSided: true,
    });
    expect(m.prims).toHaveLength(4);
    expect(m.prims[0].material).toBe(m.materials[0]);
    expect(m.prims[1].material).toBe(m.prims[3].material);
    expect(m.prims[1].material).toMatchObject({ metallic: 1, roughness: 1, emissive: [0, 0, 0], alphaMode: "OPAQUE", doubleSided: false });
    expect(m.prims.map((p) => p.mesh)).toEqual([0, 0, 0, 0]);
    expect(m.prims.map((p) => p.node)).toEqual([0, 0, 1, 1]);
  });
});

describe("quantized attributes", () => {
  it("turns integer attributes into floats as the glTF spec says, colours with alpha 1", () => {
    const [p] = parseGlb(quantized()).prims;
    near(p.position, [1, 2, -3, 4, 5, 6, 0, 0, 0]);
    near(p.normal!, [1, 0, -1, -64 / 127, 0, 0, 0, 1, 0]);
    near(p.uv!, [1, 0, 51 / 255, 1, 0, 0]);
    near(p.color0!, [1, 0, 32768 / 65535, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(Array.from(p.index)).toEqual([0, 1, 2]);
  });

  it("leaves color0 null when the mesh has no vertex colours", () => {
    for (const p of load("siteos").prims) expect(p.color0).toBeNull();
  });
});

describe("extensionsRequired", () => {
  it("refuses a required extension it cannot honour, by name", () => {
    expect(() => parseGlb(quantized({ extensionsRequired: ["KHR_draco_mesh_compression"] }))).toThrow(/KHR_draco_mesh_compression/);
  });
});

describe("STEP animation", () => {
  it("holds the previous key until the next one", () => {
    const m = parseGlb(quantized());
    expect(m.tracks[0].interpolation).toBe("STEP");
    // Node 1 sits under Root (up 1, turned 90 degrees about y), so its own [1, 2, 3] lands at [3, 3, -1].
    const at = (t: number) => Array.from(poseAt(m, t)[1]).slice(12, 15);
    near(at(0.5), [0, 1, 0]);
    near(at(0.99), [0, 1, 0]);
    near(at(1), [3, 3, -1]);
  });
});

describe("worldMatrices", () => {
  const same = (m: Model) => {
    const world = worldMatrices(m, restLocals(m), new Float32Array(m.nodes.length * 16));
    poseAt(m, 0).forEach((w, i) => near(world.subarray(i * 16, i * 16 + 16), w));
  };

  it("matches poseAt at rest, matrix nodes included", () => {
    const m = parseGlb(quantized({ animations: [] }));
    expect(restLocals(m)).toHaveLength(3 * TRS);
    expect(Array.from(m.order)).toEqual([0, 1, 2]);
    same(m);
    same(load("mbp13"));
    same(load("siteos"));
  });

  it("matches poseAt in an animated state", () => {
    const m = load("siteos");
    expect(m.tracks.length).toBeGreaterThan(0);
    // past the end every track holds its last key, so the locals can be read straight off the tracks
    const locals = restLocals(m);
    for (const tr of m.tracks) {
      const w = tr.path === "rotation" ? 4 : 3;
      const at = tr.path === "translation" ? 0 : tr.path === "rotation" ? 3 : 7;
      locals.set(tr.values.subarray(tr.values.length - w), tr.node * TRS + at);
    }
    const world = worldMatrices(m, locals, new Float32Array(m.nodes.length * 16));
    poseAt(m, 1e9).forEach((w, i) => near(world.subarray(i * 16, i * 16 + 16), w, 1e-5));
  });

  it("follows the locals it is given: parents before children", () => {
    const m = parseGlb(quantized({ animations: [] }));
    const locals = restLocals(m);
    locals[0 * TRS + 1] = 5; // Root up 5 instead of 1
    const world = worldMatrices(m, locals, new Float32Array(3 * 16));
    near(world.subarray(16 + 12, 16 + 15), [0, 5, -2]);
  });

  it("allocates no typed arrays when called again and again", () => {
    const m = load("mbp13");
    const locals = restLocals(m);
    const out = new Float32Array(m.nodes.length * 16);
    const Real = globalThis.Float32Array;
    let made = 0;
    globalThis.Float32Array = new Proxy(Real, {
      construct(target, args, newTarget) {
        made++;
        return Reflect.construct(target, args, newTarget);
      },
    });
    try {
      for (let k = 0; k < 1000; k++) expect(worldMatrices(m, locals, out)).toBe(out);
    } finally {
      globalThis.Float32Array = Real;
    }
    expect(made).toBe(0);
    expect(restLocals(m, locals)).toBe(locals);
  });
});

describe("mbp13.glb", () => {
  it("has what the laptop scene relies on", () => {
    const m = load("mbp13");
    expect(m.nodes).toHaveLength(137);
    expect(m.nodes[nodeIndex(m, "Lp_LidPivot")].children).toHaveLength(20);
    expect(nodeIndex(m, "Lp_TopCase")).toBeGreaterThanOrEqual(0);
    // the boot screen rides the lid: a cover over the windows, the mark, and the progress bar's track and fill
    const lid = nodeIndex(m, "Lp_LidPivot");
    for (const name of ["Lp_BootCover", "Lp_BootMark", "Lp_BootTrack", "Lp_BootFill"]) expect(m.nodes[nodeIndex(m, name)]?.parent, name).toBe(lid);
    expect(m.prims).toHaveLength(213);
    expect(m.materials).toHaveLength(42);
    for (const p of m.prims) {
      expect(p.normal).not.toBeNull();
      expect(Math.max(...Array.from(p.index))).toBeLessThan(p.position.length / 3);
    }
    expect(m.materials.some((x) => x.metallic === 1)).toBe(true);
    expect(m.materials.some((x) => x.emissive.some((v) => v > 0))).toBe(true);
    // Eight WebP images: the four lid stickers are base colours, the four app windows are emissive, one image each.
    expect(m.images.map((x) => x.mime)).toEqual(Array(8).fill("image/webp"));
    const names = (k: "image" | "emissiveImage") => m.materials.filter((x) => x[k] !== null).map((x) => x.name).sort();
    expect(names("image")).toEqual(["Lp_StkMat_arus", "Lp_StkMat_pixy", "Lp_StkMat_siteos", "Lp_StkMat_takar"]);
    expect(names("emissiveImage")).toEqual(["Lp_WinMat_arus", "Lp_WinMat_pixy", "Lp_WinMat_siteos", "Lp_WinMat_takar"]);
    const used = m.materials.flatMap((x) => [x.image, x.emissiveImage]).filter((i) => i !== null);
    expect(new Set(used).size).toBe(8);
  });
});
