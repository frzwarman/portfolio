"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { BEATS } from "@/laptop/beats";
import { CHORD, onFilm, PART, type ChordEvent, type Frame, type PartEvent } from "@/laptop/film";
import { WORLDS } from "@/laptop/worlds";
import { sectionProgress } from "@/motion/progress";
import type { LaptopSound, TickKind } from "./engine";
import type { Place } from "./score";
import s from "./SoundKey.module.css";

/*
 * The page has one sound, however many keys there are for it (one in the Touch Bar, one for phones). So what it does
 * lives in this module and not in the component: every key shows the same state, and pressing any of them is the same
 * press. It is off on every visit, and it goes off with the last key, so it never plays where nothing can stop it.
 */
let on = false;
const watchers = new Set<() => void>();
/** The four bars of every key on the page. */
const meters = new Set<HTMLElement>();

let ctx: AudioContext | undefined;
let engine: typeof import("./engine") | undefined;
let sound: LaptopSound | undefined;
/** Ends everything that follows the page while the sound is on. */
let following: AbortController | undefined;

const turn = (to: boolean) => {
  on = to;
  watchers.forEach((tell) => tell());
};

export async function switchSound() {
  turn(!on);
  if (!on) return hush();
  try {
    // made here, inside the press: an iPhone lets sound start nowhere else
    ctx ??= new AudioContext();
    ctx.resume().catch(() => {});
    engine ??= await import("./engine");
    sound ??= engine.createSound(ctx);
    if (on) follow(sound, engine.mixAt);
    else void ctx.suspend(); // switched off while the file was on its way: nothing else would let the audio hardware go
  } catch {
    // no Web Audio in this browser, or the file did not arrive: the key comes back up
    turn(false);
    void ctx?.close();
    ctx = undefined;
  }
}

function hush() {
  following?.abort();
  following = undefined;
  sound?.stop();
  meters.forEach((bars) => Array.from(bars.children, (bar) => (bar as HTMLElement).style.removeProperty("--level")));
}

/** Where the page is: how far the film, and which part of the page the middle of the screen is on. */
function where(film: Frame | undefined): [p: number, place: Place] {
  const middle = window.innerHeight / 2;
  const box = (id: string) => document.getElementById(id)?.getBoundingClientRect();
  // no film here, or not yet (the Lab has its own, further down): the lid is open and everybody plays
  const open: [number, Place] = [BEATS.desk, "film"];
  const pin = document.querySelector<HTMLElement>("[data-laptop-pin]");
  if (!pin) return open;
  const { top, height, bottom } = pin.getBoundingClientRect();
  if (top > middle) return open;
  if (getComputedStyle(pin).getPropertyValue("--laptop-layout").trim() === "flow") {
    // no film in this layout: a project plays from when its block reaches the middle of the screen
    const at = WORLDS.filter((w) => (box(w)?.top ?? Infinity) <= middle).pop();
    if (bottom > middle) return [at ? BEATS[at] : BEATS.shut, "film"];
  } else {
    const p = sectionProgress(0, top, height, pin.querySelector<HTMLElement>("[data-laptop-stage]")?.offsetHeight ?? window.innerHeight);
    if (p < 1) return [film?.v ?? p, "film"]; // what the picture shows, which trails the scroll; the scroll until it is told
  }
  return [1, (box("about")?.bottom ?? 0) > middle ? "about" : "rest"];
}

/** Plays, and goes along with the page until the key is pressed again: one loop, and the page's own events. */
function follow(player: LaptopSound, mixAt: (typeof import("./engine"))["mixAt"]) {
  if (following) return;
  following = new AbortController();
  const { signal } = following;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.documentElement.dataset.sound = ""; // for the rest of the visit, on or off: past the film the page has a key too (page.module.css)

  let film: Frame | undefined;
  signal.addEventListener("abort", onFilm((frame) => (film = frame)));
  const onPart = (e: Event) => {
    const { index, count, strength } = (e as PartEvent).detail;
    player.note(index, count, strength);
  };
  window.addEventListener(PART, onPart, { signal });
  window.addEventListener(CHORD, (e) => player.chord((e as ChordEvent).detail.n), { signal });
  // the key bar: down as the finger lands, up as the link opens, which is also all that the number keys do
  const tick = (kind: TickKind) => (e: Event) => {
    if ((e.target as Element).closest?.("[data-laptop-pin] nav a")) player.tick(kind);
  };
  document.addEventListener("pointerdown", tick("down"), { signal });
  document.addEventListener("click", tick("up"), { signal });

  let seen = "";
  const frame = () => {
    if (signal.aborted) return;
    requestAnimationFrame(frame);
    // measured only when the page has moved
    const now = `${window.scrollY} ${window.innerHeight} ${film?.v}`;
    if (now !== seen) {
      seen = now;
      const [p, place] = where(film);
      player.set(mixAt(Math.round(p * 1000) / 1000, place));
    }
    if (still.matches) return;
    const levels = [0, 1, 2, 3].map((band) => player.level(band));
    meters.forEach((bars) => levels.forEach((level, i) => (bars.children[i] as HTMLElement).style.setProperty("--level", level.toFixed(3))));
  };
  frame(); // the first mix is set before the first note
  player.start();
}

const watch = (tell: () => void) => {
  watchers.add(tell);
  return () => {
    watchers.delete(tell);
    if (on && !watchers.size) {
      on = false;
      hush();
    }
  };
};

/** Whether the sound is on, for whatever shows or switches it (the pedals in the About room do both). */
export const useSound = () => useSyncExternalStore(watch, () => on, () => false);

/** The sound key. `flat` is the key by itself, for inside the Touch Bar; without it, it stands on a small sheet of its own. */
export function SoundKey({ flat, className = "" }: { flat?: boolean; className?: string }) {
  const lit = useSound();
  const bars = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const own = bars.current!;
    meters.add(own);
    return () => void meters.delete(own);
  }, []);
  const key = (
    <button type="button" className={flat ? `${s.key} ${className}` : s.key} aria-pressed={lit} onClick={switchSound}>
      <span ref={bars} className={s.cap} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </span>
      <span className={s.word}>Sound</span>
    </button>
  );
  return flat ? key : <span className={`${s.sheet} ${className}`}>{key}</span>;
}
