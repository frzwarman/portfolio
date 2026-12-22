"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SUN } from "@/components/projects/ascii";
import { contacts, owner } from "@/config/portfolio";
import styles from "./Footer.module.css";

/** Email first, then the two profiles: every page, the lab and the 404 included, ends somewhere you can write. */
const ways = ["Email", "GitHub", "LinkedIn"].map((value) => contacts.find((c) => c.value === value)!);

/** Every page ends on the red esc key, the way back. The home page has just given the ways to write (Contact), so only the other pages repeat them. */
export function Footer() {
  const home = usePathname() === "/";
  // On the page itself a plain link: the keyboard's focus follows its jump, as in the header. It says #top from the other
  // pages too: at a bare "/" the next Tab went on from where this link had been, at the foot of the home page.
  const Back = home ? "a" : Link;
  const cap = useRef<HTMLImageElement>(null);

  // the visitor's own Escape presses it too, while it is on screen and nothing else has used the key; it goes on the way up, like a key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = cap.current;
      if (e.key !== "Escape" || !key) return;
      if (e.type === "keyup") {
        if (!("down" in key.dataset)) return;
        delete key.dataset.down;
        return key.click();
      }
      if (e.repeat || e.defaultPrevented || (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      if (key.getBoundingClientRect().top < window.innerHeight) key.dataset.down = "";
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, []);

  return (
    <footer className={styles.footer}>
      {!home && (
        <div className={styles.write}>
          <p className={styles.signoff}>Say hello any time.</p>
          <ul className={styles.links}>
            {ways.map((c) => (
              <li key={c.href}>
                <a className={styles.link} href={c.href} {...(c.value === "Email" ? {} : { target: "_blank", rel: "noreferrer" })}>
                  {c.value === "Email" ? c.href.replace(/^mailto:/, "") : c.value}
                  {c.value !== "Email" && <span className="sr-only"> (opens in a new tab)</span>}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* the year is the build's: a page opened after New Year keeps it instead of failing to match */}
      <p className={styles.credit} suppressHydrationWarning>
        {owner.name}, {new Date().getFullYear()}
      </p>
      <Back className={styles.esc} href="/#top">
        <pre className={styles.sun} aria-hidden="true">{SUN}</pre>
        <img ref={cap} className={styles.cap} src="/laptop/keys/esc.webp?v=3" srcSet="/laptop/keys/esc-s.webp?v=3 320w, /laptop/keys/esc.webp?v=3 700w" sizes="(width < 40rem) 46vw, 18rem" width={700} height={428} alt="" loading="lazy" decoding="async" draggable={false} />
        <span className={styles.back}>{home ? "Back to the top" : "Back to the laptop"}</span>
      </Back>
    </footer>
  );
}
