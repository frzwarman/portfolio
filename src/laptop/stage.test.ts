import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene, SceneOptions } from "@/paper-gl/scene";
import type { LaptopAssets } from "./load";
import { follow, FOLLOW_EPS, JUMP, mountStage, readLayout, seconds, SLOW_FRAME_MS, SLOW_GAP_MS, SLOW_RUN, type DeviceFacts, type StageDeps, type StageMode } from "./stage";

// The pin: top at 0, 6.5 stages of scroll plus one stage tall; the stage box is 1440 x 900. So p = scrollY / 5850.
const STAGE_W = 1440;
const STAGE_H = 900;
const PIN_H = 6.5 * STAGE_H + STAGE_H;
const RANGE = PIN_H - STAGE_H;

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

type FakeScene = Scene & { frames: number[]; resized: number[][]; destroyed: boolean; opts: SceneOptions };

function fakeScene(canvas: HTMLCanvasElement, opts: SceneOptions): FakeScene {
  const s: FakeScene = {
    frames: [],
    resized: [],
    destroyed: false,
    opts,
    resize: (w, h, d) => void s.resized.push([w, h, d]),
    frame: (p) => void s.frames.push(p),
    project: (node, x, y, z, out) => (out.set([node as number, x + y + z, 0.5, 1]), out),
    screenQuad: () => false,
    stats: () => ({ calls: 9, triangles: 0, nodes: 0, textures: 0 }),
    destroy: () => void (s.destroyed = true),
  };
  return s;
}

const assets = {
  model: {},
  show: { anchors: { "win.takar.tl": { node: 7, at: Float32Array.from([1, 2, 3]) } } },
  env: {},
  images: [],
} as unknown as LaptopAssets;

function mount({
  layout = "wide",
  device = {},
  load = async () => assets,
  create = fakeScene,
  now,
}: {
  layout?: string;
  device?: Partial<DeviceFacts>;
  load?: () => Promise<LaptopAssets>;
  create?: (c: HTMLCanvasElement, o: SceneOptions) => Scene;
  now?: () => number;
} = {}) {
  const pin = document.createElement("div");
  pin.setAttribute("data-laptop-pin", "");
  pin.style.setProperty("--laptop-layout", layout);
  const stage = document.createElement("div");
  const canvas = document.createElement("canvas");
  stage.append(canvas);
  pin.append(stage);
  document.body.append(pin);
  pin.getBoundingClientRect = () => ({ top: -window.scrollY, height: PIN_H, width: STAGE_W }) as DOMRect;
  stage.getBoundingClientRect = () => ({ top: 0, height: STAGE_H, width: STAGE_W }) as DOMRect;

  const scenes: FakeScene[] = [];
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
    device: () => ({ webgl2: true, saveData: false, memoryGB: 8, ...device }),
    ...(now ? { now } : {}),
  };
  const destroy = mountStage({ pin, stage, canvas, onMode: (m) => modes.push(m), onProgress, onStills, deps });
  mounted.push(destroy);
  return { pin, stage, canvas, destroy, scenes, modes, onProgress, onStills, loader };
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
});

describe("mountStage, pinned", () => {
  it("draws p from the scroll position through the pin", async () => {
    const m = await live();
    const scene = m.scenes[0];
    expect(scene.resized).toEqual([[STAGE_W, STAGE_H, 2]]);
    expect(scene.frames).toEqual([0]);
    for (const [y, p] of [[RANGE / 2, 0.5], [RANGE * 0.3, 0.3], [RANGE * 2, 1], [-50, 0]]) {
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
    scrollTo(RANGE * 0.55);
    frames();
    expect(m.onProgress).toHaveBeenLastCalledWith(expect.closeTo(0.55, 9), "arus", expect.any(Function), expect.closeTo(0.55, 9));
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
    expect(m.scenes[0].frames).toEqual([0]); // nothing is drawn into a lost context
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
    Object.defineProperty(window, "scrollY", { value: RANGE * 0.05, configurable: true, writable: true });
    const m = mount({ device: { webgl2: false } });
    idle();
    await settle();
    expect(m.onStills).toHaveBeenLastCalledWith("shut", "open", expect.closeTo(0.5, 9));
    frames();
    m.onStills.mockClear();
    scrollTo(RANGE * 0.39);
    frames();
    scrollTo(RANGE * 0.42); // still inside takar's hold: same picture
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
    glide(RANGE * 0.3);
    let t = 1000;
    expect(frames(t)).toBe(1);
    const first = m.scenes[0].frames.at(-1)!;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.1); // one frame in: well short of 0.3
    expect(m.onProgress.mock.lastCall![0]).toBeCloseTo(0.3, 9);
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
