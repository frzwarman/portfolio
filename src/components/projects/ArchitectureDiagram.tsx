import type { ArchitectureFlow } from "@/config/project-types";

/**
 * A flow as a drawing: boxes joined by arrows, left to right on a wide page and top to bottom on a phone (case-study.css).
 * Each stage is a native disclosure, so the labels scan as a diagram and the detail is one press away without a script.
 * The ordered list says the same to a screen reader.
 */
export function ArchitectureDiagram({ flow }: { flow: ArchitectureFlow }) {
  return (
    <figure className="flow">
      <figcaption>
        <h3>{flow.title}</h3>
        <p>{flow.description} Open a stage to read what it does.</p>
      </figcaption>
      <ol className="flow__steps" role="list" aria-label={`${flow.title} flow`}>
        {flow.steps.map((step, i) => (
          <li key={step.label}>
            {i > 0 && (
              <svg className="flow__arrow" viewBox="0 0 44 14" aria-hidden="true">
                <path d="M0 7h41M35 1l6 6-6 6" />
              </svg>
            )}
            <details className="flow__node">
              <summary>
                <span className="flow__no" aria-hidden="true">{i + 1}</span>
                <span>{step.label}</span>
              </summary>
              <p>{step.detail}</p>
            </details>
            {step.branches && (
              <ul className="flow__paths" role="list" aria-label={`Paths from ${step.label}`}>
                {step.branches.map((branch) => (
                  <li key={branch.label} className={branch.continues ? "flow__path--on" : undefined}>
                    <details>
                      <summary>
                        {branch.label}
                        <span className="sr-only">{branch.continues ? ", goes on" : ", stops here"}</span>
                      </summary>
                      <p>{branch.detail}</p>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </figure>
  );
}
