/**
 * The live (collaborative) form of a ceremony: one Yjs document per
 * ceremony, shared through a Liveblocks room. The browser edits it, and the
 * server reads it to save a copy to Neon and seeds it from Neon.
 *
 * Layout of the document:
 *   meta      Y.Map    { seeded: true, schema }
 *   details   Y.Map    title, partner names, date, time, venue, officiant,
 *                      style, targetMinutes, status, notes (plain values)
 *   print     Y.Map    fontSize, layout, paperSize, showCues, showTimings
 *   order     Y.Array  section ids, top to bottom
 *   sections  Y.Map    id → Y.Map { type, enabled, minutes, speaker,
 *                      color, cueColor, title, body, cue }. title, body
 *                      and cue are Y.XmlFragments the page editors type
 *                      into.
 *
 * Text fragments hold ProseMirror nodes as y-prosemirror stores them:
 * `paragraph` and `cue` elements (a cue has a `color`) holding text,
 * `variable` elements ({{key}}) and `hardBreak` elements; highlighted text
 * carries a `highlight` attribute. Plain text converts to and from that
 * shape (see ceremony-text.ts): blank lines split paragraphs, a single line
 * break is a hardBreak, ==gold:words== is a highlight, ">> " starts a cue.
 */
import * as Y from "yjs";

import type { CeremonyColor } from "./ceremony-text.js";
import {
  DEFAULT_CUE_COLOR,
  DEFAULT_HIGHLIGHT_COLOR,
  colorOrNone,
  cueLine,
  highlightText,
  isCeremonyColor,
  scriptBlocks,
  splitHighlights,
} from "./ceremony-text.js";
import type {
  Ceremony,
  CeremonyPrintSettings,
  CeremonySection,
  CeremonyStyle,
} from "./ceremony.js";
import { DEFAULT_PRINT_SETTINGS } from "./ceremony.js";

export const CEREMONY_DOC_SCHEMA = 1;
const ROOM_PREFIX = "tandra-ceremony:";

/** Seeds come from a fixed Yjs client id, so two identical seeds merge. */
const SEED_CLIENT_ID = 1;

export type TextField = "body" | "cue" | "title";
export const TEXT_FIELDS: readonly TextField[] = ["title", "body", "cue"];

export const ceremonyRoomId = (ceremonyId: string): string =>
  `${ROOM_PREFIX}${ceremonyId}`;

export const ceremonyIdFromRoom = (roomId: string): string | null =>
  roomId.startsWith(ROOM_PREFIX) ? roomId.slice(ROOM_PREFIX.length) : null;

/* ---------- text ↔ fragment ---------- */

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

type Inline =
  | { kind: "text"; text: string }
  | { kind: "variable"; key: string }
  | { kind: "break" };

const inlineParts = (paragraph: string): Inline[] => {
  const parts: Inline[] = [];
  const lines = paragraph.split("\n");
  lines.forEach((line, lineIndex) => {
    if (lineIndex > 0) {
      parts.push({ kind: "break" });
    }
    let cursor = 0;
    for (const match of line.matchAll(PLACEHOLDER)) {
      const start = match.index ?? 0;
      if (start > cursor) {
        parts.push({ kind: "text", text: line.slice(cursor, start) });
      }
      parts.push({ key: match[1] ?? "", kind: "variable" });
      cursor = start + match[0].length;
    }
    if (cursor < line.length) {
      parts.push({ kind: "text", text: line.slice(cursor) });
    }
  });
  return parts;
};

type Attributes = Record<string, unknown>;

/** Yjs text attributes for a run: y-tiptap stores marks this way. */
const runAttributes = (highlight?: CeremonyColor): Attributes =>
  highlight ? { highlight: { color: highlight } } : {};

/** The children of one paragraph or cue: text runs, variables, breaks. */
const inlineChildren = (block: string): (Y.XmlElement | Y.XmlText)[] => {
  const children: (Y.XmlElement | Y.XmlText)[] = [];
  let delta: { attributes: Attributes; insert: string }[] = [];
  const flushText = () => {
    if (delta.length > 0) {
      const node = new Y.XmlText();
      node.applyDelta(delta);
      children.push(node);
      delta = [];
    }
  };
  for (const run of splitHighlights(block)) {
    for (const part of inlineParts(run.text)) {
      if (part.kind === "text") {
        delta.push({
          attributes: runAttributes(run.highlight),
          insert: part.text,
        });
        continue;
      }
      flushText();
      if (part.kind === "variable") {
        const node = new Y.XmlElement("variable");
        node.setAttribute("key", part.key);
        children.push(node);
      } else {
        children.push(new Y.XmlElement("hardBreak"));
      }
    }
  }
  flushText();
  return children;
};

/** Fills an empty fragment with paragraphs and cue lines made from plain text. */
const writeText = (fragment: Y.XmlFragment, text: string): void => {
  const elements = scriptBlocks(text).map((block) => {
    const element = new Y.XmlElement(
      block.kind === "cue" ? "cue" : "paragraph"
    );
    if (block.kind === "cue") {
      element.setAttribute("color", block.color);
    }
    element.insert(0, inlineChildren(block.text));
    return element;
  });
  if (elements.length > 0) {
    fragment.insert(0, elements);
  }
};

/** Replaces everything in a fragment with plain text, in one transaction. */
export const replaceFragmentText = (
  fragment: Y.XmlFragment,
  text: string
): void => {
  const run = () => {
    if (fragment.length > 0) {
      fragment.delete(0, fragment.length);
    }
    writeText(fragment, text);
  };
  if (fragment.doc) {
    fragment.doc.transact(run);
  } else {
    run();
  }
};

const highlightOf = (attributes: unknown): CeremonyColor | undefined => {
  const mark = (attributes as Attributes | undefined)?.highlight as
    | { color?: unknown }
    | undefined;
  if (!mark) {
    return undefined;
  }
  return isCeremonyColor(mark.color) ? mark.color : DEFAULT_HIGHLIGHT_COLOR;
};

const textOf = (node: Y.XmlText): string =>
  node
    .toDelta()
    .map((op: { attributes?: unknown; insert?: unknown }) => {
      if (typeof op.insert !== "string") {
        return "";
      }
      const color = highlightOf(op.attributes);
      return color ? highlightText(op.insert, color) : op.insert;
    })
    .join("");

const paragraphText = (element: Y.XmlElement): string =>
  element
    .toArray()
    .map((child) => {
      if (child instanceof Y.XmlText) {
        return textOf(child);
      }
      if (child instanceof Y.XmlElement) {
        if (child.nodeName === "variable") {
          return `{{${String(child.getAttribute("key") ?? "")}}}`;
        }
        if (child.nodeName === "hardBreak") {
          return "\n";
        }
        return paragraphText(child);
      }
      return "";
    })
    .join("");

/** The plain text of a fragment: {{variables}}, blank lines between paragraphs. */
const blockText = (element: Y.XmlElement): string => {
  const text = paragraphText(element);
  if (element.nodeName !== "cue") {
    return text;
  }
  const color = element.getAttribute("color");
  return text.trim()
    ? cueLine(text, isCeremonyColor(color) ? color : DEFAULT_CUE_COLOR)
    : "";
};

export const fragmentToText = (fragment: Y.XmlFragment | undefined): string => {
  if (!fragment) {
    return "";
  }
  return fragment
    .toArray()
    .map((node) => (node instanceof Y.XmlElement ? blockText(node) : ""))
    .map((block) => block.replace(/\s+$/, ""))
    .filter((block) => block.trim().length > 0)
    .join("\n\n");
};

const inlineJson = (block: string) =>
  splitHighlights(block).flatMap((run) =>
    inlineParts(run.text).map((part) => {
      if (part.kind === "text") {
        return run.highlight
          ? {
              marks: [{ attrs: { color: run.highlight }, type: "highlight" }],
              text: part.text,
              type: "text",
            }
          : { text: part.text, type: "text" };
      }
      if (part.kind === "variable") {
        return { attrs: { key: part.key }, type: "variable" };
      }
      return { type: "hardBreak" };
    })
  );

/** ProseMirror JSON for plain text, for editors that set content directly. */
export const textToEditorJson = (text: string) => ({
  content: scriptBlocks(text).map((block) =>
    block.kind === "cue"
      ? {
          attrs: { color: block.color },
          content: inlineJson(block.text),
          type: "cue",
        }
      : { content: inlineJson(block.text), type: "paragraph" }
  ),
  type: "doc",
});

/* ---------- document access ---------- */

export const docParts = (doc: Y.Doc) => ({
  details: doc.getMap<unknown>("details"),
  meta: doc.getMap<unknown>("meta"),
  order: doc.getArray<string>("order"),
  print: doc.getMap<unknown>("print"),
  sections: doc.getMap<Y.Map<unknown>>("sections"),
});

export const isSeeded = (doc: Y.Doc): boolean =>
  docParts(doc).meta.get("seeded") === true;

/** Section ids in order: unknown ids and repeats (from two moves at once) drop out. */
export const sectionOrder = (doc: Y.Doc): string[] => {
  const { order, sections } = docParts(doc);
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of order.toArray()) {
    if (!seen.has(id) && sections.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
};

export const sectionFragment = (
  section: Y.Map<unknown>,
  field: TextField
): Y.XmlFragment => {
  const value = section.get(field);
  if (value instanceof Y.XmlFragment) {
    return value;
  }
  const fragment = new Y.XmlFragment();
  section.set(field, fragment);
  return fragment;
};

const numberOr = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const stringOr = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const booleanOr = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

export const readSection = (
  id: string,
  section: Y.Map<unknown>
): CeremonySection => ({
  body: fragmentToText(section.get("body") as Y.XmlFragment | undefined),
  color: colorOrNone(section.get("color")),
  cue: fragmentToText(section.get("cue") as Y.XmlFragment | undefined),
  cueColor: colorOrNone(section.get("cueColor")),
  enabled: booleanOr(section.get("enabled"), true),
  id,
  minutes: numberOr(section.get("minutes"), 1),
  speaker: stringOr(section.get("speaker")),
  title: fragmentToText(section.get("title") as Y.XmlFragment | undefined),
  type: stringOr(section.get("type"), "custom"),
});

export type LiveCeremonyFields = Pick<
  Ceremony,
  | "ceremonyDate"
  | "ceremonyTime"
  | "notes"
  | "officiant"
  | "partnerOne"
  | "partnerTwo"
  | "printSettings"
  | "sections"
  | "status"
  | "style"
  | "targetMinutes"
  | "title"
  | "venue"
>;

export const readPrintSettings = (doc: Y.Doc): CeremonyPrintSettings => {
  const { print } = docParts(doc);
  const fontSize = print.get("fontSize");
  const layout = print.get("layout");
  const paperSize = print.get("paperSize");
  return {
    fontSize:
      fontSize === "regular" || fontSize === "large" || fontSize === "xlarge"
        ? fontSize
        : DEFAULT_PRINT_SETTINGS.fontSize,
    layout:
      layout === "script" || layout === "program"
        ? layout
        : DEFAULT_PRINT_SETTINGS.layout,
    paperSize:
      paperSize === "letter" || paperSize === "card-6x9"
        ? paperSize
        : DEFAULT_PRINT_SETTINGS.paperSize,
    showCues: booleanOr(print.get("showCues"), DEFAULT_PRINT_SETTINGS.showCues),
    showTimings: booleanOr(
      print.get("showTimings"),
      DEFAULT_PRINT_SETTINGS.showTimings
    ),
  };
};

/** Everything the live document holds, in the shape Neon stores. */
export const readCeremonyFields = (doc: Y.Doc): LiveCeremonyFields => {
  const { details, sections } = docParts(doc);
  const date = details.get("ceremonyDate");
  return {
    ceremonyDate: typeof date === "string" && date ? date : null,
    ceremonyTime: stringOr(details.get("ceremonyTime")),
    notes: stringOr(details.get("notes")),
    officiant: stringOr(details.get("officiant")),
    partnerOne: stringOr(details.get("partnerOne")),
    partnerTwo: stringOr(details.get("partnerTwo")),
    printSettings: readPrintSettings(doc),
    sections: sectionOrder(doc).map((id) =>
      readSection(id, sections.get(id) as Y.Map<unknown>)
    ),
    status: details.get("status") === "final" ? "final" : "draft",
    style: stringOr(details.get("style"), "modern") as CeremonyStyle,
    targetMinutes: numberOr(details.get("targetMinutes"), 25),
    title: stringOr(details.get("title"), "Ceremony"),
    venue: stringOr(details.get("venue")),
  };
};

/* ---------- writing ---------- */

/** A new section map, with its three text fragments filled. */
export const buildSectionMap = (section: CeremonySection): Y.Map<unknown> => {
  const map = new Y.Map<unknown>();
  map.set("type", section.type);
  map.set("enabled", section.enabled);
  map.set("minutes", section.minutes);
  map.set("speaker", section.speaker);
  map.set("color", colorOrNone(section.color));
  map.set("cueColor", colorOrNone(section.cueColor));
  for (const field of TEXT_FIELDS) {
    const fragment = new Y.XmlFragment();
    writeText(fragment, section[field]);
    map.set(field, fragment);
  }
  return map;
};

const DETAIL_KEYS = [
  "title",
  "partnerOne",
  "partnerTwo",
  "ceremonyDate",
  "ceremonyTime",
  "venue",
  "officiant",
  "style",
  "targetMinutes",
  "status",
  "notes",
] as const;

/**
 * The first state of a ceremony's live document, as one Yjs update. It is
 * built by a fixed client id in a fixed order, so the same ceremony always
 * gives the same bytes: two servers seeding a room at once do no harm.
 */
export const seedCeremonyUpdate = (ceremony: Ceremony): Uint8Array => {
  const doc = new Y.Doc();
  doc.clientID = SEED_CLIENT_ID;
  const parts = docParts(doc);
  doc.transact(() => {
    for (const key of DETAIL_KEYS) {
      parts.details.set(key, ceremony[key] ?? "");
    }
    const print = { ...DEFAULT_PRINT_SETTINGS, ...ceremony.printSettings };
    parts.print.set("fontSize", print.fontSize);
    parts.print.set("layout", print.layout);
    parts.print.set("paperSize", print.paperSize);
    parts.print.set("showCues", print.showCues);
    parts.print.set("showTimings", print.showTimings);
    for (const section of ceremony.sections) {
      parts.sections.set(section.id, buildSectionMap(section));
    }
    parts.order.push(ceremony.sections.map((section) => section.id));
    parts.meta.set("schema", CEREMONY_DOC_SCHEMA);
    parts.meta.set("seeded", true);
  });
  const update = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return update;
};

/** Inserts a section at an index (the end by default). */
export const insertSection = (
  doc: Y.Doc,
  section: CeremonySection,
  index?: number
): void => {
  const { order, sections } = docParts(doc);
  doc.transact(() => {
    sections.set(section.id, buildSectionMap(section));
    const ids = sectionOrder(doc);
    const at =
      index === undefined
        ? ids.length
        : Math.max(0, Math.min(index, ids.length));
    // Insert next to the section that sits at `at` in the clean order.
    const before = ids[at];
    const rawIndex =
      before === undefined ? order.length : order.toArray().indexOf(before);
    order.insert(rawIndex, [section.id]);
  });
};

export const removeSection = (doc: Y.Doc, id: string): void => {
  const { order, sections } = docParts(doc);
  doc.transact(() => {
    const raw = order.toArray();
    for (let index = raw.length - 1; index >= 0; index -= 1) {
      if (raw[index] === id) {
        order.delete(index, 1);
      }
    }
    sections.delete(id);
  });
};

/** Moves a section up (-1) or down (+1). */
export const moveSection = (
  doc: Y.Doc,
  id: string,
  direction: number
): void => {
  const ids = sectionOrder(doc);
  const from = ids.indexOf(id);
  const to = from + direction;
  if (from === -1 || to < 0 || to >= ids.length) {
    return;
  }
  const { order } = docParts(doc);
  doc.transact(() => {
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);
    order.delete(0, order.length);
    order.insert(0, next);
  });
};

export const readSectionById = (
  doc: Y.Doc,
  id: string
): CeremonySection | null => {
  const section = docParts(doc).sections.get(id);
  return section ? readSection(id, section) : null;
};
