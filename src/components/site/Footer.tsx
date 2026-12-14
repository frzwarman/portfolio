import { address, channels, email } from "@/components/home/Contact";
import { owner } from "@/config/portfolio";
import styles from "./Footer.module.css";

/** Every page ends with a way to write: the address first, then the other channels, compact. */
export function Footer() {
  const [, ...others] = channels;
  return (
    <footer className={styles.footer}>
      <p>
        {owner.name}, {new Date().getFullYear()}
      </p>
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
    </footer>
  );
}
