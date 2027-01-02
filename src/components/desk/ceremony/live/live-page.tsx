import WaDropdownItem from "@awesome.me/webawesome/dist/react/dropdown-item/index.js";
import WaDropdown from "@awesome.me/webawesome/dist/react/dropdown/index.js";
import WaOption from "@awesome.me/webawesome/dist/react/option/index.js";
import WaSelect from "@awesome.me/webawesome/dist/react/select/index.js";
import type { LiveblocksYjsProvider } from "@liveblocks/yjs";
import {
  BookStack,
  Copy,
  EditPencil,
  Eye,
  EyeClosed,
  NavArrowDown,
  NavArrowUp,
  Palette,
  Plus,
  Trash,
} from "iconoir-react";
import { useState } from "react";
import type * as Y from "yjs";

import type {
  Ceremony,
  CeremonySection,
  DraftField,
} from "../../../../lib/ceremony";
import {
  SECTION_CATALOG,
  SECTION_TYPES,
  coupleNames,
  createSection,
  formatCeremonyDate,
  formatMinutes,
  newSectionId,
  startOffsets,
  totalMinutes,
} from "../../../../lib/ceremony";
import { DEFAULT_CUE_COLOR, colorOrNone } from "../../../../lib/ceremony-text";
import {
  docParts,
  insertSection,
  moveSection,
  removeSection,
  replaceFragmentText,
  sectionFragment,
  sectionOrder,
} from "../../../../lib/ceremony-ydoc";
import type { TextField } from "../../../../lib/ceremony-ydoc";
import { waFieldValue } from "../../../../lib/desk-format";
import { AiAssist } from "../ai-assist";
import type { BlockKind } from "./block-editor";
import { BlockEditor } from "./block-editor";
import { ColorMenu } from "./color-menu";
import type { VariableValues } from "./variables";

const MINUTE_STEP = 0.5;
const SPEAKER_SUGGESTIONS = ["Officiant", "Couple", "Reader", "Guests"];

const FIELD_NAMES: Record<TextField, string> = {
  body: "script",
  cue: "cue",
  title: "heading",
};

const PLACEHOLDERS: Record<TextField, string> = {
  body: "What is said out loud. Type @ to add a name, a detail or a cue.",
  cue: "A note for the officiant, not read aloud",
  title: "Section heading",
};

interface PageContext {
  ceremony: Ceremony;
  doc: Y.Doc;
  onDraft: (
    sectionId: string,
    field: DraftField,
    instruction: string
  ) => Promise<string>;
  onPickReading: (sectionId: string) => void;
  provider: LiveblocksYjsProvider;
  user: { color: string; name: string };
  values: VariableValues;
}

/** One editable block with its AI sparkle in the page margin. */
const Block = ({
  context,
  field,
  section,
  sectionMap,
}: {
  context: PageContext;
  field: TextField;
  section: CeremonySection;
  sectionMap: Y.Map<unknown>;
}) => {
  const fragment = sectionFragment(sectionMap, field);
  const name = FIELD_NAMES[field];
  return (
    <div className={`live-block is-${field}`}>
      <BlockEditor
        ariaLabel={`${section.title || "Section"} ${name}`}
        fragment={fragment}
        kind={field as BlockKind}
        placeholder={PLACEHOLDERS[field]}
        provider={context.provider}
        user={context.user}
        values={context.values}
      />
      <AiAssist
        fieldName={name}
        onChange={(text) => replaceFragmentText(fragment, text)}
        onDraft={(instruction) =>
          context.onDraft(section.id, field, instruction)
        }
        value={section[field]}
      />
    </div>
  );
};

/**
 * Adds a new section of a type at an index (the end by default), then
 * scrolls to it and puts the caret in its script.
 */
const addSectionAt = (doc: Y.Doc, type: string, index?: number) => {
  const section = createSection(type);
  insertSection(doc, section, index);
  requestAnimationFrame(() => {
    const element = document.querySelector(
      `#section-${CSS.escape(section.id)}`
    );
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    element
      ?.querySelector<HTMLElement>(".live-block.is-body [contenteditable]")
      ?.focus();
  });
};

/** A + button that lists the section types and adds one below this one. */
const AddBelowMenu = ({
  doc,
  index,
  label,
}: {
  doc: Y.Doc;
  index: number;
  label: string;
}) => (
  <WaDropdown
    className="live-color-menu live-add-menu"
    onWaSelect={(event) => {
      const { item } = event.detail;
      // React sets `value` as a property, so read the property.
      const type =
        "value" in item && typeof item.value === "string" ? item.value : "";
      if (type) {
        addSectionAt(doc, type, index + 1);
      }
    }}
    placement="bottom-end"
    size="small"
  >
    <button
      aria-label={`Add a section below ${label}`}
      // Pressing the button must not take the caret out of the text.
      onMouseDown={(event) => event.preventDefault()}
      slot="trigger"
      title="Add a section below"
      type="button"
    >
      <Plus aria-hidden height={16} width={16} />
    </button>
    {SECTION_TYPES.map((key) => (
      <WaDropdownItem key={key} value={key}>
        {SECTION_CATALOG[key]?.label}
      </WaDropdownItem>
    ))}
  </WaDropdown>
);

const SectionRail = ({
  context,
  index,
  section,
  total,
}: {
  context: PageContext;
  index: number;
  section: CeremonySection;
  total: number;
}) => {
  const [confirming, setConfirming] = useState(false);
  const { doc } = context;
  const sectionMap = docParts(doc).sections.get(section.id);
  const canPickReading =
    section.type === "reading" || section.type === "custom";
  const label = section.title || "this section";

  const duplicate = () => {
    insertSection(
      doc,
      { ...section, id: newSectionId(), title: `${section.title} (copy)` },
      index + 1
    );
  };

  if (confirming) {
    return (
      <div className="live-rail is-confirming" role="group">
        <span>Delete “{label}”?</span>
        <button
          className="ceremony-button is-danger"
          onClick={() => removeSection(doc, section.id)}
          type="button"
        >
          Delete
        </button>
        <button
          className="ceremony-button"
          onClick={() => setConfirming(false)}
          type="button"
        >
          Keep
        </button>
      </div>
    );
  }

  return (
    <div aria-label={`${label} tools`} className="live-rail" role="toolbar">
      <button
        aria-label={`Move ${label} up`}
        disabled={index === 0}
        onClick={() => moveSection(doc, section.id, -1)}
        title="Move up"
        type="button"
      >
        <NavArrowUp aria-hidden height={16} width={16} />
      </button>
      <button
        aria-label={`Move ${label} down`}
        disabled={index === total - 1}
        onClick={() => moveSection(doc, section.id, 1)}
        title="Move down"
        type="button"
      >
        <NavArrowDown aria-hidden height={16} width={16} />
      </button>
      <button
        aria-label={
          section.enabled ? `Skip ${label}` : `Put ${label} back in the script`
        }
        aria-pressed={!section.enabled}
        onClick={() => sectionMap?.set("enabled", !section.enabled)}
        title={section.enabled ? "Skip (not printed)" : "Put back"}
        type="button"
      >
        {section.enabled ? (
          <Eye aria-hidden height={16} width={16} />
        ) : (
          <EyeClosed aria-hidden height={16} width={16} />
        )}
      </button>
      {canPickReading ? (
        <button
          aria-label={`Pick a reading for ${label}`}
          onClick={() => context.onPickReading(section.id)}
          title="Pick a reading"
          type="button"
        >
          <BookStack aria-hidden height={16} width={16} />
        </button>
      ) : null}
      <ColorMenu
        label={`Color for ${label}`}
        noneLabel="No color"
        onPick={(color) => sectionMap?.set("color", color)}
        trigger={<Palette aria-hidden height={16} width={16} />}
        value={section.color}
      />
      <AddBelowMenu doc={doc} index={index} label={label} />
      <button
        aria-label={`Duplicate ${label}`}
        onClick={duplicate}
        title="Duplicate"
        type="button"
      >
        <Copy aria-hidden height={16} width={16} />
      </button>
      <button
        aria-label={`Delete ${label}`}
        className="is-danger"
        onClick={() => setConfirming(true)}
        title="Delete"
        type="button"
      >
        <Trash aria-hidden height={16} width={16} />
      </button>
    </div>
  );
};

const LiveSection = ({
  context,
  index,
  offset,
  section,
  total,
}: {
  context: PageContext;
  index: number;
  offset: number | undefined;
  section: CeremonySection;
  total: number;
}) => {
  const sectionMap = docParts(context.doc).sections.get(section.id);
  if (!sectionMap) {
    return null;
  }
  const { showCues, showTimings } = context.ceremony.printSettings;
  const cueColor = colorOrNone(section.cueColor) || DEFAULT_CUE_COLOR;

  return (
    <section
      className={`ceremony-doc__section live-section${section.enabled ? "" : " is-skipped"}`}
      data-color={section.color || undefined}
      id={`section-${section.id}`}
    >
      <SectionRail
        context={context}
        index={index}
        section={section}
        total={total}
      />
      {section.enabled ? null : (
        <p className="live-section__skipped">Skipped: not printed</p>
      )}
      <header className="ceremony-doc__section-head">
        <h2>
          <Block
            context={context}
            field="title"
            section={section}
            sectionMap={sectionMap}
          />
        </h2>
        <span className="ceremony-doc__meta live-meta">
          <input
            aria-label={`Who speaks in ${section.title || "this section"}`}
            className="live-meta__speaker"
            list="ceremony-speakers"
            onChange={(event) => sectionMap.set("speaker", event.target.value)}
            placeholder="Speaker"
            size={Math.max(8, section.speaker.length + 3)}
            value={section.speaker}
          />
          <span className="live-meta__minutes">
            {showTimings && offset !== undefined ? (
              <span>{formatMinutes(offset)} ·</span>
            ) : null}
            <input
              aria-label={`Minutes for ${section.title || "this section"}`}
              min={0}
              onChange={(event) =>
                sectionMap.set(
                  "minutes",
                  Math.max(0, Number(event.target.value) || 0)
                )
              }
              step={MINUTE_STEP}
              type="number"
              value={section.minutes}
            />
            <span>min</span>
          </span>
        </span>
      </header>
      {showCues ? (
        <div className="ceremony-doc__cue live-cue" data-color={cueColor}>
          <strong>Cue:</strong>
          <Block
            context={context}
            field="cue"
            section={section}
            sectionMap={sectionMap}
          />
          <ColorMenu
            label={`Cue color for ${section.title || "this section"}`}
            onPick={(color) =>
              sectionMap.set("cueColor", color || DEFAULT_CUE_COLOR)
            }
            value={cueColor}
          />
        </div>
      ) : null}
      <div className="ceremony-doc__body">
        <Block
          context={context}
          field="body"
          section={section}
          sectionMap={sectionMap}
        />
      </div>
    </section>
  );
};

const AddSection = ({ doc }: { doc: Y.Doc }) => {
  const [type, setType] = useState("reading");
  const add = () => addSectionAt(doc, type);
  return (
    <div className="live-add">
      <WaSelect
        className="ceremony-select"
        label="Add a section"
        onChange={(event) => setType(waFieldValue(event))}
        value={type}
      >
        {SECTION_TYPES.map((key) => (
          <WaOption key={key} value={key}>
            {SECTION_CATALOG[key]?.label}
          </WaOption>
        ))}
      </WaSelect>
      <button className="ceremony-button" onClick={add} type="button">
        <Plus aria-hidden height={16} width={16} />
        Add
      </button>
    </div>
  );
};

/** The officiant script, editable in place on the page. */
export const LiveScript = ({
  context,
  onEditDetails,
}: {
  context: PageContext;
  onEditDetails: () => void;
}) => {
  const { ceremony, doc } = context;
  const ids = new Set(sectionOrder(doc));
  const sections = ceremony.sections.filter((section) => ids.has(section.id));
  const offsets = startOffsets(sections);
  const names = coupleNames(ceremony);
  const details = [
    formatCeremonyDate(ceremony.ceremonyDate),
    ceremony.ceremonyTime,
    ceremony.venue,
  ]
    .map((item) => item.trim())
    .filter(Boolean);

  return (
    <article
      className="ceremony-doc live-doc"
      data-font-size={ceremony.printSettings.fontSize}
      data-layout="script"
    >
      <header className="ceremony-doc__cover live-cover">
        <span className="ceremony-doc__eyebrow">Ceremony script</span>
        <h1>{names || ceremony.title}</h1>
        {details.length > 0 ? <p>{details.join(" · ")}</p> : null}
        {ceremony.officiant ? <p>Officiant: {ceremony.officiant}</p> : null}
        {ceremony.printSettings.showTimings ? (
          <p>Run time about {formatMinutes(totalMinutes(sections))}</p>
        ) : null}
        <button
          className="live-cover__edit"
          onClick={onEditDetails}
          type="button"
        >
          <EditPencil aria-hidden height={16} width={16} />
          Edit names, date and venue
        </button>
      </header>
      {sections.map((section, index) => (
        <LiveSection
          context={context}
          index={index}
          key={section.id}
          offset={offsets.get(section.id)}
          section={section}
          total={sections.length}
        />
      ))}
      <AddSection doc={doc} />
      {ceremony.notes.trim() ? (
        <section className="ceremony-doc__section ceremony-doc__notes">
          <h2>Notes</h2>
          {ceremony.notes
            .split(/\n{2,}/)
            .filter((block) => block.trim())
            .map((block, index) => (
              // oxlint-disable-next-line no-array-index-key
              <p key={`${index}-${block.slice(0, 16)}`}>{block}</p>
            ))}
        </section>
      ) : null}
      <datalist id="ceremony-speakers">
        {SPEAKER_SUGGESTIONS.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </article>
  );
};

export type { PageContext };
