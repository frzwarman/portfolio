"use client";

import { useEffect, useRef } from "react";

type Props = { src: string; label: string };

/** A muted, looping screen recording. It plays only while in view, and never on its own under reduced motion. */
export function CaseClip({ src, label }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || !("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let held = false; // the visitor paused it: coming back into view must not restart it
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        if (!held) video.play().catch(() => {});
      } else {
        held = video.paused && video.currentTime > 0;
        video.pause();
      }
    });
    io.observe(video);
    return () => io.disconnect();
  }, []);

  return (
    <figure className="case-clip">
      <video ref={ref} aria-label={label} muted loop playsInline controls preload="none" poster={`${src}.jpg`} width={1280} height={800}>
        <source src={`${src}.av1.mp4`} type='video/mp4; codecs="av01.0.05M.08"' />
        <source src={`${src}.h264.mp4`} type="video/mp4" />
      </video>
      {/* for paper, where a video prints as an empty box */}
      {/* eslint-disable-next-line @next/next/no-img-element -- the video's own poster, already fetched */}
      <img src={`${src}.jpg`} alt="" width={1280} height={800} decoding="async" />
      <figcaption>{label}</figcaption>
    </figure>
  );
}
