"use client";

/*
  Concept: the desk is a room you can poke. Five objects in the picture are real buttons, each a doorway
  to one true thing from the repo: the frames hold the work (config.projects, linked to the case studies),
  the speaker plays a tracklist of how I build (one fact per product, from config.projects facts), the monitor
  shows work and study (config.experience and education), the window says where the room is
  (config.owner) and the nightstand is the toolbox (config.skills). The guitar has no fact
  behind it, so it only sits there. The scene is at work: a short looping film of the same view shows typing, a glance
  between the two monitors, code scrolling, a layout being put together, planes past the window, notes off the speaker,
  a phone that rings and a doll that hops. A mouse over the picture holds it all still. The film stops off screen and in
  a hidden tab, and never loads under reduced motion. Without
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
