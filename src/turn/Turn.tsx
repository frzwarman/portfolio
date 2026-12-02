"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createTurn, type TurnConfig } from "./engine";
import s from "./Turn.module.css";

/** True once the turn has settled on the software (p >= 0.98): the product inside may come alive. */
const TurnEnd = createContext(false);
export const useTurnEnd = () => useContext(TurnEnd);

const END = 0.98;

type Props = {
  /** Used by the screenshot hook: `?turn=<name>&p=0.5` holds this turn at p. */
  name: string;
  config: Omit<TurnConfig, "onFrame">;
  /** Section height in viewport heights. */
  length: number;
  label: string;
  /** The text column: beside the stage on wide screens, above it on narrow ones. */
  copy?: ReactNode;
  /** The paper and the software, stacked in the stage. */
  children: ReactNode;
};

/**
 * The turn's shell: text column, tall section, sticky stage, Paper / Software switch and handle.
 * Server-rendered as two stills one after the other; `createTurn` makes it live on mount.
 */
export function Turn({ name, config, length, label, copy, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [end, setEnd] = useState(false);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const fill = root.querySelector<HTMLElement>("[data-fill]");
    const handle = root.querySelector<HTMLElement>("[data-handle]");
    let last = -1;
    let lastEnd = false;
    const turn = createTurn(root, {
      ...config,
      onFrame(p) {
        const r = Math.round(p * 10000);
        if (r !== last) {
          last = r;
          if (fill) fill.style.transform = `scaleX(${r / 10000})`;
          if (handle) handle.style.transform = `translateX(${r / 100}%)`;
        }
        const atEnd = p >= END;
        if (atEnd !== lastEnd) setEnd((lastEnd = atEnd));
      },
    });
    const q = new URLSearchParams(window.location.search);
    const p = Number(q.get("p"));
    if (q.get("turn") === name && q.get("p") !== null && Number.isFinite(p)) turn.setProgress(p);
    return () => {
      turn.destroy();
      if (fill) fill.style.transform = "";
      if (handle) handle.style.transform = "";
    };
  }, [config, name]);

  return (
    <TurnEnd.Provider value={end}>
      <div ref={ref} className={s.turn} style={{ "--len": length } as React.CSSProperties}>
        {copy && <div className={s.copy}>{copy}</div>}
        <div className={s.section} data-turn-section>
          <div className={s.sticky}>
            <div className={s.top}>
              <div className={s.switch} role="group" aria-label={`${label}: show the paper or the software`}>
                <span className={s.thumb} aria-hidden="true" />
                <button type="button" className={s.sp} data-turn-to="paper" aria-pressed="true">
                  Paper
                </button>
                <button type="button" className={s.ss} data-turn-to="software" aria-pressed="false">
                  Software
                </button>
              </div>
              <span className={s.instr}>Scroll, drag the handle, or use the arrow keys</span>
            </div>
            <div className={s.well} data-turn-stage>
              {children}
            </div>
            <div className={s.progress}>
              <span className={s.end} aria-hidden="true">
                Paper
              </span>
              <div className={s.track}>
                <span className={s.fill} data-fill aria-hidden="true" />
                <span className={s.mk} style={{ "--at": 0 } as React.CSSProperties} aria-hidden="true" />
                <span className={s.mk} style={{ "--at": 0.5 } as React.CSSProperties} aria-hidden="true" />
                <span className={s.mk} style={{ "--at": 1 } as React.CSSProperties} aria-hidden="true" />
                <input
                  className={s.range}
                  type="range"
                  min={0}
                  max={1000}
                  step={10}
                  defaultValue={0}
                  aria-label={`${label}, from paper to software`}
                  data-turn-range
                />
                <span className={s.handleClip} aria-hidden="true">
                  <span className={s.handleWrap} data-handle>
                    <output className={s.handle} data-turn-readout aria-hidden="true">
                      0%
                    </output>
                  </span>
                </span>
              </div>
              <span className={s.end} aria-hidden="true">
                Software
              </span>
            </div>
          </div>
        </div>
      </div>
    </TurnEnd.Provider>
  );
}
