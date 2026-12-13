import { contacts } from "@/config/portfolio";
import styles from "./Contact.module.css";

/** The channels in the order a client would use them: email first, then a message, then the profiles. */
const ORDER = ["Email", "WhatsApp", "LinkedIn", "GitHub"] as const;
export const channels = [...contacts].sort((a, b) => ORDER.indexOf(a.value) - ORDER.indexOf(b.value));
export const email = contacts.find((contact) => contact.value === "Email")!;
/** The address itself, shown as text that can be read and copied. */
export const address = email.href.replace(/^mailto:/, "");

/** The closing scene: the address, large and selectable, then the other channels. */
export function Contact() {
  const [, ...others] = channels;
  return (
    <section id="contact" className={styles.contact} aria-labelledby="contact-heading">
      <h2 id="contact-heading" className={styles.heading}>
        Contact
      </h2>
      {/* availability and reply time wait on the owner's answers */}
      <p className={styles.lead}>Open to freelance projects and full-time roles.</p>
      <p className={styles.email}>
        <span className={styles.label}>Email</span>
        <a className={styles.address} href={email.href}>
          {address}
        </a>
      </p>
      <ul className={styles.rows}>
        {others.map((contact) => (
          <li key={contact.href}>
            <a className={styles.row} href={contact.href} target="_blank" rel="noreferrer">
              {contact.value}
              <span className="sr-only"> (opens in a new tab)</span>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7 13 14 6M8 6h6v6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
