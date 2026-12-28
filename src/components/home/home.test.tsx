import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotFound from "@/app/not-found";
import Home from "@/app/page";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { projects } from "@/config/portfolio";
import { BEATS, STEPS, stillSrc } from "@/laptop/beats";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/"), useRouter: () => ({ push: vi.fn() }) }));

function renderHome() {
  return render(
    <>
      <Header />
      <Home />
    </>,
  );
}

beforeEach(() => {
  vi.mocked(usePathname).mockReturnValue("/");
});

describe("Home page without JavaScript", () => {
  it("has exactly one h1, the statement", () => {
    renderHome();
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("I build the software that replaces the paperwork.");
  });

  it("has a nav linking to work, lab, about and contact", () => {
    renderHome();
    const nav = screen.getByRole("navigation", { name: "Main" });
    const hrefs = within(nav).getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(["/#work", "/lab", "/#about", "/#contact"]);
  });

  it("marks Work as current on the home page and on case studies, by a drawn underline", () => {
    const { unmount } = renderHome();
    const nav = screen.getByRole("navigation", { name: "Main" });
    const work = within(nav).getByRole("link", { name: "Work" });
    expect(work).toHaveAttribute("aria-current", "true");
    expect(work.querySelector("svg")).toBeInTheDocument();
    for (const name of ["Lab", "About", "Contact"]) {
      expect(within(nav).getByRole("link", { name })).not.toHaveAttribute("aria-current");
    }
    unmount();

    vi.mocked(usePathname).mockReturnValue("/projects/arus");
    render(<Header />);
    expect(screen.getByRole("link", { name: "Work" })).toHaveAttribute("aria-current", "true");
  });

  it("marks nothing current on a page that does not exist", () => {
    vi.mocked(usePathname).mockReturnValue("/no-such-page");
    render(<Header />);
    expect(screen.getByRole("navigation").querySelector("[aria-current]")).toBeNull();
  });

  // the card's meta line (type and earlier name) went in the audit (S9): the earlier name stays on the case study
  it("shows one article per product, in order, without its earlier name", () => {
    const { container } = renderHome();
    const ids = Array.from(container.querySelectorAll("#work article")).map((article) => article.id);
    expect(ids).toEqual(["forma", "takar", "arus", "atlas"]);
    const takar = container.querySelector<HTMLElement>("#takar")!;
    expect(takar).not.toHaveTextContent("Earlier name");
  });

  it("names each card's product for the view transition into its case study", () => {
    const { container } = renderHome();
    for (const slug of ["forma", "takar", "arus", "atlas"]) {
      const name = container.querySelector<HTMLElement>(`#${slug}-name > span:last-child`)!;
      expect(name.style.getPropertyValue("view-transition-name")).toBe(`name-${slug}`);
    }
  });

  it("opens each article on a numbered heading row named by the product", () => {
    const { container } = renderHome();
    const headings = Array.from(container.querySelectorAll<HTMLElement>("#work article h3"));
    expect(headings.map((heading) => heading.textContent)).toEqual(["01 · Forma", "02 · Takar", "03 · Arus", "04 · Atlas"]);
    expect(screen.getByRole("article", { name: "Takar" })).toBeInTheDocument();
  });

  it("keeps the old anchors /#projects and /#project-meja landing on the new places", () => {
    const { container } = renderHome();
    expect(container.querySelector("#work #projects")).toBeInTheDocument();
    expect(container.querySelector("#takar #project-meja")).toBeInTheDocument();
    expect(container.querySelector("#arus #project-arus")).toBeInTheDocument();
    for (const slug of ["siteos", "pixy"]) for (const id of [slug, `project-${slug}`]) expect(container.querySelector(`#earlier #${id}`), id).toBeInTheDocument();
  });

  it("links to five case studies and five live sites that open safely, and says which ones only show a sign-in", () => {
    renderHome();
    expect(screen.queryByRole("link", { name: "Read the case study of Atlas" })).toBeNull(); // there is none
    expect(screen.getByRole("link", { name: /^Open the live demo of Atlas/ })).toHaveAttribute("href", "https://atlas.farizwarman.id/");
    for (const name of ["Forma", "Takar", "Arus", "SiteOS", "Pixy"]) {
      expect(screen.getByRole("link", { name: `Read the case study of ${name}` })).toHaveAttribute("href", `/projects/${name.toLowerCase()}`);
      if (name === "Forma") { // its site is the guest book of its events: nothing here leads there
        expect(screen.queryByRole("link", { name: /of Forma \(opens/ })).toHaveAttribute("href", "https://github.com/frzwarman/forma-attendance");
        continue;
      }
      const live = name === "Arus" || name === "SiteOS" ? "app \\( ?sign-in ?\\)" : "demo"; // the test's name puts a space round every span
      const demo = screen.getByRole("link", { name: new RegExp(`^Open the live ${live} of ${name} \\(opens in a new tab\\)$`) });
      expect(demo.getAttribute("rel")).toContain("noreferrer");
      expect(screen.getByRole("link", { name: `View the source of ${name} (opens in a new tab)` })).toBeInTheDocument();
    }
  });

  it("gives every external link a unique name", () => {
    const { container } = renderHome();
    const names = Array.from(container.querySelectorAll('a[href^="http"]')).map((link) => link.textContent);
    expect(new Set(names).size).toBe(names.length);
  });

  it("shows each link by a short name that is part of its full one, and folds nothing in the card but the facts", () => {
    const { container } = renderHome();
    for (const slug of ["forma", "takar", "arus", "atlas"]) {
      const article = container.querySelector<HTMLElement>(`#${slug}`)!;
      const folds = article.querySelectorAll("details");
      expect(folds).toHaveLength(1);
      const { href, gated, caseStudy, credit } = projects.find((p) => p.slug === slug)!;
      expect(Array.from(folds[0].children, (el) => el.tagName)).toEqual(["SUMMARY", "OL", ...(credit ? ["P"] : [])]);
      // the words on show are part of the accessible name (WCAG 2.5.3)
      const links = Array.from(article.querySelectorAll("p > a")).filter((link) => !link.closest("details")); // the credit in the fold is not the card's
      const shown = links.map((link) => {
        const copy = link.cloneNode(true) as Element;
        copy.querySelectorAll(".sr-only").forEach((el) => el.remove());
        return copy.textContent!.trim();
      });
      expect(shown).toEqual([...(caseStudy ? ["case study"] : []), ...(href ? [gated ? "live app (sign-in)" : "live demo"] : []), "source"]);
      links.forEach((link, i) => expect(link.textContent!.toLowerCase()).toContain(shown[i]));
    }
  });

  it("credits the archive honestly", () => {
    renderHome();
    const archive = screen.getByRole("list", { name: "Earlier work" });
    expect(archive).toHaveTextContent("3D Soda Can");
    expect(archive).toHaveTextContent(/follow-along/);
  });

  it("orders the page hero, About, the earlier work, then Contact as the closing act", () => {
    const { container } = renderHome();
    const order = ["top", "about", "earlier", "contact"].map((id) => container.querySelector(`#${id}`)!);
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("closes on the contact: the address as its one mail link, then WhatsApp, LinkedIn and GitHub", () => {
    const { container } = renderHome();
    const contact = container.querySelector<HTMLElement>("#contact")!;
    const ways = within(contact).getAllByRole("link").filter((link) => link.getAttribute("href") !== "/lab"); // the visitor's own turn at the keys
    expect(ways.map((link) => link.getAttribute("href")!.split(/[:/]+/)[1])).toEqual(["farizwarman@gmail.com", "wa.me", "www.linkedin.com", "github.com"]);
    // the link's visible words are its name (WCAG 2.5.3); the mailto has no external arrow
    expect(ways[0].textContent).toBe("farizwarman@gmail.com");
    expect(ways[0].querySelector("svg")).toBeNull();
    // each way says the real handle from the config, not an invented one
    expect(contact).toHaveTextContent("linkedin.com/in/frzwarman");
    expect(contact).toHaveTextContent("github.com/frzwarman");
    // the only hidden things are decoration and drawings
    for (const hidden of Array.from(contact.querySelectorAll("[aria-hidden='true']:not(svg)"))) {
      expect(hidden.querySelector("a, button")).toBeNull();
    }
  });

  it("copies the address and confirms it politely, or says where to select it when the clipboard refuses", async () => {
    const { container } = renderHome();
    const contact = container.querySelector<HTMLElement>("#contact")!;
    const status = within(contact).getByRole("status");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    fireEvent.click(within(contact).getByRole("button", { name: "Copy the address" }));
    expect(await within(contact).findByText(/^Copied farizwarman@gmail\.com/)).toBe(status);
    expect(writeText).toHaveBeenCalledWith("farizwarman@gmail.com");
    writeText.mockRejectedValueOnce(new Error("denied"));
    fireEvent.click(within(contact).getByRole("button", { name: "Copy the address" }));
    expect(await within(contact).findByText(/blocked/)).toBe(status);
  });

  it("shows each earlier piece as a tile with its name, its note and a named way to view it", () => {
    renderHome();
    const tiles = within(screen.getByRole("list", { name: "Earlier work" })).getAllByRole("listitem");
    expect(tiles).toHaveLength(6);
    expect(within(tiles[4]).getByRole("link", { name: /^Open the live demo of Orbit/ })).toHaveAttribute("href", "https://orbit.farizwarman.id");
    expect(within(tiles[5]).getByRole("link", { name: /^View the source of React Kit/ })).toBeInTheDocument();
    expect(within(tiles[5]).getByRole("link", { name: /^View on npm: React Kit/ })).toHaveAttribute("href", "https://www.npmjs.com/package/universe-react-kit");
    expect(within(tiles[2]).getByRole("heading", { level: 3 })).toHaveTextContent("3D Soda Can");
    expect(within(tiles[2]).getByRole("link", { name: /^Open the live demo of 3D Soda Can/ })).toBeInTheDocument();
    expect(within(tiles[3]).getByRole("link", { name: /^View the source of Pokédex/ })).toBeInTheDocument();
  });

  it("has the about section", () => {
    const { container } = renderHome();
    expect(container.querySelector("#about")).toBeInTheDocument();
    expect(container.querySelector("#top")).toBeInTheDocument();
  });


  it("marks every external link as leaving the site", () => {
    const { container } = renderHome();
    // the stage's window link is hidden from assistive tech and the tab order (it has an href only to be crawlable)
    for (const link of Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href^="http"]:not([aria-hidden="true"])'))) {
      expect(link.getAttribute("rel")).toContain("noreferrer");
      expect(link).toHaveTextContent("(opens in a new tab)");
    }
  });

  it("has nothing left from the city", () => {
    renderHome();
    expect(screen.queryByText(/landmark|tokyo/i)).not.toBeInTheDocument();
  });
});

describe("Hero", () => {
  function hero() {
    renderHome();
    return document.getElementById("top")!;
  }

  it("has exactly one h1, the statement", () => {
    const h1s = within(hero()).getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(/^I build the software that replaces the paperwork\.$/);
  });

  it("cues the scroll and keeps the first screen to the statement", () => {
    const top = hero();
    expect(within(top).queryByText("Five products, built alone.")).toBeNull();
    expect(within(top).getByRole("img", { name: "Scroll down" })).toBeInTheDocument();
    expect(top.querySelector("dl")).toBeNull();
  });
});

describe("Laptop hero", () => {
  it("puts the home page on the dark cabin ground", () => {
    renderHome();
    expect(document.getElementById("main")).toHaveAttribute("data-ground", "cabin");
  });

  it("pins a stage that holds the laptop between decorations, whose poster is decorative and loads first", () => {
    const { container } = renderHome();
    const pin = container.querySelector<HTMLElement>("[data-laptop-pin]")!;
    const stageBox = pin.firstElementChild!;
    // the worlds lie behind everything, the last print in front; the laptop's own stage stands in the box itself
    expect(stageBox.firstElementChild).toHaveAttribute("data-worlds");
    expect(stageBox.lastElementChild).toHaveAttribute("data-print");
    const stage = stageBox.querySelector<HTMLElement>(":scope > [data-laptop-stage]")!;
    for (const other of Array.from(stageBox.children).filter((el) => el !== stage)) expect(other).toHaveAttribute("aria-hidden", "true");
    const poster = stage.querySelector("img")!;
    expect(poster).toHaveAttribute("alt", "");
    expect(poster).toHaveAttribute("src", stillSrc("wide", "shut"));
    expect(poster).toHaveAttribute("fetchpriority", "high");
    expect(poster).not.toHaveAttribute("loading");
    expect(stage.querySelector("source")).toHaveAttribute("srcset", stillSrc("tall", "shut"));
    // the Touch Bar indexes the four products in order
    expect(within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link").slice(1, 5).map((a) => a.getAttribute("href"))).toEqual(["/#forma", "/#takar", "/#arus", "/#atlas"]);
  });

  it("lays the text out as steps over the stage, in the order of the show", () => {
    const { container } = renderHome();
    const pin = container.querySelector<HTMLElement>("[data-laptop-pin]")!;
    const steps = Array.from(pin.querySelectorAll<HTMLElement>("[data-step]"));
    expect(steps.map((step) => step.dataset.step)).toEqual(["intro", "work", "forma", "takar", "arus", "atlas", "outro"]);
    // every step is as long as its share of the show, up to where the next one starts
    steps.forEach((step, i) => expect(Number(step.style.getPropertyValue("--span")), step.dataset.step).toBeCloseTo((STEPS[i + 1]?.from ?? 1) - STEPS[i].from, 4));
  });

  // the outro used to dock centred across the top of the stage, where the shutting lid came back up under its links
  it("docks the closing text like every card: in the column on a wide stage, under the laptop on a tall one", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    const outro = Array.from(css.matchAll(/\.dock\.outro \{([^}]*)\}/g), (m) => m[1]).join(" ");
    expect(outro).not.toMatch(/translate|margin-inline: auto|text-align: center/);
    // Work stands at the stage's foot, above the Touch Bar; on a wide one at the left, clear of the scattered machine
    expect(css).toContain("translate: 0 calc(100svh - var(--dock) - var(--laptop-bar) - var(--laptop-bar-gap) * 2 - 100%);");
    expect(css.match(/--laptop-layout: wide;[\s\S]*?\.dock\.work \{([^}]*)\}/)![1]).toContain("margin-inline-start: var(--gutter);");
    // the closing step holds its text as long as the text is tall, per layout
    expect(css).toContain("--laptop-outro-h: var(--laptop-outro-h-wide);");
    expect(css).toContain("--laptop-outro-h: var(--laptop-outro-h-tall);");
  });

  it("makes the steps themselves the anchors, so /#top, /#work and /#takar land on docked text", () => {
    const { container } = renderHome();
    expect(container.querySelector("#top")).toHaveAttribute("data-step", "intro");
    expect(container.querySelector("#work [data-step='work'] #work-heading")).toHaveTextContent("Work");
    for (const slug of ["forma", "takar", "arus", "atlas"]) {
      expect(container.querySelector(`#${slug}`)).toHaveAttribute("data-step", slug);
    }
  });

  it("gives each product a still of its window for the calm layout, decorative and lazy", () => {
    const { container } = renderHome();
    for (const slug of ["forma", "takar", "arus", "atlas"] as const) {
      const still = container.querySelector<HTMLElement>(`#${slug} img`)!;
      expect(still).toHaveAttribute("src", stillSrc("wide", slug));
      expect(still).toHaveAttribute("alt", "");
      expect(still).toHaveAttribute("loading", "lazy");
      expect(still).toHaveAttribute("width", "1440");
      expect(container.querySelector(`#${slug} source`)).toHaveAttribute("srcset", stillSrc("tall", slug));
    }
  });

  // the show ends by inviting contact (C1, S1): email first, then the contact section, then the rest
  it("opens the work on one line and closes it with the ask: email, then contact", () => {
    const { container } = renderHome();
    const outro = container.querySelector<HTMLElement>("[data-step='outro']")!;
    expect(outro).toHaveTextContent("That is everything on the machine today.");
    expect(within(outro).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Email me", "mailto:farizwarman@gmail.com"],
      ["Contact", "/#contact"],
    ]);
    expect(container.querySelector("#earlier")).toContainElement(screen.getByRole("list", { name: "Earlier work" }));
  });

  it("shows the desk the laptop lives on in About, with a real description", () => {
    const { container } = renderHome();
    const about = container.querySelector<HTMLElement>("#about")!;
    const desk = within(about).getByRole("img");
    expect(desk.getAttribute("alt")).toMatch(/desk.*apartment at night/i);
    expect(desk).toHaveAttribute("loading", "lazy");
  });
});

describe("Laptop hero layout", () => {
  // jsdom lays nothing out, so this checks the CSS sum instead (M1): the pin must stay len + 100svh long, so p = 1 as
  // the stage starts to leave, while the last step ends where its text does, so that text leaves with the stage
  it("lets the closing text leave with the stage instead of sliding over the shut lid", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    expect(css).toContain("height: calc(var(--span) * var(--laptop-len) + var(--laptop-outro-h));");
    expect(css).toContain("padding: var(--dock) 0 calc(100svh - var(--dock) - var(--laptop-outro-h));");
    expect(css).not.toContain("100svh - var(--dock));\n  }");
  });

  // a jump landed a fixed 30svh into the step: right on a wide stage, but on a portrait one, where the text docks
  // low, that was past the hold, on a card already fading out with its window gone
  it("lands a link to a project in the middle of its hold, whatever the layout", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    expect(css).toContain("scroll-margin-top: calc(var(--dock) - var(--laptop-len) * var(--laptop-land));");
    const tokens = readFileSync(path.join(process.cwd(), "src/styles/tokens.css"), "utf8");
    const land = Number(tokens.match(/--laptop-land:\s*([\d.]+);/)![1]);
    for (const slug of ["forma", "takar", "arus", "atlas"] as const) {
      const from = STEPS.find((step) => step.id === slug)!.from;
      expect(from + land, slug).toBeCloseTo((BEATS[slug] + BEATS[`${slug}.hold`]) / 2, 3); // the beats are rounded: within half a hundredth of a screen
    }
  });

  // a step's words that are not on show are invisible but still lie over the stage, where they used to take the clicks
  // meant for the keys. The statement's words keep the pointer for their ASCII hover, but only while they show
  it("lets words that are not on show take no clicks, and still be reached by Tab", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    const off = css.match(/\.pin\[data-text\] \.step:not\(\[data-shown\]\) \.dock,\s*\.pin\[data-text\] \.step:not\(\[data-shown\]\) \.statement > span \{([^}]*)\}/)![1];
    expect(off.trim()).toBe("pointer-events: none;");
    const hidden = css.match(/\.pin\[data-text\] \.dock \{([^}]*)\}/)![1];
    expect(hidden).toContain("opacity: 0;");
    expect(hidden).not.toMatch(/visibility|display/);
  });

  // the film trails the scroll by up to a screen: sticky words had left their place, or lay on the next world, before it
  // took them away. Fixed, they all lie in the window, so a name that is not showing must not join a view transition
  it("holds the words to the screen, not to the scroll, once the film says which of them show", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    expect(css.match(/\.pin\[data-text\] \.dock \{([^}]*)\}/)![1]).toContain("position: fixed;");
    expect(css.match(/\.pin\[data-text\] \.step:not\(\[data-shown\]\) \.name > span:last-child \{([^}]*)\}/)![1]).toContain("view-transition-name: none !important;");
  });

  // the stage does not scroll under held words, so on a 320x568 phone the last fact ended below the screen for good
  it("lifts a project's opened facts by what they need to end on the screen, on the ground they stand on", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    const open = css.match(/\.card:has\(\.more\[open\]\) \{([^}]*translate[^}]*)\}/)![1];
    expect(open).toContain("translate: 0 min(0px, calc(100svh - var(--at) - 100% - var(--s-3)));");
    expect(open).toContain("background: var(--under, var(--world));");
    expect(css.match(/\.world > \.card \{\s*--at: [^;]*;\s*top: var\(--at\);/)).not.toBeNull(); // the lift starts from where the card is held
  });

  // from 740px of height they stood open, but there is only room from about 830: on most phones the last of them lay on
  // the laptop, on the next name and under the sound key
  it("folds the facts on every phone, whatever its height", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8").replace(/\s+/g, " ");
    expect(css).toContain("(aspect-ratio < 8/7) and (width >= 20rem) and (height >= 35rem) and (width < 37.5rem) { .more > summary { display: list-item;");
  });

  // Safari breaks at a <wbr> only where white space may wrap: PAPERWORK. stayed on one line there, cut off at both ends
  it("gives the last word two rows on a phone, letters and characters alike, in Safari too", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    const phone = css.slice(css.indexOf("display: inline;", css.indexOf(".statement wbr {")));
    const rule = (part: string) => phone.match(new RegExp(`\\.statement \\[${part}\\] \\{([^}]*)\\}`))![1];
    expect(rule("data-word")).toContain("white-space: normal;");
    expect(rule('data-block="fold"')).toContain("display: block;");
    expect(rule('data-block="small"')).toContain("display: none;");
  });

  it("draws the last word in characters that are no text of the page, a block for each layout", () => {
    const { container } = renderHome();
    const word = container.querySelector("#statement [data-word]")!;
    expect(word).toHaveTextContent(/^paperwork\.$/);
    const blocks = Array.from(word.querySelectorAll("[data-block]"));
    expect(blocks.map((block) => block.getAttribute("data-block"))).toEqual(["wide", "small", "fold"]);
    for (const block of blocks) {
      expect(block).toHaveAttribute("aria-hidden", "true");
      expect(new Set(Array.from(block.children, (row) => row.getAttribute("data-row")!.length)).size).toBe(1);
    }
  });

  it("lets About come up over the stage's last screen, in the pinned layouts only", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    expect(css.split("margin-bottom: -100svh;")).toHaveLength(2);
    expect(css.indexOf("margin-bottom: -100svh;")).toBeGreaterThan(css.indexOf("@media screen and (scripting: enabled)"));
  });
});

describe("Footer", () => {
  it("signs off with the name, the plain links to write and the esc key back, so no page ends in a dead end", () => {
    vi.mocked(usePathname).mockReturnValue("/projects/arus");
    render(<Footer />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("Say hello any time.");
    expect(footer).toHaveTextContent("Muhamad Fariz Warman");
    const links = within(footer).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["mailto:farizwarman@gmail.com", "https://github.com/frzwarman", "https://www.linkedin.com/in/frzwarman/", "/#top"]);
    expect(links[0]).toHaveAccessibleName("farizwarman@gmail.com");
  });

  it("keeps to the way back up on the home page, which has just given the ways to write", () => {
    render(<Footer />);
    const links = within(screen.getByRole("contentinfo")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/#top"]);
  });
});

describe("404", () => {
  it("has one h1 and one way back, the esc key", () => {
    render(<NotFound />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("Page not found");
    expect(screen.getByRole("link", { name: /back to the home page/ })).toHaveAttribute("href", "/");
  });
});

describe("the recruiter layer", () => {
  it("says the role and city on the first screen, and what each project is", async () => {
    const { LaptopHero } = await import("./LaptopHero");
    const { container } = render(<LaptopHero />);
    expect(container.querySelector("#top")).toHaveTextContent("Front-end engineer in Jakarta");
    expect(container.querySelector("#takar")).toHaveTextContent("Local-first restaurant system · built solo · React");
  });
  it("jumps to a project on its number key, but not while typing", async () => {
    const { LaptopHero } = await import("./LaptopHero");
    render(<LaptopHero />);
    fireEvent.keyDown(window, { key: "2" });
    await waitFor(() => expect(location.hash).toBe("#takar")); // jsdom follows a link on a later task
    const field = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "3" });
    await new Promise((done) => setTimeout(done));
    expect(location.hash).toBe("#takar");
    field.remove();
  });
  // setting the same hash twice does nothing, and a hash set by script leaves the bar's own link out of it
  it("presses the bar's own key for a number, so a second press jumps again", async () => {
    const { LaptopHero } = await import("./LaptopHero");
    render(<LaptopHero />);
    const click = vi.fn();
    document.querySelector('a[aria-keyshortcuts="4"]')!.addEventListener("click", click);
    fireEvent.keyDown(window, { key: "4" });
    fireEvent.keyDown(window, { key: "4" });
    expect(click).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(location.hash).toBe("#atlas"));
  });
});
