import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BEATS } from "@/laptop/beats";
import { CHORD, PART } from "@/laptop/film";

const player = { start: vi.fn(), stop: vi.fn(), set: vi.fn(), note: vi.fn(), chord: vi.fn(), tick: vi.fn(), level: vi.fn((band?: number) => 0.5 + (band ?? 0) / 10) };
const createSound = vi.fn(() => player);
const mixAt = vi.fn((p: number, place: string) => ({ p, place }));
vi.mock("./engine", () => ({ createSound, mixAt }));

const made: { resume: ReturnType<typeof vi.fn>; suspend: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }[] = [];
class Context {
  resume = vi.fn(async () => {});
  suspend = vi.fn(async () => {});
  close = vi.fn(async () => {});
  constructor() {
    made.push(this);
  }
}

/** Boxes for the page's parts: top and height of each, by id or, for the pin, by attribute. */
let boxes: Record<string, [top: number, height: number]> = {};
const scrollTo = (next: typeof boxes) => {
  boxes = next;
  window.scrollY += 1;
};
let frames: FrameRequestCallback[] = [];
/** Runs one animation frame. */
const frame = () => {
  const due = frames;
  frames = [];
  due.forEach((fn) => fn(0));
};

let rects: { mockRestore: () => void };
let SoundKey: typeof import("./SoundKey").SoundKey;
let film: typeof import("@/laptop/film");

beforeEach(async () => {
  vi.resetModules(); // the sound's state belongs to the page: a new page for every test
  vi.clearAllMocks();
  made.length = 0;
  frames = [];
  boxes = {};
  vi.stubGlobal("AudioContext", Context);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn));
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("scrollY", 0);
  rects = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const [top, height] = boxes[this.id || (this.hasAttribute("data-laptop-pin") ? "pin" : "")] ?? [0, 0];
    return { top, height, bottom: top + height } as DOMRect;
  });
  film = await import("@/laptop/film");
  ({ SoundKey } = await import("./SoundKey"));
});
afterEach(() => {
  cleanup(); // while the page's globals are still in place: the last key takes the sound with it
  vi.unstubAllGlobals();
  rects.mockRestore();
  delete document.documentElement.dataset.sound;
});

const key = () => screen.getByRole("button", { name: "Sound" });
/** Until the engine's import has landed. */
const settle = () => act(() => vi.dynamicImportSettled());
const press = (el = key()) => {
  fireEvent.click(el);
  return settle();
};
const heard = () => player.set.mock.lastCall?.[0];

describe("the sound key", () => {
  it("is a button called Sound, off, on the server and at first, and makes nothing before it is pressed", () => {
    expect(renderToString(<SoundKey />)).toContain('aria-pressed="false"');
    render(<SoundKey />);
    expect(key()).toHaveAttribute("aria-pressed", "false");
    expect(made).toHaveLength(0);
    expect(createSound).not.toHaveBeenCalled();
  });

  it("makes the context inside the press itself, and starts once the engine is here", async () => {
    render(<SoundKey />);
    fireEvent.click(key());
    expect(made).toHaveLength(1); // at once: an iPhone would not let it sound any later
    expect(made[0].resume).toHaveBeenCalled();
    expect(key()).toHaveAttribute("aria-pressed", "true");
    await settle();
    expect(player.start).toHaveBeenCalledTimes(1);
    expect(player.set.mock.invocationCallOrder[0]).toBeLessThan(player.start.mock.invocationCallOrder[0]);
    await press();
    expect(player.stop).toHaveBeenCalledTimes(1);
    expect(key()).toHaveAttribute("aria-pressed", "false");
    await press();
    expect(made).toHaveLength(1);
    expect(createSound).toHaveBeenCalledTimes(1);
    expect(player.start).toHaveBeenCalledTimes(2);
  });

  it("stays quiet when it is pressed again before the engine has arrived", async () => {
    render(<SoundKey />);
    fireEvent.click(key());
    fireEvent.click(key());
    await settle();
    expect(createSound).toHaveBeenCalledTimes(1);
    expect(player.start).not.toHaveBeenCalled();
    expect(key()).toHaveAttribute("aria-pressed", "false");
    expect(made[0].suspend).toHaveBeenCalled(); // and lets the audio hardware go
  });

  it("tells the page for the rest of the visit that it was switched on, so that the key past the film stays when it goes off", async () => {
    render(<SoundKey />);
    expect(document.documentElement).not.toHaveAttribute("data-sound");
    await press();
    expect(document.documentElement).toHaveAttribute("data-sound");
    await press();
    expect(key()).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement).toHaveAttribute("data-sound");
  });

  it("is one switch, however many keys there are, and goes off with the last of them", async () => {
    const bar = render(<SoundKey flat />);
    const phone = render(<SoundKey />);
    const keys = screen.getAllByRole("button", { name: "Sound" });
    await press(keys[0]);
    for (const k of keys) expect(k).toHaveAttribute("aria-pressed", "true");
    frame();
    for (const k of keys) expect((k.querySelector("[aria-hidden] > :last-child") as HTMLElement).style.getPropertyValue("--level")).toBe("0.800");
    bar.unmount();
    expect(player.stop).not.toHaveBeenCalled();
    phone.unmount();
    expect(player.stop).toHaveBeenCalledTimes(1);
    frame();
    expect(frames).toHaveLength(0);
    render(<SoundKey />);
    expect(key()).toHaveAttribute("aria-pressed", "false");
  });

  it("comes back up, and throws nothing, where there is no Web Audio", async () => {
    vi.stubGlobal("AudioContext", undefined);
    render(<SoundKey />);
    await press();
    expect(key()).toHaveAttribute("aria-pressed", "false");
    expect(player.start).not.toHaveBeenCalled();
  });

  it("comes back up when the engine cannot be built, lets the context go, and tries again on the next press", async () => {
    createSound.mockImplementationOnce(() => {
      throw new Error("no");
    });
    render(<SoundKey />);
    await press();
    expect(key()).toHaveAttribute("aria-pressed", "false");
    expect(made[0].close).toHaveBeenCalled();
    await press();
    expect(made).toHaveLength(2);
    expect(player.start).toHaveBeenCalledTimes(1);
  });

  it("holds its bars still for a visitor who asked for less motion", async () => {
    vi.mocked(window.matchMedia).mockReturnValueOnce({ matches: true } as MediaQueryList);
    render(<SoundKey />);
    await press();
    frame();
    expect((key().querySelector("[aria-hidden] > *") as HTMLElement).style.getPropertyValue("--level")).toBe("");
    expect(player.start).toHaveBeenCalled();
  });
});

describe("while it plays, the sound", () => {
  const page = (layout: string) =>
    render(
      <>
        <div data-laptop-pin="" style={{ "--laptop-layout": layout } as React.CSSProperties}>
          <nav>
            <a href="#arus">Arus</a>
          </nav>
          <div id="takar" />
          <div id="arus" />
        </div>
        <section id="about" />
        <a href="#elsewhere">Elsewhere</a>
        <SoundKey />
      </>,
    );

  it("follows the scroll through the film, then About, then the rest of the page", async () => {
    page("wide");
    boxes = { pin: [0, 8000], about: [8000, 900] };
    await press();
    expect(heard()).toEqual({ p: 0, place: "film" });
    player.set.mockClear();
    frame();
    expect(player.set).not.toHaveBeenCalled(); // the page has not moved
    scrollTo({ pin: [-3600, 8000], about: [4400, 900] });
    frame();
    expect(heard()).toEqual({ p: 0.5, place: "film" });
    scrollTo({ pin: [-7200, 8000], about: [0, 900] });
    frame();
    expect(heard()).toEqual({ p: 1, place: "about" });
    scrollTo({ pin: [-7800, 8000], about: [-600, 900] });
    frame();
    expect(heard()).toEqual({ p: 1, place: "rest" });
  });

  it("goes by what the picture shows once the stage tells it, which trails the scroll", async () => {
    page("tall");
    boxes = { pin: [-3600, 8000] };
    await press();
    film.tellFilm({ p: 0.5, v: 0.431, mode: "live", tall: true });
    frame();
    expect(heard()).toEqual({ p: 0.431, place: "film" });
  });

  it("goes by the project under the middle of the screen where there is no film", async () => {
    page("flow");
    boxes = { pin: [0, 5000], takar: [900, 1000], arus: [1900, 1000], about: [5000, 900] };
    await press();
    expect(heard()).toEqual({ p: 0, place: "film" });
    scrollTo({ pin: [-1600, 5000], takar: [-700, 1000], arus: [300, 1000], about: [3400, 900] });
    frame();
    expect(heard()).toEqual({ p: Math.round(BEATS.arus * 1000) / 1000, place: "film" });
    scrollTo({ pin: [-4800, 5000], takar: [-3900, 1000], arus: [-2900, 1000], about: [200, 900] });
    frame();
    expect(heard()).toEqual({ p: 1, place: "about" });
  });

  it("plays with the lid open where the film is not on the screen: another page, or above the Lab's own film", async () => {
    const open = { p: Math.round(BEATS.desk * 1000) / 1000, place: "film" };
    render(<SoundKey />);
    await press();
    expect(heard()).toEqual(open);
    cleanup();
    page("wide");
    boxes = { pin: [1500, 700] };
    film.tellFilm({ p: 0, v: 0, mode: "live", tall: false }); // its slider stands at the shut lid
    await press();
    expect(heard()).toEqual(open);
    scrollTo({ pin: [200, 700] });
    frame();
    expect(heard()).toEqual({ p: 0, place: "film" });
  });

  it("plays the pushed parts, the number keys and the key bar, until it is switched off", async () => {
    page("wide");
    const act3 = () => {
      window.dispatchEvent(new CustomEvent(PART, { detail: { index: 3, count: 14, strength: 0.7 } }));
      window.dispatchEvent(new CustomEvent(CHORD, { detail: { n: 2 } }));
      const link = screen.getByRole("link", { name: "Arus" });
      fireEvent.pointerDown(link);
      fireEvent.click(link);
      fireEvent.click(screen.getByRole("link", { name: "Elsewhere" }));
    };
    act3();
    expect(player.note).not.toHaveBeenCalled();
    await press();
    act3();
    expect(player.note.mock.calls).toEqual([[3, 14, 0.7]]);
    expect(player.chord.mock.calls).toEqual([[2]]);
    expect(player.tick.mock.calls).toEqual([["down"], ["up"]]);
    await press();
    act3();
    expect(player.note).toHaveBeenCalledTimes(1);
    expect(player.tick).toHaveBeenCalledTimes(2);
  });
});
