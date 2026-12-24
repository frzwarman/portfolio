import { describe, expect, it } from "vitest";
import { owner } from "@/config/portfolio";
import { CAPS, clean, copyOf, ESC, fromAddress, LIMIT, setWord, toAddress } from "./word";

describe("what can be typed", () => {
  it("keeps letters, digits and single spaces, and takes accents off", () => {
    expect(clean("  Café   24!")).toEqual({ text: "Cafe 24", why: "other", spent: "" });
    expect(clean("hi ").text).toBe("hi "); // the space before the next word
  });

  it("says when a letter has run out and when the word is full", () => {
    expect(clean("a".repeat(CAPS + 1))).toEqual({ text: "a".repeat(CAPS), why: "spent", spent: "A" });
    const full = "ABCDEFGHIJKLMNOPQRSTUVWX";
    expect(full).toHaveLength(LIMIT);
    expect(clean(full).why).toBe("");
    expect(clean(`${full}Y`)).toEqual({ text: full, why: "full", spent: "" });
  });

  it("has caps enough for the site's owner", () => expect(clean(owner.name)).toEqual({ text: owner.name, why: "", spent: "" }));
});

describe("the address", () => {
  it("gives back the word and the colour it was made from", () => {
    expect(toAddress("hi there ", 2)).toBe("/lab?word=HI+THERE&c=2");
    expect(fromAddress(Object.fromEntries(new URL(toAddress("HI THERE", 2), "https://x.test").searchParams))).toEqual({ word: "HI THERE", c: 2 });
    expect(fromAddress({ c: "4" }).c).toBe(4); // the last of the four
  });

  it("lets nothing else through", () => {
    expect(fromAddress({ word: "<b onload=x>&amp;", c: "9" })).toEqual({ word: "B ONLOADXAMP", c: 1 });
    expect(fromAddress({ word: ["TWO", "WORDS"], c: "2; x" })).toEqual({ word: "TWO", c: 1 });
    expect(fromAddress({ word: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(99) }).word).toHaveLength(LIMIT);
    expect(fromAddress({ word: "HI", c: "5" })).toEqual({ word: "HI", c: 1 }); // a link from when there were five
    expect(fromAddress({})).toEqual({ word: "", c: 1 });
  });
});

describe("the word's layout", () => {
  const lines = (word: string, tall: boolean) => {
    const rows: { y: number; text: string }[] = [];
    setWord(word, tall).places.forEach((p, i) => {
      const last = rows[rows.length - 1];
      if (p && last && Math.abs(p.y - last.y) < 0.5) last.text += word[i];
      else if (p) rows.push({ y: p.y, text: word[i] });
    });
    return rows.map((r) => r.text);
  };

  it("gives a repeated letter the next of its caps", () => {
    expect(Array.from("HELLO", (_, i) => copyOf("HELLO", i))).toEqual([0, 0, 0, 1, 0]);
  });

  it("cuts lines at spaces, and only a long word in two", () => {
    expect(lines("HELLO", false)).toEqual(["HELLO"]);
    expect(lines("HI THERE", true)).toEqual(["HI", "THERE"]);
    expect(lines("SPOTIFY", true)).toEqual(["SPOTIFY"]);
    expect(lines("TOKOPEDIA", true)).toEqual(["TOKOP", "EDIA"]);
    expect(lines("MUHAMAD FARIZ WARMAN", true)).toEqual(["MUHAMAD", "FARIZ", "WARMAN"]);
  });

  it.each([true, false])("keeps every cap and esc inside the box it reports, none on another (tall: %s)", (tall) => {
    for (const word of ["", "A", "A B", "BANK CENTRAL ASIA", "ABCDEFGHIJKLMNOPQRSTUVWX", "AAAA BBBB CCCC DDDD EEEE", "A B C D E F G H I J K L"]) {
      const { places, esc, w, h } = setWord(word, tall);
      // half of each one's width and height: esc is wider than a cap, and lower
      const at = [...places.flatMap((p) => (p ? [{ ...p, r: 0.5, d: 0.5 }] : [])), { ...esc, r: ESC / 2.16, d: 0.37 }];
      expect(at).toHaveLength(word.replace(/ /g, "").length + 1);
      for (const p of at) {
        expect(Math.abs(p.x) + p.r).toBeLessThanOrEqual(w / 2 + 1e-6);
        expect(Math.abs(p.y) + p.d).toBeLessThanOrEqual(h / 2 + 0.05);
      }
      at.forEach((p, i) => at.slice(i + 1).forEach((q) => expect(Math.abs(p.x - q.x) >= p.r + q.r || Math.abs(p.y - q.y) >= p.d + q.d).toBe(true)));
    }
  });

  it("on a portrait screen esc waits beside a short word and under a long one, which is larger for it", () => {
    const [hi, hello] = ["HI", "HELLO"].map((w) => setWord(w, true));
    expect(hi.esc.x).toBeGreaterThan(hi.places[1]!.x);
    expect(Math.abs(hi.esc.y - hi.places[1]!.y)).toBeLessThan(0.1);
    expect(hello.esc.y).toBeGreaterThan(hello.places[4]!.y + 0.8);
    expect(hello.w).toBeCloseTo(5.5);
  });
});
