import type { CSSProperties, ReactNode } from "react";
import { owner, projects } from "@/config/portfolio";
import { STEPS, stillSrc, type StepId } from "@/laptop/beats";
import type { World } from "@/laptop/worlds";
import { SoundKey } from "@/sound/SoundKey";
import { CaseLink } from "./CaseLink";
import { email } from "./Contact";
import { HeroLiquid } from "./HeroLiquid";
import { HeroStatement } from "./HeroStatement";
import { LaptopStage } from "./LaptopStage";
import { Print } from "./Print";
import { Poster, Worlds } from "./Worlds";
import styles from "./LaptopHero.module.css";

/** A step's share of the show: from its own `from` to the next step's (the last runs to 1). CSS multiplies it by --laptop-len. */
function span(id: StepId): CSSProperties {
  const i = STEPS.findIndex((step) => step.id === id);
  const next = STEPS[i + 1]?.from ?? 1;
  return {
    "--span": Number((next - STEPS[i].from).toFixed(4)),
  } as CSSProperties;
}

/** A word with a hyphen in it never breaks there. */
export const whole = (text: string) => text.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? <span key={i} className={styles.whole}>{part}</span> : part));

/** A world's own colour, and where its words stand (tokens.css, "worlds"). */
const look = (slug: string) =>
  ({
    "--world": `var(--world-${slug})`,
    "--card-x": `var(--${slug}-text-x)`,
    "--card-y": `var(--${slug}-text-y)`,
    "--card-w": `var(--${slug}-text-w)`,
  }) as CSSProperties;

/** A link that leaves the site: new tab, no referrer, and its name says so. */
function ExternalLink({ href, className = styles.link, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** A world as one still picture, the poster with the machine on it: for the flow layout only (the pinned layouts never show it, so its still never loads there). */
function Sheet({ slug }: { slug: World }) {
  return (
    <div className={`${styles.sheet} ${styles[slug]}`} aria-hidden="true">
      <Poster slug={slug} />
      <picture className={styles.still}>
        <source media="(aspect-ratio < 8/7)" srcSet={stillSrc("tall", slug)} width={810} height={1440} />
        <img src={stillSrc("wide", slug)} width={1440} height={810} alt="" loading="lazy" decoding="async" />
      </picture>
    </div>
  );
}

/**
 * The home page's hero: a pinned stage with the laptop and the worlds it goes through, and a track of text steps
 * scrolling over it.
 *
 * Each step is as tall as its share of the scroll (--span x --laptop-len) and holds one sticky dock, so its text
 * docks when p reaches the step's `from`. Which step's words show is the film's to say (Worlds writes data-text on the
 * pin), and from then on the docks are fixed in the same places, because the film trails the scroll; without a script
 * they simply stick and are pushed out by the next. CSS alone chooses the layout (flow, wide or
 * tall) and publishes it on the pin as --laptop-layout; no script moves the text.
 */
export function LaptopHero() {
  return (
    <div className={styles.pin} data-laptop-pin>
      <div className={styles.stage}>
        <Worlds />
        <HeroLiquid />
        <LaptopStage sound={<SoundKey />} />
        <Print />
      </div>

      <div className={styles.track}>
        <section id="top" data-step="intro" className={styles.step} style={span("intro")} aria-labelledby="statement">
          <div className={`${styles.dock} ${styles.intro}`}>
            <HeroStatement text={owner.statement} fold={"paper".length} className={styles.statement} />
            <div className={styles.foot}>
              <div>
                <p className={styles.lede}>
                  {owner.title} in {owner.city}. Open to freelance projects and <span className={styles.whole}>full-time</span> roles.
                </p>
                <p className={styles.cue}>
                  <svg viewBox="0 0 32 32" role="img" aria-label="Scroll down">
                    <path d="M6 12l10 10 10-10" />
                  </svg>
                </p>
              </div>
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
            </div>
          </div>

          {projects.map((project, i) => (
            <article
              key={project.slug}
              id={project.slug}
              data-step={project.slug}
              className={`${styles.step} ${styles.world}`}
              style={{ ...span(project.slug as StepId), ...look(project.slug) }}
              aria-labelledby={`${project.slug}-name`}
            >
              <span id={`project-${(project.formerly ?? project.name).toLowerCase()}`} className={styles.anchor} />
              <Sheet slug={project.slug as World} />
              <div className={`${styles.dock} ${styles.card}`}>
                <h3 id={`${project.slug}-name`} className={styles.name}>
                  <span className={styles.no} aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                    <span className={styles.sep}> ·</span>
                  </span>{" "}
                  {/* each product's display face is a token, --f-<slug> */}
                  {/* named for the view transition into the case study, whose title carries the same name */}
                  <span style={{ fontFamily: `var(--f-${project.slug})`, viewTransitionName: `name-${project.slug}` }}>{project.name}</span>
                </h3>
                {project.lead && <p className={styles.lead}>{project.lead}</p>}
                <p className={styles.line}>{whole(project.line)}</p>
                {/* what a reader skimming for a hire wants next: what kind of thing it is, who built it, and with what */}
                <p className={styles.meta}>
                  {project.type} · built solo · {project.stack.slice(0, 4).join(", ")}
                </p>
                {/* one short row: the rest of each link's name is there for whoever hears it out of context */}
                <p className={styles.links}>
                  {project.caseStudy && (
                    <CaseLink className={styles.pill} href={`/projects/${project.slug}`}>
                      <span>
                        <span className="sr-only">Read the </span>case study<span className="sr-only"> of {project.name}</span>
                      </span>
                    </CaseLink>
                  )}
                  {project.href && (
                    <ExternalLink href={project.href}>
                      <span>
                        <span className="sr-only">Open the </span>
                        <span className={styles.live}>live </span>
                        {project.gated ? <><span className={styles.app}>app (</span>sign-in<span className={styles.app}>)</span></> : "demo"}
                        <span className="sr-only"> of {project.name}</span>
                      </span>
                    </ExternalLink>
                  )}
                  {project.repository && (
                    <ExternalLink href={project.repository} className={project.caseStudy ? undefined : styles.pill}>
                      <span>
                        <span className="sr-only">View the </span>source<span className="sr-only"> of {project.name}</span>
                      </span>
                    </ExternalLink>
                  )}
                </p>
                {/* the facts are always open where the card has room; on a phone they fold into this native disclosure */}
                <details className={styles.more}>
                  <summary>Three facts</summary>
                  <ol className={styles.facts} aria-label={`${project.name} in three facts`}>
                    {project.facts.map((fact, n) => (
                      <li key={fact}>
                        <span className={styles.factNo} aria-hidden="true">
                          {String(n + 1).padStart(2, "0")}
                        </span>{" "}
                        {fact}
                      </li>
                    ))}
                  </ol>
                  {project.credit && (
                    <p className={styles.credit}>
                      {project.credit.map((part) => (typeof part === "string" ? part : <ExternalLink key={part.href} href={part.href} className="">{part.label}</ExternalLink>))}
                    </p>
                  )}
                </details>
                {/* what the held window's recording shows, said here, once the project has been introduced; and the way to stop it
                    from the keyboard: the round sticker on the window comes before all the cards, so it only carries the ring */}
                {project.clip && (
                  <div className={styles.recording}>
                    <p className="sr-only">A screen recording plays in the laptop&apos;s window. {project.clip.label}</p>
                    <button type="button" className="sr-only" data-pause="">
                      Pause the recording
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}

          <div data-step="outro" className={`${styles.step} ${styles.last}`} style={span("outro")}>
            <div className={`${styles.dock} ${styles.outro}`}>
              <p className={styles.closing}>That is everything on the machine today.</p>
              <p className={styles.lede}>{whole("Open to freelance projects and full-time roles.")}</p>
              <p className={`${styles.links} ${styles.ask}`}>
                <a className={styles.cta} href={email.href}>
                  Email me
                </a>
                <a className={styles.pill} href="/#contact">
                  Contact
                </a>
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
