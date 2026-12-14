"use client";

import { useId, useMemo, useState } from "react";
import { sampleClip } from "@/motion/keyframes";
import { takarClip } from "@/turn/clips/takar";
import { laneY, lanes } from "./timeline";
import s from "./lab.module.css";

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/** The real Takar clip as a timeline: one lane per named track, a diamond per key, a playhead you scrub. */
export function Keyframes() {
  const [p, setP] = useState(0.42);
  const id = useId();
  const rows = useMemo(() => lanes(takarClip), []);
  const values = sampleClip(takarClip, p);

  return (
    <div className={s.timeline} style={{ "--p": p } as Vars}>
      <div className={s.scrub}>
        <label className={s.label} htmlFor={id}>
          Progress <output htmlFor={id} aria-live="off">p {p.toFixed(2)}</output>
        </label>
        <input
          id={id}
          className={s.range}
          type="range"
          min={0}
          max={1000}
          step={5}
          value={Math.round(p * 1000)}
          aria-valuetext={`p ${p.toFixed(2)}`}
          onChange={(e) => setP(Number(e.currentTarget.value) / 1000)}
        />
      </div>
      <table className={s.tracks}>
        <caption className={s.sr}>Tracks of the Takar turn, with each one&apos;s keys and its value at p {p.toFixed(2)}</caption>
        <colgroup>
          <col className={s.colName} />
          <col />
          <col className={s.colValue} />
        </colgroup>
        <tbody>
          {rows.map((row, i) => {
            const v = values[row.id] ?? 0;
            const first = i === 0 || rows[i - 1].world !== row.world;
            return (
              <tr key={row.id} className={first ? s.groupStart : undefined} data-world={row.world}>
                <th scope="row" className={s.trackName}>
                  {row.id}
                </th>
                <td className={s.lane}>
                  <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                    <path d={row.path} vectorEffect="non-scaling-stroke" />
                  </svg>
                  {row.keys.map((k, j) => (
                    <i key={j} className={s.diamond} style={{ "--t": k.t, "--y": k.y } as Vars} aria-hidden="true" />
                  ))}
                  <i className={s.now} style={{ "--y": laneY(row, v) } as Vars} aria-hidden="true" />
                  <span className={s.sr}>keys at {row.keys.map((k) => k.t).join(", ")}</span>
                </td>
                <td className={s.value}>
                  <span className={s.sr}>value </span>
                  {v.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
