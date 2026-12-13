"use client";

import { useEffect, useId, useRef, useState } from "react";
import { EASE, applyEase } from "@/motion/keyframes";
import s from "./lab.module.css";

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/** One clock, two worlds: the paper curve and the software steps, sampled by the site's own sampler. */
const PLAY_MS = 900;
const CURVE_SAMPLES = 120;

function curve(ease: (typeof EASE)["paper"] | (typeof EASE)["step3"]) {
  let d = "";
  for (let i = 0; i <= CURVE_SAMPLES; i++) {
    const t = i / CURVE_SAMPLES;
    d += `${i ? "L" : "M"}${(t * 200).toFixed(1)} ${(100 - applyEase(ease, t) * 100).toFixed(1)}`;
  }
  return d;
}
const PAPER_D = curve(EASE.paper);
const STEPS_D = curve(EASE.step3);

export function Easing() {
  const [t, setT] = useState(0.35);
  const raf = useRef(0);
  const id = useId();
  const paper = applyEase(EASE.paper, t);
  const software = applyEase(EASE.step3, t);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function play() {
    cancelAnimationFrame(raf.current);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setT(1);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const u = Math.min(1, (now - start) / PLAY_MS);
      setT(u);
      if (u < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }

  return (
    <div className={s.easing} style={{ "--t": t, "--ease-p": paper, "--ease-s": software } as Vars}>
      <div className={s.plot}>
        <svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
          <path className={s.plotSteps} d={STEPS_D} vectorEffect="non-scaling-stroke" />
          <path className={s.plotPaper} d={PAPER_D} vectorEffect="non-scaling-stroke" />
        </svg>
        <i className={s.plotNow} aria-hidden="true" />
        <i className={`${s.plotDot} ${s.plotDotPaper}`} aria-hidden="true" />
        <i className={`${s.plotDot} ${s.plotDotSoftware}`} aria-hidden="true" />
      </div>

      <dl className={s.worlds}>
        <div className={s.world}>
          <dt>
            Paper <code>cubic-bezier(0.16, 1, 0.3, 1)</code>
          </dt>
          <dd className={s.rail}>
            <i className={s.chip} data-world="paper" aria-hidden="true" />
            <span className={s.reading}>{paper.toFixed(2)}</span>
          </dd>
        </div>
        <div className={s.world}>
          <dt>
            Software <code>steps(3)</code>
          </dt>
          <dd className={s.rail}>
            <i className={s.chip} data-world="software" aria-hidden="true" />
            <span className={s.reading}>{software.toFixed(2)}</span>
          </dd>
        </div>
      </dl>

      <div className={s.controls}>
        <div className={s.scrub}>
          <label className={s.label} htmlFor={id}>
            Time <output htmlFor={id} aria-live="off">{Math.round(t * PLAY_MS)} ms</output>
          </label>
          <input
            id={id}
            className={s.range}
            type="range"
            min={0}
            max={1000}
            step={10}
            value={Math.round(t * 1000)}
            aria-valuetext={`${Math.round(t * PLAY_MS)} of ${PLAY_MS} milliseconds`}
            onChange={(e) => {
              cancelAnimationFrame(raf.current);
              setT(Number(e.currentTarget.value) / 1000);
            }}
          />
        </div>
        <button type="button" className={s.btn} onClick={play}>
          {t >= 1 ? "Play again" : "Play"}
        </button>
      </div>
    </div>
  );
}
