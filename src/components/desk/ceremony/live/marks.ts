/**
 * Script marks in the page editors: a marker-pen highlight on words, and cue
 * lines (notes for the officiant) placed anywhere in the script, each with
 * its own color. Their plain-text form is in lib/ceremony-text.ts.
 */
import { Mark, Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";

import type { CeremonyColor } from "../../../../lib/ceremony-text";
import {
  DEFAULT_CUE_COLOR,
  DEFAULT_HIGHLIGHT_COLOR,
  isCeremonyColor,
} from "../../../../lib/ceremony-text";
import { CueLineView } from "./cue-line-view";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    scriptMarks: {
      /** Turns the paragraph at the caret into a cue, or adds one after it. */
      insertCue: () => ReturnType;
      setHighlight: (color: CeremonyColor) => ReturnType;
      unsetHighlight: () => ReturnType;
    };
  }
}

const colorAttribute = (fallback: CeremonyColor) => ({
  color: {
    default: fallback,
    parseHTML: (element: HTMLElement) => {
      const value = element.dataset.color;
      return isCeremonyColor(value) ? value : fallback;
    },
    renderHTML: (attributes: Record<string, unknown>) => ({
      "data-color": attributes.color,
    }),
  },
});

export const HighlightMark = Mark.create({
  addAttributes() {
    return colorAttribute(DEFAULT_HIGHLIGHT_COLOR);
  },

  addCommands() {
    return {
      setHighlight:
        (color) =>
        ({ commands }) =>
          commands.setMark(this.name, { color }),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-h": () =>
        this.editor.isActive(this.name)
          ? this.editor.commands.unsetHighlight()
          : this.editor.commands.setHighlight(DEFAULT_HIGHLIGHT_COLOR),
    };
  },

  name: "highlight",

  parseHTML() {
    return [{ tag: "mark" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["mark", mergeAttributes(HTMLAttributes, { class: "live-mark" })];
  },
});

/** A cue line inside the script: a "Cue" label, color dots, then its words. */
export const CueNode = Node.create({
  addAttributes() {
    return colorAttribute(DEFAULT_CUE_COLOR);
  },

  addCommands() {
    return {
      insertCue:
        () =>
        ({ chain, state }) => {
          const { $from } = state.selection;
          if ($from.parent.type.name === this.name) {
            return true;
          }
          if ($from.parent.content.size === 0) {
            return chain().setNode(this.name).run();
          }
          const after = $from.after();
          return chain()
            .insertContentAt(after, { type: this.name })
            .setTextSelection(after + 1)
            .run();
        },
    };
  },

  addKeyboardShortcuts() {
    const inCue = () =>
      this.editor.state.selection.$from.parent.type.name === this.name;
    return {
      // An empty cue turns back into a paragraph.
      Backspace: () => {
        const { $from, empty } = this.editor.state.selection;
        if (!(inCue() && empty && $from.parentOffset === 0)) {
          return false;
        }
        return this.editor.commands.setNode("paragraph");
      },
      // Enter ends the cue: the next line is script again.
      Enter: () => {
        if (!inCue()) {
          return false;
        }
        return this.editor.chain().splitBlock().setNode("paragraph").run();
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CueLineView, {
      // Clicks in the color menu belong to the menu, not to the text.
      stopEvent: ({ event }) =>
        event.target instanceof Element &&
        event.target.closest(".live-cue-line__tools") !== null,
    });
  },

  content: "inline*",
  defining: true,
  group: "block",
  name: "cue",

  parseHTML() {
    return [{ tag: "div[data-cue]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        class: "live-cue-line ceremony-doc__cue",
        "data-cue": "",
      }),
      0,
    ];
  },
});
