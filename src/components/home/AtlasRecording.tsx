"use client";

import { useEffect } from "react";
import { LoopToggle, useLoop } from "@/app/EarlierLoop";
import { landing } from "@/config/portfolio";
import s from "./Atlas.module.css";

const { src, label } = landing.clip;
const PHONE = "(width < 48rem)"; // as in Atlas.module.css: there the page is recorded, and lies, as on a phone

/** Atlas's own page being scrolled. It plays while it crosses the middle of the screen; the button stops it for good. */
export function AtlasRecording() {
  const { video, playing, toggle } = useLoop(true);
  const { ref } = video;
  // Safari can choose between the films before they are on the page, where no width matches yet: once they are, it chooses again
  useEffect(() => ref.current?.load(), [ref]);
  return (
    <div className={s.page}>
      <p className="sr-only">A screen recording of {label}</p>
      <picture>
        <source media={PHONE} srcSet={`${src}-phone.jpg`} width={390} height={844} />
        {/* eslint-disable-next-line @next/next/no-img-element -- the recording's first frame, already sized */}
        <img className={s.frame} src={`${src}.jpg`} alt="" width={1280} height={800} loading="lazy" decoding="async" />
      </picture>
      <video {...video} className={s.frame}>
        <source media={PHONE} src={`${src}-phone.av1.mp4`} type='video/mp4; codecs="av01.0.05M.08"' />
        <source media={PHONE} src={`${src}-phone.h264.mp4`} type="video/mp4" />
        <source src={`${src}.av1.mp4`} type='video/mp4; codecs="av01.0.05M.08"' />
        <source src={`${src}.h264.mp4`} type="video/mp4" />
      </video>
      <LoopToggle playing={playing} toggle={toggle} name={landing.name} className={s.toggle} />
    </div>
  );
}
