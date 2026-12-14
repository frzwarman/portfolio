"use client";

import { useEffect, useRef } from "react";

/**
 * The statement, one word per span. The words type in one after another (a short step each, like keys); the timing
 * is the --dur-type-* tokens. The text is in the HTML from the first byte; reduced motion gets it still.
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
