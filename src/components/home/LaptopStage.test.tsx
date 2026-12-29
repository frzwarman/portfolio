import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projects } from "@/config/portfolio";
import { mountStage, type AnchorFn, type StageLayout, type StageOptions } from "@/laptop/stage";
import { multiply, parseGlb, restLocals, worldMatrices } from "@/paper-gl/glb";
import { lookAt, perspective, projectToCss } from "@/paper-gl/math3d";
import { newCamera, prepareShow, sampleCamera, sampleShow, TALL_BELOW } from "@/paper-gl/show";
import { landing, BEATS, BEAT_SLACK, STEPS, STILLS, stepAt, stillSrc, type StepId } from "@/laptop/beats";
import { onFilm, PLAY, type Frame, type PlayEvent } from "@/laptop/film";
import { grown, textAt, WORD, WORLDS } from "@/laptop/worlds";
import { framing, LaptopStage } from "./LaptopStage";

const layout = vi.hoisted(() => ({ now: "wide" as StageLayout }));
vi.mock("@/laptop/stage", () => ({ mountStage: vi.fn(() => () => {}), readLayout: () => layout.now }));

/** The options the component passed to the engine on its last mount. */
const engine = () => vi.mocked(mountStage).mock.calls.at(-1)![0] as StageOptions;
const nowhere: AnchorFn = () => false;
/** One drawn frame at v, the scroll and the picture agreeing. */
const at = (v: number, anchor: AnchorFn = nowhere) => act(() => engine().onProgress!(v, stepAt(v), anchor, v));

function renderStage() {
  return render(
    <div data-laptop-pin>
      <div>
        <LaptopStage />
      </div>
    </div>,
  );
}

const play = vi.fn(() => Promise.resolve());
const pause = vi.fn();
beforeEach(() => {
  layout.now = "wide";
  vi.mocked(mountStage).mockClear();
  play.mockClear();
  pause.mockClear();
  Object.assign(HTMLMediaElement.prototype, { play, pause, load: () => {} });
  // jsdom lays nothing out: every box 256 x 160, and the pin ten of them long
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 256 });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.dataset.laptopPin === undefined ? 160 : 1600;
    },
  });
});
afterEach(() => {
  for (const k of ["play", "pause", "load"]) delete (HTMLMediaElement.prototype as unknown as Record<string, unknown>)[k];
  for (const k of ["offsetWidth", "offsetHeight"]) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
});

describe("LaptopStage", () => {
  it("indexes the page in a Touch Bar: esc, the four products in order, About, and Contact last", () => {
    renderStage();
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const links = within(within(nav).getByRole("list")).getAllByRole("link");
    expect(links.map((a) => [a.getAttribute("aria-label") ?? a.textContent, a.getAttribute("href")])).toEqual([
      ["esc, back to top", "/#top"],
      ["1 Forma", "/#forma"],
      ["2 Takar", "/#takar"],
      ["3 Arus", "/#arus"],
      ["4 Atlas", "/#atlas"],
      ["About", "/#about"],
      ["Contact", "/#contact"],
    ]);
    expect(links.map((a) => a.getAttribute("aria-keyshortcuts"))).toEqual([null, "1", "2", "3", "4", null, null]);
  });

  it("marks the key of the docked step as the current location, and none between projects", () => {
    renderStage();
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const current = () => within(nav).queryAllByRole("link").filter((a) => a.getAttribute("aria-current") === "location");
    expect(current()).toHaveLength(0);
    at(BEATS.takar);
    expect(current().map((a) => a.textContent)).toEqual(["2 Takar"]);
    at(BEATS["atlas.hold"]);
    expect(current().map((a) => a.textContent)).toEqual(["4 Atlas"]);
    at(BEATS.tongue);
    expect(current().map((a) => a.getAttribute("aria-label"))).toEqual(["esc, back to top"]);
    at(BEATS.bang);
    expect(current()).toHaveLength(0);
  });

  // in Earlier work a 2 threw the reader back up into the film, and took the focus with it
  it("answers the number keys only while the film is on the screen, until the next section has covered it", () => {
    render(
      <>
        <div data-laptop-pin>
          <div>
            <LaptopStage />
          </div>
        </div>
        <section data-testid="next" />
      </>,
    );
    const pressed = vi.fn((e: Event) => e.preventDefault());
    screen.getByRole("link", { name: "2 Takar" }).addEventListener("click", pressed);
    const next = vi.spyOn(screen.getByTestId("next"), "getBoundingClientRect");
    for (const [top, times] of [[600, 1], [0.4, 1], [-2000, 1], [1, 2]]) {
      next.mockReturnValue({ top } as DOMRect);
      fireEvent.keyDown(document.body, { key: "2" });
      expect(pressed, `next section at ${top}`).toHaveBeenCalledTimes(times);
    }
  });

  it("takes the bar away as the last print grows, and out of the tab order with it", () => {
    const { container } = renderStage();
    const root = container.querySelector<HTMLElement>("[data-laptop-stage]")!;
    const bar = () => screen.queryByRole("navigation", { name: "On this page" });
    at(BEATS.end);
    expect(root.style.getPropertyValue("--laptop-bar-on")).toBe("1");
    const quarter = BEATS.end + (BEATS.room - BEATS.end) * 0.3;
    at(quarter);
    expect(Number(root.style.getPropertyValue("--laptop-bar-on"))).toBeCloseTo(1 - grown(quarter) * 2, 6);
    expect(bar()).toBeInTheDocument();
    at(BEATS.room);
    expect(root.style.getPropertyValue("--laptop-bar-on")).toBe("0");
    expect(bar()).toBeNull();
  });

  // the print grows by the scroll, which the picture trails by up to a screen on a flick: it grew under both of them
  it("takes the bar and the closing words away by the scroll, however far behind the picture is", () => {
    const { container } = renderStage();
    const pin = container.querySelector<HTMLElement>("[data-laptop-pin]")!;
    const root = container.querySelector<HTMLElement>("[data-laptop-stage]")!;
    const to = (p: number, v: number) => act(() => engine().onProgress!(p, stepAt(p), nowhere, v));
    to(BEATS.end, BEATS.takeoff);
    expect([root.style.getPropertyValue("--laptop-bar-on"), pin.dataset.past]).toEqual(["1", ""]);
    to(0.99, BEATS.fold);
    expect([root.style.getPropertyValue("--laptop-bar-on"), pin.dataset.past]).toEqual(["0", "print"]);
    to(BEATS.fold, 0.99); // and on the way back they wait for the picture, which has still to put the print away
    expect([root.style.getPropertyValue("--laptop-bar-on"), pin.dataset.past]).toEqual(["0", "print"]);
    to(1, 1);
    expect(pin.dataset.past).toBe("about");
  });

  it("keeps the picture decorative: a poster with empty alt that loads first, a hidden canvas, and a text equivalent", () => {
    const { container } = renderStage();
    const root = container.querySelector("[data-laptop-stage]")!;
    expect(root).toHaveAttribute("data-mode", "poster");
    const poster = root.querySelector("img")!;
    expect(poster).toHaveAttribute("alt", "");
    expect(poster).toHaveAttribute("src", stillSrc("wide", "shut"));
    expect(poster).toHaveAttribute("fetchpriority", "high");
    expect(poster).toHaveAttribute("width", "1440");
    expect(root.querySelector("canvas")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText(/^A 13-inch laptop with stickers on its lid\..* a lunch box for Takar, a boat for Arus, and for Atlas an airfield, with a plane made of the keys\./)).toBeInTheDocument();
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
    expect(stills()).toHaveLength(STILLS.length);
    expect(stills().filter((img) => img.getAttribute("src"))).toHaveLength(0);

    act(() => engine().onStills!("bang", "takar", 0.25));
    const fetched = stills().filter((img) => img.getAttribute("src")).map((img) => img.getAttribute("src"));
    expect(fetched).toEqual((["bang", "takar", "arus"] as const).map((name) => stillSrc("wide", name)));
    const opacity = (name: string) => container.querySelector<HTMLElement>(`[data-still="${name}"]`)!.style.opacity;
    expect(opacity("bang")).toBe("1");
    expect(opacity("takar")).toBe("0.25");
    expect(opacity("shut")).toBe("0");
  });

  it("floats the Touch Bar and frames the picture under exactly the conditions that pin the hero", () => {
    // the pinned media query is written in both modules: LaptopHero decides, LaptopStage follows
    const pinned = (file: string) =>
      readFileSync(join(__dirname, file), "utf8")
        .match(/@media screen and \(scripting: enabled\)[^{]*\{/)![0]
        .replace(/\s+/g, " ");
    expect(pinned("LaptopStage.module.css")).toBe(pinned("LaptopHero.module.css"));
  });

  // big and shut under the statement, small and shut beside the closing words, and in between exactly the stage, which the
  // worlds behind it are drawn to
  it("frames the picture by the show, and leaves it alone in the four worlds", () => {
    const still = { in: 0, boot: 0, out: 0, drop: 0 };
    expect(framing(0)).toEqual({ ...still, in: 1, drop: 1 });
    expect(framing(BEATS.tongue)).toEqual({ ...still, in: 1, drop: 1 });
    for (const v of [BEATS.open, BEATS.booted, BEATS.login]) expect(framing(v)).toEqual({ ...still, boot: 1, drop: 1 }); // alone on the stage
    expect(framing(BEATS.desk)).toEqual({ ...still, drop: 1 });
    expect(framing(BEATS["bang.hold"])).toEqual({ ...still, drop: 1 });
    for (let v = BEATS["forma.key"]; v <= BEATS["atlas.hold"]; v += 0.01) expect(framing(v), String(v)).toEqual(still);
    expect(framing(BEATS.takeoff)).toEqual(still);
    expect(framing(BEATS.fold)).toEqual({ ...still, out: 1 });
    expect(framing(1)).toEqual({ ...still, out: 1 });
  });

  // over the real film and model: where the framing brings an edge of the canvas into the stage, a part that flies across
  // that edge would be cut off there
  it("brings the canvas's own edges into the stage only while no part crosses them", () => {
    const read = (file: string) => readFileSync(join(process.cwd(), "public/models", file));
    const model = parseGlb(Uint8Array.from(read("mbp13.glb")).buffer);
    const film = prepareShow(JSON.parse(read("mbp13.json").toString()), model);
    const boxes = model.prims.map(({ node, position }) => {
      const [lo, hi] = [[9, 9, 9], [-9, -9, -9]];
      position.forEach((x, i) => {
        lo[i % 3] = Math.min(lo[i % 3], x);
        hi[i % 3] = Math.max(hi[i % 3], x);
      });
      return { node, corners: Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((axis) => (i & (1 << axis) ? hi : lo)[axis])) };
    });
    const cut: string[] = [];
    for (const aspect of [320 / 568, 768 / 1024, 1.6, 16 / 9])
      for (let v = 0; v <= 1; v += 0.002) {
        const { out, drop, boot } = framing(v);
        const lower = aspect < TALL_BELOW && (drop > 0 || boot > 0); // only a phone's or a tablet's picture sits lower: its top edge shows
        if (!out && !lower) continue;
        const locals = restLocals(model);
        sampleShow(film, v, locals, aspect < TALL_BELOW);
        const world = worldMatrices(model, locals, new Float32Array(model.nodes.length * 16));
        const c = sampleCamera(film, v, aspect, newCamera());
        const vp = multiply(perspective(new Float32Array(16), c.fovY, aspect, 0.01, 10), lookAt(new Float32Array(16), c.eye, c.target, c.up), new Float32Array(16));
        for (const { node, corners } of boxes) {
          const at = corners.map(([x, y, z]) => projectToCss(new Float32Array(4), vp, world, x, y, z, 100, 100, node * 16)); // in % of the canvas
          if (at.some((q) => q[3] <= 0)) continue;
          const [left, right] = [Math.min(...at.map((q) => q[0])), Math.max(...at.map((q) => q[0]))];
          const [top, foot] = [Math.min(...at.map((q) => q[1])), Math.max(...at.map((q) => q[1]))];
          if (right - left < 0.1 || right < 0 || left > 100 || foot < 0 || top > 100) continue; // shrunk away, or out of the picture
          if (top < -0.3 || (out && (left < -0.3 || right > 100.3 || foot > 100.3))) cut.push(`${model.nodes[node].name} at ${v.toFixed(3)}, ${aspect.toFixed(2)}`);
        }
      }
    expect(cut).toEqual([]);
  }, 20_000);

  it("writes the framing on the stage as it changes, by the picture's progress", () => {
    const { container } = renderStage();
    const root = container.querySelector<HTMLElement>("[data-laptop-stage]")!;
    act(() => engine().onProgress!(0.96, "outro", nowhere, BEATS.fold));
    expect(root.style.getPropertyValue("--laptop-in")).toBe("0");
    expect(root.style.getPropertyValue("--laptop-out")).toBe("1");
    act(() => engine().onProgress!(0.02, "intro", nowhere, 0));
    expect(root.style.getPropertyValue("--laptop-in")).toBe("1");
    expect(root.style.getPropertyValue("--laptop-out")).toBe("0");
  });

  it("moves the poster, the stills, the canvas and what lies over them as one, by transform alone", () => {
    const { container } = renderStage();
    const picture = container.querySelector("[data-laptop-stage]")!.firstElementChild!;
    for (const part of ["img[fetchpriority]", "[data-still]", "canvas", "[data-window-link]", "[data-pin]", "[data-word]"]) expect(picture.querySelector(part), part).not.toBeNull();
    const css = readFileSync(join(__dirname, "LaptopStage.module.css"), "utf8").replace(/\s+/g, " ");
    const framed = css.match(/\.picture \{ (transform: [^}]*)\}/)![1];
    expect(framed).not.toMatch(/;\s*\S/); // the one declaration
  });

  it("leaves the shadow under the laptop to the renderer: the canvas has no DOM shadow layer before it", () => {
    const { container } = renderStage();
    expect(container.querySelector("[data-laptop-stage] canvas")!.previousElementSibling?.tagName).not.toBe("SPAN");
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

  it("goes to where the film shows them when the keyboard reaches words that are not on show", () => {
    for (const { id } of STEPS) expect(textAt(landing(id)), id).toBe(id);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const step = (id: StepId) => (
      <div data-step={id}>
        <a href="#x">{id}</a>
      </div>
    );
    render(
      <div data-laptop-pin>
        <div>
          <LaptopStage />
        </div>
        {step("takar")}
        {step("atlas")}
        <div data-step="outro">
          <div>
            <a href="#x">Email me</a>
          </div>
        </div>
      </div>,
    );
    at(landing("takar"));
    fireEvent.focusIn(screen.getByRole("link", { name: "takar" }));
    expect(scrollTo).not.toHaveBeenCalled();
    const atlas = screen.getByRole("link", { name: "atlas" });
    fireEvent.focusIn(atlas);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // a window that comes back to the front gives the focus back to the same link: the page stays where the visitor left it
    atlas.focus();
    scrollTo.mockClear();
    fireEvent.focusOut(atlas);
    fireEvent.focusIn(atlas);
    expect(scrollTo).not.toHaveBeenCalled();
    // nor does a tap on closing words that can still be seen, on a phone, while the last print grows
    const email = screen.getByRole("link", { name: "Email me" });
    email.parentElement!.style.opacity = "1";
    fireEvent.focusIn(email);
    expect(scrollTo).not.toHaveBeenCalled();
    email.parentElement!.style.opacity = "0";
    fireEvent.focusIn(email);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    scrollTo.mockRestore();
  });
});

describe("the film (src/laptop/film.ts)", () => {
  const seen = () => {
    const frames: Frame[] = [];
    onFilm((frame) => frames.push(frame))();
    return frames.at(-1);
  };

  it("is told as soon as the stage is there, then every frame, then that it is over", () => {
    layout.now = "tall";
    const { unmount } = renderStage();
    expect(seen()).toEqual({ p: 0, v: 0, mode: "poster", tall: true });
    act(() => engine().onMode!("live"));
    act(() => engine().onProgress!(0.5, "arus", nowhere, 0.42));
    expect(seen()).toEqual({ p: 0.5, v: 0.42, mode: "live", tall: true });
    unmount();
    expect(seen()).toBeUndefined();
  });

  it("is not told in the flow layout, and is told again when the window grows into a pinned one", () => {
    layout.now = "flow";
    renderStage();
    expect(seen()).toBeUndefined();
    layout.now = "wide";
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(seen()).toMatchObject({ mode: "poster", tall: false });
  });
});

describe("what lies over the picture", () => {
  // each thing a 100 x 60 box, one per row of the stage, square to the camera
  const ROW: Record<string, number> = { forma: 0, takar: 1, arus: 2, atlas: 3 };
  const AT: Record<string, [number, number]> = { tl: [0, 0], tr: [100, 0], br: [100, 60], bl: [0, 60] };
  const there: AnchorFn = (name, out) => {
    const [, slug, c] = name.split(".");
    if (!(slug in ROW) || !(c in AT)) return false;
    out.set([AT[c][0] + 10, AT[c][1] + 10 + ROW[slug] * 100, 0.5, 1]);
    return true;
  };
  /** The same, seen from behind. */
  const turned: AnchorFn = (name, out) => there(name.replace("tl", "x").replace("tr", "tl").replace("x", "tr").replace("br", "x").replace("bl", "br").replace("x", "bl"), out);
  const goTo = () => screen.queryAllByRole("link", { name: /^Go to / });
  const matrix = (el: HTMLElement) => el.style.transform.match(/matrix3d\((.*)\)/)![1].split(",").map(Number);

  /** Goes live, waits for the maths, and shows the picture at v. */
  async function liveAt(v: number) {
    const view = renderStage();
    act(() => engine().onMode!("live"));
    await vi.waitFor(() => {
      at(BEATS.bang, there);
      expect(goTo().length).toBe(4);
    });
    at(v, there);
    return view;
  }

  it("lays one real link over each window from bang through its hold, to the project's section", async () => {
    await liveAt(BEATS.bang);
    expect(goTo().map((a) => [a.getAttribute("aria-label"), a.getAttribute("href")])).toEqual([
      ["Go to Forma", "/#forma"],
      ["Go to Takar", "/#takar"],
      ["Go to Arus", "/#arus"],
      ["Go to Atlas", "/#atlas"],
    ]);
    // a 256 x 160 box mapped onto a 100 x 60 window, as the window's own size
    const m = matrix(goTo()[1]);
    expect(m[0] * 256).toBeCloseTo(100, 6);
    expect(m[13]).toBeCloseTo(110, 6); // Takar is the second row

    at(BEATS["bang.hold"], there);
    expect(goTo()).toHaveLength(4);
    for (const v of [BEATS.desk, BEATS["forma.key"], BEATS.forma]) {
      at(v, there);
      expect(goTo(), String(v)).toHaveLength(0);
    }
  });

  it("goes by the picture, not the scroll: no links while the picture has not reached bang", async () => {
    await liveAt(BEATS.bang);
    act(() => engine().onProgress!(BEATS.bang, "work", there, BEATS.desk)); // scrolled to the scatter, picture still on its way
    expect(goTo()).toHaveLength(0);
  });

  it("is there over the live scene only: not over the stills, the poster or the flow layout", async () => {
    const { container } = await liveAt(BEATS.bang);
    act(() => engine().onMode!("stills"));
    expect(goTo()).toHaveLength(0);
    at(BEATS.takar, there);
    for (const el of Array.from(container.querySelectorAll<HTMLElement>("[data-window-link], [data-pin], [data-word]"))) expect(el.style.visibility).toBe("hidden");
  });

  it("leaves with the film: a phone turned in the middle of a project keeps none of it over the poster", async () => {
    const { container } = await liveAt(BEATS.takar);
    const over = () => Array.from(container.querySelectorAll<HTMLElement>("[data-window-link], [data-pin], [data-word]"));
    expect(over().some((el) => el.style.visibility === "visible")).toBe(true);
    layout.now = "flow";
    act(() => void window.dispatchEvent(new Event("resize")));
    for (const el of over()) expect(el.style.visibility).toBe("hidden");
    expect(pause).toHaveBeenCalled();
  });

  it("names every scattered window all the time, for a finger as for a mouse; pressing the name presses its link", async () => {
    const { container } = await liveAt(BEATS.bang);
    const tags = Array.from(container.querySelectorAll<HTMLElement>('[data-pins="win"] [data-pin] + span'));
    expect(tags.map((t) => t.textContent)).toEqual(projects.map((p) => p.name));
    expect(tags.every((t) => t.style.visibility === "visible")).toBe(true);
    // at rest only a sticker's name and the held window's chip are folded away
    const css = readFileSync(join(__dirname, "LaptopStage.module.css"), "utf8").replace(/\s+/g, " ");
    expect(css).toContain(".study, .stk .name { opacity: 0;");
    const pressed = vi.fn((e: Event) => e.preventDefault());
    goTo()[2].addEventListener("click", pressed);
    fireEvent.click(tags[2]);
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("lays the stickers' links on the shut lid, while it faces the camera and the statement is on show", async () => {
    await liveAt(0);
    expect(goTo().map((a) => a.getAttribute("href"))).toEqual(["/#forma", "/#takar", "/#arus", "/#atlas"]);
    at(0, turned);
    expect(goTo()).toHaveLength(0);
    at(BEATS.boot, there);
    expect(goTo()).toHaveLength(0);
  });

  it("grows a small thing into a full-size target, about its middle", async () => {
    // a 20 x 12 window: smaller than a fingertip
    const tiny: AnchorFn = (name, out) => {
      const ok = there(name, out);
      out[0] = 10 + (out[0] - 10) / 5;
      out[1] = 10 + ((out[1] - 10) % 100) / 5 + ROW[name.split(".")[1]] * 100;
      return ok;
    };
    const { container } = await liveAt(BEATS.takar);
    container.querySelectorAll<HTMLElement>("[data-pin]").forEach((a) => (a.style.minHeight = "44px")); // --hit, by the stylesheet
    act(() => engine().onMode!("live")); // measured again
    at(BEATS.bang, tiny);
    const m = matrix(goTo()[0]);
    expect(m[0] * 256).toBeCloseTo((20 * 44) / 12, 4); // until its short side is 44 px
    expect(m[5] * 160).toBeCloseTo(44, 4);
    const tag = goTo()[0].nextElementSibling as HTMLElement;
    expect(tag.style.transform).toBe("translate(0px, 0px)"); // whole on the screen: jsdom's stage is no larger than the tag
  });

  it("puts one button over each world's word while its object stands, which plays its trick", async () => {
    const { container } = await liveAt(BEATS.takar);
    const played: string[] = [];
    container.querySelector("[data-laptop-pin] > div")!.addEventListener(PLAY, (e) => played.push((e as PlayEvent).detail.slug));
    for (const w of WORLDS) {
      for (const v of [BEATS[w], BEATS[`${w}.hold`]]) {
        at(v, there);
        const [word, ...more] = screen.getAllByRole("button", { name: /^Play the keys/ });
        expect(more).toHaveLength(0);
        expect(word).toHaveAccessibleName(`Play the keys: ${w === "atlas" ? "ESCAPE" : WORD[w]}`); // esc begins that word
        expect(matrix(word)[13]).toBeCloseTo(10 + ROW[w] * 100, 6);
        if (v === BEATS[w]) fireEvent.click(word);
      }
      at(BEATS[`${w}.key`], there);
      expect(screen.queryByRole("button", { name: /^Play the keys/ })).toBeNull();
    }
    expect(played).toEqual([...WORLDS]);
  });

  it("says once that the word can be typed: in the first world, until it is played, typed or left", async () => {
    const { container } = await liveAt(BEATS.forma);
    const hint = container.querySelector("[data-word]")!.parentElement!.lastElementChild!;
    expect(hint).toHaveAttribute("data-on");
    for (const key of "gues") fireEvent.keyDown(window, { key });
    expect(hint).toHaveAttribute("data-on");
    fireEvent.keyDown(window, { key: "t" }); // GUEST is out
    expect(hint).not.toHaveAttribute("data-on");
    at(BEATS.forma + BEAT_SLACK, there);
    at(BEATS.takar, there);
    expect(hint).not.toHaveAttribute("data-on");
  });

  // the card's "Read the case study" is the link assistive technology gets; the window is a pointer shortcut to it
  it("keeps the window link out of the accessibility tree and the tab order", async () => {
    const { container } = await liveAt(BEATS.arus);
    const link = container.querySelector<HTMLElement>("[data-window-link]")!;
    expect(link).toHaveAttribute("aria-hidden", "true");
    expect(link).toHaveAttribute("tabindex", "-1");
    expect(link).toHaveAttribute("href", "/projects/arus");
    expect(link.style.visibility).toBe("visible");
    expect(screen.queryAllByRole("link").includes(link)).toBe(false);
  });

  it("leads to the live site where a project has no case study, and says so", async () => {
    const { container } = await liveAt(BEATS.atlas);
    const link = container.querySelector<HTMLElement>("[data-window-link]")!;
    expect(link).toHaveAttribute("href", "https://atlas.farizwarman.id/");
    expect(link.nextElementSibling).toHaveTextContent("Live demo →");
    at(BEATS.arus, there);
    expect(link).toHaveAttribute("href", "/projects/arus");
    expect(link.nextElementSibling).toHaveTextContent("Case study →");
  });

  it("has a real href on the window from the first paint", () => {
    const { container } = renderStage();
    expect(container.querySelector("[data-window-link]")).toHaveAttribute("href", "/projects/forma");
  });

  it("plays the held window's recording, fetches no more than the next one, and stops them all at the visitor's word", async () => {
    const card = document.body.appendChild(Object.assign(document.createElement("button"), { textContent: "the card's own" }));
    card.dataset.pause = "";
    const { container } = await liveAt(BEATS.forma);
    const clip = (slug: string) => container.querySelector<HTMLVideoElement>(`[data-clip="${slug}"]`)!;
    const armed = () => WORLDS.filter((w) => clip(w).dataset.armed !== undefined);
    expect(armed()).toEqual(["forma", "takar"]);
    expect(play.mock.contexts).toEqual([clip("forma")]);
    fireEvent(clip("forma"), new Event("playing"));
    expect(clip("forma")).toHaveAttribute("data-on");

    const button = screen.getByRole("button", { name: "Pause the recording" });
    fireEvent.click(button);
    expect(pause.mock.contexts).toEqual([clip("forma")]);
    expect(clip("forma")).toHaveAttribute("data-on"); // it stands on its frame
    expect(button).toHaveAccessibleName("Play the recording");
    expect(card).toHaveAccessibleName("Play the recording");

    at(BEATS.takar, there);
    expect(play).toHaveBeenCalledTimes(1); // and the next one waits too
    fireEvent.click(card); // the keyboard's way: the one on the window comes before every card
    expect(play.mock.contexts.at(-1)).toBe(clip("takar"));
    expect(button).toHaveAccessibleName("Pause the recording");
    card.remove();
    at(BEATS["arus.key"], there);
    expect(screen.queryByRole("button", { name: /the recording$/ })).toBeNull();
    expect(pause.mock.contexts.at(-1)).toBe(clip("takar"));
  });

  it("offers to play a recording the browser refused to start, and one press starts it", async () => {
    play.mockImplementationOnce(() => Promise.reject(new DOMException("saving power", "NotAllowedError")));
    const { container } = await liveAt(BEATS.takar);
    fireEvent.click(await screen.findByRole("button", { name: "Play the recording" }));
    expect(play.mock.contexts).toEqual(Array(2).fill(container.querySelector('[data-clip="takar"]')));
    expect(screen.getByRole("button", { name: "Pause the recording" })).toBeInTheDocument();
  });
});
