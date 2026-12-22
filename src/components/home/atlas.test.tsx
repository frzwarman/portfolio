import { fireEvent, render, screen, within } from "@testing-library/react";
import { existsSync, statSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { landing } from "@/config/portfolio";
import { Atlas } from "./Atlas";
import { GLOBE, HOME, globe } from "./globe";

describe("the globe", () => {
  const lines = (turn: number) => globe(turn).split("\n").slice(0, -1);
  const middle = (turn: number) => lines(turn)[GLOBE.rows / 2][GLOBE.cols / 2];

  it("is a round picture of the size its stylesheet counts on", () => {
    expect(lines(HOME)).toHaveLength(GLOBE.rows);
    for (const line of lines(HOME)) expect(line).toHaveLength(GLOBE.cols);
    expect(lines(HOME)[0].trim().length).toBeLessThan(GLOBE.cols / 3);
    expect(lines(HOME)[GLOBE.rows / 2].trim().length).toBeGreaterThan(GLOBE.cols * 0.85);
  });

  it("turns east with its number: land in the middle over Borneo and the Congo, water over the Pacific", () => {
    const land = /[=+*#%@]/;
    expect(middle(114 / 360)).toMatch(land);
    expect(middle(22 / 360)).toMatch(land);
    expect(middle(-160 / 360)).toBe(".");
  });
});

describe("Atlas", () => {
  it("says in text what the picture shows, credits what it borrows and links the source", () => {
    render(<Atlas />);
    const scene = within(screen.getByRole("region", { name: /Atlas/ }));
    expect(scene.getByText(landing.line)).toBeInTheDocument();
    expect(scene.getByText(/A screen recording of Atlas/)).toHaveTextContent(landing.clip.label);
    expect(scene.getAllByRole("listitem")).toHaveLength(landing.facts.length);
    expect(scene.getByRole("link", { name: /View the source of Atlas/ })).toHaveAttribute("href", landing.repository);
    expect(scene.getByRole("link", { name: /Solar System Scope/ })).toBeInTheDocument();
  });

  it("can be paused, and ships a recording for the phone and one for the rest, each under 2.5 MB", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockReturnValue();
    render(<Atlas />);
    expect(load).toHaveBeenCalledOnce(); // Safari's second choice, once it is on the page
    fireEvent.click(screen.getByRole("button", { name: "Play the recording of Atlas" }));
    expect(play).toHaveBeenCalled();
    const files = Array.from(document.querySelectorAll("#atlas source")).map((el) => el.getAttribute("src") ?? el.getAttribute("srcset"));
    expect(files).toHaveLength(5);
    for (const file of [...files, "/laptop/keys/plane.webp", "/laptop/keys/plane-s.webp"]) {
      expect(existsSync(`public${file}`), `${file}`).toBe(true);
      expect(statSync(`public${file}`).size).toBeLessThan(2.5 * 1024 * 1024);
    }
  });
});
