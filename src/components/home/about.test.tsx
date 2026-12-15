import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { caseStudies } from "@/config/case-studies";
import { projects } from "@/config/portfolio";
import { About } from "./About";
import { backFrame, swivelFrame } from "./AboutDeskLayer";

const animate = vi.fn();
vi.mock("animejs/waapi", () => ({ waapi: { animate: (...args: unknown[]) => animate(...args) } }));

function setReducedMotion(reduce: boolean) {
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: reduce && query.includes("reduce"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
  );
}

async function renderDesk() {
  const user = userEvent.setup();
  render(<About />);
  const spots = await screen.findByRole("list", { name: "Things on the desk" });
  return { user, buttons: within(spots).getAllByRole("button") };
}

/** Frames that decode: jsdom has no image decoding or canvas, so the turn would otherwise have nothing to show. */
let contextSpy: { mockRestore(): void } | undefined;
function stubFrames() {
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1440, height: 810, close() {} }));
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: () => Promise.resolve() });
  contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage() {} })) as never);
}

afterEach(() => {
  vi.unstubAllGlobals();
  contextSpy?.mockRestore();
  contextSpy = undefined;
  delete (HTMLImageElement.prototype as Partial<HTMLImageElement>).decode;
});

afterEach(() => {
  animate.mockClear();
  setReducedMotion(false);
});

describe("About without JavaScript", () => {
  it("serves the picture and the lead, and no hotspots", () => {
    const html = renderToStaticMarkup(<About />);
    expect(html).toContain('src="/laptop/desk.webp"');
    expect(html).toContain("Front-end engineer in Jakarta");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Things on the desk");
    expect(html).not.toContain("Meet the person");
    expect(html).not.toContain("<canvas");
  });
});

describe("the live desk", () => {
  it("names each object as a button, left to right across the picture", async () => {
    const { buttons } = await renderDesk();
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Nightstand, Toolbox",
      "Frames, The work",
      "Speaker, How I build",
      "Window, Where I am",
      "Certificates, Work and study",
    ]);
    for (const b of buttons) expect(b).toHaveAttribute("aria-expanded", "false");
  });

  it("opens a panel that takes focus, and Escape closes it and returns focus", async () => {
    const { user, buttons } = await renderDesk();
    const pane = buttons[3];
    await user.click(pane);
    const panel = screen.getByRole("dialog", { name: /^Window\W+Where I am$/ });
    expect(pane).toHaveAttribute("aria-expanded", "true");
    expect(pane).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveFocus();
    expect(panel).toHaveTextContent("Jakarta, Indonesia");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(pane).toHaveFocus();
    expect(pane).toHaveAttribute("aria-expanded", "false");
  });

  it("closes from its visible Close button too, and switches between objects", async () => {
    const { user, buttons } = await renderDesk();
    await user.click(buttons[2]);
    const tracks = screen.getByRole("dialog", { name: /^Speaker\W+How I build$/ });
    expect(within(tracks).getByText(/A retry never becomes a second order/)).toBeInTheDocument();
    expect(within(tracks).getAllByRole("link", { name: "Takar" })[0]).toHaveAttribute("href", "/projects/takar");
    await user.click(buttons[0]);
    expect(screen.getByRole("dialog", { name: /^Nightstand\W+Toolbox$/ })).toHaveTextContent("Supabase and Postgres row-level security");
    expect(buttons[2]).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(buttons[0]).toHaveFocus();
  });

  it("puts the panel after the lead, so reading order follows the page", async () => {
    const { user, buttons } = await renderDesk();
    await user.click(buttons[4]);
    const panel = screen.getByRole("dialog");
    const lead = screen.getByText(/Front-end engineer in Jakarta/);
    expect(lead.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(5);
  });

  it("tweens the panel in, but not under reduced motion", async () => {
    const first = await renderDesk();
    await waitFor(() => expect(animate).not.toHaveBeenCalled());
    await act(async () => {}); // let the motion library's import settle
    await first.user.click(first.buttons[1]);
    expect(animate).toHaveBeenCalled();
    first.user.keyboard("{Escape}");

    document.body.innerHTML = "";
    animate.mockClear();
    setReducedMotion(true);
    const second = await renderDesk();
    await act(async () => {});
    await second.user.click(second.buttons[1]);
    expect(screen.getAllByRole("dialog")[0]).toBeInTheDocument();
    expect(animate).not.toHaveBeenCalled();
  });

  it("keeps every ambient loop, the lean and the scroll entrance behind prefers-reduced-motion: no-preference", () => {
    for (const file of ["AboutDesk.module.css", "About.module.css"]) {
      const css = readFileSync(path.join(__dirname, file), "utf8");
      const motion = Array.from(css.matchAll(/^\s*(animation|transition):/gm));
      expect(motion.length).toBeGreaterThan(0);
      for (const m of motion) {
        // the nearest enclosing @media above each declaration is the no-preference one (the chips' hover fade excepted: opacity only)
        const before = css.slice(0, m.index);
        const media = before.slice(before.lastIndexOf("@media"));
        const inChip = /\.chip \{[^}]*$/.test(before) || /\.spot::before \{[^}]*$/.test(before);
        if (!inChip) expect(media.startsWith("@media (prefers-reduced-motion: no-preference)")).toBe(true);
      }
    }
  });
});

describe("the person at the desk", () => {
  const meet = () => screen.findByRole("button", { name: "Meet the person at the desk" });

  it("turns from the back to the front with a slow start and a settle past the last frame, and back evenly", () => {
    const steps = Array.from({ length: 101 }, (_, k) => swivelFrame(k / 100));
    expect(steps[0]).toBe(0);
    expect(steps[100]).toBe(12);
    expect(steps[20]).toBeLessThanOrEqual(2); // slow start
    const firstFront = steps.indexOf(12);
    expect(Math.min(...steps.slice(firstFront))).toBe(11); // overshoots, then settles on the front
    const back = Array.from({ length: 101 }, (_, k) => backFrame(k / 100));
    expect(back[0]).toBe(12);
    expect(back[100]).toBe(0);
    for (let k = 1; k < back.length; k++) expect(back[k]).toBeLessThanOrEqual(back[k - 1]);
  });

  it("is a named button that opens what I am like to work with, from config facts only, with focus inside", async () => {
    stubFrames();
    const user = userEvent.setup();
    render(<About />);
    const figure = await meet();
    expect(figure).toHaveAttribute("aria-expanded", "false");
    await user.click(figure); // the frames are not all in yet: it jumps to the front frame
    const panel = await screen.findByRole("dialog", { name: /^Me\W+What I am like to work with$/ });
    expect(panel).toHaveFocus();
    expect(figure).toHaveAccessibleName("Turn the chair back");
    expect(figure).toHaveAttribute("aria-expanded", "true");
    expect(figure).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveTextContent("I build the software that replaces the paperwork.");
    expect(panel).toHaveTextContent("I was the sole developer on all four products here.");
    expect(panel).toHaveTextContent("a retry never becomes a second order");
    // the facts behind the lines
    expect(projects).toHaveLength(4);
    for (const c of caseStudies) expect(c.role[0]).toMatch(/^Sole developer/);
    expect(panel).toHaveTextContent("Front End Engineer at Pensieve, South Jakarta, since Mar 2026");
    expect(within(panel).getByRole("link", { name: "Email me" })).toHaveAttribute("href", expect.stringMatching(/^mailto:/));
    expect(within(panel).getByRole("link", { name: "Other ways to reach me" })).toHaveAttribute("href", "#contact");
  });

  it("turns back to the desk and opens the object picked while it faces the viewer", async () => {
    stubFrames();
    const user = userEvent.setup();
    render(<About />);
    const figure = await meet();
    await user.click(figure);
    await screen.findByRole("dialog", { name: /^Me/ });
    await user.click(document.querySelector<HTMLElement>('[data-spot="certificates"]')!);
    await screen.findByRole("dialog", { name: /^Certificates/ });
    await waitFor(() => expect(figure).toHaveAccessibleName("Meet the person at the desk"));
  });

  it("says nothing turned when the frames cannot load", async () => {
    const user = userEvent.setup();
    render(<About />);
    const figure = await meet();
    await user.click(figure);
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByRole("dialog", { name: /What I am like to work with/ })).toBeNull();
    expect(figure).toHaveAccessibleName("Meet the person at the desk");
  });

  it("turns back from its Turn back button or Escape, returning focus to the person", async () => {
    stubFrames();
    const user = userEvent.setup();
    render(<About />);
    const figure = await meet();
    await user.click(figure);
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: "Turn back" }));
    await waitFor(() => expect(figure).toHaveAccessibleName("Meet the person at the desk"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(figure).toHaveFocus();

    await user.click(figure);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(figure).toHaveAccessibleName("Meet the person at the desk"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(figure).toHaveFocus();
  });

  it("plays every frame in order once they are decoded, and backwards on the way back", async () => {
    const drawn: number[] = [];
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb((clock += 50))));
    vi.stubGlobal("createImageBitmap", async (img: HTMLImageElement) => ({ width: 1440, height: 810, no: Number(/(\d\d)\.webp/.exec(img.src)![1]), close() {} }));
    const decode = vi.fn(() => Promise.resolve());
    Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: decode });
    const ctx = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage: (f: { no: number }) => drawn.push(f.no) })) as never);
    try {
      const user = userEvent.setup();
      render(<About />);
      const figure = await meet();
      const real = window.getComputedStyle.bind(window);
      vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
        const css = real(el);
        return { ...css, getPropertyValue: (name: string) => (name === "--about-swivel" ? "1400ms" : css.getPropertyValue(name)) } as CSSStyleDeclaration;
      });
      await waitFor(() => expect(drawn).toEqual([0])); // the resting frame replaces the poster
      await waitFor(() => expect(decode).toHaveBeenCalledTimes(13), { timeout: 3000 });
      await act(() => new Promise((r) => setTimeout(r, 10))); // the last bitmap lands
      await user.click(figure);
      await screen.findByRole("dialog", {}, { timeout: 3000 });
      const turn = drawn.slice(1);
      expect(turn.at(-1)).toBe(12);
      expect(new Set(turn).size).toBe(13); // every frame, from the resting one
      drawn.length = 0;
      await user.keyboard("{Escape}");
      await waitFor(() => expect(drawn.at(-1)).toBe(0), { timeout: 3000 });
      for (let k = 1; k < drawn.length; k++) expect(drawn[k]).toBeLessThan(drawn[k - 1]);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      delete (HTMLImageElement.prototype as Partial<HTMLImageElement>).decode;
      ctx.mockRestore();
    }
  });

  it("jumps straight to the front frame and opens the panel under reduced motion", async () => {
    stubFrames();
    setReducedMotion(true);
    const user = userEvent.setup();
    render(<About />);
    await user.click(await meet());
    expect(await screen.findByRole("dialog", { name: /What I am like to work with/ })).toHaveFocus();
    expect(animate).not.toHaveBeenCalled();
  });
});
