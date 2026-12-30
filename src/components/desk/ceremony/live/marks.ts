/**
 * Script marks in the page editors: a marker-pen highlight on words, and cue
 * lines (notes for the officiant) placed anywhere in the script, each with
 * its own color. Their plain-text form is in lib/ceremony-text.ts.
 */
import { Mark, Node, mergeAttributes } from "@tiptap/core";
import type { Editor } from "@tiptap/core";

import type { CeremonyColor } from "../../../../lib/ceremony-text";
import {
  CEREMONY_COLORS,
  COLOR_LABELS,
  DEFAULT_CUE_COLOR,
  DEFAULT_HIGHLIGHT_COLOR,
  isCeremonyColor,
} from "../../../../lib/ceremony-text";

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

const setCueColor = (
  editor: Editor,
  getPos: () => number | undefined,
  color: CeremonyColor
) => {
  const pos = getPos();
  if (pos === undefined) {
    return;
  }
  editor
    .chain()
    .command(({ tr }) => {
      tr.setNodeAttribute(pos, "color", color);
      return true;
    })
    .run();
};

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
    return ({ editor, getPos, node }) => {
      let current = node;
      const dom = document.createElement("div");
      const tools = document.createElement("div");
      tools.className = "live-cue-line__tools";
      tools.contentEditable = "false";
      const label = document.createElement("strong");
      label.textContent = "Cue";
      tools.append(label);

      const swatches = document.createElement("span");
      swatches.className = "live-swatches";
      swatches.setAttribute("role", "group");
      swatches.setAttribute("aria-label", "Cue color");
      const buttons = CEREMONY_COLORS.map((color) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "live-swatch";
        button.dataset.color = color;
        button.title = COLOR_LABELS[color];
        button.setAttribute("aria-label", `${COLOR_LABELS[color]} cue`);
        // Keep the caret in the text while a dot is pressed.
        button.addEventListener("mousedown", (event) => event.preventDefault());
        button.addEventListener("click", () =>
          setCueColor(editor, getPos, color)
        );
        swatches.append(button);
        return button;
      });
      tools.append(swatches);

      const content = document.createElement("div");
      content.className = "live-cue-line__text";
      dom.append(tools, content);

      const draw = () => {
        const color = isCeremonyColor(current.attrs.color)
          ? current.attrs.color
          : DEFAULT_CUE_COLOR;
        dom.className = "live-cue-line ceremony-doc__cue";
        dom.dataset.color = color;
        for (const button of buttons) {
          button.setAttribute(
            "aria-pressed",
            String(button.dataset.color === color)
          );
        }
      };
      draw();

      return {
        contentDOM: content,
        dom,
        ignoreMutation: (mutation) =>
          mutation.type !== "selection" && tools.contains(mutation.target),
        stopEvent: (event) =>
          event.target instanceof globalThis.Node &&
          tools.contains(event.target),
        update: (next) => {
          if (next.type !== current.type) {
            return false;
          }
          current = next;
          draw();
          return true;
        },
      };
    };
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
