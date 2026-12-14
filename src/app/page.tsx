import { About } from "@/components/home/About";
import { Contact } from "@/components/home/Contact";
import { ExternalLink, LaptopHero } from "@/components/home/LaptopHero";
import { archive } from "@/config/portfolio";
import styles from "./page.module.css";

/** The archive, credited honestly, as its own short section after the contact: the hero's closing step links here. */
function EarlierWork() {
  return (
    <section id="earlier" className={styles.earlier} aria-labelledby="earlier-heading">
      <h2 id="earlier-heading" className={styles.heading}>
        Earlier work
      </h2>
      <ul className={styles.archive} aria-labelledby="earlier-heading">
        {archive.map((entry) => (
          <li key={entry.name}>
            <p>
              <strong>{entry.name}.</strong> {entry.note}
            </p>
            <p className={styles.links}>
              {entry.href && <ExternalLink href={entry.href}>Visit {entry.name}</ExternalLink>}
              {entry.repository && <ExternalLink href={entry.repository}>View the source of {entry.name}</ExternalLink>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Home() {
  return (
    <main id="main" data-ground="cabin">
      <LaptopHero />
      <div className={styles.rest}>
        <About />
        <Contact />
      </div>
      <EarlierWork />
    </main>
  );
}
