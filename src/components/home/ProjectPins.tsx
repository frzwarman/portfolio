"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { projects } from "@/config/portfolio";
import { corners, lay, show, sizeOf, type Overlays, type Place } from "./overlay";
import s from "./LaptopStage.module.css";

/**
 * A link to each project, laid over something of its own in the picture: its scattered window (`win`) or its sticker on
 * the shut lid (`stk`). Its name tag, in the project's face and colour, stays square to the screen beside it. The
 * links are there, and in the tab order, only while `when` says so and the scene is live. An earlier one lies over a later
 * one: Atlas's plane lies aslant on the lid, and the empty corners of its box reach over its neighbours.
 */
export function ProjectPins({ of, when, on }: { of: "win" | "stk"; when: (v: number) => boolean; on: Overlays }) {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = layer.current!;
    const links = Array.from(root.querySelectorAll("a"));
    const place: Place = (v, anchor) => {
      const now = anchor && when(v) ? anchor : null;
      for (const link of links) {
        const tag = link.nextElementSibling as HTMLElement;
        const at = corners(`${of}.${link.dataset.pin}`, now);
        if (at) {
          // above a window's corner; under a sticker's lower edge, clear of the statement; and whole on the screen
          const { w, h } = sizeOf(tag);
          const [x, y] = of === "win" ? [at[0], Math.min(at[1], at[3]) - h] : [(at[4] + at[6] - w) / 2, Math.max(at[5], at[7])];
          tag.style.transform = `translate(${Math.max(0, Math.min(x, sizeOf(root).w - w))}px, ${Math.max(0, y)}px)`;
        }
        const laid = at !== null && lay(link, at); // last: a small one is grown into a target
        show(link, laid);
        show(tag, laid);
      }
    };
    on.add(place);
    return () => void on.delete(place);
  }, [of, when, on]);

  return (
    <div ref={layer} className={`${s.pins} ${s[of]}`} data-pins={of}>
      {projects.map((project, i) => [
        <a key={project.slug} className={s.pin} href={`/#${project.slug}`} data-pin={project.slug} aria-label={`Go to ${project.name}`} style={{ visibility: "hidden", zIndex: -i }}>
          <span className={s.plate} />
        </a>,
        // a big tag looks like something to press, so it is: it presses the link it names
        <span
          key={`${project.slug}-tag`}
          className={s.tag}
          aria-hidden="true"
          style={{ visibility: "hidden", "--key": `var(--world-${project.slug})`, "--legend": `var(--legend-${project.slug})` } as CSSProperties}
          onClick={(e) => (e.currentTarget.previousElementSibling as HTMLElement).click()}
        >
          <span className={s.name} style={{ fontFamily: `var(--f-${project.slug})` }}>
            {project.name}
          </span>
        </span>,
      ])}
    </div>
  );
}
