import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseGlb } from "@/paper-gl/glb";

// what tools/body.mjs promises of the model it writes
const file = readFileSync("public/models/mbp13.glb");
const model = parseGlb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const built = model.prims.filter((p) => /^Lp_(Cut|Print|PrintFoil|AluPrint|Flat_|Glow_|Dark|Blade|LensGlass)/.test(p.material.name));

describe("the laptop's model", () => {
  it("stays small enough for a first view", () => {
    expect(file.length).toBeLessThan(2.3e6);
    expect(model.prims.reduce((n, p) => n + p.index.length / 3, 0)).toBeLessThan(110_000);
  });
  it("prints everything from one sheet", () => {
    const sheets = new Set(built.filter((p) => p.image !== null).map((p) => p.image));
    expect(sheets.size).toBe(1);
    for (const p of built) if (p.image !== null) expect(p.uv?.every((v) => v >= 0 && v <= 1)).toBe(true);
  });
  it("winds every built triangle the way its corners face, so none is lit from behind", () => {
    let wrong = 0;
    for (const { position: P, normal: N, index: I } of built)
      for (let k = 0; k < I.length; k += 3) {
        const [a, b, c] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3];
        const u = [0, 1, 2].map((i) => P[b + i] - P[a + i]), v = [0, 1, 2].map((i) => P[c + i] - P[a + i]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (n.reduce((s, x, i) => s + x * (N![a + i] + N![b + i] + N![c + i]), 0) < -1e-15) wrong++;
      }
    expect(wrong).toBe(0);
  });
  it("lays the keys' letters flat: a sliver that tips over is drawn in shadow, as a scratch", () => {
    let worst = 1; // the cosine between a triangle and the dish under it
    for (const { position: P, normal: N, index: I } of model.prims.filter((p) => p.material.name.startsWith("Lp_Legend")))
      for (let k = 0; k < I.length; k += 3) {
        const [a, b, c] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3];
        const u = [0, 1, 2].map((i) => P[b + i] - P[a + i]), v = [0, 1, 2].map((i) => P[c + i] - P[a + i]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        worst = Math.min(worst, n.reduce((s, x, i) => s + x * N![a + i], 0) / Math.hypot(...n));
      }
    expect(worst).toBeGreaterThan(Math.cos((10 * Math.PI) / 180));
  });
});
