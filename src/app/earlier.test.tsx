import { statSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { archive } from "@/config/portfolio";
import { EarlierLoop } from "./EarlierLoop";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/"), useRouter: () => ({ push: vi.fn() }) }));

const tiles = () => within(screen.getByRole("list", { name: "Earlier work" })).getAllByRole("listitem");

describe("Earlier work", () => {
  it("gives the recorded pieces a quiet loop as decoration (the note describes the piece), and the rest none", () => {
    render(<Home />);
    tiles().forEach((tile, i) => {
      const entry = archive[i];
      const video = tile.querySelector("video");
      if (!entry.loop) return expect(video).toBeNull();
      expect(video).toHaveAttribute("preload", "none");
      // the poster is a lazy <img> under the video: a video's own poster would download with the first view
      expect(video).not.toHaveAttribute("poster");
      expect(tile.querySelector("img")).toHaveAttribute("src", entry.loop.poster);
      expect(tile.querySelector("img")).toHaveAttribute("loading", "lazy");
      expect(video).toHaveAttribute("src", entry.loop.src);
      expect(video).not.toHaveAttribute("autoplay");
      expect(video).toHaveAttribute("aria-hidden", "true");
    });
    expect(archive.filter((entry) => entry.loop).map((entry) => entry.name)).toEqual(["SiteOS", "Pixy", "3D Soda Can", "Pokédex", "Orbit"]);
  });

  it("ships each loop small, with its poster", () => {
    for (const entry of archive) {
      if (!entry.loop) continue;
      for (const file of [entry.loop.src, entry.loop.poster]) {
        expect(statSync(path.join(process.cwd(), "public", file)).size).toBeLessThan(400 * 1024);
      }
    }
  });

  it("prints each name once, as text, and gives each address one link: a case study first, then the live site, then the source", () => {
    render(<Home />);
    tiles().forEach((tile, i) => {
      const entry = archive[i];
      const printed = tile.cloneNode(true) as HTMLElement;
      printed.querySelectorAll(".sr-only").forEach((hidden) => hidden.remove());
      expect(printed.textContent!.split(entry.name)).toHaveLength(2);
      expect(within(tile).getByRole("heading", { level: 3 }).querySelector("a")).toBeNull();
      const hrefs = within(tile).getAllByRole("link").map((link) => link.getAttribute("href"));
      expect(hrefs).toEqual([entry.slug && `/projects/${entry.slug}`, entry.href, entry.repository].filter(Boolean));
      expect(new Set(hrefs).size).toBe(hrefs.length);
    });
  });

  it("hangs the two products first and says what they are; their links are worded as on the film's cards", () => {
    render(<Home />);
    const products = archive.filter((entry) => entry.slug);
    expect(archive.slice(0, 2)).toEqual(products);
    const lead = document.querySelector("#earlier header p")!;
    for (const { name } of products) expect(lead).toHaveTextContent(name);
    const names = products.map((_, i) => within(tiles()[i]).getAllByRole("link").map((link) => link.getAttribute("aria-label") ?? link.textContent));
    expect(names).toEqual([
      ["Read the case study of SiteOS", "Open the live app (sign-in) of SiteOS (opens in a new tab)", "View the source of SiteOS (opens in a new tab)"],
      ["Read the case study of Pixy", "Open the live demo of Pixy (opens in a new tab)", "View the source of Pixy (opens in a new tab)"],
    ]);
  });

  it("carries a product's name over into its case study, and answers to its old addresses", () => {
    render(<Home />);
    for (const { slug, name } of archive.slice(0, 2)) {
      const tile = screen.getByRole("heading", { level: 3, name }).closest("li")!;
      expect(tile).toHaveAttribute("id", slug);
      expect(tile.querySelector(`#project-${slug}`)).toBeInTheDocument();
      expect(within(tile).getByRole("heading").style.getPropertyValue("view-transition-name")).toBe(`name-${slug}`);
    }
  });

  it("is the last thing before the contact", () => {
    render(<Home />);
    expect(document.querySelector("#about + #earlier + #contact")).toBeInTheDocument();
  });
});

describe("the page's own sound key", () => {
  it("stands after About, beside it: the stylesheet hides it by that for as long as the film's bar has one", () => {
    render(<Home />);
    const key = screen.getAllByRole("button", { name: "Sound" }).at(-1)!;
    expect(document.querySelector("#about ~ span")).toContainElement(key);
  });
});

describe("EarlierLoop", () => {
  afterEach(() => vi.unstubAllGlobals());

  function mount(query: Record<string, boolean>) {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: query[q] ?? false, addEventListener() {}, removeEventListener() {} }));
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(
      <ul>
        <li>
          <EarlierLoop src="/a.mp4" poster="/a.webp" name="A piece" />
          <a href="https://example.com">link</a>
        </li>
      </ul>,
    );
    return { tile: container.querySelector("li")!, play, pause };
  }

  it("plays while the tile is under the pointer or holds focus, and pauses after", () => {
    const { tile, play, pause } = mount({});
    fireEvent.pointerEnter(tile);
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.pointerLeave(tile);
    expect(pause).toHaveBeenCalledTimes(1);
    fireEvent.focusIn(tile);
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.focusOut(tile, { relatedTarget: document.body });
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it("on a touch screen plays while in view, and its button pauses it until it is pressed again", () => {
    let seen: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: typeof seen) {
          seen = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    const { tile, play, pause } = mount({ "(hover: none)": true });
    const video = tile.querySelector("video")!;
    act(() => seen([{ isIntersecting: true }]));
    expect(play).toHaveBeenCalledTimes(1);
    pause.mockClear(); // it stopped the one a test before this left playing
    fireEvent.play(video);
    fireEvent.click(within(tile).getByRole("button", { name: "Pause the recording of A piece" }));
    expect(pause).toHaveBeenCalledTimes(1);
    fireEvent.pause(video);
    act(() => seen([{ isIntersecting: false }]));
    act(() => seen([{ isIntersecting: true }]));
    expect(play).toHaveBeenCalledTimes(1); // the visitor stopped it: coming back into view does not restart it
    fireEvent.click(within(tile).getByRole("button", { name: "Play the recording of A piece" }));
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("plays one recording at a time: the one before stops before the next one starts", () => {
    const { tile: first } = mount({});
    const { tile: second, play, pause } = mount({});
    fireEvent.pointerEnter(first);
    pause.mockClear(); // a test before this one may have left its own playing
    fireEvent.pointerEnter(second);
    expect(pause.mock.contexts).toEqual([first.querySelector("video")]);
    expect(play.mock.contexts.at(-1)).toBe(second.querySelector("video"));
    expect(pause.mock.invocationCallOrder[0]).toBeLessThan(play.mock.invocationCallOrder.at(-1)!);
  });

  it("stays on its poster under reduced motion", () => {
    const { tile, play } = mount({ "(prefers-reduced-motion: reduce)": true });
    fireEvent.pointerEnter(tile);
    fireEvent.focusIn(tile);
    expect(play).not.toHaveBeenCalled();
  });
});
