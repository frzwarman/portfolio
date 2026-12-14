"use client";

import { useEffect, useRef } from "react";
import styles from "./HeroLiquid.module.css";

/**
 * A quiet dot field behind the laptop that the cursor pushes through like liquid: dots are shoved along the pointer's
 * motion, spring home and wobble as they settle. It draws only while something moves, only on a fine pointer with
 * motion allowed, only in the pinned layouts, and only while on screen. Geometry and feel come from tokens (--liquid-*).
 */
export function HeroLiquid() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    const pin = c?.closest<HTMLElement>("[data-laptop-pin]");
    if (!c || !pin || typeof matchMedia !== "function") return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const fine = matchMedia("(pointer: fine)");
    let live = false;
    let raf = 0;
    let onScreen = true;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let cols = 0;
    let rows = 0;
    let gap = 28;
    let dot = 3;
    let reach = 140;
    let push = 0.9;
    let spring = 0.035;
    let drag = 0.9;
    let px = 0;
    let py = 0;
    let have = false;
    let ox = new Float32Array(0);
    let oy = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);

    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const px_of = (name: string, cs: CSSStyleDeclaration) => {
      const v = cs.getPropertyValue(name).trim();
      return v.endsWith("rem") ? parseFloat(v) * rem : parseFloat(v);
    };

    const size = () => {
      const cs = getComputedStyle(c);
      gap = px_of("--liquid-gap", cs) || gap;
      dot = px_of("--liquid-dot", cs) || dot;
      reach = px_of("--liquid-reach", cs) || reach;
      push = parseFloat(cs.getPropertyValue("--liquid-push")) || push;
      spring = parseFloat(cs.getPropertyValue("--liquid-spring")) || spring;
      drag = parseFloat(cs.getPropertyValue("--liquid-drag")) || drag;
      const r = c.getBoundingClientRect();
      w = r.width;
      h = r.height;
      dpr = Math.min(2, devicePixelRatio || 1);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      cols = Math.ceil(w / gap) + 1;
      rows = Math.ceil(h / gap) + 1;
      ox = new Float32Array(cols * rows);
      oy = new Float32Array(cols * rows);
      vx = new Float32Array(cols * rows);
      vy = new Float32Array(cols * rows);
    };

    const active = () => !calm.matches && fine.matches && getComputedStyle(pin).getPropertyValue("--laptop-layout").trim() !== "flow" && getComputedStyle(pin).getPropertyValue("--laptop-layout").trim() !== "";

    const frame = () => {
      raf = 0;
      if (!live || !onScreen) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(c).color;
      ctx.globalAlpha = parseFloat(getComputedStyle(c).getPropertyValue("--liquid-alpha")) || 0.2;
      ctx.beginPath();
      let energy = 0;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          vx[k] = (vx[k] - ox[k] * spring) * drag;
          vy[k] = (vy[k] - oy[k] * spring) * drag;
          ox[k] += vx[k];
          oy[k] += vy[k];
          energy += Math.abs(vx[k]) + Math.abs(vy[k]) + Math.abs(ox[k]) + Math.abs(oy[k]);
          const x = i * gap + ox[k];
          const y = j * gap + oy[k];
          const stretch = Math.min(1.6, Math.hypot(vx[k], vy[k]) * 0.12);
          const r = dot * (1 + stretch);
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, 6.2832);
        }
      }
      ctx.fill();
      if (energy > 0.5) raf = requestAnimationFrame(frame); // at rest the loop stops by itself
      else ctx.clearRect(0, 0, w, h), ctx.globalAlpha = 1;
    };
    const kick = () => {
      if (!raf && live && onScreen) raf = requestAnimationFrame(frame);
    };

    const move = (e: PointerEvent) => {
      if (!live) return;
      const r = c.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (have) {
        const dx = x - px;
        const dy = y - py;
        const speed = Math.hypot(dx, dy);
        if (speed > 0 && x > -reach && x < w + reach && y > -reach && y < h + reach) {
          const i0 = Math.max(0, Math.floor((x - reach) / gap));
          const i1 = Math.min(cols - 1, Math.ceil((x + reach) / gap));
          const j0 = Math.max(0, Math.floor((y - reach) / gap));
          const j1 = Math.min(rows - 1, Math.ceil((y + reach) / gap));
          for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
              const d = Math.hypot(i * gap + ox[j * cols + i] - x, j * gap + oy[j * cols + i] - y);
              if (d >= reach) continue;
              const f = (1 - d / reach) ** 2 * push * 0.35; // a soft falloff, pushed along the motion
              const k = j * cols + i;
              vx[k] += dx * f;
              vy[k] += dy * f;
            }
          }
          kick();
        }
      }
      px = x;
      py = y;
      have = true;
    };
    const leave = () => {
      have = false;
    };

    const sync = () => {
      const was = live;
      live = active();
      c.hidden = !live;
      if (live && (!was || c.width === 0)) size();
      if (!live && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    sync();

    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("resize", () => {
      sync();
      if (live) size();
    });
    calm.addEventListener?.("change", sync);
    fine.addEventListener?.("change", sync);
    const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => (onScreen = es[es.length - 1].isIntersecting), { threshold: 0 }) : null;
    io?.observe(pin);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => live && size()) : null;
    ro?.observe(c);

    return () => {
      live = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      calm.removeEventListener?.("change", sync);
      fine.removeEventListener?.("change", sync);
      io?.disconnect();
      ro?.disconnect();
    };
  }, []);

  return <canvas ref={canvas} className={styles.field} aria-hidden="true" hidden />;
}
