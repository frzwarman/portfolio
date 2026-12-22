"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import blocks from "./word-art.json";

/** What a stirred character runs through before it settles: only signs that are in the wall's own face. */
const NOISE = " .:-=+*#%@";
const FLICKER = 45; // ms between two of them
const REACH = 11; // how far round the cursor characters are stirred, in characters
const WAKE = 650; // ms after which the last of them have settled
const PACE = 4; // a tap's burst: ms from one character to the next,
const BURST = 380; // and at most this long on each

/**
 * Brings the last word to life: the characters round a cursor scramble and settle behind it, and a tap runs through all
 * of them. Only rows with a restless character are written, and the loop ends when there are none. Returns the clean-up.
 */
function enliven(word: HTMLElement) {
  const restless = new Map<HTMLElement, { text: string; from: number[]; to: number[]; next: number }>();
  let was: [x: number, y: number] | null = null; // where the cursor was, in characters
  let raf = 0;

  const frame = (now: number) => {
    restless.forEach((r, row) => {
      if (now < r.next) return; // each row in its own time, so no frame has to write them all
      r.next = now + FLICKER;
      row.dataset.row = Array.from(r.text, (ch, x) => (r.from[x] <= now && now < r.to[x] ? NOISE[(Math.random() * NOISE.length) | 0] : ch)).join("");
      if (r.to.every((t) => t <= now)) restless.delete(row);
    });
    raf = restless.size ? requestAnimationFrame(frame) : 0;
  };

  const stir = (e: PointerEvent, tap: boolean) => {
    const block = Array.from(word.querySelectorAll<HTMLElement>("[data-block]")).find((b) => b.offsetWidth); // the one this layout shows
    if (!block) return;
    const rows = Array.from(block.children) as HTMLElement[];
    const lines = blocks[block.dataset.block as keyof typeof blocks];
    const cols = lines[0].length;
    // the pointer in the tilted word's own box, from its middle: the box round it has the same one
    const box = word.getBoundingClientRect();
    const turn = ((parseFloat(getComputedStyle(word).rotate) || 0) * Math.PI) / 180;
    const [dx, dy] = [e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2];
    const [wide, high] = [word.offsetWidth / cols, word.offsetHeight / rows.length];
    const x = (dx * Math.cos(turn) + dy * Math.sin(turn)) / wide + cols / 2;
    const y = (dy * Math.cos(turn) - dx * Math.sin(turn)) / high + rows.length / 2;
    const [ax, ay] = (!tap && was) || [x, y];
    if (!tap) was = [x, y];

    const now = performance.now();
    const [vx, vy] = [x - ax, ((y - ay) * high) / wide];
    rows.forEach((row, j) => {
      let r = restless.get(row);
      for (let i = 0; i < cols; i++) {
        // how far this character is from the way the cursor has come, in characters
        const [px, py] = [i + 0.5 - ax, ((j + 0.5 - ay) * high) / wide];
        const t = Math.min(1, Math.max(0, (px * vx + py * vy) / (vx * vx + vy * vy || 1)));
        const far = Math.hypot(px - t * vx, py - t * vy);
        if (!tap && Math.random() < (far / REACH) ** 2) continue;
        if (!r) restless.set(row, (r = { text: lines[j], from: Array(cols).fill(0), to: Array(cols).fill(0), next: now + Math.random() * FLICKER }));
        r.from[i] = tap ? now + (far + Math.random() * REACH) * PACE : 0;
        r.to[i] = tap ? r.from[i] + (0.4 + 0.6 * Math.random()) * BURST : Math.max(r.to[i], now + Math.random() * WAKE);
      }
    });
    raf ||= requestAnimationFrame(frame);
  };

  const move = (e: PointerEvent) => void (e.pointerType !== "touch" && stir(e, false));
  const leave = () => void (was = null);
  // on the window: on a touch screen the stage lies over the word and takes the tap. A finger that scrolls never gets here
  const up = (e: PointerEvent) => void (document.elementsFromPoint?.(e.clientX, e.clientY).includes(word) && stir(e, true));
  word.addEventListener("pointermove", move);
  word.addEventListener("pointerleave", leave);
  window.addEventListener("pointerup", up);
  return () => {
    cancelAnimationFrame(raf);
    restless.forEach(({ text }, row) => (row.dataset.row = text));
    word.removeEventListener("pointermove", move);
    word.removeEventListener("pointerleave", leave);
    window.removeEventListener("pointerup", up);
  };
}

/**
 * The statement in two parts, its last word on its own: the thing replaced. Each word is a span, and CSS types them in one
 * after another from the first paint (LaptopHero.module.css); reduced motion gets them still.
 *
 * The last word is a wall of characters with the letters cut out, made ahead of time (tools/word-art.mjs), a block for each
 * layout: CSS shows one of them, from the attributes of its rows, so none of it is text of the page.
 *
 * Under a fine pointer, each other word turns into ASCII art drawn from its own letter shapes. The art cross-fades with
 * the letters, its characters settling in a sweep from the left; leaving fades it back out, and coming back before that
 * is done picks it up again. The real words stay in the DOM underneath, so reading and copying are untouched.
 */
export function HeroStatement({ text, fold, className }: { text: string; /** The last word may break after this many letters, where CSS gives it two rows. */ fold: number; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const words = text.split(" ");
  const last = words.pop()!;

  useEffect(() => {
    const word = ref.current?.querySelector<HTMLElement>("[data-word]");
    if (word && typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches) return enliven(word);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof matchMedia !== "function" || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scratch = document.createElement("canvas");
    const ctx = scratch.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const raf = new Map<HTMLElement, number>();
    const gone = new Map<HTMLElement, number>(); // art fading out, removed when the fade ends
    const cache = new WeakMap<HTMLElement, { w: number; made: ReturnType<typeof art> }>(); // a word is sampled once per width

    const art = (span: HTMLElement) => {
      const cs = getComputedStyle(span);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const cellRaw = cs.getPropertyValue("--ascii-cell").trim();
      const cell = cellRaw.endsWith("rem") ? parseFloat(cellRaw) * rem : parseFloat(cellRaw) || 8;
      const ramp = (cs.getPropertyValue("--ascii-ramp").trim().replace(/^["']|["']$/g, "") || " .:-=+*#%@").split("");
      const charW = cell * 0.6; // a monospace advance; the art is stretched to the word's box afterwards, so this only sets the grain
      const w = span.offsetWidth;
      const h = span.offsetHeight;
      const cols = Math.max(1, Math.round(w / charW));
      const rows = Math.max(1, Math.round(h / cell));
      const S = 4; // samples per cell side
      scratch.width = cols * S;
      scratch.height = rows * S;
      ctx.setTransform((cols * S) / w, 0, 0, (rows * S) / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#000";
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      // the letters are drawn where the real ones sit: up to a probe set on the baseline just after them. By offsets, which
      // know nothing of the word's tilt
      const probe = document.createElement("i");
      probe.style.cssText = "display:inline-block;width:0;height:0";
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "right";
      const letters = span.firstChild as Text;
      letters.after(probe);
      ctx.fillText(letters.data.trim().toUpperCase(), probe.offsetLeft, probe.offsetTop);
      probe.remove();
      const data = ctx.getImageData(0, 0, cols * S, rows * S).data;
      const lines: string[] = [];
      for (let y = 0; y < rows; y++) {
        let line = "";
        for (let x = 0; x < cols; x++) {
          let a = 0;
          for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) a += data[((y * S + j) * cols * S + x * S + i) * 4 + 3];
          const cover = a / (S * S * 255);
          line += ramp[Math.min(ramp.length - 1, Math.round(cover * (ramp.length - 1)))];
        }
        lines.push(line);
      }
      return { lines, ramp, cell };
    };

    const enter = (e: PointerEvent) => {
      const span = (e.target as HTMLElement).closest<HTMLElement>("[data-w]");
      if (!span || span.dataset.ascii !== undefined) return;
      if (gone.has(span)) {
        // back before the fade-out ended: the settled art is still there, bring it up again
        clearTimeout(gone.get(span));
        gone.delete(span);
        span.dataset.ascii = "";
        return;
      }
      const hit = cache.get(span);
      const made = hit?.w === span.offsetWidth ? hit.made : art(span);
      cache.set(span, { w: span.offsetWidth, made });
      const { lines, ramp, cell } = made;
      const pre = document.createElement("span");
      pre.setAttribute("aria-hidden", "true");
      pre.dataset.asciiArt = "";
      pre.style.fontSize = `${cell}px`;
      pre.textContent = lines.join("\n");
      span.append(pre);
      // the art is stretched to the word's own box, edge to edge, so nothing around the word moves
      pre.style.left = pre.style.top = "0";
      pre.style.transform = `scale(${span.offsetWidth / (pre.offsetWidth || 1)}, ${span.offsetHeight / (pre.offsetHeight || 1)})`;
      span.dataset.ascii = "";
      if (still) return;
      // each character settles at its own moment, sweeping left to right with a little scatter
      const dur = parseFloat(getComputedStyle(span).getPropertyValue("--dur-ascii")) || 260;
      const settle = lines.map((l) => Array.from(l, (_c, x) => ((x / l.length) * 0.65 + Math.random() * 0.35) * dur));
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = now - t0;
        pre.textContent = lines
          .map((l, y) => Array.from(l, (ch, x) => (t >= settle[y][x] || ch === " " ? ch : ramp[1 + ((Math.random() * (ramp.length - 1)) | 0)])).join(""))
          .join("\n");
        if (t < dur) raf.set(span, requestAnimationFrame(tick));
        else raf.delete(span);
      };
      raf.set(span, requestAnimationFrame(tick));
    };
    const leave = (e: PointerEvent) => {
      const span = (e.target as HTMLElement).closest<HTMLElement>("[data-w]");
      if (!span || span.dataset.ascii === undefined) return;
      delete span.dataset.ascii; // the letters fade back in over the art
      const fade = still ? 0 : parseFloat(getComputedStyle(span).getPropertyValue("--dur-ascii-fade")) || 0;
      gone.set(
        span,
        window.setTimeout(() => {
          cancelAnimationFrame(raf.get(span) ?? 0);
          raf.delete(span);
          gone.delete(span);
          span.querySelector("[data-ascii-art]")?.remove();
        }, fade),
      );
    };
    const spans = Array.from(el.querySelectorAll<HTMLElement>("[data-w]:not([data-word])"));
    spans.forEach((s) => {
      s.addEventListener("pointerenter", enter);
      s.addEventListener("pointerleave", leave);
    });
    return () => {
      raf.forEach((id) => cancelAnimationFrame(id));
      gone.forEach((id) => clearTimeout(id));
      spans.forEach((s) => {
        s.removeEventListener("pointerenter", enter);
        s.removeEventListener("pointerleave", leave);
        s.querySelector("[data-ascii-art]")?.remove();
        delete s.dataset.ascii;
      });
    };
  }, []);

  return (
    <h1 id="statement" ref={ref} className={className} aria-label={text}>
      <span>
        {words.map((word, i) => (
          <span key={i} data-w style={{ "--i": i } as CSSProperties}>
            {word}{" "}
          </span>
        ))}
      </span>
      <span>
        <span data-w data-word style={{ "--i": words.length } as CSSProperties}>
          {last.slice(0, fold)}
          <wbr />
          {last.slice(fold)}
          {Object.entries(blocks).map(([name, rows]) => (
            <span key={name} aria-hidden="true" data-block={name} style={{ "--cols": rows[0].length, "--rows": rows.length } as CSSProperties}>
              {rows.map((row, y) => (
                <span key={y} data-row={row} />
              ))}
            </span>
          ))}
        </span>
      </span>
    </h1>
  );
}
