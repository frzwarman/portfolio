import { contacts, education, experience, owner, skills } from "@/config/portfolio";
import { ROOM } from "@/laptop/worlds";
import { AboutDesk } from "./AboutDesk";
import styles from "./About.module.css";

/**
 * About, at night. The film's last print (Print.tsx) grows into this picture, so the scene begins on the same frame in
 * the same place: full width, 16:9, at the very top of the section. The person goes on coding at the desk until the
 * visitor says hi, then turns round and talks (AboutDesk, AboutDeskLayer, AboutTalk): over the picture's empty corner on
 * a wide screen, under the picture on others.
 * Without JavaScript the room stands still, and what they would have said is written under it.
 */
export function About() {
  return (
    <section id="about" className={styles.about} aria-labelledby="about-heading">
      <div className={styles.room}>
        <div className={styles.title}>
          <h2 id="about-heading" className={styles.heading}>
            About
          </h2>
          <p className={styles.lead}>
            {owner.title} in {owner.city}, working on {owner.subtitle.replace("&", "and")}.
          </p>
        </div>
        <div className={styles.scene} data-about-scene>
          {/* eslint-disable-next-line @next/next/no-img-element -- already sized WebP in two widths; nothing for the optimiser to do */}
          <img
            src={ROOM.src}
            srcSet={`${ROOM.small} 960w, ${ROOM.src} ${ROOM.width}w`}
            sizes="(width < 40rem) 110svh, 100vw"
            width={ROOM.width}
            height={ROOM.height}
            loading="lazy"
            decoding="async"
            alt="A desk in an apartment at night: a figure seen from behind works at two monitors, code on one and a web page on the other, by the light of a desk lamp. Candles burn on a nightstand beside a vase of dried poppies, a speaker sits on a shelf, a black offset guitar hangs over the screens, its amplifier stands by the window, and a full moon shines over the city. Framed certificates and work badges hang beside it."
          />
          {/* with JavaScript, as the section comes near: the scene's life, the talk and the things to look at */}
          <AboutDesk />
        </div>
        <div className={styles.side}>
          {/* what the person says and what is looked at (AboutDeskLayer.tsx) */}
          <div id="about-panel" className={styles.panel} />
          <noscript>
            <div className={styles.plain}>
              <p>{owner.statement}</p>
              <ul>
                {experience.map((job) => (
                  <li key={job.period}>
                    {job.role}, {job.company}, {job.place}. {job.period}.
                  </li>
                ))}
                {education.map((course) => (
                  <li key={course.school}>
                    {course.program}, {course.school}.
                  </li>
                ))}
              </ul>
              <p>What I build with: {skills.join(", ")}.</p>
              <p>
                Open to freelance projects and full-time roles. <a href={contacts.find((c) => c.href.startsWith("mailto:"))!.href}>Email me</a>
              </p>
            </div>
          </noscript>
        </div>
      </div>
    </section>
  );
}
