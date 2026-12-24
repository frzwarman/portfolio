import { describe, expect, it } from "vitest";
import { caseStudies } from "./case-studies";
import { archive, earlier, projects, studies } from "./portfolio";

describe("project registry", () => {
  it("shows four projects, Atlas the last of them, and keeps two more products in Earlier work", () => {
    expect(projects.map((project) => project.slug)).toEqual(["forma", "takar", "arus", "atlas"]);
    expect(earlier.map((project) => project.slug)).toEqual(["siteos", "pixy"]);
  });

  it("has a line and three facts for every one of them", () => {
    for (const project of [...projects, ...earlier]) {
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

  it("has a case study for five of them, all but Atlas, and for nothing else", () => {
    expect(studies.map((project) => project.slug)).toEqual(["forma", "takar", "arus", "siteos", "pixy"]);
    expect(caseStudies.map((study) => study.slug)).toEqual(studies.map((project) => project.slug));
  });

  it("uses https for every outgoing project and archive link", () => {
    const credits = projects.flatMap((project) => project.credit ?? []).map((part) => (typeof part === "string" ? undefined : part.href));
    const links = [...projects, ...earlier, ...archive].flatMap((entry) => [entry.href, entry.repository]).concat(credits).filter((link) => link !== undefined);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toMatch(/^https:\/\//);
  });

  it("opens Earlier work on the two products kept there, and four entries that are not products follow", () => {
    expect(archive.map((entry) => entry.slug)).toEqual([...earlier.map((project) => project.slug), ...Array(4).fill(undefined)]);
    const names = [...projects, ...earlier].map((project) => project.name);
    for (const entry of archive) expect(names.includes(entry.name)).toBe(entry.slug !== undefined);
  });

  it("records Meja as the earlier name of Takar", () => {
    expect(projects.find((project) => project.slug === "takar")?.formerly).toBe("Meja");
  });
});
