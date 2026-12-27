import { describe, expect, it } from "vitest";

import { pickSiteOrigin } from "./site-url";

describe(pickSiteOrigin, () => {
  it("uses a real env origin everywhere", () => {
    expect(
      pickSiteOrigin("https://www.tandra.me/", "https://www.tandra.me")
    ).toBe("https://www.tandra.me");
    expect(
      pickSiteOrigin("https://www.tandra.me", "http://localhost:3001")
    ).toBe("https://www.tandra.me");
  });

  it("skips a loopback env origin on the live site", () => {
    expect(
      pickSiteOrigin("http://localhost:3001", "https://www.tandra.me")
    ).toBe("https://www.tandra.me");
    expect(
      pickSiteOrigin("http://127.0.0.1:3001", "https://tandra.vercel.app")
    ).toBe("https://tandra.vercel.app");
  });

  it("keeps a loopback env origin during local dev", () => {
    expect(
      pickSiteOrigin("http://localhost:3001", "http://localhost:3001")
    ).toBe("http://localhost:3001");
  });

  it("falls back to the page origin, then the default", () => {
    expect(pickSiteOrigin(undefined, "https://www.tandra.me")).toBe(
      "https://www.tandra.me"
    );
    expect(pickSiteOrigin("http://localhost:3001", null)).toBe(
      "https://www.tandra.me"
    );
    expect(pickSiteOrigin("", null)).toBe("https://www.tandra.me");
  });
});
