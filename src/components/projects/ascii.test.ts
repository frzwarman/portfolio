import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { AWNING, crowd, EDGE, FOUR, PRINTS, SUN, sea } from "./ascii";

const tokens = readFileSync(path.join(process.cwd(), "src/styles/tokens.css"), "utf8");
const token = (name: string) => Number(new RegExp(`--${name}:\\s*([\\d.]+)`).exec(tokens)?.[1]);

it("draws the shapes as wide and as high as the tokens that size them say", () => {
  // a Geist Mono character is 0.6 of its font size wide
  const wide = (drawing: string) => Math.max(...drawing.split("\n").map((row) => row.length)) * 0.6;
  expect(wide(SUN)).toBeCloseTo(token("case-sun-em"));
  expect(wide(AWNING)).toBeCloseTo(token("case-awning-em"));
  for (const print of PRINTS) expect(wide(print)).toBeCloseTo(token("case-print-em"));
  expect(wide(FOUR)).toBeCloseTo(token("lost-no-em"));
  expect(sea(200, 9).split("\n")).toHaveLength(token("case-sea-rows"));
  expect(EDGE.length).toBeLessThan(token("case-edge-rows"));
});

it("seats the hall's last row as far apart as the page does, with nobody in esc's seat", () => {
  const css = readFileSync(path.join(process.cwd(), "src/app/projects/case-study.css"), "utf8");
  const seat = Number(/--seat: calc\(var\(--case-sea-type\) \* ([\d.]+)\)/.exec(css)![1]) / 0.6; // in characters
  const heads = crowd(232, 12, 8).split("\n")[3];
  const there = Array.from({ length: 12 }, (_, i) => (heads[Math.round((i + 0.5) * seat)] ?? " ") !== " ");
  expect(there.flatMap((head, i) => (head ? [] : i))).toEqual([8]);
});
