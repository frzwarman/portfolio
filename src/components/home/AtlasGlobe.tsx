"use client";

import { useEffect, useRef } from "react";
import { GLOBE, HOME, globe } from "./globe";
import s from "./Atlas.module.css";

const AWAY = 0.42; // it starts this much of a turn further east, and the plane flies west
const THERE = 0.42; // it has arrived when its middle is this far down the screen
const STEPS = 180; // the map has a cell for every two degrees: a smaller step would change nothing

/** The globe behind the landing. It turns with the scroll until Jakarta is in the middle; without motion it stays there. */
export function AtlasGlobe() {
  const art = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const el = art.current!;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let shown = -1;
    const draw = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const left = still.matches ? 0 : Math.min(1, Math.max(0, (box.top + box.height / 2) / innerHeight - THERE)); // 1 a screen earlier
      const step = Math.round((HOME + left * AWAY) * STEPS);
      if (step !== shown) el.textContent = globe((shown = step) / STEPS);
    };
    const ask = () => (frame ||= requestAnimationFrame(draw));
    const near = new IntersectionObserver(([e]) => {
      removeEventListener("scroll", ask);
      if (!e.isIntersecting) return;
      addEventListener("scroll", ask, { passive: true });
      ask();
    });
    near.observe(el);
    return () => {
      near.disconnect();
      removeEventListener("scroll", ask);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <pre ref={art} className={s.globe} aria-hidden="true" suppressHydrationWarning style={{ "--cols": GLOBE.cols } as React.CSSProperties}>
      {globe(HOME)}
    </pre>
  );
}
