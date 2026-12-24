"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { PLAY, type PlayEvent } from "@/laptop/film";
import { WORD, WORLDS, type World } from "@/laptop/worlds";
import { corners, heldAt, lay, show, type Overlays, type Place } from "./overlay";
import s from "./LaptopStage.module.css";

const press = (slug: World) => (e: MouseEvent<HTMLButtonElement>) =>
  e.currentTarget.dispatchEvent(new CustomEvent(PLAY, { bubbles: true, detail: { slug } }) satisfies PlayEvent);

/**
 * Each world is signed with a word in the laptop's loose caps. One button lies over it, so a press, a tap or the
 * keyboard plays the world's trick (the stage's engine listens for PLAY); typing the word does the same. The first
 * world a mouse reaches says so on a chip beside the caps, until the word has been played or the world is left.
 */
export function WordKeys({ on }: { on: Overlays }) {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = layer.current!;
    const buttons = Array.from(root.querySelectorAll("button"));
    const hint = root.lastElementChild as HTMLElement;
    let world: World | undefined;
    let hinted: World | "told" | undefined;

    const place: Place = (v, anchor) => {
      world = anchor ? heldAt(v) : undefined;
      if (hinted && hinted !== world) hinted = "told";
      hinted ??= world;
      let hinting = false;
      for (const button of buttons) {
        const slug = button.dataset.word as World;
        const at = slug === world ? corners(`word.${slug}`, anchor) : null;
        if (at && slug === hinted) {
          hint.style.transform = `translate(${at[2]}px, ${Math.min(at[1], at[3])}px)`;
          hinting = true;
        }
        show(button, at !== null && lay(button, at));
      }
      hint.toggleAttribute("data-on", hinting);
    };
    const told = () => {
      hinted = "told";
      hint.removeAttribute("data-on");
    };
    const onKey = (e: KeyboardEvent) => {
      if (world && world === hinted && e.key.toUpperCase() === WORD[world].slice(-1)) told();
    };

    on.add(place);
    root.addEventListener(PLAY, told);
    window.addEventListener("keydown", onKey);
    return () => {
      on.delete(place);
      root.removeEventListener(PLAY, told);
      window.removeEventListener("keydown", onKey);
    };
  }, [on]);

  return (
    <div ref={layer} className={s.words}>
      {WORLDS.map((slug) => (
        <button key={slug} type="button" className={s.word} data-word={slug} aria-label={`Play the keys: ${slug === "atlas" ? "ESC" : ""}${WORD[slug]}`} style={{ visibility: "hidden" }} onClick={press(slug)} />
      ))}
      <span className={s.hint} aria-hidden="true">
        <span>type it</span>
      </span>
    </div>
  );
}
