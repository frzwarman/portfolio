import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clip } from "@/motion/keyframes";
import { scrollForProgress } from "@/motion/progress";
import { createTurn, followLag, travelPose, type Pose, type TurnConfig } from "./engine";

describe("travelPose", () => {
  const from = { x: 0, y: 0, w: 40, h: 10 };
  const to = { x: 100, y: 0, w: 60, h: 20 };
  const out: Pose = { x: NaN, y: NaN, scale: NaN };

  it("starts at the from rect, at the from rect's size", () => {
    for (const arc of [-90, 0, 37.5, 120]) {
      expect(travelPose(from, to, 0, arc, out)).toEqual({ x: 0, y: 0, scale: 0.5 });
    }
  });

  it("ends exactly at the to rect with scale 1, for any arc", () => {
    const awkward = { x: 13.37, y: -7.1, w: 3, h: 0.3 };
    const target = { x: 211.9, y: 488.03, w: 77, h: 17.7 };
    for (const arc of [-90, 0, 37.5, 120]) {
      const pose = travelPose(awkward, target, 1, arc, out);
      expect(pose.x).toBe(211.9);
      expect(pose.y).toBe(488.03);
      expect(pose.scale).toBe(1);
    }
  });

  it("bends by arc times the quadratic bezier weight 2e(1-e); at e 0.5 and arc 40 that is 20px, upward", () => {
    // straight midpoint (50, 0); path runs right, so "up" is -y; displacement 40 * 2 * 0.5 * 0.5 = 20
    const pose = travelPose(from, to, 0.5, 40, out);
    expect(pose.x).toBeCloseTo(50, 10);
    expect(pose.y).toBeCloseTo(-20, 10);
    expect(pose.scale).toBeCloseTo(0.75, 10);
  });

  it("bends continuously: a near-vertical path does not jump sides when dx changes sign", () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    const right = { ...travelPose(a, { x: 0.01, y: 200, w: 10, h: 10 }, 0.5, 88, out) };
    const left = { ...travelPose(a, { x: -0.01, y: 200, w: 10, h: 10 }, 0.5, 88, out) };
    expect(Math.abs(right.x - left.x)).toBeLessThan(0.1);
    expect(Math.abs(right.y - left.y)).toBeLessThan(0.1);
  });

  it("writes into and returns the out object", () => {
    expect(travelPose(from, to, 0.3, 10, out)).toBe(out);
  });
});

describe("followLag", () => {
  it("moves toward the target by 1 - exp(-dt / tau)", () => {
    expect(followLag(0, 1, 16, 70)).toBeCloseTo(1 - Math.exp(-16 / 70), 12);
    expect(followLag(1, 0.5, 35, 70)).toBeCloseTo(1 - 0.5 * (1 - Math.exp(-0.5)), 12);
  });

  it("is frame-rate independent: two 8ms steps equal one 16ms step", () => {
    expect(followLag(followLag(0, 1, 8, 70), 1, 8, 70)).toBeCloseTo(followLag(0, 1, 16, 70), 12);
  });

  it("returns the target exactly once within 0.0005", () => {
    expect(followLag(0.9997, 1, 1, 70)).toBe(1);
    expect(followLag(0.3004, 0.3, 1, 70)).toBe(0.3);
    expect(followLag(0.5, 0.5, 16, 70)).toBe(0.5);
  });
});

const clip: Clip = {
  tracks: [
    { id: "sheet.lift", keys: [{ t: 0, v: 0 }, { t: 0.2, v: 1 }] },
    { id: "sheet.foldTop", keys: [{ t: 0, v: 0 }, { t: 0.6, v: 0 }, { t: 0.8, v: 1 }] },
    { id: "sheet.foldBottom", keys: [{ t: 0, v: 0 }, { t: 0.7, v: 0 }, { t: 0.9, v: 1 }] },
    { id: "panel.card", keys: [{ t: 0, v: 0 }, { t: 0.1, v: 0 }, { t: 0.2, v: 1 }] },
  ],
};

const config: TurnConfig = {
  clip,
  travellers: [
    { id: "a", start: 0.2, end: 0.5, arc: 20 },
    { id: "b", start: 0.3, end: 0.6, arc: 60 },
  ],
};

const FIXTURE = `
  <section data-turn-section>
    <div data-turn-stage>
      <div data-turn-sheet data-tilt="-3">
        <div data-turn-shadow></div>
        <div data-turn-shadow="contact"></div>
        <div data-fold="top"><i data-shade></i></div>
        <div data-fold="bottom"><i data-shade></i></div>
        <i data-crease="top"></i>
        <span data-from="a" data-ghost="a" aria-hidden="true">Meja 4</span>
        <span data-from="b" data-ghost="b" aria-hidden="true">2</span>
      </div>
      <div data-turn-panel>
        <div data-step="card" data-reveal="down"></div>
        <span data-slot="a"><span data-traveller="a"><span data-hand aria-hidden="true">Meja 4</span><span data-type>Meja 4</span></span></span>
        <span data-slot="b"><span data-traveller="b"><span data-hand aria-hidden="true">2</span><span data-type>2</span></span></span>
      </div>
      <button type="button" data-turn-to="paper">Paper</button>
      <input type="range" min="0" max="1000" step="1" value="0" aria-label="Turn progress" data-turn-range />
      <button type="button" data-turn-to="software">Software</button>
      <output data-turn-readout>0%</output>
    </div>
  </section>`;

function mount(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  return root;
}

function inlineTransforms(root: HTMLElement): Element[] {
  return Array.from(root.querySelectorAll<HTMLElement>("*")).filter((el) => el.style.transform !== "");
}

let frames: FrameRequestCallback[] = [];
let now = 0;
const raf = vi.fn((cb: FrameRequestCallback) => {
  frames.push(cb);
  return frames.length;
});

function flushFrames() {
  for (let i = 0; i < 2000 && frames.length > 0; i++) {
    const batch = frames;
    frames = [];
    now += 16;
    for (const cb of batch) cb(now);
  }
}

function reducedMotion(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: matches && query === "(prefers-reduced-motion: reduce)",
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe("createTurn", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    frames = [];
    now = 0;
    raf.mockClear();
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    reducedMotion(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.matchMedia = originalMatchMedia;
    document.body.innerHTML = "";
  });

  it("goes live on create and leaves no trace after destroy", () => {
    const root = mount();
    const turn = createTurn(root, config);
    expect(root.classList.contains("is-live")).toBe(true);

    turn.setProgress(0.4);
    expect(inlineTransforms(root).length).toBeGreaterThan(0);

    turn.destroy();
    expect(root.classList.contains("is-live")).toBe(false);
    expect(root.classList.contains("is-reduced")).toBe(false);
    expect(root.classList.contains("is-software")).toBe(false);
    expect(inlineTransforms(root)).toEqual([]);
    expect(root.querySelectorAll("[data-mid]").length).toBe(0);
  });

  it("hides the read-out from assistive technology", () => {
    const root = mount();
    const turn = createTurn(root, config);
    expect(root.querySelector("[data-turn-readout]")?.getAttribute("aria-hidden")).toBe("true");
    turn.destroy();
  });

  it("under reduced motion switches stills at 0.5 and never starts a frame loop", () => {
    reducedMotion(true);
    const root = mount();
    const turn = createTurn(root, config);
    expect(root.classList.contains("is-reduced")).toBe(true);

    turn.setProgress(0.6);
    expect(root.classList.contains("is-software")).toBe(true);
    turn.setProgress(0.4);
    expect(root.classList.contains("is-software")).toBe(false);

    const range = root.querySelector<HTMLInputElement>("[data-turn-range]")!;
    range.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }));
    expect(root.classList.contains("is-software")).toBe(true);

    expect(raf).not.toHaveBeenCalled();
    expect(inlineTransforms(root)).toEqual([]);
    turn.destroy();
  });

  it("clamps progress to 0..1 and treats NaN as 0", () => {
    const root = mount();
    const turn = createTurn(root, config);
    turn.setProgress(-2);
    expect(turn.getProgress()).toBe(0);
    turn.setProgress(5);
    expect(turn.getProgress()).toBe(1);
    turn.setProgress(NaN);
    expect(turn.getProgress()).toBe(0);
    turn.destroy();
  });

  it("moves 5% per arrow key and 25% per page key on the range input", () => {
    const root = mount();
    const turn = createTurn(root, config);
    const range = root.querySelector<HTMLInputElement>("[data-turn-range]")!;
    turn.setProgress(0.5);

    range.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    flushFrames();
    expect(turn.getProgress()).toBeCloseTo(0.55, 10);
    expect(range.value).toBe("550");

    range.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    flushFrames();
    expect(turn.getProgress()).toBeCloseTo(0.3, 10);

    range.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    flushFrames();
    expect(turn.getProgress()).toBeCloseTo(0.25, 10);
    turn.destroy();
  });

  it("the Software button tweens to 1 and marks the current side", () => {
    const root = mount();
    const turn = createTurn(root, config);
    turn.setProgress(0);
    const soft = root.querySelector<HTMLButtonElement>('[data-turn-to="software"]')!;
    const paper = root.querySelector<HTMLButtonElement>('[data-turn-to="paper"]')!;
    expect(paper.getAttribute("aria-pressed")).toBe("true");

    soft.click();
    flushFrames();
    expect(turn.getProgress()).toBe(1);
    expect(soft.getAttribute("aria-pressed")).toBe("true");
    expect(paper.getAttribute("aria-pressed")).toBe("false");
    turn.destroy();
  });

  /** A 1440 stage with the sheet and panel stacked in one cell; `offset` moves each traveller off its slot. */
  function mountWide(offset = 0): HTMLElement {
    const root = mount();
    const place = (sel: string, x: number, y: number, w: number, h: number) => {
      for (const el of Array.from(root.querySelectorAll(sel))) {
        el.getBoundingClientRect = () => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) });
      }
    };
    place("[data-turn-stage]", 0, 0, 1440, 900);
    place("[data-turn-sheet]", 560, 200, 320, 420);
    place("[data-turn-panel]", 500, 150, 440, 600);
    place('[data-from="a"]', 590, 230, 120, 40);
    place('[data-from="b"]', 590, 300, 20, 32);
    place('[data-slot="a"]', 540, 260, 70 + offset, 20 + offset);
    place('[data-traveller="a"]', 540 + offset, 260 + offset, 70, 20);
    place('[data-slot="b"]', 860, 400, 10 + offset, 20 + offset);
    place('[data-traveller="b"]', 860 + offset, 400 + offset, 10, 20);
    place("[data-hand]", 0, 0, 60, 20);
    place("[data-type]", 0, 0, 70, 20);
    return root;
  }
  // the panel waits aside and the emptied sheet tucks under it, as in the real clip
  const wideConfig: TurnConfig = {
    ...config,
    clip: {
      tracks: [
        ...clip.tracks,
        { id: "scene.shift", keys: [{ t: 0, v: 0 }, { t: 0.1, v: 1 }, { t: 0.7, v: 1 }, { t: 0.9, v: 0 }] },
        { id: "sheet.slide", keys: [{ t: 0, v: 0 }, { t: 0.7, v: 0 }, { t: 0.9, v: 1 }] },
      ],
    },
  };

  it("on a wide stage lands every traveller exactly in its slot, as type, with the sheet tucked under the panel", () => {
    const root = mountWide();
    const turn = createTurn(root, wideConfig);
    const a = root.querySelector<HTMLElement>('[data-traveller="a"]')!;
    const typeA = a.querySelector<HTMLElement>("[data-type]")!;
    const handA = a.querySelector<HTMLElement>("[data-hand]")!;

    turn.setProgress(0.2); // the sheet held aside, a not yet left
    expect(a.style.transform).not.toContain("translate(0.00px,0.00px)");
    expect(typeA.style.opacity).toBe("0");
    expect(typeA.style.clipPath).toMatch(/^inset\(/); // the wide, three-surface branch
    expect(handA.style.opacity).toBe("1");
    expect(handA.style.clipPath).toBe("none");

    for (const p of [0.95, 1]) {
      turn.setProgress(p);
      for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-traveller]"))) {
        expect(el.style.transform).toBe("translate(0.00px,0.00px) rotate(0.000deg) scale(1.0000)");
        const type = el.querySelector<HTMLElement>("[data-type]")!;
        const hand = el.querySelector<HTMLElement>("[data-hand]")!;
        expect(type.style.opacity).toBe("1");
        expect(type.style.clipPath).toBe("none");
        expect(hand.style.opacity).toBe("0");
      }
    }
    turn.destroy();
  });

  it("lands on the traveller's own rest box even when its slot is offset from it", () => {
    const root = mountWide(8);
    const turn = createTurn(root, wideConfig);
    turn.setProgress(1);
    for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-traveller]"))) {
      expect(el.style.transform).toBe("translate(0.00px,0.00px) rotate(0.000deg) scale(1.0000)");
    }
    turn.destroy();
  });

  it("setProgress scrolls the page to match and survives its own scroll event", () => {
    const root = mount();
    const section = root.querySelector<HTMLElement>("[data-turn-section]")!;
    section.getBoundingClientRect = () => ({ x: 0, y: 1000, left: 0, top: 1000, width: 1440, height: 3000, right: 1440, bottom: 4000, toJSON: () => ({}) });
    Object.defineProperty(section, "offsetHeight", { configurable: true, value: 3000 });
    const turn = createTurn(root, config);
    const expected = Math.round(scrollForProgress(0.5, 1000, 3000, window.innerHeight));

    turn.setProgress(0.5);
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, expected);

    vi.spyOn(window, "scrollY", "get").mockReturnValue(expected);
    window.dispatchEvent(new Event("scroll"));
    flushFrames();
    expect(turn.getProgress()).toBe(0.5);
    turn.destroy();
  });

  it("renders the same frame for the same p however it was reached", () => {
    const root = mount();
    const turn = createTurn(root, config);
    const snapshot = () =>
      Array.from(root.querySelectorAll<HTMLElement>("*")).map((el) => el.getAttribute("style") ?? "");

    turn.setProgress(0.45);
    const direct = snapshot();
    for (const p of [0, 1, 0.2, 0.9, 0.3, 0.7]) turn.setProgress(p);
    turn.setProgress(0.45);
    expect(snapshot()).toEqual(direct);
    turn.destroy();
  });
});
