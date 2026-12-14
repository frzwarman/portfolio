import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountStage, type AnchorFn, type StageOptions } from "@/laptop/stage";
import { TALL_BELOW } from "@/paper-gl/show";
import { BEATS } from "@/laptop/beats";
import { LaptopStage, framing } from "./LaptopStage";

vi.mock("@/laptop/stage", () => ({ mountStage: vi.fn(() => () => {}), readLayout: () => "flow" }));
const animate = vi.fn();
vi.mock("animejs/waapi", () => ({ waapi: { animate: (...a: unknown[]) => animate(...a) } }));

/** The options the component passed to the engine on its last mount. */
const engine = () => vi.mocked(mountStage).mock.calls.at(-1)![0] as StageOptions;
const nowhere: AnchorFn = () => false;

function renderStage() {
  return render(
    <div data-laptop-pin>
      <div>
        <LaptopStage />
      </div>
    </div>,
  );
}

beforeEach(() => {
  vi.mocked(mountStage).mockClear();
  animate.mockClear();
});

describe("LaptopStage", () => {
  it("indexes the page in a Touch Bar: esc, the four products in order, About, and Contact last", () => {
    renderStage();
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const links = within(within(nav).getByRole("list")).getAllByRole("link");
    expect(links.map((a) => [a.getAttribute("aria-label") ?? a.textContent, a.getAttribute("href")])).toEqual([
      ["esc top, back to top", "/#top"],
      ["01 Takar", "/#takar"],
      ["02 Arus", "/#arus"],
      ["03 SiteOS", "/#siteos"],
      ["04 Pixy", "/#pixy"],
      ["About", "/#about"],
      ["Contact", "/#contact"],
    ]);
    expect(within(nav).getByRole("link", { name: "esc top, back to top" })).toBeInTheDocument();
    expect(nav.querySelector("ol")).not.toBeNull();
  });

  it("marks the key of the docked step as the current location, and none between projects", () => {
    renderStage();
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const current = () => within(nav).queryAllByRole("link").filter((a) => a.getAttribute("aria-current") === "location");
    expect(current()).toHaveLength(0);

    act(() => engine().onProgress!(0.34, "takar", nowhere, 0.34));
    expect(current().map((a) => a.textContent)).toEqual(["01 Takar"]);
    act(() => engine().onProgress!(0.79, "pixy", nowhere, 0.79));
    expect(current().map((a) => a.textContent)).toEqual(["04 Pixy"]);
    act(() => engine().onProgress!(0.01, "intro", nowhere, 0.01));
    expect(current().map((a) => a.getAttribute("aria-label"))).toEqual(["esc top, back to top"]);
    act(() => engine().onProgress!(0.22, "work", nowhere, 0.22));
    expect(current()).toHaveLength(0);
  });

  it("keeps the picture decorative: a poster with empty alt that loads first, a hidden canvas, and a text equivalent", () => {
    const { container } = renderStage();
    const root = container.querySelector("[data-laptop-stage]")!;
    expect(root).toHaveAttribute("data-mode", "poster");
    const poster = root.querySelector("img")!;
    expect(poster).toHaveAttribute("alt", "");
    expect(poster).toHaveAttribute("src", "/laptop/wide/shut.webp");
    expect(poster).toHaveAttribute("fetchpriority", "high");
    expect(poster).toHaveAttribute("width", "1440");
    expect(root.querySelector("canvas")).toHaveAttribute("aria-hidden", "true");
    expect(
      screen.getByText(
        "A 13-inch laptop with stickers on its lid. As you scroll it opens, shows four app windows, comes apart into its layers while the windows spread out, brings each project's window forward in turn, then goes back together and shuts.",
      ),
    ).toBeInTheDocument();
  });

  it("hands the engine the pin, the stage box and the canvas", () => {
    const { container } = renderStage();
    const o = engine();
    expect(o.pin).toBe(container.querySelector("[data-laptop-pin]"));
    expect(o.stage).toBe(container.querySelector("[data-laptop-pin] > div"));
    expect(o.canvas).toBe(container.querySelector("canvas"));
  });

  it("shows the engine's mode on the root", () => {
    const { container } = renderStage();
    act(() => engine().onMode!("stills"));
    expect(container.querySelector("[data-laptop-stage]")).toHaveAttribute("data-mode", "stills");
  });

  it("fetches only the stills on show and the next one along, and cross-fades them by opacity", () => {
    const { container } = renderStage();
    const stills = () => Array.from(container.querySelectorAll<HTMLImageElement>("[data-still] img"));
    expect(stills()).toHaveLength(10);
    expect(stills().filter((img) => img.getAttribute("src"))).toHaveLength(0);

    act(() => engine().onStills!("bang", "takar", 0.25));
    const fetched = stills().filter((img) => img.getAttribute("src")).map((img) => img.getAttribute("src"));
    expect(fetched).toEqual(["/laptop/wide/bang.webp", "/laptop/wide/takar.webp", "/laptop/wide/arus.webp"]);
    const opacity = (name: string) => container.querySelector<HTMLElement>(`[data-still="${name}"]`)!.style.opacity;
    expect(opacity("bang")).toBe("1");
    expect(opacity("takar")).toBe("0.25");
    expect(opacity("shut")).toBe("0");
  });

  it("floats the Touch Bar under exactly the conditions that pin the hero", () => {
    // the pinned media query is written in both modules: LaptopHero decides, LaptopStage follows
    const pinned = (file: string) =>
      readFileSync(join(__dirname, file), "utf8")
        .match(/@media \(scripting: enabled\)[^{]*\{/)![0]
        .replace(/\s+/g, " ");
    expect(pinned("LaptopStage.module.css")).toBe(pinned("LaptopHero.module.css"));
  });

  // the picture keeps out of the text: smaller under the statement until the lid is open, and from pixy's hold to
  // the fold it moves aside (wide: right, tall: up) so the closing text never lies on the laptop
  it("frames the picture by the show: in from the shut laptop to the open lid, out from pixy's hold to the fold", () => {
    expect(framing(0)).toEqual({ in: 1, out: 0 });
    expect(framing(BEATS.open / 2)).toEqual({ in: 0.5, out: 0 });
    expect(framing(BEATS.open)).toEqual({ in: 0, out: 0 });
    expect(framing(BEATS.takar)).toEqual({ in: 0, out: 0 });
    expect(framing(BEATS["pixy.hold"])).toEqual({ in: 0, out: 0 });
    expect(framing(BEATS.fold)).toEqual({ in: 0, out: 1 });
    expect(framing(1)).toEqual({ in: 0, out: 1 });
  });

  it("writes the framing on the stage as it changes, by the picture's progress", () => {
    const { container } = renderStage();
    const root = container.querySelector<HTMLElement>("[data-laptop-stage]")!;
    act(() => engine().onProgress!(0.96, "outro", nowhere, 0.93));
    expect(root.style.getPropertyValue("--laptop-in")).toBe("0");
    expect(root.style.getPropertyValue("--laptop-out")).toBe("1");
    act(() => engine().onProgress!(0.02, "intro", nowhere, 0));
    expect(root.style.getPropertyValue("--laptop-in")).toBe("1");
    expect(root.style.getPropertyValue("--laptop-out")).toBe("0");
  });

  it("frames the picture under the same wide and tall conditions as the text, and moves only by transform", () => {
    const read = (file: string) => readFileSync(join(__dirname, file), "utf8").replace(/\s+/g, " ");
    const queries = (css: string) => Array.from(css.matchAll(/@media (\(scripting: enabled\)[^{]*)\{/g), (m) => m[1].trim());
    const hero = queries(read("LaptopHero.module.css"));
    const stage = read("LaptopStage.module.css");
    const wide = hero.find((q) => q.includes("aspect-ratio >= 8/7") && !q.includes("aspect-ratio < 8/7") && !q.includes("height < 45rem"))!;
    const tall = hero.find((q) => q.includes("aspect-ratio < 8/7") && !q.includes("aspect-ratio >= 8/7") && !q.includes("37.5rem"))!;
    expect(queries(stage)).toEqual(expect.arrayContaining([wide, tall]));
    expect(stage).toMatch(/--laptop-out-x: var\(--laptop-out-x-wide\)/);
    expect(stage).toMatch(/--laptop-out-y: var\(--laptop-out-y-tall\)/);
    // the framed layers are moved by transform alone, never by layout properties
    const framed = stage.match(/\.poster, \.stills, \.floor, \.canvas \{([^}]*)\}/)![1];
    expect(framed.trim()).toMatch(/^transform: /);
    expect(framed).not.toMatch(/(^|;)\s*(left|top|width|height|margin)/);
  });

  it("lays a contact shadow on the floor under the laptop in live mode only, decorative", () => {
    const { container } = renderStage();
    const floor = container.querySelector("[data-laptop-stage] > span[aria-hidden='true']")!;
    expect(floor.firstElementChild).not.toBeNull();
    expect(floor.nextElementSibling?.tagName).toBe("CANVAS"); // under the scene
    const show = JSON.parse(readFileSync(join(__dirname, "../../../public/models/mbp13.json"), "utf8"));
    for (const c of ["tl", "tr", "br", "bl"]) expect(show.anchors[`floor.${c}`].node).toBe("Lp_BottomCase");
  });

  it("switches to the portrait layout, pictures and cameras at one aspect everywhere: 8/7", () => {
    // near-square windows (up to 8:7) take the portrait layout, where the card sits under the laptop instead of beside it
    const read = (file: string) => readFileSync(join(__dirname, file), "utf8");
    const files = ["LaptopStage.module.css", "LaptopHero.module.css", "LaptopStage.tsx", "LaptopHero.tsx"];
    const ratios = files.flatMap((f) => Array.from(read(f).matchAll(/aspect-ratio\s*[<>]=?\s*([\d.]+\s*\/\s*[\d.]+)/g), (m) => `${f}: ${m[1].replace(/\s/g, "")}`));
    expect(ratios.length).toBeGreaterThan(8);
    expect(ratios.filter((r) => !r.endsWith(": 8/7"))).toEqual([]);
    expect(TALL_BELOW).toBe(8 / 7);
  });

  it("keeps the window link out of the accessibility tree and the tab order", () => {
    const { container } = renderStage();
    const link = container.querySelector("[data-window-link]")!;
    expect(link).toHaveAttribute("aria-hidden", "true");
    expect(link).toHaveAttribute("tabindex", "-1");
    expect(link).toHaveAttribute("href", "https://possum.farizz-a.workers.dev/"); // a real href from the first paint: crawlable
    expect(screen.queryAllByRole("link").includes(link as HTMLElement)).toBe(false);
  });

  describe("the scatter", () => {
    // each window a 100 x 60 box, one per row of the stage, square to the camera
    const ROW: Record<string, number> = { takar: 0, arus: 1, siteos: 2, pixy: 3 };
    const AT: Record<string, [number, number]> = { tl: [0, 0], tr: [100, 0], br: [100, 60], bl: [0, 60] };
    const windows: AnchorFn = (name, out) => {
      const [, slug, c] = name.split(".");
      if (!(slug in ROW) || !(c in AT)) return false;
      out.set([AT[c][0] + 10, AT[c][1] + 10 + ROW[slug] * 100, 0.5, 1]);
      return true;
    };
    const sized = (w: number) => {
      const d = (k: "offsetWidth" | "offsetHeight", v: number) => Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => v });
      d("offsetWidth", w);
      d("offsetHeight", w * 0.625);
      return () => {
        delete (HTMLElement.prototype as { offsetWidth?: number }).offsetWidth;
        delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
      };
    };
    const scatterLinks = () => screen.queryAllByRole("link", { name: /^Go to / });

    /** Goes live and waits for the overlay's modules, then shows the picture at v. */
    async function liveAt(v: number) {
      act(() => engine().onMode!("live"));
      await vi.waitFor(() => {
        act(() => engine().onProgress!(0.3, "work", windows, v));
        expect(scatterLinks().length).toBeGreaterThan(0);
      });
    }

    it("is not on show before the scatter: no links in the tree or the tab order", () => {
      const { container } = renderStage();
      expect(container.querySelector("[data-scatter]")).toHaveAttribute("hidden");
      expect(scatterLinks()).toHaveLength(0);
    });

    it("lays one real link over each window from bang through its hold, to the project's section", async () => {
      const restore = sized(256);
      try {
        renderStage();
        await liveAt(0.285);
        const links = scatterLinks();
        expect(links.map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")])).toEqual([
          ["Go to Takar", "/#takar"],
          ["Go to Arus", "/#arus"],
          ["Go to SiteOS", "/#siteos"],
          ["Go to Pixy", "/#pixy"],
        ]);
        expect(links.every((a) => a.tabIndex === 0 && a.style.transform.startsWith("matrix3d("))).toBe(true);
        // a 256 x 160 box mapped onto a 100 x 60 window, as the window's own size
        const m = links[1].style.transform.match(/matrix3d\((.*)\)/)![1].split(",").map(Number);
        expect(m[0] * 256).toBeCloseTo(100, 6);
        expect(m[13]).toBeCloseTo(110, 6); // Arus is the second row

        act(() => engine().onProgress!(0.31, "work", windows, 0.315));
        expect(scatterLinks()).toHaveLength(4);
        for (const v of [0.28, 0.32, 0.4]) {
          act(() => engine().onProgress!(v, "work", windows, v));
          expect(scatterLinks(), String(v)).toHaveLength(0);
        }
      } finally {
        restore();
      }
    });

    it("goes by the picture, not the scroll: no links while the picture has not reached bang", async () => {
      const restore = sized(256);
      try {
        renderStage();
        await liveAt(0.3);
        act(() => engine().onProgress!(0.3, "work", windows, 0.25)); // scrolled to the scatter, picture still on its way
        expect(scatterLinks()).toHaveLength(0);
      } finally {
        restore();
      }
    });

    it("hides with the live scene: no overlay over the stills or the poster", async () => {
      const restore = sized(256);
      try {
        renderStage();
        await liveAt(0.3);
        act(() => engine().onMode!("stills"));
        expect(scatterLinks()).toHaveLength(0);
        act(() => engine().onProgress!(0.3, "work", nowhere, 0.3));
        expect(scatterLinks()).toHaveLength(0);
      } finally {
        restore();
      }
    });

    it("lights a window on hover and on focus with an anime.js tween of transform and opacity, and puts it out after", async () => {
      const restore = sized(256);
      try {
        const { container } = renderStage();
        await liveAt(0.3);
        await vi.waitFor(() => {
          fireEvent.pointerEnter(scatterLinks()[2]);
          expect(animate).toHaveBeenCalled();
        });
        const chip = container.querySelectorAll("[data-scatter-tag]")[2].firstElementChild;
        const ring = scatterLinks()[2].firstElementChild;
        expect(chip).toHaveTextContent("SiteOS");
        const last = (el: Element | null) => animate.mock.calls.filter((c) => c[0] === el).at(-1)?.[1];
        expect(last(chip)).toMatchObject({ opacity: "1", transform: "none" });
        expect(last(ring)).toMatchObject({ opacity: "1", transform: "none" });
        expect(Object.keys(last(chip)).sort()).toEqual(["duration", "ease", "opacity", "transform"]);

        fireEvent.pointerLeave(scatterLinks()[2]);
        expect(last(chip)).toMatchObject({ opacity: "0" });

        fireEvent.focus(scatterLinks()[0]);
        const takar = container.querySelectorAll("[data-scatter-tag]")[0].firstElementChild;
        expect(last(takar)).toMatchObject({ opacity: "1" });
        fireEvent.blur(scatterLinks()[0]);
        expect(last(takar)).toMatchObject({ opacity: "0" });
      } finally {
        restore();
      }
    });

    it("on touch, a tap is not a hover, the chips are never tweened away, and a small window still gets a --hit target", async () => {
      const restore = sized(256);
      const coarse = vi.mocked(window.matchMedia).getMockImplementation()!;
      vi.mocked(window.matchMedia).mockImplementation((q: string) => ({ ...coarse(q), matches: q === "(pointer: coarse)" }));
      // a 20 x 12 window: smaller than a fingertip
      const tiny: AnchorFn = (name, out) => {
        const ok = windows(name, out);
        out[0] = 10 + (out[0] - 10) / 5;
        out[1] = 10 + ((out[1] - 10) % 100) / 5 + ROW[name.split(".")[1]] * 100;
        return ok;
      };
      try {
        const { container } = renderStage();
        container.querySelector<HTMLElement>("[data-laptop-stage]")!.style.setProperty("--hit", "2.75rem"); // jsdom does not inherit custom properties
        await liveAt(0.3);
        await new Promise((r) => setTimeout(r, 0)); // anime.js
        animate.mockClear();
        const touch = createEvent.pointerEnter(scatterLinks()[2]);
        Object.defineProperty(touch, "pointerType", { value: "touch" }); // jsdom has no PointerEvent to carry it
        fireEvent(scatterLinks()[2], touch);
        expect(animate).not.toHaveBeenCalled();
        fireEvent.focus(scatterLinks()[2]);
        fireEvent.blur(scatterLinks()[2]);
        const chips = Array.from(container.querySelectorAll("[data-scatter-tag]"), (t) => t.firstElementChild);
        expect(animate.mock.calls.some((c) => chips.includes(c[0]))).toBe(false); // the ring only

        act(() => engine().onProgress!(0.3, "work", tiny, 0.3));
        const m = scatterLinks()[0].style.transform.match(/matrix3d\((.*)\)/)![1].split(",").map(Number);
        expect(m[0] * 256).toBeCloseTo((20 * 44) / 12, 4); // grown about its centre until its short side is 44 px
        expect(m[5] * 160).toBeCloseTo(44, 4);
        const tag = container.querySelector<HTMLElement>("[data-scatter-tag]")!;
        expect(tag.style.transform).toBe("translate(11px, 10px)"); // (kept --hit / 4 from the left edge)  the chip stays on the window's own corner
      } finally {
        vi.mocked(window.matchMedia).mockImplementation(coarse);
        restore();
      }
    });
  });
});
