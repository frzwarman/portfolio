/**
 * Laying the page's own elements over what the laptop scene draws. A box with `transform-origin: 0 0` is mapped onto
 * four anchors of the show file (`win.takar.tl`, `.tr`, `.br`, `.bl`) with a matrix3d, so it turns with the thing it covers.
 */
import type { AnchorFn } from "@/laptop/stage";
import { BEAT_SLACK, BEATS, type BeatId } from "@/laptop/beats";
import { WORLDS, type World } from "@/laptop/worlds";

/** An overlay's part of a frame, by the picture's progress v. Without an anchor the scene is not live: it hides. */
export type Place = (v: number, anchor: AnchorFn | null) => void;
/** Every overlay of a stage; each adds itself, and the stage calls them all once per frame. */
export type Overlays = Set<Place>;

let maths: typeof import("@/paper-gl/math3d") | null = null;
/** The projection maths sits in the scene's own chunk, so it is asked for once the scene is live, never in the first view. */
export const loadMaths = () => import("@/paper-gl/math3d").then((m) => void (maths = m));

type Size = { w: number; h: number; /** Its min-height in px: the least it may measure once it is laid. */ min: number };
/** An element's own size, read once per layout and not once per frame. */
let sizes = new WeakMap<HTMLElement, Size>();
export const forgetSizes = () => void (sizes = new WeakMap());
export function sizeOf(el: HTMLElement): Size {
  let size = sizes.get(el);
  if (!size) {
    size = { w: el.offsetWidth, h: el.offsetHeight, min: parseFloat(getComputedStyle(el).minHeight) || 0 };
    if (size.w) sizes.set(el, size);
  }
  return size;
}

const quad = new Float32Array(8);
const corner = new Float32Array(4);
const CORNERS = ["tl", "tr", "br", "bl"] as const;
/**
 * Where `name` is in the picture now: its corners [x, y] clockwise from the top left, in one buffer that the next call
 * writes over. Null when it has none, is behind the eye or shows its back.
 */
export function corners(name: string, anchor: AnchorFn | null): Float32Array | null {
  if (!anchor || !maths) return null;
  for (let i = 0; i < 4; i++) {
    if (!anchor(`${name}.${CORNERS[i]}`, corner)) return null;
    quad[i * 2] = corner[0];
    quad[i * 2 + 1] = corner[1];
  }
  const [ax, ay] = [quad[2] - quad[0], quad[3] - quad[1]]; // along its top edge
  const [bx, by] = [quad[6] - quad[0], quad[7] - quad[1]]; // and down its left one
  return ax * by - ay * bx > 0 ? quad : null;
}

/** Lays el on those corners, grown about their middle where its min-height (a tap target's --hit) asks for more. False: it cannot be laid. */
export function lay(el: HTMLElement, at: Float32Array): boolean {
  if (!maths) return false;
  const { w, h, min } = sizeOf(el);
  if (min) maths.growQuad(at, min);
  const m = maths.quadMatrix3d(w, h, at);
  if (m) el.style.transform = `matrix3d(${m.join(",")})`;
  return m !== null;
}

/** Shown, and so in the tab order, or neither. */
export const show = (el: HTMLElement, on: boolean) => void (el.style.visibility = on ? "visible" : "hidden");

/** True at both beats and between them, where a hold stands still. */
export const during = (v: number, from: BeatId, to: BeatId) => v >= BEATS[from] - BEAT_SLACK && v <= BEATS[to] + BEAT_SLACK;
/** The world whose object is complete at v, from its arrival to the end of its hold: its window and its keys can be used. */
export const heldAt = (v: number): World | undefined => WORLDS.find((w) => during(v, w, `${w}.hold`));
