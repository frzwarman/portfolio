import { render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotFound from "@/app/not-found";
import Home from "@/app/page";
import { Header } from "@/components/site/Header";
import { Banner } from "@/papers/Banner";
import { CashBook } from "@/papers/CashBook";
import { Envelope } from "@/papers/Envelope";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/") }));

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
    const nav = screen.getByRole("navigation");
    const hrefs = within(nav).getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(["/#work", "/lab", "/#about", "/#contact"]);
  });

  it("marks Work as current on the home page and on case studies, by a drawn underline", () => {
    const { unmount } = renderHome();
    const nav = screen.getByRole("navigation");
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

  it("shows one article per product, in order, with the earlier name on Takar", () => {
    const { container } = renderHome();
    const ids = Array.from(container.querySelectorAll("#work article")).map((article) => article.id);
    expect(ids).toEqual(["takar", "arus", "siteos", "pixy"]);
    const takar = container.querySelector<HTMLElement>("#takar")!;
    expect(within(takar).getByText("Earlier name: Meja")).toBeInTheDocument();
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

  it("shows the paper and three facts under each product", () => {
    const { container } = renderHome();
    for (const slug of ["takar", "arus", "siteos", "pixy"]) {
      const article = container.querySelector<HTMLElement>(`#${slug}`)!;
      expect(within(article).getByText("Paper:")).toBeInTheDocument();
      expect(within(article).getByRole("list", { name: /facts$/ }).children).toHaveLength(3);
    }
    expect(screen.queryByText("Replaces:")).not.toBeInTheDocument();
  });

  it("credits the archive honestly", () => {
    renderHome();
    const archive = screen.getByRole("list", { name: "Earlier work" });
    expect(archive).toHaveTextContent("3D Soda Can");
    expect(archive).toHaveTextContent(/follow-along/);
  });

  it("has four contact links and the about section", () => {
    const { container } = renderHome();
    const contact = container.querySelector<HTMLElement>("#contact")!;
    expect(within(contact).getAllByRole("link")).toHaveLength(4);
    expect(container.querySelector("#about")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Tools" })).toHaveTextContent("TypeScript");
    expect(container.querySelector("#top")).toBeInTheDocument();
  });

  it("sets out jobs and schools as register tables", () => {
    renderHome();
    const jobs = screen.getByRole("table", { name: "Work" });
    expect(within(jobs).getAllByRole("row")).toHaveLength(4);
    expect(jobs).toHaveTextContent("Front End Engineer, Pensieve");
    expect(jobs).toHaveTextContent("South Jakarta");
    expect(jobs).toHaveTextContent("Mar 2026 – Present");
    expect(screen.getByRole("table", { name: "Schools" })).toHaveTextContent("University of Al Azhar Indonesia");
  });

  it("marks every external link as leaving the site", () => {
    const { container } = renderHome();
    for (const link of Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'))) {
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

  it("shows the owner row as three fields: title, city and now", () => {
    const owner = hero().querySelector("dl")!;
    const fields = Array.from(owner.children).map((field) => [
      field.querySelector("dt")!.textContent,
      field.querySelector("dd")!.textContent,
    ]);
    expect(fields).toEqual([
      ["Title", "Front-end engineerweb & motion"],
      ["City", "JakartaIndonesia"],
      ["Now", "Front End EngineerPensieve"],
    ]);
  });

  it("indexes the four products in order, each a link to its turn naming its paper", () => {
    hero();
    const index = screen.getByRole("list", { name: "Four products, each with the paper it replaced" });
    const links = within(index).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/#takar", "/#arus", "/#siteos", "/#pixy"]);
    expect(links.map((link) => link.textContent)).toEqual([
      "01Takar, Kitchen order ticket",
      "02Arus, Family cash book",
      "03SiteOS, Shop banner and price list",
      "04Pixy, Photo-lab order envelope",
    ]);
  });

  it("lays the papers on the counter as decoration, hidden from assistive technology", () => {
    const top = hero();
    for (const text of ["Buku Kas", "Kopi Sudut", "Cuci Cetak"]) {
      expect(within(top).getByText(text).closest('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(top.querySelector('[data-slot="takar-chit"]')).toBeInTheDocument();
  });
});

describe("Papers", () => {
  it.each([
    ["cash book", CashBook],
    ["banner", Banner],
    ["envelope", Envelope],
  ])("hide the whole %s when decorative, and only then", (_, Paper) => {
    const { container, unmount } = render(<Paper decorative />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    unmount();
    const plain = render(<Paper />);
    expect(plain.container.querySelector("[aria-hidden='true']:not(svg)")).toBeNull();
  });
});

describe("404", () => {
  it("has one h1 and a link back to the work", () => {
    render(<NotFound />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("There is no table 404.");
    expect(screen.getByRole("link", { name: "See the work" })).toHaveAttribute("href", "/#work");
  });

  it("shows the blank form, serial 0404, as decoration", () => {
    const { container } = render(<NotFound />);
    const serial = within(container).getByText("0404");
    expect(serial.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
