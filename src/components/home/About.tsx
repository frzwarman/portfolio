import { education, experience, owner, skills } from "@/config/portfolio";
import { AboutDesk } from "./AboutDesk";
import styles from "./About.module.css";

/** About: the desk across the whole section (alive and clickable once AboutDesk loads) with the lead and its panels laid over it, then one compact record of jobs and schools beside the tools. */
export function About() {
  return (
    <section id="about" className={styles.about} aria-labelledby="about-heading">
      <h2 id="about-heading" className={styles.heading}>
        About
      </h2>
      <figure className={styles.desk}>
        <div className={styles.stage}>
          <div className={styles.frame}>
          {/* eslint-disable-next-line @next/next/no-img-element -- already sized WebP in two widths; nothing for the optimiser to do */}
          <img
            src="/laptop/desk.webp"
            srcSet="/laptop/desk-960.webp 960w, /laptop/desk.webp 1440w"
            sizes="(width < 40rem) 151svh, 92vw"
            width={1440}
            height={810}
            loading="lazy"
            decoding="async"
            alt="A desk in an apartment at night: a figure works at two monitors, a speaker sits on a shelf, a nightstand and a guitar stand nearby, and a window looks out on city lights."
          />
          {/* with JavaScript, after the section nears the viewport: the scene's life and its clickable objects */}
          <AboutDesk />
          </div>
          {/* OQ1/OQ3: a 3-4 sentence lead (what work, for whom) replaces this line once the owner answers */}
          <div className={styles.side}>
            <p className={styles.lead}>
              {owner.title} in {owner.city}, working on {owner.subtitle.replace("&", "and")}.
            </p>
            {/* the desk's panels open here, after the lead in reading order */}
            <div id="about-panel" />
          </div>
        </div>
        <figcaption>The rest of the desk, modelled in Blender.</figcaption>
      </figure>

      <div className={styles.record}>
        <p id="record-heading" className={styles.caption}>
          Work and study
        </p>
        <ul className={styles.rows} aria-labelledby="record-heading">
          {experience.map((job) => (
            <li key={`${job.company}-${job.period}`}>
              <span className={styles.period}>{job.period.replace(" - ", " – ")}</span>
              <span>
                <b>{job.role}</b>, {job.company}
              </span>
              <span className={styles.where}>{job.place}</span>
            </li>
          ))}
          {education.map((school) => (
            <li key={school.school}>
              <span className={styles.period}>Study</span>
              <span>
                <b>{school.program}</b>, {school.school}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.kit}>
        <p id="tools-heading" className={styles.caption}>
          Tools
        </p>
        <ul className={styles.tools} aria-labelledby="tools-heading">
          {skills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
