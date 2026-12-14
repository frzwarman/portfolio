import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotFound from "@/app/not-found";
import Home from "@/app/page";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";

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
  it("shows one article per product, in order, without a meta line", () => {
    const { container } = renderHome();
    const ids = Array.from(container.querySelectorAll("#work article")).map((article) => article.id);
    expect(ids).toEqual(["takar", "arus", "siteos", "pixy"]);
    const takar = container.querySelector<HTMLElement>("#takar")!;
    expect(takar).not.toHaveTextContent("Earlier name");
    expect(takar).not.toHaveTextContent("Local-first restaurant system");
  });

  it("names each card's product for the view transition into its case study", () => {
    const { container } = renderHome();
    for (const slug of ["takar", "arus", "siteos", "pixy"]) {
      const name = container.querySelector<HTMLElement>(`#${slug}-name > span:last-child`)!;
      expect(name.style.getPropertyValue("view-transition-name")).toBe(`name-${slug}`);
    }
  });

  it("opens each article on a numbered heading row named by the product", () => {
    const { container } = renderHome();
    const headings = Array.from(container.querySelectorAll<HTMLElement>("#work article h3"));
    expect(headings.map((heading) => heading.textContent)).toEqual(["01 · Takar", "02 · Arus", "03 · SiteOS", "04 · Pixy"]);
    expect(screen.getByRole("article", { name: "Takar" })).toBeInTheDocument();
  });

  it("keeps the old anchors /#projects and /#project-meja landing on the new places", () => {
    const { container } = renderHome();
    expect(container.querySelector("#work #projects")).toBeInTheDocument();
    expect(container.querySelector("#takar #project-meja")).toBeInTheDocument();
    expect(container.querySelector("#arus #project-arus")).toBeInTheDocument();
    expect(container.querySelector("#siteos #project-siteos")).toBeInTheDocument();
    expect(container.querySelector("#pixy #project-pixy")).toBeInTheDocument();
  });

  it("links to four case studies and four live demos that open safely", () => {
    renderHome();
    const caseStudies = screen.getAllByRole("link", { name: "Read the case study" });
    expect(caseStudies.map((link) => link.getAttribute("href"))).toEqual(
      ["takar", "arus", "siteos", "pixy"].map((slug) => `/projects/${slug}`),
    );
    for (const name of ["Takar", "Arus", "SiteOS", "Pixy"]) {
      const demo = screen.getByRole("link", { name: `Open the live demo of ${name} (opens in a new tab)` });
      expect(demo.getAttribute("rel")).toContain("noreferrer");
      expect(screen.getByRole("link", { name: `View the source of ${name} (opens in a new tab)` })).toBeInTheDocument();
    }
  });

  it("gives every external link a unique name", () => {
    const { container } = renderHome();
    const names = Array.from(container.querySelectorAll('a[href^="http"]')).map((link) => link.textContent);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps each link's short phone label inside its full name, and keeps the facts out of the hero", () => {
    const { container } = renderHome();
    for (const slug of ["takar", "arus", "siteos", "pixy"]) {
      const article = container.querySelector<HTMLElement>(`#${slug}`)!;
      expect(article.querySelector("details")).toBeNull();
      // the words a phone shows (everything outside the hidden spans) are part of the accessible name (WCAG 2.5.3)
      const links = Array.from(article.querySelectorAll("p > a")).slice(0, 3);
      expect(links).toHaveLength(3);
      for (const link of links) {
        const shown = Array.from(link.firstElementChild!.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent)
          .join("");
        expect(["case study", "demo", "source"]).toContain(shown);
        expect(link.textContent!.toLowerCase()).toContain(shown);
      }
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

  it("closes on the contact: one Email me button, the address as text, then WhatsApp, LinkedIn and GitHub as tiles", () => {
    const { container } = renderHome();
    const contact = container.querySelector<HTMLElement>("#contact")!;
    const links = within(contact).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href")!.split(/[:/]+/)[1])).toEqual(["farizwarman@gmail.com", "farizwarman@gmail.com", "wa.me", "www.linkedin.com", "github.com"]);
    expect(links[0]).toHaveAccessibleName("Email me");
    // the link's visible words are its name (WCAG 2.5.3); the mailto has no external arrow
    expect(links[1]).toHaveAccessibleName("farizwarman@gmail.com");
    expect(links[1].querySelector("svg")).toBeNull();
    // each tile shows the real handle from the config, not an invented one
    expect(links[3]).toHaveTextContent("linkedin.com/in/frzwarman");
    expect(links[4]).toHaveTextContent("github.com/frzwarman");
    // the product-name credits are decoration; the only hidden things are it and the drawings
    for (const hidden of Array.from(contact.querySelectorAll("[aria-hidden='true']:not(svg)"))) {
      expect(hidden.querySelector("a, button")).toBeNull();
    }
  });

  it("says what the owner can help with, each line tied to a product in the config", () => {
    const { container } = renderHome();
    const contact = container.querySelector<HTMLElement>("#contact")!;
    const list = within(contact).getByRole("heading", { name: "What I can help with" }).nextElementSibling as HTMLElement;
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(list).toHaveTextContent("sole developer");
    for (const name of ["Takar", "Arus", "SiteOS", "Pixy"]) expect(list).toHaveTextContent(name);
    expect(contact).not.toHaveTextContent(/rate|per hour|replies within|available from/i);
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
    expect(tiles).toHaveLength(2);
    expect(within(tiles[0]).getByRole("heading", { level: 3 })).toHaveTextContent("3D Soda Can");
    expect(within(tiles[0]).getByRole("link", { name: /^Visit 3D Soda Can/ })).toBeInTheDocument();
    expect(within(tiles[1]).getByRole("link", { name: /^View the source of Pokédex/ })).toBeInTheDocument();
  });

  it("has the about section with the tools", () => {
    const { container } = renderHome();
    expect(container.querySelector("#about")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Tools" })).toHaveTextContent("TypeScript");
    expect(container.querySelector("#top")).toBeInTheDocument();
  });

  // the audit folded the jobs and schools tables into one compact record (J1, S3)
  it("sets out jobs and schools as one record", () => {
    renderHome();
    const record = screen.getByRole("list", { name: "Work and study" });
    expect(within(record).getAllByRole("listitem")).toHaveLength(5);
    expect(record).toHaveTextContent("Front End Engineer, Pensieve");
    expect(record).toHaveTextContent("South Jakarta");
    expect(record).toHaveTextContent("Mar 2026 – Present");
    expect(record).toHaveTextContent("University of Al Azhar Indonesia");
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

  it("says it in one line, cues the scroll, and keeps the first screen to the statement", () => {
    const top = hero();
    expect(within(top).getByText("Four products, built alone.")).toBeInTheDocument();
    expect(within(top).getByText("Scroll to open it")).toBeInTheDocument();
    expect(top.querySelector("dl")).toBeNull();
  });
});

describe("Laptop hero", () => {
  it("puts the home page on the dark cabin ground", () => {
    renderHome();
    expect(document.getElementById("main")).toHaveAttribute("data-ground", "cabin");
  });

  it("pins a stage that holds the laptop over a decorative dot field, whose poster is decorative and loads first", () => {
    const { container } = renderHome();
    const pin = container.querySelector<HTMLElement>("[data-laptop-pin]")!;
    const stageBox = pin.firstElementChild!;
    // the cursor's dot field (decorative, hidden until it runs) sits behind the laptop
    expect(stageBox.children).toHaveLength(2);
    expect(stageBox.firstElementChild).toHaveAttribute("aria-hidden", "true");
    const stage = stageBox.lastElementChild!;
    expect(stage).toHaveAttribute("data-laptop-stage");
    const poster = stage.querySelector("img")!;
    expect(poster).toHaveAttribute("alt", "");
    expect(poster).toHaveAttribute("src", "/laptop/wide/shut.webp");
    expect(poster).toHaveAttribute("fetchpriority", "high");
    expect(poster).not.toHaveAttribute("loading");
    expect(stage.querySelector("source")).toHaveAttribute("srcset", "/laptop/tall/shut.webp");
    // the Touch Bar indexes the four products in order
    expect(within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link").slice(1, 5).map((a) => a.getAttribute("href"))).toEqual(["/#takar", "/#arus", "/#siteos", "/#pixy"]);
  });

  it("lays the text out as steps over the stage, in the order of the show", () => {
    const { container } = renderHome();
    const pin = container.querySelector<HTMLElement>("[data-laptop-pin]")!;
    const steps = Array.from(pin.querySelectorAll<HTMLElement>("[data-step]"));
    expect(steps.map((step) => step.dataset.step)).toEqual(["intro", "work", "takar", "arus", "siteos", "pixy", "outro"]);
    // every step but the last is as long as its share of the show
    expect(steps.map((step) => step.style.getPropertyValue("--span"))).toEqual(["0.285", "0.06", "0.13", "0.13", "0.13", "0.1475", "0.1175"]);
  });

  // the outro used to dock centred across the top of the stage, where the shutting lid came back up under its links
  it("docks the closing text like every card: in the column on a wide stage, under the laptop on a tall one", () => {
    const css = readFileSync(path.join(__dirname, "LaptopHero.module.css"), "utf8");
    const outro = Array.from(css.matchAll(/\.dock\.outro \{([^}]*)\}/g), (m) => m[1]).join(" ");
    expect(outro).not.toMatch(/translate|margin-inline: auto|text-align: center/);
    // on a wide stage Work keeps to the column's foot, clear of the scattered base, and above the Touch Bar
    const work = css.match(/--laptop-layout: wide;[\s\S]*?\.dock\.work \{([^}]*)\}/)![1];
    expect(work).toContain("width: min(var(--laptop-col), var(--laptop-work-w));");
    expect(work).toContain("calc(100svh - var(--dock) - var(--laptop-bar) - var(--laptop-bar-gap) * 2 - 100%)");
    // the closing step holds its text as long as the text is tall, per layout
    expect(css).toContain("--laptop-outro-h: var(--laptop-outro-h-wide);");
    expect(css).toContain("--laptop-outro-h: var(--laptop-outro-h-tall);");
  });

  it("makes the steps themselves the anchors, so /#top, /#work and /#takar land on docked text", () => {
    const { container } = renderHome();
    expect(container.querySelector("#top")).toHaveAttribute("data-step", "intro");
    expect(container.querySelector("#work [data-step='work'] #work-heading")).toHaveTextContent("Work");
    for (const slug of ["takar", "arus", "siteos", "pixy"]) {
      expect(container.querySelector(`#${slug}`)).toHaveAttribute("data-step", slug);
    }
  });

  it("gives each product a still of its window for the calm layout, decorative and lazy", () => {
    const { container } = renderHome();
    for (const slug of ["takar", "arus", "siteos", "pixy"]) {
      const still = container.querySelector<HTMLElement>(`#${slug} img`)!;
      expect(still).toHaveAttribute("src", `/laptop/wide/${slug}.webp`);
      expect(still).toHaveAttribute("alt", "");
      expect(still).toHaveAttribute("loading", "lazy");
      expect(still).toHaveAttribute("width", "1440");
      expect(container.querySelector(`#${slug} source`)).toHaveAttribute("srcset", `/laptop/tall/${slug}.webp`);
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
    expect(within(about).getByText("The rest of the desk, modelled in Blender.")).toBeInTheDocument();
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
});

describe("Footer", () => {
  it("carries the email and the other channels on every page", () => {
    render(<Footer />);
    const list = screen.getByRole("list", { name: "Contact" });
    expect(within(list).getAllByRole("link").map((link) => link.getAttribute("href")!.split(/[:/]+/)[1])).toEqual(["farizwarman@gmail.com", "wa.me", "www.linkedin.com", "github.com"]);
    expect(screen.getByRole("contentinfo")).not.toHaveTextContent("front-end engineer in Jakarta");
    expect(screen.getByRole("link", { name: "Email me" })).toHaveAttribute("href", "mailto:farizwarman@gmail.com");
  });
});

describe("404", () => {
  it("has one h1 and a link back to the work", () => {
    render(<NotFound />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("This is not the page you are looking for.");
    expect(screen.getByRole("link", { name: "See the work" })).toHaveAttribute("href", "/#work");
  });

  it("keeps the planet drawing out of the accessibility tree", () => {
    const { container } = render(<NotFound />);
    expect(container.querySelector("main > svg")).toHaveAttribute("aria-hidden", "true");
  });
});
