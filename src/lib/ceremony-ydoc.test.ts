import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import type { Ceremony } from "./ceremony";
import { buildTemplateSections, createSection } from "./ceremony";
import {
  docParts,
  fragmentToText,
  insertSection,
  isSeeded,
  moveSection,
  readCeremonyFields,
  removeSection,
  replaceFragmentText,
  sectionOrder,
  seedCeremonyUpdate,
  textToEditorJson,
} from "./ceremony-ydoc";

const ceremony = (): Ceremony => ({
  ceremonyDate: "2027-06-12",
  ceremonyTime: "4:30 PM",
  createdAt: "2026-12-01T00:00:00.000Z",
  createdBy: "qa@example.test",
  id: "11111111-1111-4111-8111-111111111111",
  notes: "Bring the rings.",
  officiant: "Tandra",
  partnerOne: "Lexi",
  partnerTwo: "Manny",
  printSettings: {
    fontSize: "large",
    layout: "script",
    paperSize: "letter",
    showCues: true,
    showTimings: false,
  },
  sections: buildTemplateSections("elopement"),
  status: "draft",
  style: "elopement",
  targetMinutes: 10,
  title: "Lexi & Manny",
  updatedAt: "2026-12-01T00:00:00.000Z",
  venue: "Some Church",
});

const docFrom = (update: Uint8Array): Y.Doc => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  return doc;
};

describe("ceremony live document", () => {
  it("round-trips highlights and colored cue lines", () => {
    const text =
      "Welcome, ==gold:{{partnerOne}}== and ==coral:everyone here==.\n\n>> Music starts.\n\n>> blue: Rings come ==gold:forward==.\n\nThe end.";
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment("t");
    replaceFragmentText(fragment, text);
    // A variable chip cannot hold a highlight; the text around it can.
    expect(fragmentToText(fragment)).toBe(
      "Welcome, {{partnerOne}} and ==coral:everyone here==.\n\n>> Music starts.\n\n>> blue: Rings come ==gold:forward==.\n\nThe end."
    );
    const [, cue, colored] = fragment.toArray() as Y.XmlElement[];
    expect(cue?.nodeName).toBe("cue");
    expect(cue?.getAttribute("color")).toBe("sage");
    expect(colored?.getAttribute("color")).toBe("blue");
  });

  it("keeps section and cue colors through a seed", () => {
    const base = ceremony();
    const [first, ...rest] = base.sections;
    if (!first) {
      throw new Error("template has no sections");
    }
    const colored = { ...first, color: "purple", cueColor: "coral" };
    const doc = docFrom(
      seedCeremonyUpdate({ ...base, sections: [colored, ...rest] })
    );
    const [read] = readCeremonyFields(doc).sections;
    expect(read?.color).toBe("purple");
    expect(read?.cueColor).toBe("coral");
  });

  it("gives cue and highlight JSON to editors", () => {
    expect(textToEditorJson(">> gold: ==blue:Stand==")).toStrictEqual({
      content: [
        {
          attrs: { color: "gold" },
          content: [
            {
              marks: [{ attrs: { color: "blue" }, type: "highlight" }],
              text: "Stand",
              type: "text",
            },
          ],
          type: "cue",
        },
      ],
      type: "doc",
    });
  });

  it("round-trips text with variables, paragraphs and line breaks", () => {
    const text =
      "Welcome, {{partnerOne}} and {{partnerTwo}}.\n\nRoses are red,\nviolets are blue.\n\n{{venue}}";
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment("t");
    replaceFragmentText(fragment, text);
    expect(fragmentToText(fragment)).toBe(text);
    replaceFragmentText(fragment, "");
    expect(fragmentToText(fragment)).toBe("");
  });

  it("builds editor JSON with variable and hardBreak nodes", () => {
    expect(textToEditorJson("Hi {{officiant}}\nthere")).toStrictEqual({
      content: [
        {
          content: [
            { text: "Hi ", type: "text" },
            { attrs: { key: "officiant" }, type: "variable" },
            { type: "hardBreak" },
            { text: "there", type: "text" },
          ],
          type: "paragraph",
        },
      ],
      type: "doc",
    });
  });

  it("seeds the same bytes every time, so two seeds merge into one", () => {
    const source = ceremony();
    const first = seedCeremonyUpdate(source);
    const second = seedCeremonyUpdate(source);
    expect(first).toStrictEqual(second);

    const doc = docFrom(first);
    Y.applyUpdate(doc, second);
    expect(isSeeded(doc)).toBeTruthy();
    expect(sectionOrder(doc)).toHaveLength(source.sections.length);
    const fields = readCeremonyFields(doc);
    expect(fields.sections.map((section) => section.body)).toStrictEqual(
      source.sections.map((section) => section.body)
    );
    expect({
      ceremonyDate: fields.ceremonyDate,
      notes: fields.notes,
      partnerTwo: fields.partnerTwo,
    }).toStrictEqual({
      ceremonyDate: "2027-06-12",
      notes: "Bring the rings.",
      partnerTwo: "Manny",
    });
  });

  it("inserts, moves and removes sections", () => {
    const doc = docFrom(seedCeremonyUpdate(ceremony()));
    const ids = sectionOrder(doc);
    const added = createSection("reading");
    insertSection(doc, added, 1);
    expect(sectionOrder(doc)[1]).toBe(added.id);

    moveSection(doc, added.id, -1);
    expect(sectionOrder(doc)[0]).toBe(added.id);
    moveSection(doc, added.id, -1);
    expect(sectionOrder(doc)[0]).toBe(added.id);

    removeSection(doc, added.id);
    expect(sectionOrder(doc)).toStrictEqual(ids);
  });

  it("keeps one copy of each section when two people move at once", () => {
    const a = docFrom(seedCeremonyUpdate(ceremony()));
    const b = docFrom(Y.encodeStateAsUpdate(a));
    const ids = sectionOrder(a);
    moveSection(a, ids[0] ?? "", 1);
    moveSection(b, ids.at(-1) ?? "", -1);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(new Set(sectionOrder(a)).size).toBe(ids.length);
    expect(sectionOrder(a)).toStrictEqual(sectionOrder(b));
    expect(docParts(a).order.length).toBeGreaterThanOrEqual(ids.length);
  });
});
