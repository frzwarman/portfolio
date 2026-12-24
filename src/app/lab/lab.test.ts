import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { parseGlb } from "@/paper-gl/glb";
import { mergePrims } from "@/paper-gl/scene";
import { takarClip } from "@/turn/clips/takar";
import { Laptop } from "./Laptop";
import { EMPTY, KEEP_SENT, sendOldest, take } from "./queue";
import { LANE_H, LANE_W, lane, lanes } from "./timeline";

describe("keyframe lanes", () => {
  it("draws one lane per track of the real Takar clip, in clip order", () => {
    const ls = lanes(takarClip);
    expect(ls.map((l) => l.id)).toEqual(takarClip.tracks.map((t) => t.id));
    expect(ls.find((l) => l.id === "sheet.lift")?.world).toBe("paper");
    expect(ls.find((l) => l.id === "panel.row1")?.world).toBe("software");
  });

  it("puts a diamond at every distinct key, normalised to the lane", () => {
    const l = lane({ id: "a", keys: [{ t: 0, v: 0 }, { t: 0.5, v: 0 }, { t: 0.5, v: 2 }, { t: 1, v: 2 }, { t: 1, v: 2 }] });
    expect(l.keys).toEqual([
      { t: 0, y: 0 },
      { t: 0.5, y: 0 },
      { t: 0.5, y: 1 },
      { t: 1, y: 1 },
    ]);
  });

  it("draws the curve across the whole lane, square at a jump", () => {
    const l = lane({ id: "a", keys: [{ t: 0, v: 0 }, { t: 0.5, v: 0 }, { t: 0.5, v: 1 }, { t: 1, v: 1 }] }, 4);
    expect(l.path.startsWith(`M0.0 ${LANE_H.toFixed(1)}`)).toBe(true);
    expect(l.path.endsWith(`L${LANE_W.toFixed(1)} 0.0`)).toBe(true);
    expect(l.path).toContain(`L500.0 ${LANE_H.toFixed(1)}`); // just before the jump, still low
    expect(l.path).toContain("L500.0 0.0"); // at the jump, high
  });

  it("is NaN-safe: bad keys are dropped and a flat track sits on the middle line", () => {
    const l = lane({ id: "a", keys: [{ t: NaN, v: 1 }, { t: 0, v: 3 }, { t: 1, v: NaN }] });
    expect(l.keys).toEqual([{ t: 0, y: 0.5 }]);
    expect(l.path).not.toMatch(/NaN/);
  });
});

describe("outbox", () => {
  it("replays oldest first", () => {
    let box = take(take(take(EMPTY)));
    expect(box.queue.map((o) => o.seq)).toEqual([1, 2, 3]);
    box = sendOldest(box);
    expect(box.sent.map((o) => o.seq)).toEqual([1]);
    box = take(box); // an order taken mid-replay joins the back of the queue
    box = sendOldest(sendOldest(sendOldest(box)));
    expect(box.sent.map((o) => o.seq)).toEqual([1, 2, 3, 4]);
    expect(box.queue).toEqual([]);
  });

  it("leaves an empty queue alone and keeps only the latest sent orders", () => {
    expect(sendOldest(EMPTY)).toBe(EMPTY);
    let box = EMPTY;
    for (let i = 0; i < KEEP_SENT + 3; i++) box = sendOldest(take(box));
    expect(box.sent.map((o) => o.seq)).toEqual(Array.from({ length: KEEP_SENT }, (_, i) => i + 4));
  });
});

describe("the laptop study's line", () => {
  it("states the model's real primitive and draw-call counts", () => {
    const page = readFileSync(path.join(__dirname, "page.tsx"), "utf8");
    const m = page.match(/merged from ([\d,]+) primitives into (\d+) draw calls/);
    expect(m, "the laptop line names both counts").not.toBeNull();
    const file = readFileSync(path.join(process.cwd(), "public/models/mbp13.glb"));
    const model = parseGlb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    expect(Number(m![1].replace(/,/g, ""))).toBe(model.prims.length);
    // the scene draws each opaque batch in one call and each blended part on its own, back to front
    const draws = mergePrims(model).batches.reduce((n, b) => n + (b.blend ? b.parts.length : 1), 0);
    expect(Number(m![2])).toBe(draws);
  });
});

describe("the laptop study's slider", () => {
  it("goes to the film's very end, and there Play starts it again", () => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    render(createElement(Laptop));
    const slider = screen.getByRole("slider");
    const [max, step] = ["max", "step"].map((name) => Number(slider.getAttribute(name)));
    fireEvent.change(slider, { target: { value: Math.floor(max / step) * step } }); // a browser stops at the last whole step
    expect(slider).toHaveAttribute("aria-valuetext", "100 percent, Shut again");
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(slider).toHaveValue("0");
    vi.unstubAllGlobals();
  });
});
