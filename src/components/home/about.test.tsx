import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { About } from "./About";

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

afterEach(() => {
  animate.mockClear();
  setReducedMotion(false);
});

describe("About without JavaScript", () => {
  it("serves the picture, lead, record and tools, and no hotspots", () => {
    const html = renderToStaticMarkup(<About />);
    expect(html).toContain('src="/laptop/desk.webp"');
    expect(html).toContain("Front-end engineer in Jakarta");
    expect(html).toContain("Work and study");
    expect(html).toContain("TypeScript");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Things on the desk");
  });
});

describe("the live desk", () => {
  it("names each object as a button, left to right across the picture", async () => {
    const { buttons } = await renderDesk();
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Toy robot, Toolbox",
      "Frames, The work",
      "Boombox, How I build",
      "Monitor, Work and study",
      "Porthole, Where I am",
    ]);
    for (const b of buttons) expect(b).toHaveAttribute("aria-expanded", "false");
  });

  it("opens a panel that takes focus, and Escape closes it and returns focus", async () => {
    const { user, buttons } = await renderDesk();
    const porthole = buttons[4];
    await user.click(porthole);
    const panel = screen.getByRole("dialog", { name: /^Porthole\W+Where I am$/ });
    expect(porthole).toHaveAttribute("aria-expanded", "true");
    expect(porthole).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveFocus();
    expect(panel).toHaveTextContent("Jakarta, Indonesia");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(porthole).toHaveFocus();
    expect(porthole).toHaveAttribute("aria-expanded", "false");
  });

  it("closes from its visible Close button too, and switches between objects", async () => {
    const { user, buttons } = await renderDesk();
    await user.click(buttons[2]);
    const tracks = screen.getByRole("dialog", { name: /^Boombox\W+How I build$/ });
    expect(within(tracks).getByText(/A retry never becomes a second order/)).toBeInTheDocument();
    expect(within(tracks).getAllByRole("link", { name: "Takar" })[0]).toHaveAttribute("href", "/projects/takar");
    await user.click(buttons[0]);
    expect(screen.getByRole("dialog", { name: /^Toy robot\W+Toolbox$/ })).toHaveTextContent("Supabase and Postgres row-level security");
    expect(buttons[2]).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(buttons[0]).toHaveFocus();
  });

  it("puts the panel after the lead, so reading order follows the page", async () => {
    const { user, buttons } = await renderDesk();
    await user.click(buttons[3]);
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
