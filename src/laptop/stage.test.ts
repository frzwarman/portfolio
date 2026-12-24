import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene, SceneOptions } from "@/paper-gl/scene";
import { BEATS, LENGTH } from "./beats";
import { CHORD, PLAY } from "./film";
import type { LaptopAssets } from "./load";
import type { Play } from "./play";
import { follow, FOLLOW_EPS, JUMP, mountStage, radians, readLayout, seconds, SLOW_FRAME_MS, SLOW_GAP_MS, SLOW_RUN, type DeviceFacts, type StageDeps, type StageMode } from "./stage";

// The pin: top at 0, the film's length of scroll plus one stage tall; the stage box is 1440 x 900. So p = scrollY / RANGE.
const STAGE_W = 1440;
const STAGE_H = 900;
const RANGE = (LENGTH / 100) * STAGE_H;
const PIN_H = RANGE + STAGE_H;
const middle = (a: number, b: number) => (a + b) / 2;
/** Where a link to Takar or Arus lands: the middle of its hold. */
const TAKAR = middle(BEATS.takar, BEATS["takar.hold"]);
const ARUS = middle(BEATS.arus, BEATS["arus.hold"]);

let rafs: FrameRequestCallback[] = [];
let idles: (() => void)[] = [];
const mounted: (() => void)[] = [];
const spies: { mockRestore(): void }[] = [];
let ios: { cb: IntersectionObserverCallback; disconnected: boolean }[] = [];

/** Runs the queued animation frames at time t (ms); returns how many there were. */
function frames(t = 0): number {
  const q = rafs.splice(0);
  q.forEach((f) => f(t));
  return q.length;
}
const idle = () => idles.splice(0).forEach((f) => f());
const settle = () => new Promise((r) => setTimeout(r, 0));

function scrollTo(y: number) {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true, writable: true });
  window.dispatchEvent(new Event("scroll"));
}

type FakeScene = Scene & { frames: number[]; looks: [number, number][]; nudges: unknown[]; resized: number[][]; destroyed: boolean; opts: SceneOptions };

function fakeScene(canvas: HTMLCanvasElement, opts: SceneOptions): FakeScene {
  const s: FakeScene = {
    frames: [],
    looks: [],
    nudges: [],
    resized: [],
    destroyed: false,
    opts,
    resize: (w, h, d) => void s.resized.push([w, h, d]),
    frame: (p, look, nudge) => {
      s.frames.push(p);
      s.looks.push([look?.yaw ?? 0, look?.pitch ?? 0]);
      s.nudges.push(nudge);
    },
    project: (node, x, y, z, out) => (out.set([node === null ? -1 : (node as number), x + y + z, 0.5, 1]), out),
    stats: () => ({ calls: 9, triangles: 0, nodes: 0, textures: 0 }),
    destroy: () => void (s.destroyed = true),
  };
  return s;
}

/** A play that writes down what the stage tells it. `moving` is how many steps from now it has something to draw. */
type FakePlay = Play & { calls: unknown[][]; steps: number[]; moving: number };
function fakePlay(): FakePlay {
  const calls: unknown[][] = [];
  const note = (name: string) => (...args: unknown[]) => void calls.push([name, ...args]);
  const play: FakePlay = {
    calls,
    steps: [],
    moving: 0,
    size: note("size"), hand: note("hand"), tap: note("tap"), leave: note("leave"), watch: note("watch"),
    type: note("type"), trick: note("trick"), number: note("number"), nudge: () => {},
    step: (dt) => (play.steps.push(dt), play.moving-- > 0),
    home: (node, at, out) => out.set([node, at[0], at[1]]),
  };
  return play;
}

const assets = {
  model: {},
  show: { anchors: { "win.takar.tl": { node: 7, at: Float32Array.from([1, 2, 3]) }, "word.takar.tl": { node: 9, at: Float32Array.from([1, 2, 3]) } } },
  env: {},
  images: [],
} as unknown as LaptopAssets;

function mount({
  layout = "wide",
  device = {},
  load = async () => assets,
  create = fakeScene,
  toys = true,
  steps = [],
  now,
}: {
  layout?: string;
  device?: Partial<DeviceFacts>;
  load?: () => Promise<LaptopAssets>;
  create?: (c: HTMLCanvasElement, o: SceneOptions) => Scene;
  toys?: boolean;
  steps?: HTMLElement[];
  now?: () => number;
} = {}) {
  const pin = document.createElement("div");
  pin.setAttribute("data-laptop-pin", "");
  pin.style.setProperty("--laptop-layout", layout);
  const stage = document.createElement("div");
  const canvas = document.createElement("canvas");
  stage.append(canvas);
  pin.append(stage, ...steps);
  document.body.append(pin);
  pin.getBoundingClientRect = () => ({ top: -window.scrollY, height: PIN_H, width: STAGE_W }) as DOMRect;
  stage.getBoundingClientRect = canvas.getBoundingClientRect = () => ({ top: 0, left: 0, height: STAGE_H, width: STAGE_W }) as DOMRect;

  const scenes: FakeScene[] = [];
  const plays: FakePlay[] = [];
  const modes: StageMode[] = [];
  const onProgress = vi.fn();
  const onStills = vi.fn();
  const loader = vi.fn(load);
  const deps: Partial<StageDeps> = {
    load: loader,
    renderer: async () => ({
      createScene: (c: HTMLCanvasElement, o: SceneOptions) => {
        const s = create(c, o) as FakeScene;
        scenes.push(s);
        return s;
      },
      sceneDpr: () => 2,
    }),
    play: toys ? async () => ({ createPlay: () => (plays.push(fakePlay()), plays.at(-1)!) }) : () => Promise.reject(new Error("offline")),
    device: () => ({ webgl2: true, saveData: false, memoryGB: 8, ...device }),
    ...(now ? { now } : {}),
  };
  const destroy = mountStage({ pin, stage, canvas, onMode: (m) => modes.push(m), onProgress, onStills, deps });
  mounted.push(destroy);
  return { pin, stage, canvas, destroy, scenes, plays, modes, onProgress, onStills, loader };
}

/** Mounts, lets the page go idle and the fake scene load, and draws the first frame. */
async function live(opts: Parameters<typeof mount>[0] = {}) {
  const m = mount(opts);
  idle();
  await settle();
  frames();
  return m;
}

beforeEach(() => {
  rafs = [];
  idles = [];
  ios = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => rafs.push(cb));
  vi.stubGlobal("cancelAnimationFrame", (h: number) => (rafs[h - 1] = () => {}));
  vi.stubGlobal("requestIdleCallback", (cb: () => void) => idles.push(cb));
  vi.stubGlobal("cancelIdleCallback", (h: number) => (idles[h - 1] = () => {}));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      rec: { cb: IntersectionObserverCallback; disconnected: boolean };
      constructor(cb: IntersectionObserverCallback) {
        this.rec = { cb, disconnected: false };
        ios.push(this.rec);
      }
      observe() {}
      disconnect() {
        this.rec.disconnected = true;
      }
    },
  );
  spies.push(vi.spyOn(window, "scrollTo").mockImplementation(() => {}));
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true, writable: true });
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  mounted.splice(0).forEach((destroy) => destroy()); // destroy is safe to call twice
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  spies.splice(0).forEach((sp) => sp.mockRestore()); // not vi.restoreAllMocks: that would undo the setup file's matchMedia
});

describe("readLayout", () => {
  it("reads --laptop-layout, and anything but wide or tall is flow", () => {
    const el = document.createElement("div");
    document.body.append(el);
    expect(readLayout(el)).toBe("flow");
    for (const [v, want] of [["wide", "wide"], [" tall ", "tall"], ["flow", "flow"], ["sideways", "flow"]]) {
      el.style.setProperty("--laptop-layout", v);
      expect(readLayout(el)).toBe(want);
    }
  });
});

describe("mountStage in the flow layout", () => {
  it("loads nothing, draws nothing and stays a poster", async () => {
    const m = mount({ layout: "" });
    idle();
    await settle();
    scrollTo(2925);
    expect(frames()).toBe(0);
    expect(m.loader).not.toHaveBeenCalled();
    expect(m.modes).toEqual([]);
    expect(m.onProgress).not.toHaveBeenCalled();
  });

  it("starts when the layout becomes pinned and stops when it goes back to flow", async () => {
    const m = mount({ layout: "flow" });
    m.pin.style.setProperty("--laptop-layout", "wide");
    window.dispatchEvent(new Event("resize"));
    idle();
    await settle();
    frames();
    expect(m.loader).toHaveBeenCalledTimes(1);
    expect(m.modes).toEqual(["live"]);
    m.pin.style.setProperty("--laptop-layout", "flow");
    window.dispatchEvent(new Event("resize"));
    scrollTo(2925);
    expect(frames()).toBe(0);
    expect(m.modes).toEqual(["live", "poster"]);
  });

  it("finds the project again when a turned phone changes the layout, both ways", async () => {
    const into = vi.fn();
    // the steps, 600 px each in flow, are on the page before the stage mounts
    const parts = ["intro", "takar", "arus"].map((id, i) => {
      const el = document.createElement("div");
      el.dataset.step = id;
      el.getBoundingClientRect = () => ({ top: i * 600 - window.scrollY, bottom: (i + 1) * 600 - window.scrollY }) as DOMRect;
      el.scrollIntoView = (how) => into(id, how);
      return el;
    });
    const m = mount({ layout: "tall", steps: parts });
    const turn = (layout: string) => {
      m.pin.style.setProperty("--laptop-layout", layout);
      window.dispatchEvent(new Event("resize"));
    };
    scrollTo(ARUS * RANGE);
    turn("flow");
    expect(into.mock.calls).toEqual([["arus", { behavior: "instant" }]]);
    scrollTo(700); // read on, or back, in flow
    turn("tall");
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    expect(vi.mocked(window.scrollTo).mock.calls[0][0]).toEqual({ top: TAKAR * RANGE, behavior: "instant" });
    // back at the very place of the last frame, the page still hears where it is: in flow it forgot
    frames();
    turn("flow");
    m.onProgress.mockClear();
    turn("tall");
    frames();
    expect(m.onProgress).toHaveBeenCalledTimes(1);
    into.mockClear();
    // before the film and past it nothing is moved
    vi.mocked(window.scrollTo).mockClear();
    scrollTo(2 * PIN_H);
    turn("flow");
    scrollTo(5000);
    turn("tall");
    expect(into).not.toHaveBeenCalled();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});

describe("mountStage, pinned", () => {
  it("draws p from the scroll position through the pin", async () => {
    const m = await live();
    const scene = m.scenes[0];
    expect(scene.resized).toEqual([[STAGE_W, STAGE_H, 2]]);
    expect(scene.frames).toEqual([BEATS.tongue]); // the lid is ajar while the page is at the top
    for (const [y, p] of [[RANGE / 2, 0.5], [RANGE * 0.3, 0.3], [RANGE * 2, 1], [-50, BEATS.tongue]]) {
      scrollTo(y);
      frames();
      expect(scene.frames.at(-1)).toBeCloseTo(p, 9);
    }
  });

  it("measures the pin's top in page coordinates, not the viewport's", async () => {
    Object.defineProperty(window, "scrollY", { value: 400, configurable: true, writable: true });
    const m = mount();
    m.pin.getBoundingClientRect = () => ({ top: 1000 - window.scrollY, height: PIN_H, width: STAGE_W }) as DOMRect;
    window.dispatchEvent(new Event("resize"));
    idle();
    await settle();
    scrollTo(1000 + RANGE / 4);
    frames();
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(0.25, 9);
  });

  it("asks for no frame while p and the size are unchanged", async () => {
    const m = await live();
    scrollTo(1000);
    expect(frames()).toBe(1);
    const drawn = m.scenes[0].frames.length;
    scrollTo(1000);
    scrollTo(1000);
    expect(frames()).toBe(0);
    expect(m.scenes[0].frames).toHaveLength(drawn);
  });

  it("asks for one frame however many scroll events arrive before it", async () => {
    const m = await live();
    scrollTo(100);
    scrollTo(200);
    scrollTo(300);
    expect(frames()).toBe(1);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(300 / RANGE, 9);
  });

  it("reports progress and the docked step after the scene has drawn", async () => {
    const m = await live();
    m.onProgress.mockImplementation(() => expect(m.scenes[0].frames.at(-1)).toBeCloseTo(m.onProgress.mock.lastCall![0], 9));
    scrollTo(RANGE * ARUS);
    frames();
    expect(m.onProgress).toHaveBeenLastCalledWith(expect.closeTo(ARUS, 9), "arus", expect.any(Function), expect.closeTo(ARUS, 9));
    scrollTo(RANGE * 0.95);
    frames();
    expect(m.onProgress).toHaveBeenLastCalledWith(expect.closeTo(0.95, 9), "outro", expect.any(Function), expect.closeTo(0.95, 9));
  });

  it("projects a named anchor through the scene for the component, and nothing for an unknown one", async () => {
    const m = await live();
    const anchor = m.onProgress.mock.lastCall![2];
    const out = new Float32Array(4);
    expect(anchor("win.takar.tl", out)).toBe(true);
    expect(Array.from(out)).toEqual([7, 6, 0.5, 1]);
    expect(anchor("win.nope", out)).toBe(false);
  });

  it("draws nothing while the stage is off screen or the tab is hidden, and catches up after", async () => {
    const m = await live();
    ios[0].cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    scrollTo(500);
    expect(frames()).toBe(0);
    ios[0].cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(frames()).toBe(1);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(500 / RANGE, 9);

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    scrollTo(700);
    expect(frames()).toBe(0);
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames()).toBe(1);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(700 / RANGE, 9);
  });

  it("re-measures and resizes the scene when the stage changes size", async () => {
    const m = await live();
    m.stage.getBoundingClientRect = () => ({ top: 0, height: 700, width: 1000 }) as DOMRect;
    window.dispatchEvent(new Event("resize"));
    expect(frames()).toBe(1);
    expect(m.scenes[0].resized.at(-1)).toEqual([1000, 700, 2]);
  });

  it("keeps its place in the film when the window's height changes: the pin is as long as the screen is high", async () => {
    const m = await live();
    vi.mocked(window.scrollTo).mockImplementation(((to: ScrollToOptions) => scrollTo(to.top!)) as typeof window.scrollTo);
    const resize = (height: number) => {
      m.stage.getBoundingClientRect = () => ({ top: 0, height, width: STAGE_W }) as DOMRect;
      m.pin.getBoundingClientRect = () => ({ top: -window.scrollY, height: (LENGTH / 100 + 1) * height, width: STAGE_W }) as DOMRect;
      window.dispatchEvent(new Event("resize"));
    };
    scrollTo(ARUS * RANGE);
    resize(500);
    expect(window.scrollY).toBeCloseTo((ARUS * RANGE * 500) / STAGE_H, 6);
    frames(16);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(ARUS, 6);
    vi.mocked(window.scrollTo).mockClear();
    for (const y of [0, 2 * PIN_H]) {
      scrollTo(y); // before the film and after it, the page is left where it is
      resize(500 + (y ? 100 : 200));
    }
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("keeps the room where it stands when the window changes: each px of height makes the film above it nine px longer", async () => {
    let film = RANGE;
    const about = document.body.appendChild(document.createElement("section"));
    about.id = "about";
    about.getBoundingClientRect = () => ({ top: film - window.scrollY }) as DOMRect;
    Object.defineProperty(window, "scrollY", { value: film, configurable: true, writable: true }); // the address led to it: no scroll to hear of
    const m = await live();
    const by = vi.fn((to: ScrollToOptions) => scrollTo(window.scrollY + to.top!));
    vi.stubGlobal("scrollBy", by);
    const resize = (height: number, layout: string) => {
      film = (layout === "flow" ? 4 : LENGTH / 100) * height;
      m.pin.style.setProperty("--laptop-layout", layout);
      m.stage.getBoundingClientRect = () => ({ top: 0, height, width: STAGE_W }) as DOMRect;
      m.pin.getBoundingClientRect = () => ({ top: -window.scrollY, height: film + height, width: STAGE_W }) as DOMRect;
      window.dispatchEvent(new Event("resize"));
    };
    for (const into of [0, 40]) {
      if (into) scrollTo(film + into);
      for (const [height, layout] of [[1000, "wide"], [500, "wide"], [500, "flow"], [700, "flow"], [900, "wide"]] as const) {
        resize(height, layout);
        expect(about.getBoundingClientRect().top, `${height} ${layout}`).toBeCloseTo(-into, 6);
      }
    }
    // a phone's bars come and go in the middle of a flick, and change no length: the page is the finger's
    by.mockClear();
    Object.defineProperty(window, "scrollY", { value: film + 90, configurable: true, writable: true });
    window.dispatchEvent(new Event("resize"));
    expect(by).not.toHaveBeenCalled();
  });

  it("draws no more than 2880 x 1800 pixels, and never fewer than the window has", async () => {
    const m = await live();
    const drawn = (width: number, height: number) => {
      m.stage.getBoundingClientRect = () => ({ top: 0, height, width }) as DOMRect;
      window.dispatchEvent(new Event("resize"));
      frames();
      return m.scenes[0].resized.at(-1)![2];
    };
    expect(2560 * 1330 * drawn(2560, 1330) ** 2).toBeCloseTo(2880 * 1800, 0);
    expect(drawn(3840, 2000)).toBe(1);
  });

  it("starts as a poster and turns live on the first drawn frame", async () => {
    const m = mount();
    expect(m.modes).toEqual([]);
    idle();
    await settle();
    expect(m.modes).toEqual([]);
    frames();
    expect(m.modes).toEqual(["live"]);
  });
});

describe("mountStage fallbacks", () => {
  it("shows the stills further on in the film until the model is here, and the shut laptop only where the film starts", async () => {
    const m = await live({ load: () => new Promise(() => {}) });
    expect(m.loader).toHaveBeenCalled();
    expect(m.modes).toEqual([]);
    scrollTo(TAKAR * RANGE);
    frames(16);
    expect(m.modes).toEqual(["stills"]);
    expect(m.onStills.mock.calls.at(-1)![0]).toBe("takar");
    scrollTo(0);
    frames(32);
    expect(m.modes).toEqual(["stills", "poster"]);
  });

  it.each<[string, Partial<DeviceFacts>]>([
    ["no WebGL2", { webgl2: false }],
    ["reduced data", { saveData: true }],
    ["2 GB of memory", { memoryGB: 2 }],
  ])("uses the stills with %s, and loads nothing", async (_, device) => {
    const m = mount({ device });
    idle();
    await settle();
    expect(m.modes).toEqual(["stills"]);
    expect(m.loader).not.toHaveBeenCalled();
  });

  it("goes live with 4 GB of memory, or when the device does not say", async () => {
    expect((await live({ device: { memoryGB: 4 } })).modes).toEqual(["live"]);
    expect((await live({ device: { memoryGB: undefined } })).modes).toEqual(["live"]);
  });

  it("uses the stills when the loader rejects", async () => {
    const m = await live({ load: () => Promise.reject(new Error("/models/mbp13.glb: 404")) });
    expect(m.modes).toEqual(["stills"]);
  });

  it("uses the stills when createScene throws", async () => {
    const m = await live({
      create: () => {
        throw new Error("scene: WebGL2 is not available");
      },
    });
    expect(m.modes).toEqual(["stills"]);
  });

  it("uses the stills while the context is lost and goes live again when it is restored", async () => {
    const m = await live();
    const { onState } = m.scenes[0].opts;
    onState!("lost");
    expect(m.modes).toEqual(["live", "stills"]);
    scrollTo(1000);
    frames();
    expect(m.scenes[0].frames).toEqual([BEATS.tongue]); // nothing is drawn into a lost context
    onState!("live");
    frames();
    expect(m.modes).toEqual(["live", "stills", "live"]);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(1000 / RANGE, 9);
  });

  it(`gives up for good after ${SLOW_RUN} frames in a row slower than ${SLOW_FRAME_MS} ms`, async () => {
    let t = 0;
    let cost = SLOW_FRAME_MS + 1;
    const m = await live({ now: () => (t += cost) }); // read before and after frame(p): each frame measures `cost`
    for (let k = 1; k < SLOW_RUN - 1; k++) {
      scrollTo(k);
      frames();
    }
    cost = 1; // one fast frame resets the run
    scrollTo(SLOW_RUN);
    frames();
    cost = SLOW_FRAME_MS + 1;
    for (let k = 1; k < SLOW_RUN; k++) {
      scrollTo(SLOW_RUN + k);
      frames();
    }
    expect(m.modes).toEqual(["live"]);
    scrollTo(1000);
    frames();
    expect(m.modes).toEqual(["live", "stills"]);
    expect(m.scenes[0].destroyed).toBe(true);
    m.scenes[0].opts.onState!("live");
    expect(m.modes).toEqual(["live", "stills"]);
  });

  it("reports the stills to cross-fade when they change, and at once on entering stills", async () => {
    Object.defineProperty(window, "scrollY", { value: RANGE * middle(BEATS.tongue, BEATS.open), configurable: true, writable: true });
    const m = mount({ device: { webgl2: false } });
    idle();
    await settle();
    expect(m.onStills).toHaveBeenLastCalledWith("shut", "open", expect.closeTo(0.5, 9));
    frames();
    m.onStills.mockClear();
    scrollTo(RANGE * TAKAR);
    frames();
    scrollTo(RANGE * middle(TAKAR, BEATS["takar.hold"])); // still inside takar's hold: same picture
    frames();
    expect(m.onStills.mock.calls).toEqual([["takar", "takar", 0]]);
  });
});

describe("follow", () => {
  const run = (hz: number, secs: number) => {
    const st = new Float64Array([0, 0]);
    const n = Math.round(secs * hz);
    for (let i = 0; i < n; i++) follow(st, 1, 0.07, 1 / hz);
    return st;
  };

  it("is the same picture at any frame rate", () => {
    const once = new Float64Array([0, 0]);
    follow(once, 1, 0.07, 0.2);
    for (const hz of [30, 60, 120, 240]) {
      const st = run(hz, 0.2);
      expect(st[0], `${hz} Hz`).toBeCloseTo(once[0], 9);
      expect(st[1], `${hz} Hz`).toBeCloseTo(once[1], 6);
    }
  });

  it("is critically damped: it closes in without ever passing the target", () => {
    const st = new Float64Array([0, 0]);
    let last = 0;
    for (let i = 0; i < 120; i++) {
      follow(st, 1, 0.07, 1 / 60);
      expect(st[0]).toBeGreaterThanOrEqual(last);
      expect(st[0]).toBeLessThanOrEqual(1);
      last = st[0];
    }
    expect(1 - last).toBeLessThan(FOLLOW_EPS);
  });

  it("reads a CSS time", () => {
    expect(seconds("70ms")).toBeCloseTo(0.07, 12);
    expect(seconds(" 0.2s ")).toBeCloseTo(0.2, 12);
    for (const bad of ["", "0s", "-5ms", "70", "fast"]) expect(seconds(bad), bad).toBe(0);
  });
});

describe("mountStage, following the scroll", () => {
  const smooth = async () => {
    const m = mount();
    m.pin.style.setProperty("--laptop-follow", "100ms");
    window.dispatchEvent(new Event("resize"));
    idle();
    await settle();
    frames();
    return m;
  };
  const picture = (m: ReturnType<typeof mount>) => m.onProgress.mock.lastCall![3] as number;
  /** Scrolls to y as a scrub does: many small events, none of them a jump. */
  const glide = (y: number) => {
    const from = window.scrollY;
    const n = Math.ceil(Math.abs(y - from) / (RANGE * JUMP * 0.5)) || 1;
    for (let k = 1; k <= n; k++) scrollTo(from + ((y - from) * k) / n);
  };

  it("draws the picture trailing p, reports the raw p beside it, and stops asking for frames once it lands", async () => {
    const m = await smooth();
    glide(RANGE * BEATS["bang.hold"]);
    let t = 1000;
    expect(frames(t)).toBe(1);
    const first = m.scenes[0].frames.at(-1)!;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(BEATS["bang.hold"] / 3); // one frame in: well short of it
    expect(m.onProgress.mock.lastCall![0]).toBeCloseTo(BEATS["bang.hold"], 9);
    expect(m.onProgress.mock.lastCall![1]).toBe("work"); // the step follows the scroll, not the picture
    expect(picture(m)).toBe(first);
    let n = 0;
    while (frames((t += 1000 / 60)) && n < 600) n++;
    expect(n).toBeGreaterThan(10);
    expect(n).toBeLessThan(90); // lands within one and a half seconds at 60 Hz
    expect(m.scenes[0].frames.at(-1)).toBe(m.onProgress.mock.lastCall![0]); // exactly on p
    expect(picture(m)).toBe(m.onProgress.mock.lastCall![0]);
    expect(frames((t += 16))).toBe(0); // at rest: no frames
  });

  it("counts the first step from rest as one frame, however long the page sat still", async () => {
    const m = await smooth();
    glide(RANGE / 2);
    frames(1000);
    const oneFrame = m.scenes[0].frames.at(-1)!;
    m.destroy();
    scrollTo(0);
    const n = await smooth();
    glide(RANGE / 2);
    frames(9_999_999);
    expect(n.scenes[0].frames.at(-1)).toBeCloseTo(oneFrame, 12);
  });

  it("lets a resize that moves no box (a phone's URL bar; the pin and the stage are in svh) go on following", async () => {
    const m = await smooth();
    glide(RANGE / 2);
    frames(1000);
    const before = m.scenes[0].frames.at(-1)!;
    window.dispatchEvent(new Event("resize"));
    frames(1016);
    const after = m.scenes[0].frames.at(-1)!;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThan(0.5); // still on its way: no snap
    expect(m.scenes[0].resized).toHaveLength(1);
  });

  it("snaps to p on a resize that changes the stage and when the tab comes back", async () => {
    const m = await smooth();
    glide(RANGE / 2);
    frames(1000);
    m.stage.getBoundingClientRect = () => ({ top: 0, height: STAGE_H, width: STAGE_W - 100 }) as DOMRect;
    window.dispatchEvent(new Event("resize"));
    frames(1016);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(0.5, 12);
    expect(frames(1032)).toBe(0);

    glide(RANGE * 0.8);
    frames(2000);
    expect(m.scenes[0].frames.at(-1)).toBeLessThan(0.6);
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    frames(2016); // the frame asked for before the tab hid; it asks for no more
    expect(frames(2032)).toBe(0);
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    frames(60_000);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(0.8, 12);
  });

  it("starts on the ?p= frame, not on the way to it", async () => {
    window.history.replaceState(null, "", "/?p=0.285");
    Object.defineProperty(window, "scrollTo", { value: ({ top }: { top: number }) => scrollTo(top), configurable: true, writable: true });
    const m = mount();
    m.pin.style.setProperty("--laptop-follow", "100ms");
    idle();
    await settle();
    frames(1000);
    expect(m.scenes[0].frames).toEqual([expect.closeTo(0.285, 9)]);
  });

  it("lands a jump (a Touch Bar key, an anchor) at once instead of rushing through every beat", async () => {
    const m = await smooth();
    scrollTo(RANGE * 0.6);
    frames(1000);
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(0.6, 12);
    expect(frames(1016)).toBe(0);
  });

  // the next section comes up over the stage's last screen: whatever is drawn there, nobody sees
  it("ends at once where the next section covers the stage, and draws nothing under it", async () => {
    const m = await smooth();
    glide(RANGE * 0.97);
    frames(1000);
    expect(picture(m)).toBeLessThan(0.5);
    glide(RANGE - 0.3); // a link to that section lands a hair short of it
    expect(frames(1016)).toBe(1);
    expect(m.onProgress.mock.lastCall!.filter((x) => typeof x === "number")).toEqual([1, 1]);
    m.plays[0].moving = 99; // the toy would go on for as long
    window.dispatchEvent(Object.assign(new Event("pointermove"), { clientX: 700, clientY: 400, pointerType: "mouse" }));
    expect(frames(1032)).toBe(0);
    glide(RANGE * 0.99);
    expect(frames(1048)).toBe(1); // and is back with the scroll
  });

  it(`counts frames that come more than ${SLOW_GAP_MS.toFixed(1)} ms apart while following as slow, and gives up after ${SLOW_RUN}`, async () => {
    const run = async (gap: number) => {
      const m = await smooth();
      let t = 1000;
      for (let k = 1; k <= SLOW_RUN + 2; k++) {
        scrollTo((RANGE * JUMP * k) / 2);
        frames((t += gap));
      }
      return m;
    };
    expect((await run(1000 / 60)).modes).toEqual(["live"]);
    mounted.splice(0).forEach((destroy) => destroy());
    scrollTo(0);
    const slow = await run(40);
    expect(slow.modes).toEqual(["live", "stills"]);
    expect(slow.scenes[0].destroyed).toBe(true);
  });
});

describe("URL switches", () => {
  it("?p= puts the window at that progress once, instantly", async () => {
    window.history.replaceState(null, "", "/?p=0.5");
    mount();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: RANGE / 2, behavior: "instant" });
    window.dispatchEvent(new Event("resize"));
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it("?p= does nothing in the flow layout", () => {
    window.history.replaceState(null, "", "/?p=0.5");
    mount({ layout: "flow" });
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("?stage=stills forces the stills and ?stage=poster the poster", async () => {
    window.history.replaceState(null, "", "/?stage=stills");
    const a = await live();
    expect(a.modes).toEqual(["stills"]);
    expect(a.loader).not.toHaveBeenCalled();
    a.destroy();
    window.history.replaceState(null, "", "/?stage=poster");
    const b = await live();
    expect(b.modes).toEqual([]);
    expect(b.loader).not.toHaveBeenCalled();
  });
});

describe("a bare environment", () => {
  it("survives no IntersectionObserver, ResizeObserver, matchMedia or requestIdleCallback", async () => {
    for (const name of ["IntersectionObserver", "matchMedia", "requestIdleCallback", "cancelIdleCallback"]) vi.stubGlobal(name, undefined);
    const RO = window.ResizeObserver; // the setup file defines it unconfigurable, so assign rather than stub
    (window as { ResizeObserver?: unknown }).ResizeObserver = undefined;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const flow = mount({ layout: "" });
      flow.destroy();
      const m = mount();
      await vi.runAllTimersAsync();
      for (let i = 0; i < 10; i++) await Promise.resolve();
      frames();
      expect(m.modes).toEqual(["live"]);
      m.destroy();
    } finally {
      window.ResizeObserver = RO;
      vi.useRealTimers();
    }
  });
});

describe("destroy", () => {
  it("removes every listener it added and destroys the scene", async () => {
    const added: unknown[][] = [];
    const removed: unknown[][] = [];
    for (const target of [window, document]) {
      const add = target.addEventListener.bind(target);
      const remove = target.removeEventListener.bind(target);
      const a = vi.spyOn(target, "addEventListener").mockImplementation((t: string, f: EventListenerOrEventListenerObject, o?: unknown) => {
        added.push([target, t, f]);
        add(t, f, o as AddEventListenerOptions);
      });
      const r = vi.spyOn(target, "removeEventListener").mockImplementation((t: string, f: EventListenerOrEventListenerObject, o?: unknown) => {
        removed.push([target, t, f]);
        remove(t, f, o as EventListenerOptions);
      });
      spies.push(a, r);
    }
    const m = await live();
    scrollTo(10); // a frame is pending when it is destroyed
    m.destroy();
    expect(added.length).toBeGreaterThan(0);
    expect(removed).toEqual(expect.arrayContaining(added));
    expect(m.scenes[0].destroyed).toBe(true);
    expect(ios.every((o) => o.disconnected)).toBe(true);
    const drawn = m.scenes[0].frames.length;
    frames();
    scrollTo(500);
    expect(frames()).toBe(0);
    expect(m.scenes[0].frames).toHaveLength(drawn);
  });

  it("destroys a scene that finishes loading after destroy", async () => {
    let finish: (a: LaptopAssets) => void = () => {};
    const m = mount({ load: () => new Promise((r) => (finish = r)) });
    idle();
    m.destroy();
    finish(assets);
    await settle();
    expect(m.scenes.every((s) => s.destroyed)).toBe(true);
    expect(m.modes).toEqual([]);
  });
});

describe("radians", () => {
  it("reads a CSS angle", () => {
    expect(radians("180deg")).toBeCloseTo(Math.PI, 12);
    expect(radians(" 0.5rad ")).toBe(0.5);
    expect(radians("0.25turn")).toBeCloseTo(Math.PI / 2, 12);
    for (const bad of ["", "3.5", "fast", "10px"]) expect(radians(bad), bad).toBe(0);
  });
});

describe("mountStage, the laptop as a toy", () => {
  const YAW = (3.5 * Math.PI) / 180;
  const PITCH = (2 * Math.PI) / 180;
  const HZ = 1000 / 60;
  /** Stubs the (pointer: fine) query; everything else stays as the setup file has it. */
  const pointer = (fine: boolean) => {
    const base = window.matchMedia;
    vi.stubGlobal("matchMedia", (q: string) => ({ ...base(q), matches: q === "(pointer: fine)" ? fine : false }));
  };
  const tokens = async (over: Record<string, string> = {}, fine = true) => {
    pointer(fine);
    const m = mount();
    for (const [name, v] of Object.entries({ "look-yaw": "3.5deg", "look-pitch": "2deg", "look-half": "450ms", ...over })) m.pin.style.setProperty(`--laptop-${name}`, v);
    window.dispatchEvent(new Event("resize"));
    idle();
    await settle();
    frames();
    return m;
  };
  type Mounted = Awaited<ReturnType<typeof tokens>>;
  const point = (type: string, on: EventTarget, x: number, y: number, pointerType = "mouse") =>
    on.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, pointerType, button: 0 }));
  const move = (x: number, y: number, pointerType = "mouse") => point("pointermove", window, x, y, pointerType);
  const leave = () => document.dispatchEvent(new Event("pointerout"));
  const trick = (m: Mounted, slug = "takar") => m.canvas.dispatchEvent(new CustomEvent(PLAY, { bubbles: true, detail: { slug } }));
  /** Runs 60 Hz frames from t until none is asked for; returns the time it stopped. */
  const run = (t: number, until = t + 20_000) => {
    while (frames(t) && t < until) t += HZ;
    return t;
  };
  const picture = (m: Mounted) => m.onProgress.mock.lastCall![3] as number;
  const add = (m: Mounted, html: string) => {
    m.stage.insertAdjacentHTML("beforeend", html);
    return m.stage.lastElementChild!;
  };

  it("leans the camera toward a fine pointer, eases in with a half-life near 0.45 s, and draws nothing once it lands", async () => {
    const m = await tokens();
    const scene = m.scenes[0];
    move(STAGE_W, 0); // the top-right corner
    let t = 1000;
    frames(t);
    expect(scene.looks.at(-1)![0]).toBeGreaterThan(0);
    expect(scene.looks.at(-1)![0]).toBeLessThan(YAW * 0.05); // no 1:1 jump to the pointer
    while (scene.looks.at(-1)![0] < YAW / 2) frames((t += HZ));
    expect(t - 1000).toBeGreaterThan(380);
    expect(t - 1000).toBeLessThan(520);
    const end = run(t);
    expect(end - 1000).toBeGreaterThan(1500); // the stop has weight: about two seconds to settle
    expect(end - 1000).toBeLessThan(3000);
    expect(scene.looks.at(-1)![0]).toBe(YAW);
    expect(scene.looks.at(-1)![1]).toBe(-PITCH);
    expect(frames(end + 16)).toBe(0);
    expect(new Set(scene.frames)).toEqual(new Set([BEATS.tongue])); // the scroll's picture never moved
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("reports progress on frames moved only by the look, with the same arguments", async () => {
    const m = await tokens();
    scrollTo(RANGE * ARUS);
    frames(500);
    const before = m.onProgress.mock.calls.length;
    move(0, STAGE_H / 2);
    frames(1000);
    frames(1016);
    expect(m.onProgress.mock.calls.length).toBe(before + 2);
    expect(m.onProgress).toHaveBeenLastCalledWith(expect.closeTo(ARUS, 9), "arus", expect.any(Function), expect.closeTo(ARUS, 9));
  });

  it("looks straight ahead again when the pointer leaves the window, and lets go of the parts", async () => {
    const m = await tokens();
    move(STAGE_W, STAGE_H);
    const t = run(1000);
    expect(m.scenes[0].looks.at(-1)).toEqual([YAW, PITCH]);
    leave();
    run(t + 16);
    expect(m.scenes[0].looks.at(-1)).toEqual([0, 0]);
    expect(m.plays[0].calls.slice(-2)).toEqual([["leave"], ["watch", false]]);
  });

  it("gives a coarse pointer, touch moves and the stills no lean", async () => {
    const coarse = await tokens({}, false);
    move(STAGE_W, 0);
    run(1000);
    expect(coarse.scenes[0].frames).toHaveLength(1);
    coarse.destroy();
    const fine = await tokens();
    move(STAGE_W, 0, "touch");
    run(1000);
    expect(fine.scenes[0].frames).toHaveLength(1);
    fine.destroy();
    window.history.replaceState(null, "", "/?stage=stills");
    const stills = await tokens();
    stills.onProgress.mockClear();
    move(STAGE_W, 0);
    run(1000);
    expect(stills.onProgress).not.toHaveBeenCalled();
  });

  it("sticks esc out of the shut lid by itself once the scene is live, and lets the scroll take over", async () => {
    const m = await tokens({ tongue: "1.2s" });
    expect(picture(m)).toBeLessThan(BEATS.tongue * 0.1);
    let t = 0;
    while (picture(m) < BEATS.tongue * 0.95 && t < 5000) frames((t += HZ));
    expect(t).toBeGreaterThan(900);
    expect(t).toBeLessThan(1500);
    t = run(t);
    expect(picture(m)).toBe(BEATS.tongue);
    expect(m.onProgress.mock.lastCall![0]).toBe(0); // the page did not move
    scrollTo((RANGE * BEATS.tongue) / 2); // short of it: the lid stays where it is, never dips
    t = run(t + 1000);
    expect(picture(m)).toBe(BEATS.tongue);
    scrollTo(RANGE * BEATS.tongue * 3);
    t = run(t + 1000);
    expect(picture(m)).toBeCloseTo(BEATS.tongue * 3, 9);
    scrollTo(0);
    t = run(t + 1000);
    expect(picture(m)).toBe(BEATS.tongue);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("keeps the lid shut in the stills", async () => {
    window.history.replaceState(null, "", "/?stage=stills");
    const m = await tokens({ tongue: "1.2s" });
    run(1000);
    expect(picture(m)).toBe(0);
  });

  describe("a link to a project", () => {
    const heard: number[] = [];
    const hear = (e: Event) => heard.push((e as CustomEvent<{ n: number }>).detail.n);
    beforeEach(() => {
      heard.length = 0;
      window.addEventListener(CHORD, hear);
    });
    afterEach(() => window.removeEventListener(CHORD, hear));

    /** Clicks an in-page link; the browser then scrolls there at once. */
    const go = (m: Mounted, p: number) => {
      const link = add(m, '<a href="/#there">there</a>');
      link.addEventListener("click", (e) => e.preventDefault());
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      scrollTo(RANGE * p);
    };
    /** Every frame from t until the picture lands: [ms since t, picture]. */
    const film = (m: Mounted, t: number) => {
      const seen: [number, number][] = [];
      for (let k = 0; frames(t + k * HZ) && k < 1000; k++) seen.push([k * HZ, picture(m)]);
      return seen;
    };
    const paced = { follow: "70ms", replay: "900ms" };

    it("plays its world open, from its number key, and it stands after --laptop-replay", async () => {
      const m = await tokens(paced);
      go(m, ARUS);
      const seen = film(m, 1000);
      expect(seen[0][1]).toBeGreaterThanOrEqual(BEATS["arus.key"]);
      expect(seen[0][1]).toBeLessThan(middle(BEATS["arus.key"], BEATS.arus));
      seen.reduce((last, [, v]) => (expect(v).toBeGreaterThanOrEqual(last), v), 0);
      const stands = seen.find(([, v]) => v >= BEATS.arus)![0];
      expect(stands).toBeGreaterThan(800);
      expect(stands).toBeLessThan(1000);
      expect(picture(m)).toBeCloseTo(ARUS, 12); // and lands where the scroll is
      expect(m.onProgress.mock.calls.every(([p], i) => i === 0 || Math.abs(p - ARUS) < 1e-9 || p === 0)).toBe(true); // the page itself was there all along
      expect(frames(60_000)).toBe(0);
      expect(heard).toEqual([3]);
      expect(m.plays[0].calls).toContainEqual(["number", 3]);
    });

    it("plays it from further down the page too, where the browser says last that the stage is back on the screen", async () => {
      const m = await tokens(paced);
      const sees = (isIntersecting: boolean) => ios[0].cb([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
      scrollTo(RANGE * 1.4);
      run(500);
      sees(false);
      go(m, ARUS);
      sees(true);
      expect(film(m, 1000)[0][1]).toBeLessThan(middle(BEATS["arus.key"], BEATS.arus));
      expect(heard).toEqual([3]);
    });

    it("goes on from where the picture is when it is already on its way through that world", async () => {
      const m = await tokens(paced);
      const from = middle(BEATS["takar.key"], BEATS.takar);
      scrollTo(RANGE * from);
      run(500);
      go(m, from + JUMP * 1.5);
      expect(film(m, 1000)[0][1]).toBeGreaterThan(from);
      expect(heard).toEqual([]);
    });

    it("cuts to every other place, and wherever a jump that is not a link lands", async () => {
      const m = await tokens(paced);
      for (const p of [1, BEATS["bang.hold"], 0]) {
        go(m, p);
        frames(1000);
        expect(picture(m)).toBeCloseTo(Math.max(p, BEATS.tongue), 12);
      }
      scrollTo(RANGE * ARUS); // End, Page Down, the browser's own scroll position
      frames(2000);
      expect(picture(m)).toBeCloseTo(ARUS, 12);
      expect(heard).toEqual([]);
    });

    it("gives the picture back, without a jump, to a scroll that starts on the way", async () => {
      const m = await tokens(paced);
      go(m, TAKAR);
      let t = 1000;
      for (let k = 0; k < 20; k++) frames((t += HZ));
      const at = picture(m);
      scrollTo(RANGE * TAKAR + 90);
      const seen = film(m, t + HZ);
      expect(seen[0][1] - at).toBeLessThan(0.004); // no lurch
      expect(seen.at(-1)![0]).toBeLessThan(1000); // but it does not dawdle either: the whole trip takes twice that
      expect(picture(m)).toBeCloseTo(TAKAR + 90 / RANGE, 12);
    });

    it("sounds a number key's chord, and presses it, whenever the picture passes it forwards", async () => {
      const m = await tokens(); // no smoothing: the picture is the scroll
      const step = (p: number) => (scrollTo(RANGE * p), frames(1000));
      const key = BEATS["atlas.key"];
      step(key - 0.02); // a cut
      expect(heard).toEqual([]);
      step(key + 0.01);
      expect(heard).toEqual([4]);
      step(key - 0.01);
      expect(heard).toEqual([4]);
      step(key);
      expect(heard).toEqual([4, 4]);
      expect(m.plays[0].calls.filter(([name]) => name === "number")).toEqual([["number", 4], ["number", 4]]);
    });
  });

  it("asks for frames only while the play moves, and lays its offsets on each of them", async () => {
    const m = await tokens();
    const scene = m.scenes[0];
    const before = scene.frames.length;
    m.plays[0].moving = 3;
    trick(m);
    const t = run(1000);
    expect(scene.frames).toHaveLength(before + 3);
    expect(scene.nudges.at(-1)).toBe(m.plays[0].nudge);
    expect(m.onProgress).toHaveBeenCalledTimes(before + 3); // what lies over the parts moves with them
    expect(frames(t)).toBe(0);
  });

  it("goes on from where it was after a stall or a hidden tab, not from where it would have been", async () => {
    const m = await tokens();
    const { steps } = m.plays[0];
    m.plays[0].moving = 100;
    trick(m);
    frames(1000);
    frames(1000 + HZ);
    expect(steps.at(-1)).toBeCloseTo(1 / 60, 9);
    frames(9000);
    expect(steps.at(-1)).toBe(0.1);
    document.dispatchEvent(new Event("visibilitychange"));
    frames(60_000);
    expect(steps.at(-1)).toBeCloseTo(1 / 60, 9);
  });

  it("tells the play where the pointer is in the picture, however large the page shows it, and what lies over it", async () => {
    const m = await tokens();
    const { calls } = m.plays[0];
    m.canvas.getBoundingClientRect = () => ({ left: -100, top: 50, width: STAGE_W * 2, height: STAGE_H * 2 }) as DOMRect;
    const hand = (on: EventTarget) => {
      calls.length = 0;
      point("pointermove", on, 100, 150);
      return calls;
    };
    expect(hand(m.canvas)).toEqual([["hand", 100, 50, expect.any(Number), true], ["watch", false]]);
    expect(hand(add(m, '<a href="/projects/takar" data-window-link></a>'))).toEqual([["hand", 100, 50, expect.any(Number), false], ["watch", true]]);
    expect(hand(add(m, "<button></button>"))[0].at(-1)).toBe(false);
    expect(hand(add(m, '<button data-word="takar"></button>'))[0].at(-1)).toBe(true); // it lies on the caps and is about them
    expect(hand(document.body)[0].at(-1)).toBe(false);
  });

  it("presses for a mouse and a finger, never through a link, and leaves a finger its vertical scroll", async () => {
    const m = await tokens();
    const { calls } = m.plays[0];
    calls.length = 0;
    point("pointerdown", m.canvas, 10, 20);
    point("pointerdown", m.canvas, 30, 40, "touch");
    point("pointerdown", add(m, '<a href="/">home</a>'), 10, 20);
    expect(calls).toEqual([["tap", 10, 20, false], ["tap", 30, 40, true]]);
    expect(m.stage.style.touchAction).toBe("pan-y pinch-zoom");
    m.destroy();
    expect(m.stage.style.touchAction).toBe("");
  });

  it("hears letters typed anywhere but in a field or with a shortcut, and prevents nothing", async () => {
    const m = await tokens();
    const { calls } = m.plays[0];
    calls.length = 0;
    const type = (key: string, on: EventTarget = document.body, more: KeyboardEventInit = {}) => {
      const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
      on.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    };
    type("l");
    type("U", document.body, { shiftKey: true });
    type("1");
    type("Enter");
    type("n", document.body, { metaKey: true });
    type("n", document.body, { repeat: true });
    type("n", add(m, "<input>"));
    expect(calls).toEqual([["type", "L"], ["type", "U"]]);
    trick(m, "arus");
    expect(calls.at(-1)).toEqual(["trick", "arus"]);
  });

  it("keeps a word's button on the caps' own places", async () => {
    const m = await tokens();
    const anchor = m.onProgress.mock.lastCall![2];
    const out = new Float32Array(4);
    expect(anchor("word.takar.tl", out)).toBe(true);
    expect(Array.from(out)).toEqual([-1, 9 + 1 + 2, 0.5, 1]); // home's answer, projected from the world
  });

  it(`switches the toy off, and not the film, after ${SLOW_RUN} slow frames in a row in which it moved`, async () => {
    let clock = 0;
    const m = await live({ now: () => (clock += SLOW_FRAME_MS + 1) });
    const [scene, play] = [m.scenes[0], m.plays[0]];
    play.moving = 1000;
    trick(m);
    const t = run(1000);
    expect(t - 1000).toBeCloseTo((SLOW_RUN + 1) * HZ, 6); // the slow ones, and one more
    expect(m.modes).toEqual(["live"]);
    expect(scene.nudges.at(-1)).toBeUndefined(); // that one has every part back in its place
    play.calls.length = 0;
    point("pointermove", m.canvas, 10, 10);
    trick(m);
    expect(play.calls).toEqual([]);
    for (let k = 1; k <= SLOW_RUN; k++) {
      scrollTo(k);
      frames();
    }
    expect(m.modes).toEqual(["live", "stills"]); // the film's own slow frames still count
  });

  it("plays the film without the toy when it cannot be loaded", async () => {
    const m = await live({ toys: false });
    expect(m.modes).toEqual(["live"]);
    trick(m);
    point("pointermove", m.canvas, 10, 10);
    scrollTo(RANGE / 2);
    frames();
    expect(m.scenes[0].frames.at(-1)).toBeCloseTo(0.5, 9);
  });

  it("never nudges the page: a scroll that stops between two resting points stays put", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      mount();
      scrollTo(RANGE * (BEATS["takar.hold"] + 0.01));
      vi.advanceTimersByTime(2000);
      expect(window.scrollTo).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
