import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BEATS } from "@/laptop/beats";
import { tellFilm } from "@/laptop/film";
import { night, opened, star, textAt, walled, WORLDS } from "@/laptop/worlds";
import { HOME, LAND, LEAN, SUN } from "./globe";
import { earthAt, groundsAt, HeroLiquid, keep, risen, shards, strips } from "./HeroLiquid";

const ASKED = [["word[0]", "INT"], ["ramp[0]", "INT"], ["wall", "FLOAT"]];
/** A WebGL2 that draws nothing: its constants are their own names, and it keeps what it was told. */
function fakeGl() {
  const shaders: string[] = [];
  const drawArrays = vi.fn();
  const getExtension = vi.fn(() => ({}));
  const texImage2D = vi.fn();
  const told: Record<string, number[][]> = {};
  const tell = (name: string, x: number[]) => void (told[name] ??= []).push(x);
  const known: Record<string, unknown> = {
    drawArrays,
    getExtension,
    texImage2D,
    shaderSource: (_: unknown, source: string) => shaders.push(source),
    getProgramParameter: (_: unknown, what: string) => (what === "ACTIVE_UNIFORMS" ? ASKED.length : true),
    getActiveUniform: (_: unknown, i: number) => ({ name: ASKED[i][0], type: ASKED[i][1] }),
    getUniformLocation: (_: unknown, name: string) => name,
    uniform1iv: tell,
    uniform1fv: tell,
  };
  const gl = new Proxy({}, { get: (_, key: string) => known[key] ?? (key === key.toUpperCase() ? key : () => ({})) });
  return { gl, shaders, drawArrays, getExtension, texImage2D, told };
}
const pen = new Proxy({} as Record<string, unknown>, {
  get: (own, key: string) =>
    own[key] ?? (key === "measureText" ? () => ({ width: 8 }) : key === "getImageData" ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}),
});

/** The layer on a pinned stage, with the fake context (or none) and the media queries that match. */
async function stage(gl: object | null, ...matching: string[]) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: matching.includes(query), addEventListener() {}, removeEventListener() {} }));
  const get = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind === "2d" ? Object.assign(pen, { canvas: document.createElement("canvas") }) : gl)) as never);
  const { container } = render(
    <div data-laptop-pin style={{ "--worlds": "block" } as React.CSSProperties}>
      <div>
        <HeroLiquid />
      </div>
    </div>,
  );
  await act(() => vi.advanceTimersByTimeAsync(0)); // the face has loaded
  const pin = container.querySelector<HTMLElement>("[data-laptop-pin]")!;
  return { pin, canvas: pin.querySelector("canvas")!, asked: () => get.mock.calls.some(([kind]) => (kind as string) === "webgl2") };
}
const show = (v: number) => tellFilm({ p: v, v, mode: "live", tall: false });

beforeEach(() => void vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout"] }));
afterEach(() => {
  tellFilm(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("HeroLiquid", () => {
  it("is never read out, and takes the posters' flat shapes away only while it draws", async () => {
    const { gl } = fakeGl();
    const { pin, canvas } = await stage(gl);
    expect(canvas.closest("[aria-hidden=true]")).not.toBeNull();
    expect(canvas.hidden).toBe(false);
    expect(pin).toHaveAttribute("data-field");
    canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(canvas.hidden).toBe(true);
    expect(pin).not.toHaveAttribute("data-field");
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(canvas.hidden).toBe(false);
    expect(pin).toHaveAttribute("data-field");
  });

  it("leaves the flat shapes without WebGL2, and asks for no context with reduced motion", async () => {
    const without = await stage(null);
    expect(without.asked()).toBe(true);
    expect(without.canvas.hidden).toBe(true);
    expect(without.pin).not.toHaveAttribute("data-field");
    vi.restoreAllMocks();
    const calm = await stage(fakeGl().gl, "(prefers-reduced-motion: reduce)");
    expect(calm.asked()).toBe(false);
    expect(calm.canvas.hidden).toBe(true);
  });

  it("builds the fluid for a mouse only", async () => {
    const [phone, desk] = [fakeGl(), fakeGl()];
    await stage(phone.gl);
    await stage(desk.gl, "(pointer: fine)");
    const fluid = (x: typeof phone) => x.shaders.some((source) => source.includes("uVelocity"));
    expect(phone.shaders.length).toBeGreaterThan(0);
    expect(fluid(phone)).toBe(false);
    expect(fluid(desk)).toBe(true);
  });

  it("comes to rest within five seconds of the film's last picture and the cursor's last move", async () => {
    const { gl, drawArrays } = fakeGl();
    await stage(gl, "(pointer: fine)");
    show(BEATS.bang);
    for (const x of [10, 60]) window.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: 10 }));
    drawArrays.mockClear();
    vi.advanceTimersByTime(1000);
    expect(drawArrays.mock.calls.length).toBeGreaterThan(10); // it moves
    vi.advanceTimersByTime(4000);
    expect(vi.getTimerCount()).toBe(0); // no frame is asked for any more
  });

  it("builds the wall of the word up behind the machine, whole on the desk and before the burst", async () => {
    const { gl, drawArrays, told } = fakeGl();
    await stage(gl);
    drawArrays.mockClear();
    show(BEATS.open);
    expect(drawArrays).not.toHaveBeenCalled(); // the statement has its own wall
    const at = [BEATS.boot, BEATS.booted, BEATS.login, BEATS.desk];
    expect(at.map(walled)).toEqual(at.map(walled).sort((a, b) => a - b));
    expect([walled(BEATS.boot), walled(BEATS.desk), star(BEATS.desk)]).toEqual([0, 1, 0]);
    show(BEATS.desk);
    expect(drawArrays).toHaveBeenCalled();
    expect(told.wall.at(-1)).toEqual([1]);
    expect(String.fromCharCode(...told["word[0]"].at(-1)!.map((x) => x + 32))).toBe("PAPERWORK.");
    show(BEATS.takar);
    expect(told.wall.at(-1)).toEqual([0]);
  });

  it("never sends an empty list, and asks for the fluid's extension again after a loss", async () => {
    const { gl, getExtension, told } = fakeGl();
    const { canvas } = await stage(gl, "(pointer: fine)");
    for (const v of [BEATS.desk, ...WORLDS.map((w) => BEATS[w]), 1]) show(v);
    expect(told["word[0]"].length).toBeGreaterThan(5);
    for (const list of [...told["word[0]"], ...told["ramp[0]"]]) expect(list.length).toBeGreaterThan(0);
    getExtension.mockClear();
    canvas.dispatchEvent(new Event("webglcontextlost"));
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(getExtension).toHaveBeenCalledWith("EXT_color_buffer_float");
  });

  it("lies on the ground that is there, and on the one that opens over it", () => {
    expect(groundsAt(0)).toEqual(["page", null]);
    expect(groundsAt(BEATS.bang)).toEqual(["page", null]);
    let under = "page";
    for (const w of WORLDS) {
      const opening = BEATS[`${w}.key`] + (BEATS[w] - BEATS[`${w}.key`]) * 0.3;
      expect(opened(w, opening)).toBeLessThan(1);
      expect(groundsAt(opening)).toEqual([under, w]);
      expect(groundsAt(BEATS[w])).toEqual([w, null]);
      expect(groundsAt(BEATS[`${w}.hold`])).toEqual([w, null]);
      under = w;
    }
    const falling = BEATS.takeoff + (BEATS.fold - BEATS.takeoff) / 4;
    expect(night(falling)).toBeLessThan(1);
    expect(groundsAt(falling)).toEqual(["atlas", "night"]);
    expect(groundsAt(1)).toEqual(["night", null]);
  });

  it("draws the Earth from the still globe's own map, tilt and light", async () => {
    const { gl, shaders, texImage2D } = fakeGl();
    await stage(gl);
    expect(texImage2D).toHaveBeenCalledWith("TEXTURE_2D", 0, "R8", LAND.cols, LAND.rows, 0, "RED", "UNSIGNED_BYTE", LAND.map);
    const cells = shaders.find((source) => source.includes("uLand"));
    for (const x of [Math.cos(LEAN).toFixed(4), Math.sin(LEAN).toFixed(4), SUN.join(", ")]) expect(cells).toContain(x);
  });

  it("opens Atlas on the Earth's horizon and turns it one way, with Jakarta in the middle half way through the hold", () => {
    const place = [23.5, -2, 36]; // where the tokens put it: its middle, y up, and its radius
    expect(earthAt((BEATS.atlas + BEATS["atlas.hold"]) / 2, place)).toEqual({ earth: place, turn: HOME });
    const { earth: [x, y, r] } = earthAt(BEATS["atlas.key"], place);
    expect(x).toBe(0);
    expect(r).toBeGreaterThan(place[2] * 2);
    expect(y + r).toBeCloseTo(5); // its top, just over the key that the world opens out of
    const turns = Array.from({ length: 60 }, (_, i) => earthAt(BEATS["atlas.key"] + ((BEATS.fold - BEATS["atlas.key"]) * i) / 59, place).turn);
    for (let i = 1; i < turns.length; i++) expect(turns[i]).toBeLessThan(turns[i - 1]);
  });

  it("brings the Earth in over the ground of Atlas's words only once they are gone", () => {
    for (let v = BEATS.atlas; v < BEATS.takeoff; v += 0.0003) expect(risen(v) > 0, `${v}`).toBe(textAt(v) !== "atlas");
  });

  it("throws the burst's shards and strips outwards, and keeps the strips on the grid", () => {
    const starts = (gone: number) => shards(gone, 0).filter((_, i) => i % 8 === 2);
    expect(Math.max(...starts(0))).toBe(0);
    expect(Math.min(...starts(1))).toBeGreaterThanOrEqual(1); // all of them past the box's edge

    const place = { mid: [240, 160], cell: [8, 16], burstHalf: [58, 44], u: 4 };
    const filled = (front: number) => strips(60, 20, front, 0, place).reduce((n, x) => n + Number(x > 0), 0);
    expect(strips(60, 20, 0.5, 0, place)).toHaveLength(60 * 20);
    expect(filled(0)).toBe(0);
    expect(filled(0.3)).toBeGreaterThan(20);
    expect(filled(3)).toBe(0); // gone by
  });

  it("decays by the second, not by the frame", () => {
    for (const fps of [60, 120]) expect(Array.from({ length: fps }).reduce<number>((v) => v * keep(0.3, 1 / fps), 1)).toBeCloseTo(0.3, 6);
  });
});
