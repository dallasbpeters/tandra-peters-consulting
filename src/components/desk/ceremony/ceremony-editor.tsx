import WaOption from "@awesome.me/webawesome/dist/react/option/index.js";
import WaSelect from "@awesome.me/webawesome/dist/react/select/index.js";
import {
  Clock,
  EditPencil,
  Eye,
  EyeClosed,
  List,
  NavArrowLeft,
  Page,
  Plus,
  Printer,
} from "iconoir-react";
import { useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import {
  draftCeremonyField,
  useCeremonyEditor,
  useCeremonyReadings,
} from "../../../hooks/use-ceremony";
import type { SaveState } from "../../../hooks/use-ceremony";
import type {
  Ceremony,
  CeremonyPrintSettings,
  CeremonyReading,
  CeremonySection,
  CeremonyStyle,
} from "../../../lib/ceremony";
import {
  PLACEHOLDERS,
  SECTION_CATALOG,
  SECTION_TYPES,
  STYLE_LABELS,
  coupleNames,
  createSection,
  formatMinutes,
  missingPlaceholders,
  unfinishedNotes,
  unknownPlaceholders,
  moveItem,
  newSectionId,
  totalMinutes,
} from "../../../lib/ceremony";
import { waFieldValue } from "../../../lib/desk-format";
import type { AuthHeader } from "../../../lib/desk-types";
import { TransitionLink } from "../../transition-link";
import { CeremonyCrumbs } from "./ceremony-crumbs";
import { CeremonyDocument } from "./ceremony-document";
import { PaperPreview } from "./paper-preview";
import { ReadingPicker } from "./reading-picker";
import { SectionCard } from "./section-card";

const SAVE_LABELS: Record<SaveState, string> = {
  error: "Not saved",
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved changes",
};

const STYLES = Object.keys(STYLE_LABELS) as CeremonyStyle[];

const OVER_TIME_TOLERANCE_MINUTES = 2;

/** On phones the editor shows one pane at a time, picked in the bottom bar. */
type MobilePane = "details" | "sections" | "preview";

const MOBILE_PANES = [
  { icon: EditPencil, label: "Details", value: "details" },
  { icon: List, label: "Sections", value: "sections" },
  { icon: Page, label: "Preview", value: "preview" },
] as const satisfies readonly {
  icon: typeof Page;
  label: string;
  value: MobilePane;
}[];

const MobileNav = ({
  onChange,
  pane,
  warnings,
}: {
  onChange: (pane: MobilePane) => void;
  pane: MobilePane;
  warnings: number;
}) => (
  <nav aria-label="Editor panes" className="ceremony-mobile-nav">
    {MOBILE_PANES.map(({ icon: Icon, label, value }) => (
      <button
        aria-pressed={pane === value}
        className="ceremony-mobile-nav__item"
        key={value}
        onClick={() => onChange(value)}
        type="button"
      >
        <span className="ceremony-mobile-nav__icon">
          <Icon aria-hidden height={22} width={22} />
          {value === "sections" && warnings > 0 ? (
            <span className="ceremony-mobile-nav__badge">
              <span className="ceremony-visually-hidden">, </span>
              {warnings}
              <span className="ceremony-visually-hidden"> to fix</span>
            </span>
          ) : null}
        </span>
        {label}
      </button>
    ))}
  </nav>
);

/** Swipeable chips, one per section, that jump to it. Phones only. */
const SectionStrip = ({ sections }: { sections: CeremonySection[] }) => (
  <nav aria-label="Jump to a section" className="ceremony-strip">
    {sections.map((section, index) => (
      <a
        className={`ceremony-strip__chip${section.enabled ? "" : " is-skipped"}`}
        href={`#section-${section.id}`}
        key={section.id}
        onClick={(event) => {
          event.preventDefault();
          document
            .querySelector(`#section-${CSS.escape(section.id)}`)
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      >
        <span className="ceremony-strip__index">{index + 1}</span>
        {section.title || "Untitled"}
      </a>
    ))}
  </nav>
);

const DetailsForm = ({
  ceremony,
  onChange,
}: {
  ceremony: Ceremony;
  onChange: (patch: Partial<Ceremony>) => void;
}) => (
  <fieldset className="ceremony-card ceremony-details">
    <legend>Details</legend>
    <label className="ceremony-field ceremony-details__wide">
      <span>Ceremony name</span>
      <input
        onChange={(event) => onChange({ title: event.target.value })}
        value={ceremony.title}
      />
    </label>
    <label className="ceremony-field">
      <span>Partner one</span>
      <input
        autoComplete="off"
        onChange={(event) => onChange({ partnerOne: event.target.value })}
        value={ceremony.partnerOne}
      />
    </label>
    <label className="ceremony-field">
      <span>Partner two</span>
      <input
        autoComplete="off"
        onChange={(event) => onChange({ partnerTwo: event.target.value })}
        value={ceremony.partnerTwo}
      />
    </label>
    <label className="ceremony-field">
      <span>Date</span>
      <input
        onChange={(event) =>
          onChange({ ceremonyDate: event.target.value || null })
        }
        type="date"
        value={ceremony.ceremonyDate ?? ""}
      />
    </label>
    <label className="ceremony-field">
      <span>Time</span>
      <input
        onChange={(event) => onChange({ ceremonyTime: event.target.value })}
        placeholder="4:30 PM"
        value={ceremony.ceremonyTime}
      />
    </label>
    <label className="ceremony-field">
      <span>Venue</span>
      <input
        onChange={(event) => onChange({ venue: event.target.value })}
        value={ceremony.venue}
      />
    </label>
    <label className="ceremony-field">
      <span>Officiant</span>
      <input
        onChange={(event) => onChange({ officiant: event.target.value })}
        value={ceremony.officiant}
      />
    </label>
    <WaSelect
      className="ceremony-select"
      label="Style"
      onChange={(event) =>
        onChange({ style: waFieldValue(event) as CeremonyStyle })
      }
      value={ceremony.style}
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
          onChange({ targetMinutes: Number(event.target.value) || 1 })
        }
        type="number"
        value={ceremony.targetMinutes}
      />
    </label>
    <label className="ceremony-field ceremony-details__wide">
      <span>Private notes (printed at the end of the script)</span>
      <textarea
        onChange={(event) => onChange({ notes: event.target.value })}
        rows={3}
        value={ceremony.notes}
      />
    </label>
  </fieldset>
);

const TEXT_SIZES = [
  { label: "Regular text", value: "regular" },
  { label: "Large text", value: "large" },
  { label: "Extra large text", value: "xlarge" },
] as const;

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

const PrintControls = ({
  onChange,
  settings,
}: {
  onChange: (patch: Partial<CeremonyPrintSettings>) => void;
  settings: CeremonyPrintSettings;
}) => (
  <div className="ceremony-print-controls">
    <fieldset aria-label="What to print" className="ceremony-tabs">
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
    {settings.layout === "script" ? (
      <div className="ceremony-print-controls__row">
        <div aria-label="Text size" className="ceremony-segments" role="group">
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
      </div>
    ) : null}
  </div>
);

export const CeremonyEditor = ({
  authHeader,
  ceremonyId,
}: {
  authHeader: AuthHeader;
  ceremonyId: string;
}) => {
  const { ceremony, loadError, saveError, saveNow, saveState, update } =
    useCeremonyEditor(authHeader, ceremonyId);
  const readingsApi = useCeremonyReadings(authHeader);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [newSectionType, setNewSectionType] = useState("reading");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<MobilePane>("sections");

  const showPane = (pane: MobilePane) => {
    setMobilePane(pane);
    window.scrollTo({ top: 0 });
  };

  const patch = useCallback(
    (change: Partial<Ceremony>) =>
      update((current) => ({ ...current, ...change })),
    [update]
  );

  const patchSections = useCallback(
    (change: (sections: CeremonySection[]) => CeremonySection[]) =>
      update((current) => ({ ...current, sections: change(current.sections) })),
    [update]
  );

  const patchSection = useCallback(
    (id: string, change: Partial<CeremonySection>) =>
      patchSections((sections) =>
        sections.map((section) =>
          section.id === id ? { ...section, ...change } : section
        )
      ),
    [patchSections]
  );

  const addSection = () => {
    const section = createSection(newSectionType);
    patchSections((sections) => [...sections, section]);
    requestAnimationFrame(() => {
      document
        .querySelector(`#section-${CSS.escape(section.id)}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const pickReading = (reading: CeremonyReading) => {
    if (!pickerFor) {
      return;
    }
    const attribution = reading.author ? ` by ${reading.author}` : "";
    patchSection(pickerFor, {
      body: `“${reading.title}”${attribution}\n\n${reading.body}`,
      title: `Reading: ${reading.title}`,
    });
    setPickerFor(null);
  };

  const print = async () => {
    await saveNow();
    window.print();
  };

  const stats = useMemo(() => {
    if (!ceremony) {
      return null;
    }
    const minutes = totalMinutes(ceremony.sections);
    return {
      isOver: minutes > ceremony.targetMinutes + OVER_TIME_TOLERANCE_MINUTES,
      minutes,
      missing: missingPlaceholders(ceremony.sections, ceremony),
      notes: unfinishedNotes(ceremony.sections),
      unknown: unknownPlaceholders(ceremony.sections, ceremony),
    };
  }, [ceremony]);

  if (loadError) {
    return (
      <div className="ceremony-shell">
        <CeremonyCrumbs />
        <p className="ceremony-message is-error">{loadError}</p>
      </div>
    );
  }

  if (!(ceremony && stats)) {
    return (
      <div className="ceremony-shell">
        <p className="ceremony-message">Loading ceremony…</p>
      </div>
    );
  }

  const placeholderLabel = (key: string) =>
    PLACEHOLDERS.find((entry) => entry.key === key)?.label ?? key;

  return (
    <div className="ceremony-shell">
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
        <span
          aria-live="polite"
          className={`ceremony-save is-${saveState}`}
          title={saveError ?? undefined}
        >
          {SAVE_LABELS[saveState]}
        </span>
        {saveState === "error" ? (
          <button className="ceremony-button" onClick={saveNow} type="button">
            Try again
          </button>
        ) : null}
        <label className="ceremony-check">
          <input
            checked={ceremony.status === "final"}
            onChange={(event) =>
              patch({ status: event.target.checked ? "final" : "draft" })
            }
            type="checkbox"
          />
          Final
        </label>
        <button
          aria-label="Print"
          className="ceremony-button is-primary ceremony-toolbar__print"
          onClick={print}
          type="button"
        >
          <Printer aria-hidden height={18} width={18} />
          <span>Print</span>
        </button>
      </header>

      <div className="ceremony-layout" data-pane={mobilePane}>
        <div className="ceremony-layout__edit">
          <div className="ceremony-pane is-details">
            <DetailsForm ceremony={ceremony} onChange={patch} />
          </div>

          <section
            className="ceremony-card ceremony-pane is-sections"
            aria-labelledby="ceremony-order"
          >
            <div className="ceremony-card__head">
              <h2 id="ceremony-order">Order of ceremony</h2>
              <span
                className={`ceremony-runtime${stats.isOver ? " is-over" : ""}`}
              >
                <Clock aria-hidden height={16} width={16} />
                {formatMinutes(stats.minutes)} of {ceremony.targetMinutes} min
              </span>
            </div>
            {stats.missing.length > 0 ? (
              <p className="ceremony-message is-warn">
                Fill in {stats.missing.map(placeholderLabel).join(", ")} in
                Details so the script reads right.
              </p>
            ) : null}
            {stats.unknown.length > 0 ? (
              <p className="ceremony-message is-warn">
                {stats.unknown.map((key) => `{{${key}}}`).join(", ")}{" "}
                {stats.unknown.length === 1
                  ? "is not a detail"
                  : "are not details"}
                . Type @ to pick one from the list.
              </p>
            ) : null}
            {stats.notes.length > 0 ? (
              <p className="ceremony-message is-warn">
                Replace the [bracket notes] in {stats.notes.join(", ")} before
                you print.
              </p>
            ) : null}

            <SectionStrip sections={ceremony.sections} />

            <ol className="ceremony-sections">
              {ceremony.sections.map((section, index) => (
                <SectionCard
                  ceremony={ceremony}
                  index={index}
                  isFirst={index === 0}
                  isLast={index === ceremony.sections.length - 1}
                  key={section.id}
                  onChange={(change) => patchSection(section.id, change)}
                  onDraft={(field, instruction) =>
                    draftCeremonyField(authHeader, {
                      ceremony,
                      field,
                      instruction,
                      sectionId: section.id,
                    })
                  }
                  onDuplicate={() =>
                    patchSections((sections) => {
                      const next = [...sections];
                      next.splice(index + 1, 0, {
                        ...section,
                        id: newSectionId(),
                        title: `${section.title} (copy)`,
                      });
                      return next;
                    })
                  }
                  onMove={(direction) =>
                    patchSections((sections) =>
                      moveItem(sections, index, index + direction)
                    )
                  }
                  onPickReading={() => setPickerFor(section.id)}
                  onRemove={() => setPendingDelete(section.id)}
                  section={section}
                />
              ))}
            </ol>

            {pendingDelete ? (
              <div
                className="ceremony-confirm"
                role="alertdialog"
                aria-live="assertive"
              >
                <p>
                  Delete “
                  {ceremony.sections.find((entry) => entry.id === pendingDelete)
                    ?.title ?? "this section"}
                  ”?
                </p>
                <button
                  className="ceremony-button is-danger"
                  onClick={() => {
                    patchSections((sections) =>
                      sections.filter((entry) => entry.id !== pendingDelete)
                    );
                    setPendingDelete(null);
                  }}
                  type="button"
                >
                  Delete
                </button>
                <button
                  className="ceremony-button"
                  onClick={() => setPendingDelete(null)}
                  type="button"
                >
                  Keep it
                </button>
              </div>
            ) : null}

            <div className="ceremony-add">
              <WaSelect
                className="ceremony-select"
                label="Add a section"
                onChange={(event) => setNewSectionType(waFieldValue(event))}
                value={newSectionType}
              >
                {SECTION_TYPES.map((type) => (
                  <WaOption key={type} value={type}>
                    {SECTION_CATALOG[type]?.label}
                  </WaOption>
                ))}
              </WaSelect>
              <button
                className="ceremony-button"
                onClick={addSection}
                type="button"
              >
                <Plus aria-hidden height={16} width={16} />
                Add
              </button>
            </div>
          </section>
        </div>

        <aside
          aria-label="Print preview"
          className="ceremony-layout__preview ceremony-pane is-preview"
        >
          <PrintControls
            onChange={(change) =>
              patch({ printSettings: { ...ceremony.printSettings, ...change } })
            }
            settings={ceremony.printSettings}
          />
          <PaperPreview ceremony={ceremony} />
        </aside>
      </div>

      <MobileNav
        onChange={showPane}
        pane={mobilePane}
        warnings={
          stats.missing.length + stats.unknown.length + stats.notes.length
        }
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

      {createPortal(
        <div className="ceremony-print-root">
          <CeremonyDocument ceremony={ceremony} />
        </div>,
        document.body
      )}
    </div>
  );
};
