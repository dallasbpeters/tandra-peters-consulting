import { Sparks, Undo } from "iconoir-react";
import type { FormEvent } from "react";
import { useId, useRef, useState } from "react";

interface AiAssistProps {
  /** What the field is called, for button labels ("script", "cue"). */
  fieldName: string;
  onChange: (value: string) => void;
  /** Asks the AI for new text; the instruction may be empty. */
  onDraft: (instruction: string) => Promise<string>;
  value: string;
}

/**
 * A sparkle button that sits in the bottom corner of a field. It opens a
 * small form for an optional note, replaces the field with the draft, and
 * offers Undo until the next edit. Put it inside a `.ceremony-field__control`.
 */
export const AiAssist = ({
  fieldName,
  onChange,
  onDraft,
  value,
}: AiAssistProps) => {
  const baseId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ before: string; draft: string } | null>(
    null
  );

  const hasText = value.trim().length > 0;
  const verb = hasText ? "Rewrite" : "Write";
  const canUndo = undo !== null && undo.draft === value;

  const open = () => {
    setIsOpen(true);
    setError(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      const draft = await onDraft(instruction.trim());
      setUndo({ before: value, draft });
      onChange(draft);
      setIsOpen(false);
      setInstruction("");
    } catch (draftError) {
      setError(
        draftError instanceof Error ? draftError.message : "The draft failed."
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="ceremony-ai">
      <div className="ceremony-ai__actions">
        {canUndo ? (
          <button
            aria-label={`Undo the AI ${fieldName}`}
            className="ceremony-ai__button"
            onClick={() => {
              onChange(undo.before);
              setUndo(null);
            }}
            title="Undo AI"
            type="button"
          >
            <Undo aria-hidden height={16} width={16} />
          </button>
        ) : null}
        <button
          aria-controls={`${baseId}-form`}
          aria-expanded={isOpen}
          aria-label={`${verb} the ${fieldName} with AI`}
          className={`ceremony-ai__button${isOpen ? " is-open" : ""}`}
          onClick={() => (isOpen ? setIsOpen(false) : open())}
          title={`${verb} with AI`}
          type="button"
        >
          <Sparks aria-hidden height={16} width={16} />
        </button>
      </div>
      {isOpen ? (
        <form
          aria-busy={isBusy}
          className="ceremony-ai__form"
          id={`${baseId}-form`}
          onSubmit={submit}
        >
          <label className="ceremony-ai__note">
            <span>
              Anything to include? <em>(optional)</em>
            </span>
            <input
              disabled={isBusy}
              onChange={(event) => setInstruction(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setIsOpen(false);
                }
              }}
              placeholder={
                hasText
                  ? "Shorter, add a little humor, mention their dog…"
                  : "They met at UT, both love the outdoors…"
              }
              ref={inputRef}
              value={instruction}
            />
          </label>
          <div className="ceremony-ai__form-actions">
            <button
              className="ceremony-button is-primary"
              disabled={isBusy}
              type="submit"
            >
              <Sparks aria-hidden height={16} width={16} />
              {isBusy
                ? `Writing the ${fieldName}…`
                : `${verb} the ${fieldName}`}
            </button>
            <button
              className="ceremony-button"
              disabled={isBusy}
              onClick={() => setIsOpen(false)}
              type="button"
            >
              Cancel
            </button>
          </div>
          <p className="ceremony-ai__hint">
            Written in Tandra’s voice. Names stay as {"{{variables}}"}, and
            anything only the couple knows comes back as a [bracket note].
          </p>
          {error ? (
            <p className="ceremony-message is-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
};
