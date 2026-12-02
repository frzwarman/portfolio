import p from "@/papers/papers.module.css";
import { TAKAR_ORDER, orderTotal, rupiah } from "../order";
import t from "./takar.module.css";

/**
 * Takar's paper: the pink top copy of a duplicate order pad (BON PESANAN), filled in by hand,
 * over its yellow carbon copy. Table 4, dine in, the order from `TAKAR_ORDER`.
 *
 * A face is drawn in one of four modes:
 * - "ink"     every hand-written field in carbon ink (the hero, and the paper still)
 * - "measure" the turn's in-flow face: each field is the traveller's `[data-from]` and its pen impression
 * - "flap"    a copy for a folding third: fields are pen impressions only
 * - "carbon"  the yellow second copy: the same fields, pressed through in carbon
 */
type Mode = "ink" | "measure" | "flap" | "carbon";

export const CHIT_TILT: Record<string, number> = {
  table: -2,
  service: 0,
  "l1-qty": -1,
  "l1-name": -0.6,
  "l2-qty": -1,
  "l2-name": -1,
  "l3-qty": -0.6,
  "l3-name": -0.6,
  total: -1.5,
};

/** The hand class each traveller writes in, on the chit and in flight. */
export const HAND_CLASS: Record<string, string> = {
  table: t.handL,
  total: t.handTotal,
};

/** The tick the waiter drew in the "Makan di sini" box. */
export function Tick({ className, ...rest }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg className={`${t.tick} ${className ?? ""}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...rest}>
      <path d="M3.5 13.2c1.6 1.1 3.2 2.7 4.6 5 2.4-5.6 6.4-10.6 12.4-15.6" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Ink({ id, mode, children }: { id: string; mode: Mode; children: React.ReactNode }) {
  const tilt = CHIT_TILT[id] ?? -1;
  const cls = `${t.hand} ${HAND_CLASS[id] ?? ""} ${mode === "carbon" ? t.pressed : ""}`;
  const style = { "--ht": `${tilt}deg` } as React.CSSProperties;
  if (mode === "measure") {
    return (
      <span className={`${cls} ${t.ghost}`} style={style} data-from={id} data-ghost={id} data-tilt={tilt}>
        {children}
      </span>
    );
  }
  if (mode === "flap") {
    return (
      <span className={`${cls} ${t.ghost}`} style={style} data-ghost={id}>
        {children}
      </span>
    );
  }
  return (
    <span className={cls} style={style}>
      {children}
    </span>
  );
}

function TickInk({ mode }: { mode: Mode }) {
  const cls = `${t.tickInk} ${mode === "carbon" ? t.pressed : ""}`;
  if (mode === "measure") {
    return (
      <span className={`${cls} ${t.ghost}`} data-from="service" data-ghost="service" data-tilt={0}>
        <Tick />
      </span>
    );
  }
  if (mode === "flap") {
    return (
      <span className={`${cls} ${t.ghost}`} data-ghost="service">
        <Tick />
      </span>
    );
  }
  return (
    <span className={cls}>
      <Tick />
    </span>
  );
}

export function ChitFace({ mode, className = "" }: { mode: Mode; className?: string }) {
  return (
    <div className={`${p.sheet} ${p.chit} ${t.face} ${className}`}>
      <div className={p.head}>
        <span className={p.printTitle}>Bon Pesanan</span>
        <span className={p.no}>0417</span>
      </div>
      <div className={p.chitMeta}>
        <div className={p.field}>
          <span className={p.print}>Tgl.</span>
          <span className={`${t.hand} ${mode === "carbon" ? t.pressed : ""}`}>2/12</span>
        </div>
        <div className={p.field}>
          <span className={p.print}>Meja</span>
          <Ink id="table" mode={mode}>
            4
          </Ink>
        </div>
      </div>
      <div className={p.tickrow}>
        <span className={`${p.tick} ${p.print}`}>
          <i>
            <TickInk mode={mode} />
          </i>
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
        {TAKAR_ORDER.map((line, i) => (
          <div key={line.id} className={`${p.row} ${t.row}`}>
            <Ink id={`l${i + 1}-qty`} mode={mode}>
              {line.qty}
            </Ink>
            <Ink id={`l${i + 1}-name`} mode={mode}>
              {line.name}
            </Ink>
          </div>
        ))}
        <div className={p.row} />
      </div>
      <div className={p.chitTotal}>
        <span className={p.print}>Jumlah</span>
        <Ink id="total" mode={mode}>
          {rupiah(orderTotal(TAKAR_ORDER))}
        </Ink>
      </div>
    </div>
  );
}

/** The chit as it lies on the counter: decorative wherever the same order is told in text nearby. */
export function TakarChit({ decorative = false }: { decorative?: boolean }) {
  return (
    <div className={`${p.chitStack} ${t.restStack}`} aria-hidden={decorative || undefined}>
      <div className={`${p.sheet} ${p.chit} ${p.chitCopy}`} />
      <ChitFace mode="ink" className={t.lifted} />
    </div>
  );
}

/**
 * The chit inside the turn: one in-flow face (it sizes the sheet and holds each `[data-from]`), two
 * folding thirds drawn from copies of the same face, the yellow carbon copy beneath, and the shadows.
 * All of it is aria-hidden: the travellers in the panel carry the order as text.
 */
export function TurnChit() {
  return (
    <div className={`${p.chitStack} ${t.sheet}`} data-turn-sheet data-tilt={-2} aria-hidden="true">
      <div className={t.shadow} data-turn-shadow />
      <div className={`${t.shadow} ${t.contact}`} data-turn-shadow="contact" />
      <ChitFace mode="carbon" className={`${p.chitCopy} ${t.carbonCopy}`} />
      <ChitFace mode="measure" className={t.mid} />
      <i className={`${t.crease} ${t.creaseTop}`} data-crease="top" />
      <i className={`${t.crease} ${t.creaseBottom}`} data-crease="bottom" />
      <div className={`${t.flap} ${t.flapTop}`} data-fold="top">
        <div className={t.front}>
          <ChitFace mode="flap" className={t.faceCopy} />
          <i className={t.shade} data-shade />
        </div>
        <div className={`${p.sheet} ${t.back}`}>
          <div className={t.through}>
            <ChitFace mode="flap" className={t.faceCopy} />
          </div>
          <i className={t.shade} data-shade />
        </div>
      </div>
      <div className={`${t.flap} ${t.flapBottom}`} data-fold="bottom">
        <div className={t.front}>
          <ChitFace mode="flap" className={t.faceCopy} />
          <i className={t.shade} data-shade />
        </div>
        <div className={`${p.sheet} ${t.back}`}>
          <div className={t.through}>
            <ChitFace mode="flap" className={t.faceCopy} />
          </div>
          <i className={t.shade} data-shade />
        </div>
      </div>
    </div>
  );
}
