import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGlb, restLocals, worldMatrices, type Material, type Model } from "./glb";
import { MATERIAL_TEXELS, materialTexels, mergePrims, quadFaces, sortBackToFront } from "./scene";

const mat = (over: Partial<Material> = {}): Material => ({
  name: "m", color: [1, 0.5, 0.25, 1], metallic: 1, roughness: 0.3, emissive: [0, 0, 0], image: null, emissiveImage: null,
  alphaMode: "OPAQUE", alphaCutoff: 0.5, doubleSided: false, ...over,
});
const prim = (node: number, material: Material, x: number, color0: Float32Array | null = null) => ({
  position: Float32Array.from([x, 0, 0, x + 2, 0, 0, x, 4, 0]),
  normal: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  uv: null, joints: null, weights: null, index: Uint16Array.from([0, 1, 2]), node, skin: null,
  color: material.color, image: material.image, material, mesh: node, color0,
});

describe("mergePrims", () => {
  const a = mat();
  const glass = mat({ alphaMode: "BLEND", name: "glass" });
  const screen = mat({ emissiveImage: 0, name: "screen" });
  const model = {
    nodes: [], prims: [prim(0, a, 0), prim(1, glass, 10), prim(2, a, 20, Float32Array.from([0.5, 0, 0, 1, 0.25, 0, 0, 1, 1, 0, 0, 1])), prim(3, screen, 30)],
  } as unknown as Model;
  const { batches, materials } = mergePrims(model);

  it("groups by textures and alpha pass, opaque batches first", () => {
    expect(batches.map((b) => [b.blend, b.emissiveImage, b.parts.length])).toEqual([[false, null, 2], [false, 0, 1], [true, null, 1]]);
    expect(materials).toEqual([a, glass, screen]);
  });

  it("offsets indices, tags each vertex with its node and material, and reads COLOR_0.r as occlusion", () => {
    const b = batches[0];
    expect(Array.from(b.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Array.from(b.ids)).toEqual([0, 0, 0, 0, 0, 0, 2, 0, 2, 0, 2, 0]);
    expect(Array.from(b.ao)).toEqual([1, 1, 1, 0.5, 0.25, 1]);
    expect(b.position[9]).toBe(20);
    expect(b.parts[1]).toEqual({ node: 2, first: 3, count: 3, centre: [21, 2, 0] });
    expect(Array.from(batches[2].ids)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("packs material factors three texels a material", () => {
    const t = materialTexels(materials);
    expect(t.length).toBe(3 * MATERIAL_TEXELS * 4);
    expect(Array.from(t.subarray(12, 24))).toEqual([1, 0.5, 0.25, 1, 0, 0, 0, 1, 0.30000001192092896, 0.5, 2, 0]);
  });

  it("keeps the laptop under 12 draws: one batch for the untextured parts, one per texture", () => {
    const real = parseGlb(readFileSync(path.join(process.cwd(), "public/models/mbp13.glb")).buffer as ArrayBuffer);
    const merged = mergePrims(real);
    expect(real.prims.length).toBe(213);
    // eight images (four stickers, four windows), each in its own material, so 1 + 8 batches; nothing is blended,
    // so each batch is one draw call
    expect(merged.batches.length).toBe(9);
    expect(merged.batches.some((b) => b.blend)).toBe(false);
    expect(merged.batches.length).toBeLessThan(12);
    expect(merged.batches.filter((b) => b.image === null && b.emissiveImage === null)).toHaveLength(1);
    expect(merged.batches.reduce((n, b) => n + b.index.length, 0)).toBe(real.prims.reduce((n, p) => n + p.index.length, 0));
  });
});

describe("node matrix texture", () => {
  it("is worldMatrices' output as is: node n's column c is texel (c, n)", () => {
    const real = parseGlb(readFileSync(path.join(process.cwd(), "public/models/mbp13.glb")).buffer as ArrayBuffer);
    const world = worldMatrices(real, restLocals(real), new Float32Array(real.nodes.length * 16));
    const n = real.nodes.findIndex((x) => x.name === "Lp_LidPivot");
    const texel = (c: number, row: number) => Array.from(world.subarray((row * 4 + c) * 4, (row * 4 + c) * 4 + 4));
    expect(texel(3, n)).toEqual([real.nodes[n].t[0], real.nodes[n].t[1], real.nodes[n].t[2], 1].map(Math.fround));
  });
});

describe("sortBackToFront", () => {
  it("puts the farthest first and keeps ties stable", () => {
    const key = Float32Array.from([2, 9, 5, 9]);
    const order = Int32Array.from([0, 1, 2, 3]);
    sortBackToFront(order, key, 4);
    expect(Array.from(order)).toEqual([1, 3, 2, 0]);
  });
});

describe("quadFaces", () => {
  it("is true for a quad wound clockwise on screen (y down) and false mirrored", () => {
    expect(quadFaces([0, 0, 10, 0, 10, 5, 0, 5])).toBe(true);
    expect(quadFaces([10, 0, 0, 0, 0, 5, 10, 5])).toBe(false);
  });
});
