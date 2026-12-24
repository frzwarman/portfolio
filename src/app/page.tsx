import type { CSSProperties } from "react";
import { About } from "@/components/home/About";
import { CaseLink } from "@/components/home/CaseLink";
import { Contact } from "@/components/home/Contact";
import { LaptopHero, whole } from "@/components/home/LaptopHero";
import { archive } from "@/config/portfolio";
import { SoundKey } from "@/sound/SoundKey";
import { EarlierLoop } from "./EarlierLoop";
import styles from "./page.module.css";

/** A link that leaves the site. Its visible word is the action; the rest of its name is for screen readers only, so the tile prints the piece's name once. `whole` stretches it over its tile. */
function Out({ href, before = "", verb, rest, whole }: { href: string; before?: string; verb: string; rest: string; whole?: boolean }) {
  const more = `${rest} (opens in a new tab)`;
  return (
    // named whole: between its parts a browser reads a space, and there is none before a colon
    <a className={whole ? `${styles.view} ${styles.whole}` : styles.view} href={href} target="_blank" rel="noreferrer" aria-label={before + verb + more}>
      {before && <span className="sr-only">{before}</span>}
      {verb}
      <span className="sr-only">{more}</span>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M6 14 14 6M8 6h6v6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  );
}

/**
 * Earlier work, each piece credited as what it is, before the contact. It is still night: pieces with a recording hang on
 * the wall as large prints whose picture plays under the hand, the two products with a case study first and nearest; a
 * piece without a recording is its name. The whole piece is its first link (the case study, else the live site, else the
 * source), so each address is one stop on the keyboard; the other links sit above it.
 */
function EarlierWork() {
  return (
    <section id="earlier" className={styles.earlier} aria-labelledby="earlier-heading">
      <div className={styles.earlierInner}>
        <header className={styles.earlierHead}>
          <h2 id="earlier-heading" className={styles.heading}>
            Earlier work
          </h2>
          <p className={styles.earlierLead}>SiteOS and Pixy are full products, each with a case study. The other four are smaller pieces, each credited as what it is.</p>
        </header>
        <ul className={styles.tiles} aria-labelledby="earlier-heading">
          {archive.map(({ slug, name, note, href, gated, verb, repository, loop }, i) => (
            // the id is on the tile, which hangs straight, so a link to it lands in the same place whatever the print's tilt
            <li key={name} id={slug} className={`${styles.tile} ${loop ? styles.reel : styles.type} ${slug ? styles.near : ""}`} style={{ "--over": archive.length - i } as CSSProperties}>
              {slug && <span id={`project-${slug}`} className={styles.anchor} />}
              <div className={styles.card}>
                {loop && (
                  <div className={styles.screen}>
                    <EarlierLoop src={loop.src} poster={loop.poster} name={name} />
                  </div>
                )}
                <div className={styles.body}>
                  {/* a product's name carries over into its study's title, as the film's cards' do */}
                  <h3 className={styles.name} style={slug ? { viewTransitionName: `name-${slug}` } : undefined}>
                    {name.split(/(é)/).map((part) =>
                      part === "é" ? (
                        <span key={part} className={styles.acute}>
                          <span>é</span>
                        </span>
                      ) : (
                        part
                      ),
                    )}
                  </h3>
                  <p className={styles.note}>{whole(note)}</p>
                  {slug ? (
                    <p className={styles.links}>
                      <CaseLink className={`${styles.view} ${styles.whole}`} href={`/projects/${slug}`}>
                        <span className="sr-only">Read the </span>case study<span className="sr-only"> of {name}</span>
                      </CaseLink>
                      {href && <Out href={href} before="Open the " verb={gated ? "live app (sign-in)" : "live demo"} rest={` of ${name}`} />}
                      {repository && <Out href={repository} before="View the " verb="source" rest={` of ${name}`} />}
                    </p>
                  ) : (
                    <p className={styles.links}>
                      {href && <Out whole href={href} {...(verb ? { verb, rest: `: ${name}` } : { before: "Open the ", verb: "live demo", rest: ` of ${name}` })} />}
                      {repository && <Out whole={!href} href={repository} before="View the " verb="source" rest={` of ${name}`} />}
                    </p>
                  )}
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
      <Contact />
      <SoundKey className={styles.sound} />
    </main>
  );
}
