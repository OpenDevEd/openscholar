import type { MetadataRoute } from "next";
import { isLiveSite, PAPER_SITEMAP_YEARS, SITE_URL } from "@/lib/seo/page-metadata";
import { AI_SEARCH_CRAWL_DELAY, AI_SEARCH_CRAWLERS, TRAINING_CRAWLERS } from "@/lib/seo/training-crawlers";

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!(await isLiveSite())) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: [
      { userAgent: TRAINING_CRAWLERS, disallow: "/" },
      // Search results are noindex already; crawling them only spends searches on our index.
      // A crawler follows the group that names it and no other, so the AI search crawlers' group repeats the rule.
      { userAgent: AI_SEARCH_CRAWLERS, allow: "/", disallow: "/results", crawlDelay: AI_SEARCH_CRAWL_DELAY },
      { userAgent: "*", allow: "/", disallow: "/results" },
    ],
    sitemap: [`${SITE_URL}/sitemap.xml`, ...PAPER_SITEMAP_YEARS.map((_, id) => `${SITE_URL}/papers/sitemap/${id}.xml`)],
  };
}
