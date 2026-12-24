"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HeroLiquid } from "@/components/home/HeroLiquid";
import { Print } from "@/components/home/Print";
import { Worlds } from "@/components/home/Worlds";
import { projects } from "@/config/portfolio";
import { BEAT_SLACK, BEATS, stillOf, stillSrc, type BeatId } from "@/laptop/beats";
import { tellFilm } from "@/laptop/film";
import { sharpest } from "@/laptop/stage";
import { WORLDS } from "@/laptop/worlds";
import type { Scene } from "@/paper-gl/scene";
import s from "./lab.module.css";

const NAME = Object.fromEntries(projects.map((p) => [p.slug, p.name]));

/** The film's beats in words; a hold reads as its beat. A new beat without words here does not compile. */
const SAYS: Record<Exclude<BeatId, `${string}.hold`>, string> = {
  shut: "Shut",
  tongue: "esc sticks out",
  open: "The lid opens",
  boot: "Starting up",
  booted: "Started",
  login: "The desktop",
  desk: "The desktop",
  bang: "Taken apart",
  "forma.key": "esc lands on 1",
  forma: NAME.forma,
  "takar.key": "esc lands on 2",
  takar: NAME.takar,
  "arus.key": "esc lands on 3",
  arus: NAME.arus,
  "siteos.key": "esc lands on 4",
  siteos: NAME.siteos,
  "pixy.key": "esc lands on 5",
  pixy: NAME.pixy,
  shutter: "Night falls",
  fold: "Folding shut",
  end: "Shut again",
  room: "The last picture",
};
const IDS = Object.keys(BEATS) as BeatId[];
const beatAt = (p: number) => IDS.filter((id) => BEATS[id] <= p + BEAT_SLACK).pop() ?? IDS[0];

/** The slider starts with the machine in the air and ends when it is shut again: what follows on the home page is About. */
const START = BEATS["bang.hold"];
const END = BEATS.end;
const FILM = 31000; // ms, all of it, when it plays by itself
const JUMP = 1800;

/**
 * The home page's film without the scroll: the same scene, posters and last print, all told one progress value. It is
 * fetched when it comes into view; until then, and where WebGL2 is missing, the beat's rendered still stands in.
 */
export function Laptop() {
  const pin = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const at = useRef(START);
  const raf = useRef(0);
  const [p, setP] = useState(START);
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [calls, setCalls] = useState(0);
  const [status, setStatus] = useState<"still" | "live" | "lost">("still");
  const id = useId();

  const go = (v: number) => setP((at.current = v));
  const stop = () => {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
  };
  function run(to: number, ms: number, ease = (t: number) => t) {
    stop();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return go(to);
    const from = at.current;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(Math.max((now - t0) / ms, 0), 1);
      go(from + (to - from) * ease(t));
      if (t < 1) raf.current = requestAnimationFrame(step);
      else setPlaying(false);
    };
    setPlaying(true);
    raf.current = requestAnimationFrame(step);
  }

  function play() {
    if (at.current >= END) go(0); // at its end it starts again
    run(END, FILM * (1 - at.current / END));
  }

  // in view: fetch it. Out of view: a film that plays by itself stops
  useEffect(() => {
    const io = new IntersectionObserver((seen) => {
      if (seen[seen.length - 1].isIntersecting) setNear(true);
      else stop();
    });
    io.observe(pin.current!);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf.current);
    };
  }, []);

  useEffect(() => {
    if (!near) return;
    const box = pin.current!;
    let dead = false;
    let off = () => {};
    (async () => {
      const [{ loadLaptop }, { createScene, sceneDpr }] = await Promise.all([import("@/laptop/load"), import("@/paper-gl/scene")]);
      const assets = await loadLaptop();
      if (dead) return;
      const made = createScene(canvas.current!, { ...assets, onState: (st) => !dead && setStatus(st) });
      scene.current = made;
      // resizing clears the canvas, so it is drawn again before this frame shows
      const ro = new ResizeObserver(() => {
        made.resize(box.clientWidth, box.clientHeight, Math.min(sceneDpr(), sharpest(box.clientWidth, box.clientHeight)));
        made.frame(at.current);
      });
      ro.observe(box);
      off = () => {
        ro.disconnect();
        made.destroy();
      };
    })().catch((e) => console.warn("The film could not be drawn; its stills stand in.", e));
    return () => {
      dead = true;
      scene.current = null;
      off();
      tellFilm(null);
    };
  }, [near]);

  // one value in, one picture out: nothing is drawn unless it changes
  useEffect(() => {
    if (!near) return;
    tellFilm({ p, v: p, mode: "live", tall: innerWidth / innerHeight < 8 / 7 });
    if (!scene.current) return;
    scene.current.frame(p);
    setCalls(scene.current.stats().calls);
  }, [near, p, status]);

  const beat = beatAt(p);
  const says = SAYS[beat.replace(/\.hold$/, "") as keyof typeof SAYS];
  const still = stillOf(beat);
  return (
    <div ref={pin} className={s.film} data-laptop-pin={near ? "" : undefined}>
      {near && <Worlds />}
      {near && <HeroLiquid />}
      {status !== "live" && (
        <picture className={s.still}>
          <source media="(aspect-ratio < 8/7)" srcSet={stillSrc("tall", still)} />
          {/* eslint-disable-next-line @next/next/no-img-element -- the film's own stills, already sized for both shapes */}
          <img src={stillSrc("wide", still)} alt="" loading="lazy" decoding="async" />
        </picture>
      )}
      <canvas ref={canvas} aria-hidden="true" />
      {near && <Print />}
      {/* the sound measures how far down the film the page is by this strip's height, and so follows the slider (SoundKey) */}
      <div className={s.deck} data-laptop-stage>
        <button type="button" className={s.btn} onClick={playing ? stop : play}>
          {playing ? "Stop" : "Play"}
        </button>
        <div className={s.reel}>
          <label className={s.label} htmlFor={id}>
            <span>{says}</span>
            {status === "live" && (
              <output htmlFor={id} aria-live="off">
                {calls} draw calls
              </output>
            )}
          </label>
          <input
            id={id}
            className={s.range}
            type="range"
            min={0}
            max={END}
            step={0.002}
            value={p}
            aria-label="The film"
            aria-valuetext={`${Math.round((p / END) * 100)} percent, ${says}`}
            onChange={(e) => {
              stop();
              go(Number(e.currentTarget.value));
            }}
          />
        </div>
        <div className={s.caps}>
          {WORLDS.map((w, i) => (
            <button key={w} type="button" data-c={i + 1} aria-label={`${i + 1}, to ${NAME[w]}`} onClick={() => run(BEATS[`${w}.hold`], JUMP, (t) => t * t * (3 - 2 * t))}>
              {i + 1}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
