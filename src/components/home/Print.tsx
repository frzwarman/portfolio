"use client";

import { useEffect, useRef } from "react";
import { BEATS } from "@/laptop/beats";
import { onFilm } from "@/laptop/film";
import { dropped, grown, ROOM } from "@/laptop/worlds";
import s from "./Print.module.css";
import { styler } from "./Worlds";

type Box = { x: number; y: number; w: number; h: number };

/** The transform that shows a picture laid out at `full` as the small one at `small`: at g = 0, all of it; at g = 1, none. */
export function shrink(full: Box, small: Box, tilt: number, g: number): string {
  const left = 1 - g;
  const dx = (small.x + small.w / 2 - full.x - full.w / 2) * left;
  const dy = (small.y + small.h / 2 - full.y - full.h / 2) * left;
  return `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) rotate(${(tilt * left).toFixed(3)}deg) scale(${(small.w / full.w + (1 - small.w / full.w) * g).toFixed(5)})`;
}

/**
 * The last picture of the day, in front of the laptop: a white-framed print of the room at night drops in from above,
 * then grows until its picture lies exactly where About's scene does, which takes over there (p = 1).
 *
 * The picture is laid out at that full size and scaled down, so it is sharp all the way. Growing goes by the scroll's own
 * progress, not the picture's: About arrives with the scroll. On the way the white frame is drawn in behind the picture.
 */
export function Print() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = ref.current;
    const pin = layer?.closest<HTMLElement>("[data-laptop-pin]");
    if (!layer || !pin) return;
    const [slot, sheet] = Array.from(layer.children) as HTMLElement[];
    const [frame, picture] = Array.from(sheet.children) as HTMLElement[];
    const set = styler();

    let boxes: { full: Box; small: Box; tilt: number } | null = null; // measured when the print is due, and again after a resize
    const measure = () => {
      const stage = layer.getBoundingClientRect();
      const scene = document.querySelector<HTMLElement>("[data-about-scene]");
      const r = (scene?.querySelector("img") ?? scene)?.getBoundingClientRect();
      // About starts one screen above the pin's end, where the stage is when p = 1. No scene: the width of the stage
      const top = pin.getBoundingClientRect().bottom - stage.height;
      const full = r?.width ? { x: r.left - stage.left, y: r.top - top, w: r.width, h: r.height } : { x: 0, y: 0, w: stage.width, h: (stage.width * ROOM.height) / ROOM.width };
      const small = { x: slot.offsetLeft, y: slot.offsetTop, w: slot.offsetWidth, h: slot.offsetHeight };
      Object.assign(sheet.style, { left: `${full.x}px`, top: `${full.y}px`, width: `${full.w}px`, height: `${full.h}px` });
      return { full, small, tilt: parseFloat(getComputedStyle(slot).getPropertyValue("--print-tilt")) || 0 };
    };
    const forget = () => (boxes = null);
    // in the capture phase, so before the stage's own listener tells the film's frame again: in the stills no other comes
    window.addEventListener("resize", forget, { passive: true, capture: true });

    const off = onFilm(({ p, v }) => {
      // the picture is fetched on the way to the last world, not with the first screen
      if (v > BEATS.siteos && !picture.hasAttribute("src")) {
        picture.setAttribute("srcset", `${ROOM.small} 960w, ${ROOM.src} ${ROOM.width}w`);
        picture.setAttribute("src", ROOM.src);
      }
      const d = dropped(v);
      set(layer, "visibility", d > 0 ? "visible" : "hidden");
      if (d <= 0) return;
      layer.dataset.on = "";
      boxes ??= measure();
      const { full, small, tilt } = boxes;
      const g = grown(p);
      // it falls in turning, and lies askew
      const fall = d < 1 ? `translateY(${((d - 1) * 80).toFixed(2)}svh) ` : "";
      set(sheet, "transform", g >= 1 ? "none" : fall + shrink(full, small, tilt * (1 - (1 - d) * 2.4), g));
      set(frame, "visibility", g < 1 ? "inherit" : "hidden"); // all of it is behind the picture now: no hairline of it round the edge
      set(frame, "clipPath", g > 0 ? `inset(calc(${g.toFixed(4)} * var(--print-top)) calc(${g.toFixed(4)} * var(--print-edge)) calc(${g.toFixed(4)} * var(--print-foot)))` : "none");
    });
    return () => {
      off();
      window.removeEventListener("resize", forget, { capture: true });
    };
  }, []);

  return (
    <div ref={ref} className={s.layer} aria-hidden="true" data-print>
      <i className={s.slot} />
      <div className={s.sheet}>
        <i className={s.frame} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.picture} width={ROOM.width} height={ROOM.height} sizes="100vw" alt="" decoding="async" />
      </div>
    </div>
  );
}
