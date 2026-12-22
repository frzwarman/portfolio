"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PART } from "@/laptop/film";
import styles from "./Contact.module.css";

const WORD = Array.from("hello");

/** A token's duration (ms or s) in milliseconds; `fallback` where there is no computed style (tests). */
function ms(name: string, fallback: number) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(v);
  return Number.isNaN(n) ? fallback : /ms$/.test(v) ? n : n * 1000;
}

/** A cap moved: the sound, when it is on, plays its note. */
const note = (index: number, strength: number) => window.dispatchEvent(new CustomEvent(PART, { detail: { index, count: WORD.length, strength } }));

/**
 * HELLO in the laptop's own caps, over what `children` say, and the ways to write. The caps are a toy: they go down
 * under the pointer, the finger and the visitor's own keys, and the whole word, pressed in order, copies the address.
 * The Copy button does the same for everyone, so the caps are hidden from assistive technology and are no tab stops.
 */
export function Hello({ address, children, ways }: { address: string; children: ReactNode; ways: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const spelled = useRef(0); // letters of the word pressed in order so far
  const clear = useRef<number>();
  const [status, setStatus] = useState("");

  const slots = () => Array.from(row.current?.children ?? []) as HTMLElement[]; // none: a key let go as the page is being left
  const down = (i: number) => {
    slots()[i].dataset.down = "";
    note(i, 1);
  };
  /** Lets go of one letter's caps, or of all of them. */
  const up = (letter?: string) => slots().forEach((slot, i) => (!letter || WORD[i] === letter) && delete slot.dataset.down);

  const copy = async () => {
    window.clearTimeout(clear.current);
    setStatus(""); // cleared first so a second copy is announced again
    try {
      await navigator.clipboard.writeText(address);
      setStatus(`Copied ${address}`);
    } catch {
      setStatus("Copying was blocked. Select the address above and copy it by hand.");
    }
    clear.current = window.setTimeout(() => setStatus(""), ms("--contact-status-hold", 6000));
  };
  const spell = (letter: string) => {
    spelled.current = WORD[spelled.current] === letter ? spelled.current + 1 : Number(letter === WORD[0]);
    if (spelled.current < WORD.length) return;
    spelled.current = 0;
    row.current!.dataset.move = "";
    void row.current!.offsetWidth; // a second wave starts from the beginning
    row.current!.dataset.move = "wave";
    void copy();
  };

  useEffect(() => () => window.clearTimeout(clear.current), []);

  // the caps stay away until the row first comes into view, then drop in, once
  useEffect(() => {
    const el = row.current!;
    if (typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // already on screen, as after a reload here
    el.dataset.move = "wait";
    const io = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        await Promise.allSettled(Array.from(el.querySelectorAll("img"), (img) => img.decode())); // a jump here outruns the lazy pictures
        el.dataset.move = "drop";
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // the visitor's own keys, while the section is on screen. A letter only moves a cap: it is never taken from the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const letter = e.key.toLowerCase();
      if (e.type === "keyup") return up(letter);
      if (e.metaKey || e.ctrlKey || e.altKey) return up(); // a Mac sends no keyup for a letter let go under Command
      if (e.repeat || e.defaultPrevented || letter.length > 1) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      const { top, bottom } = row.current!.parentElement!.getBoundingClientRect();
      if (bottom < 0 || top > window.innerHeight) return;
      const i = WORD[spelled.current] === letter ? spelled.current : WORD.indexOf(letter);
      if (i >= 0) down(i);
      spell(letter);
    };
    const letGo = () => up();
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", letGo);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", letGo);
    };
  });

  return (
    <>
      <div ref={row} className={styles.hello} aria-hidden="true">
        {WORD.map((letter, i) => {
          const picture = { src: `/laptop/keys/${letter}.webp?v=3`, srcSet: `/laptop/keys/${letter}-s.webp?v=3 320w, /laptop/keys/${letter}.webp?v=3 700w`, sizes: "(width < 40rem) 30vw, 22vw", width: 700, height: 659, loading: "lazy", decoding: "async", draggable: false } as const;
          return (
            <span
              key={i}
              className={styles.slot}
              style={{ "--i": i } as CSSProperties}
              onPointerEnter={(e) => e.pointerType === "mouse" && note(i, 0.3)}
              onPointerDown={() => down(i)}
              onPointerUp={() => up()}
              onPointerLeave={() => up()}
              onPointerCancel={() => up()}
              onClick={() => spell(letter)} // not on the way down: a browser lets a finger copy only once it is lifted
            >
              <span
                className={styles.key}
                onAnimationStart={() => row.current!.dataset.move === "wave" && note(i, 0.7)}
                onAnimationEnd={() => {
                  if (row.current!.dataset.move === "drop") note(i, 0.7);
                  if (i === WORD.length - 1) delete row.current!.dataset.move;
                }}
              >
                <img className={styles.base} alt="" {...picture} />
                <img className={styles.cap} alt="" {...picture} />
              </span>
            </span>
          );
        })}
      </div>
      <div className={styles.body} data-copied={status.startsWith("Copied") || undefined}>
        {children}
        <p role="status" className={styles.status}>
          {status}
        </p>
        <ul className={styles.ways}>
          <li>
            <button type="button" className={styles.way} onClick={copy}>
              Copy the address
            </button>
            <p className={styles.handle}>or press H E L L O</p>
          </li>
          {ways}
        </ul>
      </div>
    </>
  );
}
