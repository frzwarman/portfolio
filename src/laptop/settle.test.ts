import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BEATS } from "./beats";
import { goal, grey, mountSettle } from "./settle";
import { textAt } from "./worlds";

const LEAD = 0.0396; // --laptop-lead-leave
const stops = [BEATS.bang, BEATS.forma, BEATS.takar, BEATS.arus, BEATS.siteos, BEATS.pixy, BEATS.fold, BEATS.room];
const lasts = [LEAD, BEATS["bang.hold"], BEATS["forma.hold"], BEATS["takar.hold"], BEATS["arus.hold"], BEATS["siteos.hold"], BEATS["pixy.hold"], BEATS.end];

describe("goal", () => {
  it("leaves every place with words alone, and gives every other place one to go to", () => {
    for (let i = 0; i <= 1000; i++) {
      const p = i / 1000;
      for (const dir of [1, -1] as const) {
        const to = goal(p, dir, LEAD);
        expect(to === null, `${p}`).toBe(!grey(p));
        if (to === null) continue;
        expect([...stops, ...lasts]).toContain(to);
        expect(grey(to)).toBe(false); // it never has to move twice
        const on = Math.sign(to - p) === dir ? to : goal(p, dir, LEAD, to)!;
        expect(Math.sign(on - p)).toBe(dir); // the second try always goes on
        expect(on).toBe(dir > 0 ? stops.find((s) => s > p) : lasts.findLast((s) => s < p));
      }
    }
  });

  it("goes on in the direction of the scroll, and back from hardly outside a stop", () => {
    const key = BEATS["arus.key"];
    expect(goal(key, 1, LEAD)).toBe(BEATS.arus);
    expect(goal(key, -1, LEAD)).toBe(BEATS["takar.hold"]);
    const out = BEATS["takar.hold"] + 0.01;
    expect(textAt(out)).toBe("");
    expect(goal(out, 1, LEAD)).toBe(BEATS["takar.hold"]);
    expect(goal(out, 1, LEAD, BEATS["takar.hold"])).toBe(BEATS.arus);
    expect(goal(BEATS["arus.hold"] + 0.01, 1, LEAD, BEATS["takar.hold"])).toBe(BEATS["arus.hold"]); // another stop's own first try
  });

  it("lets a visitor rest anywhere on the statement", () => {
    for (const p of [0, 0.0123, LEAD, BEATS.open, 0.08]) expect(goal(p, 1, LEAD)).toBeNull();
    expect(goal(BEATS.booted - 0.01, 1, LEAD)).toBe(BEATS.bang);
  });

  it("enters the opening where the statement's lead still stands (tokens.css)", () => {
    const css = readFileSync(path.join(process.cwd(), "src/styles/tokens.css"), "utf8");
    expect(css).toMatch(new RegExp(`--laptop-lead-leave:\\s*${LEAD};`));
    for (const t of ["wait", "min", "max"]) expect(css).toMatch(new RegExp(`--laptop-settle-${t}:\\s*[\\d.]+m?s;`));
  });
});

/** A pin of ten screens of 1000 px (p = y / 9000), in a browser with scrollend and in one without (Safari before 26.2). */
describe.each([true, false])("mountSettle, scrollend: %s", (scrollend) => {
  const kept = Object.getOwnPropertyDescriptor(window, "onscrollend");
  let y = 0;
  let off = () => {};
  let pin: HTMLElement;
  let long: number;
  const at = (p: number) => Math.round(p * 9000);
  const scroll = (to: number) => {
    y = to;
    document.dispatchEvent(new Event("scroll"));
    if (scrollend) document.dispatchEvent(new Event("scrollend"));
  };
  const wheel = (dy: number) => {
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: dy }));
    scroll(y + dy);
  };
  const touch = (type: string, n: number) => window.dispatchEvent(Object.assign(new Event(type), { touches: Array(n) }));
  const later = (ms: number) => vi.advanceTimersByTime(ms);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    if (!scrollend) delete (window as { onscrollend?: unknown }).onscrollend;
    y = 0;
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => y);
    vi.stubGlobal("innerHeight", 1000);
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(99999);
    vi.stubGlobal("scrollTo", (o: { top: number }) => scroll(o.top));
    document.body.innerHTML = "<div><div></div></div>";
    pin = document.body.firstElementChild as HTMLElement;
    for (const [name, v] of [["layout", "wide"], ["lead-leave", `${LEAD}`], ["settle-wait", "180ms"], ["settle-min", "600ms"], ["settle-max", "1.1s"]]) pin.style.setProperty(`--laptop-${name}`, v);
    const stage = pin.firstElementChild as HTMLElement;
    pin.getBoundingClientRect = () => ({ top: -y }) as DOMRect;
    long = 10000;
    Object.defineProperty(pin, "offsetHeight", { get: () => long });
    Object.defineProperty(stage, "offsetHeight", { value: 1000 });
    scroll(at(BEATS["arus.key"]));
    off = mountSettle(pin, stage);
  });
  afterEach(() => {
    off();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    if (kept) Object.defineProperty(window, "onscrollend", kept);
  });

  it("goes on once the visitor's scroll has been quiet, and rests there", () => {
    wheel(10);
    later(150);
    wheel(10);
    const from = y;
    later(150);
    expect(y).toBe(from);
    later(1300);
    expect(y).toBeCloseTo(BEATS.arus * 9000, 6);
    later(5000);
    expect(y).toBeCloseTo(BEATS.arus * 9000, 6);
  });

  it("leaves a scroll alone that is not the visitor's: a reload, a link, Home and End, the back button", () => {
    const from = y + 40;
    const stays = (before: () => void) => {
      wheel(-1); // the visitor's own, and then:
      before();
      scroll(from);
      later(3000);
      expect(y).toBe(from);
    };
    scroll(from);
    later(3000);
    expect(y).toBe(from);
    stays(() => document.body.click());
    stays(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "End" })));
    stays(() => window.dispatchEvent(new Event("popstate")));
  });

  it("stops at once under a wheel, a key, a press and a finger, and waits for the finger to leave", () => {
    const underway = () => {
      scroll(at(BEATS["arus.key"]));
      wheel(10);
      later(600);
      expect(y).toBeGreaterThan(at(BEATS["arus.key"]) + 20);
      expect(y).toBeLessThan(BEATS.arus * 9000 - 20);
    };
    for (const hand of [
      () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })),
      () => window.dispatchEvent(Object.assign(new Event("pointerdown"), { pointerType: "mouse" })),
      () => (touch("touchstart", 1), touch("touchend", 0)),
    ]) {
      underway();
      const was = y;
      hand();
      later(3000);
      expect(y).toBe(was);
    }
    underway();
    touch("touchstart", 1);
    touch("touchmove", 1);
    scroll(y - 200);
    const held = y;
    later(3000);
    expect(y).toBe(held);
    touch("touchend", 0);
    later(3000);
    expect(y).toBeCloseTo(BEATS["takar.hold"] * 9000, 6); // the finger went up the page
  });

  it("takes small steps out of a stop back once, then on, however often they interrupt it", () => {
    scroll(BEATS["takar.hold"] * 9000);
    const seen = Array.from({ length: 40 }, () => (wheel(8), later(400), y));
    const back = seen.findIndex((v, i) => i > 0 && v < seen[i - 1]);
    expect(back).toBeGreaterThan(0);
    const on = seen.findIndex((v, i) => i > back && v > seen[i - 1]);
    for (let i = on + 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]);
  });

  it("goes the way of the scroll, not of a finger that slips as it lifts", () => {
    wheel(60);
    wheel(-2);
    later(3000);
    expect(y).toBeCloseTo(BEATS.arus * 9000, 6);
  });

  it("is not left half way by a wheel that scrolls nothing: sideways, or less than a pixel", () => {
    for (const by of [{ deltaX: 1 }, { deltaY: 0.2 }]) {
      scroll(at(BEATS["arus.key"]));
      wheel(10);
      later(600);
      window.dispatchEvent(new WheelEvent("wheel", by));
      later(3000);
      expect(y).toBeCloseTo(BEATS.arus * 9000, 6);
    }
  });

  it("goes on to the same stop when the page changes shape under it, but not into flow", () => {
    const from = at(BEATS["arus.key"]);
    for (const layout of ["wide", "flow"]) {
      long = 10000;
      scroll(from);
      wheel(10);
      later(400);
      long = 8200; // the same scroll is now far past that stop
      pin.style.setProperty("--laptop-layout", layout);
      const was = y;
      window.dispatchEvent(new Event("resize"));
      later(3000);
      expect(y).toBeCloseTo(layout === "flow" ? was : BEATS.arus * 7200, 6);
    }
  });

  it("after the film brings the edge of a picture to the top, onwards only, and leaves a longer section alone", () => {
    const contact = document.body.appendChild(document.createElement("section"));
    contact.id = "contact";
    contact.getBoundingClientRect = () => ({ top: 12000 - y }) as DOMRect;
    let height = 1000;
    Object.defineProperty(contact, "offsetHeight", { get: () => height });
    const end = (from: number, dy: number) => {
      scroll(from);
      wheel(dy);
      later(3000);
      return y;
    };
    expect(end(11700, 100)).toBe(12000);
    expect(end(12300, -100)).toBe(12000);
    expect(end(12000, 100)).toBe(12100);
    expect(end(12000, -100)).toBe(11900);
    expect(end(11500, 100)).toBe(11600);
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValueOnce(13200);
    expect(end(12300, -100)).toBe(12200); // bounced off the bottom of the page
    height = 1200;
    expect(end(11700, 100)).toBe(11800);
  });

  it("does nothing in flow, and lets go of a page that something else has moved", () => {
    wheel(10);
    later(500);
    scroll(at(0.5));
    later(3000);
    expect(y).toBe(at(0.5));
    pin.style.setProperty("--laptop-layout", "flow");
    scroll(at(BEATS["arus.key"]));
    wheel(10);
    const from = y;
    later(3000);
    expect(y).toBe(from);
  });
});
