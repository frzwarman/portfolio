"use client";

import { useEffect, useState } from "react";
import { TAKAR_ORDER, lineTotal, orderTotal, rupiah } from "../order";
import { useTurnEnd } from "../Turn";
import { HAND_CLASS, Tick } from "./TakarChit";
import t from "./takar.module.css";

const START = TAKAR_ORDER.map((line) => line.qty);
/** What the till has added up once each row has landed: Rp64.000, Rp89.000, Rp101.000. */
const RUNNING = TAKAR_ORDER.map((_, i) => orderTotal(TAKAR_ORDER.slice(0, i + 1)));

/** One fact: the hand that wrote it (aria-hidden) and the type it becomes (the text). */
function Traveller({ id, hand, children }: { id: string; hand?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className={t.traveller} data-traveller={id}>
      <span className={`${t.hand} ${t.handLayer} ${HAND_CLASS[id] ?? ""}`} data-hand aria-hidden="true">
        {hand ?? children}
      </span>
      <span className={t.type} data-type>
        {children}
      </span>
    </span>
  );
}

/**
 * A running amount: Rp0, then each row's subtotal as it lands, then the order's total. The earlier
 * amounts are stills stepped by the clip (`panel.amt0..`); the last one is live text.
 */
function Amount({ value }: { value: number }) {
  return (
    <span className={t.amount}>
      {[0, ...RUNNING.slice(0, -1)].map((v, i) => (
        <span key={i} className={t.amountStep} data-step={`amt${i}`} aria-hidden="true">
          {rupiah(v)}
        </span>
      ))}
      <span className={t.amountEnd} data-step={`amt${RUNNING.length}`}>
        {rupiah(value)}
      </span>
    </span>
  );
}

function Minus() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M5 10h10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}
function Plus() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M10 5v10M5 10h10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}
function Bell() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M4 14h12M5.5 14a4.5 4.5 0 0 1 9 0M10 7.5V6M8.5 6h3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Takar's order panel, drawn in the product's own look ("Pesanan baru" in the live demo). Every part is a
 * `[data-step]` the clip steps in, and every fact from the chit lands in it as a traveller. Once the turn
 * settles on the software the steppers work; the till's own buttons stay drawn but inert.
 */
export function TakarPanel({ live: forced }: { live?: boolean }) {
  const end = useTurnEnd();
  const live = forced ?? end;
  const [qty, setQty] = useState(START);

  useEffect(() => {
    if (!live) setQty(START);
  }, [live]);

  const lines = TAKAR_ORDER.map((line, i) => ({ ...line, qty: qty[i] }));
  const total = orderTotal(lines);
  const change = (i: number, d: number) =>
    setQty((q) => q.map((n, j) => (j === i ? Math.max(0, Math.min(9, n + d)) : n)));

  return (
    <div className={t.panel} data-turn-panel>
      <span className={t.ground} data-step="ground" data-reveal="down" aria-hidden="true" />
      <span className={t.card} data-step="card" data-reveal="down" aria-hidden="true" />
      <div className={t.inner}>
        <h4 className={t.heading} data-step="heading">
          Pesanan baru
        </h4>

        <div className={t.seg}>
          <span className={t.segTrack} data-step="segment" aria-hidden="true" />
          <span className={t.segPill} data-step="segment" aria-hidden="true" />
          <span className={`${t.segCell} ${t.segOn}`}>
            <Traveller id="service" hand={<Tick />}>
              Makan di sini
            </Traveller>
          </span>
          <span className={t.segCell} data-step="segment" aria-hidden="true">
            Bungkus
          </span>
          <span className={t.segCell} data-step="segment" aria-hidden="true">
            Compliment
          </span>
        </div>

        <div className={t.fields}>
          <div className={t.fieldCol}>
            <span className={t.label} data-step="field">
              Pager
            </span>
            <span className={t.input} data-pager>
              <span className={t.inputBox} data-step="field" aria-hidden="true" />
              <Traveller id="table">4</Traveller>
            </span>
          </div>
          <div className={t.fieldCol} data-step="field" aria-hidden="true">
            <span className={t.label}>Nama (opsional)</span>
            <span className={t.input}>
              <span className={t.inputBox} />
              <span className={t.placeholder}>Nama tamu</span>
            </span>
          </div>
        </div>

        <ul className={t.rows}>
          {lines.map((line, i) => {
            const step = `row${i + 1}`;
            return (
              <li key={line.id} className={t.lineRow}>
                <span className={t.rowRule} data-step={step} aria-hidden="true" />
                <span className={t.name}>
                  <Traveller id={`l${i + 1}-name`}>{line.name}</Traveller>
                </span>
                <span className={t.price} data-step={step}>
                  {rupiah(lineTotal(line))}
                </span>
                <span className={t.stepper}>
                  <button
                    type="button"
                    className={`${t.stepBtn} ${t.minus}`}
                    data-step={step}
                    disabled={!live || line.qty <= 0}
                    aria-label={`Remove one ${line.name}`}
                    onClick={() => change(i, -1)}
                  >
                    <Minus />
                  </button>
                  <span className={t.qty}>
                    <Traveller id={`l${i + 1}-qty`}>{line.qty}</Traveller>
                  </span>
                  <button
                    type="button"
                    className={`${t.stepBtn} ${t.plus}`}
                    data-step={step}
                    disabled={!live || line.qty >= 9}
                    aria-label={`Add one ${line.name}`}
                    onClick={() => change(i, 1)}
                  >
                    <Plus />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>

        <div className={t.sums}>
          <span className={t.sumRule} data-step="subtotal" aria-hidden="true" />
          <p className={t.sub} data-step="subtotal">
            <span>Subtotal</span>
            <Amount value={total} />
          </p>
          <p className={t.total} data-total>
            <span data-step="totals">Total</span>
            <span className={t.totalValue}>
              <Traveller id="total">{rupiah(total)}</Traveller>
            </span>
          </p>
        </div>

        <div className={t.actions}>
          <button type="button" className={t.station} data-step="heading" disabled>
            <Bell />
            Ke stasiun
          </button>
          <button type="button" className={t.pay} data-step="heading" disabled>
            Bayar <Amount value={total} />
          </button>
        </div>
      </div>
    </div>
  );
}
