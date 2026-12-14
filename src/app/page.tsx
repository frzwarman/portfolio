import { About } from "@/components/home/About";
import { Contact } from "@/components/home/Contact";
import { LaptopHero } from "@/components/home/LaptopHero";
import { archive } from "@/config/portfolio";
import styles from "./page.module.css";

/** A link that leaves the site, named by its visible words plus a hidden note. */
function Out({ href, children }: { href: string; children: string }) {
  return (
    <a className={styles.view} href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M6 14 14 6M8 6h6v6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </a>
  );
}

/**
 * The archive, credited honestly, before the contact: the hero's closing step links here. A tile shows its real
 * screenshot where the repo has one; otherwise its face is its name set large on a flat colour. Tiles alternate in width and tilt.
 */
const shots: Record<
  string,
  { src: string; width: number; height: number; alt: string }
> = {
  Pokédex: {
    src: "/assets/images/pokedex.png",
    width: 800,
    height: 400,
    alt: "The Pokédex: a search box, a sort menu, type filters and a grid of coloured cards, one per Pokémon.",
  },
};

function EarlierWork() {
  return (
    <section
      id="earlier"
      className={styles.earlier}
      aria-labelledby="earlier-heading"
    >
      <div className={styles.earlierInner}>
        <header className={styles.earlierHead}>
          <h2 id="earlier-heading" className={styles.heading}>
            Earlier work
          </h2>
          <p className={styles.earlierLead}>
            Smaller pieces outside the four products, each credited as what it
            is.
          </p>
        </header>
        <ul className={styles.tiles} aria-labelledby="earlier-heading">
          {archive.map((entry, i) => (
            <li key={entry.name} className={styles.tile}>
              {shots[entry.name] ? (
                // eslint-disable-next-line @next/next/no-img-element -- a small fixed screenshot; nothing for the optimiser to do
                <img
                  className={styles.shot}
                  loading="lazy"
                  decoding="async"
                  src={shots[entry.name].src}
                  width={shots[entry.name].width}
                  height={shots[entry.name].height}
                  alt={shots[entry.name].alt}
                />
              ) : (
                <p className={styles.face} aria-hidden="true">
                  <span>{entry.name}</span>
                  <span className={styles.no}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </p>
              )}
              <div className={styles.body}>
                <h3 className={styles.name}>{entry.name}</h3>
                <p className={styles.note}>{entry.note}</p>
                <p className={styles.links}>
                  {entry.href && (
                    <Out href={entry.href}>{`Visit ${entry.name}`}</Out>
                  )}
                  {entry.repository && (
                    <Out
                      href={entry.repository}
                    >{`View the source of ${entry.name}`}</Out>
                  )}
                </p>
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
      <div className={styles.rest}>
        <About />
      </div>
      <EarlierWork />
      <Contact />
    </main>
  );
}
