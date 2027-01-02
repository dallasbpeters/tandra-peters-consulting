/**
 * Marks inside a ceremony script, in the plain text that Neon stores and the
 * AI reads:
 *
 *   ==gold:words to stress==     a highlight on some words
 *   >> Music starts.             a cue line inside the script (sage color)
 *   >> coral: Rings come up.     a cue line in another color
 *
 * A cue line is a whole paragraph (a blank line before and after it). The
 * live editor shows highlights as marker color and cue lines as cue notes.
 */

export const CEREMONY_COLORS = [
  "sage",
  "gold",
  "coral",
  "blue",
  "purple",
] as const;

export type CeremonyColor = (typeof CEREMONY_COLORS)[number];

/** Cues without a chosen color use this one. */
export const DEFAULT_CUE_COLOR: CeremonyColor = "sage";

/** The highlight a new mark gets (the marker-pen yellow). */
export const DEFAULT_HIGHLIGHT_COLOR: CeremonyColor = "gold";

export const COLOR_LABELS: Record<CeremonyColor, string> = {
  blue: "Blue",
  coral: "Coral",
  gold: "Gold",
  purple: "Lilac",
  sage: "Sage",
};

/** Print colors for the PDF: a soft tint for fills, a strong ink for rules. */
export const COLOR_SWATCHES: Record<
  CeremonyColor,
  { ink: string; tint: string }
> = {
  blue: { ink: "#2f5f9e", tint: "#d8e6f8" },
  coral: { ink: "#b4513a", tint: "#fad9d0" },
  gold: { ink: "#8a6a10", tint: "#f8ebb5" },
  purple: { ink: "#6b4fa3", tint: "#e7ddf6" },
  sage: { ink: "#2f5d4a", tint: "#dcefe6" },
};

const COLOR_SET = new Set<string>(CEREMONY_COLORS);

export const isCeremonyColor = (value: unknown): value is CeremonyColor =>
  typeof value === "string" && COLOR_SET.has(value);

/** A known color, or "" (no color) for anything else. */
export const colorOrNone = (value: unknown): CeremonyColor | "" =>
  isCeremonyColor(value) ? value : "";

const COLOR_GROUP = CEREMONY_COLORS.join("|");
const HIGHLIGHT_PATTERN = new RegExp(`==(${COLOR_GROUP}):([\\s\\S]+?)==`, "g");
const CUE_PATTERN = new RegExp(`^>>[ \\t]?(?:(${COLOR_GROUP}):[ \\t]?)?`);

export interface TextRun {
  highlight?: CeremonyColor;
  text: string;
}

/** Splits text into plain and highlighted runs. */
export const splitHighlights = (text: string): TextRun[] => {
  const runs: TextRun[] = [];
  let cursor = 0;
  for (const match of text.matchAll(HIGHLIGHT_PATTERN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      runs.push({ text: text.slice(cursor, start) });
    }
    runs.push({
      highlight: match[1] as CeremonyColor,
      text: match[2] ?? "",
    });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    runs.push({ text: text.slice(cursor) });
  }
  return runs;
};

/** Text with its highlight marks taken out (the words stay). */
export const stripHighlights = (text: string): string =>
  text.replaceAll(HIGHLIGHT_PATTERN, "$2");

export const highlightText = (text: string, color: CeremonyColor): string =>
  text ? `==${color}:${text}==` : "";

export type ScriptBlock =
  | { kind: "paragraph"; text: string }
  | { color: CeremonyColor; kind: "cue"; text: string };

/** One paragraph of script: a cue line, or words read aloud. */
export const readBlock = (block: string): ScriptBlock => {
  const match = CUE_PATTERN.exec(block);
  if (!match) {
    return { kind: "paragraph", text: block };
  }
  return {
    color: (match[1] as CeremonyColor | undefined) ?? DEFAULT_CUE_COLOR,
    kind: "cue",
    text: block.slice(match[0].length),
  };
};

/** The plain-text form of a cue line. */
export const cueLine = (text: string, color: CeremonyColor): string =>
  color === DEFAULT_CUE_COLOR ? `>> ${text}` : `>> ${color}: ${text}`;

/** A script's paragraphs and cue lines, split on blank lines. */
export const scriptBlocks = (text: string): ScriptBlock[] =>
  text
    .replaceAll("\r\n", "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(readBlock);

/** Only the words read aloud: no cue lines, no highlight marks. */
export const spokenText = (text: string): string =>
  scriptBlocks(text)
    .filter((block) => block.kind === "paragraph")
    .map((block) => stripHighlights(block.text))
    .join("\n\n");
