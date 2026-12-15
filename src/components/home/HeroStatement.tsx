"use client";

import { useEffect, useRef } from "react";

/**
 * The statement, one word per span. The words type in one after another (a short step each, like keys); the timing
 * is the --dur-type-* tokens. The text is in the HTML from the first byte; reduced motion gets it still.
 *
 * Under a fine pointer, the word the cursor is on turns into black and white ASCII art drawn from its own letter
 * shapes (the sticker word as a solid block with the letters cut out). The art cross-fades with the letters, its
 * characters settling in a sweep from the left; leaving fades it back out, and coming back before that is done picks it up again.
 * The real word stays in the DOM underneath, so reading and copying are untouched.
 */
export function HeroStatement({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const words = text.split(" ");

  useEffect(() => {
    const el = ref.current;
    if (!el || !el.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.live = "";
    // the tokens are written in ms, so parseFloat reads them as such
    const css = getComputedStyle(el);
    const ms = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
    const [key, delay, stagger] = [ms("--dur-type-key"), ms("--dur-type-delay"), ms("--dur-type-stagger")];
    const spans = Array.from(el.querySelectorAll<HTMLElement>("[data-w]"));
    const anims = spans.map((span, i) =>
      span.animate(
        [
          { opacity: 0, clipPath: "inset(0 100% 0 0)" },
          { opacity: 1, clipPath: "inset(0 0% 0 0)" },
        ],
        { duration: key, delay: delay + i * stagger, easing: "steps(6, end)", fill: "backwards" },
      ),
    );
    return () => {
      anims.forEach((a) => a.cancel());
      delete el.dataset.live;
    };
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

    const art = (span: HTMLElement, sticker: boolean) => {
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
      if (sticker) {
        // the sticker: a solid block with the letters knocked out
        const r = parseFloat(cs.borderTopLeftRadius) || 0;
        ctx.beginPath();
        ctx.roundRect(0, 0, w, h, r);
        ctx.fill();
        ctx.globalCompositeOperation = "destination-out";
      }
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      // the letters are drawn where the real ones sit: on the word's own baseline, found with a probe set on it
      const probe = document.createElement("i");
      probe.style.cssText = "display:inline-block;width:0;height:0";
      span.prepend(probe);
      const base = probe.getBoundingClientRect().bottom - span.getBoundingClientRect().top;
      probe.remove();
      ctx.textBaseline = "alphabetic";
      const word = (span.firstChild?.textContent ?? "").trim().toUpperCase();
      ctx.fillText(word, parseFloat(cs.paddingLeft) + (parseFloat(cs.borderLeftWidth) || 0), base);
      ctx.globalCompositeOperation = "source-over";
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
      const sticker = span === span.parentElement?.lastElementChild;
      const hit = cache.get(span);
      const made = hit?.w === span.offsetWidth ? hit.made : art(span, sticker);
      cache.set(span, { w: span.offsetWidth, made });
      const { lines, ramp, cell } = made;
      const pre = document.createElement("span");
      pre.setAttribute("aria-hidden", "true");
      pre.dataset.asciiArt = "";
      pre.style.fontSize = `${cell}px`;
      pre.textContent = lines.join("\n");
      span.append(pre);
      // the art is stretched to the word's own box, edge to edge, so nothing around the word moves
      const bw = parseFloat(getComputedStyle(span).borderLeftWidth) || 0;
      const bt = parseFloat(getComputedStyle(span).borderTopWidth) || 0;
      pre.style.left = `${-bw}px`;
      pre.style.top = `${-bt}px`;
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
    const spans = Array.from(el.querySelectorAll<HTMLElement>("[data-w]"));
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
    <h1 id="statement" ref={ref} className={className}>
      {words.map((word, i) => (
        <span key={i} data-w>
          {word}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </h1>
  );
}
