import { describe, expect, it } from "vitest";

import {
  cueLine,
  readBlock,
  scriptBlocks,
  spokenText,
  splitHighlights,
  stripHighlights,
} from "./ceremony-text";

describe("ceremony script marks", () => {
  it("splits highlighted runs from plain text", () => {
    expect(splitHighlights("We ==gold:love== you")).toStrictEqual([
      { text: "We " },
      { highlight: "gold", text: "love" },
      { text: " you" },
    ]);
  });

  it("leaves unknown colors as plain text", () => {
    expect(splitHighlights("a ==red:b== c")).toStrictEqual([
      { text: "a ==red:b== c" },
    ]);
  });

  it("reads cue lines with and without a color", () => {
    expect(readBlock(">> Music starts.")).toStrictEqual({
      color: "sage",
      kind: "cue",
      text: "Music starts.",
    });
    expect(readBlock(">> coral: Rings.")).toStrictEqual({
      color: "coral",
      kind: "cue",
      text: "Rings.",
    });
    expect(readBlock("Note: >> not a cue").kind).toBe("paragraph");
    expect(cueLine("Rings.", "coral")).toBe(">> coral: Rings.");
    expect(cueLine("Go.", "sage")).toBe(">> Go.");
  });

  it("keeps only the spoken words", () => {
    const text = "Hello ==gold:all==.\n\n>> Sit.\n\nBye.";
    expect(scriptBlocks(text)).toHaveLength(3);
    expect(spokenText(text)).toBe("Hello all.\n\nBye.");
    expect(stripHighlights("==blue:x== y")).toBe("x y");
  });
});
