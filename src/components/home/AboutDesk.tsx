"use client";

/*
  The room at night. It begins as the film's last photograph: the person at the desk, seen from behind, coding. There
  they stay until the visitor says hi; then they turn round and talk (AboutTalk.tsx). The things in the room can be
  looked at any time, each a doorway to something true from the config: the frames hold the work, the speaker how it is
  built, the screens how this page is made, the certificates work and study, the window where the room is, the nightstand
  the tools. The guitar, the pedals and the lamp have no fact behind them: they play, switch the page's sound and switch
  the light. This file is all that the page loads up front: it hides the section until the photograph has grown, and
  fetches the layer late. If that does not arrive, the room stands still and the rest of the page is as it was.
*/

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Spare } from "@/components/site/Spare";
import { BEAT_SLACK } from "@/laptop/beats";
import { onFilm } from "@/laptop/film";

const Layer = lazy(() => import("./AboutDeskLayer"));

/** Mounts the interactive layer once the scene nears the viewport and the main thread is idle: its code is a separate chunk. */
export function AboutDesk() {
  const probe = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  const [here, setHere] = useState(true); // the scene is on show: the film's print no longer stands in for it

  // While the print is still growing the section is there, over the film's last screen, but not seen. The attribute is
  // written at once, in the same frame as the print's last step; React hears of it too
  useEffect(() => {
    const about = document.getElementById("about");
    if (!about) return;
    const show = (on: boolean) => {
      about.toggleAttribute("data-waiting", !on);
      setHere(on);
    };
    const off = onFilm(({ p }) => show(p >= 1 - BEAT_SLACK));
    // the film tells nothing while it is off the screen, or once a resize has put the page in the flow layout: a section
    // that has reached the top of the screen (from either side) is on show whatever was heard last
    const top = typeof IntersectionObserver === "function" ? new IntersectionObserver(([e]) => e.isIntersecting && show(true), { rootMargin: "0px 0px -100% 0px" }) : null;
    top?.observe(about);
    const pin = document.querySelector("[data-laptop-pin]");
    const flows = () => !pin || getComputedStyle(pin).getPropertyValue("--laptop-layout").trim() === "flow";
    const flow = () => flows() && show(true);
    window.addEventListener("resize", flow, { passive: true });
    // Tabbing into the room: the browser's own scroll stops wherever the control first fits, which is still in the film,
    // with the room unseen. Go to where the film ends, at once, as focus scrolling does (LaptopStage does it for the cards).
    // A window that goes to the back keeps its focus and gives it back as it returns: that moves nothing
    let kept: EventTarget | null = null;
    const onBlur = (e: FocusEvent) => void (kept = document.activeElement === e.target ? e.target : null);
    const onFocus = (e: FocusEvent) => {
      if (e.target !== kept && about.getBoundingClientRect().top > 0 && !flows()) about.scrollIntoView({ behavior: "instant" });
    };
    about.addEventListener("focusin", onFocus);
    about.addEventListener("focusout", onBlur);
    return () => {
      off();
      top?.disconnect();
      window.removeEventListener("resize", flow);
      about.removeEventListener("focusin", onFocus);
      about.removeEventListener("focusout", onBlur);
    };
  }, []);

  useEffect(() => {
    const el = probe.current?.parentElement; // the scene: a hidden probe never intersects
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
      <Spare onFail={() => (document.getElementById("about-panel")!.hidden = true)}>
        <Suspense fallback={null}>
          <Layer here={here} />
        </Suspense>
      </Spare>
    );
  return <span ref={probe} hidden />;
}
