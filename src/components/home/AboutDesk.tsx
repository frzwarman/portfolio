"use client";

/*
  Concept: the desk is a cabin you can poke. Five objects in the picture are real buttons, each a doorway
  to one true thing from the repo: the frames hold the work (config.projects, linked to the case studies),
  the boombox plays a tracklist of how I build (one fact per product, from config.projects facts), the monitor
  shows work and study (config.experience and education), the porthole says where the cabin is docked
  (config.owner: Jakarta, Indonesia) and the toy robot is the toolbox (config.skills). The guitar has no fact
  behind it, so it only sits there. The scene breathes: stars twinkle and drift past the porthole while a glint
  turns on its glass, the boombox's equaliser and speakers pulse (double time while its panel is open), the
  monitor's cursor blinks under a rolling refresh line, the neon sign stutters, the robot blinks, and the desk
  leans toward a fine pointer. Loops stop off screen, in a hidden tab and under reduced motion. Without
  JavaScript the picture, lead, record and tools stand as plain content; this file only loads the layer, late.
*/

import { lazy, Suspense, useEffect, useRef, useState } from "react";

const Layer = lazy(() => import("./AboutDeskLayer"));

/** Mounts the interactive layer once the desk nears the viewport and the main thread is idle: its code is a separate chunk. */
export function AboutDesk() {
  const probe = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = probe.current?.parentElement; // the picture's frame: a hidden probe never intersects
    if (!el) return;
    const idle = (fn: () => void) => (typeof requestIdleCallback === "function" ? requestIdleCallback(fn) : setTimeout(fn));
    if (typeof IntersectionObserver !== "function") return void idle(() => setReady(true));
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        idle(() => setReady(true));
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (ready)
    return (
      <Suspense fallback={null}>
        <Layer />
      </Suspense>
    );
  return <span ref={probe} hidden />;
}
