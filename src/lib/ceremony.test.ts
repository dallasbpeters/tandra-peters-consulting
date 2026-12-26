import { describe, expect, it } from "vitest";

import {
  buildTemplateSections,
  createSection,
  fillPlaceholders,
  formatMinutes,
  missingPlaceholders,
  moveItem,
  splitPlaceholders,
  startOffsets,
  totalMinutes,
  unfinishedNotes,
  unknownPlaceholders,
} from "./ceremony";

const details = {
  ceremonyDate: "2027-06-12",
  officiant: "Tandra Peters",
  partnerOne: "Sam",
  partnerTwo: "Riley",
  venue: "The Orchard",
};

describe(fillPlaceholders, () => {
  it("swaps known placeholders for ceremony details", () => {
    expect(
      fillPlaceholders(
        "{{partnerOne}} and {{ partnerTwo }} at {{venue}}",
        details
      )
    ).toBe("Sam and Riley at The Orchard");
  });

  it("writes the date out in words", () => {
    expect(fillPlaceholders("{{date}}", details)).toBe(
      "Saturday, June 12, 2027"
    );
  });

  it("leaves blank or unknown placeholders in place", () => {
    expect(
      fillPlaceholders("{{venue}} {{mystery}}", { ...details, venue: " " })
    ).toBe("{{venue}} {{mystery}}");
  });
});

describe(missingPlaceholders, () => {
  it("lists details still needed by enabled sections only", () => {
    const sections = [
      createSection("custom", { body: "Welcome to {{venue}} {{pet}}" }),
      createSection("custom", { body: "{{officiant}}", enabled: false }),
    ];
    const blank = { ...details, officiant: "", venue: "" };
    expect(missingPlaceholders(sections, blank)).toStrictEqual(["venue"]);
    expect(unknownPlaceholders(sections, blank)).toStrictEqual(["pet"]);
  });
});

describe("timing", () => {
  const sections = [
    createSection("custom", { minutes: 2 }),
    createSection("custom", { enabled: false, minutes: 5 }),
    createSection("custom", { minutes: 1.5 }),
  ];

  it("totals only the sections that are in the script", () => {
    expect(totalMinutes(sections)).toBe(3.5);
  });

  it("gives each enabled section its running start time", () => {
    const offsets = startOffsets(sections);
    expect(offsets.get(sections[0]?.id ?? "")).toBe(0);
    expect(offsets.has(sections[1]?.id ?? "")).toBeFalsy();
    expect(offsets.get(sections[2]?.id ?? "")).toBe(2);
  });

  it("formats minutes for people", () => {
    expect(formatMinutes(0.5)).toBe("30 sec");
    expect(formatMinutes(3.5)).toBe("3½ min");
    expect(formatMinutes(12)).toBe("12 min");
  });
});

describe("templates", () => {
  it("gives every section a unique id", () => {
    const sections = buildTemplateSections("interfaith");
    expect(new Set(sections.map((section) => section.id)).size).toBe(
      sections.length
    );
  });

  it("uses repeat-after-me vows for the traditional template", () => {
    const vows = buildTemplateSections("traditional").find(
      (section) => section.type === "vows"
    );
    expect(vows?.body).toContain("to have and to hold");
  });

  it("falls back to a custom section for an unknown type", () => {
    expect(createSection("nope").type).toBe("custom");
  });
});

describe(moveItem, () => {
  it("moves an item and ignores moves past the ends", () => {
    expect(moveItem(["a", "b", "c"], 0, 1)).toStrictEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b"], 0, -1)).toStrictEqual(["a", "b"]);
  });
});

describe(unfinishedNotes, () => {
  it("names enabled sections that still hold bracket notes", () => {
    const sections = [
      createSection("custom", { body: "[Vows]", title: "Vows" }),
      createSection("custom", { body: "[skip]", enabled: false, title: "Off" }),
      createSection("custom", { body: "Done.", title: "Welcome" }),
    ];
    expect(unfinishedNotes(sections)).toStrictEqual(["Vows"]);
  });
});

describe(splitPlaceholders, () => {
  it("marks each placeholder filled, missing, or unknown and keeps the text", () => {
    const text = "Hi {{partnerOne}} at {{venue}} {{pet}}!";
    const parts = splitPlaceholders(text, { ...details, venue: " " });
    expect(parts.map((part) => part.raw).join("")).toBe(text);
    expect(
      parts.filter((part) => part.status).map((part) => [part.key, part.status])
    ).toStrictEqual([
      ["partnerOne", "filled"],
      ["venue", "missing"],
      ["pet", "unknown"],
    ]);
    expect(parts.find((part) => part.key === "partnerOne")?.value).toBe("Sam");
  });
});
