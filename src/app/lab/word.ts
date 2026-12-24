/**
 * The word machine's sums: what can be typed, which cap a letter takes, how a word is cut into lines and where its caps
 * stand. Lengths are in cap widths, measured from the middle of the box the word stands in. No DOM, no WebGL: the
 * server prints the word with these numbers, and the caps then land on the same spots.
 */

/** Letters, digits and spaces that fit, on every screen, so a link never loses a letter on a smaller one. */
export const LIMIT = 24;
/** Caps of each letter: the laptop's own and its spares. The site's owner needs five A's. */
export const CAPS = 5;
/** What the machine spells when nobody has asked for anything. */
export const HELLO = "HELLO";

/** Why something typed was left out: the word is full, there is no such cap, or a letter has run out (that letter). */
export type Why = "" | "full" | "other" | "spent";

/** What the machine can spell of a text, in the case it was typed in, and the last reason it left something out. */
export function clean(raw: string): { text: string; why: Why; spent: string } {
  let text = "";
  let why: Why = "";
  let spent = "";
  const used: Record<string, number> = {};
  for (const ch of raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) {
    if (/\s/.test(ch)) {
      if (!text || text.endsWith(" ")) continue;
      if (text.length >= LIMIT) return { text, why: "full", spent };
      text += " ";
      continue;
    }
    const cap = ch.toUpperCase();
    if (!/^[A-Z0-9]$/.test(cap)) why = "other";
    else if (text.length >= LIMIT) return { text, why: "full", spent };
    else if ((used[cap] ?? 0) >= CAPS) [why, spent] = ["spent", cap];
    else {
      used[cap] = (used[cap] ?? 0) + 1;
      text += ch;
    }
  }
  return { text, why, spent };
}

type Param = string | string[] | undefined;
/** /lab?word=HI+THERE&c=2, read safely: only what the machine can spell, and one of its four colours (1 to 4). */
export function fromAddress(params: { word?: Param; c?: Param }): { word: string; c: number } {
  const [word, c] = [params.word, params.c].map((p) => (Array.isArray(p) ? p[0] : p) ?? "");
  return { word: clean(word.slice(0, LIMIT * 4)).text.trimEnd().toUpperCase(), c: /^[1-4]$/.test(c) ? Number(c) : 1 };
}
export const toAddress = (word: string, c: number) => `/lab?${new URLSearchParams({ word: word.trim().toUpperCase(), c: String(c) })}`;

/** Which of its letter's caps the one at i takes: the first L in a word is the laptop's own, the second its first spare. */
export const copyOf = (word: string, i: number) => word.slice(0, i).split(word[i]).length - 1;

/** From one cap to the next, a space, and the esc key that waits at the end. */
const PITCH = 1.1;
const SPACE = 0.55;
export const ESC = 1.3;
const ROW = 1.13;
/** On a portrait screen esc goes under a line of this many letters, as a caret does at a line's end, and the letters get its room. */
const FULL = 5;
const ESC_ROW = 0.85;
/** How far a cap leans (degrees) and how far it is off its line: as on the home page, set by hand and not by a machine. */
const LEAN = [-3.5, 2, -1.5, 3.5, -2.5, 1, 3, -3, 1.5, -1];
const OFF = [0.02, -0.04, 0.035, -0.015, 0.05, -0.03, 0.01, 0.04, -0.045, 0.015];

/** A landscape screen gives the word two lines, a portrait one four. The box's usual shape decides how many are used. */
const SHAPE = { wide: { rows: 2, aspect: 3.4, longest: 12 }, tall: { rows: 4, aspect: 1.15, longest: 8 } } as const;

export type Place = { x: number; y: number; lean: number };
/** Where each character stands (a space nowhere) and where esc does, and the size of it all. */
export type Setting = { places: (Place | null)[]; esc: Place; w: number; h: number };

const across = (part: string) => Array.from(part).reduce((w, ch) => w + (ch === " " ? SPACE : PITCH), 0);

/** The word cut into lines of at most `max` characters, as [from, to). It is cut at spaces; a piece longer than `longest` in even parts. */
function cut(word: string, max: number, longest: number): [number, number][] {
  const lines: [number, number][] = [];
  const pieces: [number, number][] = [];
  for (const m of Array.from(word.matchAll(/\S+/g))) {
    const from = m.index!;
    const parts = Math.ceil(m[0].length / longest);
    for (let k = 0; k < parts; k++) pieces.push([from + Math.ceil((m[0].length * k) / parts), from + Math.ceil((m[0].length * (k + 1)) / parts)]);
  }
  for (const [from, to] of pieces) {
    const last = lines[lines.length - 1];
    if (last && to - last[0] <= max && word[from - 1] === " ") last[1] = to;
    else lines.push([from, to]);
  }
  return lines.length ? lines : [[0, 0]];
}

/** Sets the word as large as its box allows. */
export function setWord(word: string, tall: boolean): Setting {
  const { rows, aspect, longest } = SHAPE[tall ? "tall" : "wide"];
  let best = { size: 0, w: 1, h: 1, under: false, lines: [[0, 0]] as [number, number][] };
  for (let max = 1; max <= LIMIT; max++) {
    const lines = cut(word, max, longest);
    if (lines.length > rows && max < LIMIT) continue;
    const [from, to] = lines[lines.length - 1];
    for (const under of tall && to - from >= FULL ? [false, true] : [false]) {
      const w = Math.max(...lines.map(([a, b], i) => across(word.slice(a, b)) + (i === lines.length - 1 && !under ? ESC : 0)));
      const h = lines.length * ROW + (under ? ESC_ROW : 0);
      const size = Math.min(aspect / w, 1 / h);
      if (size > best.size + 1e-6 || (size > best.size - 1e-6 && lines.length < best.lines.length)) best = { size, w, h, under, lines };
    }
  }
  const places: Setting["places"] = Array.from(word, () => null);
  let esc: Place = { x: 0, y: 0, lean: 0 };
  best.lines.forEach(([a, b], row) => {
    const last = row === best.lines.length - 1;
    const y = (row + 0.5) * ROW - best.h / 2;
    let x = -(across(word.slice(a, b)) + (last && !best.under ? ESC : 0)) / 2;
    for (let i = a; i < b; i++) {
      const step = word[i] === " " ? SPACE : PITCH;
      if (word[i] !== " ") places[i] = { x: x + step / 2, y: y + OFF[i % OFF.length], lean: LEAN[i % LEAN.length] };
      x += step;
    }
    if (last) esc = best.under ? { x: x - ESC / 2, y: y + (ROW + ESC_ROW) / 2, lean: 2.5 } : { x: x + ESC / 2, y: y + 0.02, lean: 2.5 };
  });
  return { places, esc, w: best.w, h: best.h };
}
