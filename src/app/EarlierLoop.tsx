"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./page.module.css";

/** One recording plays at a time, and the one before stops first: less to decode, and the eye has one thing to follow. */
let now: HTMLVideoElement | null = null;
const start = (video: HTMLVideoElement) => {
  if (now !== video) now?.pause();
  now = video;
  void video.play().catch(() => {});
};

/**
 * When a recording plays: while the `li` around it is under the pointer or holds focus. On a touch screen, and anywhere
 * with `always`, while it crosses the middle of the screen instead, so it needs the button that pauses it (a loop that
 * starts on its own needs one, WCAG 2.2.2). Under reduced motion it stays on its poster until asked.
 */
export function useLoop(always = false) {
  const ref = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false); // the visitor paused it: coming back into view must not restart it
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const play = () => start(video);
    const pause = () => video.pause();

    if (always || matchMedia("(hover: none)").matches) {
      if (!("IntersectionObserver" in window)) return;
      const io = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) pause();
          else if (!stopped.current) play();
        },
        { rootMargin: "-50% 0px" }, // the line across the middle of the screen
      );
      io.observe(video);
      return () => io.disconnect();
    }

    const tile = video.closest("li");
    if (!tile) return;
    const blur = (event: FocusEvent) => {
      if (!tile.contains(event.relatedTarget as Node | null) && !tile.matches(":hover")) pause();
    };
    const leave = () => {
      if (!tile.contains(document.activeElement)) pause();
    };
    tile.addEventListener("pointerenter", play);
    tile.addEventListener("pointerleave", leave);
    tile.addEventListener("focusin", play);
    tile.addEventListener("focusout", blur);
    return () => {
      tile.removeEventListener("pointerenter", play);
      tile.removeEventListener("pointerleave", leave);
      tile.removeEventListener("focusin", play);
      tile.removeEventListener("focusout", blur);
    };
  }, [always]);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    stopped.current = playing;
    if (playing) video.pause();
    else start(video);
  };
  /** What every such <video> is given. Decoration: the text beside it says what it shows. */
  const video = {
    ref,
    muted: true,
    loop: true,
    playsInline: true,
    preload: "none",
    disablePictureInPicture: true,
    "aria-hidden": true,
    "data-playing": playing || undefined,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
  } as const;
  return { video, playing, toggle };
}

/** The button that pauses a loop: the film window's small round sticker, in the picture's corner. */
export function LoopToggle({ playing, toggle, name, className = "" }: { playing: boolean; toggle: () => void; name: string; className?: string }) {
  return (
    <button type="button" className={`${styles.loopToggle} ${className}`} onClick={toggle} aria-label={`${playing ? "Pause" : "Play"} the recording of ${name}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={playing ? "M3 2h3.5v12H3zM9.5 2H13v12H9.5z" : "M4 2l10 6-10 6z"} />
      </svg>
    </button>
  );
}

/**
 * An earlier piece's recording. Its poster is an <img>, so the browser can leave it until the tile is near (a video's own
 * poster cannot be lazy); the video lies over it and is transparent until it has a frame. The stylesheet shows the button
 * only on a touch screen or with reduced motion.
 */
export function EarlierLoop({ src, poster, name }: { src: string; poster: string; name: string }) {
  const { video, playing, toggle } = useLoop();
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- an already sized WebP; nothing for the optimiser to do */}
      <img className={styles.loop} src={poster} alt="" width={800} height={400} loading="lazy" decoding="async" />
      <video {...video} className={`${styles.loop} ${styles.loopVideo}`} src={src} width={800} height={400} />
      <LoopToggle playing={playing} toggle={toggle} name={name} />
    </>
  );
}
