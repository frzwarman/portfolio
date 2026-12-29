import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { multiply, nodeIndex, parseGlb, restLocals, TRS, worldMatrices } from "@/paper-gl/glb";
import { lookAt, perspective, projectToCss } from "@/paper-gl/math3d";
import type { Scene } from "@/paper-gl/scene";
import { newCamera, prepareShow, sampleCamera, sampleShow, TALL_BELOW } from "@/paper-gl/show";
import { BEATS, LENGTH } from "./beats";
import { PART, type PartEvent } from "./film";
import { BREATH, createPlay, kick, swing } from "./play";
import { WORD, WORLDS, type World } from "./worlds";

const model = parseGlb(Uint8Array.from(readFileSync("public/models/mbp13.glb")).buffer);
const show = prepareShow(JSON.parse(readFileSync("public/models/mbp13.json", "utf8")), model);
const node = (name: string) => nodeIndex(model, name);
const LEGENDS = ["1234567890", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const cap = (letter: string) => {
  const r = LEGENDS.findIndex((row) => row.includes(letter));
  return node(`Lp_Key_r${r}_${String(LEGENDS[r].indexOf(letter) + 1).padStart(2, "0")}`);
};
/** The caps of a world's word, in its order. */
const word = (w: World) => Array.from(WORD[w], cap);
const esc = node("Lp_Key_esc");
const lid = node("Lp_LidPivot");
const blades = node("Lp_FanBlades");
/** The middle of a world's hold: where a link to it lands. */
const held = (w: World) => (BEATS[w] + BEATS[`${w}.hold`]) / 2;
const FRAME = 1 / 60;

/** The notes heard, in order. */
let heard: PartEvent["detail"][] = [];
const hear = (e: Event) => heard.push((e as PartEvent).detail);
beforeEach(() => {
  heard = [];
  window.addEventListener(PART, hear);
});
afterEach(() => window.removeEventListener(PART, hear));

/** The play on the real laptop, in a scene that poses and projects as scene.ts does but draws nothing. */
function laptop(at: number, width = 1440, height = 900) {
  const posed = restLocals(model); // as the show has them
  const locals = restLocals(model); // and as they are drawn
  const world = new Float32Array(model.nodes.length * 16);
  const [view, proj, vp] = [0, 0, 0].map(() => new Float32Array(16));
  const cam = newCamera();
  const project: Scene["project"] = (i, x, y, z, out) => projectToCss(out, vp, i === null ? null : world, x, y, z, width, height, Number(i) * 16);
  const play = createPlay(model, show, project);
  play.size(width, height);
  let v = at;
  const frame = (dt = FRAME) => {
    const moved = play.step(dt, v);
    sampleShow(show, v, posed, width / height < TALL_BELOW);
    locals.set(posed);
    sampleCamera(show, v, width / height, cam);
    lookAt(view, cam.eye, cam.target, cam.up);
    multiply(perspective(proj, cam.fovY, width / height, 0.01, 10), view, vp);
    play.nudge(locals, view, cam.fovY);
    worldMatrices(model, locals, world);
    return moved;
  };
  /** Frames until nothing moves, or for `secs`; returns the seconds that took. */
  const run = (secs = 20) => {
    let t = 0;
    while (t < secs - 1e-9 && frame()) t += FRAME;
    return t;
  };
  const out = new Float32Array(4);
  /** Where a part's middle rests in the picture, in px. */
  const spot = (i: number) => {
    play.home(i, [0, 0, 0], out);
    project(null, out[0], out[1], out[2], out);
    return [out[0], out[1]] as const;
  };
  let t = 0;
  const hand = (x: number, y: number, free = true) => play.hand(x, y, (t += 16), free);
  /** How far a part is from where the show has it, in metres. */
  const off = (i: number) => Math.hypot(...[0, 1, 2].map((k) => locals[i * TRS + k] - posed[i * TRS + k]));
  /** The parts that are not where the show has them. The fan may stop at another of its blades, and the ink on esc stays. */
  const astray = () => model.nodes.filter(({ name }, i) => i !== blades && name !== "Lp_Ink" && Array.from({ length: TRS }, (_, k) => i * TRS + k).some((k) => locals[k] !== posed[k])).map(({ name }) => name);
  frame();
  return { play, frame, run, spot, hand, off, project, locals, astray, go: (to: number) => ((v = to), frame()) };
}
const notes = () => heard.map(({ index }) => index);

describe("the springs", () => {
  const KEY = [5.2, 0.32] as const;
  const m = new Float64Array(4);
  it("are the same at any frame rate", () => {
    const after = (hz: number) => {
      let [x, v] = [1, 0];
      for (let i = 0; i < hz / 5; i++) {
        swing(m, KEY, 1 / hz);
        [x, v] = [m[0] * x + m[1] * v, m[2] * x + m[3] * v];
      }
      return [x, v];
    };
    const once = after(5);
    for (const hz of [30, 60, 120]) after(hz).forEach((q, i) => expect(q, `${hz} Hz`).toBeCloseTo(once[i], 9));
  });
  it("go out by the size of the kick, and turn back", () => {
    const v = kick(KEY, 0.7);
    const seen = Array.from({ length: 400 }, (_, i) => swing(m, KEY, i / 2000)[1] * v);
    expect(Math.max(...seen)).toBeCloseTo(0.7, 4);
  });
});

describe("at rest", () => {
  it.each(WORLDS)("%s breathes for less than five seconds, then nothing moves and every part is where the show has it", (w) => {
    const l = laptop(held(w));
    expect(l.run()).toBeLessThan(5);
    expect(BREATH).toBeLessThanOrEqual(5);
    expect(l.frame()).toBe(false);
    expect(l.astray()).toEqual([]);
    expect(heard).toEqual([]);
  });

  it("in the hall some jump up by themselves while the count goes up, but not esc and not the word's keys", () => {
    const l = laptop(held("forma")), up = new Set<string>();
    const keys = model.nodes.flatMap(({ name }, i) => (/^Lp_Key_/.test(name) ? [[name, i] as const] : []));
    for (let t = 0; t < BREATH; t += FRAME) (l.frame(), keys.forEach(([name, i]) => l.off(i) > 0.01 && up.add(name)));
    expect(up.size).toBeGreaterThan(20);
    for (const i of [esc, ...word("forma")]) expect(up).not.toContain(model.nodes[i].name);
  });

  it("the breath waits while the pointer is on the app's window, and starts again only with the next visit", () => {
    const l = laptop(held("arus"));
    l.run(1);
    l.play.watch(true);
    expect(l.frame()).toBe(false);
    l.play.watch(false);
    expect(l.run()).toBeCloseTo(BREATH - 1, 0);
    l.go(held("takar"));
    l.go(held("arus"));
    expect(l.run()).toBeGreaterThan(4);
  });

  it("the hall fills on under a resting pointer: no cap is left hanging in the air", () => {
    const l = laptop(held("forma"));
    l.run(1);
    l.play.watch(true);
    expect(l.run()).toBeCloseTo(BREATH - 1, 0);
    expect(l.astray()).toEqual([]);
  });

  it("holds in the exploded view too, with the pointer resting in the middle of it", () => {
    const l = laptop(BEATS.bang);
    l.hand(700, 400);
    expect(l.run()).toBeLessThan(5);
    expect(l.frame()).toBe(false);
  });
});

describe.each([
  ["wide", 1440, 900],
  ["tall", 375, 812],
] as const)("a hand on the caps, %s", (_, width, height) => {
  it.each(WORLDS)("%s: going over the word plays its letters in order, and each cap goes down and comes back", (w) => {
    const l = laptop(held(w), width, height);
    l.run();
    const caps = word(w);
    l.hand(2, 2);
    for (const i of caps) l.hand(...l.spot(i));
    expect(heard.filter(({ count }) => count === caps.length).map(({ index }) => index)).toEqual(caps.map((_, i) => i));
    for (const { strength } of heard) expect(strength).toBeGreaterThan(0.3), expect(strength).toBeLessThanOrEqual(1);
    l.frame();
    caps.forEach((i) => expect(l.off(i), WORD[w]).toBeGreaterThan(0));
    expect(l.run()).toBeLessThan(1.5);
    expect(l.astray()).toEqual([]);
  });

  it.each(WORLDS)("%s: nothing is pressed through a link or a button", (w) => {
    const l = laptop(held(w), width, height);
    l.hand(2, 2, false);
    for (const i of word(w)) l.hand(...l.spot(i), false);
    expect(heard).toEqual([]);
  });
});

describe("a hand on the caps", () => {
  it("meets every cap on its way however fast it goes, and rests on one without pressing it again", () => {
    const l = laptop(held("takar"));
    l.run();
    const [first, last] = [l.spot(cap("L")), l.spot(cap("H"))];
    l.hand(first[0] - 90, first[1]);
    l.hand(last[0], last[1]); // one event for the whole word
    expect(notes()).toEqual([0, 1, 2, 3, 4]);
    for (let i = 0; i < 5; i++) l.hand(last[0] + i, last[1]);
    expect(notes()).toHaveLength(5);
  });

  it("a finger finds the small cap it nearly hit, a mouse does not, and it goes on from there", () => {
    const l = laptop(held("takar"), 375, 812);
    l.run();
    const rice = [cap("T"), cap("Y"), cap("I")].map(l.spot); // the lowest row of the rice
    const beside = [rice[0][0] - (rice[1][0] - rice[0][0]) * 0.6, rice[0][1]] as const; // off its left edge
    l.play.tap(...beside, false);
    expect(heard).toEqual([]);
    l.play.tap(...beside, true);
    expect(heard).toHaveLength(1);
    l.hand(...rice[0]);
    expect(heard).toHaveLength(1); // still the same press
    l.hand(...rice[1]);
    l.hand(...rice[2]);
    expect(notes()).toEqual([5, 6, 8]);
  });

  it("sounds a loose cap's place in its row", () => {
    const l = laptop(BEATS.bang);
    l.run();
    l.play.tap(...l.spot(cap("Q")), false);
    const row = model.nodes.filter(({ name }) => name.startsWith("Lp_Key_r1_")).length;
    expect(heard).toMatchObject([{ index: 1, count: row }]); // after tab
  });
});

describe("the pointer in the loose parts", () => {
  it("pushes them away from itself, the lid never, and they come back when it leaves", () => {
    const l = laptop(BEATS["bang.hold"]);
    l.run();
    const [x, y] = l.spot(cap("G"));
    l.hand(x - 30, y);
    l.run(0.5);
    const out = new Float32Array(4);
    l.project(cap("G"), 0, 0, 0, out);
    expect(out[0] - x).toBeGreaterThan(30);
    expect(l.off(lid)).toBe(0);
    l.play.leave();
    expect(l.run()).toBeGreaterThan(0.5);
    expect(l.astray()).toEqual([]);
  });

  it("has no hold on a part that is home", () => {
    const l = laptop(held("atlas"));
    l.run();
    l.hand(5, 5);
    l.run();
    expect(l.astray()).toEqual([]);
  });
});

describe("a world's trick", () => {
  const typeIn = (l: ReturnType<typeof laptop>, letters: string) => Array.from(letters).forEach((letter) => l.play.type(letter));

  it.each(WORLDS)("%s: typing its word plays it: every letter's note, and all of it at rest again soon", (w) => {
    const l = laptop(held(w));
    l.run();
    typeIn(l, WORD[w]);
    expect(notes()).toEqual(word(w).map((_, i) => i)); // each key as it is typed
    heard = [];
    let last = 0;
    for (let t = 0, n = 0; t < 4; t += FRAME, n = heard.length) if ((l.frame(), heard.length > n)) last = t;
    expect(heard.length).toBeGreaterThanOrEqual(WORD[w].length);
    expect(last).toBeGreaterThan(1);
    expect(last).toBeLessThan(1.9); // its last note
    expect(l.run()).toBeLessThan(4); // the boat is the last to lie still
    expect(l.astray()).toEqual([]);
  });

  it("Forma's goes through the hall from the right, esc is the last one up, and its end stays in the ink", () => {
    const l = laptop(held("forma"));
    l.run();
    const ink = node("Lp_Ink") * TRS + 7;
    const seats = word("takar").concat(cap("Q"), cap("F")).filter((i) => !word("forma").includes(i)).map((i) => [i, l.spot(i)[0]] as const).filter(([, x]) => x > 0 && x < 1440).sort((a, b) => b[1] - a[1]);
    typeIn(l, WORD.forma);
    const up = new Map<number, number>();
    for (let t = 0; t < 2; t += FRAME) {
      l.frame();
      for (const i of [...seats.map(([i]) => i), esc]) if (!up.has(i) && l.off(i) > 0.01) up.set(i, t);
    }
    const order = seats.map(([i]) => up.get(i)!);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(up.get(esc)).toBeGreaterThan(Math.max(...order));
    expect(l.locals[ink]).toBe(1);
    l.go(held("arus"));
    l.run();
    expect(l.locals[ink]).toBe(1);
    expect(laptop(held("forma")).locals[ink]).toBeLessThan(0.01); // clean until somebody has checked in
  });

  it.each(WORLDS)("%s: plays again at once, from any moment of itself, without a jump", (w) => {
    const l = laptop(held(w));
    l.run();
    const alone = () => (l.play.trick(w), l.run(), heard.splice(0).length);
    const once = alone();
    for (const at of [0.2, 0.7, 1.1]) {
      l.play.trick(w);
      l.run(at);
      const before = Float32Array.from(l.locals);
      l.play.trick(w);
      l.frame();
      const jump = Math.max(...word(w).map((i) => Math.hypot(...[0, 1, 2].map((k) => l.locals[i * TRS + k] - before[i * TRS + k]))));
      expect(jump, `at ${at} s`).toBeLessThan(0.03); // metres in one frame: a fast part, not a cut
      heard = [];
      l.run();
      expect(heard.length).toBeGreaterThanOrEqual(once - 1);
      expect(l.astray()).toEqual([]);
      heard = [];
    }
    expect(alone()).toBe(once);
  });

  it("needs the whole word, that world's own, and the world standing", () => {
    const l = laptop(held("arus"));
    l.run();
    typeIn(l, "FLO");
    typeIn(l, WORD.takar);
    l.play.trick("takar");
    l.go((BEATS["arus.key"] + BEATS.arus) / 2);
    typeIn(l, WORD.arus);
    l.play.trick("arus");
    heard = [];
    l.run();
    expect(heard).toEqual([]);
  });

  it("leaves nothing out of place when the scroll goes on in the middle of it", () => {
    for (const w of WORLDS) {
      const l = laptop(held(w));
      l.play.trick(w);
      l.run(0.6);
      l.go(BEATS["bang.hold"]);
      l.run();
      expect(l.astray(), w).toEqual([]);
    }
  });

  it("Atlas: the plane goes up in one piece, turns right over, and nothing of it goes into the deck", () => {
    const l = laptop(held("atlas"));
    l.run();
    const plane = model.nodes.flatMap(({ name }, i) => (/^Lp_Key_/.test(name) && l.locals[i * TRS + 7] > 0.01 ? [i] : []));
    expect(plane).toHaveLength(13); // esc A P E, two wings, the keel, two fins, four engines
    const place = (i: number) => Array.from(l.locals.subarray(i * TRS, i * TRS + 3));
    const wings = model.prims.filter(({ node }) => plane.includes(node) && node !== esc && !word("atlas").includes(node)); // the others are pressed into the deck on purpose
    /** How high a point of a cap lies: its place turned by the cap's quaternion. */
    const height = (i: number, [x, y, z]: number[]) => {
      const [ty, qx, qy, qz, qw, k] = [1, 3, 4, 5, 6, 7].map((n) => l.locals[i * TRS + n]);
      return ty + k * (2 * (qx * qy + qw * qz) * x + (1 - 2 * (qx * qx + qz * qz)) * y + 2 * (qy * qz - qw * qx) * z);
    };
    const apart = (i: number) => Math.hypot(...place(i).map((q, k) => q - place(esc)[k]));
    const [apart0, high0] = [plane.map(apart), l.locals[esc * TRS + 1]];
    l.play.trick("atlas");
    const low = () => Math.min(...wings.flatMap(({ node, position }) => Array.from({ length: position.length / 3 }, (_, q) => height(node, Array.from(position.subarray(q * 3, q * 3 + 3))))));
    const rest = low();
    let most = 0, over = false, lowest = 9;
    for (let i = 0; i < 180; i++) {
      l.frame();
      plane.forEach((node, k) => expect(apart(node)).toBeCloseTo(apart0[k], 2)); // a cap dips when it is pressed, no more
      lowest = Math.min(lowest, low());
      most = Math.max(most, l.locals[esc * TRS + 1] - high0);
      over ||= Math.abs(l.locals[esc * TRS + 6]) < 0.2; // half a turn: upside down
    }
    expect(most).toBeGreaterThan(0.09);
    expect(over).toBe(true);
    expect(lowest).toBeGreaterThan(rest - 0.0005); // it lies on the deck to begin with
  });

  it("Atlas: the plane rolls on, and never flips over in one frame, when the scroll leaves it in the middle of its roll", () => {
    const upright = (l: ReturnType<typeof laptop>) => Array.from(l.locals.subarray(esc * TRS + 3, esc * TRS + 7));
    for (const speed of [25, 50, 100]) {
      const l = laptop(BEATS["atlas.hold"]);
      l.run();
      l.play.trick("atlas");
      l.run(0.3);
      let most = 0;
      for (let v = BEATS["atlas.hold"], was = upright(l); v < BEATS.takeoff; ) {
        l.go((v += speed / LENGTH / 60)); // hundredths of a screen a second
        const now = upright(l);
        most = Math.max(most, 2 * Math.acos(Math.min(1, Math.abs(was.reduce((n, q, k) => n + q * now[k], 0)))));
        was = now;
      }
      expect((most * 180) / Math.PI, `${speed}`).toBeLessThan(60);
    }
  });

  // the page lays the recording over the picture: a plane that rose in front of the window went behind it
  it.each([[1440, 810], [1440, 900], [390, 844], [820, 1180]])("Atlas: the plane stays below its window all the way round, at %i x %i", (w, h) => {
    const l = laptop(held("atlas"), w, h);
    l.run();
    const out = new Float32Array(4);
    const [bl, br] = ["bl", "br"].map((c) => show.anchors[`win.atlas.${c}`]).map(({ node, at }) => Array.from(l.project(node, at[0], at[1], at[2], out)));
    const parts = model.prims.filter(({ node }) => model.nodes[node].name.startsWith("Lp_Key_") && l.locals[node * TRS + 7] > 0.01);
    l.play.trick("atlas");
    let above = 0;
    for (let i = 0; i < 150; i++) {
      l.frame();
      for (const { node, position } of parts)
        for (let q = 0; q < position.length; q += 3) {
          l.project(node, position[q], position[q + 1], position[q + 2], out);
          const x = out[0], y = out[1];
          if (x > bl[0] && x < br[0]) above = Math.max(above, bl[1] + ((br[1] - bl[1]) * (x - bl[0])) / (br[0] - bl[0]) - y);
        }
    }
    expect(above).toBeLessThan(1); // px
  });
});

describe("the tongue", () => {
  it("wags once when it is out, and again when a hand comes near", () => {
    const l = laptop(0);
    expect(l.run()).toBe(0);
    l.go(BEATS.tongue);
    expect(l.run()).toBeGreaterThan(0.5);
    const [x, y] = l.spot(esc);
    l.hand(x - 700, y);
    expect(l.run()).toBe(0);
    l.hand(x - 150, y);
    expect(l.run()).toBeGreaterThan(0.5);
    l.play.leave();
    l.run();
    expect(l.astray()).toEqual([]);
  });

  it("pops out and snaps back when it is pressed, and no other cap answers under the lid", () => {
    const l = laptop(BEATS.tongue);
    l.run();
    for (const letter of "ASDFGHJKL") l.play.tap(...l.spot(cap(letter)), true);
    expect(heard).toEqual([]);
    l.play.leave();
    l.run();
    l.play.tap(...l.spot(esc), false);
    expect(heard).toHaveLength(1);
    let most = 0;
    for (let i = 0; i < 12; i++) l.frame(), (most = Math.max(most, l.off(esc)));
    expect(most).toBeGreaterThan(0.02); // two centimetres of a sixteen millimetre key
    l.run();
    expect(l.astray()).toEqual([]);
  });
});
