import type { Metadata } from "next";
import { FOUR } from "@/components/projects/ascii";
import { LostKey } from "./LostKey";
import styles from "./not-found.module.css";

export const metadata: Metadata = { title: "Page not found" };

/** Every 404, a study that is not there included: this is where the red esc key ended up, in place of the nought. */
export default function NotFound() {
  return (
    <main id="main" className={styles.lost} data-ground="poster">
      <h1 className="sr-only">Page not found</h1>
      <div className={styles.no}>
        <pre aria-hidden="true">{FOUR}</pre>
        <LostKey className={styles.key} />
        <pre aria-hidden="true">{FOUR}</pre>
      </div>
      <p className={styles.say}>The esc key got lost here too: press it and you both go home.</p>
    </main>
  );
}
