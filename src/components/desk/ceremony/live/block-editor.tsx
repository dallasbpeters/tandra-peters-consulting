import type { LiveblocksYjsProvider } from "@liveblocks/yjs";
import { Extension } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect } from "react";
import type * as Y from "yjs";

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
 * room sees each keystroke, with each person's caret.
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
          content: kind === "title" ? "paragraph" : "paragraph+",
        }),
        Paragraph,
        Text,
        ...(kind === "title" ? [SingleLine] : [HardBreak]),
        VariableNode.configure({ values }),
        VariableMenu,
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

  return <EditorContent editor={editor} />;
};
