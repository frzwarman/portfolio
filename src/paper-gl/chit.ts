import { TAKAR_ORDER, orderTotal, rupiah } from "@/turn/order";

/**
 * The order chit, laid out once in sheet units (1000 wide, 1280 tall, y down), so the WebGL texture
 * (painted in Canvas 2D) and the static CSS fallback are drawn from the same numbers and match.
 * Same paper as the site's chit: BON PESANAN, No. 0417, table 4, dine in, the shared Takar order.
 */
export const CHIT_W = 1000;
export const CHIT_H = 1280;

export type ChitText = {
  text: string;
  /** x of the anchor (left, centre or right edge), y of the baseline. */
  x: number;
  y: number;
  size: number;
  weight: 400 | 600 | 700;
  font: "print" | "hand";
  ink: "print" | "number" | "hand";
  align?: "left" | "center" | "right";
  /** degrees, clockwise like CSS rotate */
  tilt?: number;
  /** letter spacing in em */
  spacing?: number;
  /** ruled twice underneath, as a total is */
  underline?: boolean;
};
export type ChitRule = { x: number; y: number; w: number; h: number; ink: "print" | "hair" };

const label = (text: string, x: number, y: number, size = 42): ChitText => ({
  text,
  x,
  y,
  size,
  weight: 600,
  font: "print",
  ink: "print",
  spacing: 0.06,
});
const hand = (text: string, x: number, y: number, size: number, tilt: number, extra: Partial<ChitText> = {}): ChitText => ({
  text,
  x,
  y,
  size,
  weight: 400,
  font: "hand",
  ink: "hand",
  tilt,
  ...extra,
});

const ROW0 = 612;
const ROW = 120;

export const CHIT_TEXT: readonly ChitText[] = [
  { text: "BON PESANAN", x: 70, y: 140, size: 78, weight: 700, font: "print", ink: "print", spacing: 0.03 },
  { text: "0417", x: 930, y: 140, size: 62, weight: 600, font: "print", ink: "number", align: "right", spacing: 0.12 },
  { ...label("NO.", 766, 140), align: "right" },
  label("TGL.", 70, 262),
  hand("2/12", 180, 258, 74, -1),
  label("MEJA", 610, 262),
  hand("4", 760, 264, 112, -2),
  label("MAKAN DI SINI", 145, 368),
  label("BUNGKUS", 595, 368),
  label("JML", 70, 474, 40),
  label("PESANAN", 200, 474, 40),
  ...TAKAR_ORDER.flatMap((line, i) => [
    hand(String(line.qty), 120, ROW0 - 24 + i * ROW, 76, -1, { align: "center" }),
    hand(line.name, 200, ROW0 - 24 + i * ROW, 70, i === 1 ? -1 : -0.6),
  ]),
  label("JUMLAH", 70, 1190),
  hand(rupiah(orderTotal(TAKAR_ORDER)), 930, 1184, 100, -1.5, { weight: 700, align: "right", underline: true }),
];

export const CHIT_RULES: readonly ChitRule[] = [
  { x: 70, y: 168, w: 860, h: 5, ink: "print" },
  { x: 70, y: 278, w: 490, h: 3, ink: "hair" },
  { x: 610, y: 278, w: 320, h: 3, ink: "hair" },
  { x: 70, y: 492, w: 860, h: 5, ink: "print" },
  ...[0, 1, 2, 3].map((i): ChitRule => ({ x: 70, y: ROW0 + i * ROW, w: 860, h: 3, ink: "hair" })),
  { x: 170, y: 497, w: 3, h: ROW0 + 3 * ROW - 497, ink: "hair" },
  { x: 70, y: 1100, w: 860, h: 3, ink: "hair" },
];

/** Printed tick boxes, 52 units square. The first one is ticked by hand. */
export const CHIT_BOXES: readonly { x: number; y: number }[] = [
  { x: 70, y: 320 },
  { x: 520, y: 320 },
];
export const BOX = 52;
/** The waiter's tick: the site's tick path (24-unit viewBox) drawn 78 units square over the first box. */
export const TICK_PATH = "M3.5 13.2c1.6 1.1 3.2 2.7 4.6 5 2.4-5.6 6.4-10.6 12.4-15.6";
export const TICK = { x: 64, y: 320 + BOX - 78, size: 78 };

/** What the sheet says, for screen readers: the canvas and the CSS drawing are both aria-hidden. */
export const CHIT_SUMMARY = `A handwritten kitchen order chit, BON PESANAN number 0417, lying on the counter over its yellow carbon copy. Meja 4, makan di sini. ${TAKAR_ORDER.map(
  (line) => `${line.qty} ${line.name}`,
).join(", ")}. Jumlah ${rupiah(orderTotal(TAKAR_ORDER))}.`;
