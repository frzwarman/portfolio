import { contacts, owner, projects } from "@/config/portfolio";
import styles from "./Contact.module.css";
import { CopyEmail } from "./CopyEmail";

/** The channels in the order a client would use them: email first, then a message, then the profiles. */
const ORDER = ["Email", "WhatsApp", "LinkedIn", "GitHub"] as const;
export const channels = [...contacts].sort((a, b) => ORDER.indexOf(a.value) - ORDER.indexOf(b.value));
export const email = contacts.find((contact) => contact.value === "Email")!;
/** The address itself, shown as text that can be read and copied. */
export const address = email.href.replace(/^mailto:/, "");

/** What each channel tile says under its name: the profile's own address, or what the link does. */
export function handle(href: string) {
  if (href.startsWith("https://wa.me/")) return "Opens a chat with a hello already typed";
  return href.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/**
 * What the owner can help with, each line a fact of one shipped product (src/config/portfolio.ts and the case
 * studies' role lists); nothing here is about availability, rates or reply time, which wait on the owner.
 */
const help = [
  { line: "Offline-first apps that write to the device first and sync later", slug: "takar" },
  { line: "Shared data whose roles are enforced in Postgres, not just in the UI", slug: "arus" },
  { line: "Site builders that let owners publish without touching CSS", slug: "siteos" },
  { line: "GPU image work right in the browser, with no upload", slug: "pixy" },
] as const;
const nameOf = (slug: string) => projects.find((p) => p.slug === slug)!.name;

function Arrow() {
  return (
    <svg className={styles.arrow} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M6 14 14 6M8 6h6v6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A flat, hand-drawn dish beaming a message out: the section's one illustration. */
function Dish() {
  return (
    <svg className={styles.dish} viewBox="0 0 200 200" aria-hidden="true" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
      <circle className={styles.planet} cx="100" cy="112" r="78" />
      <path className={styles.ring} d="M14 132c30 22 142 12 176-30" fill="none" strokeWidth="6" />
      <g className={styles.waves} fill="none" strokeWidth="6">
        <path d="M122 46a22 22 0 0 1 22 22" />
        <path d="M124 28a40 40 0 0 1 38 38" />
        <path d="M126 10a58 58 0 0 1 54 54" />
      </g>
      <path className={styles.bowl} d="M52 92a52 52 0 0 0 74-74z" />
      <path className={styles.stem} d="M88 56 112 34M80 74l-10 58h34l-12-46" />
      <circle className={styles.knob} cx="114" cy="32" r="7" />
    </svg>
  );
}

/** The closing act: a big ask, one unmistakable button, the address to copy, then the other channels as tiles. */
export function Contact() {
  const [, ...others] = channels;
  const names = projects.map((p) => `${p.name} / ${p.type}`);
  return (
    <section id="contact" className={styles.contact} aria-labelledby="contact-heading">
      <div className={styles.inner}>
        <div className={styles.intro}>
          <p className={styles.stickers}>
            <span className={styles.sticker}>
              {owner.title}, {owner.subtitle}
            </span>
            <span className={`${styles.sticker} ${styles.stickerAlt}`}>Open to freelance and full-time</span>
          </p>
          <h2 id="contact-heading" className={styles.heading}>
            <span className={styles.kicker}>Contact</span>
            Let&apos;s build the next one.
          </h2>
          <p className={styles.lead}>Got a product, a role or a rough idea? Send it over. A few lines are enough to start.</p>
          <div className={styles.actions}>
            <a className={styles.primary} href={email.href}>
              Email me
            </a>
            <CopyEmail address={address} className={styles.secondary} statusClassName={styles.status} />
          </div>
          <p className={styles.email}>
            <span className={styles.label}>or write to</span>
            <a className={styles.address} href={email.href}>
              {address}
            </a>
          </p>
        </div>

        <Dish />

        <div className={styles.help}>
          <h3 className={styles.subhead}>What I can help with</h3>
          <ul className={styles.helpList}>
            <li>Four products built and online as demos, each as the sole developer</li>
            {help.map((item) => (
              <li key={item.slug}>
                {item.line} <span className={styles.tag}>{nameOf(item.slug)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.elsewhere}>
          <h3 className={styles.subhead}>Elsewhere</h3>
          <ul className={styles.tiles}>
            {others.map((contact) => (
              <li key={contact.href}>
                <a className={styles.tile} href={contact.href} target="_blank" rel="noreferrer">
                  <span className={styles.tileName}>{contact.value}</span>
                  <span className={styles.tileHandle}>{handle(contact.href)}</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                  <Arrow />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* the four products, rolling past like end credits; decoration only, the real list is the work above */}
      <div className={styles.marquee} aria-hidden="true">
        <div className={styles.track}>
          {[...names, ...names].map((name, i) => (
            <span key={i} className={styles.credit}>
              {name}
              <svg viewBox="0 0 20 20">
                <path d="M10 1l2.4 6.6L19 10l-6.6 2.4L10 19l-2.4-6.6L1 10l6.6-2.4z" />
              </svg>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
