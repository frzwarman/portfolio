/**
 * The Outbox study's queue, after Takar's transactional outbox: every order is written on the device
 * first with the next sequence number, and the oldest unsent one leaves first when the line is up.
 */
export type Order = { seq: number; pager: number; item: string };
export type Outbox = { next: number; queue: readonly Order[]; sent: readonly Order[] };

/** Menu rows from the live demo (BRIEF.md). */
export const MENU = ["Ayam bakar madu", "Ayam penyet sambal ijo", "Nasi goreng kampung", "Es teh manis", "Air mineral"] as const;
/** How many sent orders the server column keeps on screen. */
export const KEEP_SENT = 5;

export const EMPTY: Outbox = { next: 1, queue: [], sent: [] };

/** Take an order: it is saved on the device and joins the end of the queue. */
export function take(box: Outbox): Outbox {
  const seq = box.next;
  const order: Order = { seq, pager: ((seq * 3) % 9) + 1, item: MENU[(seq - 1) % MENU.length] };
  return { ...box, next: seq + 1, queue: [...box.queue, order] };
}

/** Send one: the oldest queued order moves to the server. An empty queue is returned unchanged. */
export function sendOldest(box: Outbox): Outbox {
  if (box.queue.length === 0) return box;
  const [oldest, ...rest] = box.queue;
  return { ...box, queue: rest, sent: [...box.sent, oldest].slice(-KEEP_SENT) };
}
