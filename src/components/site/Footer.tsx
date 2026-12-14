import { address, channels, email } from "@/components/home/Contact";
import { owner } from "@/config/portfolio";
import styles from "./Footer.module.css";

/** Every page signs off with a way to write: a line and a button, then every channel, then the name. */
export function Footer() {
  const [, ...others] = channels;
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p className={styles.signoff}>Thanks for scrolling this far. Say hello any time.</p>
        <a className={styles.button} href={email.href}>
          Email me
        </a>
        <ul className={styles.links} aria-label="Contact">
          <li>
            <a className={styles.link} href={email.href}>
              {address}
            </a>
          </li>
          {others.map((contact) => (
            <li key={contact.href}>
              <a className={styles.link} href={contact.href} target="_blank" rel="noreferrer">
                {contact.value}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
        <p className={styles.credit}>
          {owner.name}, {new Date().getFullYear()}
        </p>
      </div>
    </footer>
  );
}
