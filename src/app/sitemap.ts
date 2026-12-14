import type { MetadataRoute } from "next";
import { projects, siteUrl } from "@/config/portfolio";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl, changeFrequency: "monthly", priority: 1 },
    { url: `${siteUrl}/lab`, changeFrequency: "monthly", priority: 0.6 },
    ...projects.filter((project) => project.caseStudy).map(({ slug }) => ({
      url: `${siteUrl}/projects/${slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
