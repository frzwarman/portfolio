import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WordMachine } from "./WordMachine";

beforeEach(() => void vi.useFakeTimers()); // the keyboard, which needs WebGL, never comes
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The machine with its foot this far down the screen. */
function machine(bottom: number) {
  render(<WordMachine word="HI" c={1} name="A name" />);
  vi.spyOn(screen.getByRole("region", { name: "Your word" }), "getBoundingClientRect").mockReturnValue({ bottom } as DOMRect);
  return screen.getByRole("textbox", { name: "Type a word" });
}
const colour = () => screen.getAllByRole("radio").findIndex((r) => (r as HTMLInputElement).checked) + 1;

describe("typing anywhere on the Lab's first screen", () => {
  it("goes into the word, and Space is left to the page", () => {
    const field = machine(window.innerHeight);
    expect(fireEvent.keyDown(document.body, { key: " " })).toBe(true); // not prevented
    expect(document.body).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "a" }); // the browser then puts the letter where the focus is
    expect(field).toHaveFocus();
    field.blur();
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(colour()).toBe(2);
  });

  it("is left alone on another control, and once the machine has gone by", () => {
    const field = machine(window.innerHeight);
    const other = screen.getByRole("radio", { name: "Slate" });
    other.focus();
    fireEvent.keyDown(other, { key: "2" });
    expect(other).toHaveFocus();
    other.blur();
    vi.mocked(screen.getByRole("region", { name: "Your word" }).getBoundingClientRect).mockReturnValue({ bottom: 100 } as DOMRect);
    for (const key of ["a", "1", "Backspace", "Enter", " "]) fireEvent.keyDown(document.body, { key });
    expect(field).not.toHaveFocus();
    expect(field).toHaveValue("HI");
    expect(colour()).toBe(1);
  });
});
