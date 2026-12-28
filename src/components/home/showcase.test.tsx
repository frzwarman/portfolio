import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountStage, type AnchorFn, type StageOptions } from "@/laptop/stage";
import { projects } from "@/config/portfolio";
import { BEATS } from "@/laptop/beats";
import { WORLDS } from "@/laptop/worlds";
import { LaptopHero } from "./LaptopHero";

vi.mock("@/laptop/stage", () => ({ mountStage: vi.fn(() => () => {}), readLayout: () => "flow" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./HeroLiquid", () => ({ HeroLiquid: () => <span aria-hidden="true" /> }));

/** The middle of each world's hold. */
const HOLD = Object.fromEntries(WORLDS.map((w) => [w, (BEATS[w] + BEATS[`${w}.hold`]) / 2]));
const engine = () => vi.mocked(mountStage).mock.calls.at(-1)![0] as StageOptions;
/** Every window a 100 x 60 box at (10, 10). */
const windows: AnchorFn = (name, out) => {
  const AT: Record<string, [number, number]> = { tl: [10, 10], tr: [110, 10], br: [110, 70], bl: [10, 70] };
  const c = AT[name.split(".")[2]];
  if (!name.startsWith("win.") || !c) return false;
  out.set([c[0], c[1], 0.5, 1]);
  return true;
};

const play = vi.fn(() => Promise.resolve());
const pause = vi.fn();
beforeEach(() => {
  vi.mocked(mountStage).mockClear();
  play.mockClear();
  pause.mockClear();
  Object.assign(HTMLMediaElement.prototype, { play, pause, load: () => {} });
  // jsdom lays nothing out: every box 256 x 160, as the window's own
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 256 });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 160 });
});
afterEach(() => {
  for (const k of ["play", "pause", "load"]) delete (HTMLMediaElement.prototype as unknown as Record<string, unknown>)[k];
  for (const k of ["offsetWidth", "offsetHeight"]) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
});

async function live() {
  const view = render(<LaptopHero />);
  act(() => engine().onMode!("live"));
  await vi.waitFor(() => {
    act(() => engine().onProgress!(HOLD.takar, "takar", windows, HOLD.takar));
    expect(view.container.querySelector<HTMLElement>("[data-window-link]")!.style.transform).toMatch(/^matrix3d/);
  });
  return view;
}

describe("the showcase", () => {
  it("lists each project's three facts in its card, numbered, as one list for assistive technology", () => {
    render(<LaptopHero />);
    for (const project of projects) {
      const list = screen.getByRole("list", { name: `${project.name} in three facts` });
      expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(project.facts.map((f, i) => `0${i + 1} ${f}`));
    }
    // the card's list is the one copy
    for (const project of projects) for (const fact of project.facts) expect(document.querySelector("[data-laptop-stage]")).not.toHaveTextContent(fact);
  });

  it("says what each recording shows in its project's card, after the facts, and not in the stage", () => {
    render(<LaptopHero />);
    for (const project of projects) {
      if (!project.clip) continue;
      const said = screen.getByRole("list", { name: `${project.name} in three facts` }).closest("details")!.nextElementSibling;
      expect(said!.firstElementChild).toHaveClass("sr-only"); // the way to pause it for whoever is not on the window comes with it
      expect(said).toHaveTextContent(project.clip.label);
      expect(document.querySelector("[data-laptop-stage]")).not.toHaveTextContent(project.clip.label);
    }
  });

  it("gives each clip a muted, looping, inline video on the window, with no sources until its step is near", async () => {
    const { container } = render(<LaptopHero />);
    const videos = Array.from(container.querySelectorAll<HTMLVideoElement>("[data-window-link] video"));
    expect(videos.map((v) => v.dataset.clip)).toEqual(projects.filter((p) => p.clip).map((p) => p.slug));
    for (const v of videos) {
      expect(v.muted && v.loop && v.hasAttribute("playsinline") && !v.controls).toBe(true);
      expect(v.getAttribute("preload")).toBe("none");
      expect(Array.from(v.querySelectorAll("source"), (s) => s.getAttribute("src"))).toEqual([null, null]);
      expect(v).not.toHaveAttribute("aria-describedby"); // it sits in a hidden link: what it shows is said in the project's card
    }
    act(() => engine().onMode!("live"));
    act(() => engine().onProgress!(BEATS["bang.hold"], "work", () => false, BEATS["bang.hold"])); // the first is next: armed; the last is not
    const [first, last] = [videos[0], videos.at(-1)!];
    const src = projects[0].clip!.src;
    expect(Array.from(first.querySelectorAll("source"), (s) => s.getAttribute("src"))).toEqual([`${src}.av1.mp4`, `${src}.h264.mp4`]);
    expect(first.getAttribute("poster")).toBe(`${src}.jpg`);
    expect(last.querySelector("source")!.getAttribute("src")).toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it("plays the clip only while its window is held, and pauses and rewinds it after", async () => {
    const { container } = await live();
    const takar = container.querySelector<HTMLVideoElement>("video[data-clip='takar']")!;
    expect(play.mock.contexts).toContain(takar);
    takar.currentTime = 3;
    act(() => engine().onProgress!(BEATS["arus.key"], "arus", windows, BEATS["arus.key"])); // between holds
    expect(pause.mock.contexts).toContain(takar);
    expect(takar.currentTime).toBe(0);
    play.mockClear();
    act(() => engine().onProgress!(HOLD.takar, "takar", windows, HOLD.takar));
    expect(play).toHaveBeenCalledTimes(1);
    act(() => engine().onMode!("stills")); // the stills keep their still
    expect(pause).toHaveBeenCalled();
  });

  it("opens the case study from the window through the card's own link, so it gets the view transition", async () => {
    const { container } = await live();
    const link = container.querySelector<HTMLAnchorElement>("[data-window-link]")!;
    expect(link).toHaveAttribute("href", "/projects/takar");
    expect(link).not.toHaveAttribute("target");
    const card = within(container.querySelector<HTMLElement>("#takar")!).getByRole("link", { name: "Read the case study of Takar" });
    const clicked = vi.fn((e: Event) => e.preventDefault());
    card.addEventListener("click", clicked);
    act(() => link.click());
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  // Atlas has no case study: its window leads where its card's own link does, in a tab of its own like every way out
  it("opens the live site from the window of a project without a case study, through the card's own link", async () => {
    const { container } = await live();
    act(() => engine().onProgress!(HOLD.atlas, "atlas", windows, HOLD.atlas));
    const link = container.querySelector<HTMLAnchorElement>("[data-window-link]")!;
    expect(link).toHaveAttribute("href", "https://atlas.farizwarman.id/");
    const card = within(container.querySelector<HTMLElement>("#atlas")!).getByRole("link", { name: /^Open the live demo of Atlas/ });
    expect(card).toHaveAttribute("target", "_blank");
    const clicked = vi.fn((e: Event) => e.preventDefault());
    card.addEventListener("click", clicked);
    act(() => link.click());
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("animates the clip only by opacity, with motion behind no-preference", () => {
    const css = readFileSync(join(__dirname, "LaptopStage.module.css"), "utf8");
    const clip = css.match(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.clip \{([^}]*)\}/)![1];
    expect(clip.trim()).toMatch(/^transition: opacity /);
  });
});
