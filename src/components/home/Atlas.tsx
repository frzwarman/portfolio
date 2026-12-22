import { landing } from "@/config/portfolio";
import { AtlasGlobe } from "./AtlasGlobe";
import { AtlasRecording } from "./AtlasRecording";
import { ExternalLink } from "./LaptopHero";
import s from "./Atlas.module.css";

const LIGHTS = "+   ".repeat(80); // along both edges of the runway, cut by the screen's

/**
 * A landing at night: Atlas is a landing page, so here it is one. The Earth comes up in characters under Earlier work and
 * turns to Jakarta with the scroll; Atlas's own page lies on a runway, and a plane made of the laptop's caps, with esc at
 * the controls, flies over the one and lands beside the other. All of that is a picture; the words under it say the same.
 */
export function Atlas() {
  return (
    <section id="atlas" className={s.atlas} aria-labelledby="atlas-heading">
      <AtlasGlobe />
      <p className={s.big} aria-hidden="true">
        {landing.name}
      </p>
      <header className={s.head}>
        <h2 id="atlas-heading" className={s.name}>
          <span className={s.no} aria-hidden="true">
            05
          </span>{" "}
          {landing.name}
        </h2>
        <p className={s.joke}>
          A landing page.
          <br />
          Literally.
        </p>
      </header>
      <div className={s.runway}>
        <div className={s.strip} data-lights={LIGHTS}>
          <AtlasRecording />
          <span className={s.keys} aria-hidden="true" />
          <div className={s.plane} aria-hidden="true">
            {/* eslint-disable @next/next/no-img-element -- already sized WebP files */}
            <img className={s.shadow} src="/laptop/keys/plane-s.webp?v=3" alt="" width={700} height={700} loading="lazy" decoding="async" />
            <img className={s.body} src="/laptop/keys/plane.webp?v=3" srcSet="/laptop/keys/plane-s.webp?v=3 700w, /laptop/keys/plane.webp?v=3 1400w" sizes="(width < 48rem) 66vw, 34vw" alt="" width={700} height={700} loading="lazy" decoding="async" />
            {/* eslint-enable @next/next/no-img-element */}
          </div>
        </div>
      </div>
      <div className={s.words}>
        <div>
          <p className={s.line}>{landing.line}</p>
          <p className={s.meta}>
            {landing.type} · {landing.stack.join(", ")}
          </p>
        </div>
        <ol className={s.facts} aria-label={`${landing.name} in three facts`}>
          {landing.facts.map((fact, n) => (
            <li key={fact}>
              <span className={s.factNo} aria-hidden="true">
                {String(n + 1).padStart(2, "0")}
              </span>{" "}
              {fact}
            </li>
          ))}
        </ol>
        <div>
          <p className={s.links}>
            <ExternalLink href={landing.repository}>
              <span>
                <span className="sr-only">View the </span>source<span className="sr-only"> of {landing.name}</span>
              </span>
            </ExternalLink>
          </p>
          <p className={s.credit}>
            Earth texture:{" "}
            <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">
              Solar System Scope / INOVE<span className="sr-only"> (opens in a new tab)</span>
            </a>
            ,{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0<span className="sr-only"> (opens in a new tab)</span>
            </a>
            , modified. Photos: Unsplash.
          </p>
        </div>
      </div>
    </section>
  );
}
