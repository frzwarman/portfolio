"use client";

import { useEffect, useState } from "react";
import { EMPTY, sendOldest, take, type Order } from "./queue";
import s from "./lab.module.css";

/** One order leaves per beat while the line is up, so the order of replay can be read. */
const SEND_MS = 600;
const START = take(take(take(EMPTY)));

function Chit({ order }: { order: Order }) {
  return (
    <li className={s.ochit}>
      <span className={s.oseq}>#{order.seq}</span>
      <span className={s.ohand}>
        Pager {order.pager} · {order.item}
      </span>
    </li>
  );
}

export function Outbox() {
  const [online, setOnline] = useState(false);
  const [box, setBox] = useState(START);
  const waiting = box.queue.length;

  useEffect(() => {
    if (!online || waiting === 0) return;
    const id = window.setTimeout(() => setBox(sendOldest), SEND_MS);
    return () => window.clearTimeout(id);
  }, [online, box, waiting]);

  return (
    <div className={s.outbox}>
      <div className={s.controls}>
        <button type="button" role="switch" aria-checked={online} className={s.switch} onClick={() => setOnline((on) => !on)}>
          <span className={s.switchLabel}>Network</span>
          <span className={s.switchTrack} aria-hidden="true">
            <i />
          </span>
          <span className={s.switchState}>{online ? "Online" : "Offline"}</span>
        </button>
        <button type="button" className={s.btn} onClick={() => setBox(take)}>
          Take an order
        </button>
      </div>

      <div className={s.columns}>
        <section className={s.column} aria-labelledby="ob-device">
          <h3 id="ob-device" className={s.colHead}>
            On this device
          </h3>
          <p className={s.badge} aria-live="polite">
            {waiting ? `Belum sinkron · ${waiting}` : "Tersinkron"}
            <span>{waiting ? (online ? " sending, oldest first" : " saved, waiting for the line") : " nothing waiting"}</span>
          </p>
          <ol className={s.olist}>
            {box.queue.map((o) => (
              <Chit key={o.seq} order={o} />
            ))}
          </ol>
        </section>
        <section className={s.column} aria-labelledby="ob-server">
          <h3 id="ob-server" className={s.colHead}>
            Server
          </h3>
          <p className={s.badge}>
            {box.sent.length ? `Received ${box.sent.length}` : "Nothing yet"}
            <span>{box.sent.length ? " in the order taken" : ""}</span>
          </p>
          <ol className={s.olist}>
            {box.sent.map((o) => (
              <Chit key={o.seq} order={o} />
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
