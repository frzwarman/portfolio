import { education, experience, owner, skills } from "@/config/portfolio";
import styles from "./About.module.css";

/** About: a lead line, then a register of jobs, schools and tools. */
export function About() {
  return (
    <section id="about" className={styles.about} aria-labelledby="about-heading">
      <h2 id="about-heading">About</h2>
      <p className={styles.lead}>
        {owner.title} in {owner.city}, working on {owner.subtitle.replace("&", "and")}.
      </p>

      <table className={styles.reg}>
        <caption>Work</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">Role</th>
            <th scope="col" className={styles.where}>Where</th>
          </tr>
        </thead>
        <tbody>
          {experience.map((job) => (
            <tr key={`${job.company}-${job.period}`}>
              <td className={styles.period}>{job.period.replace(" - ", " – ")}</td>
              <td>
                <b>{job.role}</b>, {job.company}
              </td>
              <td className={styles.where}>{job.place}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className={styles.reg}>
        <caption>Schools</caption>
        <thead>
          <tr>
            <th scope="col">School</th>
            <th scope="col">Study</th>
          </tr>
        </thead>
        <tbody>
          {education.map((school) => (
            <tr key={school.school}>
              <td>
                <b>{school.school}</b>
              </td>
              <td>{school.program}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p id="tools-heading" className={styles.caption}>Tools</p>
      <ul className={styles.tools} aria-labelledby="tools-heading">
        {skills.map((skill) => (
          <li key={skill}>{skill}</li>
        ))}
      </ul>
    </section>
  );
}
