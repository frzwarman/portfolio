import { describe, expect, it } from "vitest";
import { GLOBE, globe, HOME, LAND, LEAN } from "./globe";

/** Latitude and longitude of places a good way from any coast: round Jakarta, and round Africa. */
const PLACES = {
  asia: { land: [[0, 114], [0, 102], [23, 79], [32, 112], [60, 100], [-24, 134]], sea: [[13, 114], [13, 88], [-20, 85], [15, 145], [-40, 105]] },
  africa: { land: [[0, 22], [22, 10], [8, 38], [-22, 24], [50, 30]], sea: [[-15, -10], [0, 0], [-10, 55], [40, -30], [-45, 20]] },
};
const FACING = { asia: HOME, africa: 20 / 360 };

/** The characters at a place and on either side of it, while the globe shows the meridian `turn` in the middle. */
function at(turn: number, [lat, lon]: number[]) {
  const [north, away] = [(lat * Math.PI) / 180, (lon / 360 - turn) * 2 * Math.PI];
  const [x, y] = [Math.cos(north) * Math.sin(away), Math.sin(north)];
  const leant = [x * Math.cos(LEAN) - y * Math.sin(LEAN), y * Math.cos(LEAN) + x * Math.sin(LEAN)];
  const [col, row] = [((leant[0] + 1) / 2) * GLOBE.cols, ((1 - leant[1]) / 2) * GLOBE.rows].map(Math.floor);
  return globe(turn).split("\n")[row].slice(col - 1, col + 2);
}

describe("the globe", () => {
  it("has land where there is land and sea where there is sea, on the shader's map and on the still one", () => {
    expect(LAND.map).toHaveLength(LAND.cols * LAND.rows);
    for (const side of ["asia", "africa"] as const) {
      for (const kind of ["land", "sea"] as const) {
        for (const place of PLACES[side][kind]) {
          const [lat, lon] = place;
          expect(LAND.map[Math.floor((90 - lat) / 2) * LAND.cols + Math.floor((lon + 180) / 2)], `${kind} at ${place}`).toBe(kind === "land" ? 255 : 0);
          expect(at(FACING[side], place), `${kind} at ${place}`).toMatch(kind === "land" ? /[ESCAP]/i : /^[ .]*$/);
        }
      }
    }
  });

  it("is a round picture of the size it says, lit from the upper left", () => {
    const lines = globe(HOME).split("\n");
    expect(lines).toHaveLength(GLOBE.rows);
    expect(lines[0].trim().length).toBeLessThan(GLOBE.cols / 3);
    expect(lines[GLOBE.rows / 2].trim().length).toBeGreaterThan(GLOBE.cols * 0.8);
    const letters = (half: string[]) => half.join("").replace(/[^A-Z]/g, "").length; // its capitals are the day
    expect(letters(lines.slice(0, 30))).toBeGreaterThan(letters(lines.slice(30)) * 3);
    expect(at(HOME, [-78, 120]).trim()).toBe(""); // land as well, but it is night there
  });
});
