"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { education, experience, owner, projects, skills } from "@/config/portfolio";
import s from "./AboutDesk.module.css";

type Waapi = typeof import("animejs/waapi").waapi;

/** A box in the picture's own pixels (1440 x 810), measured on desk.webp, as percent custom properties. */
const box = (x0: number, y0: number, x1: number, y1: number) =>
  ({
    "--x": `${(x0 / 1440) * 100}%`,
    "--y": `${(y0 / 810) * 100}%`,
    "--w": `${((x1 - x0) / 1440) * 100}%`,
    "--h": `${((y1 - y0) / 810) * 100}%`,
  }) as CSSProperties;

const byName = (slug: string) => projects.find((p) => p.slug === slug)!;

/** One fact per product, taken as written from config.projects. */
const tracks = [
  { slug: "takar", fact: 1 },
  { slug: "takar", fact: 2 },
  { slug: "arus", fact: 1 },
  { slug: "siteos", fact: 1 },
  { slug: "pixy", fact: 0 },
].map(({ slug, fact }) => ({ project: byName(slug), fact: byName(slug).facts[fact] }));

type Spot = { id: string; object: string; title: string; hit: CSSProperties; beacon: CSSProperties; body: () => ReactNode };

/** Left to right across the picture, which is also the tab order. */
export const SPOTS: readonly Spot[] = [
  {
    id: "robot",
    object: "Toy robot",
    title: "Toolbox",
    hit: box(168, 422, 272, 669),
    beacon: box(204, 594, 216, 606),
    body: () => (
      <>
        <p>What I build with.</p>
        <ul className={s.tools} data-stagger>
          {skills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      </>
    ),
  },
  {
    id: "frames",
    object: "Frames",
    title: "The work",
    hit: box(258, 16, 658, 112),
    beacon: box(506, 30, 518, 42),
    body: () => (
      <ul className={s.rows} data-stagger>
        {projects.map((p) => (
          <li key={p.slug}>
            <Link href={`/projects/${p.slug}`}>{p.name}</Link>
            <span className={s.soft}>{p.type}</span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    id: "boombox",
    object: "Boombox",
    title: "How I build",
    hit: box(320, 142, 462, 234),
    beacon: box(379, 144, 391, 156),
    body: () => (
      <ol className={s.rows} data-stagger>
        {tracks.map(({ project, fact }, i) => (
          <li key={fact}>
            <span className={s.no}>{String(i + 1).padStart(2, "0")}</span>
            <span>
              {fact}.{" "}
              <Link href={`/projects/${project.slug}`} className={s.soft}>
                {project.name}
              </Link>
            </span>
          </li>
        ))}
      </ol>
    ),
  },
  {
    id: "monitor",
    object: "Monitor",
    title: "Work and study",
    hit: box(556, 322, 730, 500),
    beacon: box(706, 332, 718, 344),
    body: () => (
      <ul className={s.rows} data-stagger>
        {experience.map((job) => (
          <li key={`${job.company}-${job.period}`}>
            <span className={s.no}>{job.period.replace(" - ", " – ")}</span>
            <span>
              <b>{job.role}</b>, {job.company}, <span className={s.soft}>{job.place}</span>
            </span>
          </li>
        ))}
        {education.map((school) => (
          <li key={school.school}>
            <span className={s.no}>Study</span>
            <span>
              <b>{school.program}</b>, {school.school}
            </span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    id: "porthole",
    object: "Porthole",
    title: "Where I am",
    hit: box(778, 40, 1146, 405),
    beacon: box(1106, 90, 1118, 102),
    body: () => (
      <>
        <p className={s.big}>
          {owner.city}, {owner.country}
        </p>
        <p>
          {owner.title}, {owner.subtitle.replace("&", "and")}. <a href="#contact">Get in touch</a>
        </p>
      </>
    ),
  },
];

/** The scene's ambient life, aligned to the picture; decorative, so hidden from assistive tech. */
function Ambient({ open }: { open: string | null }) {
  const stars = [
    [8, 42], [14, 64], [20, 30], [24, 80], [30, 56], [36, 90], [42, 68], [50, 84], [58, 62],
    [66, 92], [72, 72], [80, 60], [86, 80], [18, 50], [46, 52], [90, 66],
  ];
  return (
    <div className={s.ambient} aria-hidden="true">
      <div className={s.glass} style={box(821, 82, 1101, 362)}>
        <div className={s.stars}>
          {stars.map(([x, y], i) => (
            <i key={i} style={{ left: `${x}%`, top: `${y}%`, "--i": i } as CSSProperties} />
          ))}
        </div>
        <i className={s.comet} />
        <i className={s.glint} />
      </div>
      <i className={s.neon} style={box(606, 142, 758, 262)} />
      <div className={s.screen} style={box(562, 324, 725, 465)}>
        <i className={s.sweep} />
      </div>
      <i className={s.caret} style={box(622, 383, 625, 397)} />
      <div className={s.eq} data-hot={open === "boombox" || undefined} style={box(372, 186, 397, 200)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} style={{ "--i": i } as CSSProperties} />
        ))}
      </div>
      <i className={s.speaker} data-hot={open === "boombox" || undefined} style={box(324, 179, 372, 227)} />
      <i className={s.speaker} data-hot={open === "boombox" || undefined} data-pink style={box(396, 179, 444, 227)} />
      <i className={s.eye} style={box(181, 478, 196, 492)} />
      <i className={s.eye} style={box(209, 478, 224, 492)} />
      <i className={s.antenna} style={box(216, 419, 228, 431)} />
      {SPOTS.map((spot) => (
        <i key={spot.id} className={s.beacon} data-hot={open === spot.id || undefined} style={spot.beacon} />
      ))}
    </div>
  );
}

export default function AboutDeskLayer() {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const waapi = useRef<Waapi | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const spot = SPOTS.find((x) => x.id === open);

  // the panel slot, the motion library (preloaded so the first panel already tweens), and the scene's life
  useEffect(() => {
    setSlot(document.getElementById("about-panel"));
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) import("animejs/waapi").then((m) => (waapi.current = m.waapi)).catch(() => {});
    const el = root.current!;
    const frame = el.parentElement!;
    let seen = typeof IntersectionObserver !== "function";
    const live = () => el.toggleAttribute("data-live", seen && !document.hidden);
    const io = typeof IntersectionObserver === "function" ? new IntersectionObserver(([e]) => ((seen = e.isIntersecting), live())) : null;
    io?.observe(frame);
    document.addEventListener("visibilitychange", live);
    live();

    // the desk leans toward a fine pointer, one frame at a time
    const fine = matchMedia("(pointer: fine)").matches && !reduce;
    let raf = 0;
    const lean = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = frame.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        frame.style.transform = `perspective(var(--persp)) rotateX(calc(var(--about-tilt) * ${(-ny * 2).toFixed(3)})) rotateY(calc(var(--about-tilt) * ${(nx * 2).toFixed(3)}))`;
      });
    };
    const rest = () => (cancelAnimationFrame(raf), (frame.style.transform = ""));
    if (fine) {
      frame.addEventListener("pointermove", lean);
      frame.addEventListener("pointerleave", rest);
    }
    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", live);
      frame.removeEventListener("pointermove", lean);
      frame.removeEventListener("pointerleave", rest);
      rest();
    };
  }, []);

  // a panel takes focus as it opens, and rises in unless motion is reduced
  useEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    el.focus();
    const w = waapi.current;
    if (!w || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const css = getComputedStyle(el);
    const duration = parseFloat(css.getPropertyValue("--dur-paper-lift")) || 0;
    const ease = css.getPropertyValue("--ease-paper").trim();
    const rise = css.getPropertyValue("--about-rise").trim();
    const stagger = parseFloat(css.getPropertyValue("--stagger-software")) || 0;
    const out = `calc(-1 * ${rise})`; // the wipe ends outside the box, so the focus ring is never clipped
    w.animate(el, { opacity: [0, 1], transform: [`translateY(${rise})`, "translateY(0)"], clipPath: [`inset(${out} ${out} 100% ${out})`, `inset(${out} ${out} ${out} ${out})`], duration, ease });
    const items = el.querySelectorAll("[data-stagger] > li");
    if (items.length) w.animate(items, { opacity: [0, 1], transform: [`translateY(${rise})`, "translateY(0)"], duration, ease, delay: (_t, i) => duration / 3 + i * stagger });
  }, [open]);

  const close = () => {
    const id = open;
    setOpen(null);
    if (id) root.current?.querySelector<HTMLButtonElement>(`[data-spot="${id}"]`)?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      close();
    }
  };

  return (
    <div ref={root} className={s.layer} data-open={open ?? undefined} onKeyDown={onKey}>
      <Ambient open={open} />
      <ul className={s.spots} aria-label="Things on the desk">
        {SPOTS.map((x) => (
          <li key={x.id} style={x.hit}>
            <button
              type="button"
              className={s.spot}
              data-spot={x.id}
              aria-expanded={open === x.id}
              aria-controls={open === x.id ? "about-desk-panel" : undefined}
              onClick={() => setOpen(open === x.id ? null : x.id)}
            >
              <span className={s.chip}>
                <span className={s.object}>
                  {x.object}
                  <span className={s.sr}>,</span>
                </span>{" "}
                {x.title}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {slot &&
        createPortal(
          spot ? (
            <div
              ref={panel}
              key={spot.id}
              id="about-desk-panel"
              role="dialog"
              aria-labelledby="about-desk-title"
              tabIndex={-1}
              className={s.panel}
              onKeyDown={onKey}
            >
              <div className={s.head}>
                <h3 id="about-desk-title">
                  <span className={s.object}>
                    {spot.object}
                    <span className={s.sr}>,</span>
                  </span>{" "}
                  {spot.title}
                </h3>
                <button type="button" className={s.close} onClick={close}>
                  Close
                </button>
              </div>
              {spot.body()}
            </div>
          ) : (
            <p className={s.hint}>Everything glowing on the desk opens: pick one.</p>
          ),
          slot,
        )}
    </div>
  );
}
