"use client";

import { useEffect, useId, useRef, useState } from "react";
import s from "./lab.module.css";

/** The show's beats in words, for the screen label and the range's value text (a hold reads as its beat). */
const BEAT_NAMES: Record<string, string> = {
  shut: "Shut",
  open: "Lid opening",
  boot: "Booting",
  booted: "Booted",
  login: "Desktop",
  desk: "Desktop",
  bang: "Taken apart",
  takar: "Takar",
  arus: "Arus",
  siteos: "SiteOS",
  pixy: "Pixy",
  fold: "Folded, shutting",
  end: "Shut",
};

type Status = "loading" | "live" | "lost" | "flat";
type Driver = { setTarget(p: number): void };

/** `?p=0.5` on /lab holds the study at that progress, for screenshots. */
function heldP(): number | null {
  const q = new URLSearchParams(window.location.search).get("p");
  const p = Number(q);
  return q !== null && Number.isFinite(p) ? Math.min(Math.max(p, 0), 1) : null;
}

/**
 * The laptop from public/models/mbp13.glb, posed by its show file and drawn by paper-gl/scene.ts. One range
 * scrubs p; a small block of real DOM text rides on the laptop's screen through a CSS matrix3d.
 * The frame loop runs only while p or the size is changing, and not while the stage is off screen or the tab is hidden.
 */
export function Laptop() {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const driver = useRef<Driver | null>(null);
  const [p, setP] = useState(0.3);
  // the beat of a p, once the show file has loaded: read in render so the range's value text never lags its value
  const beatOf = useRef<((p: number) => string) | null>(null);
  const [calls, setCalls] = useState(0);
  const [status, setStatus] = useState<Status>("loading");
  const id = useId();

  useEffect(() => {
    const host = stage.current;
    const cv = canvas.current;
    const label = screen.current;
    if (!host || !cv || !label) return;
    const held = heldP();
    if (held !== null) setP(held);
    let target = held ?? 0.3;
    let raf = 0;
    let onScreen = true;
    let sized = false;
    let dead = false;
    let destroy = () => {};
    let draw = () => {};
    // the handle is cleared here, not in draw, so a kick before the scene exists cannot leave it stuck
    const kick = () => {
      if (!raf && !dead && onScreen && !document.hidden)
        raf = requestAnimationFrame(() => {
          raf = 0;
          draw();
        });
    };
    driver.current = {
      setTarget(v) {
        target = v;
        kick();
      },
    };

    async function start() {
      const [{ loadLaptop }, { beatAt }, { quadMatrix3d }, { createScene, sceneDpr }] = await Promise.all([
        import("@/laptop/load"),
        import("@/paper-gl/show"),
        import("@/paper-gl/math3d"),
        import("@/paper-gl/scene"),
      ]);
      const { model, show, env, images } = await loadLaptop();
      if (dead || !cv) return;
      const scene = createScene(cv, { model, show, env, images, onState: (st) => !dead && setStatus(st) });
      beatOf.current = (v) => beatAt(show, v).id;

      const quad = new Float32Array(8);
      let w = 0;
      let h = 0;
      let lw = 0;
      let lh = 0;
      let callsRead = false;
      // p is drawn as it is, with no easing toward it: the same p always gives the same frame
      draw = () => {
        if (!sized || dead) return;
        scene.frame(target);
        // the DOM block on the screen: hidden when the screen faces away or a corner is behind the eye
        const m = scene.screenQuad(quad) ? quadMatrix3d(lw, lh, quad) : null;
        label!.style.visibility = m ? "visible" : "hidden";
        if (m) label!.style.transform = `matrix3d(${m.join(",")})`;
        if (!callsRead) {
          callsRead = true; // the batch set, so the count, is fixed for a model
          setCalls(scene.stats().calls);
        }
      };
      // resizing clears the canvas, so redraw before this frame paints rather than on the next one
      const fit = () => {
        scene.resize(w, h, sceneDpr());
        sized = w > 0 && h > 0;
        draw();
      };
      const ro = new ResizeObserver(([e]) => {
        w = e.contentRect.width;
        h = e.contentRect.height;
        lw = label!.offsetWidth;
        lh = label!.offsetHeight;
        fit();
      });
      // a new device pixel ratio (another display, zoom) with no CSS size change: the query names the old ratio, so re-arm it each time
      let dpr: MediaQueryList | null = null;
      const onDpr = () => {
        watchDpr();
        fit();
      };
      const watchDpr = () => {
        dpr?.removeEventListener("change", onDpr);
        dpr = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
        dpr.addEventListener("change", onDpr);
      };
      watchDpr();
      const io = new IntersectionObserver((es) => {
        onScreen = es[es.length - 1].isIntersecting;
        kick();
      });
      const onVisible = () => kick();
      ro.observe(host!);
      io.observe(host!);
      document.addEventListener("visibilitychange", onVisible);
      destroy = () => {
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", onVisible);
        dpr?.removeEventListener("change", onDpr);
        scene.destroy();
      };
      // for measuring in the browser console; harmless in production
      (cv as HTMLCanvasElement & { scene?: unknown }).scene = scene;
    }

    // mount once the page is idle, as the hero's folds do
    const go = () =>
      start().catch(() => {
        if (!dead) setStatus("flat");
      });
    const idle = typeof window.requestIdleCallback === "function";
    const handle = idle ? window.requestIdleCallback(go, { timeout: 2000 }) : window.setTimeout(go, 200);
    return () => {
      dead = true;
      driver.current = null;
      beatOf.current = null;
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      if (raf) cancelAnimationFrame(raf);
      destroy();
    };
  }, []);

  const pct = Math.round(p * 100);
  const raw = beatOf.current?.(p) ?? "";
  const beat = BEAT_NAMES[raw.replace(/\.hold$/, "")] ?? raw;
  return (
    <div className={s.laptop}>
      <div ref={stage} className={s.laptopStage}>
        <canvas ref={canvas} aria-hidden="true" />
        <div ref={screen} className={s.laptopScreen} aria-hidden="true">
          <span>{beat}</span>
          <span>p {p.toFixed(2)}</span>
        </div>
      </div>
      <p className={s.sr}>
        A 13-inch laptop on a dark stage. Its lid opens as the progress rises from 0, then the machine comes apart into its keys, boards and
        battery cells.
      </p>
      {status === "flat" ? (
        <p className={s.line}>This browser cannot draw the laptop with WebGL2, or its model files did not load, so there is nothing to scrub here.</p>
      ) : (
        <>
          <p className={s.laptopStatus}>
            {status === "loading"
              ? "Loading the laptop."
              : status === "lost"
                ? "The browser took the graphics context away; the laptop comes back when it is restored."
                : `${beat}, ${calls} draw calls.`}
          </p>
          <div className={s.scrub}>
            <label className={s.label} htmlFor={id}>
              Progress <output htmlFor={id} aria-live="off">p {p.toFixed(2)}</output>
            </label>
            <input
              id={id}
              className={s.range}
              type="range"
              min={0}
              max={1000}
              step={10}
              value={Math.round(p * 1000)}
              aria-valuetext={beat ? `${pct} percent, ${beat}` : `${pct} percent`}
              onChange={(e) => {
                const v = Number(e.currentTarget.value) / 1000;
                setP(v);
                driver.current?.setTarget(v);
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
