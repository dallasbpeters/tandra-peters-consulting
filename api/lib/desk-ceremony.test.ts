import { describe, expect, it } from "vitest";

import {
  handleCeremonyRequest,
  normalizeCeremonyInput,
  normalizePrintSettings,
  normalizeSections,
} from "./desk-ceremony";

describe(normalizeCeremonyInput, () => {
  it("fills defaults and clamps bad values", () => {
    const input = normalizeCeremonyInput({
      ceremonyDate: "June 12",
      status: "published",
      style: "pirate",
      targetMinutes: 900,
      title: "   ",
    });
    expect(input).toMatchObject({
      ceremonyDate: null,
      status: "draft",
      style: "modern",
      targetMinutes: 180,
      title: "Untitled ceremony",
    });
  });

  it("keeps a valid ISO date", () => {
    expect(
      normalizeCeremonyInput({ ceremonyDate: "2027-06-12" }).ceremonyDate
    ).toBe("2027-06-12");
  });
});

describe(normalizeSections, () => {
  it("drops junk, keeps body line breaks, and fixes duplicate ids", () => {
    const sections = normalizeSections([
      null,
      "text",
      {
        body: "Line one\n\nLine two",
        id: "a",
        minutes: 2.26,
        title: "Welcome",
      },
      { id: "a", minutes: -4, title: "" },
    ]);
    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatchObject({
      body: "Line one\n\nLine two",
      enabled: true,
      minutes: 2.5,
      type: "custom",
    });
    expect(sections[1]?.id).not.toBe("a");
    expect(sections[1]).toMatchObject({
      minutes: 0,
      title: "Untitled section",
    });
  });

  it("returns an empty list for a non-array", () => {
    expect(normalizeSections({})).toStrictEqual([]);
  });
});

describe(normalizePrintSettings, () => {
  it("defaults to a large-type script with cues", () => {
    expect(normalizePrintSettings(null)).toStrictEqual({
      fontSize: "large",
      layout: "script",
      paperSize: "letter",
      showCues: true,
      showTimings: false,
    });
  });
});

describe(handleCeremonyRequest, () => {
  it("reports a missing database instead of throwing", async () => {
    const result = await handleCeremonyRequest({
      body: {},
      createdBy: "test",
      databaseUrl: undefined,
      id: undefined,
      method: "GET",
      resource: undefined,
    });
    expect(result.status).toBe(500);
    expect(result.body.ok).toBeFalsy();
  });

  it("rejects a malformed id before querying", async () => {
    const result = await handleCeremonyRequest({
      body: {},
      createdBy: "test",
      databaseUrl: "postgres://unused",
      id: "not-a-uuid",
      method: "GET",
      resource: undefined,
    });
    expect(result.status).toBe(400);
  });
});
