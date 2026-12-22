"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Spare } from "@/components/site/Spare";
import { BOX, CHIT_BOXES, CHIT_RULES, CHIT_SUMMARY, CHIT_TEXT, TICK, TICK_PATH, type ChitText } from "./chit";
import s from "./PaperGL.module.css";

const PaperCanvas = dynamic(() => import("./PaperCanvas"), { ssr: false });

type Mode = "css" | "gl" | "flat";
type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

const ANCHOR = { left: "0%", center: "-50%", right: "-100%" } as const;

function textStyle(t: ChitText): Vars {
  return { "--x": t.x, "--y": t.y, "--fs": t.size, "--fw": t.weight, "--ls": t.spacing ?? 0, "--r": `${t.tilt ?? 0}deg`, "--ax": ANCHOR[t.align ?? "left"] };
}

/**
 * The Takar order chit on the counter, curling in WebGL2. The server renders the same chit flat in CSS
 * (same layout data, same size), so nothing moves when the canvas takes over. The canvas is fetched
 * with next/dynamic only once the browser is idle after first paint; if WebGL is missing or the
 * context is lost, the CSS chit stays and "Lift corner" lifts it instead.
 */
export function PaperGL({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const [mode, setMode] = useState<Mode>("css");
  const [mount, setMount] = useState(false);
  const [lifted, setLifted] = useState(false);

  useEffect(() => {
    const go = () => setMount(true);
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(go, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(go, 200);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className={`${s.paper} ${className}`} data-compact={compact || undefined} data-mode={mode} data-lifted={lifted || undefined}>
      <div className={s.stage}>
        <div className={s.chit} aria-hidden="true">
          <div className={`${s.sheet} ${s.copy}`} />
          <div className={`${s.sheet} ${s.top}`}>
            {CHIT_RULES.map((r, i) => (
              <i key={i} className={`${s.rule} ${r.ink === "print" ? s.ruleInk : ""}`} style={{ "--x": r.x, "--y": r.y, "--w": r.w, "--h": r.h } as Vars} />
            ))}
            {CHIT_BOXES.map((b, i) => (
              <i key={i} className={s.box} style={{ "--x": b.x, "--y": b.y, "--w": BOX, "--h": BOX } as Vars} />
            ))}
            {CHIT_TEXT.map((t, i) => (
              <span
                key={i}
                className={`${s.text} ${t.font === "hand" ? s.hand : s.print} ${t.ink === "number" ? s.number : ""} ${t.underline ? s.total : ""}`}
                style={textStyle(t)}
              >
                {t.text}
              </span>
            ))}
            <svg className={s.tick} viewBox="0 0 24 24" style={{ "--x": TICK.x, "--y": TICK.y, "--w": TICK.size, "--h": TICK.size } as Vars}>
              <path d={TICK_PATH} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
        {mount && mode !== "flat" && (
          <Spare onFail={() => setMode("flat")}>
            <PaperCanvas className={s.canvas} lifted={lifted} onLiftedChange={setLifted} onState={setMode} />
          </Spare>
        )}
      </div>
      <p className={s.sr}>{CHIT_SUMMARY}</p>
      <div className={s.foot}>
        <p className={s.hint}>
          {mode === "flat" ? (
            "This browser cannot draw the sheet in 3D, so it lies flat. Lift corner still picks it up."
          ) : (
            <>
              <span className={s.moving}>Drag a corner, or press Lift corner. Let go and it settles without a bounce.</span>
              <span className={s.still}>Lift corner curls the sheet back to show its carbon copy; Lay flat puts it down.</span>
            </>
          )}
        </p>
        <button type="button" className={s.btn} onClick={() => setLifted((on) => !on)}>
          {lifted ? "Lay flat" : "Lift corner"}
        </button>
      </div>
    </div>
  );
}

export default PaperGL;
