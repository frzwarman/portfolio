import { experience, owner, projects } from "@/config/portfolio";
import styles from "./Hero.module.css";
import { HeroPapers } from "./HeroPapers";

const now = experience[0];

function Arrow() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The counter: the statement, who is speaking, the four routes, and the papers. All server-rendered. */
export function Hero() {
  return (
    <section id="top" className={styles.hero} aria-labelledby="statement">
      <div className={styles.inner}>
        <h1 id="statement" className={styles.statement}>
          {owner.statement}
        </h1>

        <dl className={styles.owner}>
          <div className={styles.field}>
            <dt>Title</dt>
            <dd>
              {owner.title}
              <small>{owner.subtitle}</small>
            </dd>
          </div>
          <div className={styles.field}>
            <dt>City</dt>
            <dd>
              {owner.city}
              <small>{owner.country}</small>
            </dd>
          </div>
          <div className={styles.field}>
            <dt>Now</dt>
            <dd>
              {now.role}
              <small>{now.company}</small>
            </dd>
          </div>
        </dl>

        <p className={styles.shelfHint} aria-hidden="true">
          <span>Papers on the counter</span>
          <span className={styles.swipe}>
            Swipe
            <Arrow />
          </span>
        </p>

        <HeroPapers />

        <ul className={styles.index} aria-label="Four products, each with the paper it replaced">
          {projects.map((project, i) => (
            <li key={project.slug}>
              <a href={`/#${project.slug}`}>
                <span className={styles.n} aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <b className={styles.name}>{project.name}</b>
                <span className="sr-only">, </span>
                <span className={styles.paper}>{project.paper.name}</span>
                <Arrow />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
