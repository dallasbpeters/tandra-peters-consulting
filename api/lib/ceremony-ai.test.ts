import { describe, expect, it } from "vitest";

import {
  buildDraftPrompt,
  cleanDraft,
  keepLastCopy,
  restorePlaceholders,
} from "./ceremony-ai";
import { normalizeCeremonyInput } from "./desk-ceremony";

const ceremony = normalizeCeremonyInput({
  partnerOne: "Sam",
  partnerTwo: "Riley",
  sections: [
    {
      body: "Welcome, y'all.",
      id: "a",
      minutes: 2,
      title: "Welcome",
      type: "introduction",
    },
    {
      body: "",
      id: "b",
      minutes: 3,
      speaker: "Couple",
      title: "Vows",
      type: "vows",
    },
  ],
  style: "modern",
});

describe(buildDraftPrompt, () => {
  it("frames the section, word budget, style and placeholders", () => {
    const prompt = buildDraftPrompt({
      ceremony,
      field: "body",
      instruction: "Keep it short",
      sectionId: "b",
    });
    const expected = [
      "Vows (Couple, 3 min)  ← this part",
      "about 390 words",
      "Do not mention God",
      "Partner one: Sam (write {{partnerOne}})",
      "Venue: not filled in yet",
      "Welcome, y'all.",
      "Tandra's note for this draft: Keep it short",
    ];
    expect(
      expected.filter((snippet) => !prompt?.includes(snippet))
    ).toStrictEqual([]);
  });

  it("returns null for a section that is not in the ceremony", () => {
    expect(
      buildDraftPrompt({
        ceremony,
        field: "cue",
        instruction: "",
        sectionId: "zz",
      })
    ).toBeNull();
  });
});

describe(cleanDraft, () => {
  it("drops wrapping quotes, code fences and heading marks", () => {
    expect(cleanDraft('"Hello there."', "body")).toBe("Hello there.");
    expect(cleanDraft("```\nHi\n```", "body")).toBe("Hi");
    expect(cleanDraft("## Our Vows\nextra", "title")).toBe("Our Vows");
  });
});

describe(restorePlaceholders, () => {
  it("swaps whole-word detail values back to placeholders", () => {
    const details = {
      officiant: "Tandra Peters",
      partnerOne: "Sam",
      partnerTwo: "Riley",
      venue: "",
    };
    expect(
      restorePlaceholders(
        "Sam and Riley, Samantha too. I'm Tandra Peters. {{partnerOne}}",
        details
      )
    ).toBe(
      "{{partnerOne}} and {{partnerTwo}}, Samantha too. I'm {{officiant}}. {{partnerOne}}"
    );
  });
});

describe(keepLastCopy, () => {
  it("keeps the last copy when the opening repeats", () => {
    const first = "Welcome, y'all. I'm so glad you came today.";
    expect(keepLastCopy(`${first} One.${first} Two.`)).toBe(`${first} Two.`);
    expect(keepLastCopy(`${first} Only once.`)).toBe(`${first} Only once.`);
  });
});
