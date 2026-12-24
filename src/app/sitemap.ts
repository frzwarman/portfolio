import type { MetadataRoute } from "next";
import { siteUrl, studies } from "@/config/portfolio";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl, changeFrequency: "monthly", priority: 1 },
    { url: `${siteUrl}/lab`, changeFrequency: "monthly", priority: 0.6 },
    ...studies.map(({ slug }) => ({
      url: `${siteUrl}/projects/${slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
