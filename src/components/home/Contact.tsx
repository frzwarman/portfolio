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

/** A plain line glyph per channel (not the services' own marks): a chat bubble, a profile card, a branch. */
const glyphs: Record<string, string> = {
  WhatsApp: "M5 27l2-6a11 11 0 1 1 4 4zM12 13c0 4 3 7 7 7",
  LinkedIn: "M6 4h20a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM10 14v8M10 9.5v.5M15 22v-8M15 17a3.5 3.5 0 0 1 7 0v5",
  GitHub: "M9 12v8M9 20a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM23 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM23 14c0 4-6 3-11 5",
};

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

/** The closing act: a big ask, one unmistakable button, the address to copy, then the other channels as a row of tiles. */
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

        <div className={styles.elsewhere}>
          <h3 className={styles.subhead}>Elsewhere</h3>
          <ul className={styles.tiles}>
            {others.map((contact) => (
              <li key={contact.href}>
                <a className={styles.tile} href={contact.href} target="_blank" rel="noreferrer">
                  <svg className={styles.glyph} viewBox="0 0 32 32" aria-hidden="true">
                    <path d={glyphs[contact.value]} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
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
