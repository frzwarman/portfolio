import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ProjectPage, { generateMetadata, generateStaticParams } from "@/app/projects/[slug]/page";
import ProjectNotFound from "@/app/projects/[slug]/not-found";
import NotFound, { metadata as notFoundMetadata } from "@/app/not-found";
import sitemap from "@/app/sitemap";
import { Header } from "@/components/site/Header";
import { caseStudies } from "@/config/case-studies";
import { contacts, projects, siteUrl } from "@/config/portfolio";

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

  it("ends on the next study, in its own face, and an email link", () => {
    render(<ProjectPage params={{ slug }} />);
    const next = projects[(projects.indexOf(project) + 1) % projects.length];
    const ending = screen.getByRole("navigation", { name: "Case study" });
    const nextLink = within(ending).getByRole("link", { name: `Next case study ${next.name}` });
    expect(nextLink).toHaveAttribute("href", `/projects/${next.slug}`);
    expect(nextLink.style.getPropertyValue("--case-face")).toBe(`var(--f-${next.slug})`);
    const mail = contacts.find((contact) => contact.href.startsWith("mailto:"))!.href;
    expect(within(ending).getByRole("link", { name: /^Email me / })).toHaveAttribute("href", mail);
  });

  it("sets the name in the product's face, shares its transition name, and shows the product above the fold", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    expect((container.querySelector(".case-study") as HTMLElement).style.getPropertyValue("--case-face")).toBe(`var(--f-${slug})`);
    expect(screen.getByRole("heading", { level: 1 }).style.getPropertyValue("view-transition-name")).toBe(`name-${slug}`);
    expect(container.querySelector(".case-hero img")).toBeInTheDocument();
  });

  it("states known limits in the first person, beside the architecture, with no git forensics", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const limits = screen.getByRole("note", { name: "Known limits" });
    expect(limits.closest("section")).toHaveAttribute("id", "architecture");
    expect(limits.querySelector("p")!.textContent).toMatch(/\b(I|My)\b/);
    expect(container.textContent).not.toMatch(/co-author|commits|nothing in it shows/i);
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

describe("404", () => {
  it("is titled and leads back to the laptop", () => {
    expect(notFoundMetadata.title).toBe("Page not found");
    render(<NotFound />);
    expect(screen.getByRole("link", { name: "Back to the laptop" })).toHaveAttribute("href", "/");
    expect(screen.getByText(/Everything that exists is on the machine\./)).toBeInTheDocument();
  });
});

describe("Takar case study", () => {
  it("renders the earlier name and the way back inside main", () => {
    const { container } = render(<><Header /><ProjectPage params={{ slug: "takar" }} /></>);
    expect(screen.getByText("Earlier name: Meja")).toBeInTheDocument();
    expect(container.querySelector("main#main")).toBeInTheDocument();
    const closing = screen.getByRole("navigation", { name: "Case study" });
    expect(closing.closest("main")).not.toBeNull();
    expect(within(closing).getByRole("link", { name: "Next case study Arus" })).toHaveAttribute("href", "/projects/arus");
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

  it("plays the kitchen recording in the hard-problem section", () => {
    const { container } = render(<ProjectPage params={{ slug: "takar" }} />);
    const video = container.querySelector("#hard-problem video")!;
    expect(video).toHaveAttribute("poster", "/media/takar/station.jpg");
    expect(video).not.toHaveAttribute("autoplay");
    expect((video as HTMLVideoElement).muted).toBe(true);
  });

  it("labels each section-index link as its heading reads", () => {
    render(<ProjectPage params={{ slug: "takar" }} />);
    const index = screen.getByRole("navigation", { name: "Case study sections" });
    expect(within(index).getByRole("link", { name: "What this enables" })).toHaveAttribute("href", "#result");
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
