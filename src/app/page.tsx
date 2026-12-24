import { About } from "@/components/home/About";
import { Atlas } from "@/components/home/Atlas";
import { Contact } from "@/components/home/Contact";
import { LaptopHero, whole } from "@/components/home/LaptopHero";
import { archive } from "@/config/portfolio";
import { SoundKey } from "@/sound/SoundKey";
import { EarlierLoop } from "./EarlierLoop";
import styles from "./page.module.css";

/** A link that leaves the site. Its visible word is the action; the piece's name follows for screen readers only, so the tile prints the name once. `whole` stretches it over its tile. */
function Out({ href, verb, rest, whole }: { href: string; verb: string; rest: string; whole?: boolean }) {
  const more = `${rest} (opens in a new tab)`;
  return (
    // named whole: between its parts a browser reads a space, and there is none before a colon
    <a className={whole ? `${styles.view} ${styles.whole}` : styles.view} href={href} target="_blank" rel="noreferrer" aria-label={verb + more}>
      {verb}
      <span className="sr-only">{more}</span>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M6 14 14 6M8 6h6v6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  );
}

/**
 * The archive, credited honestly, before the contact: the hero's closing step links here. It is still night: pieces
 * with a recording hang on the wall as large prints whose picture plays under the hand; pieces with only a repository
 * are their names. The whole piece is its first link (the live site, else the source), so each address is one stop on
 * the keyboard; a second link sits above it.
 */
function EarlierWork() {
  return (
    <section id="earlier" className={styles.earlier} aria-labelledby="earlier-heading">
      <div className={styles.earlierInner}>
        <header className={styles.earlierHead}>
          <h2 id="earlier-heading" className={styles.heading}>
            Earlier work
          </h2>
          <p className={styles.earlierLead}>Smaller pieces outside the five products, each credited as what it is.</p>
        </header>
        <ul className={styles.tiles} aria-labelledby="earlier-heading">
          {archive.map((entry) => (
            <li key={entry.name} className={`${styles.tile} ${entry.loop ? styles.reel : styles.type}`}>
              <div className={styles.card}>
                {entry.loop && (
                  <div className={styles.screen}>
                    <EarlierLoop src={entry.loop.src} poster={entry.loop.poster} name={entry.name} />
                  </div>
                )}
                <div className={styles.body}>
                  <h3 className={styles.name}>
                    {entry.name.split(/(é)/).map((part) =>
                      part === "é" ? (
                        <span key={part} className={styles.acute}>
                          <span>é</span>
                        </span>
                      ) : (
                        part
                      ),
                    )}
                  </h3>
                  <p className={styles.note}>{whole(entry.note)}</p>
                  <p className={styles.links}>
                    {entry.href && <Out whole href={entry.href} verb={entry.verb ?? "Visit"} rest={`${entry.verb ? ":" : ""} ${entry.name}`} />}
                    {entry.repository && <Out whole={!entry.href} href={entry.repository} verb="View the source" rest={` of ${entry.name}`} />}
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <main id="main" data-ground="cabin">
      <LaptopHero />
      <About />
      <EarlierWork />
      <Atlas />
      <Contact />
      <SoundKey className={styles.sound} />
    </main>
  );
}
