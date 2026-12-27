import type { ChangeEvent, KeyboardEvent, ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { Ceremony } from "../../../lib/ceremony";
import { PLACEHOLDERS, splitPlaceholders } from "../../../lib/ceremony";
import { AiAssist } from "./ai-assist";

/** `@` at the start or after a space/bracket, then the word typed so far. */
const MENTION_PATTERN = /(?:^|[\s([{"'“‘])@(\w*)$/u;
/** Text before a token that needs no extra space: a space or an opener. */
const TOKEN_NEIGHBOUR_BEFORE = /[\s([{"'“‘]$/u;
/** Text after a token that needs no extra space: a space or punctuation.
    A line break still gets a space, so the next word is not glued on. */
const TOKEN_NEIGHBOUR_AFTER = /^[ \t.,;:!?)\]}"'”’]/u;

type PlaceholderOption = (typeof PLACEHOLDERS)[number];

interface Mention {
  /** Index of the `@` in the text. */
  start: number;
  query: string;
}

interface TokenFieldProps {
  ceremony: Ceremony;
  describedBy?: string;
  /** Short name for AI button text, such as "script" or "cue". */
  draftName?: string;
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Extra controls for the row of insert buttons under the field. */
  extraTools?: ReactNode;
  minRows?: number;
  /** Turns on "Write with AI" for this field. */
  onDraft?: (instruction: string) => Promise<string>;
  showInsertButtons?: boolean;
  value: string;
}

const STATUS_TITLES = {
  filled: "Filled in from Details",
  missing: "Blank in Details",
  unknown: "Not a known detail",
} as const;

const findMention = (text: string, caret: number): Mention | null => {
  const match = MENTION_PATTERN.exec(text.slice(0, caret));
  if (!match) {
    return null;
  }
  const query = match[1] ?? "";
  return { query, start: caret - query.length - 1 };
};

const matchOptions = (query: string): PlaceholderOption[] => {
  const needle = query.toLowerCase();
  return PLACEHOLDERS.filter(
    (option) =>
      option.label.toLowerCase().includes(needle) ||
      option.key.toLowerCase().includes(needle)
  );
};

/**
 * A textarea where {{placeholders}} show as colored chips and typing `@` opens
 * a menu of ceremony details. The chips live in a mirror layer under the
 * textarea, so typing, selection, undo and the caret stay native.
 */
const fitToText = (textarea: HTMLTextAreaElement) => {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
};

export const TokenField = ({
  ceremony,
  describedBy,
  draftName,
  extraTools,
  label,
  minRows = 3,
  onChange,
  onDraft,
  placeholder,
  showInsertButtons = false,
  value,
}: TokenFieldProps) => {
  const baseId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const lastCaret = useRef<number>(value.length);
  const [mention, setMention] = useState<Mention | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState({ left: 0, top: 0 });

  const options = useMemo(
    () => (mention ? matchOptions(mention.query) : []),
    [mention]
  );
  const isMenuOpen = mention !== null && options.length > 0;
  const listId = `${baseId}-options`;

  const parts = useMemo(
    () => splitPlaceholders(value, ceremony),
    [value, ceremony]
  );

  // Grow with the text so the mirror never has to scroll.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      fitToText(textarea);
    }
  });

  // Fit again when the width changes: a phone turning, or a hidden pane
  // (where the box measures 0) coming back into view.
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }
    let lastWidth = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth !== lastWidth) {
        lastWidth = textarea.clientWidth;
        fitToText(textarea);
      }
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, []);

  // Put the caret after text we inserted, once React has the new value.
  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    const textarea = textareaRef.current;
    if (caret === null || !textarea) {
      return;
    }
    pendingCaret.current = null;
    textarea.focus();
    textarea.setSelectionRange(caret, caret);
    lastCaret.current = caret;
  }, [value]);

  // Place the menu under the `@`, measured from the caret marker in the mirror.
  useLayoutEffect(() => {
    const marker = caretRef.current;
    if (!(isMenuOpen && marker)) {
      return;
    }
    setMenuPosition({
      left: marker.offsetLeft,
      top: marker.offsetTop + marker.offsetHeight,
    });
  }, [isMenuOpen, mention]);

  const syncMention = useCallback((text: string, caret: number) => {
    lastCaret.current = caret;
    const next = findMention(text, caret);
    setMention((current) => {
      if (current?.start !== next?.start) {
        setActiveIndex(0);
      }
      return next;
    });
  }, []);

  /** Replaces text from start to end with {{key}}, spaced from its neighbours. */
  const insertToken = (start: number, end: number, key: string) => {
    const before = value.slice(0, start);
    const after = value.slice(end);
    const lead =
      before.length > 0 && !TOKEN_NEIGHBOUR_BEFORE.test(before) ? " " : "";
    const trail = TOKEN_NEIGHBOUR_AFTER.test(after) ? "" : " ";
    const insert = `${lead}{{${key}}}${trail}`;
    pendingCaret.current = start + insert.length;
    setMention(null);
    onChange(`${before}${insert}${after}`);
  };

  const choose = (option: PlaceholderOption) => {
    if (mention) {
      insertToken(
        mention.start,
        mention.start + mention.query.length + 1,
        option.key
      );
    }
  };

  const insertFromButton = (key: string) => {
    const caret = Math.min(lastCaret.current, value.length);
    insertToken(caret, caret, key);
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    onChange(event.target.value);
    syncMention(event.target.value, event.target.selectionStart);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isMenuOpen) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex(
        (current) => (current + step + options.length) % options.length
      );
      return;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      const option = options[Math.min(activeIndex, options.length - 1)];
      if (option) {
        choose(option);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setMention(null);
    }
  };

  const handleSelect = () => {
    const textarea = textareaRef.current;
    if (textarea) {
      syncMention(textarea.value, textarea.selectionStart);
    }
  };

  const caretIndex = mention ? mention.start : -1;
  let offset = 0;
  const mirrorContent: ReactNode[] = [];
  for (const part of parts) {
    const partStart = offset;
    offset += part.raw.length;
    const hasCaret = caretIndex >= partStart && caretIndex < offset;
    if (part.status) {
      if (hasCaret) {
        mirrorContent.push(<span key={`caret-${partStart}`} ref={caretRef} />);
      }
      mirrorContent.push(
        <mark
          className={`ceremony-token is-${part.status}`}
          key={`token-${partStart}`}
        >
          {part.raw}
        </mark>
      );
      continue;
    }
    if (hasCaret) {
      const split = caretIndex - partStart;
      mirrorContent.push(
        part.raw.slice(0, split),
        <span key={`caret-${partStart}`} ref={caretRef} />,
        part.raw.slice(split)
      );
      continue;
    }
    mirrorContent.push(part.raw);
  }
  if (caretIndex === value.length && caretIndex >= 0) {
    mirrorContent.push(<span key="caret-end" ref={caretRef} />);
  }

  const activeOption = isMenuOpen ? options[activeIndex] : undefined;
  const tokenStatuses = parts.filter((part) => part.status);
  const statusSummary = tokenStatuses
    .map(
      (part) =>
        `${part.label ?? part.key}: ${STATUS_TITLES[part.status ?? "unknown"].toLowerCase()}`
    )
    .join(". ");

  return (
    <div className="ceremony-field">
      <label htmlFor={`${baseId}-input`}>{label}</label>
      <div
        className={`ceremony-tokenfield ceremony-field__control${onDraft ? " has-ai" : ""}`}
      >
        <div aria-hidden className="ceremony-tokenfield__mirror">
          {mirrorContent}
          {/* Keeps a trailing newline the same height as in the textarea. */}
          {"\u200B"}
        </div>
        <textarea
          aria-activedescendant={
            activeOption ? `${listId}-${activeOption.key}` : undefined
          }
          aria-autocomplete="list"
          aria-controls={isMenuOpen ? listId : undefined}
          aria-describedby={
            [describedBy, statusSummary ? `${baseId}-status` : undefined]
              .filter(Boolean)
              .join(" ") || undefined
          }
          aria-expanded={isMenuOpen}
          id={`${baseId}-input`}
          onBlur={() => setMention(null)}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onSelect={handleSelect}
          placeholder={placeholder}
          ref={textareaRef}
          role="combobox"
          rows={minRows}
          value={value}
        />
        {isMenuOpen ? (
          <div
            aria-label="Ceremony details"
            className="ceremony-tokenfield__menu"
            id={listId}
            role="listbox"
            style={{ left: menuPosition.left, top: menuPosition.top }}
          >
            {options.map((option, index) => (
              <div
                aria-selected={index === activeIndex}
                className={index === activeIndex ? "is-active" : undefined}
                id={`${listId}-${option.key}`}
                key={option.key}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(option);
                }}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
                tabIndex={-1}
              >
                <span>{option.label}</span>
                <code>{`{{${option.key}}}`}</code>
              </div>
            ))}
          </div>
        ) : null}
        {onDraft ? (
          <AiAssist
            fieldName={draftName ?? label.toLowerCase()}
            onChange={onChange}
            onDraft={onDraft}
            value={value}
          />
        ) : null}
      </div>
      {statusSummary ? (
        <span className="ceremony-visually-hidden" id={`${baseId}-status`}>
          {statusSummary}
        </span>
      ) : null}
      {showInsertButtons ? (
        <div className="ceremony-section__tokens">
          <span>
            Type <kbd>@</kbd> to add a detail, or insert:
          </span>
          {PLACEHOLDERS.map((option) => (
            <button
              key={option.key}
              onClick={() => insertFromButton(option.key)}
              onMouseDown={(event) => event.preventDefault()}
              type="button"
            >
              {option.label}
            </button>
          ))}
          {extraTools}
        </div>
      ) : null}
    </div>
  );
};
