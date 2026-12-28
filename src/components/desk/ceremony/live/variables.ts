/**
 * {{variables}} in the page editors: an inline chip that shows the ceremony
 * detail (a name, the venue) and an @ menu to insert one.
 */
import { Extension, InputRule, mergeAttributes, Node } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import type {
  SuggestionKeyDownProps,
  SuggestionProps,
} from "@tiptap/suggestion";
import { Suggestion } from "@tiptap/suggestion";

import type { Ceremony } from "../../../../lib/ceremony";
import { PLACEHOLDERS, formatCeremonyDate } from "../../../../lib/ceremony";

type DetailSource = Pick<
  Ceremony,
  "ceremonyDate" | "officiant" | "partnerOne" | "partnerTwo" | "venue"
>;

export interface VariableView {
  label: string;
  status: "filled" | "missing" | "unknown";
  text: string;
}

/** Holds the current ceremony details; chips redraw when they change. */
export class VariableValues {
  private values: Record<string, string> = {};
  private readonly listeners = new Set<() => void>();

  update(source: DetailSource): void {
    const next: Record<string, string> = {
      date: formatCeremonyDate(source.ceremonyDate),
      officiant: source.officiant.trim(),
      partnerOne: source.partnerOne.trim(),
      partnerTwo: source.partnerTwo.trim(),
      venue: source.venue.trim(),
    };
    const changed = Object.keys(next).some(
      (key) => next[key] !== this.values[key]
    );
    this.values = next;
    if (changed) {
      for (const listener of this.listeners) {
        listener();
      }
    }
  }

  view(key: string): VariableView {
    const placeholder = PLACEHOLDERS.find((entry) => entry.key === key);
    if (!placeholder) {
      return { label: key, status: "unknown", text: `{{${key}}}` };
    }
    const value = this.values[key] ?? "";
    return value
      ? { label: placeholder.label, status: "filled", text: value }
      : {
          label: placeholder.label,
          status: "missing",
          text: `[${placeholder.label}]`,
        };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

const TYPED_VARIABLE = /\{\{\s*(\w+)\s*\}\}$/;

export const VariableNode = Node.create<{ values: VariableValues | null }>({
  addAttributes() {
    return {
      key: {
        default: "",
        parseHTML: (element) => element.dataset.variable ?? "",
        renderHTML: (attributes) => ({ "data-variable": attributes.key }),
      },
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: TYPED_VARIABLE,
        handler: ({ chain, match, range }) => {
          chain()
            .deleteRange(range)
            .insertContentAt(range.from, {
              attrs: { key: match[1] },
              type: this.name,
            })
            .run();
        },
      }),
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.contentEditable = "false";
      const values = this.options.values;
      const key = String(node.attrs.key ?? "");
      const draw = () => {
        const view = values?.view(key) ?? {
          label: key,
          status: "unknown" as const,
          text: `{{${key}}}`,
        };
        dom.className = `ceremony-doc__var is-${view.status}`;
        dom.textContent = view.text;
        dom.title =
          view.status === "unknown"
            ? `{{${key}}} is not a ceremony detail`
            : view.label;
      };
      draw();
      const unsubscribe = values?.subscribe(draw);
      return {
        destroy: () => unsubscribe?.(),
        dom,
        ignoreMutation: () => true,
      };
    };
  },

  addOptions() {
    return { values: null };
  },

  atom: true,
  group: "inline",
  inline: true,
  name: "variable",

  parseHTML() {
    return [{ tag: "span[data-variable]" }];
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { class: "ceremony-doc__var" }),
      `{{${String(node.attrs.key)}}}`,
    ];
  },

  renderText({ node }) {
    return `{{${String(node.attrs.key)}}}`;
  },

  selectable: true,
});

type Item = (typeof PLACEHOLDERS)[number];

/** A small list under the caret: arrows to move, Enter to pick, Esc to close. */
const menuRenderer = () => {
  let menu: HTMLDivElement | null = null;
  let items: Item[] = [];
  let active = 0;
  let pick: ((item: Item) => void) | null = null;

  const draw = () => {
    if (!menu) {
      return;
    }
    menu.replaceChildren(
      ...items.map((item, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "live-mention__item";
        button.setAttribute("role", "option");
        button.setAttribute("aria-selected", String(index === active));
        button.textContent = item.label;
        button.addEventListener("mousedown", (event) => {
          event.preventDefault();
          pick?.(item);
        });
        return button;
      })
    );
    if (items.length === 0) {
      const empty = document.createElement("p");
      empty.className = "live-mention__empty";
      empty.textContent = "No matching detail";
      menu.append(empty);
    }
  };

  const place = (props: SuggestionProps<Item>) => {
    const rect = props.clientRect?.();
    if (!(menu && rect)) {
      return;
    }
    menu.style.left = `${Math.round(rect.left)}px`;
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
  };

  return {
    onExit: () => {
      menu?.remove();
      menu = null;
    },
    onKeyDown: ({ event }: SuggestionKeyDownProps) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const step = event.key === "ArrowDown" ? 1 : -1;
        active = (active + step + items.length) % Math.max(items.length, 1);
        draw();
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        const item = items[active];
        if (item) {
          pick?.(item);
          return true;
        }
      }
      if (event.key === "Escape") {
        menu?.remove();
        menu = null;
        return true;
      }
      return false;
    },
    onStart: (props: SuggestionProps<Item>) => {
      menu = document.createElement("div");
      menu.className = "live-mention";
      menu.setAttribute("role", "listbox");
      menu.setAttribute("aria-label", "Ceremony details");
      document.body.append(menu);
      items = props.items;
      active = 0;
      pick = (item) => props.command(item);
      draw();
      place(props);
    },
    onUpdate: (props: SuggestionProps<Item>) => {
      items = props.items;
      active = Math.min(active, Math.max(items.length - 1, 0));
      pick = (item) => props.command(item);
      draw();
      place(props);
    },
  };
};

const mentionKey = new PluginKey("ceremony-variable-menu");

export const VariableMenu = Extension.create({
  addProseMirrorPlugins() {
    return [
      Suggestion<Item>({
        char: "@",
        command: ({ editor, props, range }) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { attrs: { key: props.key }, type: "variable" },
              { text: " ", type: "text" },
            ])
            .run();
        },
        editor: this.editor,
        items: ({ query }) =>
          PLACEHOLDERS.filter((item) =>
            item.label.toLowerCase().includes(query.toLowerCase())
          ),
        pluginKey: mentionKey,
        render: menuRenderer,
      }),
    ];
  },
  name: "variableMenu",
});
