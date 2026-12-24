"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { crowd, sea, SUN } from "@/components/projects/ascii";
import { projects } from "@/config/portfolio";
import { onFilm } from "@/laptop/film";
import { arrived, KEY, night, opened, star, sunk, textAt, turned, worldAt, WORLDS, type World } from "@/laptop/worlds";
import { clamp01 } from "@/motion/progress";
import s from "./Worlds.module.css";

const NAME = Object.fromEntries(projects.map((p) => [p.slug, p.name])) as Record<World, string>;

/** Where a letter is with `left` of its way to go (1 to 0), in its own type size: each name comes in its own way. */
const COMING: Record<World, (left: number) => string> = {
  forma: (left) => `translateX(${left * 4}em)`, // one after the other, like guests through a door
  takar: (left) => `translateX(${left * 4}em)`, // pushed along its slope, like plates along a counter
  arus: (left) => `translateY(${left * 0.95}em) rotate(${left * -14}deg)`, // up out of the water, and upright like a float
  siteos: (left) => `translateY(${left * -1.35}em)`, // set down by a crane
  pixy: (left) => `translateX(${left * -2.7}em)`, // film through a gate: the whole name in one piece
};
/** A letter takes this share of the arrival to come in; their starts are spread over the rest. */
const LAP = 0.5;
/** How far letter i of n is on its way at a, 0 to 1. The blocks fall faster and faster and stop dead; the others glide in. */
export function letterAt(world: World, a: number, i: number, n: number): number {
  const t = clamp01((a - (n > 1 ? (i / (n - 1)) * (1 - LAP) : 0)) / (n > 1 ? LAP : 1));
  return world === "siteos" ? t * t : 1 - (1 - t) ** 3;
}

/** Writes a style only when it changed: most of the film, most of the posters stand still. */
export function styler() {
  const last = new Map<HTMLElement, Partial<Record<"transform" | "opacity" | "clipPath" | "visibility", string>>>();
  return (el: HTMLElement, name: "transform" | "opacity" | "clipPath" | "visibility", value: string) => {
    let was = last.get(el);
    if (!was) last.set(el, (was = {}));
    if (was[name] === value) return;
    was[name] = value;
    el.style[name] = value;
  };
}
const round = (x: number) => Number(x.toFixed(4));

/**
 * The blades of the burst behind the machine as it comes apart, like a window that broke: the angle, in degrees, then the
 * length and half the width at the root, in halves of the burst's box, and where across it the blade is folded, -1 to 1.
 * HeroLiquid sets them in characters; the flat star is the same blades in one colour.
 */
export const BLADES = [
  [14, 1.5, 0.125, 0.1], [36, 0.72, 0.07, -0.3], [62, 1.28, 0.15, 0.35], [84, 0.78, 0.08, 0], [101, 1.22, 0.1, -0.3],
  [124, 1.42, 0.16, 0.2], [150, 0.8, 0.09, -0.2], [171, 1.56, 0.13, 0.1], [200, 0.86, 0.09, 0.3], [219, 1.62, 0.19, -0.25],
  [247, 0.98, 0.1, 0.2], [268, 1.3, 0.13, -0.1], [293, 0.9, 0.085, 0.3], [323, 1.62, 0.2, -0.2],
] as const;
const STAR = BLADES.map(([angle, long, half]) => {
  const [x, y] = [Math.cos((angle * Math.PI) / 180), -Math.sin((angle * Math.PI) / 180)];
  return `M${[-y * half, x * half].map(round)}L${[x * long, y * long].map(round)}L${[y * half, -x * half].map(round)}Z`;
}).join("");

/** Steam in four plumes, from the lunch box up: the word in capitals, then small, then only dots. */
const STEAM = Array.from({ length: 28 }, (_, r) => {
  const h = 1 - r / 27;
  return Array.from({ length: 96 }, (_, c) => {
    const ink = Math.max(...[0, 1, 2, 3].map((k) => {
      const across = Math.abs(c - 12 - k * 24 - Math.sin(h * 8 + k * 2.4) * (1.5 + 4 * h)) / ((4 + 4 * h) * (1 + 0.4 * Math.sin(h * 11 + k * 3)));
      return (1.05 - 0.85 * h) * (1 - across * across);
    }));
    const letter = "LUNCH."[(c + r * 2) % 6];
    return ink > 0.5 ? letter : ink > 0.2 ? letter.toLowerCase() : ink > 0 ? "." : " ";
  }).join("").trimEnd();
}).join("\n");
const SHAPE: Record<World, string> = { forma: crowd(192, 16), takar: STEAM, arus: sea(240, 26), siteos: SUN, pixy: SUN };

/** One world as a poster: its ground, its one shape in characters and the project's name. Decoration: the card's heading says the name. */
export function Poster({ slug }: { slug: World }) {
  const letters = slug === "pixy" ? [NAME[slug]] : Array.from(NAME[slug]);
  return (
    <div className={`${s.world} ${s[slug]}`} data-poster={slug}>
      <pre className={s.shape} aria-hidden="true" data-shape>
        {SHAPE[slug]}
      </pre>
      <span className={s.name}>
        {letters.map((letter, i) => (
          <span key={i} data-letter>
            {letter}
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * The film's backdrop, behind the laptop: a burst as it comes apart, the five worlds, each opening out of its number
 * key over the one before, and the night that opens out of the camera's lens. HeroLiquid draws the shapes on them and
 * moves them; the still ones here show where it cannot. It follows the picture (film.ts), so it is not shown before the
 * first frame is told, without a script, or in the flow layout (where each project carries its own poster). It also
 * tells the page which words may show: data-text and data-world on the pin.
 */
export function Worlds() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = ref.current;
    const pin = layer?.closest<HTMLElement>("[data-laptop-pin]");
    if (!layer || !pin) return;
    const set = styler();
    const steps = Array.from(pin.querySelectorAll<HTMLElement>("[data-step]"));
    const burst = layer.querySelector<HTMLElement>("[data-star]")!;
    const dark = layer.querySelector<HTMLElement>("[data-night]")!;
    const worlds = WORLDS.map((slug) => {
      const el = layer.querySelector<HTMLElement>(`[data-poster="${slug}"]`)!;
      return { slug, el, shape: el.querySelector<HTMLElement>("[data-shape]"), letters: Array.from(el.querySelectorAll<HTMLElement>("[data-letter]")) };
    });

    const off = onFilm(({ v }) => {
      const open = WORLDS.map((w) => opened(w, v));
      const n = night(v);
      const pop = star(v);
      const starry = pop > 0 && open[0] < 1;
      set(burst, "visibility", starry ? "visible" : "hidden");
      if (starry) set(burst, "transform", `rotate(${round(-turned(v))}rad) scale(${round(pop)})`);

      worlds.forEach(({ slug, el, shape, letters }, i) => {
        const o = open[i];
        const on = o > 0 && (open[i + 1] ?? n) < 1; // neither closed nor covered by the next one
        set(el, "visibility", on ? "visible" : "hidden");
        if (!on) return;
        // from the key's own square (Worlds.module.css) to the whole stage
        const k = round(1 - o);
        set(el, "clipPath", k > 0 ? `inset(calc(${k} * var(--key-y)) calc(${k} * var(--key-x)) calc(${k} * var(--key-foot)) round calc(${k} * var(--key-r)))` : "none");
        const a = arrived(slug, v);
        letters.forEach((letter, j) => {
          const left = round(1 - letterAt(slug, a, j, letters.length));
          set(letter, "transform", left > 0 ? COMING[slug](left) : "none");
        });
        if (slug === "pixy" && shape) set(shape, "transform", `translateY(${round(sunk(v) * 125)}%)`);
      });

      set(dark, "visibility", n > 0 ? "visible" : "hidden");
      if (n > 0) set(dark, "clipPath", n < 1 ? `circle(calc(${round(n)} * var(--lens-full)) at var(--lens))` : "none");

      const text = textAt(v);
      if (text !== pin.dataset.text) {
        pin.dataset.text = text;
        steps.forEach((step) => step.toggleAttribute("data-shown", step.dataset.step === text));
      }
      pin.dataset.world = worldAt(v) ?? "";
      layer.dataset.on = "";
    });
    return () => {
      off();
      delete pin.dataset.text;
      delete pin.dataset.world;
    };
  }, []);

  return (
    <div ref={ref} className={s.layer} aria-hidden="true" data-worlds style={{ "--key-wide": KEY.wide * 100, "--key-tall": KEY.tall * 100, "--key-ratio": KEY.ratio } as CSSProperties}>
      <div className={s.star} data-star>
        <svg viewBox="-1 -1 2 2" preserveAspectRatio="none">
          <path d={STAR} />
        </svg>
      </div>
      {WORLDS.map((slug) => (
        <Poster key={slug} slug={slug} />
      ))}
      <div className={s.night} data-night />
    </div>
  );
}
