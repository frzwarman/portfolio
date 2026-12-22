import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { PART } from "@/laptop/film";
import { Contact } from "./Contact";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/") }));
vi.mock("next/link", () => ({ default: (props: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a data-router="" {...props} /> }));

const writeText = vi.fn();
const parts: unknown[] = [];
const hear = (e: Event) => parts.push((e as CustomEvent).detail);

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  parts.length = 0;
  window.addEventListener(PART, hear);
});
afterEach(() => {
  window.removeEventListener(PART, hear);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const contact = () => {
  render(<Contact />);
  const section = screen.getByRole("region", { name: /build the next one/ });
  const row = section.querySelector<HTMLElement>("[aria-hidden='true']")!;
  return { section, row, down: () => Array.from(row.children, (slot) => Number("down" in (slot as HTMLElement).dataset)).join("") };
};
const type = async (word: string) => {
  for (const key of word) {
    await act(async () => {
      fireEvent.keyDown(window, { key });
      fireEvent.keyUp(window, { key });
    });
  }
};

describe("HELLO", () => {
  it("is five caps that are decoration: no words, no tab stops, pictures that keep their place and load late", () => {
    const { row } = contact();
    expect(row.children).toHaveLength(5);
    expect(row.querySelector("a, button, [tabindex]")).toBeNull();
    for (const img of Array.from(row.querySelectorAll("img"))) {
      expect(img).toHaveAttribute("alt", "");
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("height");
    }
  });

  it("presses the cap of a typed letter while the key is held, plays its note, and leaves the letter to the page", () => {
    const { down } = contact();
    expect(fireEvent.keyDown(window, { key: "e" })).toBe(true); // not prevented
    expect(down()).toBe("01000");
    expect(parts).toEqual([{ index: 1, count: 5, strength: 1 }]);
    fireEvent.keyUp(window, { key: "e" });
    expect(down()).toBe("00000");
    fireEvent.keyDown(window, { key: "E", shiftKey: true }); // in capitals, as it stands there
    expect(down()).toBe("01000");
    fireEvent.blur(window); // the key comes up in another window
    expect(down()).toBe("00000");
  });

  it("leaves modifiers, fields, other keys and other sections alone", async () => {
    const { section, down } = contact();
    for (const mod of ["metaKey", "ctrlKey", "altKey"]) fireEvent.keyDown(window, { key: "h", [mod]: true });
    const field = section.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "h" });
    for (const key of ['"', "\\", "x", "Tab", "Enter"]) fireEvent.keyDown(window, { key });
    vi.spyOn(section, "getBoundingClientRect").mockReturnValue({ top: 5000, bottom: 6000 } as DOMRect);
    await type("hello");
    expect(down()).toBe("00000");
    expect(parts).toEqual([]);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the address and waves when the word is typed in order, and starts over after a wrong letter", async () => {
    const { section, row } = contact();
    await type("helo");
    expect(writeText).not.toHaveBeenCalled();
    await type("hhell");
    expect(row).not.toHaveAttribute("data-move");
    expect(parts.slice(-2)).toEqual([expect.objectContaining({ index: 2 }), expect.objectContaining({ index: 3 })]); // one L, then the other
    await type("o");
    expect(row).toHaveAttribute("data-move", "wave");
    expect(writeText.mock.calls).toEqual([["farizwarman@gmail.com"]]);
    expect(within(section).getByRole("status")).toHaveTextContent(/^Copied farizwarman@gmail\.com/);
  });

  it("goes down under a hand, and the word pressed by hand copies too", async () => {
    const { row, down } = contact();
    for (let i = 0; i < 5; i++) {
      const slot = row.children[i];
      fireEvent.pointerDown(slot);
      expect(down().indexOf("1")).toBe(i);
      fireEvent.pointerUp(slot);
      expect(down()).toBe("00000");
      await act(async () => void fireEvent.click(slot));
    }
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("drops the caps in once, when the row first comes into view and its pictures are there", async () => {
    let seen!: (entries: { isIntersecting: boolean }[]) => Promise<void>;
    const disconnect = vi.fn();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(cb: typeof seen) { seen = cb; }
      observe() {}
      disconnect = disconnect;
    });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000, bottom: 6000 } as DOMRect);
    HTMLImageElement.prototype.decode = vi.fn().mockRejectedValue(new Error("a picture that failed does not keep the others away"));
    const { row } = contact();
    expect(row).toHaveAttribute("data-move", "wait");
    await seen([{ isIntersecting: false }]);
    expect(row).toHaveAttribute("data-move", "wait");
    await seen([{ isIntersecting: true }]);
    expect(row).toHaveAttribute("data-move", "drop");
    expect(disconnect).toHaveBeenCalled();
    fireEvent.animationEnd(row.lastElementChild!.firstElementChild!);
    expect(row).not.toHaveAttribute("data-move");
  });
});

describe("The ways to write", () => {
  it("names every link and the button by what they say, the visitor's own turn at the keys included", () => {
    const { section } = contact();
    expect(within(section).getByRole("link", { name: "farizwarman@gmail.com" })).toHaveAttribute("href", "mailto:farizwarman@gmail.com");
    for (const name of [/^WhatsApp/, /^LinkedIn/, /^GitHub/]) expect(within(section).getByRole("link", { name })).toHaveAttribute("target", "_blank");
    expect(within(section).getByRole("link", { name: "Your turn: spell a word" })).toHaveAttribute("href", "/lab");
  });

  it("clears the copy line a few seconds after it appears, and says it again for a second copy", async () => {
    const { section } = contact();
    const press = () => act(async () => void fireEvent.click(within(section).getByRole("button", { name: "Copy the address" })));
    const status = within(section).getByRole("status");
    for (let i = 0; i < 2; i++) {
      await press();
      expect(status).toHaveTextContent(/^Copied/);
      act(() => vi.advanceTimersByTime(6000));
      expect(status).toBeEmptyDOMElement();
    }
    writeText.mockRejectedValueOnce(new Error("denied"));
    await press();
    expect(status).toHaveTextContent(/blocked.*select/i);
  });
});

// the router's link only scrolls: the focus stays in the header, and the next Tab jumps back there
describe("A link to a place on the page it is on", () => {
  const routed = () => screen.getAllByRole("link").filter((a) => a.getAttribute("href")!.includes("#")).map((a) => a.hasAttribute("data-router"));
  it("is a plain one in the header and the footer, so the keyboard's focus follows the jump, and the router's from any other page", () => {
    const { unmount } = render(<><Header /><Footer /></>);
    expect(routed()).toEqual([false, false, false, false]); // Work, About, Contact, Back to the top
    expect(screen.getByRole("link", { name: "Lab" })).toHaveAttribute("data-router");
    unmount();
    vi.mocked(usePathname).mockReturnValueOnce("/lab").mockReturnValueOnce("/lab");
    render(<><Header /><Footer /></>);
    expect(routed()).toEqual([true, true, true, true]);
    expect(screen.getByRole("link", { name: "Back to the laptop" })).toHaveAttribute("data-router");
  });
});

describe("The esc key at the end of every page", () => {
  const foot = () => {
    render(<Footer />);
    const esc = within(screen.getByRole("contentinfo")).getByRole("link", { name: /^Back to/ });
    const click = vi.fn((e: Event) => e.preventDefault());
    esc.addEventListener("click", click);
    return { esc, cap: esc.querySelector("img")!, click };
  };

  // from another page to a bare "/", the next Tab went on from where the link had been: at the foot of the home page
  it("goes to the top on the home page, and to the top of it from any other", () => {
    expect(foot().esc).toHaveAttribute("href", "/#top");
    vi.mocked(usePathname).mockReturnValueOnce("/lab");
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Back to the laptop" })).toHaveAttribute("href", "/#top");
  });

  it("goes down with the visitor's own Escape and away as it comes up, unless the key was used or the footer is not on screen", () => {
    const { cap, click } = foot();
    const field = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.keyUp(field, { key: "Escape" });
    field.remove();
    const used = (e: Event) => e.preventDefault();
    document.addEventListener("keydown", used);
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.keyUp(document.body, { key: "Escape" });
    document.removeEventListener("keydown", used);
    const below = vi.spyOn(cap, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(window, { key: "Escape" });
    below.mockRestore();
    expect(click).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(cap).toHaveAttribute("data-down");
    fireEvent.keyUp(window, { key: "Escape" });
    expect(cap).not.toHaveAttribute("data-down");
    expect(click).toHaveBeenCalledTimes(1);
  });
});

describe("The stylesheets", () => {
  const css = ["src/components/home/Contact.module.css", "src/components/site/Footer.module.css"].map((f) => readFileSync(path.join(process.cwd(), f), "utf8"));

  it("make no scroller, loop nothing and move nothing for a visitor who asked for less motion", () => {
    for (const sheet of css) {
      expect(sheet).not.toMatch(/overflow:\s*hidden|infinite/);
      const moving = sheet.match(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/)![0];
      expect(sheet.replace(moving, "")).not.toMatch(/\b(animation|transition):/);
    }
  });

  it("keep a falling cap from being the browser's fixed point, which threw a jump to Contact a screen too high", () => {
    expect(/^\.hello \{([^}]*)\}/m.exec(css[0])![1]).toContain("overflow-anchor: none;");
  });
});
