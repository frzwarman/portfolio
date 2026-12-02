import { describe, expect, it } from "vitest";
import { sampleClip, sampleTrack, type Track } from "@/motion/keyframes";
import { PANEL_STEP_FOR, TRAVELLERS, takarClip } from "./takar";

const REQUIRED = [
  "sheet.lift",
  "sheet.foldTop",
  "sheet.foldBottom",
  "sheet.slide",
  "sheet.shadow",
  "scene.shift",
  "panel.ground",
  "panel.card",
  "panel.heading",
  "panel.segment",
  "panel.field",
  "panel.row1",
  "panel.row2",
  "panel.row3",
  "panel.totals",
  "panel.sum",
];

function track(id: string): Track {
  const found = takarClip.tracks.find((t) => t.id === id);
  if (!found) throw new Error(`no track ${id}`);
  return found;
}

const P = Array.from({ length: 101 }, (_, i) => i / 100);

describe("Takar travellers", () => {
  it("are the nine facts in reading order", () => {
    expect(TRAVELLERS.map((t) => t.id)).toEqual([
      "table",
      "service",
      "l1-qty",
      "l1-name",
      "l2-qty",
      "l2-name",
      "l3-qty",
      "l3-name",
      "total",
    ]);
  });

  it("start in non-decreasing order", () => {
    for (let i = 1; i < TRAVELLERS.length; i++) {
      expect(TRAVELLERS[i].start).toBeGreaterThanOrEqual(TRAVELLERS[i - 1].start);
    }
  });

  it("travel inside 0.12..0.82", () => {
    for (const t of TRAVELLERS) {
      expect(t.start).toBeGreaterThanOrEqual(0.12);
      expect(t.start).toBeLessThan(t.end);
      expect(t.end).toBeLessThanOrEqual(0.82);
    }
  });

  it("bend quantities more than their names, so a quantity flies over its name", () => {
    for (const line of ["l1", "l2", "l3"]) {
      const qty = TRAVELLERS.find((t) => t.id === `${line}-qty`)!;
      const name = TRAVELLERS.find((t) => t.id === `${line}-name`)!;
      expect(qty.arc).toBeGreaterThan(name.arc);
    }
  });

  it("each land only after their panel step is complete", () => {
    for (const t of TRAVELLERS) {
      expect(sampleTrack(track(PANEL_STEP_FOR[t.id]), t.end), `${t.id} -> ${PANEL_STEP_FOR[t.id]}`).toBe(1);
    }
  });

  it("find their panel step complete by the time they are halfway (10% of the window under the paper ease)", () => {
    for (const t of TRAVELLERS) {
      const half = t.start + 0.1 * (t.end - t.start);
      expect(sampleTrack(track(PANEL_STEP_FOR[t.id]), half), `${t.id} -> ${PANEL_STEP_FOR[t.id]}`).toBe(1);
    }
  });
});

describe("takarClip", () => {
  it("has every track the engine reads, each id once", () => {
    const ids = takarClip.tracks.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of REQUIRED) expect(ids).toContain(id);
  });

  it("starts every track at rest: first key at t 0 with v 0", () => {
    for (const t of takarClip.tracks) {
      expect(t.keys[0], t.id).toMatchObject({ t: 0, v: 0 });
    }
  });

  it("is the paper still at 0 and the software still at 1", () => {
    const paper = sampleClip(takarClip, 0);
    const software = sampleClip(takarClip, 1);
    expect(paper["sheet.foldTop"]).toBe(0);
    expect(software["sheet.foldTop"]).toBe(1);
    expect(paper["panel.totals"]).toBe(0);
    expect(software["panel.totals"]).toBe(1);
    for (const id of REQUIRED) {
      expect(paper[id], id).toBe(0);
      if (id.startsWith("panel.") || id.startsWith("sheet.fold") || id === "sheet.slide") {
        expect(software[id], id).toBe(1);
      }
    }
    // the scene ends centred and the sheet ends set down
    expect(software["scene.shift"]).toBe(0);
    expect(software["sheet.lift"]).toBe(0);
  });

  it("samples finite values everywhere", () => {
    for (const p of P) {
      for (const v of Object.values(sampleClip(takarClip, p))) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("is deterministic: the same p gives the same frame however it was reached", () => {
    const forward = P.map((p) => ({ ...sampleClip(takarClip, p) }));
    const backward = [...P].reverse().map((p) => ({ ...sampleClip(takarClip, p) })).reverse();
    expect(backward).toEqual(forward);
  });

  it("steps Subtotal in at 0.70, after the last row has landed", () => {
    expect(sampleTrack(track("panel.sum"), 0.69)).toBe(0);
    expect(sampleTrack(track("panel.sum"), 0.7)).toBe(1);
    expect(Math.max(...TRAVELLERS.filter((t) => t.id !== "total").map((t) => t.end))).toBeLessThanOrEqual(0.7);
  });

  it("keeps the last quarter of p alive", () => {
    const a = sampleClip(takarClip, 0.75);
    const b = sampleClip(takarClip, 0.9);
    expect(Object.keys(a).some((id) => a[id] !== b[id])).toBe(true);
  });
});
