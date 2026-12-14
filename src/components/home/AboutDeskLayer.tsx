"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { contacts, education, experience, owner, projects, skills } from "@/config/portfolio";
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

/* ---------------------------------------------------------------- the person at the desk */

/** The swivel's frames (00 = from behind at the monitor, 12 = facing the viewer), rendered from the same camera as desk.webp. */
const LAST = 12;
const frameSrc = (i: number, small: boolean) => `/laptop/me/swivel-${small ? "960-" : ""}${String(i).padStart(2, "0")}.webp`;

/** Which frame shows at time t (0 to 1) of the turn to the front: a slow start, then an overshoot past the last frame that settles back. */
export function swivelFrame(t: number, last = LAST) {
  const x = Math.min(1, Math.max(0, t));
  // an ease-in-out to 7% past the front over the first 80%, then an ease back onto it
  const p = x < 0.8 ? (1.07 * (1 - Math.cos((Math.PI * x) / 0.8))) / 2 : 1 + (0.07 * (1 + Math.cos((Math.PI * (x - 0.8)) / 0.2))) / 2;
  return Math.round(p > 1 ? last * (2 - p) : last * p);
}
/** And on the way back: an even ease-in-out, no overshoot. */
export const backFrame = (t: number, last = LAST) => Math.round(last * (1 - t * t * (3 - 2 * t)));

const email = contacts.find((c) => c.href.startsWith("mailto:"))!;
const [current] = experience;

/** The figure covers the chair and the person in both frame 00 and frame 12, stopping short of the monitor's box. */
const ME = {
  id: "me",
  object: "Me",
  title: "What I am like to work with",
  hit: box(380, 300, 552, 790),
  body: () => (
    <>
      <p className={s.say}>{owner.statement}</p>
      <ul className={s.rows} data-stagger>
        <li>
          I was the sole developer on all four products here.
        </li>
        <li>
          <span>
            I built <Link href="/projects/takar">Takar</Link> to write to the device first and sync later, so a dead connection is a delay, not a stopped
            queue, and a retry never becomes a second order.
          </span>
        </li>
        <li>
          <span>
            In <Link href="/projects/arus">Arus</Link>, owner, editor and viewer roles are enforced in Postgres itself.
          </span>
        </li>
        <li>Every case study lists its limitations, down to what I have not tested yet.</li>
        <li>
          Right now: {current.role} at {current.company}, {current.place}, since {current.period.split(" - ")[0]}.
        </li>
      </ul>
      <p className={s.asks}>
        <a href={email.href} className={s.pop}>
          Email me
        </a>
        <a href="#contact">Other ways to reach me</a>
      </p>
    </>
  ),
};

/** The scene's ambient life, aligned to the picture; decorative, so hidden from assistive tech. */
function Ambient({ open, canvas }: { open: string | null; canvas: Ref<HTMLCanvasElement> }) {
  const stars = [
    [8, 42], [14, 64], [20, 30], [24, 80], [30, 56], [36, 90], [42, 68], [50, 84], [58, 62],
    [66, 92], [72, 72], [80, 60], [86, 80], [18, 50], [46, 52], [90, 66],
  ];
  return (
    <div className={s.ambient} aria-hidden="true">
      <canvas ref={canvas} className={s.swivel} />
      <div className={s.glass} style={box(821, 82, 1101, 362)}>
        <div className={s.stars}>
          {stars.map(([x, y], i) => (
            <i key={i} style={{ left: `${x}%`, top: `${y}%`, "--i": i } as CSSProperties} />
          ))}
        </div>
        <i className={s.comet} />
        <i className={s.glint} />
      </div>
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

type Frame = ImageBitmap | HTMLImageElement;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

export default function AboutDeskLayer() {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const figure = useRef<HTMLButtonElement>(null);
  const waapi = useRef<Waapi | null>(null);
  const frames = useRef<(Frame | undefined)[]>([]);
  const small = useRef(false);
  const turning = useRef(false);
  const raf = useRef(0);
  const [open, setOpen] = useState<string | null>(null);
  const [front, setFront] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const spot = open === ME.id ? ME : SPOTS.find((x) => x.id === open);

  /** Fetches and decodes one frame off the main thread where the browser can; a failure leaves desk.webp showing. */
  const load = async (i: number) => {
    if (frames.current[i]) return frames.current[i];
    const img = new Image();
    img.src = frameSrc(i, small.current);
    await img.decode();
    return (frames.current[i] = typeof createImageBitmap === "function" ? await createImageBitmap(img) : img);
  };
  const draw = (i: number) => {
    const f = frames.current[i];
    const c = canvas.current;
    if (!f || !c) return;
    if (c.width !== f.width) [c.width, c.height] = [f.width, f.height];
    c.getContext("2d")?.drawImage(f, 0, 0);
    c.setAttribute("data-shown", "");
  };
  /** Plays frames on rAF, drawing only when the frame changes. */
  const play = (duration: number, at: (t: number) => number) =>
    new Promise<void>((done) => {
      const t0 = performance.now();
      let shown = -1;
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / duration);
        const i = at(t);
        if (i !== shown) draw((shown = i));
        if (t < 1) raf.current = requestAnimationFrame(tick);
        else done();
      };
      raf.current = requestAnimationFrame(tick);
    });
  /** Frames not all in yet, or motion reduced: go straight to one frame (fading it in over desk.webp where motion is allowed). */
  const jump = async (i: number) => {
    canvas.current?.removeAttribute("data-shown");
    try {
      await load(i);
      if (!reduced()) await nextFrame();
      draw(i);
      return true;
    } catch {
      return false; // no frame: desk.webp stays, which is the back view
    }
  };
  const turn = async (toFront: boolean) => {
    if (turning.current) return;
    turning.current = true;
    if (!toFront) {
      setOpen(null);
      figure.current?.focus();
    }
    // on a phone the picture is in the flow: bring it on screen so the turn is seen
    canvas.current?.scrollIntoView?.({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
    const all = frames.current.filter(Boolean).length === LAST + 1;
    const duration = parseFloat(getComputedStyle(root.current!).getPropertyValue("--about-swivel")) || 0;
    let ok = true;
    if (all && duration && !reduced()) await play(toFront ? duration : duration * 0.75, toFront ? swivelFrame : backFrame);
    else ok = await jump(toFront ? LAST : 0);
    turning.current = false;
    if (!ok) return; // the frames did not load: say nothing turned
    setFront(toFront);
    if (toFront) setOpen(ME.id);
  };

  // the swivel's frames: the resting one first, then the front one (what a quick click needs), then the rest when idle
  useEffect(() => {
    let live = true;
    const c = canvas.current!;
    small.current = c.parentElement!.clientWidth * devicePixelRatio <= 960;
    const idle = () => new Promise((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(r) : setTimeout(r)));
    (async () => {
      try {
        await load(0);
        if (live && !turning.current && !c.hasAttribute("data-shown")) draw(0);
        for (const i of [LAST, ...Array.from({ length: LAST - 1 }, (_, k) => k + 1)]) {
          await idle();
          if (!live) return;
          await load(i);
        }
      } catch {
        // missing or undecodable frames: the button still works through jump()
      }
    })();
    const held = frames.current;
    return () => {
      live = false;
      cancelAnimationFrame(raf.current);
      for (const f of held) if (f && "close" in f) f.close();
      held.length = 0;
    };
  }, []);

  // the panel slot, the motion library (preloaded so the first panel already tweens), and the scene's life
  useEffect(() => {
    setSlot(document.getElementById("about-panel"));
    const reduce = reduced();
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
    if (!w || reduced()) return;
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
    if (open === ME.id) return void turn(false);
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
      <Ambient open={open} canvas={canvas} />
      <div className={s.figure} style={ME.hit}>
        <button
          ref={figure}
          type="button"
          className={s.spot}
          data-front={front || undefined}
          aria-expanded={open === ME.id}
          aria-controls={open === ME.id ? "about-desk-panel" : undefined}
          onClick={() => turn(!front)}
        >
          <span className={s.chip}>{front ? "Turn the chair back" : "Meet the person at the desk"}</span>
        </button>
      </div>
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
                  {spot === ME ? "Turn back" : "Close"}
                </button>
              </div>
              {spot.body()}
            </div>
          ) : (
            <p className={s.hint}>Everything marked on the desk opens, the person in the chair too: pick one.</p>
          ),
          slot,
        )}
    </div>
  );
}
