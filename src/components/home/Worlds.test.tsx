import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEATS, STEPS } from "@/laptop/beats";
import { tellFilm } from "@/laptop/film";
import { night, ROOM, textAt, worldAt, WORLDS } from "@/laptop/worlds";
import { multiply } from "@/paper-gl/glb";
import { lookAt, perspective, projectToCss } from "@/paper-gl/math3d";
import { Print, shrink } from "./Print";
import { letterAt, styler, Worlds } from "./Worlds";

const HOLDS = WORLDS.map((w) => [w, (BEATS[w] + BEATS[`${w}.hold`]) / 2] as const);

function renderPin() {
  const { container } = render(
    <div data-laptop-pin>
      <div>
        <Worlds />
        <Print />
      </div>
      {STEPS.map((step) => (
        <div key={step.id} data-step={step.id} />
      ))}
    </div>,
  );
  const get = (q: string) => container.querySelector<HTMLElement>(q)!;
  return { pin: get("[data-laptop-pin]"), layer: get("[data-worlds]"), print: get("[data-print]"), get, poster: (w: string) => get(`[data-poster="${w}"]`) };
}
const at = (p: number, v = p) => act(() => tellFilm({ p, v, mode: "live", tall: false }));
afterEach(() => tellFilm(null));

describe("the worlds", () => {
  it("are decoration, and say nothing before the film does", () => {
    const { pin, layer, print } = renderPin();
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(print).toHaveAttribute("aria-hidden", "true");
    expect(layer.dataset.on).toBeUndefined();
    expect(pin.dataset.text).toBeUndefined(); // so the words are plain sticky text without a script
  });

  it("show one poster in each hold, open, with its name at rest, and the words that go with it", () => {
    const { pin, layer, poster, get } = renderPin();
    for (const [w, v] of HOLDS) {
      at(v);
      expect(layer.dataset.on).toBe("");
      expect(WORLDS.filter((x) => poster(x).style.visibility === "visible"), w).toEqual([w]);
      expect(poster(w).style.clipPath).toBe("none");
      for (const letter of Array.from(poster(w).querySelectorAll<HTMLElement>("[data-letter]"))) expect(letter.style.transform).toBe("none");
      expect([pin.dataset.text, pin.dataset.world]).toEqual([textAt(v), worldAt(v)]);
      expect(Array.from(pin.querySelectorAll<HTMLElement>("[data-shown]"), (step) => step.dataset.step)).toEqual([w]);
      expect(get("[data-star]").style.visibility).toBe("hidden");
    }
  });

  it("open each world over the one before, from its key, and the night over the last", () => {
    const { poster, get } = renderPin();
    WORLDS.forEach((w, i) => {
      at((BEATS[`${w}.key`] * 2 + BEATS[w]) / 3);
      expect(poster(w).style.visibility).toBe("visible");
      expect(poster(w).style.clipPath).toMatch(/^inset\(/);
      if (i > 0) expect(poster(WORLDS[i - 1]).style.visibility).toBe("visible"); // still there behind it
    });
    at(BEATS.fold);
    expect(night(BEATS.fold)).toBe(1);
    expect(get("[data-night]").style.clipPath).toBe("none");
    for (const w of WORLDS) expect(poster(w).style.visibility).toBe("hidden");
  });

  it("opens the night where the film leaves the plane, on a wide stage and on a tall one", () => {
    const { cameras, nodes, poses, tall } = JSON.parse(readFileSync("public/models/mbp13.json", "utf8"));
    const tokens = readFileSync("src/styles/tokens.css", "utf8");
    const [x, y, ratio] = ["x", "y", "ratio"].map((k) => Array.from(tokens.matchAll(new RegExp(`--night-${k}: +([-\\d.]+);`, "g")), (m) => Number(m[1])));
    const plane = [poses.takeoff[nodes.indexOf("Lp_Key_esc")], tall.poses.takeoff.Lp_Key_esc];
    [cameras.wide.takeoff, cameras.tall.takeoff].forEach((c, i) => {
      const view = lookAt(new Float32Array(16), c.eye, c.target, c.up);
      const lens = perspective(new Float32Array(16), (c.fovY * Math.PI) / 180, c.aspect, 0.01, 10);
      const [left, top] = projectToCss([0, 0, 0, 0], multiply(lens, view, new Float32Array(16)), null, plane[i][0], plane[i][1], plane[i][2], 100, 100 / c.aspect);
      expect(ratio[i]).toBeCloseTo(c.aspect);
      expect(left - 50).toBeCloseTo(x[i], 0);
      expect(top - 50 / c.aspect).toBeCloseTo(y[i], 0);
    });
  });

  it("bring every letter in on time, one after the other from the left", () => {
    for (const n of [4, 5, 6]) {
      for (let i = 0; i < n; i++) {
        expect(letterAt(0, i, n)).toBe(0);
        expect(letterAt(1, i, n)).toBe(1);
        if (i > 0) expect(letterAt(0.6, i, n)).toBeLessThanOrEqual(letterAt(0.6, i - 1, n));
      }
    }
    expect(letterAt(0.25, 0, 5)).toBeGreaterThan(0.5); // half its time gone, most of its way done: it slows down as it arrives
  });

  it("write a style only when it changes", () => {
    const el = document.createElement("i");
    const write = vi.fn();
    Object.defineProperty(el, "style", { value: new Proxy({}, { set: (_, name, value) => (write(name, value), true) }) });
    const set = styler();
    set(el, "transform", "none");
    set(el, "transform", "none");
    set(el, "opacity", "1");
    expect(write.mock.calls).toEqual([["transform", "none"], ["opacity", "1"]]);
  });

  it("move by transform, opacity and clip-path alone", () => {
    const source = ["Worlds.tsx", "Print.tsx"].map((f) => readFileSync(path.join(__dirname, f), "utf8")).join();
    const written = Array.from(source.matchAll(/\bset\([\w.]+, "(\w+)"/g), (m) => m[1]);
    expect(new Set(written)).toEqual(new Set(["visibility", "transform", "clipPath"]));
  });
});

describe("the last print", () => {
  const full = { x: 0, y: 40, w: 1440, h: 810 };
  const small = { x: 840, y: 100, w: 430, h: 242 };

  it("starts as the small one, tilted, and ends as the full picture, untouched", () => {
    // about their middles: (1055, 221) is where the small one's lies, (720, 445) the full one's
    expect(shrink(full, small, -6, 0)).toBe(`translate(335.00px, -224.00px) rotate(-6.000deg) scale(${(430 / 1440).toFixed(5)})`);
    expect(shrink(full, small, -6, 1)).toMatch(/^translate\(-?0\.00px, -?0\.00px\) rotate\(-?0\.000deg\) scale\(1\.00000\)$/);
  });

  it("is fetched on the way to the last world, not with the first screen", () => {
    const { print } = renderPin();
    const picture = print.querySelector("img")!;
    at(BEATS.takar);
    expect(picture).not.toHaveAttribute("src");
    at(BEATS["atlas.key"]);
    expect(picture).toHaveAttribute("src", ROOM.src);
    expect(print.style.visibility).toBe("hidden"); // it has not dropped yet
  });

  it("lands on About by the scroll, not by the picture, which runs a moment behind", () => {
    const { print } = renderPin();
    const [sheet, frame] = [print.children[1] as HTMLElement, print.children[1].children[0] as HTMLElement];
    at(BEATS.end);
    expect(print.style.visibility).toBe("visible");
    expect(sheet.style.transform).not.toBe("none");
    expect(frame.style.clipPath).toBe("none"); // the whole white frame
    at(1, 0.97);
    expect(sheet.style.transform).toBe("none");
    expect(frame.style.clipPath).toContain("calc(1.0000 * var(--print-foot))"); // drawn in behind the picture
    expect(frame.style.visibility).toBe("hidden"); // and gone: a hairline of it showed at the picture's foot
  });

  // the stage tells the last frame again on a resize, and in the stills no other frame follows
  it("measures the window again on a resize, before the stage's own listener shows it once more", () => {
    const again = () => tellFilm({ p: BEATS.end, v: BEATS.end, mode: "stills", tall: false });
    window.addEventListener("resize", again); // it was there first
    const { print } = renderPin();
    const wide = (width: number) => (print.getBoundingClientRect = () => ({ left: 0, top: 0, width, height: 800 }) as DOMRect);
    wide(1440);
    at(BEATS.end);
    const sheet = print.children[1] as HTMLElement;
    expect(sheet.style.width).toBe("1440px");
    wide(1150);
    act(() => void window.dispatchEvent(new Event("resize")));
    window.removeEventListener("resize", again);
    expect(sheet.style.width).toBe("1150px");
  });
});
