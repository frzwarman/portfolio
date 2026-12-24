/**
 * What the film shows, once per frame, for everything that is not the stage itself: the worlds behind it, the print in
 * front of it, the sound and the About section. LaptopStage tells it (and tells it null when it unmounts).
 */
import type { StageMode } from "./stage";

export type Frame = { /** The scroll's progress. */ p: number; /** The progress the picture shows; it trails p. */ v: number; mode: StageMode; tall: boolean };

const listeners = new Set<(frame: Frame) => void>();
let last: Frame | null = null;

export function tellFilm(frame: Frame | null): void {
  last = frame;
  if (frame) listeners.forEach((fn) => fn(frame));
}

/** Calls fn with the frame on show, if there is one, and with every frame after it. Returns the way out. */
export function onFilm(fn: (frame: Frame) => void): () => void {
  listeners.add(fn);
  if (last) fn(last);
  return () => void listeners.delete(fn);
}

/** The page's own events: a cap of the laptop moved (the sound plays its note), a number key was pressed (its chord). */
export type PartEvent = CustomEvent<{ /** The cap's place in its row or word, from 0. */ index: number; count: number; /** 0..1 */ strength: number }>;
export type ChordEvent = CustomEvent<{ /** From 1. The room's replies can be more than the players, who then go round again (sound/engine.ts). */ n: number }>;
export const PART = "mfw:part";
export const CHORD = "mfw:chord";
/** Sent on (or bubbling to) the stage box by a world's word button: play this world's trick. */
export type PlayEvent = CustomEvent<{ slug: string }>;
export const PLAY = "mfw:play";
