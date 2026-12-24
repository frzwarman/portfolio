import { describe, expect, it } from "vitest";
import { caseStudies } from "./case-studies";
import { archive, projects } from "./portfolio";

describe("project registry", () => {
  it("lists the five products in order with unique slugs", () => {
    const slugs = projects.map((project) => project.slug);
    expect(slugs).toEqual(["forma", "takar", "arus", "siteos", "pixy"]);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("has a case study and three facts for every product", () => {
    for (const project of projects) {
      expect(project.caseStudy).toBe(true);
      expect(project.facts).toHaveLength(3);
      expect(project.line.length).toBeGreaterThan(0);
    }
  });

  it("gives Forma's card only figures that its study has too", () => {
    const { lead, facts } = projects.find(({ slug }) => slug === "forma")!;
    const { opening, overview, results } = caseStudies.find(({ slug }) => slug === "forma")!;
    const figures = (...texts: string[]) => texts.join(" ").match(/\d[\d:,]*\d/g)!;
    expect(lead).toBe(opening);
    expect(figures(overview, ...results)).toEqual(expect.arrayContaining(figures(lead!, ...facts)));
  });

  it("matches case studies to projects flagged caseStudy, both ways", () => {
    const studySlugs = caseStudies.map((study) => study.slug).sort();
    const flagged = projects.filter((project) => project.caseStudy).map((project) => project.slug).sort();
    expect(studySlugs).toEqual(flagged);
  });

  it("uses https for every outgoing project and archive link", () => {
    const links = [...projects, ...archive].flatMap((entry) => [entry.href, entry.repository]).filter((link) => link !== undefined);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toMatch(/^https:\/\//);
  });

  it("keeps four archive entries that are not products", () => {
    expect(archive).toHaveLength(4);
    const slugs = new Set(projects.map((project) => project.slug));
    for (const entry of archive) expect(slugs.has(entry.name.toLowerCase())).toBe(false);
  });

  it("records Meja as the earlier name of Takar", () => {
    expect(projects.find((project) => project.slug === "takar")?.formerly).toBe("Meja");
  });
});
