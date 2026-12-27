import { describe, expect, it, vi } from "vitest";

import { generateSitemapXml } from "./sitemapService";

// Partial client stub; the typed `import()` form would demand a full SanityClient.
// oxlint-disable-next-line vitest/prefer-import-in-mock
vi.mock("@sanity/client", () => ({
  createClient: () => ({
    fetch: () =>
      Promise.resolve([
        { _updatedAt: "2026-06-01T00:00:00Z", slug: "hail-damage-basics" },
      ]),
  }),
}));

const LOC_RE = /<loc>([^<]+)<\/loc>/g;

const locs = (xml: string): string[] =>
  [...xml.matchAll(LOC_RE)].map((match) => match[1]);

describe(generateSitemapXml, () => {
  it("uses the production origin when VITE_SITE_URL is loopback", async () => {
    const xml = await generateSitemapXml("http://localhost:3001");
    const urls = locs(xml);

    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url.startsWith("https://www.tandra.me/")).toBeTruthy();
    }
    expect(urls).toContain("https://www.tandra.me/insurance-faqs");
    expect(urls).toContain("https://www.tandra.me/articles/hail-damage-basics");
  });

  it("uses a real configured origin", async () => {
    const xml = await generateSitemapXml("https://preview.tandra.me/");

    expect(locs(xml)[0]).toBe("https://preview.tandra.me/");
  });
});
