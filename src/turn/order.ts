export type OrderLine = { id: string; name: string; qty: number; price: number };

/** The order used everywhere on the site (BRIEF.md, evidence/meja.json): table 4, dine in. */
export const TAKAR_ORDER: readonly OrderLine[] = [
  { id: "l1", name: "Ayam bakar madu", qty: 2, price: 32000 },
  { id: "l2", name: "Nasi goreng kampung", qty: 1, price: 25000 },
  { id: "l3", name: "Es teh manis", qty: 2, price: 6000 },
];

/** "Rp101.000": dot thousands, no decimals. Negative and non-finite amounts read Rp0. */
export function rupiah(n: number): string {
  const whole = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  return "Rp" + String(whole).replace(/\B(?=(\d{3})+$)/g, ".");
}

export function lineTotal(line: OrderLine): number {
  return line.qty * line.price;
}

export function orderTotal(lines: readonly OrderLine[]): number {
  let sum = 0;
  for (const line of lines) sum += lineTotal(line);
  return sum;
}
