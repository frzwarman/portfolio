import { owner } from "@/config/portfolio";
import styles from "./Footer.module.css";

/** Every page signs off with one line and the name; the ways to write live in the contact section. */
export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p className={styles.signoff}>Thanks for scrolling this far. Say hello any time.</p>
        <p className={styles.credit}>
          {owner.name}, {new Date().getFullYear()}
        </p>
      </div>
    </footer>
  );
}
