import type { ReactNode } from "react";
import type { Key, Track } from "@/motion/keyframes";
import { TAKAR_ORDER } from "../order";
import { TRAVELLERS, takarClip } from "../clips/takar";
import type { TurnConfig } from "../engine";
import { Turn } from "../Turn";
import { TurnChit } from "./TakarChit";
import { TakarPanel } from "./TakarPanel";

/** Visible from a (inclusive) until b (exclusive): a hard switch on and off, the way software changes. */
function shown(a: number, b: number): Key[] {
  const keys: Key[] = [
    { t: 0, v: 0 },
    { t: a, v: 0 },
    { t: a, v: 1 },
  ];
  if (b < 1) keys.push({ t: b, v: 1 }, { t: b, v: 0 });
  return keys;
}

/**
 * p at which row i (0-based) reads as landed: its quantity and its name. Travel rides the paper ease-out, which
 * has covered all but a pixel or two by 60% of the window, so the till adds the row up there, not at the very end.
 */
const SETTLED = 0.6;
const landed = TAKAR_ORDER.map((_, i) =>
  Math.max(
    ...TRAVELLERS.filter((tr) => tr.id.startsWith(`l${i + 1}-`)).map((tr) => tr.start + (tr.end - tr.start) * SETTLED),
  ),
);
const edges = [0, ...landed, 1];

/** The running amounts and the Subtotal row step with the rows as they land. */
const amountTracks: Track[] = landed.map((_, i) => ({ id: `panel.amt${i}`, keys: shown(edges[i], edges[i + 1]) }));
amountTracks.push({ id: `panel.amt${landed.length}`, keys: shown(landed[landed.length - 1], 1) });

export const takarTurn: Omit<TurnConfig, "onFrame"> = {
  clip: { tracks: [...takarClip.tracks, { id: "panel.subtotal", keys: shown(landed[0], 1) }, ...amountTracks] },
  travellers: TRAVELLERS,
};

/** Takar's turn: the handwritten order chit becomes Takar's order panel. */
export function TakarTurn({ copy }: { copy?: ReactNode }) {
  return (
    <Turn name="takar" config={takarTurn} length={3} label="Takar: order chit to order panel" copy={copy}>
      <TurnChit />
      <TakarPanel />
    </Turn>
  );
}
