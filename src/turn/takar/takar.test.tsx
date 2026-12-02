import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TRAVELLERS } from "../clips/takar";
import { TakarPanel } from "./TakarPanel";
import { TakarTurn } from "./TakarTurn";

/** Elements whose own text is exactly `text` and that no aria-hidden ancestor hides. */
function exposed(container: HTMLElement, text: string): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>("*")).filter(
    (el) =>
      Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim() === text) &&
      !el.closest('[aria-hidden="true"]'),
  );
}

const totalValue = (root: HTMLElement) => root.querySelector<HTMLElement>("[data-total] [data-type]")!;

describe("TakarTurn", () => {
  // jsdom lays nothing out: give the section a height so the page top reads as p = 0, not as past the end
  const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")!;
  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.hasAttribute("data-turn-section") ? 3000 : 0;
      },
    });
  });
  afterAll(() => {
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", offsetHeight);
  });

  it("tells each fact of the order exactly once to assistive technology", () => {
    const { container } = render(<TakarTurn />);
    for (const text of ["Makan di sini", "Ayam bakar madu", "Nasi goreng kampung", "Es teh manis"]) {
      expect(exposed(container, text), text).toHaveLength(1);
    }
    const four = exposed(container, "4");
    expect(four).toHaveLength(1);
    expect(four[0].closest("[data-pager]")).not.toBeNull();
    expect(totalValue(container)).toHaveTextContent(/^Rp101\.000$/);
    expect(exposed(container, "Rp101.000")).toContain(totalValue(container));
  });

  it("hides every handwriting layer and the whole chit", () => {
    const { container } = render(<TakarTurn />);
    for (const hand of Array.from(container.querySelectorAll("[data-hand]"))) expect(hand).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("[data-turn-sheet]")).toHaveAttribute("aria-hidden", "true");
  });

  it("has nine travellers, each with its place on the chit and its slot in the panel", () => {
    const { container } = render(<TakarTurn />);
    const ids = Array.from(container.querySelectorAll<HTMLElement>("[data-traveller]")).map((el) => el.dataset.traveller);
    expect(ids).toHaveLength(9);
    expect(new Set(ids)).toEqual(new Set(TRAVELLERS.map((t) => t.id)));
    for (const id of ids) {
      expect(container.querySelectorAll(`[data-from="${id}"]`)).toHaveLength(1);
      expect(container.querySelector(`[data-traveller="${id}"]`)!.closest("[data-turn-panel]")).not.toBeNull();
    }
  });

  it("has a named handle and both switch buttons, and goes live on mount", () => {
    const { container } = render(<TakarTurn />);
    expect(screen.getByRole("slider")).toHaveAccessibleName(/from paper to software/);
    expect(screen.getByRole("button", { name: "Paper" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Software" })).toHaveAttribute("aria-pressed", "false");
    expect(container.firstElementChild).toHaveClass("is-live");
  });

  it("keeps the steppers inert until the turn settles on the software", () => {
    render(<TakarTurn />);
    expect(screen.getByRole("button", { name: "Add one Es teh manis" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Bayar/ })).toBeDisabled();
  });
});

describe("TakarPanel, live", () => {
  it("adds and removes items and keeps every amount in step", () => {
    const { container } = render(
      <div className="is-live">
        <TakarPanel live />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add one Es teh manis" }));
    expect(totalValue(container)).toHaveTextContent("Rp107.000");
    fireEvent.click(screen.getByRole("button", { name: "Remove one Ayam bakar madu" }));
    expect(totalValue(container)).toHaveTextContent("Rp75.000");
    expect(screen.getByRole("button", { name: /^Bayar/ })).toHaveAccessibleName("Bayar Rp75.000");
    expect(screen.getByText("Rp32.000")).toBeInTheDocument(); // one Ayam bakar madu left
  });

  it("never goes below 0 or above 9", () => {
    const { container } = render(<TakarPanel live />);
    const qty = () => container.querySelector('[data-traveller="l2-qty"] [data-type]')!.textContent;
    const add = screen.getByRole("button", { name: "Add one Nasi goreng kampung" });
    const remove = screen.getByRole("button", { name: "Remove one Nasi goreng kampung" });
    for (let i = 0; i < 12; i++) fireEvent.click(add);
    expect(qty()).toBe("9");
    expect(add).toBeDisabled();
    for (let i = 0; i < 12; i++) fireEvent.click(remove);
    expect(qty()).toBe("0");
    expect(remove).toBeDisabled();
  });

  it("puts the order back when the turn leaves the software", () => {
    const { container, rerender } = render(<TakarPanel live />);
    fireEvent.click(screen.getByRole("button", { name: "Add one Es teh manis" }));
    rerender(<TakarPanel live={false} />);
    expect(totalValue(container)).toHaveTextContent("Rp101.000");
  });
});
