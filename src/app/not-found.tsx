import type { Metadata } from "next";
import Link from "next/link";
import styles from "./not-found.module.css";

export const metadata: Metadata = { title: "Page not found" };

/** The 404: a nod to the old Jedi line, and a small flat planet with nothing on it. */
export default function NotFound() {
  return (
    <main id="main" className={styles.nf}>
      <div className={styles.copy}>
        <p className={styles.sticker}>Error 404</p>
        <h1 className={styles.title}>This is not the page you are looking for.</h1>
        <p className={styles.text}>The address leads nowhere. Everything that exists is on the machine.</p>
        <div className={styles.actions}>
          <Link className={styles.btn} href="/">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M16 10H5M9 5.5 4.5 10 9 14.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Back to the laptop
          </Link>
          <Link className={styles.link} href="/#work">
            See the work
          </Link>
        </div>
      </div>

      <svg
        className={styles.planet}
        viewBox="0 0 200 200"
        aria-hidden="true"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle className={styles.body} cx="100" cy="100" r="60" />
        <path className={styles.crater} d="M72 84a10 10 0 1 0 0.1 0zM118 124a7 7 0 1 0 0.1 0z" />
        <path d="M18 120c20 28 150 0 164-48" fill="none" strokeWidth="6" />
        <path className={styles.star} d="M34 30l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM168 150l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
      </svg>
    </main>
  );
}
