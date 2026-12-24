import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BEATS, type BeatId } from "@/laptop/beats";
import { KEY, WORD, WORLDS, type World } from "@/laptop/worlds";
import { multiply, parseGlb, restLocals, worldMatrices, type Model } from "./glb";
import { fitFovY, lookAt, perspective, projectToCss } from "./math3d";
import { beatAt, newCamera, prepareShow, sampleCamera, sampleShow, TALL_BELOW, type ShowCamera, type ShowFile } from "./show";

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
  sampleShow(prepareShow(file, model), p, locals, false);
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

  it("lays the tall rows over the wide ones: a part sets out from where it stood, and the beat's other starts still count", () => {
    const f = clone();
    f.starts = { end: { A: row(5, 0) } };
    const wide = prepareShow(structuredClone(f), model);
    f.tall = { poses: { mid: { B: row(0, 9) } } };
    const show = prepareShow(f, model), B = 10 + 1; // B's height in a beat's rows
    expect([show.poses, show.starts]).toEqual([wide.poses, wide.starts]);
    expect([show.tall.poses[1][B], show.tall.starts[2][B], show.tall.starts[2][0]]).toEqual([9, 9, 5]);
    f.tall = { poses: { nowhere: {} } };
    expect(() => prepareShow(f, model)).toThrow(/tall\.nowhere is not a beat/);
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
    ["cue for no beat", (f) => (f.cues = { middle: {} }), /cues\.middle/],
    ["cue into the first beat", (f) => (f.cues = { start: { A: [0, 1] } }), /cues\.start/],
    ["cue for no part", (f) => (f.cues = { mid: { Still: [0, 1] } }), /cues\.mid\.Still/],
    ["cue that ends before it starts", (f) => (f.cues = { mid: { A: [0.5, 0.5] } }), /cues\.mid\.A/],
    ["cue past the beat", (f) => (f.cues = { mid: { "*": [0, 1.2] } }), /cues\.mid\.\*/],
    ["cue with an unknown ease", (f) => (f.cues = { mid: { A: [0, 1, "constructor"] } }), /cues\.mid\.A ease/],
    ["cue with half an arc", (f) => (f.cues = { mid: { A: [0, 1, "out", [1, 2]] } }), /cues\.mid\.A arc/],
    ["cue with part of a turn", (f) => (f.cues = { mid: { A: [0, 1, "out", [], [0, 1, 0, 0.5]] } }), /cues\.mid\.A spin/],
    ["start for no part", (f) => (f.starts = { mid: { Nope: row(0, 0) } }), /starts\.mid\.Nope/],
    ["start with a short row", (f) => (f.starts = { mid: { A: [1, 2] } }), /starts\.mid\.A/],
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

describe("sampleShow, a part with its own way", () => {
  /** "mid" is linear and half a show long: at p, A is 2p of the way. */
  const cued = (cues: ShowFile["cues"], starts?: ShowFile["starts"]) => ({ ...synthetic(), cues, starts });

  it("travels only in its own share of the way, by its own ease, and leaves the others to the beat's", () => {
    const f = cued({ mid: { A: [0.5, 1, "in"] } });
    expect([ax(at(f, 0.2)), ax(at(f, 0.375)), ax(at(f, 0.5))]).toEqual([0, 0.125, 1]);
    expect(by(at(f, 0.375))).toBeCloseTo(0.5, 6); // B: as without cues
  });

  it('reads "*" as the way of every part not named, still one after the other', () => {
    const f = cued({ mid: { "*": [0, 0.5], A: [0, 1] } });
    expect(ax(at(f, 0.125))).toBeCloseTo(0.25, 6);
    expect(by(at(f, 0.125))).toBeCloseTo(0, 6); // stagger 1 of spread 0.5: B sets out half way through the first half
    expect(by(at(f, 0.1875))).toBeCloseTo(0.5, 6);
    expect(by(at(f, 0.25))).toBe(1);
  });

  it("flies an arc that is full half way and nothing at either end; the second three numbers lean it", () => {
    const f = cued({ mid: { A: [0, 1, "linear", [0, 3, 0]] } });
    const y = (file: ShowFile, p: number) => at(file, p)[11];
    expect([y(f, 0), y(f, 0.25), y(f, 0.5)]).toEqual([0, 3, 0]);
    const lean = cued({ mid: { A: [0, 1, "linear", [0, 0, 0, 0, 2, 0]] } });
    expect(y(lean, 0.25)).toBe(0);
    expect(y(lean, 0.125)).toBeCloseTo(0.75, 6);
    expect(y(lean, 0.375)).toBeCloseTo(-0.75, 6);
  });

  it("spins about the part's own axis and lands as posed", () => {
    const f = cued({ mid: { A: [0, 1, "linear", [], [0, 0, 2, 1]] } });
    const turn = (p: number) => Array.from(at(f, p).subarray(13, 17), (v) => +v.toFixed(5));
    expect(turn(0.125)).toEqual([0, 0, 0.70711, 0.70711]); // a quarter of the way, a quarter turn about z
    expect(turn(0.5)).toEqual([0, 0, 0, 1]);
  });

  it("drops: falls faster and faster, lands at seven tenths, hops back once", () => {
    const f = cued({ mid: { A: [0, 1, "drop"] } });
    expect(ax(at(f, 0.175))).toBeCloseTo(0.25, 6);
    expect(ax(at(f, 0.35))).toBeCloseTo(1, 6);
    expect(ax(at(f, 0.425))).toBeCloseTo(0.955, 6);
    expect(ax(at(f, 0.5))).toBe(1);
  });

  it("can set out from somewhere else than the beat before, which it still holds at that beat", () => {
    const f = cued(undefined, { end: { A: row(9, 0) } });
    expect(ax(at(f, 0.5))).toBe(1);
    expect(ax(at(f, 0.5001))).toBeCloseTo(9, 3);
    expect(ax(at(f, 1))).toBe(2);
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

const dir = path.resolve(__dirname, "../../public/models");
const file = JSON.parse(readFileSync(path.join(dir, "mbp13.json"), "utf8"));
const bytes = readFileSync(path.join(dir, "mbp13.glb"));
const real = parseGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
const show = prepareShow(file, real);

describe("the real show file", () => {
  it("prepares against mbp13.glb and reaches every pose at its beat", () => {
    expect(show.nodes).toHaveLength(file.nodes.length);
    const locals = restLocals(real);
    file.beats.forEach((b: { id: string; at: number }) => {
      sampleShow(show, b.at, locals, false);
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

  it("has every project window 16:10, the shape of the recordings, with its corner anchors on the picture's corners", () => {
    for (const slug of ["forma", "takar", "arus", "siteos", "pixy"]) {
      const node = real.nodes.findIndex((n) => n.name === `Lp_Win_${slug}`);
      const picture = real.prims.find((p) => p.node === node && p.material.emissiveImage !== null)!;
      const at = Array.from(picture.position);
      const xs = at.filter((_, i) => i % 3 === 0), zs = at.filter((_, i) => i % 3 === 2);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      expect((x1 - x0) / (z1 - z0), slug).toBeCloseTo(16 / 10, 4);
      const corners = { tl: [x0, 0, z0], tr: [x1, 0, z0], br: [x1, 0, z1], bl: [x0, 0, z1] };
      for (const [corner, point] of Object.entries(corners)) {
        const anchor = show.anchors[`win.${slug}.${corner}`];
        expect(anchor.node, `${slug}.${corner}`).toBe(node);
        Array.from(anchor.at).forEach((v, i) => expect(v, `${slug}.${corner}[${i}]`).toBeCloseTo(point[i], 5));
      }
    }
  });

  it("has what a small picture can draw: letters nearly as wide as the chip, and a base plate whose inner wall leans (tools/glb-small.mjs)", () => {
    const of = (name: string) => real.prims.filter((p) => real.nodes[p.node].name === name).map((p) => ({ name: p.material.name, at: Array.from(p.position), n: Array.from(p.normal!) }));
    const letters = of("Lp_SoC_Die").find((p) => p.name === "Lp_DieInk")!.at.filter((_, i) => i % 3 === 0);
    expect(Math.max(...letters) - Math.min(...letters)).toBeCloseTo(0.0098, 5);
    const [{ at, n }] = of("Lp_BottomCase"), rim = Math.max(...at.filter((_, i) => i % 3 === 1));
    const wall = at.flatMap((y, i) => (i % 3 === 1 && y === rim && at[i - 1] * n[i - 1] + at[i + 1] * n[i + 1] < 0 ? [n[i]] : [])); // the inner one faces the middle
    expect(wall).toHaveLength(52);
    for (const up of wall) expect(up).toBeGreaterThan(0.2);
  });

  it("puts the screen corners top-left, top-right, bottom-right, bottom-left on screen with the lid open", () => {
    const open = file.beats.find((b: { id: string }) => b.id === "open").at;
    const locals = restLocals(real);
    sampleShow(show, open, locals, false);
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

/** The rules of the film (tools/film.mjs) that a picture does not show at a glance, over the real file and model. */
describe("the film", () => {
  /** Stage shapes: a phone, a tablet upright, a square, a laptop, a desktop, an ultrawide. */
  const ASPECTS = [375 / 812, 320 / 568, 768 / 1024, 1, 1024 / 768, 1.6, 16 / 9, 2.4];
  const PHONE = 375 / 812;
  /** Every moving part with a mesh, and its box in its own space. */
  const boxes = real.nodes.flatMap((n, node) => {
    const at = real.prims.filter((p) => p.node === node).flatMap((p) => [p.position]);
    if (!at.length) return [];
    const lo = [9, 9, 9], hi = [-9, -9, -9];
    for (const a of at) for (let i = 0; i < a.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a[i]); hi[i % 3] = Math.max(hi[i % 3], a[i]); }
    return [{ name: n.name ?? "", node, lo, hi }];
  });
  const boxOf = (name: string) => boxes.find((b) => b.name === name)!;
  /** What moves when `name` moves: its own box and those of the parts that hang from it, but not the ones in `apart`. */
  const partsOf = (name: string, apart: string[]) =>
    boxes.filter((b) => {
      for (let i = b.node; i >= 0; i = real.nodes[i].parent) if (real.nodes[i].name === name) return true;
        else if (apart.includes(real.nodes[i].name)) return false;
      return false;
    });
  const corners = ({ lo, hi }: { lo: number[]; hi: number[] }) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);

  /** The film at p in a stage of this shape: where a point of a part falls, in % of the stage, and how far from the lens. */
  function shot(p: number, aspect: number, change?: (locals: Float32Array) => void) {
    const locals = restLocals(real);
    sampleShow(show, p, locals, aspect < TALL_BELOW);
    change?.(locals);
    const world = worldMatrices(real, locals, new Float32Array(real.nodes.length * 16));
    const c = sampleCamera(show, p, aspect, newCamera());
    const vp = multiply(perspective(new Float32Array(16), c.fovY, aspect, 0.01, 10), lookAt(new Float32Array(16), c.eye, c.target, c.up), new Float32Array(16));
    const see = (node: number, at: ArrayLike<number>) => Array.from(projectToCss(new Float32Array(4), vp, world, at[0], at[1], at[2], 100, 100, node * 16));
    const size = (node: number) => Math.hypot(world[node * 16], world[node * 16 + 1], world[node * 16 + 2]);
    return { see, size, anchor: (name: string) => see(show.anchors[name].node, show.anchors[name].at) };
  }
  type Shot = ReturnType<typeof shot>;
  /** Out of the picture: too small to see, or all of its box off one side of the stage. */
  const gone = ({ see, size }: Shot, b: (typeof boxes)[number]) => {
    if (size(b.node) < 0.01) return true;
    const at = corners(b).map((c) => see(b.node, c)).filter((q) => q[3] > 0);
    return !at.length || at.every((q) => q[0] < 0) || at.every((q) => q[0] > 100) || at.every((q) => q[1] < 0) || at.every((q) => q[1] > 100);
  };

  it("puts each number key square in the middle, its foot as wide as the world that opens out of it (KEY)", () => {
    WORLDS.forEach((w, i) => {
      const { node, lo, hi } = boxOf(`Lp_Key_r0_${String(i + 1).padStart(2, "0")}`);
      for (const [aspect, share] of [[16 / 9, KEY.wide], [1.6, KEY.wide], [9 / 16, KEY.tall], [PHONE, KEY.tall]]) {
        const { see } = shot(BEATS[`${w}.key`], aspect);
        const [tl, tr, br, bl] = [[lo[0], lo[2]], [hi[0], lo[2]], [hi[0], hi[2]], [lo[0], hi[2]]].map(([x, z]) => see(node, [x, lo[1], z])); // the foot is the cap's outline: its sides lean in from there
        const where = `${w} at ${aspect.toFixed(2)}`;
        const wide = (tr[0] + br[0] - tl[0] - bl[0]) / 2, high = ((bl[1] + br[1] - tl[1] - tr[1]) / 2) / aspect;
        expect(Math.abs(wide - share * 100), where).toBeLessThan(share * 3);
        expect(Math.abs(high / wide - KEY.ratio), where).toBeLessThan(0.03);
        for (const q of [tl, tr, br, bl]) expect(Math.abs(q[0] - 50) / (share * 50), where).toBeCloseTo(1, 1);
        expect(Math.abs((tl[0] + tr[0] + br[0] + bl[0]) / 4 - 50), where).toBeLessThan(0.6);
        expect(Math.abs((tl[1] + tr[1] + br[1] + bl[1]) / 4 - 50), where).toBeLessThan(1.2);
      }
    });
  });

  it("keeps the caps clear of the glass while the lid opens and shuts, and up on the deck in between", () => {
    const lid = real.nodes.findIndex((n) => n.name === "Lp_LidPivot"), glass = boxOf("Lp_Glass"), face = real.nodes[glass.node].t[1] + glass.lo[1];
    const caps = boxes.filter((b) => b.name.startsWith("Lp_Key_")), touching = new Set<string>();
    const lids = [[BEATS.shut, BEATS.open], [BEATS.fold, BEATS.end]];
    for (const [from, to] of lids)
      for (let i = 0; i <= 200; i++) {
        const locals = restLocals(real), p = from + ((to - from) * i) / 200;
        sampleShow(show, p, locals, false);
        const world = worldMatrices(real, locals, new Float32Array(real.nodes.length * 16)), m = world.subarray(lid * 16);
        for (const b of caps) {
          if (b.name === "Lp_Key_esc" && from === BEATS.shut) continue; // it is the tongue, outside the lid
          for (const [x, y, z] of corners(b)) {
            const w = world.subarray(b.node * 16), at = [0, 1, 2].map((k) => w[k] * x + w[4 + k] * y + w[8 + k] * z + w[12 + k] - m[12 + k]);
            const up = m[4] * at[0] + m[5] * at[1] + m[6] * at[2], out = m[8] * at[0] + m[9] * at[1] + m[10] * at[2]; // in the lid's own space
            if (out > 0 && up > face + 1e-5) touching.add(`${b.name} at ${p.toFixed(3)}`);
          }
        }
      }
    expect(Array.from(touching)).toEqual([]);
    const locals = restLocals(real);
    sampleShow(show, BEATS.desk, locals, false);
    for (const { node, hi } of caps) expect(locals[node * 10 + 1] + hi[1]).toBeGreaterThan(0.0143); // the deck is at 12.1 mm
  });

  it("moves a part to another place only while it is out of the picture, and keeps it there until it sets out, in every stage shape", () => {
    const seen = new Set<string>();
    file.beats.forEach(({ id, at }: { id: BeatId; at: number }, i: number) => {
      const names = Object.keys(file.starts[id] ?? {});
      if (!names.length) return;
      const before = file.beats[i - 1].at;
      const moving = names.map((n) => ({ parts: partsOf(n, names.filter((o) => o !== n)), until: (file.cues[id]?.[n] ?? file.cues[id]?.["*"] ?? [0])[0] as number }));
      for (const aspect of ASPECTS)
        for (const f of [0, 1e-6, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
          const s = shot(before + (at - before) * f, aspect);
          for (const { parts, until } of moving) if (f <= 1e-6 || f <= until) for (const b of parts) if (!gone(s, b)) seen.add(`${b.name} on the way to ${id}, at ${f} of it, ${aspect.toFixed(2)}`);
        }
    });
    expect(Array.from(seen)).toEqual([]);
  });

  it("keeps every other part out from between the lens and a held window, where the page lays its recording", () => {
    const inFront: string[] = [];
    for (const w of WORLDS)
      for (const p of [BEATS[w], (BEATS[w] + BEATS[`${w}.hold`]) / 2, BEATS[`${w}.hold`]])
        for (const aspect of [PHONE, 768 / 1024, 1.6]) {
          const s = shot(p, aspect), quad = ["tl", "tr", "br", "bl"].map((c) => s.anchor(`win.${w}.${c}`));
          /** More than half a percent of the stage inside the window's edges. */
          const inside = (q: number[]) => quad.every((a, i) => { const b = quad[(i + 1) % 4], [x, y] = [b[0] - a[0], b[1] - a[1]]; return (x * (q[1] - a[1]) - y * (q[0] - a[0])) / Math.hypot(x, y) > 0.5; });
          const depth = Math.min(...quad.map((q) => q[3]));
          for (const b of boxes) {
            if (b.name === `Lp_Win_${w}` || s.size(b.node) < 0.01 || corners(b).every((c) => s.see(b.node, c)[3] > depth)) continue;
            for (let i = 0; i < 729; i++) { // a lattice over the part's box
              const at = [i % 9, Math.floor(i / 9) % 9, Math.floor(i / 81)].map((k, axis) => b.lo[axis] + ((b.hi[axis] - b.lo[axis]) * k) / 8);
              const q = s.see(b.node, at);
              if (q[3] < depth - 1e-4 && inside(q)) { inFront.push(`${b.name} at ${w}, ${aspect.toFixed(2)}`); break; }
            }
          }
        }
    expect(inFront).toEqual([]);
  });

  it("holds each world's word upright, face to the lens and inside the frame", () => {
    for (const w of WORLDS)
      for (const p of [BEATS[w], BEATS[`${w}.hold`]])
        for (const aspect of [PHONE, 1.6]) {
          const s = shot(p, aspect), where = `${WORD[w]} at ${aspect.toFixed(2)}`;
          const [tl, tr, br, bl] = ["tl", "tr", "br", "bl"].map((c) => s.anchor(`word.${w}.${c}`));
          for (const q of [tl, tr, br, bl]) for (const v of q.slice(0, 2)) { expect(v, where).toBeGreaterThan(0); expect(v, where).toBeLessThan(100); }
          expect(tl[0], where).toBeLessThan(tr[0]);
          expect(bl[0], where).toBeLessThan(br[0]);
          expect(tl[1], where).toBeLessThan(bl[1]);
          expect(tr[1], where).toBeLessThan(br[1]);
        }
  });

  it("shows esc whole in every world, and Pixy's camera with its flash, lens and shutter, in every stage shape", () => {
    for (const w of WORLDS)
      for (const p of [BEATS[w], BEATS[`${w}.hold`]])
        for (const aspect of ASPECTS) {
          const s = shot(p, aspect);
          for (const name of ["Lp_Key_esc", ...(w === "pixy" ? ["Lp_Trackpad", "Lp_FanHousing"] : [])])
            for (const c of corners(boxOf(name))) for (const v of s.see(boxOf(name).node, c).slice(0, 2)) expect(Math.abs(v - 50), `${name} in ${w} at ${aspect.toFixed(2)}`).toBeLessThan(50);
        }
  });

  it("stands Forma's phone and its esc beside the card, never under it", () => {
    const card = Number(readFileSync("src/styles/tokens.css", "utf8").match(/--forma-text-x: +([\d.]+)%/)![1]);
    for (const p of [BEATS.forma, BEATS["forma.hold"]])
      for (const aspect of ASPECTS.filter((a) => a >= TALL_BELOW)) {
        const s = shot(p, aspect);
        for (const name of ["Lp_Trackpad", "Lp_Key_esc"]) for (const c of corners(boxOf(name))) expect(s.see(boxOf(name).node, c)[0], `${name} at ${aspect.toFixed(2)}`).toBeLessThan(card - 1);
      }
  });

  it("keeps the five windows in the frame while the machine comes apart", () => {
    for (let p = BEATS.desk; p <= BEATS["bang.hold"]; p += 0.002)
      for (const aspect of [PHONE, 1.6, 16 / 9]) {
        const s = shot(p, aspect);
        for (const w of WORLDS) for (const c of corners(boxOf(`Lp_Win_${w}`))) for (const v of s.see(boxOf(`Lp_Win_${w}`).node, c).slice(0, 2)) expect(Math.abs(v - 50), `${w} at ${p.toFixed(3)}, ${aspect.toFixed(2)}`).toBeLessThan(50.5);
      }
  });

  it("turns a held world a little, so that scrolling through it moves something", () => {
    for (const w of WORLDS)
      for (const aspect of [PHONE, 1.6]) {
        const [a, b] = [BEATS[w], BEATS[`${w}.hold`]].map((p) => shot(p, aspect).anchor("esc"));
        expect(Math.hypot(b[0] - a[0], (b[1] - a[1]) / aspect), `${w} at ${aspect.toFixed(2)}, in % of the width`).toBeGreaterThan(0.5);
      }
  });

  it("frames the held windows on a phone where the direction puts them: left, top and width in % of the stage, before the tilt", () => {
    const want: Record<World, number[]> = { forma: [4, 41.9, 92], takar: [3.5, 17.8, 88], arus: [5.2, 11.2, 88], siteos: [6, 59.6, 88], pixy: [6, 21.3, 88] };
    for (const w of WORLDS)
      for (const p of [BEATS[w], BEATS[`${w}.hold`]]) {
        const s = shot(p, PHONE), [tl, tr, br, bl] = ["tl", "tr", "br", "bl"].map((c) => { const [x, y] = s.anchor(`win.${w}.${c}`); return [x, y / PHONE]; }); // both in % of the width
        const side = (a: number[], b: number[]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
        const width = (side(tl, tr) + side(bl, br)) / 2, height = (side(tl, bl) + side(tr, br)) / 2, middle = [0, 1].map((k) => (tl[k] + tr[k] + br[k] + bl[k]) / 4);
        const got = [middle[0] - width / 2, (middle[1] - height / 2) * PHONE, width];
        got.forEach((v, i) => expect(Math.abs(v - want[w][i]), `${w} ${["left", "top", "width"][i]} ${v.toFixed(1)}`).toBeLessThan(1));
      }
  });
});
