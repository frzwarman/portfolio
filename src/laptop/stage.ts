/**
 * The home page hero's stage engine: framework-free, it decides what the stage shows and drives the laptop scene
 * from the scroll position. The component that calls mountStage renders the DOM (poster, canvas, stills, Touch Bar)
 * and only reflects what the callbacks say; text motion is native sticky scrolling and is not touched here.
 *
 * Layout is CSS's decision, published on the pin as `--laptop-layout: flow | wide | tall` (anything else is flow).
 * Flow loads and draws nothing. Pinned (wide or tall), p = sectionProgress(scrollY, pin top, pin height, stage box
 * height); one passive scroll listener asks for at most one animation frame per change of p or size, and nothing
 * runs while the stage is off screen or the tab is hidden. At p = 1 the next section covers the stage: the picture cuts to
 * its last frame, and nothing draws until the page comes back up.
 *
 * The picture (the scene or the stills) does not jump to p: it follows it as a critically damped spring whose time
 * constant is the token --laptop-follow on the pin (unset or 0: no smoothing), so the scrub reads as footage rather
 * than a slideshow. The follow is exact for any frame rate, keeps asking for frames only until it has landed on p,
 * and snaps straight to p on the first frame, after ?p=, on every relayout (resize) and when the tab or the stage
 * comes back into view, and on a jump (JUMP). Only the picture follows; onProgress reports the raw p for the text and the Touch Bar.
 *
 * One jump is not a cut: a click on an in-page link (keys 1 to 4 click the Touch Bar's) that lands in a project. The
 * picture starts at that project's number key and plays forward to the scroll, slower than it follows (its world
 * stands after --laptop-replay), so the visitor always sees the world open. The next scroll takes over.
 * Whenever the picture passes a number key's beat forwards, the window gets the CHORD event (film.ts).
 *
 * In the live scene the laptop is also a toy. All of this is decoration (the page never moves, nothing is prevented),
 * and frames are asked for only while some of it moves; at rest nothing draws.
 * Tongue: with the page at the top the lid lifts by itself to the tongue beat, over --laptop-tongue, and esc sticks out.
 * The picture shows the larger of the follow and this, so scrolling past it simply takes over.
 * Look: the camera leans a few degrees toward a fine pointer (--laptop-look-yaw and -pitch at the stage's edges) with
 * a half-life of --laptop-look-half, and back to straight when the pointer leaves the window.
 * Play (play.ts): the parts answer the pointer, a finger, the letters of the visitor's keyboard and the PLAY event of a
 * world's word button, and a world that has just arrived breathes for a few seconds. A finger may go sideways over the
 * keys: the stage keeps touch-action to vertical scrolling and pinching.
 *
 * Modes: "poster" (the shut still; the start, and always in flow), "live" (the WebGL2 scene has drawn), "stills"
 * (the Cycles stills, cross-faded by stillMix). Once the page is idle the engine picks live unless WebGL2 is
 * missing, the visitor asked for reduced data, the device reports LOW_MEMORY_GB or less, or the URL says otherwise.
 * Any failure on the live path, a lost context and a device that cannot keep up with the scroll (slow script or
 * dropped frames) all end in stills; nothing throws. Frames in which the toy moves never count towards that: when they
 * are slow the toy is switched off, for the rest of the page view, and the film goes on without it.
 *
 * For testing and screenshots, in the URL:
 *   ?p=0.42        in a pinned layout, scroll once (instantly) to that progress after layout
 *   ?stage=stills  use the stills, never load the scene
 *   ?stage=poster  stay on the poster, never load the scene
 */
import { clamp01, scrollForProgress, sectionProgress } from "@/motion/progress";
import type { createScene, Scene, sceneDpr } from "@/paper-gl/scene";
import { BEATS, landing, newStillMix, stepAt, stillMix, type StepId, type StillId } from "./beats";
import { CHORD, PLAY, type ChordEvent, type PlayEvent } from "./film";
import { loadLaptop, type LaptopAssets } from "./load";
import type { createPlay, Play } from "./play";
import { worldAt, WORLDS } from "./worlds";

export type StageLayout = "flow" | "wide" | "tall";
export type StageMode = "poster" | "live" | "stills";

/**
 * Projects a named anchor of the show file ("win.takar.tl", "chip", ...) for the frame just drawn into
 * out = [xCss, yCss, ndcDepth, clipW], in CSS px from the canvas's top-left. True when there is a live scene, the
 * anchor exists and the point is in front of the eye. An anchor goes where its part goes, play included, but for the
 * words' ("word.takar.tl"): those stay put while the caps hop. It does nothing until it is called.
 */
export type AnchorFn = (name: string, out: Float32Array) => boolean;

export type DeviceFacts = { webgl2: boolean; saveData: boolean; memoryGB: number | undefined };

/** What mountStage needs from outside, with real defaults; tests pass fakes. */
export type StageDeps = {
  load: () => Promise<LaptopAssets>;
  /** The renderer module, imported on demand so it stays out of the first view. */
  renderer: () => Promise<{ createScene: typeof createScene; sceneDpr: typeof sceneDpr }>;
  /** What makes the scene a toy, on demand too. If it fails there is only no play. */
  play: () => Promise<{ createPlay: typeof createPlay }>;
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
   * Once per frame in which p, the picture (its play too) or (live) the stage size changed, after the scene has drawn; in
   * every pinned mode. p and step are the scroll's; picture is the progress the picture shows (it trails p while it follows).
   */
  onProgress?: (p: number, step: StepId, anchor: AnchorFn, picture: number) => void;
  /** In stills mode, whenever the pair or the weight changes, and at once on entering stills. Show a, with b over it at opacity weight. */
  onStills?: (a: StillId, b: StillId, weight: number) => void;
  deps?: Partial<StageDeps>;
};

/** A live frame whose frame(p) takes longer than this in script counts as slow: half of a 60 Hz frame, leaving the rest for the page. */
export const SLOW_FRAME_MS = 8;
/** This many slow frames in a row (about half a second of scrolling at 60 Hz) switch to stills, or the play off, for the rest of the page view. */
export const SLOW_RUN = 30;
/**
 * While the picture follows, the next frame is asked for at once, so a gap longer than two 60 Hz frames between two
 * of them means the device dropped frames (the GPU, not the script, can be the slow part): it counts as slow too.
 */
export const SLOW_GAP_MS = 2 * (1000 / 60);
/**
 * A scroll that moves p this far in one event is a jump (a Touch Bar key, an anchor, Home or End), not a scrub: the
 * picture cuts instead of rushing through every beat on the way. A hard flick moves far less per event.
 */
export const JUMP = 0.05;
/** Devices that report this much memory or less get the stills. */
export const LOW_MEMORY_GB = 2;
/** What is read after the film: its sections, and the prints in Earlier work. */
const BELOW = "#about, #earlier, #earlier li, #contact";
/** The film has ended this many px of scroll before its end: a link to the next section lands a hair short of it. */
const END_PX = 0.5;
/** The most a canvas of w x h CSS pixels may be sharpened: to 2880 x 1800 in all, so that a bigger window gets a softer picture, not a slower one. Never under 1. */
export const sharpest = (w: number, h: number) => Math.max(1, Math.sqrt((2880 * 1800) / (w * h)));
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

/** A CSS angle ("3.5deg", "0.06rad", "0.01turn") in radians; anything else is 0. */
export function radians(css: string): number {
  const v = parseFloat(css);
  if (!Number.isFinite(v)) return 0;
  const u = css.trim().match(/[a-z]+$/)?.[0];
  return u === "deg" ? (v * Math.PI) / 180 : u === "rad" ? v : u === "turn" ? v * 2 * Math.PI : 0;
}

/** A critically damped spring's step response reaches half way after this many time constants. */
const HALF_LIFE_TAUS = 1.678;
/** And is within 4% of its target after this many: "over 1.2 s" means a time constant of 1.2 s / 5. */
const DURATION_TAUS = 5;
/** And 55% of the way after this many, where a world stands on the way from its number key to where a link lands (--laptop-land). */
const REPLAY_TAUS = 1.85;
/** A scroll during a replay gets the follow's own pace back with this time constant, in seconds: no lurch. */
const HANDOVER = 0.15;
/** After a stall the play goes on from where it was, and not by more than this at once, in seconds. */
const LONGEST_STEP = 0.1;
/** The number keys' beats, for the chords. */
const NUMBERS = WORLDS.map((w) => BEATS[`${w}.key`]);
/** What the pointer never presses a cap through. A world's word button lies on its caps and is about them: it may. */
const CONTROLS = "a, button:not([data-word]), summary, input, select, textarea, [role='button']";
/** The look has landed when it is this close to its target, in radians (about 0.006 degrees). */
const LOOK_EPS = 1e-4;

/**
 * Moves a spring one step towards target; false once it has landed (then it sits exactly on target and still).
 * tau <= 0 snaps.
 */
function ease(st: Float64Array, target: number, tau: number, dt: number, eps: number): boolean {
  if (st[0] === target && st[1] === 0) return false;
  if (tau > 0) follow(st, target, tau, dt);
  if (tau > 0 && (Math.abs(st[0] - target) >= eps || Math.abs(st[1]) * tau >= eps)) return true;
  st[0] = target;
  st[1] = 0;
  return false;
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

const DEFAULTS: StageDeps = {
  load: () => loadLaptop(),
  renderer: () => import("@/paper-gl/scene"),
  play: () => import("./play"),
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

  const steps = Array.from(pin.querySelectorAll<HTMLElement>("[data-step]"));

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
  let play: Play | null = null;
  let toys = true; // false for good once their frames were slow
  let slowToys = 0;
  let cancelIdle: (() => void) | null = null;

  let raf = 0;
  let onScreen = true;
  let pinTop = 0;
  let pinH = 0;
  let stageW = 0;
  let stageH = 0;
  let resized = true; // the stage size changed since the scene last heard
  let p = 0;
  let across = 0; // the page's width when the layout was last read
  let part: StepId | null = null; // in flow: the step in the middle of the screen
  let below: { el: Element; top: number } | null = null; // after the film: the one of BELOW in the middle of the screen, and where its top edge is
  let drawnP = NaN; // p of the last frame handled; NaN forces the next one
  let tau = 0; // --laptop-follow in seconds; 0 snaps
  const spring = new Float64Array(2); // the picture's progress and its speed
  let drawnV = NaN; // the picture of the last frame handled
  let lastT = -1; // the time of the last frame while anything moves; -1 at rest
  let pace = 0; // the follow's time constant now: tau, but for a replay
  let replaying = false;
  let linked = false; // an in-page link was clicked, and the page has not moved since
  let passed = NaN; // the picture the last frame left off at, for the number keys; NaN after a cut
  const snap = () => {
    spring[0] = p;
    spring[1] = 0;
    lastT = -1;
    pace = tau;
    replaying = false;
    passed = NaN;
  };
  /** The scroll was moved to another place at once: cut there, or play the project a link leads to. */
  const jump = () => {
    const from = spring[0];
    snap();
    const w = linked && replay > 0 && liveScene() ? worldAt(p) : null;
    if (!w) return;
    const key = BEATS[`${w}.key`];
    spring[0] = from > key && from < p ? from : key; // a picture on its way through this very world goes on from there
    passed = spring[0] - FOLLOW_EPS;
    pace = replay;
    replaying = true;
  };

  // look: the camera's lean, [yaw, speed] and [pitch, speed], and where the pointer asks it to be
  const yaw = new Float64Array(2);
  const pitch = new Float64Array(2);
  const lookTo = [0, 0];
  const look = { yaw: 0, pitch: 0 }; // handed to the scene, reused
  let drawnYaw = 0;
  let drawnPitch = 0;
  const peek = new Float64Array(2); // the lid's own lift in p, [lift, speed]
  const at = [0, 0]; // the pointer in the picture, in the canvas's px
  // the tokens, read on relayout
  const k = { yaw: 0, pitch: 0, lookTau: 0, tongueTau: 0 };
  let replay = 0; // the follow's time constant in a replay, in seconds
  const readTokens = () => {
    const cs = getComputedStyle(pin);
    const v = (name: string) => cs.getPropertyValue(name).trim();
    tau = seconds(v("--laptop-follow"));
    k.yaw = radians(v("--laptop-look-yaw"));
    k.pitch = radians(v("--laptop-look-pitch"));
    k.lookTau = seconds(v("--laptop-look-half")) / HALF_LIFE_TAUS;
    k.tongueTau = seconds(v("--laptop-tongue")) / DURATION_TAUS;
    replay = seconds(v("--laptop-replay")) / REPLAY_TAUS;
  };

  const mix = newStillMix();
  let shownA = "";
  let shownB = "";
  let shownW = -1;
  const emitStills = (always: boolean) => {
    stillMix(Math.max(spring[0], peek[0]), mix);
    if (!always && mix.a === shownA && mix.b === shownB && mix.weight === shownW) return;
    shownA = mix.a;
    shownB = mix.b;
    shownW = mix.weight;
    o.onStills?.(mix.a, mix.b, mix.weight);
  };

  const report = () => {
    // the poster is the shut laptop, which is only where the film starts: further on the stills stand in until the model is here
    const late = engine === "stills" || (engine === "live" && lost) || (force !== "poster" && spring[0] > BEATS.tongue);
    const next: StageMode = layout === "flow" ? "poster" : engine === "live" && drawn && !lost ? "live" : late ? "stills" : "poster";
    if (next === mode) return;
    mode = next;
    o.onMode?.(mode);
    if (mode === "stills") emitStills(true);
  };

  const anchor: AnchorFn = (name, out) => {
    const a = mode === "live" && scene ? anchors[name] : undefined;
    if (!a || !scene) return false;
    if (play && name.startsWith("word.")) {
      play.home(a.node, a.at, out);
      scene.project(null, out[0], out[1], out[2], out);
    } else scene.project(a.node, a.at[0], a.at[1], a.at[2], out);
    return out[3] > 0;
  };

  const progress = () => sectionProgress(window.scrollY + END_PX, pinTop, pinH, stageH) < 1 ? sectionProgress(window.scrollY, pinTop, pinH, stageH) : 1;
  const liveScene = () => (engine === "live" && !lost ? scene : null);

  const tick = (t: number) => {
    raf = 0;
    if (dead || layout === "flow") return;
    const late = lastT >= 0 && t - lastT > SLOW_GAP_MS; // the last frame asked for the next one: a gap is a dropped frame
    // a motion that starts from rest counts its first step as one 60 Hz frame, not the time since it last ran
    const dt = lastT < 0 ? 1 / 60 : Math.max(0, t - lastT) / 1000;
    if (!replaying) pace = tau + (pace - tau) * Math.exp(-dt / HANDOVER);
    const film = ease(spring, p, pace, dt, FOLLOW_EPS);
    if (!film) {
      pace = tau;
      replaying = false;
    }
    const s = liveScene();
    const lean = s !== null && toys; // the stills and the poster do not lean
    let toying = ease(yaw, lean ? lookTo[0] : 0, k.lookTau, dt, LOOK_EPS);
    toying = ease(pitch, lean ? lookTo[1] : 0, k.lookTau, dt, LOOK_EPS) || toying;
    toying = ease(peek, s ? BEATS.tongue : 0, spring[0] >= BEATS.tongue ? 0 : k.tongueTau, dt, FOLLOW_EPS) || toying;
    const v = Math.max(spring[0], peek[0]);
    for (let i = 0; i < NUMBERS.length; i++) {
      if (!(passed < NUMBERS[i] && v >= NUMBERS[i])) continue;
      play?.number(i + 1);
      window.dispatchEvent(new CustomEvent(CHORD, { detail: { n: i + 1 } }) satisfies ChordEvent);
    }
    passed = v;
    if (s && resized) {
      play?.size(stageW, stageH);
      play?.leave();
    }
    const played = s !== null && play !== null && play.step(Math.min(dt, LONGEST_STEP), v);
    toying = played || toying;
    const moving = p < 1 && (film || toying);
    lastT = moving ? t : -1;
    if (p !== drawnP || v !== drawnV || yaw[0] !== drawnYaw || pitch[0] !== drawnPitch || played || (s && resized)) {
      if (s) {
        if (resized) s.resize(stageW, stageH, Math.min(dpr(), sharpest(stageW, stageH)));
        resized = false;
        look.yaw = yaw[0];
        look.pitch = pitch[0];
        const t0 = deps.now();
        s.frame(v, look, play?.nudge);
        const isSlow = deps.now() - t0 > SLOW_FRAME_MS || late;
        if (!toying) slow = isSlow ? slow + 1 : 0;
        else slowToys = isSlow ? slowToys + 1 : 0;
        drawn = true;
      }
      drawnP = p;
      drawnV = v;
      drawnYaw = yaw[0];
      drawnPitch = pitch[0];
      report();
      if (mode === "stills") emitStills(false);
      o.onProgress?.(p, stepAt(p), anchor, v);
      if (slow >= SLOW_RUN) toStills(); // for good: engine "stills" ignores a later onState("live")
      if (toys && slowToys >= SLOW_RUN) {
        toys = false;
        play = null;
        drawnP = NaN; // once more, with every part back in its place
        kick();
      }
    }
    if (moving) kick(); // one more frame while anything moves, and none once everything has landed
  };

  const kick = () => {
    if (p >= 1 && drawnP === p) return; // covered, and its last frame is drawn
    if (!raf && !dead && layout !== "flow" && onScreen && !document.hidden) raf = requestAnimationFrame(tick);
  };

  const toStills = () => {
    engine = "stills";
    scene?.destroy();
    scene = null;
    play = null;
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
    Promise.all([deps.load(), deps.renderer(), deps.play().catch(() => null)])
      .then(([assets, r, toy]) => {
        if (dead) return;
        scene = r.createScene(canvas, { ...assets, onState });
        try {
          play = toy && toy.createPlay(assets.model, assets.show, scene.project);
        } catch {} // the film plays without it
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

  const mark = () => {
    const el = Array.from(document.querySelectorAll(BELOW)).findLast((e) => e.getBoundingClientRect().top <= window.innerHeight / 2);
    below = el ? { el, top: el.getBoundingClientRect().top } : null;
  };
  /** The film above it is now longer or shorter: what is read stays where it is on the screen. */
  const stay = () => {
    if (below) window.scrollBy({ top: below.el.getBoundingClientRect().top - Math.min(below.top, window.innerHeight / 2), behavior: "instant" });
  };

  // on mount and whenever the viewport or a preference changes: the layout may have flipped
  const relayout = () => {
    if (dead) return;
    const was = layout;
    layout = readLayout(pin);
    across = document.documentElement.clientWidth;
    stage.style.touchAction = layout === "flow" ? "" : "pan-y pinch-zoom"; // a finger drawn sideways over the keys is ours
    if (layout !== "flow") {
      readTokens();
      const length = pinH;
      const changed = measure() || was !== layout || held !== null;
      // the pin is as long as the screen is high, and flow is far shorter: in a turned phone or a resized window the same
      // scroll is another place in the film, so go to where the page was
      if (was === "flow") held ??= part && landing(part);
      else if (pinH !== length && p > 0 && p < 1) held ??= p;
      if (held !== null) {
        window.scrollTo({ top: scrollForProgress(held, pinTop, pinH, stageH), behavior: "instant" });
        held = null;
      } else if (was !== layout || pinH !== length) stay(); // and not when a phone's bars come and go: that would stop a flick
      p = progress();
      if (p >= 1) mark();
      // a new size or a jump: show where the page is, do not travel there. A resize that moved no box (a phone's URL
      // bar showing or hiding: the pin and the stage are sized in svh) leaves the follow alone, mid-flick included.
      if (changed) snap();
      if (was !== layout) drawnP = NaN; // in flow the page forgot the film: tell it again, even from the very same place
      scheduleChoice();
      kick();
    } else {
      cancelAnimationFrame(raf);
      raf = 0;
      const { height } = pin.getBoundingClientRect();
      if (was !== "flow" && p > 0 && p < 1) steps.find((el) => el.dataset.step === stepAt(p))?.scrollIntoView({ behavior: "instant" });
      else if (height !== pinH) stay();
      pinH = height;
      if (!part) mark();
    }
    report();
  };

  const onScroll = () => {
    if (document.documentElement.clientWidth !== across) return; // a turned phone: the browser's own scroll, ahead of the resize event
    if (layout === "flow") {
      const middle = window.innerHeight / 2;
      const here = steps.map((el) => el.getBoundingClientRect()).findIndex((r) => r.top <= middle && r.bottom > middle);
      part = here < 0 ? null : (steps[here].dataset.step as StepId);
      if (part) below = null;
      else mark();
      return;
    }
    const was = p;
    p = progress();
    if (p < 1) below = null;
    else mark();
    if (Math.abs(p - was) > JUMP) jump();
    else if (p >= 1) snap(); // nobody sees the picture travel the rest of the way
    else replaying = false; // the visitor scrolls: the picture is theirs again
    linked = false;
    if (p !== drawnP) kick();
  };
  // the click that a jump comes from. Keys 1 to 4 click the bar's links, so they come this way too
  const onClick = (e: MouseEvent) => {
    linked = e.target instanceof Element && e.target.closest("a[href*='#']") !== null;
  };

  /** Whether the pointer event is on the picture itself; its place there goes into `at`. The page shows the picture larger, or moved, at both ends of the film. */
  const onPicture = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    at[0] = ((e.clientX - r.left) * stageW) / r.width;
    at[1] = ((e.clientY - r.top) * stageH) / r.height;
    return e.target instanceof Element && pin.contains(e.target) && !e.target.closest(CONTROLS);
  };
  const fine = typeof matchMedia === "function" ? matchMedia("(pointer: fine)") : null;
  const onPointer = (e: PointerEvent) => {
    if (layout === "flow") return;
    if (p >= 1) return play?.leave(); // it is over what covers the stage
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (e.pointerType === "mouse" && fine?.matches) {
      lookTo[0] = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width / 2))) * k.yaw;
      lookTo[1] = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / (r.height / 2))) * k.pitch;
    }
    if (play && liveScene()) {
      const on = onPicture(e);
      play.hand(at[0], at[1], e.timeStamp, on);
      play.watch(e.target instanceof Element && e.target.closest("[data-window-link]") !== null);
    }
    kick();
  };
  // the pointer left the window (a lifted finger always does), or the window lost focus: look straight ahead, let go of everything
  const onLeave = (e: Event) => {
    if (e.type === "pointerout" && (e as PointerEvent).relatedTarget) return;
    lookTo[0] = lookTo[1] = 0;
    play?.leave();
    play?.watch(false);
    kick();
  };
  // at once and not on the click, as a key goes down under a finger; a scroll that starts on a cap presses it too, and scrolls
  const onPress = (e: PointerEvent) => {
    if (layout === "flow" || !play || !liveScene() || e.button > 0 || !onPicture(e)) return;
    play.tap(at[0], at[1], e.pointerType === "touch");
    kick();
  };
  // the visitor's own keyboard: letters only (1 to 4 are the page's), never with a browser shortcut or into a field, and nothing is prevented
  const onType = (e: KeyboardEvent) => {
    if (layout === "flow" || !play || !liveScene() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[a-z]$/i.test(e.key)) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
    play.type(e.key.toUpperCase());
    kick();
  };
  const onPlay = (e: Event) => {
    if (layout === "flow" || !liveScene()) return;
    play?.trick((e as PlayEvent).detail.slug);
    kick();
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
  window.addEventListener("pointermove", onPointer, passive);
  document.addEventListener("pointerout", onLeave, passive);
  window.addEventListener("blur", onLeave, passive);
  document.addEventListener("click", onClick, true); // before the link's own handlers can move the page
  pin.addEventListener("pointerdown", onPress, passive);
  window.addEventListener("keydown", onType);
  stage.addEventListener(PLAY, onPlay);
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
            if (!replaying) snap(); // a link from further down the page has jumped here, and its world is still to open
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
    window.removeEventListener("pointermove", onPointer);
    document.removeEventListener("pointerout", onLeave);
    window.removeEventListener("blur", onLeave);
    document.removeEventListener("click", onClick, true);
    pin.removeEventListener("pointerdown", onPress);
    window.removeEventListener("keydown", onType);
    stage.removeEventListener(PLAY, onPlay);
    stage.style.touchAction = "";
    document.removeEventListener("visibilitychange", onVisible);
    queries.forEach((m) => m.removeEventListener?.("change", relayout));
    ro?.disconnect();
    io?.disconnect();
    scene?.destroy();
    scene = null;
    play = null;
  };
}
