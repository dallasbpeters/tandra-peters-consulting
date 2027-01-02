import WaOption from "@awesome.me/webawesome/dist/react/option/index.js";
import WaSelect from "@awesome.me/webawesome/dist/react/select/index.js";
import { Trash } from "iconoir-react";
import type { FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { CeremonyReading, ReadingTradition } from "../../../lib/ceremony";
import { TRADITION_LABELS } from "../../../lib/ceremony";
import { waFieldValue } from "../../../lib/desk-format";

interface ReadingPickerProps {
  error: string | null;
  onAdd: (
    reading: Pick<CeremonyReading, "author" | "body" | "title" | "tradition">
  ) => Promise<CeremonyReading>;
  onClose: () => void;
  onPick: (reading: CeremonyReading) => void;
  onRemove: (id: string) => Promise<void>;
  open: boolean;
  readings: CeremonyReading[];
}

const TRADITIONS = Object.keys(TRADITION_LABELS) as ReadingTradition[];

const EMPTY_DRAFT = {
  author: "",
  body: "",
  title: "",
  tradition: "secular" as ReadingTradition,
};

export const ReadingPicker = ({
  error,
  onAdd,
  onClose,
  onPick,
  onRemove,
  open,
  readings,
}: ReadingPickerProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState<ReadingTradition | "all">("all");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [isAdding, setIsAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return readings.filter((reading) => {
      if (filter !== "all" && reading.tradition !== filter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return `${reading.title} ${reading.author} ${reading.body}`
        .toLowerCase()
        .includes(query);
    });
  }, [filter, readings, search]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!(draft.title.trim() && draft.body.trim())) {
      setFormError("Add a title and the reading's text.");
      return;
    }
    setIsAdding(true);
    setFormError(null);
    try {
      const saved = await onAdd(draft);
      setDraft(EMPTY_DRAFT);
      onPick(saved);
    } catch (addError) {
      setFormError(
        addError instanceof Error ? addError.message : "Could not save."
      );
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <dialog
      aria-labelledby="reading-picker-title"
      className="ceremony-dialog"
      onClose={onClose}
      ref={dialogRef}
    >
      <header className="ceremony-dialog__head">
        <h2 id="reading-picker-title">Readings library</h2>
        <button onClick={onClose} type="button">
          Close
        </button>
      </header>

      <div className="ceremony-dialog__filters">
        <label className="ceremony-field ceremony-field--grow">
          <span>Search</span>
          <input
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Title, author, or a word in the text"
            type="search"
            value={search}
          />
        </label>
        <WaSelect
          className="ceremony-select"
          label="Tradition"
          onChange={(event) =>
            setFilter(waFieldValue(event) as ReadingTradition | "all")
          }
          value={filter}
        >
          <WaOption value="all">All</WaOption>
          {TRADITIONS.map((tradition) => (
            <WaOption key={tradition} value={tradition}>
              {TRADITION_LABELS[tradition]}
            </WaOption>
          ))}
        </WaSelect>
      </div>

      {error ? <p className="ceremony-message is-error">{error}</p> : null}

      <ul className="ceremony-readings">
        {visible.map((reading) => (
          <li key={reading.id}>
            <div>
              <strong>{reading.title}</strong>
              <span>
                {[reading.author, TRADITION_LABELS[reading.tradition]]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <p>{reading.body}</p>
            </div>
            <div className="ceremony-readings__actions">
              <button
                className="ceremony-button is-primary"
                onClick={() => onPick(reading)}
                type="button"
              >
                Use this
              </button>
              {reading.isCustom ? (
                <button
                  aria-label={`Delete ${reading.title} from the library`}
                  className="ceremony-icon-button is-danger"
                  onClick={() => onRemove(reading.id)}
                  type="button"
                >
                  <Trash aria-hidden height={16} width={16} />
                </button>
              ) : null}
            </div>
          </li>
        ))}
        {visible.length === 0 ? (
          <li className="ceremony-empty">
            {readings.length === 0
              ? "The library is empty. Add a reading below."
              : "No readings match your search."}
            {readings.length > 0 ? (
              <button
                className="ceremony-button"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
                type="button"
              >
                Clear search
              </button>
            ) : null}
          </li>
        ) : null}
      </ul>

      <form className="ceremony-dialog__add" onSubmit={submit}>
        <h3>Add your own reading</h3>
        <div className="ceremony-section__row">
          <label className="ceremony-field ceremony-field--grow">
            <span>Title</span>
            <input
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
              value={draft.title}
            />
          </label>
          <label className="ceremony-field">
            <span>Author or source</span>
            <input
              onChange={(event) =>
                setDraft({ ...draft, author: event.target.value })
              }
              value={draft.author}
            />
          </label>
          <WaSelect
            className="ceremony-select"
            label="Tradition"
            onChange={(event) =>
              setDraft({
                ...draft,
                tradition: waFieldValue(event) as ReadingTradition,
              })
            }
            value={draft.tradition}
          >
            {TRADITIONS.map((tradition) => (
              <WaOption key={tradition} value={tradition}>
                {TRADITION_LABELS[tradition]}
              </WaOption>
            ))}
          </WaSelect>
        </div>
        <label className="ceremony-field">
          <span>Text</span>
          <textarea
            onChange={(event) =>
              setDraft({ ...draft, body: event.target.value })
            }
            rows={5}
            value={draft.body}
          />
        </label>
        {formError ? (
          <p className="ceremony-message is-error">{formError}</p>
        ) : null}
        <button className="ceremony-button" disabled={isAdding} type="submit">
          {isAdding ? "Saving…" : "Save to library and use"}
        </button>
      </form>
    </dialog>
  );
};
