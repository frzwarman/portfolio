/**
 * The home page hero's stage engine: framework-free, it decides what the stage shows and drives the laptop scene
 * from the scroll position. The component that calls mountStage renders the DOM (poster, canvas, stills, Touch Bar)
 * and only reflects what the callbacks say; text motion is native sticky scrolling and is not touched here.
 *
 * Layout is CSS's decision, published on the pin as `--laptop-layout: flow | wide | tall` (anything else is flow).
 * Flow loads and draws nothing. Pinned (wide or tall), p = sectionProgress(scrollY, pin top, pin height, stage box
 * height); one passive scroll listener asks for at most one animation frame per change of p or size, and nothing
 * runs while the stage is off screen or the tab is hidden.
 *
 * The picture (the scene or the stills) does not jump to p: it follows it as a critically damped spring whose time
 * constant is the token --laptop-follow on the pin (unset or 0: no smoothing), so the scrub reads as footage rather
 * than a slideshow. The follow is exact for any frame rate, keeps asking for frames only until it has landed on p,
 * and snaps straight to p on the first frame, after ?p=, on every relayout (resize) and when the tab or the stage
 * comes back into view, and on a jump (JUMP). Only the picture follows; onProgress reports the raw p for the text and the Touch Bar.
 *
 * Modes: "poster" (the shut still; the start, and always in flow), "live" (the WebGL2 scene has drawn), "stills"
 * (the Cycles stills, cross-faded by stillMix). Once the page is idle the engine picks live unless WebGL2 is
 * missing, the visitor asked for reduced data, the device reports LOW_MEMORY_GB or less, or the URL says otherwise.
 * Any failure on the live path, a lost context and a device that cannot keep up (slow script or dropped frames) all
 * end in stills; nothing throws.
 *
 * For testing and screenshots, in the URL:
 *   ?p=0.42        in a pinned layout, scroll once (instantly) to that progress after layout
 *   ?stage=stills  use the stills, never load the scene
 *   ?stage=poster  stay on the poster, never load the scene
 */
import { clamp01, scrollForProgress, sectionProgress } from "@/motion/progress";
import type { createScene, Scene, sceneDpr } from "@/paper-gl/scene";
import { newStillMix, settleAt, stepAt, stillMix, type StepId, type StillId } from "./beats";
import { loadLaptop, type LaptopAssets } from "./load";

export type StageLayout = "flow" | "wide" | "tall";
export type StageMode = "poster" | "live" | "stills";

/**
 * Projects a named anchor of the show file ("win.takar.tl", "chip", ...) for the frame just drawn into
 * out = [xCss, yCss, ndcDepth, clipW], in CSS px from the canvas's top-left. True when there is a live scene, the
 * anchor exists and the point is in front of the eye. It does nothing until it is called.
 */
export type AnchorFn = (name: string, out: Float32Array) => boolean;

export type DeviceFacts = { webgl2: boolean; saveData: boolean; memoryGB: number | undefined };

/** What mountStage needs from outside, with real defaults; tests pass fakes. */
export type StageDeps = {
  load: () => Promise<LaptopAssets>;
  /** The renderer module, imported on demand so it stays out of the first view. */
  renderer: () => Promise<{ createScene: typeof createScene; sceneDpr: typeof sceneDpr }>;
  device: () => DeviceFacts;
  /** A clock in ms for the frame guard. */
  now: () => number;
};

export type StageOptions = {
  /** Carries data-laptop-pin and --laptop-layout; its box is the scroll length plus one stage. */
  pin: HTMLElement;
  /** The sticky stage box. The canvas is drawn at this box's size, so style the canvas to fill it. */
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  /** When the mode changes. The mode starts as "poster" and that start is not reported. */
  onMode?: (mode: StageMode) => void;
  /**
   * Once per frame in which p, the picture or (live) the stage size changed, after the scene has drawn; in every
   * pinned mode. p and step are the scroll's; picture is the progress the picture shows (it trails p while it follows).
   */
  onProgress?: (p: number, step: StepId, anchor: AnchorFn, picture: number) => void;
  /** In stills mode, whenever the pair or the weight changes, and at once on entering stills. Show a, with b over it at opacity weight. */
  onStills?: (a: StillId, b: StillId, weight: number) => void;
  deps?: Partial<StageDeps>;
};

/** A live frame whose frame(p) takes longer than this in script counts as slow: half of a 60 Hz frame, leaving the rest for the page. */
export const SLOW_FRAME_MS = 8;
/** This many slow frames in a row (about half a second of scrolling at 60 Hz) switch to stills for the rest of the page view. */
export const SLOW_RUN = 30;
/**
 * While the picture follows, the next frame is asked for at once, so a gap longer than two 60 Hz frames between two
 * of them means the device dropped frames (the GPU, not the script, can be the slow part): it counts as slow too.
 */
export const SLOW_GAP_MS = 2 * (1000 / 60);
/**
 * A scroll that moves p this far in one event is a jump (a Touch Bar key, an anchor, Home or End), not a scrub: the
 * picture lands there at once instead of rushing through every beat on the way. A hard flick moves far less per event.
 */
export const JUMP = 0.05;
/** Devices that report this much memory or less get the stills. */
export const LOW_MEMORY_GB = 2;
/** The follow has landed when it is this close to p (in p; 0.6 px of scroll on a 1440 x 900 stage) and as slow. */
export const FOLLOW_EPS = 1e-4;

/**
 * One step of a critically damped spring pulling x towards target, exact for any dt (so the same at 30, 60 or 120 Hz).
 * tau is the time constant in seconds; state is [x, velocity] and is updated in place.
 */
export function follow(state: Float64Array, target: number, tau: number, dt: number): void {
  const w = 1 / tau;
  const e = Math.exp(-w * dt);
  const d = state[0] - target;
  const k = (state[1] + w * d) * dt;
  state[0] = target + (d + k) * e;
  state[1] = (state[1] - w * k) * e;
}

/** A CSS time ("70ms", "0.07s") in seconds; anything else is 0. */
export function seconds(css: string): number {
  const v = parseFloat(css);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return /ms\s*$/.test(css) ? v / 1000 : /s\s*$/.test(css) ? v : 0;
}

/** The longest the choice waits for the page to go idle, as the lab study does. */
const IDLE_TIMEOUT_MS = 2000;
/** Without requestIdleCallback (Safari), wait this long after mount instead. */
const NO_IDLE_DELAY_MS = 200;
/** How long the scroll must be still before it settles on a resting point; a finger still down holds it off. */
const SETTLE_MS = 180;

const DEFAULTS: StageDeps = {
  load: () => loadLaptop(),
  renderer: () => import("@/paper-gl/scene"),
  device: () => {
    const n = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    return { webgl2: typeof WebGL2RenderingContext !== "undefined", saveData: n.connection?.saveData === true, memoryGB: n.deviceMemory };
  },
  now: () => performance.now(),
};

/** The layout CSS chose for the pin. jsdom and every unknown value read as flow. */
export function readLayout(pin: HTMLElement): StageLayout {
  const v = getComputedStyle(pin).getPropertyValue("--laptop-layout").trim();
  return v === "wide" || v === "tall" ? v : "flow";
}

/** Starts the engine on a mounted hero. Returns destroy, which removes every listener and the scene. */
export function mountStage(o: StageOptions): () => void {
  const { pin, stage, canvas } = o;
  const deps: StageDeps = { ...DEFAULTS, ...o.deps };
  const q = new URLSearchParams(location.search);
  const force = q.get("stage");
  const heldRaw = q.get("p");
  let held = heldRaw !== null && heldRaw.trim() !== "" && Number.isFinite(Number(heldRaw)) ? clamp01(Number(heldRaw)) : null;

  let dead = false;
  let layout: StageLayout = "flow";
  let mode: StageMode = "poster";
  // idle: not chosen yet; loading; live: a scene exists; stills: for good on this page view
  let engine: "idle" | "loading" | "live" | "stills" = "idle";
  let scene: Scene | null = null;
  let anchors: LaptopAssets["show"]["anchors"] = {};
  let dpr = () => 1;
  let drawn = false; // the scene has drawn a frame
  let lost = false; // its context is lost
  let slow = 0;
  let cancelIdle: (() => void) | null = null;

  let raf = 0;
  let onScreen = true;
  let pinTop = 0;
  let pinH = 0;
  let stageW = 0;
  let stageH = 0;
  let resized = true; // the stage size changed since the scene last heard
  let p = 0;
  let drawnP = NaN; // p of the last frame handled; NaN forces the next one
  let tau = 0; // --laptop-follow in seconds; 0 snaps
  const spring = new Float64Array(2); // the picture's progress and its speed
  let drawnV = NaN; // the picture of the last frame handled
  let lastT = -1; // the time of the last frame while following; -1 when the follow is at rest
  const snap = () => {
    spring[0] = p;
    spring[1] = 0;
    lastT = -1;
  };

  const mix = newStillMix();
  let shownA = "";
  let shownB = "";
  let shownW = -1;
  const emitStills = (always: boolean) => {
    stillMix(spring[0], mix);
    if (!always && mix.a === shownA && mix.b === shownB && mix.weight === shownW) return;
    shownA = mix.a;
    shownB = mix.b;
    shownW = mix.weight;
    o.onStills?.(mix.a, mix.b, mix.weight);
  };

  const report = () => {
    const next: StageMode =
      layout === "flow" ? "poster" : engine === "stills" || (engine === "live" && lost) ? "stills" : engine === "live" && drawn ? "live" : "poster";
    if (next === mode) return;
    mode = next;
    o.onMode?.(mode);
    if (mode === "stills") emitStills(true);
  };

  const anchor: AnchorFn = (name, out) => {
    const a = mode === "live" && scene ? anchors[name] : undefined;
    if (!a || !scene) return false;
    scene.project(a.node, a.at[0], a.at[1], a.at[2], out);
    return out[3] > 0;
  };

  const progress = () => sectionProgress(window.scrollY, pinTop, pinH, stageH);
  const liveScene = () => (engine === "live" && !lost ? scene : null);

  const tick = (t: number) => {
    raf = 0;
    if (dead || layout === "flow") return;
    const late = lastT >= 0 && t - lastT > SLOW_GAP_MS; // the last frame asked for the next one: a gap is a dropped frame
    if (tau > 0 && spring[0] !== p) {
      // a follow that starts from rest counts its first step as one 60 Hz frame, not the time since it last ran
      follow(spring, p, tau, lastT < 0 ? 1 / 60 : Math.max(0, t - lastT) / 1000);
      if (Math.abs(spring[0] - p) < FOLLOW_EPS && Math.abs(spring[1]) * tau < FOLLOW_EPS) snap();
      else lastT = t;
    } else snap();
    const v = spring[0];
    const s = liveScene();
    if (p !== drawnP || v !== drawnV || (s && resized)) {
      if (s) {
        if (resized) s.resize(stageW, stageH, dpr());
        resized = false;
        const t0 = deps.now();
        s.frame(v);
        slow = deps.now() - t0 > SLOW_FRAME_MS || late ? slow + 1 : 0;
        drawn = true;
      }
      drawnP = p;
      drawnV = v;
      report();
      if (mode === "stills") emitStills(false);
      o.onProgress?.(p, stepAt(p), anchor, v);
      if (slow >= SLOW_RUN) toStills(); // for good: engine "stills" ignores a later onState("live")
    }
    if (v !== p) kick(); // still following: one more frame, and none once it has landed
  };

  const kick = () => {
    if (!raf && !dead && layout !== "flow" && onScreen && !document.hidden) raf = requestAnimationFrame(tick);
  };

  const toStills = () => {
    engine = "stills";
    scene?.destroy();
    scene = null;
    report();
  };

  const onState = (st: "live" | "lost") => {
    if (dead || engine !== "live" || lost === (st === "lost")) return;
    lost = st === "lost";
    if (!lost) {
      drawnP = NaN; // the restored scene redraws its last picture; draw the current one
      resized = true;
    }
    report();
    kick();
  };

  const choose = () => {
    cancelIdle = null;
    if (dead || force === "poster") return;
    const d = deps.device();
    if (force === "stills" || !d.webgl2 || d.saveData || (d.memoryGB !== undefined && d.memoryGB <= LOW_MEMORY_GB)) return toStills();
    engine = "loading";
    Promise.all([deps.load(), deps.renderer()])
      .then(([assets, r]) => {
        if (dead) return;
        scene = r.createScene(canvas, { ...assets, onState });
        anchors = assets.show.anchors;
        dpr = r.sceneDpr;
        engine = "live";
        resized = true;
        drawnP = NaN;
        kick();
      })
      .catch(() => {
        if (!dead) toStills();
      });
  };

  const scheduleChoice = () => {
    if (engine !== "idle" || cancelIdle) return;
    if (typeof requestIdleCallback === "function") {
      const h = requestIdleCallback(choose, { timeout: IDLE_TIMEOUT_MS });
      cancelIdle = () => cancelIdleCallback(h);
    } else {
      const h = setTimeout(choose, NO_IDLE_DELAY_MS);
      cancelIdle = () => clearTimeout(h);
    }
  };

  /** Reads the pin and the stage; true when any of them moved or changed size. */
  const measure = () => {
    const r = pin.getBoundingClientRect();
    const top = r.top + window.scrollY;
    const s = stage.getBoundingClientRect();
    const moved = top !== pinTop || r.height !== pinH;
    pinTop = top;
    pinH = r.height;
    if (s.width !== stageW || s.height !== stageH) {
      stageW = s.width;
      stageH = s.height;
      resized = true;
      return true;
    }
    return moved;
  };

  // on mount and whenever the viewport or a preference changes: the layout may have flipped
  const relayout = () => {
    if (dead) return;
    const was = layout;
    layout = readLayout(pin);
    if (layout !== "flow") {
      tau = seconds(getComputedStyle(pin).getPropertyValue("--laptop-follow").trim());
      const changed = measure() || was !== layout || held !== null;
      if (held !== null) {
        window.scrollTo({ top: scrollForProgress(held, pinTop, pinH, stageH), behavior: "instant" });
        held = null;
      }
      p = progress();
      // a new size or a jump: show where the page is, do not travel there. A resize that moved no box (a phone's URL
      // bar showing or hiding: the pin and the stage are sized in svh) leaves the follow alone, mid-flick included.
      if (changed) snap();
      scheduleChoice();
      kick();
    } else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    report();
  };

  // when a scroll stops in a grey area (the picture between two states), ease on to the nearer resting point
  let settleTimer = 0;
  let touching = 0;
  const settle = () => {
    settleTimer = 0;
    if (dead || layout === "flow" || touching || document.hidden) return;
    const to = settleAt(progress());
    if (to !== null) window.scrollTo({ top: scrollForProgress(to, pinTop, pinH, stageH), behavior: "smooth" });
  };
  const touch = (e: TouchEvent) => {
    touching = e.touches.length;
    if (!touching) settleTimer = window.setTimeout(settle, SETTLE_MS);
  };
  const onScroll = () => {
    if (layout === "flow") return;
    const was = p;
    p = progress();
    if (Math.abs(p - was) > JUMP) snap();
    if (p !== drawnP) kick();
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(settle, SETTLE_MS);
  };
  // back from a hidden tab: land on p rather than replay the scroll that happened meanwhile
  const onVisible = () => {
    if (layout === "flow") return;
    p = progress();
    snap();
    kick();
  };

  const passive = { passive: true };
  window.addEventListener("scroll", onScroll, passive);
  window.addEventListener("resize", relayout, passive);
  window.addEventListener("touchstart", touch, passive);
  window.addEventListener("touchend", touch, passive);
  window.addEventListener("touchcancel", touch, passive);
  document.addEventListener("visibilitychange", onVisible);
  // ponytail: no watch on devicePixelRatio alone (moving the window to another display); the next resize picks it up.
  const queries =
    typeof matchMedia === "function" ? ["(prefers-reduced-motion: reduce)", "(orientation: portrait)"].map((m) => matchMedia(m)) : [];
  queries.forEach((m) => m.addEventListener?.("change", relayout));
  // the pin's height can change without a window resize (fonts, content), and the stage with the dynamic toolbar
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(relayout) : null;
  ro?.observe(pin);
  ro?.observe(stage);
  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((es) => {
          onScreen = es[es.length - 1].isIntersecting;
          if (onScreen && layout !== "flow") {
            p = progress();
            snap();
          }
          kick();
        })
      : null;
  io?.observe(pin);
  relayout();

  return () => {
    dead = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    cancelIdle?.();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", relayout);
    window.removeEventListener("touchstart", touch);
    window.removeEventListener("touchend", touch);
    window.removeEventListener("touchcancel", touch);
    clearTimeout(settleTimer);
    document.removeEventListener("visibilitychange", onVisible);
    queries.forEach((m) => m.removeEventListener?.("change", relayout));
    ro?.disconnect();
    io?.disconnect();
    scene?.destroy();
    scene = null;
  };
}
