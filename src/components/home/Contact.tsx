import { contacts } from "@/config/portfolio";
import styles from "./Contact.module.css";

/** What each row does, shown at the row's end (the link's name stays the channel). */
const verb: Record<(typeof contacts)[number]["value"], string> = {
  Email: "Write",
  GitHub: "Code",
  LinkedIn: "Profile",
  WhatsApp: "Message",
};

export function Contact() {
  return (
    <section id="contact" className={styles.contact} aria-labelledby="contact-heading">
      <h2 id="contact-heading">Contact</h2>
      <ul className={styles.rows}>
        {contacts.map((contact) => {
          const external = contact.href.startsWith("http");
          return (
            <li key={contact.href}>
              <a href={contact.href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined}>
                {contact.value}
                {external && <span className="sr-only"> (opens in a new tab)</span>}
                <span className={styles.verb} aria-hidden="true">
                  {verb[contact.value]}
                </span>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M7 13 14 6M8 6h6v6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
