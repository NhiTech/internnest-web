import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE = "https://internnest-web.pages.dev";
// Public pages only. Listing pages load in the browser (?id=…), so they aren't listed here.
const PAGES = ["", "/guide", "/built", "/pricing", "/connect", "/list", "/signup", "/login", "/privacy", "/terms"];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((path) => ({
    url: `${SITE}${path}`,
    changeFrequency: path === "" ? "daily" : "monthly",
    priority: path === "" ? 1 : path === "/built" || path === "/pricing" ? 0.8 : 0.5,
  }));
}
