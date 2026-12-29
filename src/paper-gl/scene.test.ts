import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGlb, restLocals, worldMatrices, type Material, type Model } from "./glb";
import { lookAt, transformPoint } from "./math3d";
import { prepareShow, sampleShow } from "./show";
import { aimSun, CAST, fitSun, FLOOR, MATERIAL_TEXELS, materialTexels, mergePrims, sortBackToFront, SUN, VINYL } from "./scene";

const mat = (over: Partial<Material> = {}): Material => ({
  name: "m", color: [1, 0.5, 0.25, 1], metallic: 1, roughness: 0.3, emissive: [0, 0, 0], image: null, emissiveImage: null,
  alphaMode: "OPAQUE", alphaCutoff: 0.5, doubleSided: false, clearcoat: 0, clearcoatRoughness: 0, ...over,
});
const prim = (node: number, material: Material, x: number, color0: Float32Array | null = null) => ({
  position: Float32Array.from([x, 0, 0, x + 2, 0, 0, x, 4, 0]),
  normal: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  uv: null, joints: null, weights: null, index: Uint16Array.from([0, 1, 2]), node, skin: null,
  color: material.color, image: material.image, material, mesh: node, color0,
});

describe("mergePrims", () => {
  const a = mat();
  const glass = mat({ alphaMode: "BLEND", name: "glass", clearcoat: 1, clearcoatRoughness: 0.05 });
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

  it("packs material factors four texels a material, clearcoat in the last two", () => {
    const t = materialTexels(materials);
    expect(t.length).toBe(3 * MATERIAL_TEXELS * 4);
    expect(Array.from(t.subarray(16, 32))).toEqual([1, 0.5, 0.25, 1, 0, 0, 0, 1, 0.30000001192092896, 0.5, 2, 1, 0.05000000074505806, 0, 0, 0]);
    expect(t[11]).toBe(0); // no coat on the plain material
    expect([t[13], t[29], t[45]]).toEqual([0, 0, 1]); // only the lit screen mirrors nothing
    const sticker = materialTexels([mat({ name: "Lp_StkEdge" })]);
    expect(Array.from(sticker.subarray(11, 15))).toEqual([VINYL.coat, VINYL.rough, 0, VINYL.lift].map(Math.fround)); // a gloss, and a thickness for shadows
  });

  it("keeps the laptop under 12 draws: one per texture, and at most two for everything else", () => {
    const real = parseGlb(readFileSync(path.join(process.cwd(), "public/models/mbp13.glb")).buffer as ArrayBuffer);
    const merged = mergePrims(real);
    expect(real.prims.length).toBe(295);
    // ten images (four stickers, four windows, the print sheet, the guest's phone), one batch each; the rest is one batch, or two while some
    // parts (the five coloured caps) are single-sided. Nothing is blended, so each batch is one draw call
    const plain = merged.batches.filter((b) => b.image === null && b.emissiveImage === null);
    expect(new Set(plain.map((b) => b.doubleSided)).size).toBe(plain.length);
    expect(merged.batches.length).toBe(10 + plain.length);
    expect(merged.batches.some((b) => b.blend)).toBe(false);
    expect(merged.batches.length).toBeLessThan(12);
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

describe("the light", () => {
  it("is a dark studio's: one hard white lamp over a dim room, with enough off the floor to part black sides from a black page", () => {
    expect(SUN.diffuse).toBeGreaterThan(SUN.ambient);
    expect(Math.max(...SUN.colour) - Math.min(...SUN.colour)).toBeLessThan(0.15);
    expect(CAST.metal).toBeGreaterThan(CAST.matt);
    expect(FLOOR).toBeGreaterThan(0.5);
  });
});

describe("fitSun", () => {
  // three boxes 2 cm a side: one on the camera's axis, one 40 cm to the right of the picture, one above and behind the lens
  const at = [[0, 0, 0], [0.4, 0, 0], [-0.13, 0.1, 0.11]];
  const boxes = Float32Array.from(at.flatMap(() => [-0.01, -0.01, -0.01, 0.01, 0.01, 0.01]));
  const world = Float32Array.from(at.flatMap(([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]));
  const has = new Uint8Array(3).fill(1);
  const axes = new Float32Array(9), out = new Float32Array(16), p = new Float32Array(4);
  const view = lookAt(new Float32Array(16), [0, 0, 0.5], [0, 0, 0], [0, 1, 0]);
  const fit = (size = 1024) => fitSun(out, axes, boxes, has, world, view, 0.2, 0.2, 0.3, 0.6, size);
  const on = (x: number, y: number, z: number) => Array.from(transformPoint(p, out, x, y, z)).slice(0, 3);
  aimSun(axes, view);

  it("lights from the picture's upper left, on axes that are a rotation", () => {
    const [x, y, z] = Array.from(axes.subarray(6));
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
    expect(z).toBeGreaterThan(0);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) expect(axes[a * 3] * axes[b * 3] + axes[a * 3 + 1] * axes[b * 3 + 1] + axes[a * 3 + 2] * axes[b * 3 + 2]).toBeCloseTo(a === b ? 1 : 0, 5);
  });

  it("covers the part in the picture and wastes no texels on the one beside it", () => {
    expect(fit()).toBe(true);
    for (let k = 0; k < 8; k++) for (const v of on(k & 1 ? 0.01 : -0.01, k & 2 ? 0.01 : -0.01, k & 4 ? 0.01 : -0.01)) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
    expect(on(0.4, 0, 0)[0]).toBeGreaterThan(1);
    expect(1 / Math.hypot(out[0], out[4], out[8])).toBeLessThan((0.035 + 2 * CAST.far) * 1.25); // metres across: the box, the edges, one step
  });

  it("keeps in its depth a part outside the picture that stands in the light, nearer the lamp", () => {
    fit();
    const [, , caster] = on(-0.13, 0.1, 0.11), [, , lit] = on(0, 0, 0);
    expect(caster).toBeGreaterThan(0);
    expect(caster).toBeLessThan(lit);
  });

  it("moves by whole texels when a part does", () => {
    fit(512);
    const size = out[0], from = out[12];
    world[12] = 0.0031;
    fit(512);
    world[12] = 0;
    expect(out[0]).toBe(size);
    expect(((out[12] - from) * 512) % 1).toBeCloseTo(0, 2);
    expect(out[12]).not.toBe(from);
  });

  it("says no when nothing is in the picture", () => {
    expect(fitSun(out, axes, boxes, new Uint8Array(3), world, view, 0.2, 0.2, 0.3, 0.6, 1024)).toBe(false);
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

describe("stickers in the film", () => {
  it("never dip into the lid deeper than their depth step lifts them (VINYL.lift)", () => {
    const model = parseGlb(readFileSync(path.join(process.cwd(), "public/models/mbp13.glb")).buffer as ArrayBuffer);
    const show = prepareShow(JSON.parse(readFileSync(path.join(process.cwd(), "public/models/mbp13.json"), "utf8")), model);
    const local = restLocals(model), world = new Float32Array(model.nodes.length * 16);
    const lid = model.nodes.findIndex((n) => n.name === "Lp_LidShell") * 16;
    /** A node's height over the lid's middle, along the lid's own y, in the lid's metres. */
    const height = (p: number, m: number) => {
      sampleShow(show, p, local, false);
      worldMatrices(model, local, world);
      let d = 0, q = 0;
      for (let k = 0; k < 3; k++) {
        d += world[lid + 4 + k] * (world[m + 12 + k] - world[lid + 12 + k]);
        q += world[lid + 4 + k] ** 2;
      }
      return d / q;
    };
    let dip = 0;
    model.nodes.forEach((n, i) => {
      if (!n.name.startsWith("Lp_Stk_")) return;
      const rest = height(0, i * 16);
      for (let p = 0; p < 0.79; p += 0.01) dip = Math.max(dip, rest - height(p, i * 16)); // from there on the lid is put together again, and they fly in
    });
    expect(dip).toBeLessThan(VINYL.lift);
  });
});

describe("baked occlusion in the laptop (tools/bake-ao.mjs)", () => {
  const real = parseGlb(readFileSync(path.join(process.cwd(), "public/models/mbp13.glb")).buffer as ArrayBuffer);
  const of = (node: string) => real.prims.filter((p) => real.nodes[p.node].name === node);
  const mean = (c: Float32Array) => {
    let s = 0;
    for (let v = 0; v < c.length; v += 4) s += c[v];
    return s / (c.length / 4);
  };

  it("gives every primitive a grey COLOR_0 in 0..1, or none at all to a sticker", () => {
    for (const p of real.prims) {
      // stickers are put on the lid after the bake (tools/stickers) and lie open to the light: none reads as 1
      if (!p.color0) {
        expect(real.nodes[p.node].name).toMatch(/^Lp_(Stk_|Ballot|Ink)/);
        continue;
      }
      const c = p.color0;
      expect(c.length).toBe((p.position.length / 3) * 4);
      for (let v = 0; v < c.length; v += 4) {
        expect(c[v]).toBe(c[v + 1]);
        expect(c[v]).toBeGreaterThan(0.3);
        expect(c[v]).toBeLessThanOrEqual(1);
      }
    }
  });

  it("leaves lit surfaces at 1 and shades the gaps", () => {
    for (const p of real.prims) if (p.color0 && (p.material.emissive.some((e) => e > 0) || p.material.emissiveImage !== null)) expect(mean(p.color0)).toBe(1);
    expect(mean(of("Lp_Key_r1_03")[0].color0!)).toBeLessThan(0.9); // keycap sides in their wells
    expect(mean(of("Lp_LidShell")[0].color0!)).toBeGreaterThan(0.9); // the big flat lid stays clean
  });
});
