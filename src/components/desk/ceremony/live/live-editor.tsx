import { shallow, useErrorListener, useOthers } from "@liveblocks/react";
import type { LiveblocksYjsProvider } from "@liveblocks/yjs";
import {
  Clock,
  EditPencil,
  Eye,
  EyeClosed,
  NavArrowLeft,
  Page,
} from "iconoir-react";
import { useLayoutEffect, useMemo, useState } from "react";
import type * as Y from "yjs";

import {
  draftCeremonyField,
  useCeremonyReadings,
} from "../../../../hooks/use-ceremony";
import type {
  CeremonyPrintSettings,
  CeremonyReading,
} from "../../../../lib/ceremony";
import {
  PLACEHOLDERS,
  coupleNames,
  formatMinutes,
  missingPlaceholders,
  totalMinutes,
  unfinishedNotes,
  unknownPlaceholders,
} from "../../../../lib/ceremony";
import {
  docParts,
  replaceFragmentText,
  sectionFragment,
} from "../../../../lib/ceremony-ydoc";
import type { AuthHeader } from "../../../../lib/desk-types";
import { TransitionLink } from "../../../transition-link";
import { CeremonyCrumbs } from "../ceremony-crumbs";
import { CeremonyDocument } from "../ceremony-document";
import { ReadingPicker } from "../reading-picker";
import type { LiveSaveState } from "./ceremony-room";
import {
  CeremonyRoom,
  toCeremony,
  useCaretUser,
  useLiveDoc,
  useLiveFields,
  useNeonCopy,
} from "./ceremony-room";
import { DetailsPanel } from "./details-panel";
import { LiveScript } from "./live-page";
import type { PageContext } from "./live-page";
import { VariableValues } from "./variables";

const OVER_TIME_TOLERANCE_MINUTES = 2;

const SAVE_LABELS: Record<LiveSaveState, string> = {
  error: "Not saved",
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Saving…",
};

const TEXT_SIZES = [
  { label: "Regular text", value: "regular" },
  { label: "Large text", value: "large" },
  { label: "Extra large text", value: "xlarge" },
] as const;

const PAPER_SIZES = [
  { label: "Letter", title: "US Letter, 8.5 × 11 in", value: "letter" },
  { label: "6 × 9 card", title: "A 6 × 9 in card", value: "card-6x9" },
] as const;

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

/** Everyone else in the room, as colored initials. */
const People = () => {
  const others = useOthers(
    (list) =>
      list.map((other) => ({
        color: (other.info as { color?: string } | undefined)?.color,
        id: other.connectionId,
        name: (other.info as { name?: string } | undefined)?.name ?? "Someone",
      })),
    shallow
  );
  if (others.length === 0) {
    return null;
  }
  const names = others.map((other) => other.name).join(", ");
  return (
    <ul aria-label={`Also editing: ${names}`} className="live-people">
      {others.slice(0, 4).map((other) => (
        <li
          key={other.id}
          style={{ backgroundColor: other.color }}
          title={`${other.name} is editing`}
        >
          {initials(other.name)}
        </li>
      ))}
      {others.length > 4 ? <li>+{others.length - 4}</li> : null}
    </ul>
  );
};

const ShowToggle = ({
  label,
  onChange,
  shown,
}: {
  label: string;
  onChange: (shown: boolean) => void;
  shown: boolean;
}) => {
  const Icon = shown ? Eye : EyeClosed;
  return (
    <button
      aria-pressed={shown}
      className="ceremony-segment"
      onClick={() => onChange(!shown)}
      title={
        shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`
      }
      type="button"
    >
      <Icon aria-hidden height={16} width={16} />
      {label}
    </button>
  );
};

const ViewControls = ({
  onChange,
  settings,
}: {
  onChange: (patch: Partial<CeremonyPrintSettings>) => void;
  settings: CeremonyPrintSettings;
}) => (
  <div className="ceremony-print-controls live-controls">
    <fieldset aria-label="Which document" className="ceremony-tabs">
      {(
        [
          ["script", "Officiant script"],
          ["program", "Guest program"],
        ] as const
      ).map(([value, label]) => (
        <label key={value}>
          <input
            checked={settings.layout === value}
            name="ceremony-print-layout"
            onChange={() => onChange({ layout: value })}
            type="radio"
            value={value}
          />
          {label}
        </label>
      ))}
    </fieldset>
    <div className="ceremony-print-controls__row">
      <div aria-label="Paper size" className="ceremony-segments" role="group">
        {PAPER_SIZES.map(({ label, title, value }) => (
          <button
            aria-pressed={settings.paperSize === value}
            className="ceremony-segment"
            key={value}
            onClick={() => onChange({ paperSize: value })}
            title={title}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      {settings.layout === "script" ? (
        <>
          <div
            aria-label="Text size"
            className="ceremony-segments"
            role="group"
          >
            {TEXT_SIZES.map(({ label, value }) => (
              <button
                aria-label={label}
                aria-pressed={settings.fontSize === value}
                className={`ceremony-segment is-size-${value}`}
                key={value}
                onClick={() => onChange({ fontSize: value })}
                title={label}
                type="button"
              >
                A
              </button>
            ))}
          </div>
          <div
            aria-label="Show on the page"
            className="ceremony-segments"
            role="group"
          >
            <ShowToggle
              label="Cues"
              onChange={(shown) => onChange({ showCues: shown })}
              shown={settings.showCues}
            />
            <ShowToggle
              label="Timings"
              onChange={(shown) => onChange({ showTimings: shown })}
              shown={settings.showTimings}
            />
          </div>
        </>
      ) : null}
    </div>
  </div>
);

/** Saves the file to the computer (on a phone, it opens in the viewer). */
const downloadFile = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const LoadedEditor = ({
  authHeader,
  ceremonyId,
  doc,
  provider,
}: {
  authHeader: AuthHeader;
  ceremonyId: string;
  doc: Y.Doc;
  provider: LiveblocksYjsProvider;
}) => {
  const fields = useLiveFields(doc);
  const ceremony = useMemo(
    () => toCeremony(ceremonyId, fields),
    [ceremonyId, fields]
  );
  const user = useCaretUser();
  const values = useMemo(() => new VariableValues(), []);
  const neon = useNeonCopy(doc, ceremonyId, authHeader);
  const readingsApi = useCeremonyReadings(authHeader);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pdfState, setPdfState] = useState<"idle" | "busy" | "error">("idle");

  // Chips show the current names before the page paints.
  useLayoutEffect(() => {
    values.update(fields);
  }, [fields, values]);

  const { details, print } = docParts(doc);

  const setPrint = (patch: Partial<CeremonyPrintSettings>) =>
    doc.transact(() => {
      for (const [key, value] of Object.entries(patch)) {
        print.set(key, value);
      }
    });

  const pickReading = (reading: CeremonyReading) => {
    const sectionMap = pickerFor ? docParts(doc).sections.get(pickerFor) : null;
    if (sectionMap) {
      const attribution = reading.author ? ` by ${reading.author}` : "";
      doc.transact(() => {
        replaceFragmentText(
          sectionFragment(sectionMap, "body"),
          `“${reading.title}”${attribution}\n\n${reading.body}`
        );
        replaceFragmentText(
          sectionFragment(sectionMap, "title"),
          `Reading: ${reading.title}`
        );
      });
    }
    setPickerFor(null);
  };

  const makePdf = async () => {
    setPdfState("busy");
    try {
      await neon.flush();
      const { pdfFileName, renderCeremonyPdf } = await import("./ceremony-pdf");
      downloadFile(await renderCeremonyPdf(ceremony), pdfFileName(ceremony));
      setPdfState("idle");
    } catch {
      setPdfState("error");
    }
  };

  const context: PageContext = {
    ceremony,
    doc,
    onDraft: (sectionId, field, instruction) =>
      draftCeremonyField(authHeader, {
        ceremony,
        field,
        instruction,
        sectionId,
      }),
    onPickReading: setPickerFor,
    provider,
    user,
    values,
  };

  const minutes = totalMinutes(ceremony.sections);
  const isOver = minutes > ceremony.targetMinutes + OVER_TIME_TOLERANCE_MINUTES;
  const missing = missingPlaceholders(ceremony.sections, ceremony);
  const unknown = unknownPlaceholders(ceremony.sections, ceremony);
  const notes = unfinishedNotes(ceremony.sections);
  const placeholderLabel = (key: string) =>
    PLACEHOLDERS.find((entry) => entry.key === key)?.label ?? key;
  const saveState = neon.syncStatus === "synchronizing" ? "saving" : neon.state;

  return (
    <div className="ceremony-shell live-shell">
      <header className="ceremony-toolbar">
        <TransitionLink
          aria-label="All ceremonies"
          className="ceremony-toolbar__back"
          to="/desk/ceremony"
        >
          <NavArrowLeft aria-hidden height={22} width={22} />
        </TransitionLink>
        <CeremonyCrumbs />
        <h1>{coupleNames(ceremony) || ceremony.title}</h1>
        <People />
        <span
          aria-live="polite"
          className={`ceremony-save is-${saveState}`}
          title={
            saveState === "error"
              ? "Your edits are live, but the backup copy did not save. It will try again."
              : undefined
          }
        >
          {SAVE_LABELS[saveState]}
        </span>
        <button
          aria-label="Edit details"
          className="ceremony-button live-toolbar__details"
          onClick={() => setDetailsOpen(true)}
          type="button"
        >
          <EditPencil aria-hidden height={18} width={18} />
          <span>Details</span>
        </button>
        <label className="ceremony-check">
          <input
            checked={ceremony.status === "final"}
            onChange={(event) =>
              details.set("status", event.target.checked ? "final" : "draft")
            }
            type="checkbox"
          />
          Final
        </label>
        <button
          aria-label="Download PDF"
          className="ceremony-button is-primary ceremony-toolbar__print"
          disabled={pdfState === "busy"}
          onClick={makePdf}
          type="button"
        >
          <Page aria-hidden height={18} width={18} />
          <span>{pdfState === "busy" ? "Making PDF…" : "PDF"}</span>
        </button>
      </header>

      <div className="live-canvas">
        <div className="live-canvas__bar">
          <ViewControls onChange={setPrint} settings={ceremony.printSettings} />
          <span className={`ceremony-runtime${isOver ? " is-over" : ""}`}>
            <Clock aria-hidden height={16} width={16} />
            {formatMinutes(minutes)} of {ceremony.targetMinutes} min
          </span>
        </div>

        {pdfState === "error" ? (
          <p className="ceremony-message is-error" role="alert">
            The PDF could not be made. Try again.
          </p>
        ) : null}
        {missing.length > 0 ? (
          <p className="ceremony-message is-warn">
            Fill in {missing.map(placeholderLabel).join(", ")} in{" "}
            <button
              className="live-link"
              onClick={() => setDetailsOpen(true)}
              type="button"
            >
              Details
            </button>{" "}
            so the script reads right.
          </p>
        ) : null}
        {unknown.length > 0 ? (
          <p className="ceremony-message is-warn">
            {unknown.map((key) => `{{${key}}}`).join(", ")}{" "}
            {unknown.length === 1 ? "is not a detail" : "are not details"}. Type
            @ to pick one from the list.
          </p>
        ) : null}
        {notes.length > 0 ? (
          <p className="ceremony-message is-warn">
            Replace the [bracket notes] in {notes.join(", ")} before you print.
          </p>
        ) : null}

        <div className="live-sheet ceremony-sheet">
          {ceremony.printSettings.layout === "program" ? (
            <>
              <p className="live-sheet__hint">
                The guest program fills in from the officiant script. Edit the
                words there.
              </p>
              <CeremonyDocument ceremony={ceremony} />
            </>
          ) : (
            <LiveScript
              context={context}
              onEditDetails={() => setDetailsOpen(true)}
            />
          )}
        </div>
      </div>

      <DetailsPanel
        doc={doc}
        fields={fields}
        onClose={() => setDetailsOpen(false)}
        open={detailsOpen}
      />
      <ReadingPicker
        error={readingsApi.error}
        onAdd={readingsApi.addReading}
        onClose={() => setPickerFor(null)}
        onPick={pickReading}
        onRemove={readingsApi.removeReading}
        open={pickerFor !== null}
        readings={readingsApi.readings}
      />
    </div>
  );
};

const RoomContents = ({
  authHeader,
  ceremonyId,
}: {
  authHeader: AuthHeader;
  ceremonyId: string;
}) => {
  const live = useLiveDoc();
  const [error, setError] = useState<string | null>(null);
  useErrorListener((event) => {
    setError(event.message || "Could not connect to live editing.");
  });

  if (!live) {
    return (
      <div className="ceremony-shell">
        <CeremonyCrumbs />
        <p
          className={`ceremony-message${error ? " is-error" : ""}`}
          role={error ? "alert" : undefined}
        >
          {error ?? "Opening the ceremony…"}
        </p>
      </div>
    );
  }
  return (
    <LoadedEditor
      authHeader={authHeader}
      ceremonyId={ceremonyId}
      doc={live.doc}
      provider={live.provider}
    />
  );
};

/** The ceremony editor: the page itself, edited live by everyone in it. */
export const CeremonyLiveEditor = ({
  authHeader,
  ceremonyId,
}: {
  authHeader: AuthHeader;
  ceremonyId: string;
}) => (
  <CeremonyRoom authHeader={authHeader} ceremonyId={ceremonyId}>
    <RoomContents authHeader={authHeader} ceremonyId={ceremonyId} />
  </CeremonyRoom>
);
