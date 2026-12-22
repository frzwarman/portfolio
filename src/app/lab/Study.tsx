"use client";

import { useState, type ReactNode } from "react";
import s from "./lab.module.css";

/** One of the earlier studies: a band with its name, which opens. The study itself is made the first time it is. */
export function Study({ id, title, line, children }: { id: string; title: string; line: string; children: ReactNode }) {
  const [seen, setSeen] = useState(false);
  return (
    <details id={id} className={s.study} onToggle={(e) => e.currentTarget.open && setSeen(true)}>
      <summary>
        <h3>{title}</h3>
        <span className={s.about}>{line}</span>
        <i aria-hidden="true" />
      </summary>
      <div className={s.work}>{seen && children}</div>
    </details>
  );
}
