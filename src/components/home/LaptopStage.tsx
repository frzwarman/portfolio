"use client";

import { useEffect, useRef } from "react";
import { projects } from "@/config/portfolio";
import { clamp01 } from "@/motion/progress";
import { BEATS, BEAT_SLACK, STILLS, type BeatId, type StepId, type StillId } from "@/laptop/beats";
import { mountStage, readLayout, type AnchorFn } from "@/laptop/stage";
import s from "./LaptopStage.module.css";

const DESCRIPTION =
  "A 13-inch laptop with stickers on its lid. As you scroll it opens, shows four app windows, comes apart into its layers while the windows spread out, brings each project's window forward in turn, then goes back together and shuts.";

/** The still after x in the show's order (pixy is followed by the fold, which looks like desk): fetched ahead of need. */
const nextStill = (x: StillId): StillId => (x === "pixy" ? "desk" : STILLS[STILLS.indexOf(x) + 1] ?? x);

/** The Touch Bar key that a docked step lights: the statement lights esc, a project its own key, the rest none. */
const keyOf = (step: StepId) => (step === "intro" ? "#top" : step === "work" || step === "outro" ? "" : `#${step}`);

const CORNERS = ["tl", "tr", "br", "bl"] as const;

type Waapi = typeof import("animejs/waapi").waapi;
type Math3d = typeof import("@/paper-gl/math3d");
const corner = new Float32Array(4);

/** Writes the four projected corners of a quad of anchors (`win.takar`, `floor`) into quad; false when one is missing or behind the eye. */
function quadOf(name: string, anchor: AnchorFn, quad: Float32Array): boolean {
  for (let i = 0; i < 4; i++) {
    if (!anchor(`${name}.${CORNERS[i]}`, corner)) return false;
    quad[i * 2] = corner[0];
    quad[i * 2 + 1] = corner[1];
  }
  return true;
}

/**
 * The picture's framing knobs, from the picture's progress v: `in` is 1 on the shut laptop under the statement and 0
 * once the lid is open; `out` is 0 until pixy's hold ends and 1 by the fold, when the closing text docks. CSS scales
 * and slides the picture by them, per layout, so the laptop keeps out of the text (LaptopStage.module.css).
 */
export const framing = (v: number) => ({
  in: Number((1 - clamp01(v / BEATS.open)).toFixed(3)),
  out: Number(clamp01((v - BEATS["pixy.hold"]) / (BEATS.fold - BEATS["pixy.hold"])).toFixed(3)),
});

/** A CSS length in rem or px, in px. */
const px = (v: string) => parseFloat(v) * (/rem\s*$/.test(v) ? (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) : 1);

/**
 * The hero's stage: the shut laptop as a poster (the first paint), the live WebGL2 canvas or the Cycles stills over
 * it once the engine (src/laptop/stage.ts) has chosen, a text equivalent, and the Touch Bar nav.
 *
 * Nothing here changes React state while scrolling: the engine's callbacks write to the DOM through refs.
 * CSS decides the layout; in flow the engine draws nothing and this stays a picture with a list under it.
 */
export function LaptopStage() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stills = useRef<HTMLDivElement>(null);
  const keys = useRef<HTMLOListElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const win = useRef<HTMLAnchorElement>(null);
  const winTag = useRef<HTMLSpanElement>(null);
  const scatter = useRef<HTMLDivElement>(null);
  const contact = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const box = root.current?.parentElement;
    const pin = box?.closest<HTMLElement>("[data-laptop-pin]");
    if (!root.current || !box || !pin || !canvas.current || !stills.current || !keys.current || !scatter.current) return;
    const el = root.current;
    const links = Array.from(keys.current.querySelectorAll("a"));
    const pictures = new Map(Array.from(stills.current.querySelectorAll<HTMLElement>("[data-still]")).map((p) => [p.dataset.still, p]));

    // ---- the Touch Bar: which key is lit, and the fill
    let lit = "unset";
    const light = (hash: string) => {
      if (hash === lit) return;
      lit = hash;
      for (const a of links) {
        if (hash && a.hash === hash) {
          a.setAttribute("aria-current", "location");
          // the bar scrolls sideways on a phone: bring the lit key into view (the row only, never the page)
          const row = a.closest("ol");
          if (row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: row.scrollLeft + a.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - a.offsetWidth) / 2 });
        }
        else a.removeAttribute("aria-current");
      }
    };

    // ---- stills: fetched on first need only (the shape follows the <picture>'s media query)
    const want = (name: StillId) => {
      const p = pictures.get(name);
      const img = p?.querySelector("img");
      if (!p || !img || img.hasAttribute("src")) return;
      p.querySelector("source")!.srcset = `/laptop/tall/${name}.webp`;
      img.setAttribute("src", `/laptop/wide/${name}.webp`);
    };
    const onStills = (a: StillId, b: StillId, weight: number) => {
      want(a);
      want(b);
      want(nextStill(b));
      pictures.forEach((p, name) => {
        p.style.opacity = name === a ? "1" : name === b ? String(weight) : "0";
        p.style.zIndex = name === b && b !== a ? "1" : ""; // b fades in over a, whichever comes first in the DOM
      });
    };

    // ---- the window link: laid over the held project window with a matrix3d, live mode only. Both overlays go by
    // the picture's progress, which trails the scroll's, so that they sit on the windows actually drawn.
    const link = win.current;
    const linkTag = winTag.current;
    let toMatrix: Math3d["quadMatrix3d"] | null = null;
    let growQuad: Math3d["growQuad"] | null = null;
    const quad = new Float32Array(8);
    let shown = false;
    const hideWindow = () => {
      if (!shown || !link) return;
      shown = false;
      link.style.visibility = "";
      if (linkTag) linkTag.style.visibility = "";
    };
    const placeWindow = (v: number, anchor: AnchorFn) => {
      const project = projects.find((x) => v >= BEATS[x.slug as BeatId] && v <= BEATS[`${x.slug}.hold` as BeatId]);
      if (!project || !link || !toMatrix || !quadOf(`win.${project.slug}`, anchor, quad)) return hideWindow();
      const m = toMatrix(link.offsetWidth, link.offsetHeight, quad);
      if (!m) return hideWindow();
      if (link.getAttribute("href") !== project.href) link.href = project.href;
      link.style.transform = `matrix3d(${m.join(",")})`;
      if (linkTag) linkTag.style.transform = `translate(${quad[0]}px, ${quad[1]}px)`; // its chip on the window's top-left corner
      if (!shown) {
        link.style.visibility = "visible";
        if (linkTag) linkTag.style.visibility = "visible";
      }
      shown = true;
    };

    // ---- the scatter: from bang through its hold (live mode only), one real link over each of the four windows,
    // to that project's section. Hover or focus lights a window: its ring settles on its edge and its name chip
    // rises, both tweened by anime.js on transform and opacity. Hidden (and out of the tab order) the rest of the time.
    // On a touch screen there is no hover: a tap goes straight to the section, every chip shows for as long as the
    // scatter does (CSS), and a link is never smaller than --hit, grown about its window's centre.
    const layer = scatter.current;
    const coarse = typeof matchMedia === "function" ? matchMedia("(pointer: coarse)") : null;
    const hits = Array.from(layer.querySelectorAll<HTMLAnchorElement>("[data-scatter-link]"));
    const tags = Array.from(layer.querySelectorAll<HTMLElement>("[data-scatter-tag]"));
    let waapi: Waapi | null = null;
    // the links' own box and the smallest target, read once per layout rather than every frame (forgotten on resize
    // and mode changes, and read again the next time the scatter shows)
    let size: { w: number; h: number; min: number } | null = null;
    const forget = () => (size = null);
    window.addEventListener("resize", forget, { passive: true });
    let scattered = false;
    let hot = -1;
    const heat = (i: number) => {
      if (i === hot) return;
      const css = getComputedStyle(el);
      const fx = { duration: parseFloat(css.getPropertyValue("--dur-software-l")) || 0, ease: css.getPropertyValue("--ease-software-ui").trim() };
      const tween = (k: number, on: boolean) => {
        if (k < 0) return;
        const to = (part: HTMLElement, rest: string) => {
          const end = { opacity: on ? "1" : "0", transform: on ? "none" : rest };
          if (waapi) waapi.animate(part, { ...fx, ...end });
          else Object.assign(part.style, end); // anime.js not loaded (yet): the same end state, untweened
        };
        if (!coarse?.matches) to(tags[k].firstElementChild as HTMLElement, `translateY(${css.getPropertyValue("--laptop-chip-lift").trim()})`);
        to(hits[k].firstElementChild as HTMLElement, `scale(${css.getPropertyValue("--laptop-plate-rest").trim()})`);
      };
      tween(hot, false);
      tween(i, true);
      hot = i;
    };
    const hideScatter = () => {
      if (!scattered) return;
      scattered = false;
      heat(-1);
      layer.hidden = true;
    };
    const placeScatter = (v: number, anchor: AnchorFn) => {
      if (v < BEATS.bang - BEAT_SLACK || v > BEATS["bang.hold"] || !toMatrix) return hideScatter();
      if (!scattered) layer.hidden = false; // shown before measuring: a hidden link has no size
      size ??= { w: hits[0].offsetWidth, h: hits[0].offsetHeight, min: px(getComputedStyle(el).getPropertyValue("--hit").trim()) };
      const { w, h, min } = size;
      const gap = min / 4; // a little air at the screen's edge
      for (let i = 0; i < hits.length; i++) {
        const on = quadOf(`win.${hits[i].dataset.scatterLink!}`, anchor, quad);
        // the chip sits on the window's top-left corner, kept whole on screen (a narrow phone's windows hug the edge)
        if (on) tags[i].style.transform = `translate(${Math.max(gap, Math.min(quad[0], (layer.clientWidth || Infinity) - tags[i].offsetWidth - gap))}px, ${quad[1]}px)`;
        if (on) growQuad?.(quad, min);
        const m = on ? toMatrix(w, h, quad) : null;
        hits[i].style.visibility = m ? "" : "hidden";
        tags[i].style.visibility = m ? "" : "hidden";
        if (m) hits[i].style.transform = `matrix3d(${m.join(",")})`;
      }
      scattered = true;
    };
    // ---- the contact shadow: a soft ellipse laid on the floor under the base with a matrix3d, live mode only (the
    // stills carry their own reflection). Without it the laptop floats on the bright ground.
    const shadow = contact.current;
    let grounded = false;
    const placeShadow = (anchor: AnchorFn) => {
      const m = shadow && toMatrix && quadOf("floor", anchor, quad) ? toMatrix(shadow.offsetWidth, shadow.offsetHeight, quad) : null;
      if (!shadow || !m) {
        if (grounded && shadow) shadow.style.visibility = "";
        grounded = false;
        return;
      }
      shadow.style.transform = `matrix3d(${m.join(",")})`;
      if (!grounded) shadow.style.visibility = "visible";
      grounded = true;
    };

    // ---- the framing: written only when it changes (at rest and through most of the show it does not)
    let framed = "";
    const frame = (v: number) => {
      const f = framing(v);
      const key = `${f.in}|${f.out}`;
      if (key === framed) return;
      framed = key;
      el.style.setProperty("--laptop-in", String(f.in));
      el.style.setProperty("--laptop-out", String(f.out));
    };

    let last: { v: number; anchor: AnchorFn } | null = null;
    const place = (v: number, anchor: AnchorFn) => {
      placeWindow(v, anchor);
      placeScatter(v, anchor);
      placeShadow(anchor);
    };
    const onHover = (e: Event) => {
      if ((e as PointerEvent).pointerType === "touch") return; // a tap is a click, not a hover: nothing moves under the finger
      const i = hits.indexOf(e.currentTarget as HTMLAnchorElement);
      heat(e.type === "pointerenter" || e.type === "focus" ? i : hot === i ? -1 : hot);
    };
    const hoverEvents = ["pointerenter", "pointerleave", "focus", "blur"] as const;
    hits.forEach((a) => hoverEvents.forEach((t) => a.addEventListener(t, onHover)));

    // Tabbing into a card that is not docked: the browser's own scroll-into-view stops wherever the link first shows,
    // mid-step, with the card faded. Land the step as its anchor would, text just docked (the dock line is the
    // anchors' scroll-margin-top). An instant jump, as focus scrolling is; never in flow, and never for a card already docked.
    const onFocus = (e: FocusEvent) => {
      const step = (e.target as Element).closest<HTMLElement>("[data-step]");
      const dock = step?.lastElementChild;
      if (!step || !dock || readLayout(pin) === "flow") return;
      const line = parseFloat(getComputedStyle(pin.querySelector("[data-step][id]") ?? step).scrollMarginTop); // not every step has an id
      const top = step.getBoundingClientRect().top;
      const docked = top <= line + 1 && Math.abs(dock.getBoundingClientRect().top - line) < 1;
      if (!docked) window.scrollTo({ top: window.scrollY + top - line, behavior: "instant" });
    };
    pin.addEventListener("focusin", onFocus);

    const unmount = mountStage({
      pin,
      stage: box,
      canvas: canvas.current,
      onMode: (mode) => {
        el.dataset.mode = mode;
        forget();
        if (mode === "live" && !toMatrix) {
          import("@/paper-gl/math3d")
            .then((m) => {
              toMatrix = m.quadMatrix3d;
              growQuad = m.growQuad;
              if (last) place(last.v, last.anchor); // the page may be at rest: place over the frame already drawn
            })
            .catch(() => {});
          import("animejs/waapi").then((m) => (waapi = m.waapi)).catch(() => {}); // without it the chips just show, untweened
        }
        if (mode !== "live") {
          hideWindow();
          hideScatter();
        }
      },
      onStills,
      onProgress: (p, step, anchor, picture) => {
        light(keyOf(step));
        if (fill.current) fill.current.style.transform = `scaleX(${p})`;
        last = { v: picture, anchor };
        frame(picture);
        place(picture, anchor);
      },
    });
    return () => {
      hits.forEach((a) => hoverEvents.forEach((t) => a.removeEventListener(t, onHover)));
      pin.removeEventListener("focusin", onFocus);
      window.removeEventListener("resize", forget);
      unmount();
    };
  }, []);

  return (
    <div ref={root} className={s.stage} data-laptop-stage data-mode="poster">
      <picture className={s.poster}>
        <source media="(aspect-ratio < 8/7)" srcSet="/laptop/tall/shut.webp" width={810} height={1440} />
        {/* camelCase: the App Router renders with Next's bundled React, which knows fetchPriority (only the tests' React 18.3 warns) */}
        <img src="/laptop/wide/shut.webp" width={1440} height={810} alt="" fetchPriority="high" />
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

      {/* the floor under the laptop: its contact shadow, under the canvas and framed with it */}
      <span className={s.floor} aria-hidden="true">
        <span ref={contact} className={s.contact} />
      </span>

      <canvas ref={canvas} className={s.canvas} aria-hidden="true" />
      <p className="sr-only">{DESCRIPTION}</p>

      {/* a pointer shortcut over the held window; the card's own link is the one in the accessibility tree */}
      {/* it carries a real href from the start (crawlable); it is hidden, so not clickable, until a window is held */}
      <a ref={win} className={s.window} href={projects[0].href} data-window-link target="_blank" rel="noreferrer" aria-hidden="true" tabIndex={-1}>
        <span className={s.plate} />
      </a>
      <span ref={winTag} className={`${s.tag} ${s.windowTag}`} aria-hidden="true">
        <span className={s.chip}>Live demo ↗</span>
      </span>

      {/* the scattered windows as links to their sections; live mode only, and only while the scatter is on show */}
      <div ref={scatter} className={s.scatter} data-scatter hidden>
        {projects.map((project) => (
          <a key={project.slug} className={s.hit} href={`/#${project.slug}`} data-scatter-link={project.slug} aria-label={`Go to ${project.name}`}>
            <span className={s.plate} />
          </a>
        ))}
        {projects.map((project) => (
          <span key={project.slug} className={s.tag} data-scatter-tag aria-hidden="true">
            <span className={s.chip} style={{ fontFamily: `var(--f-${project.slug})` }}>
              {project.name}
            </span>
            <span className={s.ghost} style={{ fontFamily: `var(--f-${project.slug})` }}>
              {project.name}
            </span>
          </span>
        ))}
      </div>

      <nav className={s.bar} aria-label="On this page">
        <ol ref={keys} className={s.keys}>
          <li>
            <a className={`${s.key} ${s.esc}`} href="/#top" aria-label="esc top, back to top">
              esc <span className={s.sub}>top</span>
            </a>
          </li>
          {projects.map((project, i) => (
            <li key={project.slug}>
              <a className={s.key} href={`/#${project.slug}`}>
                <span className={s.no}>{String(i + 1).padStart(2, "0")}</span> <span className={s.name}>{project.name}</span>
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
    </div>
  );
}
