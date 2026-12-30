import type { LiveblocksYjsProvider } from "@liveblocks/yjs";
import { Extension } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { Placeholder } from "@tiptap/extensions";
import type { Editor } from "@tiptap/react";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type * as Y from "yjs";

import { CEREMONY_COLORS, COLOR_LABELS } from "../../../../lib/ceremony-text";
import { CueNode, HighlightMark } from "./marks";
import { VariableMenu, VariableNode } from "./variables";
import type { VariableValues } from "./variables";

export type BlockKind = "title" | "body" | "cue";

/** A heading is one line: Enter does nothing, so it never splits. */
const SingleLine = Extension.create({
  addKeyboardShortcuts() {
    return {
      Enter: () => true,
      "Shift-Enter": () => true,
    };
  },
  name: "singleLine",
});

/** Draws another person's caret with their name above it. */
const renderCaret = (user: Record<string, unknown>): HTMLElement => {
  const color = typeof user.color === "string" ? user.color : "#2f7d5b";
  const caret = document.createElement("span");
  caret.className = "live-caret";
  caret.style.borderColor = color;
  const label = document.createElement("span");
  label.className = "live-caret__label";
  label.style.backgroundColor = color;
  label.textContent = typeof user.name === "string" ? user.name : "Someone";
  caret.append(label);
  return caret;
};

const renderSelection = (user: Record<string, unknown>) => {
  const color = typeof user.color === "string" ? user.color : "#2f7d5b";
  return {
    class: "live-caret__selection",
    nodeName: "span",
    style: `background-color: ${color}33`,
  };
};

interface BarPlace {
  left: number;
  top: number;
}

const BAR_GAP_PX = 8;

/** Where the color bar sits: above the selection, or null when hidden. */
const barPlace = (editor: Editor): BarPlace | null => {
  const { empty, from, to } = editor.state.selection;
  if (empty || !editor.isFocused) {
    return null;
  }
  const start = editor.view.coordsAtPos(from);
  const end = editor.view.coordsAtPos(to);
  return {
    left: Math.round((start.left + end.right) / 2),
    top: Math.round(Math.min(start.top, end.top) - BAR_GAP_PX),
  };
};

/** Marker colors for the words picked in the script. */
const HighlightBar = ({ editor }: { editor: Editor }) => {
  const [place, setPlace] = useState<BarPlace | null>(null);

  useEffect(() => {
    const update = () => setPlace(barPlace(editor));
    const hide = () => setPlace(null);
    editor.on("selectionUpdate", update);
    editor.on("focus", update);
    editor.on("blur", hide);
    globalThis.addEventListener("scroll", update, true);
    return () => {
      globalThis.removeEventListener("scroll", update, true);
      editor.off("selectionUpdate", update);
      editor.off("focus", update);
      editor.off("blur", hide);
    };
  }, [editor]);

  if (!place) {
    return null;
  }
  const active = editor.getAttributes("highlight").color as string | undefined;
  return createPortal(
    <div
      aria-label="Highlight color"
      className="live-highlight-bar"
      // Pressing a color must not take the selection away from the text.
      onMouseDown={(event) => event.preventDefault()}
      role="toolbar"
      style={{ left: place.left, top: place.top }}
      tabIndex={-1}
    >
      {CEREMONY_COLORS.map((color) => (
        <button
          aria-label={`Highlight ${COLOR_LABELS[color].toLowerCase()}`}
          aria-pressed={active === color}
          className="live-swatch"
          data-color={color}
          key={color}
          onClick={() => {
            editor.chain().focus().setHighlight(color).run();
            setPlace(barPlace(editor));
          }}
          title={COLOR_LABELS[color]}
          type="button"
        />
      ))}
      <button
        aria-label="Remove highlight"
        className="live-highlight-bar__clear"
        onClick={() => {
          editor.chain().focus().unsetHighlight().run();
          setPlace(barPlace(editor));
        }}
        title="Remove highlight (⌘⇧H toggles)"
        type="button"
      >
        Clear
      </button>
    </div>,
    document.body
  );
};

export interface BlockEditorProps {
  ariaLabel: string;
  fragment: Y.XmlFragment;
  kind: BlockKind;
  placeholder: string;
  provider: LiveblocksYjsProvider;
  user: { color: string; name: string };
  values: VariableValues;
}

/**
 * One editable block on the page (a heading, a script, a cue). It types
 * straight into its part of the shared Yjs document, so everyone in the
 * room sees each keystroke, with each person's caret. The script also takes
 * highlights (select words, pick a color) and cue lines (type @cue).
 */
export const BlockEditor = ({
  ariaLabel,
  fragment,
  kind,
  placeholder,
  provider,
  user,
  values,
}: BlockEditorProps) => {
  const isScript = kind === "body";
  const editor = useEditor(
    {
      editorProps: {
        attributes: {
          "aria-label": ariaLabel,
          "aria-multiline": String(kind !== "title"),
          class: `live-block__text is-${kind}`,
          role: "textbox",
          spellcheck: "true",
        },
      },
      extensions: [
        Document.extend({
          content: kind === "title" ? "paragraph" : "block+",
        }),
        Paragraph,
        Text,
        ...(kind === "title" ? [SingleLine] : [HardBreak]),
        // Only the script holds highlights and cue lines.
        ...(isScript ? [HighlightMark, CueNode] : []),
        VariableNode.configure({ values }),
        VariableMenu.configure({ allowCue: isScript }),
        Placeholder.configure({ placeholder }),
        Collaboration.configure({ fragment }),
        CollaborationCaret.configure({
          provider,
          render: renderCaret,
          selectionRender: renderSelection,
          user,
        }),
      ],
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
    },
    [fragment, kind, provider]
  );

  // The name and color arrive once Liveblocks connects.
  useEffect(() => {
    editor?.commands.updateUser({ color: user.color, name: user.name });
  }, [editor, user.color, user.name]);

  return (
    <>
      <EditorContent editor={editor} />
      {isScript && editor ? <HighlightBar editor={editor} /> : null}
    </>
  );
};
