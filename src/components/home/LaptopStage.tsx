"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { projects } from "@/config/portfolio";
import { clamp01, scrollForProgress, sectionProgress } from "@/motion/progress";
import { BEATS, landing, STILLS, stillSrc, type BeatId, type StepId, type StillId } from "@/laptop/beats";
import { tellFilm } from "@/laptop/film";
import { mountSettle } from "@/laptop/settle";
import { mountStage, readLayout, type AnchorFn, type StageLayout, type StageMode } from "@/laptop/stage";
import { FIRST, grown, textAt } from "@/laptop/worlds";
import { HeldWindow } from "./HeldWindow";
import { during, forgetSizes, loadMaths, show, type Overlays } from "./overlay";
import { ProjectPins } from "./ProjectPins";
import { WordKeys } from "./WordKeys";
import s from "./LaptopStage.module.css";

const DESCRIPTION =
  "A 13-inch laptop with stickers on its lid. As you scroll it opens, starts up, shows four app windows and comes apart. Its parts are then built into one object for each project, with that project's app running in it: an auditorium for Forma, the live count on its screen and the keys as its audience; then a lunch box for Takar, a boat for Arus, and for Atlas an airfield, with a plane made of the keys. The plane flies off into the night; then the laptop goes back together and shuts.";

/** The Touch Bar key that a step lights: the statement lights esc, a project its own key, the rest none. */
const keyOf = (step: StepId) => (step === "intro" ? "#top" : step === "work" || step === "outro" ? "" : `#${step}`);

const ease = (t: number) => t * t * (3 - 2 * t);
/** 0 at the point `from` of the way between two beats, 1 at the point `to`, eased, by the picture's progress v. */
const over = (v: number, a: BeatId, b: BeatId, from = 0, to = 1) => Number(ease(clamp01(((v - BEATS[a]) / (BEATS[b] - BEATS[a]) - from) / (to - from))).toFixed(4));
/**
 * How the picture sits in the stage, by its own progress v; CSS scales and slides it by these, per layout
 * (LaptopStage.module.css). `in` is 1 on the shut laptop, big under the statement, and 0 once the lid is open; `boot` is 1
 * while it stands open and starts, alone on a tall screen; `drop` is how far a phone's picture sits lower, until it comes
 * apart; `out` is 1 once it is whole again, small beside the closing words. In the four worlds all are 0: the picture is
 * exactly the stage. They move only while every part is inside the canvas, whose own edge would cut one that flies across
 * it (a test flies them all).
 */
export const framing = (v: number) => ({
  in: 1 - over(v, "tongue", "open"),
  boot: over(v, "tongue", "open") * (1 - over(v, "login", "desk")),
  drop: 1 - over(v, "bang.hold", FIRST, 0, 0.4),
  out: over(v, "takeoff", "fold", 0.65),
});

const apart = (v: number) => during(v, "bang", "bang.hold");
const lidShut = (v: number) => v < BEATS.open;

/**
 * Number keys 1 to 4 jump to that project, as the bar's own key caps suggest, while the film is on the screen: further
 * down the page a digit would throw the reader back up into it. Typing in a field is left alone. The number presses the
 * bar's own key: a link jumps again when the address already ends in its hash, which setting location.hash does not.
 */
function useNumberKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!projects[Number(e.key) - 1] || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      const key = document.querySelector<HTMLElement>(`a[aria-keyshortcuts="${e.key}"]`);
      const next = key?.closest("[data-laptop-pin]")?.nextElementSibling; // About, which covers the film's last screen or follows it
      if (next && next.getBoundingClientRect().top < 1) return;
      key?.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/**
 * The hero's stage: the shut laptop as a poster (the first paint), the live WebGL2 canvas or the stills over it once
 * the engine (src/laptop/stage.ts) has chosen, what lies over the picture (the held window, the word keys, the
 * links on the windows and the stickers), a text equivalent, and the Touch Bar nav.
 *
 * Nothing here changes React state while scrolling: the engine's callbacks write to the DOM through refs, and tell the
 * rest of the page (src/laptop/film.ts). CSS decides the layout; in flow the engine draws nothing and this stays a
 * picture with a list under it. `sound` is the sound key: a key of its own beside the bar, and on a phone in the lower right corner.
 */
export function LaptopStage({ sound }: { sound?: ReactNode }) {
  useNumberKeys();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stills = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const [overlays] = useState<Overlays>(() => new Set());

  useEffect(() => {
    // held here: React empties the refs before this effect's clean-up, and the page may scroll in between
    const el = root.current!, row = bar.current!, filled = fill.current!;
    const box = el.parentElement;
    const pin = box?.closest<HTMLElement>("[data-laptop-pin]");
    if (!box || !pin) return;

    // ---- the Touch Bar: which key is lit
    const keys = Array.from(bar.current!.querySelectorAll("a"));
    let lit = "unset";
    const light = (hash: string) => {
      if (hash === lit) return;
      lit = hash;
      for (const key of keys) {
        if (key.hash === hash) key.setAttribute("aria-current", "location");
        else key.removeAttribute("aria-current");
      }
    };

    // ---- stills: fetched on first need only (the shape follows the <picture>'s media query)
    const pictures = new Map(Array.from(stills.current!.querySelectorAll<HTMLElement>("[data-still]"), (p) => [p.dataset.still, p]));
    const want = (name: StillId) => {
      const p = pictures.get(name);
      const img = p?.querySelector("img");
      if (!p || !img || img.hasAttribute("src")) return;
      p.querySelector("source")!.srcset = stillSrc("tall", name);
      img.setAttribute("src", stillSrc("wide", name));
    };
    const onStills = (a: StillId, b: StillId, weight: number) => {
      want(a);
      want(b);
      want(STILLS[STILLS.indexOf(b) + 1] ?? "shut"); // the next one along, ahead of need
      pictures.forEach((p, name) => {
        p.style.opacity = name === a ? "1" : name === b ? String(weight) : "0";
        p.style.zIndex = name === b && b !== a ? "1" : ""; // b fades in over a, whichever comes first in the DOM
      });
    };

    // ---- the frame on show: the picture's framing, the overlays (live only) and the rest of the page all go by v, the
    // picture's progress, which trails the scroll's p
    let mode: StageMode = "poster";
    let layout: StageLayout = "flow";
    let last: { p: number; v: number; anchor: AnchorFn } | null = null;
    const written = new Map<string, string>();
    const write = (name: string, value: number) => {
      if (written.get(name) === String(value)) return;
      written.set(name, String(value));
      el.style.setProperty(name, String(value));
    };
    const draw = () => {
      if (!last) return;
      const { p, v, anchor } = last;
      const f = framing(v);
      write("--laptop-in", f.in);
      write("--laptop-boot", f.boot);
      write("--laptop-out", f.out);
      write("--laptop-drop", f.drop);
      // the last print grows into the About section, which lies over the stage from p = 1. It grows by the scroll, which the
      // picture trails: so do the bar and the closing words, which it would grow under
      const far = Math.max(p, v);
      write("--laptop-bar-on", 1 - clamp01(grown(far) * 2));
      show(row, grown(far) < 0.5);
      pin.dataset.past = far <= BEATS.end || textAt(far) ? "" : p < 1 ? "print" : "about"; // what has come over the closing words
      overlays.forEach((place) => place(v, mode === "live" ? anchor : null));
      tellFilm({ p, v, mode, tall: layout === "tall" });
    };
    // on mount, on a resize and when the mode changes. The engine reports only the frames it draws: this says where the
    // film stands before the first of them, and that there is none in flow
    const relayout = () => {
      forgetSizes();
      const was = layout;
      layout = readLayout(pin);
      if (layout === "flow") {
        overlays.forEach((place) => place(0, null)); // nothing of the film stays lying on the poster
        last = null;
        written.clear();
        el.removeAttribute("style");
        show(row, true);
        return tellFilm(null);
      }
      if (was === "flow") {
        const p = sectionProgress(window.scrollY, pin.getBoundingClientRect().top + window.scrollY, pin.offsetHeight, box.offsetHeight);
        last = { p, v: p, anchor: () => false };
      }
      draw();
    };
    relayout();
    window.addEventListener("resize", relayout, { passive: true });

    // Tabbing into words that do not show: the browser's own scroll-into-view stops wherever the link first appears.
    // Go where the film shows them, at once, as focus scrolling does; never in flow.
    // A window that goes to the back keeps its focus and gives it back as it returns: that moves nothing (as in AboutDesk).
    let kept: EventTarget | null = null;
    const onBlur = (e: FocusEvent) => void (kept = document.activeElement === e.target ? e.target : null);
    const onFocus = (e: FocusEvent) => {
      const step = (e.target as Element).closest<HTMLElement>("[data-step]")?.dataset.step as StepId | undefined;
      if (e.target === kept || !step || !last || layout === "flow" || textAt(last.p) === step) return;
      // on a phone the closing words stay while the last print grows over them: a tap there is no search for them
      const words = (e.target as Element).closest("[data-step] > div");
      if (words && Number(getComputedStyle(words).opacity || 0) > 0) return;
      window.scrollTo({ top: scrollForProgress(landing(step), pin.getBoundingClientRect().top + window.scrollY, pin.offsetHeight, box.offsetHeight), behavior: "instant" });
    };
    pin.addEventListener("focusin", onFocus);
    pin.addEventListener("focusout", onBlur);

    const unmount = mountStage({
      pin,
      stage: box,
      canvas: canvas.current!,
      onMode: (next) => {
        mode = next;
        el.dataset.mode = mode;
        relayout();
        // the page may be at rest by the time the maths is here: lay the overlays over the frame already drawn
        if (mode === "live") loadMaths().then(draw, () => {});
      },
      onStills,
      onProgress: (p, step, anchor, v) => {
        last = { p, v, anchor };
        light(keyOf(step));
        filled.style.transform = `scaleX(${p})`;
        draw();
      },
    });
    const unsettle = mountSettle(pin, box);
    return () => {
      unsettle();
      window.removeEventListener("resize", relayout);
      pin.removeEventListener("focusin", onFocus);
      pin.removeEventListener("focusout", onBlur);
      unmount();
      last = null; // the maths may still be on its way: nothing is left for it to draw
      tellFilm(null);
    };
  }, [overlays]);

  return (
    <div ref={root} className={s.stage} data-laptop-stage data-mode="poster">
      {/* everything in here is one picture: it is framed, scaled and slid as one */}
      <div className={s.picture}>
        <picture className={s.poster}>
          <source media="(aspect-ratio < 8/7)" srcSet={stillSrc("tall", "shut")} width={810} height={1440} />
          {/* camelCase: the App Router renders with Next's bundled React, which knows fetchPriority (only the tests' React 18.3 warns) */}
          <img src={stillSrc("wide", "shut")} width={1440} height={810} alt="" fetchPriority="high" />
        </picture>

        {/* stacked in the show's order; the sources are set only when a still is needed */}
        <div ref={stills} className={s.stills} aria-hidden="true">
          {STILLS.map((name) => (
            <picture key={name} data-still={name}>
              <source media="(aspect-ratio < 8/7)" width={810} height={1440} />
              <img width={1440} height={810} alt="" decoding="async" />
            </picture>
          ))}
        </div>

        <canvas ref={canvas} className={s.canvas} aria-hidden="true" />

        {/* live only: in the stills, and without the script, the cards' own links do all of this */}
        <div className={s.over}>
          <ProjectPins of="stk" when={lidShut} on={overlays} />
          <HeldWindow on={overlays} />
          <WordKeys on={overlays} />
          <ProjectPins of="win" when={apart} on={overlays} />
        </div>
      </div>
      <p className="sr-only">{DESCRIPTION}</p>

      <div ref={bar} className={s.row}>
        <nav className={s.bar} aria-label="On this page">
          <ol className={s.keys}>
            <li>
              <a className={s.key} href="/#top" aria-label="esc, back to top">
                <span className={s.cap}>esc</span>
              </a>
            </li>
            {projects.map((project, i) => (
              <li key={project.slug}>
                <a className={s.key} href={`/#${project.slug}`} aria-keyshortcuts={String(i + 1)} style={{ "--key": `var(--world-${project.slug})`, "--legend": `var(--legend-${project.slug})` } as CSSProperties}>
                  <span className={s.cap}>{i + 1}</span> {project.name}
                </a>
              </li>
            ))}
            <li>
              <a className={s.key} href="/#about">
                About
              </a>
            </li>
            <li>
              <a className={s.key} href="/#contact">
                Contact
              </a>
            </li>
          </ol>
          <span ref={fill} className={s.fill} aria-hidden="true" />
        </nav>
        {sound && <div className={s.sound}>{sound}</div>}
      </div>
    </div>
  );
}
