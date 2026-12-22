"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { education, experience, owner, projects, skills } from "@/config/portfolio";
import { CHORD, type ChordEvent } from "@/laptop/film";
import { switchSound, useSound } from "@/sound/SoundKey";
import { Cap, Talk, TALK } from "./AboutTalk";
import s from "./AboutDesk.module.css";

/** A box in the picture's own pixels (1440 x 810), as percent custom properties. */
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

type Spot = { id: string; object: string; title: string; hit: CSSProperties; /** The middle of it across the picture, 0 to 1: where a phone's crop goes to show it. */ at: number; body: () => ReactNode };

const spot = (id: string, object: string, title: string, rect: readonly [number, number, number, number], body: () => ReactNode): Spot => ({
  id,
  object,
  title,
  hit: box(...rect),
  at: (rect[0] + rect[2]) / 2 / 1440,
  body,
});

/** The things to look at, left to right across the picture, which is also the tab order. */
export const SPOTS: readonly Spot[] = [
  spot("nightstand", "Nightstand", "Toolbox", [88, 440, 300, 706], () => (
    <>
      <p>What I build with.</p>
      <ul className={s.tools}>
        {skills.map((skill) => (
          <li key={skill}>{skill}</li>
        ))}
      </ul>
    </>
  )),
  spot("frames", "Frames", "The work", [245, 16, 632, 112], () => (
    <ul className={`${s.rows} ${s.pairs}`}>
      {projects.map((p) => (
        <li key={p.slug}>
          <Link href={`/projects/${p.slug}`}>{p.name}</Link>
          <span className={s.soft}>{p.type}</span>
        </li>
      ))}
    </ul>
  )),
  spot("speaker", "Speaker", "How I build", [331, 183, 457, 231], () => (
    <ul className={`${s.rows} ${s.pairs}`}>
      {tracks.map(({ project, fact }) => (
        <li key={fact}>
          <Link href={`/projects/${project.slug}`}>{project.name}</Link>
          <span>{fact}</span>
        </li>
      ))}
    </ul>
  )),
  // the Lab's own words (src/app/lab/page.tsx)
  spot("screens", "Screens", "How this page is made", [580, 302, 860, 495], () => (
    <ul className={s.rows}>
      <li>The laptop began in Blender, and scripts rebuilt most of its parts: 273 primitives, merged into 10 draw calls.</li>
      <li>Its light is a baked studio panorama and one lamp, whose shadows are real.</li>
      <li>It is drawn in raw WebGL2, with no 3D library.</li>
      <li>
        <Link href="/lab">See it taken apart in the Lab</Link>
      </li>
    </ul>
  )),
  spot("window", "Window", "Where I am", [806, 62, 1160, 404], () => (
    <>
      <p className={s.big}>
        {owner.city}, {owner.country}
      </p>
      <p>It is {new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })} here now (UTC+7).</p>
      <p className={s.ways}>
        <a className={s.way} href="#contact">
          Get in touch
        </a>
      </p>
    </>
  )),
  spot("certificates", "Certificates", "Work and study", [1245, 132, 1428, 312], () => (
    <ul className={s.rows}>
      {experience.map((job) => (
        <li key={`${job.company}-${job.period}`}>
          <span className={s.no}>{job.period.replace(" - ", " \u2013 ")}</span>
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
  )),
];

/* ---------------------------------------------------------------- the person at the desk */

/** The swivel's frames (00 = from behind at the monitor, which is also the film's last print; 12 = facing the viewer). */
const LAST = 12;
/** The render these frames and films came from: bump it with every new one, or browsers keep showing the cached old one. */
const RENDER = 16;
const frameSrc = (i: number, small: boolean) => `/laptop/me/swivel-${small ? "960-" : ""}${String(i).padStart(2, "0")}.webp?v=${RENDER}`;
/** The desk at work, whose first frame is swivel frame 00; and "front", the chair turned to the visitor. */
const loopSrc = (small: boolean, name = "loop") => `/laptop/me/${name}${small ? "-960" : ""}.mp4?v=${RENDER}`;

/** Which frame shows at time t (0 to 1) of the turn to the front: a slow start, then an overshoot past the last frame that settles back. */
export function swivelFrame(t: number, last = LAST) {
  const x = Math.min(1, Math.max(0, t));
  // an ease-in-out to 7% past the front over the first 80%, then an ease back onto it
  const p = x < 0.8 ? (1.07 * (1 - Math.cos((Math.PI * x) / 0.8))) / 2 : 1 + (0.07 * (1 + Math.cos((Math.PI * (x - 0.8)) / 0.2))) / 2;
  return Math.round(p > 1 ? last * (2 - p) : last * p);
}
/** And on the way back: an even ease-in-out, no overshoot. */
export const backFrame = (t: number, last = LAST) => Math.round(last * (1 - t * t * (3 - 2 * t)));

/** The figure covers the chair and the person in both frame 00 and frame 12, stopping short of the monitor's box. */
const ME = box(380, 300, 552, 790);

/** The black guitar over the screens: a strum in the harmony of the moment. */
const GUITAR = box(604, 118, 694, 304);

/** The pedals under the desk: the page's sound, on or off. */
const PEDALS = box(694, 684, 900, 764);

/** The lamp, its arm beside their head either way. Switched off, a see-through picture of the dark goes over the room: one for each pose. */
const LAMP = box(328, 300, 446, 486);
const lampSrc = (pose: "back" | "front") => `/laptop/night-lamp-${pose}.webp?v=${RENDER}`;

/** Seen this visit: the things looked at so far, kept for the tab's session. */
const SEEN = "about-inspected";
const readSeen = (): string[] => {
  try {
    const ids = JSON.parse(sessionStorage.getItem(SEEN) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => SPOTS.some((x) => x.id === id)) : [];
  } catch {
    return [];
  }
};

type Frame = ImageBitmap | HTMLImageElement;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const ms = (el: Element, token: string) => parseFloat(getComputedStyle(el).getPropertyValue(token)) || 0;

/** `here`: the scene is on show (the film's print does not stand in for it any more). */
export default function AboutDeskLayer({ here = true }: { here?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const facing = useRef<HTMLVideoElement>(null); // the second film: the chair turned to the visitor, the esc key turning over the palm
  const talkBox = useRef<HTMLDivElement>(null);
  const away = useRef(false); // turning, or facing the visitor: the work film is hidden then
  const settled = useRef(false); // facing the visitor and still: the second film plays
  const frames = useRef<(Frame | undefined)[]>([]);
  const small = useRef(false);
  const turning = useRef(false);
  const wanted = useRef(false); // facing the visitor, as the talk stands: a goodbye said during the turn sends them straight back
  const raf = useRef(0);
  const live = useRef({ here, seen: false, stopped: false });
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [near, setNear] = useState(false); // at least half of the scene, or of the screen, is the scene
  const [front, setFront] = useState(false);
  const [paused, setPaused] = useState(false);
  const [noticed, setNoticed] = useState(false); // the "!" over their head
  const [at, setAt] = useState<string | null>(null); // the line of the talk; none until they have turned round once
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const [look, setLook] = useState<string | null>(null); // the thing in the room that is being looked at, in the talk's place
  const [seen, setSeen] = useState<string[]>([]);
  const [lit, setLit] = useState(true); // the lamp
  const loud = useSound();
  const strums = useRef(0);
  const amp = useRef<Promise<void>>();
  const [dark, setDark] = useState(false); // the pictures of the dark, fetched as a hand comes to the lamp
  const byHand = useRef<"box" | HTMLElement | null>(null); // where focus goes after what the visitor just did; nothing they did not do moves it
  const opener = useRef<HTMLElement | null>(null);
  const drag = useRef<{ x: number; dx: number; from: number; span: number; moved: boolean } | null>(null);
  const dragged = useRef(false); // a drag just ended on the figure: the click it leaves behind is not a press
  const thing = SPOTS.find((x) => x.id === look);

  /** While the desk is on show one film plays: the work loop with the chair at the desk, the other with it turned to the visitor. */
  const sync = () => {
    const on = live.current.here && live.current.seen && !live.current.stopped && !document.hidden;
    root.current?.toggleAttribute("data-live", on);
    for (const [v, mine] of [
      [video.current, !away.current],
      [facing.current, settled.current],
    ] as const) {
      if (!v || !v.getAttribute("src")) continue; // reduced motion: no film at all
      v.toggleAttribute("data-shown", mine && live.current.here && v.readyState >= 2);
      if (on && mine) v.play()?.catch(() => {});
      else if (!v.paused) v.pause();
    }
  };
  /** Fetches and decodes one frame off the main thread where the browser can; a failure leaves the still picture showing. */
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
  /** A position between frames (0 to LAST): the nearer-back frame, then the next laid over it by the fraction, so 17-degree steps read as a turn. */
  const drawAt = (p: number) => {
    const i = Math.min(LAST, Math.floor(p));
    draw(i);
    const next = frames.current[i + 1];
    const ctx = canvas.current?.getContext("2d");
    if (p - i < 0.02 || !next || !ctx) return;
    ctx.globalAlpha = p - i;
    ctx.drawImage(next, 0, 0);
    ctx.globalAlpha = 1;
  };
  const allFrames = () => frames.current.filter(Boolean).length === LAST + 1;
  /** The chair has come to rest at the back or the front: the films and the talk follow. */
  const rest = (toFront: boolean) => {
    turning.current = false;
    away.current = settled.current = toFront;
    sync();
    setFront(toFront);
    if (wanted.current !== toFront) return void turn(wanted.current);
    setAt((line) => (!toFront ? "bye" : line === null ? "hello" : line === "bye" ? "more" : line));
  };
  /** Starts a turn: the film fades out over the resting frame (see .loop), each film rewinds to its resting frame. The lamp goes back on: the turn has no pictures in the dark. */
  const leave = () => {
    setLit(true);
    turning.current = true;
    away.current = true;
    settled.current = false;
    sync();
    for (const v of [video.current, facing.current]) if (v?.readyState) v.currentTime = 0;
  };

  /* turning the chair by hand: a sideways drag on the figure scrubs the frames; vertical moves stay the page's (touch-action: pan-y) */
  const grab = (e: ReactPointerEvent<HTMLButtonElement>) => {
    dragged.current = false;
    if (turning.current || !e.isPrimary || e.button !== 0 || !allFrames()) return;
    const share = parseFloat(getComputedStyle(root.current!).getPropertyValue("--about-drag-turn")) || 0.4;
    drag.current = { x: e.clientX, dx: 0, from: front ? LAST : 0, span: root.current!.getBoundingClientRect().width * share, moved: false };
  };
  const scrub = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!e.buttons) return drop(); // let go outside the figure, before it was a drag: nobody told us
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) < 8) return;
      d.moved = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      leave();
    }
    drawAt(Math.min(LAST, Math.max(0, d.from + (dx / d.span) * LAST)));
    d.dx = dx;
  };
  const drop = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    dragged.current = true;
    const from = Math.min(LAST, Math.max(0, d.from + (d.dx / d.span) * LAST));
    const to = from >= LAST / 2 ? LAST : 0;
    const duration = reduced() ? 0 : ms(root.current!, "--dur-pop") * (Math.abs(to - from) / (LAST / 2));
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = duration ? Math.min(1, (now - t0) / duration) : 1;
      drawAt(from + (to - from) * (1 - (1 - t) ** 3)); // eased out onto the nearer end
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else rest((wanted.current = to === LAST));
    };
    raf.current = requestAnimationFrame(tick);
  };
  /** Plays frames on rAF, drawing only when the frame changes. */
  const play = (duration: number, frameAt: (t: number) => number) =>
    new Promise<void>((done) => {
      const t0 = performance.now();
      let shown = -1;
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / duration);
        const i = frameAt(t);
        if (i !== shown) draw((shown = i));
        if (t < 1) raf.current = requestAnimationFrame(tick);
        else done();
      };
      raf.current = requestAnimationFrame(tick);
    });
  /** Frames not all in yet, or motion reduced or paused: go straight to one frame (fading it in where motion is allowed). */
  const jump = async (i: number) => {
    canvas.current?.removeAttribute("data-shown");
    try {
      await load(i);
      if (!reduced()) await nextFrame();
      draw(i);
      return true;
    } catch {
      return false; // no frame: the still picture stays, which is the back view
    }
  };
  /** Turns the chair. Without the frames they stay as they are, and talk all the same. */
  const turn = async (toFront: boolean) => {
    wanted.current = toFront;
    if (turning.current || toFront === settled.current) return;
    leave();
    const duration = ms(root.current!, "--about-swivel");
    let ok = true;
    if (allFrames() && duration && !live.current.stopped && !reduced()) await play(toFront ? duration : duration * 0.75, toFront ? swivelFrame : backFrame);
    else ok = await jump(toFront ? LAST : 0);
    if (!turning.current) return; // the film took the scene back meanwhile
    if (ok) return rest(toFront);
    turning.current = false;
    away.current = settled.current = !toFront;
    sync();
    setAt((line) => line ?? "hello");
  };

  // the swivel's frames: the resting one first, then the front one (what a quick click needs), then the rest when idle
  useEffect(() => {
    let on = true;
    const c = canvas.current!;
    small.current = c.parentElement!.clientWidth * devicePixelRatio <= 960;
    const idle = () => new Promise((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(r) : setTimeout(r)));
    (async () => {
      try {
        await load(0);
        if (on && !turning.current && !c.hasAttribute("data-shown")) draw(0);
        for (const i of [LAST, ...(reduced() ? [] : Array.from({ length: LAST - 1 }, (_, k) => k + 1))]) {
          await idle();
          if (!on) return;
          await load(i);
        }
      } catch {
        // missing or undecodable frames: the button still works through jump()
      }
    })();
    const held = frames.current;
    return () => {
      on = false;
      cancelAnimationFrame(raf.current);
      for (const f of held) if (f && "close" in f) f.close();
      held.length = 0;
    };
  }, []);

  // the slot for the talk, the films, and what is on the screen
  useEffect(() => {
    setSlot(document.getElementById("about-panel"));
    setSeen(readSeen());
    const films = [video.current!, facing.current!];
    films.forEach((film, i) => {
      if (!reduced()) film.src = loopSrc(small.current, i ? "front" : "loop");
      film.addEventListener("loadeddata", sync);
    });
    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            ([e]) => {
              live.current.seen = e.isIntersecting;
              setNear(e.intersectionRatio >= 0.5 || e.intersectionRect.height >= window.innerHeight / 2);
              sync();
            },
            { threshold: [0, 0.25, 0.5, 0.75] },
          )
        : null;
    if (io) io.observe(root.current!.parentElement!);
    else (setNear(true), (live.current.seen = true));
    document.addEventListener("visibilitychange", sync);
    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      for (const film of films) film.removeEventListener("loadeddata", sync);
    };
  }, []);

  // back in the film the print shows the desk from behind: the section fades out over it (About.module.css), and only then
  // does the scene go back to that frame, unseen, and wait. Who comes back sooner finds everything as it was
  useEffect(() => {
    live.current.here = here;
    sync();
    if (here) return;
    const unseen = setTimeout(() => {
      cancelAnimationFrame(raf.current);
      turning.current = away.current = settled.current = wanted.current = false;
      drag.current = null;
      for (const v of [video.current, facing.current]) if (v?.readyState) v.currentTime = 0;
      setFront(false);
      setLook(null);
      setAt((line) => (line === "bye" ? line : null)); // the box comes with the turn, the next time too
      setLit(true);
      draw(0);
    }, ms(root.current!, "--about-leave"));
    return () => clearTimeout(unseen);
  }, [here]);

  // they notice the visitor: a moment at the desk, "!", and round they come. Not after they have been let go back to work
  const greet = here && near && !front && at !== "bye";
  useEffect(() => {
    if (!greet) return;
    const calm = reduced() || live.current.stopped;
    let gone = false;
    setNoticed(!calm);
    const wait = setTimeout(
      async () => {
        for (let i = 0; !calm && !allFrames() && i < 30 && !gone; i++) await new Promise((r) => setTimeout(r, 100)); // the turn's frames, up to 3 s
        if (gone) return;
        setNoticed(false);
        setAt((line) => line ?? "hello"); // hello comes with the turn, not after it
        void turn(true);
      },
      calm ? 0 : ms(root.current!, "--about-hold"),
    );
    return () => {
      gone = true;
      clearTimeout(wait);
      setNoticed(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- turn() reads refs only, so the one of this render will do
  }, [greet]);

  // each thing looked at counts once a visit
  useEffect(() => {
    if (!look) return;
    setSeen((ids) => {
      if (ids.includes(look)) return ids;
      const next = [...ids, look];
      try {
        sessionStorage.setItem(SEEN, JSON.stringify(next));
      } catch {
        // storage blocked: the count lasts as long as the page
      }
      return next;
    });
  }, [look]);

  // the visitor said or picked something: focus goes to what came of it, and the page follows only if that is off the screen
  useEffect(() => {
    const to = byHand.current;
    byHand.current = null;
    if (!to) return;
    const el = to === "box" ? talkBox.current : to;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView?.({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
  }, [at, look, asked]); // asked: the answer can be the line that stands there already

  // the title's line makes way for the talk where the two share a column (About.module.css)
  useEffect(() => {
    document.getElementById("about")?.toggleAttribute("data-talking", at !== null);
  }, [at]);

  /** The visitor says something: line `to` is the answer. `key` is the reply's number, which also sounds. */
  const say = (to: string, key: number) => {
    if (key) window.dispatchEvent(new CustomEvent(CHORD, { detail: { n: key } }) satisfies ChordEvent);
    byHand.current = "box";
    setLook(null);
    setAsked((was) => new Set(was).add(to));
    setAt(to);
    void turn(to !== "bye");
  };
  /** Two chords in turn. The first touch switches the amplifier on, too, and one made meanwhile waits for it. */
  const strum = async () => {
    if (!loud) amp.current = switchSound();
    await amp.current;
    window.dispatchEvent(new CustomEvent(CHORD, { detail: { n: (strums.current++ % 2) + 1 } }) satisfies ChordEvent);
  };
  const switchLamp = () => {
    if (turning.current) return;
    setDark(true);
    setLit(!lit);
    // on a phone the switch is in the list, a screen below the room: go and see
    const scene = root.current!;
    if (scene.getBoundingClientRect().bottom < window.innerHeight / 4) scene.scrollIntoView?.({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
  };
  const inspect = (id: string, from: HTMLElement | null) => {
    byHand.current = "box";
    opener.current = from;
    setLook(id);
  };
  const close = () => {
    byHand.current = opener.current ?? "box";
    setLook(null);
  };
  /** The keys of the talk: a reply's number, 0 for the first questions, Escape to close or to say goodbye. */
  const press = (key: string) => {
    if (look) return key === "Escape" ? close() : undefined;
    if (key === "Escape") return say("bye", 0);
    if (key === "0") return say("more", 0);
    const reply = TALK[at!].ask[Number(key) - 1];
    if (reply) say(reply[1], Number(key));
  };
  // while the scene is on the screen, or the section is and has the focus, the talk's keys are its own: the film's
  // (LaptopStage) and the footer's esc listen one step further out. After the goodbye only "1 Say hi" is left
  useEffect(() => {
    if (!here || (look === null && at === null)) return;
    const keys = look === null && at === "bye" ? /^1$/ : /^([0-4]|Escape)$/;
    const onKey = (e: KeyboardEvent) => {
      if (!keys.test(e.key) || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const from = e.target as HTMLElement;
      const about = from.closest?.("#about")?.getBoundingClientRect(); // the focus stays in it as the page scrolls on
      const middle = window.innerHeight / 2;
      if ((!near && !(about && about.top < middle && about.bottom > middle)) || from.closest?.("input, textarea, select, [contenteditable]")) return;
      e.stopPropagation();
      if (!e.repeat) press(e.key);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  return (
    <div ref={root} className={s.layer} style={{ "--look": thing?.at } as CSSProperties}>
      {/* the picture's own box: on a phone it is larger than the scene and moves with the crop */}
      <div className={s.pictures}>
        <canvas ref={canvas} className={s.swivel} aria-hidden="true" />
        <video ref={video} className={s.loop} muted loop playsInline preload="none" tabIndex={-1} aria-hidden="true" />
        <video ref={facing} className={s.loop} muted loop playsInline preload="none" tabIndex={-1} aria-hidden="true" />
        {dark &&
          (["back", "front"] as const).map((pose) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={pose} className={s.dark} src={lampSrc(pose)} alt="" data-shown={(!lit && front === (pose === "front")) || undefined} />
          ))}
        {noticed && (
          <i className={s.notice} aria-hidden="true">
            !
          </i>
        )}
        <div className={s.figure} style={ME} data-front={front || undefined}>
          {/* one name and one meaning, whichever way they face: they turn round by themselves, and a press on "Talk" must not
              arrive as a goodbye. Bye, Escape and the drag send them back */}
          <button
            type="button"
            className={s.spot}
            onClick={() => (dragged.current ? void (dragged.current = false) : say(at === null || at === "hello" ? "hello" : "more", 0))}
            onPointerDown={grab}
            onPointerMove={scrub}
            onPointerUp={drop}
            onPointerCancel={drop}
          >
            <span className={s.label}>Talk to Fariz</span>
          </button>
        </div>
      </div>
      <button
        type="button"
        className={s.pause}
        onClick={() => {
          live.current.stopped = !paused;
          setPaused(!paused);
          sync();
        }}
      >
        {paused ? "Play" : "Pause"}
        <span className="sr-only"> the scene</span>
      </button>
      {slot &&
        createPortal(
          <div className={s.talk} data-still={paused || undefined} data-over={(!thing && at === "bye") || undefined}>
            {(thing || at) && (
              // a new thing is a new box; the talk's own box stays, so its live line is heard as it changes
              <div ref={talkBox} key={thing?.id ?? "talk"} className={s.box} role={thing ? "dialog" : "group"} aria-labelledby="about-who" tabIndex={-1} data-thing={thing?.id}>
                {thing ? (
                  <>
                    <div className={s.bubble}>
                      <h3 id="about-who" className={s.who}>
                        {thing.object}
                        <span className="sr-only">, {thing.title}</span>
                      </h3>
                      <p className={s.what} aria-hidden="true">
                        {thing.title}
                      </p>
                      {thing.body()}
                    </div>
                    <div className={s.foot}>
                      <p className={s.exits}>
                        <button type="button" className={s.reply} aria-keyshortcuts="Escape" onClick={close}>
                          <Cap>esc</Cap>
                          Close
                        </button>
                        <span className={s.count}>{seen.length < SPOTS.length ? `${seen.length} of ${SPOTS.length} things found` : <a href="#contact">All {SPOTS.length} found. Say hello</a>}</span>
                      </p>
                    </div>
                  </>
                ) : (
                  <Talk at={at!} asked={asked} onSay={say} onLook={(id) => inspect(id, null)} />
                )}
              </div>
            )}
          </div>,
          slot,
        )}
      {slot &&
        createPortal(
          <>
            <p id="about-things" className={s.things}>
              Things in the room
            </p>
            <ul className={s.spots} aria-labelledby="about-things" data-live={(here && near && !paused) || undefined}>
              {SPOTS.map((x) => (
                <li key={x.id} style={x.hit}>
                  <button type="button" className={s.spot} data-spot={x.id} aria-expanded={look === x.id} onClick={(e) => (look === x.id ? close() : inspect(x.id, e.currentTarget))}>
                    <i className={s.beacon} aria-hidden="true" />
                    <span className={s.label}>
                      {x.object}
                      <span className="sr-only">,</span> <span className={s.soft}>{x.title}</span>
                    </span>
                  </button>
                </li>
              ))}
              <li style={GUITAR}>
                <button type="button" className={s.spot} onClick={strum}>
                  <i className={s.beacon} aria-hidden="true" />
                  <span className={s.label}>
                    Guitar
                    <span className="sr-only">,</span> <span className={s.soft}>Strum it</span>
                  </span>
                </button>
              </li>
              <li style={PEDALS}>
                <button type="button" className={s.spot} aria-pressed={loud} onClick={switchSound}>
                  <i className={s.beacon} aria-hidden="true" />
                  <span className={s.label}>
                    Pedals
                    <span className="sr-only">,</span> <span className={s.soft}>Sound<span aria-hidden="true"> {loud ? "On" : "Off"}</span></span>
                  </span>
                </button>
              </li>
              <li style={LAMP}>
                <button type="button" className={s.spot} aria-pressed={lit} onPointerEnter={() => setDark(true)} onFocus={() => setDark(true)} onClick={switchLamp}>
                  <i className={s.beacon} aria-hidden="true" />
                  <span className={s.label}>
                    Lamp{" "}
                    <span className={s.soft} aria-hidden="true">
                      {lit ? "On" : "Off"}
                    </span>
                  </span>
                </button>
              </li>
            </ul>
          </>,
          slot,
        )}
    </div>
  );
}
