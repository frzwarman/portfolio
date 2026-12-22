import Link from "next/link";
import { contacts, owner } from "@/config/portfolio";
import styles from "./Contact.module.css";
import { Hello } from "./CopyEmail";

/** The channels in the order a client would use them: email first, then a message, then the profiles. */
const ORDER = ["Email", "WhatsApp", "LinkedIn", "GitHub"] as const;
export const channels = [...contacts].sort((a, b) => ORDER.indexOf(a.value) - ORDER.indexOf(b.value));
export const email = contacts.find((contact) => contact.value === "Email")!;
/** The address itself, shown as text that can be read and copied. */
export const address = email.href.replace(/^mailto:/, "");

/** What each channel says under its name: the profile's own address, or what the link does. */
export function handle(href: string) {
  if (href.startsWith("https://wa.me/")) return "with a hello already typed";
  return href.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/** The last screen: the red of the esc key fills it, HELLO in the laptop's caps across it, then the address as large as the page is wide. */
export function Contact() {
  return (
    <section id="contact" className={styles.contact} aria-labelledby="contact-heading">
      <Hello
        address={address}
        ways={channels.slice(1).map((c) => (
          <li key={c.href}>
            <a className={styles.way} href={c.href} target="_blank" rel="noreferrer">
              {c.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <p className={styles.handle}>{handle(c.href)}</p>
          </li>
        ))}
      >
        <h2 id="contact-heading" className={styles.heading}>
          Let&apos;s build the next one.
        </h2>
        <Link className={styles.turn} href="/lab">
          Your turn: spell a word
        </Link>
        <p className={styles.lead}>
          Open to freelance projects and <span className={styles.whole}>full-time</span> roles, from {owner.city}. A few lines are enough to start.
        </p>
        {/* named whole: the break a phone may take before the @ would be read as a space */}
        <a className={styles.address} href={email.href} aria-label={address} draggable={false}>
          {address.split("@")[0]}
          <wbr />@{address.split("@")[1]}
        </a>
      </Hello>
    </section>
  );
}
