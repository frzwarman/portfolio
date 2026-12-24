"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from "react";
import { SoundKey } from "@/sound/SoundKey";
import type { Box, Layout, Machine } from "./machine";
import { CAPS, clean, HELLO, LIMIT, setWord, toAddress, type Why } from "./word";
import s from "./machine.module.css";

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** The five worlds of the home page, by their number keys: c=1 to c=5 in the address. */
const COLOURS = ["Ink", "Oxblood", "Abyss", "Slate", "Ash"];
/** The picture that is saved: 1600 px wide, whatever screen it was made on. */
const POSTER: Layout = { w: 1600, h: 1000, word: { x: 90, y: 120, w: 1420, h: 440 }, keys: { x: -30, y: 610, w: 1660, h: 330 } };

const said = (why: Why, spent: string) =>
  ({
    "": "",
    full: `That is full: ${LIMIT} is the most that fits.`,
    other: "The keys have letters, digits and a space, and nothing else.",
    spent: `The machine has ${CAPS} keys for ${spent}, and they are all out.`,
  })[why];

/** A ground's colour as the page draws it, 0 to 255: the values are in tokens.css and nowhere else. */
function rgb(box: HTMLElement, c: number): number[] {
  const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d")!;
  g.fillStyle = getComputedStyle(box.querySelector(`[data-swatch="${c}"]`)!).backgroundColor;
  g.fillRect(0, 0, 1, 1);
  return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3));
}

/**
 * The word, printed on the ground where its caps will stand: what the page shows before the keyboard is there, and
 * where it cannot be drawn. Both screen shapes are in the markup and CSS takes one, so nothing moves when the script starts.
 */
function Print({ word }: { word: string }) {
  const wide = setWord(word, false);
  const tall = setWord(word, true);
  return (
    <p className={s.print} aria-hidden="true" data-print style={{ "--w": wide.w, "--h": wide.h, "--wt": tall.w, "--ht": tall.h } as Vars}>
      {Array.from(word, (ch, i) => {
        const [a, b] = [wide.places[i], tall.places[i]];
        return a && b && (
          <span key={i} data-i={i} style={{ "--x": a.x, "--y": a.y, "--xt": b.x, "--yt": b.y, "--lean": `${a.lean}deg` } as Vars}>
            {ch}
          </span>
        );
      })}
      <i style={{ "--x": wide.esc.x, "--y": wide.esc.y, "--xt": tall.esc.x, "--yt": tall.esc.y, "--lean": `${wide.esc.lean}deg` } as Vars}>esc</i>
    </p>
  );
}

/**
 * The first screen: type a word and the laptop's own keys fly out and spell it. A real text field holds the word; the
 * keyboard (machine.ts) follows its value. Without a script the form still works: the server prints the word it is sent.
 */
export function WordMachine({ word: sent, c: sentC, name }: { word: string; c: number; name: string }) {
  const [text, setText] = useState(sent);
  const [greeting, setGreeting] = useState(!sent);
  const [c, setC] = useState(sentC);
  const [note, setNote] = useState("");
  const [grounds, setGrounds] = useState<{ id: number; c: number; from?: Box }[]>([{ id: 0, c: sentC }]);
  const word = text.toUpperCase().trimEnd() || (greeting ? HELLO : "");

  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const machine = useRef<Machine | null>(null);
  const now = useRef({ word, text, c });
  now.current = { word, text, c };

  const type = (raw: string) => {
    const { text: next, why, spent } = clean(raw);
    setGreeting(false);
    setText(next);
    setNote(said(why, spent));
  };
  const paint = (next: number) => {
    setC(next);
    const open = (from?: Box) => setGrounds((was) => [...was.slice(-3), { id: was[was.length - 1].id + 1, c: next, from }]);
    if (machine.current) machine.current.stomp(open);
    else open();
  };
  const press = (key: string | number) => {
    if (typeof key === "number") machine.current?.hop(key);
    else if (key === "Enter") paint((now.current.c % COLOURS.length) + 1);
    else if (key === "Escape") type("");
    else if (key === "Backspace") type(now.current.text.slice(0, -1));
    else type(now.current.text + key);
  };

  useEffect(() => machine.current?.spell(word), [word]);
  const ground = grounds[grounds.length - 1].c;
  const light = ground === COLOURS.length || undefined; // the words on it are dark ([data-light], tokens.css)
  useEffect(() => machine.current?.light(ground), [ground]);

  // the keyboard comes when the page is idle
  useEffect(() => {
    const box = stage.current!;
    const cv = canvas.current!;
    let dead = false;
    let off = () => {};
    const seat = (i: number) => box.querySelector(`[data-i="${i}"]`)?.setAttribute("data-seated", "");
    async function start() {
      const [{ loadLaptop }, { createMachine }, { sceneDpr }, { sharpest }] = await Promise.all([import("@/laptop/load"), import("./machine"), import("@/paper-gl/scene"), import("@/laptop/stage")]);
      const assets = await loadLaptop();
      if (dead) return;
      const made = createMachine(cv, assets, COLOURS.map((_, i) => rgb(box, i + 1)), {
        state: (st) => (st === "live" ? (box.dataset.live = "") : delete box.dataset.live),
        landed: seat,
        still: () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
      const fit = () => {
        const at = box.getBoundingClientRect();
        const of = (q: string): Box => {
          const r = box.querySelector(q)!.getBoundingClientRect();
          return { x: r.left - at.left, y: r.top - at.top, w: r.width, h: r.height };
        };
        made.layOut({ w: at.width, h: at.height, word: of("[data-word]"), keys: of("[data-keys]") }, Math.min(sceneDpr(), sharpest(at.width, at.height)));
      };
      const ro = new ResizeObserver(fit);
      ro.observe(box);
      fit();
      machine.current = made;
      made.light(now.current.c);
      made.spell(now.current.word, true);
      off = () => {
        ro.disconnect();
        made.destroy();
      };
    }
    const go = () =>
      void start().catch((e) => {
        box.dataset.flat = "";
        console.warn("The keyboard could not be drawn; the printed word stays.", e);
      });
    const idle = typeof window.requestIdleCallback === "function";
    const handle = idle ? window.requestIdleCallback(go, { timeout: 2000 }) : window.setTimeout(go, 200);
    // with nothing focused and the machine on the screen, typing goes into the field: the focus moves before the browser
    // puts the letter in. Further down the page the keys are the page's, and Space scrolls it everywhere
    const onKey = (e: KeyboardEvent) => {
      if (e.target !== document.body || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (box.getBoundingClientRect().bottom < window.innerHeight / 2) return;
      if (e.key === "Enter") return press("Enter");
      if (!/^([a-z0-9]|Backspace)$/i.test(e.key)) return;
      const field = input.current!;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      dead = true;
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      window.removeEventListener("keydown", onKey);
      machine.current = null;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once: press and its helpers read refs and set state, so the first ones stay right
  }, []);

  const at = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return machine.current?.at(e.clientX - r.left, e.clientY - r.top) ?? null;
  };

  async function copy() {
    const url = location.origin + toAddress(word, c);
    try {
      await navigator.clipboard.writeText(url);
      setNote(`Copied. The link spells ${word || "nothing yet"}.`);
    } catch {
      setNote(url); // no clipboard here: the address itself, to copy by hand
    }
  }

  function save() {
    const out = document.createElement("canvas");
    out.width = POSTER.w;
    out.height = POSTER.h;
    const g = out.getContext("2d")!;
    const { fontFamily: face, color: ink } = getComputedStyle(stage.current!.querySelector("h1")!); // dark on the light ground
    g.fillStyle = `rgb(${rgb(stage.current!, c)})`;
    g.fillRect(0, 0, out.width, out.height);
    g.fillStyle = ink;
    g.font = `30px ${face}`;
    g.fillText(name, 60, 76);
    if (machine.current && stage.current!.dataset.live !== undefined) machine.current.picture(POSTER, (cv) => g.drawImage(cv, 0, 0, out.width, out.height));
    else {
      const { places, esc, w, h } = setWord(word, false);
      const { word: box } = POSTER;
      const size = Math.min(box.w / w, box.h / h);
      const [x, y] = [out.width / 2, out.height / 2];
      const part = (name: string) => size * Number(getComputedStyle(stage.current!).getPropertyValue(`--lab-${name}`));
      g.font = `${part("letter")}px ${face}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      places.forEach((p, i) => p && g.fillText(word[i], x + p.x * size, y + p.y * size));
      const key = getComputedStyle(stage.current!.querySelector("[data-print] i")!);
      g.fillStyle = key.backgroundColor;
      g.beginPath();
      g.roundRect(x + esc.x * size - part("esc-w") / 2, y + esc.y * size - part("esc-h") / 2, part("esc-w"), part("esc-h"), part("esc-r"));
      g.fill();
      g.fillStyle = key.color;
      g.font = `500 ${part("esc-t")}px ${key.fontFamily}`;
      g.fillText("esc", x + esc.x * size, y + esc.y * size);
    }
    out.toBlob((blob) => {
      if (!blob) return setNote("The picture could not be made in this browser.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${word.toLowerCase().replace(/ /g, "-") || "your-word"}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 40_000); // an iPhone asks first, and reads the picture only after the answer
      setNote("Saved as a picture.");
    }, "image/png");
  }

  const enter = (e: FormEvent) => {
    e.preventDefault();
    press("Enter");
    if (matchMedia("(pointer: coarse)").matches) input.current!.blur(); // the phone's own keyboard gives the picture back
  };

  return (
    <section ref={stage} className={s.machine} aria-labelledby="word-title">
      <div className={s.grounds} aria-hidden="true">
        {grounds.map(({ id, c: colour, from }) => (
          <i
            key={id}
            data-c={colour}
            data-opens={from ? "" : undefined}
            style={from && ({ "--from": `${from.y}px calc(100% - ${from.x + from.w}px) calc(100% - ${from.y + from.h}px) ${from.x}px` } as Vars)}
            onAnimationEnd={() => setGrounds((was) => was.filter((g) => g.id >= id))}
          />
        ))}
      </div>

      <header className={s.top} data-light={light}>
        <h1 id="word-title">Your word</h1>
        <p>Type it, and the keys fly out and spell it. Then send it to somebody.</p>
      </header>

      <div className={s.word} data-word data-light={light}>
        <Print word={word} />
      </div>
      <div className={s.keys} data-keys />
      <canvas
        ref={canvas}
        className={s.canvas}
        aria-hidden="true"
        onPointerMove={(e) => {
          if (e.pointerType === "mouse") e.currentTarget.toggleAttribute("data-over", at(e) !== null);
        }}
        onClick={(e) => {
          const key = at(e as unknown as PointerEvent);
          if (key !== null) press(key);
        }}
      />

      <form className={s.bar} action="/lab" method="get" onSubmit={enter}>
        <div className={s.field}>
          <label htmlFor="word">Type a word</label>
          <input
            ref={input}
            id="word"
            name="word"
            type="text"
            value={text}
            onChange={(e) => type(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Escape" && press("Escape")}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="done"
            aria-describedby="word-note"
          />
        </div>
        <div className={s.play}>
          <fieldset className={s.colours}>
            <legend>Colour</legend>
            {COLOURS.map((colour, i) => (
              <label key={colour} data-swatch={i + 1} data-c={i + 1}>
                <input type="radio" name="c" value={i + 1} checked={c === i + 1} onChange={() => paint(i + 1)} aria-label={colour} />
                <span aria-hidden="true">{i + 1}</span>
              </label>
            ))}
          </fieldset>
          <SoundKey flat />
        </div>
        <div className={s.tools}>
          <button type="button" onClick={save}>
            Save as a picture
          </button>
          <button type="button" onClick={copy} data-main>
            Copy the link
          </button>
        </div>
        <p id="word-note" className={s.note} role="status">
          {note}
        </p>
      </form>
    </section>
  );
}
