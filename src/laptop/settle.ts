/**
 * A scroll that ends where the film only shows parts flying, with nothing to read, goes on by itself to the next stop, or
 * back to the one just left. After the film it only brings the top edge of a section that is one picture, About or Contact on
 * a wide screen, to the top of the window.
 *
 * It is a script and not CSS scroll-snap because the stops have stretches of free scrolling between and inside them, where
 * `proximity` leaves the distance to the browser and `mandatory` traps a reader, and because the browser snaps again on
 * its own whenever the layout changes (pictures and fonts that load, a phone's bars, a rotation).
 *
 * It acts once per scroll of the visitor's own: `own` is set by a wheel, a finger, a scroll key or a drag of the scroll
 * bar, never by a link, a number key, Home or End, the back button, a reload or this module, and is used up when the
 * scroll has ended (scrollend; without it, no scroll event for --laptop-settle-wait) and no finger is down. Any wheel,
 * touch, key or press stops the movement where it is. The stage sees an ordinary scroll in small steps.
 */
import { clamp01, scrollForProgress, sectionProgress } from "@/motion/progress";
import { BEATS } from "./beats";
import { readLayout, seconds } from "./stage";
import { textAt, WORLDS } from "./worlds";

/** Where picture and words are complete, [from, to]: down the page a stop is entered at its first end, up the page at its last. */
const STOPS: readonly (readonly [number, number])[] = [
  [BEATS.bang, BEATS["bang.hold"]],
  ...WORLDS.map((w) => [BEATS[w], BEATS[`${w}.hold`]] as const),
  [BEATS.fold, BEATS.end],
  [BEATS.room, BEATS.room], // About
];
/** The opening's last word falls behind the machine from open to booted: half way down nothing of it is left to read. */
const FALLEN = (BEATS.open + BEATS.booted) / 2;
/** This close to the stop just left (a quarter of the way from one project to the next) is hardly out of it. */
const HARDLY = (BEATS.arus - BEATS["takar.hold"]) / 4;
/** After the film: an edge that rests within this share of the window's height is brought to its top. */
const EDGE = 0.25;
/**
 * The sections that are a picture as high as the window. On a phone both are longer than the screen, and are read: there they
 * stay where they are left (FITS). Earlier work is never moved: dark on dark, it has no edge to see.
 */
const PICTURES = ["about", "contact"];
/** The most a section may be higher than the window and still be one picture. */
const FITS = 1.1;
/** A finger that leaves the trackpad slips back a pixel or two: less than this many px against the scroll is no change of direction. */
const SLIP = 8;
const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", " "];

const ease = (t: number) => t * t * (3 - 2 * t);

/** Nothing to read at p. */
export const grey = (p: number) => p >= FALLEN && p < BEATS.room && (p < BEATS.booted || textAt(p) === "");

/**
 * Where a scroll that ended at p goes on to, or null to stay. dir: 1 down, -1 up. `opening` is where the opening is entered
 * from below. `refused` is the end of a stop the visitor was last taken back to: whoever leaves it once more goes on.
 */
export function goal(p: number, dir: 1 | -1, opening: number, refused?: number): number | null {
  if (!grey(p)) return null;
  const i = STOPS.findIndex(([from]) => from > p);
  const above = i > 0 ? STOPS[i - 1][1] : opening;
  const below = STOPS[i][0];
  const [on, left] = dir > 0 ? [below, above] : [above, below];
  return Math.abs(p - left) < HARDLY && left !== refused ? left : on;
}

/** Starts it for the pinned film; returns the way out. */
export function mountSettle(pin: HTMLElement, stage: HTMLElement): () => void {
  const scrollend = "onscrollend" in window;
  const off = new AbortController();
  let own = false; // the visitor scrolled, and that scroll has not been answered yet
  let fingers = 0;
  let scrolling = false;
  let timer = 0;
  let raf = 0; // not 0: the page is moving by itself
  let aim = () => 0; // where to, in px of scroll
  let to = 0;
  let dir: 1 | -1 = 1;
  let y = window.scrollY;
  let refused: number | undefined; // kept until another stop takes the visitor back, or small steps would be pulled to and fro

  const token = (name: string) => getComputedStyle(pin).getPropertyValue(name);
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };

  const move = () => {
    const slow = seconds(token("--laptop-settle-max"));
    const fast = seconds(token("--laptop-settle-min"));
    const from = window.scrollY;
    to = aim();
    const ms = 1000 * (fast + (slow - fast) * clamp01(Math.abs(to - from) / window.innerHeight));
    if (Math.abs(to - from) < 1 || !(ms > 0)) return;
    let start = 0;
    let at = from;
    const step = (t: number) => {
      raf = 0;
      if (Math.abs(window.scrollY - at) > 2) return; // something else moved the page: it is not ours any more
      start ||= t;
      const k = clamp01((t - start) / ms);
      at = from + (to - from) * ease(k);
      window.scrollTo({ top: at, behavior: "instant" });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };

  /** The scroll has ended: go on, go back or stay. */
  const decide = () => {
    timer = 0;
    if (!own || fingers) return;
    own = false;
    // flow is also what reduced motion gets
    if (document.hidden || readLayout(pin) === "flow" || Math.abs((window.visualViewport?.scale ?? 1) - 1) > 0.01 || getSelection()?.type === "Range") return;
    const top = () => pin.getBoundingClientRect().top + window.scrollY;
    const p = sectionProgress(window.scrollY, top(), pin.offsetHeight, stage.offsetHeight);
    if (p < 1) {
      const next = goal(p, dir, Number(token("--laptop-lead-leave")), refused);
      if (next === null) return;
      if (Math.sign(next - p) !== dir) refused = next;
      aim = () => scrollForProgress(next, top(), pin.offsetHeight, stage.offsetHeight);
      return move();
    }
    // the bottom of the page is an end too, and Safari's bounce off it looks like a scroll up
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1) return;
    // only onwards, never back: whoever scrolls past an edge is on the way into the section
    const edge = (el: HTMLElement) => el.getBoundingClientRect().top;
    const el = PICTURES.map((id) => document.getElementById(id)).find((s) => s && s.offsetHeight <= window.innerHeight * FITS && Math.sign(edge(s)) === dir && Math.abs(edge(s)) <= window.innerHeight * EDGE);
    if (!el) return;
    const inView = (b: DOMRect, by: number) => b.bottom - by > 0 && b.top - by < window.innerHeight;
    const held = document.activeElement;
    const box = held && held !== document.body ? held.getBoundingClientRect() : null;
    if (box && inView(box, 0) && !inView(box, edge(el))) return;
    aim = () => edge(el) + window.scrollY;
    move();
  };
  const rest = () => {
    clearTimeout(timer);
    timer = own ? window.setTimeout(decide, 1000 * seconds(token("--laptop-settle-wait"))) : 0;
  };

  const on = (target: Window | Document, type: string, fn: (e: never) => void, capture = true) =>
    target.addEventListener(type, fn as EventListener, { passive: true, capture, signal: off.signal });

  on(window, "wheel", (e: WheelEvent) => {
    if (!e.deltaY) return; // sideways
    const due = timer || raf; // also for a wheel too small to scroll the page, which no scroll event follows
    stop();
    own = !e.ctrlKey; // with ctrl it is a pinch
    if (due) rest();
  });
  on(window, "keydown", (e: KeyboardEvent) => {
    stop();
    own = SCROLL_KEYS.includes(e.key) && !e.metaKey && !e.ctrlKey; // cmd and an arrow is Home or End
  });
  // a mouse on the root element itself is on the scroll bar. Without scrollend a bar held still cannot be told from one let go
  on(window, "pointerdown", (e: PointerEvent) => {
    stop();
    if (e.pointerType === "mouse") own = scrollend && e.target === document.documentElement;
  });
  on(window, "touchstart", (e: TouchEvent) => {
    if (raf) own = false; // stopped by hand: it stays there until the finger scrolls
    stop();
    fingers = e.touches.length;
  });
  on(window, "touchmove", () => void (own = true));
  const lift = (e: TouchEvent) => {
    fingers = e.touches.length;
    if (!scrolling) rest();
  };
  on(window, "touchend", lift);
  on(window, "touchcancel", lift);
  const letGo = () => {
    stop();
    own = false;
  };
  on(window, "click", letGo); // a link, also one that a number key clicks
  on(window, "popstate", letGo);
  on(document, "visibilitychange", letGo);

  // not in the capture phase: a scroller inside the page is none of this
  on(document, "scroll", () => {
    const by = window.scrollY - y;
    if (raf || Math.abs(by) >= SLIP) y = window.scrollY;
    if (raf) return;
    if (Math.abs(by) >= SLIP) dir = by > 0 ? 1 : -1;
    scrolling = scrollend;
    if (!scrollend) return rest();
    clearTimeout(timer);
    timer = 0;
  }, false);
  on(document, "scrollend", () => {
    scrolling = false;
    if (!raf) rest();
  }, false);
  // the page changed shape under the movement: on to the same stop from where that leaves it
  on(window, "resize", () => {
    if (!raf || Math.abs(aim() - to) < 1) return;
    stop();
    if (readLayout(pin) !== "flow") move();
  }, false); // nor here: a video tells its own size by the same event

  return () => {
    off.abort();
    clearTimeout(timer);
    stop();
  };
}
