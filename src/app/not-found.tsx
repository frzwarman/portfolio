import type { Metadata } from "next";
import Link from "next/link";
import p from "@/papers/papers.module.css";
import styles from "./not-found.module.css";

const blankLines = 4;

export const metadata: Metadata = { title: "Page not found" };

/** The 404: a blank order chit, numbered 0404, with the table struck out by hand. */
export default function NotFound() {
  return (
    <main id="main" className={styles.nf}>
      <div className={styles.copy}>
        <h1 className={styles.title}>There is no table 404.</h1>
        <p className={styles.text}>This address was never written on a chit. Everything that exists is on the machine.</p>
        <div className={styles.actions}>
          <Link className={styles.btn} href="/">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M16 10H5M9 5.5 4.5 10 9 14.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Back to the laptop
          </Link>
          <Link className={styles.link} href="/#work">
            See the work
          </Link>
        </div>
      </div>

      <div className={styles.paper} aria-hidden="true">
        <div className={p.chitStack}>
          <div className={`${p.sheet} ${p.chit} ${p.chitCopy}`} />
          <div className={`${p.sheet} ${p.chit}`}>
            <div className={p.head}>
              <span className={p.printTitle}>Bon Pesanan</span>
              <span className={p.no}>0404</span>
            </div>
            <div className={p.chitMeta}>
              <div className={p.field}>
                <span className={p.print}>Tgl.</span>
              </div>
              <div className={p.field}>
                <span className={p.print}>Meja</span>
                <span className={`${p.hand} ${p.handL} ${styles.struck}`}>404</span>
              </div>
            </div>
            <div className={p.tickrow}>
              <span className={`${p.tick} ${p.print}`}>
                <i />
                Makan di sini
              </span>
              <span className={`${p.tick} ${p.print}`}>
                <i />
                Bungkus
              </span>
            </div>
            <div className={p.lines}>
              <div className={`${p.colhead} ${p.print}`}>
                <span>Jml</span>
                <span>Pesanan</span>
              </div>
              {Array.from({ length: blankLines }, (_, i) => (
                <div key={i} className={p.row} />
              ))}
            </div>
            <div className={p.chitTotal}>
              <span className={p.print}>Jumlah</span>
            </div>
          </div>
          <span className={`${p.hand} ${styles.note}`}>kosong?</span>
        </div>
      </div>
    </main>
  );
}
