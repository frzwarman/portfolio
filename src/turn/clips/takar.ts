import { EASE, type Clip, type Ease, type Key } from "@/motion/keyframes";

/**
 * Takar's turn: the handwritten order chit becomes the order panel.
 *
 * Every track is normalised 0..1 and the engine maps it to pixels or degrees from measured geometry:
 * - sheet.lift      the chit rises off the counter (0 resting, 1 held), then is set down under the panel
 * - sheet.shadow    the lifted sheet's soft shadow (the contact shadow is its complement)
 * - sheet.foldTop   top third folded down (1 = fully folded)
 * - sheet.foldBottom bottom third folded up
 * - sheet.slide     the folded packet tucks under the panel
 * - scene.shift     the chit is held aside and the panel waits beside it; back to 0 so the end is centred
 * - panel.*         the order panel steps in, one part at a time, just before the fact that needs it
 *
 * Paper tracks use the paper ease (no overshoot); panel tracks use steps or jumps.
 * Travellers are ordered as the cashier reads the chit. Each window is ~0.18..0.24 of p so the
 * ease-out path is long enough to see the hand become type mid-flight, and the starts are spread
 * to 0.56 so the last quarter carries the total, the fold, the tuck and the recentre.
 */

export type TravellerId =
  | "table"
  | "service"
  | "l1-qty"
  | "l1-name"
  | "l2-qty"
  | "l2-name"
  | "l3-qty"
  | "l3-name"
  | "total";

/**
 * start/end: the traveller's window in p. arc: control-point offset in px, perpendicular to the
 * straight path, positive bends a left-to-right path up (see travelPose); quantities bend more so they
 * fly over their names.
 */
export const TRAVELLERS: readonly { id: TravellerId; start: number; end: number; arc: number }[] = [
  { id: "table", start: 0.14, end: 0.32, arc: 36 },
  { id: "service", start: 0.2, end: 0.38, arc: 30 },
  { id: "l1-qty", start: 0.27, end: 0.46, arc: 88 },
  { id: "l1-name", start: 0.285, end: 0.46, arc: 24 },
  { id: "l2-qty", start: 0.35, end: 0.54, arc: 88 },
  { id: "l2-name", start: 0.365, end: 0.54, arc: 20 },
  { id: "l3-qty", start: 0.43, end: 0.62, arc: 88 },
  { id: "l3-name", start: 0.445, end: 0.62, arc: 16 },
  { id: "total", start: 0.56, end: 0.8, arc: 28 },
];

/** The panel track that must be complete before the traveller lands. */
export const PANEL_STEP_FOR: Record<TravellerId, string> = {
  table: "panel.field",
  service: "panel.segment",
  "l1-qty": "panel.row1",
  "l1-name": "panel.row1",
  "l2-qty": "panel.row2",
  "l2-name": "panel.row2",
  "l3-qty": "panel.row3",
  "l3-name": "panel.row3",
  total: "panel.totals",
};

/** 0 until a, then `ease` to 1 at b. */
function rise(a: number, b: number, ease: Ease): Key[] {
  return [
    { t: 0, v: 0 },
    { t: a, v: 0, ease },
    { t: b, v: 1 },
  ];
}

/** A hard switch from 0 to 1 at a. */
function on(a: number): Key[] {
  return [
    { t: 0, v: 0 },
    { t: a, v: 0 },
    { t: a, v: 1 },
  ];
}

const paper = EASE.paper;

export const takarClip: Clip = {
  tracks: [
    // paper: lift, hold, fold in thirds once emptied, set down and tuck under the panel
    {
      id: "sheet.lift",
      keys: [
        { t: 0, v: 0, ease: paper },
        { t: 0.12, v: 1 },
        { t: 0.7, v: 1, ease: paper },
        { t: 0.84, v: 0 },
      ],
    },
    {
      id: "sheet.shadow",
      keys: [
        { t: 0, v: 0, ease: paper },
        { t: 0.12, v: 1 },
        { t: 0.74, v: 1, ease: paper },
        { t: 0.9, v: 0 },
      ],
    },
    { id: "sheet.foldTop", keys: rise(0.64, 0.76, paper) },
    { id: "sheet.foldBottom", keys: rise(0.7, 0.82, paper) },
    { id: "sheet.slide", keys: rise(0.76, 0.94, paper) },
    {
      id: "scene.shift",
      keys: [
        { t: 0, v: 0 },
        { t: 0.02, v: 0, ease: paper },
        { t: 0.16, v: 1 },
        { t: 0.74, v: 1, ease: paper },
        { t: 0.94, v: 0 },
      ],
    },

    // software: exact steps, each complete by its traveller's start. Travellers ride the paper
    // ease-out, which is halfway along at ~10% of the window, so a step that lands later is too late.
    { id: "panel.ground", keys: rise(0.06, 0.09, { steps: 4 }) },
    { id: "panel.card", keys: rise(0.09, 0.11, EASE.step3) },
    { id: "panel.heading", keys: on(0.115) },
    { id: "panel.field", keys: rise(0.12, 0.14, EASE.step3) },
    { id: "panel.segment", keys: rise(0.18, 0.2, EASE.step3) },
    { id: "panel.row1", keys: rise(0.25, 0.27, EASE.step3) },
    { id: "panel.row2", keys: rise(0.33, 0.35, EASE.step3) },
    { id: "panel.row3", keys: rise(0.41, 0.43, EASE.step3) },
    // the Total label and its rule, ready before the total leaves; Subtotal steps in once the last row has landed
    { id: "panel.totals", keys: rise(0.54, 0.56, { steps: 2 }) },
    { id: "panel.sum", keys: on(0.7) },
  ],
};
