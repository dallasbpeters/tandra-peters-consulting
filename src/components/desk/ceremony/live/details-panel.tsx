import WaOption from "@awesome.me/webawesome/dist/react/option/index.js";
import WaSelect from "@awesome.me/webawesome/dist/react/select/index.js";
import { useEffect, useRef } from "react";
import type * as Y from "yjs";

import type { CeremonyStyle } from "../../../../lib/ceremony";
import { STYLE_LABELS } from "../../../../lib/ceremony";
import type { LiveCeremonyFields } from "../../../../lib/ceremony-ydoc";
import { docParts } from "../../../../lib/ceremony-ydoc";
import { waFieldValue } from "../../../../lib/desk-format";

const STYLES = Object.keys(STYLE_LABELS) as CeremonyStyle[];

/**
 * The ceremony's details (names, date, venue …) in a side panel. Each field
 * writes straight to the shared document, so everyone sees it at once.
 */
export const DetailsPanel = ({
  doc,
  fields,
  onClose,
  open,
}: {
  doc: Y.Doc;
  fields: LiveCeremonyFields;
  onClose: () => void;
  open: boolean;
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { details } = docParts(doc);
  const set = (key: string, value: unknown) => details.set(key, value);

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

  return (
    <dialog
      aria-labelledby="ceremony-details-title"
      className="ceremony-dialog live-details"
      onClose={onClose}
      ref={dialogRef}
    >
      <header className="ceremony-dialog__head">
        <h2 id="ceremony-details-title">Details</h2>
        <button onClick={onClose} type="button">
          Done
        </button>
      </header>
      <div className="live-details__grid">
        <label className="ceremony-field live-details__wide">
          <span>Ceremony name</span>
          <input
            onChange={(event) => set("title", event.target.value)}
            value={fields.title}
          />
        </label>
        <label className="ceremony-field">
          <span>Partner one</span>
          <input
            autoComplete="off"
            onChange={(event) => set("partnerOne", event.target.value)}
            value={fields.partnerOne}
          />
        </label>
        <label className="ceremony-field">
          <span>Partner two</span>
          <input
            autoComplete="off"
            onChange={(event) => set("partnerTwo", event.target.value)}
            value={fields.partnerTwo}
          />
        </label>
        <label className="ceremony-field">
          <span>Date</span>
          <input
            onChange={(event) => set("ceremonyDate", event.target.value)}
            type="date"
            value={fields.ceremonyDate ?? ""}
          />
        </label>
        <label className="ceremony-field">
          <span>Time</span>
          <input
            onChange={(event) => set("ceremonyTime", event.target.value)}
            placeholder="4:30 PM"
            value={fields.ceremonyTime}
          />
        </label>
        <label className="ceremony-field">
          <span>Venue</span>
          <input
            onChange={(event) => set("venue", event.target.value)}
            value={fields.venue}
          />
        </label>
        <label className="ceremony-field">
          <span>Officiant</span>
          <input
            onChange={(event) => set("officiant", event.target.value)}
            value={fields.officiant}
          />
        </label>
        <WaSelect
          className="ceremony-select"
          label="Style"
          onChange={(event) => set("style", waFieldValue(event))}
          value={fields.style}
        >
          {STYLES.map((style) => (
            <WaOption key={style} value={style}>
              {STYLE_LABELS[style]}
            </WaOption>
          ))}
        </WaSelect>
        <label className="ceremony-field">
          <span>Target length (minutes)</span>
          <input
            min={1}
            onChange={(event) =>
              set("targetMinutes", Math.max(1, Number(event.target.value) || 1))
            }
            type="number"
            value={fields.targetMinutes}
          />
        </label>
        <label className="ceremony-field live-details__wide">
          <span>Private notes (printed at the end of the script)</span>
          <textarea
            onChange={(event) => set("notes", event.target.value)}
            value={fields.notes}
          />
        </label>
      </div>
    </dialog>
  );
};
