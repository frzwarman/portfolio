import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ProjectPage, { generateMetadata, generateStaticParams } from "@/app/projects/[slug]/page";
import ProjectNotFound from "@/app/projects/[slug]/not-found";
import sitemap from "@/app/sitemap";
import { Header } from "@/components/site/Header";
import { caseStudies } from "@/config/case-studies";
import { projects, siteUrl } from "@/config/portfolio";

vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  usePathname: () => "/projects/takar",
}));

const sectionIds = ["overview", "problem", "constraints", "architecture", "hard-problem", "decisions", "failure-states", "performance", "result"];

describe.each(projects.map((project) => [project.slug, project] as const))("case study %s", (slug, project) => {
  it("renders one h1 with the product name and the nine sections", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toBe(project.name);
    const study = caseStudies.find((item) => item.slug === slug)!;
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Overview",
      "The problem",
      "Constraints",
      "Architecture",
      study.hardProblem.title,
      "Engineering decisions",
      "Failure states",
      "Performance",
      "What this enables",
    ]);
    for (const id of sectionIds) expect(container.querySelector(`main section#${id}`)).toBeInTheDocument();
  });

  it("links at least three sources inside the product repository", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const sources = Array.from(container.querySelectorAll<HTMLAnchorElement>(".case-sources a"));
    expect(sources.length).toBeGreaterThanOrEqual(3);
    for (const link of sources) expect(link.getAttribute("href")!.startsWith(`${project.repository}/`)).toBe(true);
  });

  it("marks every external link as leaving the site", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const external = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'));
    expect(external.length).toBeGreaterThan(0);
    for (const link of external) {
      expect(link.getAttribute("rel")).toContain("noreferrer");
      expect(link).toHaveAccessibleName(expect.stringContaining("(opens in a new tab)"));
    }
  });
});

describe("Takar case study", () => {
  it("renders the earlier name and the way back inside main", () => {
    const { container } = render(<><Header /><ProjectPage params={{ slug: "takar" }} /></>);
    expect(screen.getByText("Earlier name: Meja")).toBeInTheDocument();
    expect(container.querySelector("main#main")).toBeInTheDocument();
    const closing = screen.getByRole("navigation", { name: "Case study" });
    expect(closing.closest("main")).not.toBeNull();
    expect(within(closing).getByRole("link", { name: "Back to top" })).toHaveAttribute("href", "#case-title");
    expect(screen.getAllByRole("link", { name: "Work" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Work" })).toHaveAttribute("href", "/#work");
    expect(screen.getByRole("link", { name: "Back to Takar on the home page" })).toHaveAttribute("href", "/#takar");
    expect(screen.getByText("Case study / Takar")).toBeInTheDocument();
    expect(screen.queryByText(/landmark|city/i)).not.toBeInTheDocument();
  });

  it("keeps architecture stages in reading order behind native disclosures", async () => {
    const user = userEvent.setup();
    render(<ProjectPage params={{ slug: "takar" }} />);
    const flow = screen.getByRole("list", { name: "From a tap on the till to the server ledger flow" });
    expect(flow.children).toHaveLength(7);
    expect(within(flow.children[0] as HTMLElement).getByText("Screens read the device")).toBeInTheDocument();
    const stage = screen.getByText("Record and outbox commit together");
    expect(stage.closest("details")).not.toHaveAttribute("open");
    await user.click(stage);
    expect(stage.closest("details")).toHaveAttribute("open");
  });

  it("points every section-index link at an existing target", () => {
    const { container } = render(<ProjectPage params={{ slug: "takar" }} />);
    const index = screen.getByRole("navigation", { name: "Case study sections" });
    for (const link of within(index).getAllByRole("link")) {
      expect(container.querySelector(link.getAttribute("href")!)).toBeInTheDocument();
    }
  });

  it("publishes the four products in order", () => {
    expect(generateStaticParams()).toEqual([{ slug: "takar" }, { slug: "arus" }, { slug: "siteos" }, { slug: "pixy" }]);
  });

  it("titles the page with the product name and type, no dash", () => {
    expect(generateMetadata({ params: { slug: "takar" } }).title).toBe("Takar: Local-first restaurant system");
  });

  it.each(["meja", "unknown-project", "constructor"])("returns not-found for unpublished slug %s", (slug) => {
    expect(() => ProjectPage({ params: { slug } })).toThrow("NEXT_NOT_FOUND");
    expect(generateMetadata({ params: { slug } }).robots).toEqual({ index: false });
  });

  it("offers a way back to work from a missing project", () => {
    render(<ProjectNotFound />);
    expect(screen.getByRole("heading", { level: 1, name: "That page isn't here." })).toBeInTheDocument();
    expect(screen.getByText("Pick a product from the home page.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to work" })).toHaveAttribute("href", "/#work");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("sets the canonical URL and lists the four case studies, not Meja, in the sitemap", () => {
    expect(generateMetadata({ params: { slug: "takar" } }).alternates?.canonical).toBe(`${siteUrl}/projects/takar`);
    const urls = sitemap().map(({ url }) => url);
    expect(urls).toEqual([siteUrl, `${siteUrl}/lab`, ...["takar", "arus", "siteos", "pixy"].map((slug) => `${siteUrl}/projects/${slug}`)]);
    expect(urls).not.toContain(`${siteUrl}/projects/meja`);
  });
});
