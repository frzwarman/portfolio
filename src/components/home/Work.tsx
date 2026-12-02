import Link from "next/link";
import { archive, projects } from "@/config/portfolio";
import { TakarTurn } from "@/turn/takar/TakarTurn";
import styles from "./home.module.css";

/** A link that leaves the site: new tab, no referrer, and its name says so. */
export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className={styles.link} href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function Work() {
  return (
    <section id="work" className={styles.section} aria-labelledby="work-heading">
      <span id="projects" />
      <h2 id="work-heading" className={styles.heading}>Work</h2>
      {projects.map((project, i) => {
        const name = (
          <h3 id={`${project.slug}-name`} className={styles.productName}>
            <span className={styles.productNo} aria-hidden="true">
              {String(i + 1).padStart(2, "0")} ·
            </span>{" "}
            {project.name}
          </h3>
        );
        return (
        <article key={project.slug} id={project.slug} className={styles.product} aria-labelledby={`${project.slug}-name`}>
          <span id={`project-${(project.formerly ?? project.name).toLowerCase()}`} />
          {project.slug !== "takar" && name}
          {project.slug === "takar" ? (
            <TakarTurn
              copy={
                <>
                  {name}
                  {project.formerly && <p className={styles.soft}>Earlier name: {project.formerly}</p>}
                  <p className={styles.text}>{project.line}</p>
                  <ul className={styles.list} aria-label={`${project.name} facts`}>
                    {project.facts.map((fact) => <li key={fact}>{fact}</li>)}
                  </ul>
                  <p className={styles.links}>
                    <Link className={styles.link} href={`/projects/${project.slug}`}>Read the case study</Link>
                    <ExternalLink href={project.href}>Open the live demo of {project.name}</ExternalLink>
                  </p>
                </>
              }
            />
          ) : (
            <>
              {project.formerly && <p className={styles.soft}>Earlier name: {project.formerly}</p>}
              <p className={styles.type}>{project.type}</p>
              <p className={styles.text}>{project.description}</p>
              <ul className={styles.list} aria-label={`${project.name} facts`}>
                {project.facts.map((fact) => <li key={fact}>{fact}</li>)}
              </ul>
            </>
          )}
          <p className={styles.text}>
            <strong>Paper:</strong> {project.paper.name}. {project.paper.note}
          </p>
          <ul className={styles.stack} aria-label={`${project.name} stack`}>
            {project.stack.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <p className={styles.links}>
            {project.slug !== "takar" && (
              <>
                <Link className={styles.link} href={`/projects/${project.slug}`}>Read the case study</Link>
                <ExternalLink href={project.href}>Open the live demo of {project.name}</ExternalLink>
              </>
            )}
            {project.repository && <ExternalLink href={project.repository}>View the source of {project.name}</ExternalLink>}
          </p>
        </article>
        );
      })}

      <h3 id="archive-heading" className={styles.subheading}>Earlier work</h3>
      <ul className={styles.list} aria-labelledby="archive-heading">
        {archive.map((entry) => (
          <li key={entry.name}>
            <p className={styles.text}>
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
