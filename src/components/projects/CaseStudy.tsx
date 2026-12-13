import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { contacts, projects } from "@/config/portfolio";
import type { ProjectCaseStudy, ProjectSummary } from "@/config/project-types";
import { ArchitectureDiagram } from "./ArchitectureDiagram";
import { CaseClip } from "./CaseClip";

const sections = [
  ["overview", "Overview"],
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
const face = (slug: string) => ({ "--case-face": `var(--f-${slug})` }) as CSSProperties;

type CaseStudyProps = {
  project: ProjectSummary;
  study: ProjectCaseStudy;
};

/** The server-rendered long-form page for one product. */
export function CaseStudy({ project, study }: CaseStudyProps) {
  const next = projects[(projects.findIndex((item) => item.slug === project.slug) + 1) % projects.length];
  return (
    <div className={`case-study case-study--${project.paper.kind}`} style={face(project.slug)}>
      <main id="main">
        <section className="case-hero" aria-labelledby="case-title">
          <div className="case-hero__text">
            <p className="case-location">Case study / {project.name}</p>
            {/* Shares its view-transition name with the project's name on the home page's card, so the name carries over. */}
            <h1 id="case-title" style={{ viewTransitionName: `name-${project.slug}` }}>{project.name}</h1>
            {project.formerly && <p className="case-formerly">Earlier name: {project.formerly}</p>}
            <p className="case-positioning">{study.positioning}</p>
            <div className="case-hero__links">
              <a href={project.href} target="_blank" rel="noreferrer">
                Visit {project.name}<span className="sr-only"> (opens in a new tab)</span>
                <span aria-hidden="true">↗</span>
              </a>
              {project.repository && (
                <a href={project.repository} target="_blank" rel="noreferrer">
                  View source<span className="sr-only"> (opens in a new tab)</span>
                  <span aria-hidden="true">↗</span>
                </a>
              )}
            </div>
          </div>
          <Image
            className="case-shot"
            src={project.image}
            alt={`${project.name} on screen, its window lifted out of the laptop`}
            width={1440}
            height={810}
            priority
            sizes="100vw"
          />
        </section>

        <div className="case-layout">
          <nav className="case-index" aria-label="Case study sections">
            {sections.map(([id, title]) => <a key={id} href={`#${id}`}>{title}</a>)}
          </nav>
          <div className="case-content">
            <section id="overview" className="case-section" aria-labelledby="overview-heading">
              <h2 id="overview-heading">Overview</h2>
              <p className="case-lede">{study.overview}</p>
              <dl className="case-facts">
                <div><dt>Role</dt><dd>{study.role.join(", ")}</dd></div>
                <div><dt>Status</dt><dd>{study.status}</dd></div>
                <div><dt>Core stack</dt><dd>{project.stack.join(" · ")}</dd></div>
              </dl>
            </section>

            <section id="problem" className="case-section" aria-labelledby="problem-heading">
              <h2 id="problem-heading">The problem</h2>
              <p className="case-lede">{study.problem}</p>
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
              <div className="case-boundaries" role="note" aria-labelledby="limits-heading">
                <h3 id="limits-heading">Known limits</h3><p>{study.limitations}</p>
              </div>
            </section>

            <section id="hard-problem" className="case-section case-section--challenge" aria-labelledby="hard-problem-heading">
              <h2 id="hard-problem-heading">{study.hardProblem.title}</h2>
              <p>{study.hardProblem.problem}</p>
              <p>{study.hardProblem.solution}</p>
              <ol className="case-sequence">
                {study.hardProblem.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
              {project.clip && <CaseClip {...project.clip} />}
            </section>

            <section id="decisions" className="case-section" aria-labelledby="decisions-heading">
              <h2 id="decisions-heading">Engineering decisions</h2>
              <div className="case-decisions">
                {study.decisions.map((decision) => (
                  <article key={decision.decision}>
                    <h3>{decision.decision}</h3>
                    <dl>
                      <div><dt>Why</dt><dd>{decision.why}</dd></div>
                      <div><dt>Tradeoff</dt><dd>{decision.tradeoff}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
            </section>

            <section id="failure-states" className="case-section" aria-labelledby="failures-heading">
              <h2 id="failures-heading">Failure states</h2>
              <p>What happens when the happy path breaks.</p>
              <div className="case-failures">
                {study.failureStates.map((failure) => (
                  <details key={failure.trigger}>
                    <summary>{failure.trigger}<span aria-hidden="true">+</span></summary>
                    <p>{failure.response}</p>
                  </details>
                ))}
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

            <section id="result" className="case-section" aria-labelledby="result-heading">
              <h2 id="result-heading">What this enables</h2>
              {study.results.map((result) => <p className="case-lede" key={result}>{result}</p>)}
              {project.repository && study.sources.length > 0 && (
                <details className="case-sources">
                  <summary>Inspect the implementation</summary>
                  <ul>
                    {study.sources.map((source) => (
                      <li key={source.path}>
                        <a href={`${project.repository}/blob/HEAD/${source.path}`} target="_blank" rel="noreferrer">
                          {source.label}<span className="sr-only"> (opens in a new tab)</span>
                          <span aria-hidden="true"> ↗</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          </div>
        </div>

        <nav className="case-footer" aria-label="Case study">
          <Link className="case-next" href={`/projects/${next.slug}`} style={face(next.slug)}>
            <span className="case-footer__label">Next case study</span>
            <span className="case-next__name">{next.name}</span>
          </Link>
          <a className="case-email" href={email.href}>
            <span className="case-footer__label">Email me</span>
            <span className="case-email__address">{email.href.replace("mailto:", "")}</span>
          </a>
          <Link className="case-home" href={`/#${project.slug}`} prefetch={false}>Back to {project.name} on the home page</Link>
        </nav>
      </main>
    </div>
  );
}
