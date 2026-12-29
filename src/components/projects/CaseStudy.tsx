import { Fragment, type CSSProperties } from "react";
import Link from "next/link";
import { CaseLink } from "@/components/home/CaseLink";
import { contacts, studies } from "@/config/portfolio";
import type { ProjectCaseStudy, ProjectSummary } from "@/config/project-types";
import { stillSrc } from "@/laptop/beats";
import { WORD } from "@/laptop/worlds";
import { ArchitectureDiagram } from "./ArchitectureDiagram";
import { AWNING, crowd, EDGE, PRINTS, sea, SUN } from "./ascii";
import { CaseClip } from "./CaseClip";
import { CaseIndex } from "./CaseIndex";

const sections = [
  ["overview", "Overview"],
  ["recordings", "Recordings"], // only where a study has them
  ["problem", "The problem"],
  ["constraints", "Constraints"],
  ["architecture", "Architecture"],
  ["hard-problem", "Hard engineering problem"],
  ["decisions", "Engineering decisions"],
  ["failure-states", "Failure states"],
  ["performance", "Performance"],
  ["result", "What this enables"],
] as const;

const email = contacts.find((contact) => contact.href.startsWith("mailto:"))!;
/** A sentence of a study. What the product says in Indonesian is always written 'so' (and its English): marked, so that it is read out as Indonesian. */
const told = (text: string) => text.split(/'([^']+)'(?= \()/).map((part, i) => (i % 2 ? <Fragment key={i}>&apos;<span lang="id">{part}</span>&apos;</Fragment> : part));
const face = (slug: string) => ({ "--case-face": `var(--f-${slug})` }) as CSSProperties;
/** What the laptop's parts are put together as on each poster. SiteOS's and Pixy's are from when they were worlds of the film too. */
const OBJECT: Record<string, string> = {
  forma: "an auditorium, with keys for the guests and a finished check-in on the phone that esc holds",
  takar: "a packed lunch box",
  arus: "a boat on a sea of keys",
  siteos: "a shop front",
  pixy: "an instant camera and its print",
};
/** And its word in keycaps. */
const SPELLS: Record<string, string> = { ...WORD, siteos: "OPEN", pixy: "SMILE" };

/** A paragraph's first sentence, and the rest of it: the first is set large, so the section opens on its point. */
function open(text: string): [string, string] {
  const end = text.indexOf(". ") + 1;
  return end ? [text.slice(0, end), text.slice(end + 1)] : [text, ""];
}

/** Large type in a narrow box: "built-in" and its like stay on one line. */
const whole = (text: string) => text.split(/(\w+-\w+)/).map((part, i) => (i % 2 ? <span key={i}>{part}</span> : part));

/** What stands behind each machine, in characters. */
const BEHIND: Record<string, string> = { forma: crowd(170, 9), arus: sea(160, 18), siteos: SUN, pixy: SUN };

/** The project's poster: its shape, and the laptop's parts, see-through, standing on it. */
function Scene({ project, first }: { project: ProjectSummary; first?: boolean }) {
  return (
    <>
      {project.slug in BEHIND && <pre className="world__shape" aria-hidden="true">{BEHIND[project.slug]}</pre>}
      <picture className="world__still">
        <source media="(aspect-ratio < 8/7) and (width < 40rem)" srcSet={stillSrc("tall", project.slug)} width={810} height={1440} />
        <img
          src={stillSrc("wide", project.slug)}
          width={1440}
          height={810}
          alt={first ? `${project.name} on the screen of ${OBJECT[project.slug]}, built from a laptop's own parts` : ""}
          decoding="async"
          {...(first ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
        />
      </picture>
    </>
  );
}

/** Its word in loose keycaps, and the esc key that got away. */
function Caps({ slug }: { slug: string }) {
  return (
    <p className="case-caps" aria-hidden="true">
      {Array.from(SPELLS[slug], (letter) => <i key={letter}>{letter}</i>)}
      <i className="case-caps__esc">esc</i>
    </p>
  );
}

/** The fan in Takar's tray, as in the poster. */
const Fan = () => (
  <svg className="case-fan" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="49" />
    <circle className="case-fan__blades" cx="50" cy="50" r="31" pathLength="96" />
    <circle className="case-fan__hub" cx="50" cy="50" r="13" />
  </svg>
);

/** A drawing in characters, as wide as its box. */
const Art = ({ className, children }: { className: string; children: string }) => (
  <div className={`case-art ${className}`} aria-hidden="true"><pre>{children}</pre></div>
);

/** Arus's water, across the whole page from where it is put. */
const Sea = () => <div className="case-sea" aria-hidden="true"><pre>{sea(200, 9)}</pre></div>;

/** The hall's last row in front of us, across the whole page: eleven people, and esc's seat among them. */
const Crowd = () => <div className="case-crowd" aria-hidden="true"><pre>{crowd(232, 12, 8)}</pre></div>;

type CaseStudyProps = {
  project: ProjectSummary;
  study: ProjectCaseStudy;
};

/** The server-rendered long-form page for one product, set in its world's colours (the case pages block in tokens.css). */
export function CaseStudy({ project, study }: CaseStudyProps) {
  const { slug } = project;
  const next = studies[(studies.findIndex((item) => item.slug === slug) + 1) % studies.length];
  const [overview, overviewRest] = open(study.overview);
  const [problem, problemRest] = open(study.problem);
  return (
    <div className="case-study" data-case={slug} data-ground="poster" style={face(slug)}>
      <main id="main">
        <section className={`world world--${slug} case-hero`} aria-labelledby="case-title" data-light={slug === "pixy" || undefined}>
          {/* Shares its view-transition name with the project's name on the home page, so the lettering carries over. */}
          <h1 id="case-title" className="world__name" style={{ viewTransitionName: `name-${slug}` }}>{project.name}</h1>
          <Scene project={project} first />
          <div className="case-hero__text">
            <p className="case-location">Case study / {project.name}</p>
            {study.opening && <p className="case-opening">{study.opening}</p>}
            <p className="case-positioning">{study.positioning}</p>
            <p className="case-role">
              {study.role.join(". ")}. {project.formerly && <span>Earlier name: {project.formerly}</span>}
            </p>
            <p className="case-hero__links">
              {project.href && (
                <a className="case-pill" href={project.href} target="_blank" rel="noreferrer">
                  Visit {project.name}{project.gated && " (sign-in)"}<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
              {project.repository && (
                <a className={project.href ? "case-link" : "case-pill"} href={project.repository} target="_blank" rel="noreferrer">
                  View source<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </p>
          </div>
        </section>

        <div className="case-body">
          <CaseIndex sections={sections.filter(([id]) => id !== "recordings" || study.recordings)} />
          <div className="case-content">
            <section id="overview" className="case-section" aria-labelledby="overview-heading">
              <h2 id="overview-heading">Overview</h2>
              <p className="case-lead">{overview}</p>
              <p>{overviewRest}</p>
              <div className="case-show">
                {slug === "siteos" && <Art className="case-awning">{AWNING}</Art>}
                {slug === "arus" && <Sea />}
                {slug === "forma" && <Crowd />}
                <Caps slug={slug} />
                <ol className="case-three" role="list" aria-label={`${project.name} in three facts`}>
                  {project.facts.map((fact, i) => (
                    <li key={fact}>{slug === "pixy" && <Art className="case-print">{PRINTS[i]}</Art>}{whole(fact)}</li>
                  ))}
                </ol>
                {slug === "takar" && <Fan />}
              </div>
              <dl className="case-facts">
                <div><dt>Role</dt><dd>{study.role.join(". ")}.</dd></div>
                <div><dt>Status</dt><dd>{study.status}</dd></div>
                <div><dt>Core stack</dt><dd>{project.stack.join(", ")}</dd></div>
              </dl>
            </section>

            {study.recordings && (
              <section id="recordings" className="case-section" aria-labelledby="recordings-heading">
                <h2 id="recordings-heading">Front row, backstage</h2>
                <p className="case-lead">{study.recordings.lead}</p>
                <div className="case-recordings">
                  <CaseClip {...study.recordings.phone} width={780} height={1688} />
                  {study.recordings.screens.map((clip) => <CaseClip key={clip.src} {...clip} />)}
                </div>
              </section>
            )}

            <section id="problem" className="case-section" aria-labelledby="problem-heading">
              <h2 id="problem-heading">The problem</h2>
              <p className="case-lead">{problem}</p>
              <p>{problemRest}</p>
            </section>

            <section id="constraints" className="case-section" aria-labelledby="constraints-heading">
              <h2 id="constraints-heading">Constraints</h2>
              <dl className="case-constraints">
                {study.constraints.map((constraint) => (
                  <div key={constraint.title}>
                    <dt>{constraint.title}</dt><dd>{constraint.description}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section id="architecture" className="case-section" aria-labelledby="architecture-heading">
              <h2 id="architecture-heading">Architecture</h2>
              {study.architecture.map((flow) => <ArchitectureDiagram key={flow.title} flow={flow} />)}
              <div className="case-limits" role="note" aria-labelledby="limits-heading">
                <h3 id="limits-heading">Known limits</h3><p>{study.limitations}</p>
              </div>
            </section>

            <section id="hard-problem" className="case-section case-band case-hard" aria-labelledby="hard-problem-heading">
              <pre className="case-edge" aria-hidden="true">{[...EDGE].reverse().join("\n")}</pre>
              <h2 id="hard-problem-heading">{study.hardProblem.title}</h2>
              <div className="case-hard__words">
                <div><h3>Why it is hard</h3><p>{study.hardProblem.problem}</p></div>
                <div><h3>How it works</h3><p>{study.hardProblem.solution}</p></div>
              </div>
              <div className="case-hard__show">
                {slug === "arus" && <Sea />}
                {project.clip && (
                  <div className="case-hard__clip">
                    {slug === "siteos" && <Art className="case-awning">{AWNING}</Art>}
                    {slug === "pixy" && <Art className="case-sun">{SUN}</Art>}
                    <CaseClip {...project.clip} />
                  </div>
                )}
                <ol className="case-sequence" role="list">
                  {study.hardProblem.steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
              </div>
              <pre className="case-edge" aria-hidden="true">{EDGE.join("\n")}</pre>
            </section>

            <section id="decisions" className="case-section" aria-labelledby="decisions-heading">
              <h2 id="decisions-heading">Engineering decisions</h2>
              {study.decisions.map((decision) => (
                <article className="case-decision" key={decision.decision}>
                  <h3>{decision.decision}</h3>
                  <dl>
                    <div><dt>Why</dt><dd>{decision.why}</dd></div>
                    <div><dt>Trade-off</dt><dd>{told(decision.tradeoff)}</dd></div>
                  </dl>
                </article>
              ))}
            </section>

            <section id="failure-states" className="case-section" aria-labelledby="failures-heading">
              <h2 id="failures-heading">Failure states</h2>
              <div className="case-failures">
                <p className="case-failures__head" aria-hidden="true"><span>When this breaks</span><span>This happens</span></p>
                <dl>
                  {study.failureStates.map((failure) => (
                    <div key={failure.trigger}><dt>{failure.trigger}</dt><dd>{told(failure.response)}</dd></div>
                  ))}
                </dl>
              </div>
            </section>

            <section id="performance" className="case-section" aria-labelledby="performance-heading">
              <h2 id="performance-heading">Performance</h2>
              <ul className="case-strategies" role="list">
                {study.performance.map((item) => (
                  <li key={item.strategy}><h3>{item.strategy}</h3><p>{item.detail}</p></li>
                ))}
              </ul>
            </section>

            <section id="result" className="case-section case-band case-result" aria-labelledby="result-heading" data-light={slug === "pixy" || undefined}>
              <pre className="case-edge" aria-hidden="true">{[...EDGE].reverse().join("\n")}</pre>
              <div className="case-mark" aria-hidden="true"><span>{project.name[0]}</span></div>
              <h2 id="result-heading">What this enables</h2>
              {study.results.map((result) => <p className="case-lead" key={result}>{result}</p>)}
              {project.repository && study.sources.length > 0 && (
                <div className="case-sources">
                  <h3>Read the code</h3>
                  <ul role="list">
                    {study.sources.map((source) => (
                      <li key={source.path}>
                        <a href={`${project.repository!.includes("/tree/") ? project.repository!.replace("/tree/", "/blob/") : `${project.repository}/blob/HEAD`}/${source.path}`} target="_blank" rel="noreferrer">
                          <span>{source.label}</span> <code>{source.path.split(/(?<=[/_])/).map((part, i) => <Fragment key={i}>{part}<wbr /></Fragment>)}</code>
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        </div>

        {/* the page ends on the next world, laid out as that study opens: its lettering is where the link lands */}
        <nav className="case-footer" aria-label="Case study">
          <div data-case={next.slug} style={face(next.slug)}>
            <CaseLink className={`world world--${next.slug} case-next`} href={`/projects/${next.slug}`}>
              <span className="case-pill">Next case study</span>{" "}
              <span className="world__name" style={{ viewTransitionName: `name-${next.slug}` }}>{next.name}</span>
              <Scene project={next} />
            </CaseLink>
          </div>
          <p className="case-ways">
            <a className="case-link" href={email.href}>Email me at {email.href.replace("mailto:", "")}</a>
            <Link className="case-link" href={`/#${slug}`} prefetch={false}>Back to {project.name} on the home page</Link>
          </p>
        </nav>
      </main>
    </div>
  );
}
