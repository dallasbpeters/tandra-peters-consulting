import { describe, expect, it } from "vitest";

import { DEFAULT_SITE_URL, isLocalOrigin, normalizeOrigin } from "./businessInfo.js";

describe("normalizeOrigin", () => {
  it("falls back to the production origin when the value is empty", () => {
    expect(normalizeOrigin()).toBe(DEFAULT_SITE_URL);
    expect(normalizeOrigin("  ")).toBe(DEFAULT_SITE_URL);
  });

  it("ignores localhost origins so they never reach canonicals or the sitemap", () => {
    expect(normalizeOrigin("http://localhost:3001")).toBe(DEFAULT_SITE_URL);
    expect(normalizeOrigin("http://localhost:3001/")).toBe(DEFAULT_SITE_URL);
    expect(normalizeOrigin("http://127.0.0.1:3001")).toBe(DEFAULT_SITE_URL);
    expect(normalizeOrigin("https://localhost")).toBe(DEFAULT_SITE_URL);
  });

  it("keeps a real origin and trims the trailing slash", () => {
    expect(normalizeOrigin("https://www.tandra.me/")).toBe("https://www.tandra.me");
    expect(normalizeOrigin("https://preview.tandra.me")).toBe("https://preview.tandra.me");
  });

  it("does not treat a host that merely starts with localhost as local", () => {
    expect(isLocalOrigin("https://localhost.example.com")).toBe(false);
    expect(isLocalOrigin("http://localhost:3001")).toBe(true);
  });
});
