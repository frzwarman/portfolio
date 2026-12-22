"use client";

import { useEffect, useRef, useState } from "react";

/** On a narrow screen the index is one row that scrolls sideways: brings a key to its middle. */
const centre = (row: HTMLElement, key: HTMLElement) => (row.scrollLeft = key.offsetLeft - (row.clientWidth - key.offsetWidth) / 2);

/** The section index. The key of the section on screen is lit, as on the home page's Touch Bar. */
export function CaseIndex({ sections }: { sections: readonly (readonly [id: string, title: string])[] }) {
  const nav = useRef<HTMLElement>(null);
  const [at, setAt] = useState("");

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    // a line a third of the way down the screen: the section it runs through is the one being read
    const io = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && setAt(entry.target.id)),
      { rootMargin: "-33% 0px -66% 0px" },
    );
    sections.forEach(([id]) => io.observe(document.getElementById(id)!));
    return () => io.disconnect();
  }, [sections]);

  useEffect(() => {
    const key = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (key) centre(nav.current!, key);
  }, [at]);

  return (
    // the keyboard's focus only: a row that moves under a pointer's press loses the click
    <nav ref={nav} className="case-index" aria-label="Case study sections" onFocus={(e) => e.target.matches(":focus-visible") && centre(e.currentTarget, e.target)}>
      {sections.map(([id, title]) => (
        <a key={id} href={`#${id}`} aria-current={id === at ? "location" : undefined}>
          {title}
        </a>
      ))}
    </nav>
  );
}
