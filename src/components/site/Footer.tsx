import { owner } from "@/config/portfolio";
import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <p>
        {owner.name}, {owner.title.toLowerCase()} in {owner.city}.
      </p>
    </footer>
  );
}
