"use client";

import { useEffect, useRef, useState } from "react";

type Props = { src: string; label: string; width?: number; height?: number };

/** A muted, looping screen recording. It plays only while in view, and never on its own under reduced motion. */
export function CaseClip({ src, label, width = 1280, height = 800 }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState<string>();

  // a video's still cannot be lazy, and on a slow line four of them held up the page's first picture: they wait until that one is there
  useEffect(() => {
    const first = document.querySelector<HTMLImageElement>("[fetchpriority=high]");
    const show = () => setStill(`${src}.jpg`);
    if (first?.decode) first.decode().then(show, show);
    else show();
  }, [src]);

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
      <video ref={ref} aria-label={label} muted loop playsInline controls preload="none" poster={still} width={width} height={height}>
        <source src={`${src}.av1.mp4`} type='video/mp4; codecs="av01.0.09M.08"' />
        <source src={`${src}.h264.mp4`} type="video/mp4" />
      </video>
      {/* for paper, where a video prints as an empty box */}
      {/* eslint-disable-next-line @next/next/no-img-element -- the video's own poster, already fetched */}
      {still && <img src={still} alt="" width={width} height={height} decoding="async" />}
      {/* a screen reader has heard it as the video's name */}
      <figcaption aria-hidden="true">{label}</figcaption>
    </figure>
  );
}
