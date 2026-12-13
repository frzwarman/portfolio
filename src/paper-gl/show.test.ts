import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { multiply, parseGlb, restLocals, worldMatrices, type Model } from "./glb";
import { fitFovY, lookAt, perspective, projectToCss } from "./math3d";
import { beatAt, newCamera, prepareShow, sampleCamera, sampleShow, type ShowCamera, type ShowFile } from "./show";

/** A model with just named nodes: enough for name lookup. */
const fakeModel = (names: string[]) =>
  ({ nodes: names.map((name) => ({ name, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], matrix: null, children: [] })) }) as unknown as Model;
const model = fakeModel(["Still", "A", "B"]);

const cam = (x: number, fovY = 20, aspect = 2): ShowCamera => ({ eye: [x, 1, 5], target: [x, 0, 0], up: [0, 1, 0], fovY, aspect });
const row = (x: number, y: number, s = 1) => [x, y, 0, 0, 0, 0, 1, s];

/** Two moving nodes, three beats. Into "mid": linear, spread 0.5. Into "end": default inOut, no spread. */
function synthetic(): ShowFile {
  return {
    version: 1,
    model: "/models/fake.glb",
    beats: [{ id: "start", at: 0 }, { id: "mid", at: 0.5, ease: "linear", spread: 0.5 }, { id: "end", at: 1 }],
    nodes: ["A", "B"],
    poses: { start: [row(0, 0), row(0, 0)], mid: [row(1, 0, 2), row(0, 1)], end: [row(2, 0), row(0, 2)] },
    stagger: [0, 1],
    cameras: { wide: { start: cam(0), mid: cam(1, 30), end: cam(2) } },
    env: { src: "/x.png", width: 256, levelHeight: 128, levels: 5, roughness: [0.12, 0.3, 0.5, 0.75, 1], scale: 1, encoding: "sqrt", exposure: 1 },
    screen: { node: "B", corners: [[-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1]] },
  };
}
const clone = (): any => structuredClone(synthetic());

/** Sample and read node n's translation x, y (row order of the model, 10 floats per node). */
function at(file: ShowFile, p: number) {
  const locals = new Float32Array(3 * 10).fill(7);
  sampleShow(prepareShow(file, model), p, locals);
  return locals;
}
const ax = (l: Float32Array) => l[10];
const by = (l: Float32Array) => l[21];

describe("prepareShow", () => {
  it("maps names to node indices and packs rows as 10-float TRS with uniform scale", () => {
    const show = prepareShow(synthetic(), model);
    expect(show.nodes).toEqual([1, 2]);
    expect(Array.from(show.poses[1].subarray(0, 10))).toEqual([1, 0, 0, 0, 0, 0, 1, 2, 2, 2]);
    expect(Array.from(show.stagger)).toEqual([0, 1]);
    expect(show.screen?.node).toBe(2);
  });

  it("reads a missing stagger as all zero and a missing tall set as null", () => {
    const f = clone();
    delete f.stagger;
    const show = prepareShow(f, model);
    expect(Array.from(show.stagger)).toEqual([0, 0]);
    expect(show.cameras.tall).toBeNull();
  });

  const broken: [string, (f: any) => void, RegExp][] = [
    ["not an object", () => {}, /object/],
    ["wrong version", (f) => (f.version = 2), /version/],
    ["beats out of order", (f) => (f.beats[1].at = 0), /beats\[1\]\.at/],
    ["beat past 1", (f) => (f.beats[2].at = 1.5), /beats\[2\]\.at/],
    ["unknown ease", (f) => (f.beats[1].ease = "bounce"), /ease/],
    ["spread too wide", (f) => (f.beats[1].spread = 0.9), /spread/],
    ["duplicate beat id", (f) => (f.beats[2].id = "mid"), /mid/],
    ["unknown node", (f) => (f.nodes[1] = "Nope"), /Nope/],
    ["missing pose", (f) => delete f.poses.end, /poses\.end/],
    ["short pose", (f) => f.poses.mid.pop(), /poses\.mid/],
    ["short row", (f) => f.poses.mid[1].pop(), /poses\.mid\[1\]/],
    ["non-finite number", (f) => (f.poses.mid[1][0] = null), /poses\.mid\[1\]/],
    ["zero quaternion", (f) => (f.poses.mid[1][6] = 0), /poses\.mid\[1\]/],
    ["stagger length", (f) => (f.stagger = [0]), /stagger/],
    ["missing camera", (f) => delete f.cameras.wide.mid, /cameras\.wide\.mid/],
    ["camera in tall set missing", (f) => (f.cameras.tall = { start: cam(0) }), /cameras\.tall\.mid/],
    ["bad camera", (f) => (f.cameras.wide.mid.fovY = 0), /cameras\.wide\.mid/],
    ["bad screen", (f) => (f.screen.corners = [[0, 0, 0]]), /screen/],
  ];
  for (const [name, breakIt, message] of broken)
    it(`throws a readable error: ${name}`, () => {
      const f = name === "not an object" ? null : clone();
      if (f) breakIt(f);
      expect(() => prepareShow(f, model)).toThrow(message);
    });
});

describe("sampleShow", () => {
  it("hits each pose exactly at its beat, and touches only the moving nodes", () => {
    const f = synthetic();
    f.poses.mid[0] = [0.1, 0.2, 0.3, 0, 0, 0, 1, 0.7];
    const l = at(f, 0.5);
    expect(Array.from(l.subarray(10, 13))).toEqual(Array.from(Float32Array.of(0.1, 0.2, 0.3)));
    expect(Array.from(l.subarray(17, 20))).toEqual(Array.from(Float32Array.of(0.7, 0.7, 0.7)));
    expect(Array.from(l.subarray(0, 10))).toEqual(new Array(10).fill(7));
    expect([ax(at(f, 0)), ax(at(f, 1))]).toEqual([0, 2]);
  });

  it("staggers inside a segment with spread: f' = clamp01((f - stagger * spread) / (1 - spread))", () => {
    // Into "mid" (linear, spread 0.5). p 0.25 is f 0.5: A (stagger 0) is done, B (stagger 1) has not started.
    expect([ax(at(synthetic(), 0.25)), by(at(synthetic(), 0.25))]).toEqual([1, 0]);
    expect(by(at(synthetic(), 0.375))).toBeCloseTo(0.5, 6);
    expect(ax(at(synthetic(), 0.125))).toBeCloseTo(0.5, 6);
  });

  it("ignores stagger in a segment without spread", () => {
    expect(ax(at(synthetic(), 0.75))).toBeCloseTo(by(at(synthetic(), 0.75)), 6);
  });

  it("eases by the beat it moves into: inOut is smootherstep, in and out are cubic", () => {
    const smoother = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
    expect(ax(at(synthetic(), 0.6))).toBeCloseTo(1 + smoother(0.2), 6);
    const f = synthetic();
    f.beats[2].ease = "in";
    expect(ax(at(f, 0.75))).toBeCloseTo(1.125, 6);
    f.beats[2].ease = "out";
    expect(ax(at(f, 0.75))).toBeCloseTo(1.875, 6);
  });

  it("clamps p to 0..1 and reads NaN as 0", () => {
    expect(ax(at(synthetic(), -3))).toBe(0);
    expect(ax(at(synthetic(), 9))).toBe(2);
    expect(ax(at(synthetic(), NaN))).toBe(0);
  });

  it("holds the first pose before the first beat and the last after the last", () => {
    const f = synthetic();
    f.beats[0].at = 0.2;
    f.beats[2].at = 0.8;
    expect(ax(at(f, 0.1))).toBe(0);
    expect(ax(at(f, 0.9))).toBe(2);
  });

  it("works for any number of beats", () => {
    const f = synthetic();
    f.beats = [{ id: "start", at: 0 }, { id: "end", at: 1, ease: "linear" }];
    delete (f.poses as any).mid;
    delete (f.cameras.wide as any).mid;
    expect(ax(at(f, 0.25))).toBeCloseTo(0.5, 6);
    f.beats = [0, 0.2, 0.4, 0.6, 0.8].map((a, i) => ({ id: `b${i}`, at: a, ease: "linear" as const }));
    f.poses = Object.fromEntries(f.beats.map((b, i) => [b.id, [row(i, 0), row(0, 0)]]));
    f.cameras = { wide: Object.fromEntries(f.beats.map((b) => [b.id, cam(0)])) } as any;
    expect(ax(at(f, 0.5))).toBeCloseTo(2.5, 6);
  });
});

describe("beatAt", () => {
  const show = prepareShow(synthetic(), model);
  it("names the segment and how far through it p is", () => {
    expect(beatAt(show, 0)).toEqual({ index: 0, id: "start", local: 0 });
    expect(beatAt(show, 0.25)).toEqual({ index: 0, id: "start", local: 0.5 });
    expect(beatAt(show, 0.75)).toEqual({ index: 1, id: "mid", local: 0.5 });
    expect(beatAt(show, 1)).toEqual({ index: 2, id: "end", local: 0 });
    expect(beatAt(show, NaN)).toEqual({ index: 0, id: "start", local: 0 });
  });
});

describe("sampleCamera", () => {
  it("returns the beat's camera at the beat, with fovY fitted to the viewport", () => {
    const c = sampleCamera(prepareShow(synthetic(), model), 0.5, 2, newCamera());
    expect(Array.from(c.eye)).toEqual([1, 1, 5]);
    expect(Array.from(c.target)).toEqual([1, 0, 0]);
    expect(c.fovY).toBeCloseTo(fitFovY(30, 2, 2), 6);
    expect(sampleCamera(prepareShow(synthetic(), model), 0.5, 1, c).fovY).toBeCloseTo(fitFovY(30, 2, 1), 6);
  });

  it("mixes with the segment's ease and no stagger", () => {
    const c = sampleCamera(prepareShow(synthetic(), model), 0.25, 2, newCamera());
    expect(c.eye[0]).toBeCloseTo(0.5, 6);
    expect(c.fovY).toBeCloseTo(fitFovY(25, 2, 2), 6);
  });

  it("uses the tall set for a portrait viewport when there is one", () => {
    const f = clone();
    f.cameras.tall = { start: cam(9, 40, 0.5), mid: cam(9, 40, 0.5), end: cam(9, 40, 0.5) };
    const show = prepareShow(f, model);
    expect(sampleCamera(show, 0, 0.5, newCamera()).eye[0]).toBe(9);
    expect(sampleCamera(show, 0, 1.1, newCamera()).eye[0]).toBe(9); // near-square (below 8:7) is framed as portrait
    expect(sampleCamera(show, 0, 8 / 7, newCamera()).eye[0]).toBe(0);
    expect(sampleCamera(show, 0, 1.5, newCamera()).eye[0]).toBe(0);
    expect(sampleCamera(prepareShow(synthetic(), model), 0, 0.5, newCamera()).eye[0]).toBe(0);
  });
});

describe("the real show file", () => {
  const dir = path.resolve(__dirname, "../../public/models");
  const file = JSON.parse(readFileSync(path.join(dir, "mbp13.json"), "utf8"));
  const bytes = readFileSync(path.join(dir, "mbp13.glb"));
  const real = parseGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const show = prepareShow(file, real);

  it("prepares against mbp13.glb and reaches every pose at its beat", () => {
    expect(show.nodes).toHaveLength(file.nodes.length);
    const locals = restLocals(real);
    file.beats.forEach((b: { id: string; at: number }) => {
      sampleShow(show, b.at, locals);
      file.nodes.forEach((_: string, r: number) => {
        const [tx, ty, tz, qx, qy, qz, qw, s] = file.poses[b.id][r];
        const o = show.nodes[r] * 10;
        expect(Array.from(locals.subarray(o, o + 3))).toEqual(Array.from(Float32Array.of(tx, ty, tz)));
        // the same rotation: q and -q are one turn, so compare |q . row| / |row| with 1
        const dot = locals[o + 3] * qx + locals[o + 4] * qy + locals[o + 5] * qz + locals[o + 6] * qw;
        expect(Math.abs(dot) / Math.hypot(qx, qy, qz, qw)).toBeCloseTo(1, 5);
        expect(Array.from(locals.subarray(o + 7, o + 10))).toEqual(Array.from(Float32Array.of(s, s, s)));
      });
    });
  });

  it("puts the screen corners top-left, top-right, bottom-right, bottom-left on screen with the lid open", () => {
    const open = file.beats.find((b: { id: string }) => b.id === "open").at;
    const locals = restLocals(real);
    sampleShow(show, open, locals);
    const world = worldMatrices(real, locals, new Float32Array(real.nodes.length * 16));
    const c = sampleCamera(show, open, 16 / 9, newCamera());
    const vp = multiply(perspective(new Float32Array(16), c.fovY, 16 / 9, 0.01, 10), lookAt(new Float32Array(16), c.eye, c.target, c.up), new Float32Array(16));
    const pts = show.screen!.corners;
    const q = [0, 1, 2, 3].map((i) => {
      const o = projectToCss(new Float32Array(4), vp, world, pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], 1600, 900, show.screen!.node * 16);
      expect(o[3]).toBeGreaterThan(0);
      return [o[0], o[1]];
    });
    const [tl, tr, br, bl] = q;
    expect(tl[0]).toBeLessThan(tr[0]);
    expect(bl[0]).toBeLessThan(br[0]);
    expect(tl[1]).toBeLessThan(bl[1]);
    expect(tr[1]).toBeLessThan(br[1]);
  });
});
