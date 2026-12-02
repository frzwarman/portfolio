import { Banner } from "@/papers/Banner";
import { CashBook } from "@/papers/CashBook";
import { Envelope } from "@/papers/Envelope";
import { PaperGL } from "@/paper-gl/PaperGL";
import styles from "./HeroPapers.module.css";

/**
 * The counter: the papers the four products replaced, lying where the hero's right half is.
 * The book, banner and envelope are decorative (aria-hidden); the chit is the interactive curling sheet. The product index beside them carries the same routes as text.
 *
 * TAKAR CHIT SLOT: pass the Takar order chit as `takarChit`. It lands top left, over the cash
 * book's edge (desktop), and first on the phone shelf. Left empty, the slot renders nothing visible
 * and the three papers below compose on their own.
 */
export function HeroPapers({ takarChit }: { takarChit?: React.ReactNode }) {
  return (
    <div className={styles.cluster}>
      <div className={styles.book} aria-hidden="true">
        <CashBook decorative />
      </div>
      <div className={styles.takarChit} data-slot="takar-chit">
        {takarChit ?? <PaperGL compact />}
      </div>
      <div className={styles.banner} aria-hidden="true">
        <Banner decorative />
      </div>
      <div className={styles.envelope} aria-hidden="true">
        <Envelope decorative />
      </div>
    </div>
  );
}
