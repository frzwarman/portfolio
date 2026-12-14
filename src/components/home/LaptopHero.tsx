import type { CSSProperties, ReactNode } from "react";
import { experience, owner, projects } from "@/config/portfolio";
import { STEPS, type StepId } from "@/laptop/beats";
import { CaseLink } from "./CaseLink";
import { email } from "./Contact";
import { HeroStatement } from "./HeroStatement";
import { LaptopStage } from "./LaptopStage";
import styles from "./LaptopHero.module.css";

const now = experience[0];

/** A step's share of the show: from its own `from` to the next step's (the last runs to 1). CSS multiplies it by --laptop-len. */
function span(id: StepId): CSSProperties {
  const i = STEPS.findIndex((step) => step.id === id);
  const next = STEPS[i + 1]?.from ?? 1;
  return {
    "--span": Number((next - STEPS[i].from).toFixed(4)),
  } as CSSProperties;
}

/** A link that leaves the site: new tab, no referrer, and its name says so. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className={styles.link} href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** A frame of the show as a still, for the flow layout only (the pinned layouts never show it, so it never loads there). */
function Still({ name }: { name: string }) {
  return (
    <picture className={styles.still}>
      <source media="(aspect-ratio < 8/7)" srcSet={`/laptop/tall/${name}.webp`} width={810} height={1440} />
      <img src={`/laptop/wide/${name}.webp`} width={1440} height={810} alt="" loading="lazy" decoding="async" />
    </picture>
  );
}

/**
 * The home page's hero: a pinned stage with the laptop, and a track of text steps scrolling over it.
 *
 * Each step is as tall as its share of the scroll (--span x --laptop-len) and holds one sticky dock, so its text
 * docks when p reaches the step's `from`, holds, and is pushed out by the next step. CSS alone chooses the layout
 * (flow, wide or tall) and publishes it on the pin as --laptop-layout; no script moves the text.
 */
export function LaptopHero() {
  return (
    <div className={styles.pin} data-laptop-pin>
      <div className={styles.stage}>
        <LaptopStage />
      </div>

      <div className={styles.track}>
        <section id="top" data-step="intro" className={styles.step} style={span("intro")} aria-labelledby="statement">
          <div className={`${styles.dock} ${styles.intro}`}>
            <HeroStatement text={owner.statement} className={styles.statement} />
            <div className={styles.foot}>
              <div>
                <p className={styles.lede}>
                  Four products for cafes, households, small shops and personal photos. I was the sole developer on each.
                </p>
                <p className={styles.cue}>Scroll to open it</p>
                <p className={styles.note}>On the lid: the four papers these products replaced.</p>
              </div>
              <dl className={styles.owner}>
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
            </div>
          </div>
        </section>

        <section id="work" aria-labelledby="work-heading">
          <span id="projects" className={styles.anchor} />
          <div data-step="work" className={styles.step} style={span("work")}>
            <div className={`${styles.dock} ${styles.work}`}>
              <h2 id="work-heading" className={styles.heading}>
                Work
              </h2>
              <p className={styles.lede}>Four products, taken out of the machine one at a time.</p>
            </div>
          </div>

          {projects.map((project, i) => (
            <article
              key={project.slug}
              id={project.slug}
              data-step={project.slug}
              className={styles.step}
              style={span(project.slug as StepId)}
              aria-labelledby={`${project.slug}-name`}
            >
              <span id={`project-${(project.formerly ?? project.name).toLowerCase()}`} className={styles.anchor} />
              <Still name={project.slug} />
              <div className={`${styles.dock} ${styles.card}`}>
                <h3 id={`${project.slug}-name`} className={styles.name}>
                  <span className={styles.no} aria-hidden="true">
                    {String(i + 1).padStart(2, "0")} ·
                  </span>{" "}
                  {/* each product's display face is a token: --f-takar, --f-arus, --f-siteos, --f-pixy */}
                  {/* named for the view transition into the case study, whose title carries the same name */}
                  <span style={{ fontFamily: `var(--f-${project.slug})`, viewTransitionName: `name-${project.slug}` }}>{project.name}</span>
                </h3>
                <p className={styles.line}>{project.line}</p>
                {/* on a phone the links shorten to their key words (the rest stays in the name) and the facts fold
                    into a native disclosure beside them; elsewhere the disclosure is always open and its summary unseen */}
                <p className={styles.links}>
                  <CaseLink className={styles.link} href={`/projects/${project.slug}`}>
                    <span>
                      <span className={styles.wordy}>Read the </span>case study
                    </span>
                  </CaseLink>
                  <ExternalLink href={project.href}>
                    <span>
                      <span className={styles.wordy}>Open the live </span>demo<span className={styles.wordy}> of {project.name}</span>
                    </span>
                  </ExternalLink>
                  {project.repository && (
                    <ExternalLink href={project.repository}>
                      <span>
                        <span className={styles.wordy}>View the </span>source<span className={styles.wordy}> of {project.name}</span>
                      </span>
                    </ExternalLink>
                  )}
                </p>
                <details className={styles.more}>
                  <summary className={styles.link}>facts</summary>
                  <ul className={styles.facts} aria-label={`${project.name} facts`}>
                    {project.facts.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                  <p className={styles.paper}>
                    <strong>Paper:</strong> {project.paper.name}.
                  </p>
                </details>
              </div>
            </article>
          ))}

          <div data-step="outro" className={`${styles.step} ${styles.last}`} style={span("outro")}>
            <div className={`${styles.dock} ${styles.outro}`}>
              <p className={styles.closing}>That is everything on the machine today.</p>
              <p className={styles.lede}>Open to freelance projects and full-time roles.</p>
              <p className={`${styles.links} ${styles.ask}`}>
                <a className={styles.cta} href={email.href}>
                  Email me
                </a>
                <a className={styles.link} href="/#contact">
                  Contact
                </a>
              </p>
              <p className={styles.links}>
                <a className={`${styles.link} ${styles.quiet}`} href="/#earlier">
                  Earlier work
                </a>
                <a className={`${styles.link} ${styles.quiet}`} href="/#about">
                  About
                </a>
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
