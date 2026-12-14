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

/** A flat envelope with a paper plane and a speech bubble: the section's one illustration. */
function Dish() {
  return (
    <svg className={styles.dish} viewBox="0 0 200 200" aria-hidden="true" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
      <g className={styles.waves}>
        <path className={styles.bubble} d="M104 14h82a10 10 0 0 1 10 10v36a10 10 0 0 1-10 10h-30l-16 16-2-16h-34a10 10 0 0 1-10-10V24a10 10 0 0 1 10-10z" />
        <path d="M112 32h66M112 48h44" fill="none" />
      </g>
      <rect className={styles.planet} x="14" y="104" width="136" height="88" rx="10" />
      <path className={styles.ring} d="M16 110l66 50 66-50" fill="none" />
      <path className={styles.stem} d="M16 190l50-48M148 190l-50-48" fill="none" />
      <path className={styles.bowl} d="M120 122l66-30-24 62-18-22z" />
      <path className={styles.knob} d="M144 132l18 22 24-62z" />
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
