import { describe, expect, it } from "vitest";

import {
  buildLocalBusinessSchema,
  buildPersonSchema,
  DEFAULT_SITE_URL,
  isLoopbackOrigin,
  normalizeOrigin,
} from "./businessInfo";

const LOOPBACK_ORIGINS = [
  "http://localhost:3001",
  "http://localhost",
  "https://localhost:8443/",
  "http://LOCALHOST:3001",
  "http://127.0.0.1:3001",
  "http://0.0.0.0:3001",
  "http://[::1]:3001",
  "http://app.localhost:5173",
];

describe(isLoopbackOrigin, () => {
  it.each(LOOPBACK_ORIGINS)("flags %s as loopback", (value) => {
    expect(isLoopbackOrigin(value)).toBeTruthy();
  });

  it.each([
    "https://www.tandra.me",
    "https://tandra-preview.vercel.app",
    // A host that only starts with "localhost" is a real site.
    "https://localhost.example.com",
    "",
    undefined,
    "not a url",
  ])("does not flag %s", (value) => {
    expect(isLoopbackOrigin(value)).toBeFalsy();
  });
});

describe(normalizeOrigin, () => {
  it.each(LOOPBACK_ORIGINS)("falls back to the default for %s", (value) => {
    expect(normalizeOrigin(value)).toBe(DEFAULT_SITE_URL);
  });

  it("falls back to the default for empty, missing, or invalid values", () => {
    expect(normalizeOrigin()).toBe(DEFAULT_SITE_URL);
    expect(normalizeOrigin("   ")).toBe(DEFAULT_SITE_URL);
    expect(normalizeOrigin("www.tandra.me")).toBe(DEFAULT_SITE_URL);
    expect(normalizeOrigin("ftp://www.tandra.me")).toBe(DEFAULT_SITE_URL);
  });

  it("keeps a real origin and strips the trailing slash", () => {
    expect(normalizeOrigin(" https://www.tandra.me/ ")).toBe(
      "https://www.tandra.me"
    );
    expect(normalizeOrigin("https://tandra-preview.vercel.app")).toBe(
      "https://tandra-preview.vercel.app"
    );
  });
});

describe("JSON-LD builders", () => {
  it("never emit a loopback @id or url", () => {
    const business = buildLocalBusinessSchema("http://localhost:3001");
    const person = buildPersonSchema("http://localhost:3001");

    expect(business["@id"]).toBe(`${DEFAULT_SITE_URL}/#business`);
    expect(business.url).toBe(DEFAULT_SITE_URL);
    expect(person["@id"]).toBe(`${DEFAULT_SITE_URL}/#tandra-peters`);
    expect(person.url).toBe(DEFAULT_SITE_URL);
  });
});
