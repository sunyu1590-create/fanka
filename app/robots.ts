import type { MetadataRoute } from "next";
import { officialOrigin } from "@/lib/server/trust/links";

export default function robots(): MetadataRoute.Robots {
  const origin = officialOrigin();
  return {
    rules: [{ userAgent: "*", allow: ["/", "/apps", "/apps/", "/help/"], disallow: ["/api/", "/apps/developer", "/apps/acquisitions"] }],
    sitemap: `${origin}/sitemap.xml`,
  };
}
