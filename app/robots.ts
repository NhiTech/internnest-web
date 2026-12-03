import type { MetadataRoute } from "next";

export const dynamic = "force-static";

// Public pages can be indexed; signed-in and admin pages can't (they hold nothing useful for search anyway).
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin/", "/inbox", "/profile"] },
    sitemap: "https://internnest-web.pages.dev/sitemap.xml",
  };
}
