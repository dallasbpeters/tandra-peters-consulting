import {
  BookStack,
  Copy,
  Eye,
  EyeClosed,
  NavArrowDown,
  NavArrowUp,
  Trash,
} from "iconoir-react";

import type {
  Ceremony,
  CeremonySection,
  DraftField,
} from "../../../lib/ceremony";
import { SECTION_CATALOG } from "../../../lib/ceremony";
import { AiAssist } from "./ai-assist";
import { TokenField } from "./token-field";

interface SectionCardProps {
  ceremony: Ceremony;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onChange: (patch: Partial<CeremonySection>) => void;
  onDraft: (field: DraftField, instruction: string) => Promise<string>;
  onDuplicate: () => void;
  onMove: (direction: -1 | 1) => void;
  onPickReading: () => void;
  onRemove: () => void;
  section: CeremonySection;
}

const MINUTE_STEP = 0.5;

export const SectionCard = ({
  ceremony,
  index,
  isFirst,
  isLast,
  onChange,
  onDraft,
  onDuplicate,
  onMove,
  onPickReading,
  onRemove,
  section,
}: SectionCardProps) => {
  const kindLabel = SECTION_CATALOG[section.type]?.label ?? "Custom section";
  const canPickReading =
    section.type === "reading" || section.type === "custom";

  return (
    <li
      className={`ceremony-section${section.enabled ? "" : " is-skipped"}`}
      id={`section-${section.id}`}
    >
      <div className="ceremony-section__bar">
        <span className="ceremony-section__index">{index + 1}</span>
        <span className="ceremony-section__kind">{kindLabel}</span>
        <div className="ceremony-section__tools">
          <button
            aria-label={`Move ${section.title} up`}
            disabled={isFirst}
            onClick={() => onMove(-1)}
            type="button"
          >
            <NavArrowUp aria-hidden height={16} width={16} />
          </button>
          <button
            aria-label={`Move ${section.title} down`}
            disabled={isLast}
            onClick={() => onMove(1)}
            type="button"
          >
            <NavArrowDown aria-hidden height={16} width={16} />
          </button>
          <button
            aria-label={
              section.enabled
                ? `Leave ${section.title} out of the script`
                : `Put ${section.title} back in the script`
            }
            aria-pressed={!section.enabled}
            onClick={() => onChange({ enabled: !section.enabled })}
            type="button"
          >
            {section.enabled ? (
              <Eye aria-hidden height={16} width={16} />
            ) : (
              <EyeClosed aria-hidden height={16} width={16} />
            )}
          </button>
          <button
            aria-label={`Duplicate ${section.title}`}
            onClick={onDuplicate}
            type="button"
          >
            <Copy aria-hidden height={16} width={16} />
          </button>
          <button
            aria-label={`Delete ${section.title}`}
            className="is-danger"
            onClick={onRemove}
            type="button"
          >
            <Trash aria-hidden height={16} width={16} />
          </button>
        </div>
      </div>

      <div className="ceremony-section__row">
        <div className="ceremony-field ceremony-field--grow">
          <label htmlFor={`heading-${section.id}`}>Heading</label>
          <div className="ceremony-field__control has-ai">
            <input
              id={`heading-${section.id}`}
              onChange={(event) => onChange({ title: event.target.value })}
              value={section.title}
            />
            <AiAssist
              fieldName="heading"
              onChange={(title) => onChange({ title })}
              onDraft={(instruction) => onDraft("title", instruction)}
              value={section.title}
            />
          </div>
        </div>
        <label className="ceremony-field">
          <span>Spoken by</span>
          <input
            onChange={(event) => onChange({ speaker: event.target.value })}
            placeholder="Officiant"
            value={section.speaker}
          />
        </label>
        <label className="ceremony-field ceremony-field--minutes">
          <span>Minutes</span>
          <input
            inputMode="decimal"
            min={0}
            onChange={(event) =>
              onChange({ minutes: Number(event.target.value) || 0 })
            }
            step={MINUTE_STEP}
            type="number"
            value={section.minutes}
          />
        </label>
      </div>

      <TokenField
        ceremony={ceremony}
        extraTools={
          canPickReading ? (
            <button
              className="ceremony-section__reading"
              onClick={onPickReading}
              type="button"
            >
              <BookStack aria-hidden height={14} width={14} />
              Choose a reading
            </button>
          ) : null
        }
        draftName="script"
        label="Script"
        onChange={(body) => onChange({ body })}
        onDraft={(instruction) => onDraft("body", instruction)}
        placeholder="What is said out loud. Leave a blank line between paragraphs. Type @ to add a name or detail."
        showInsertButtons
        value={section.body}
      />

      <TokenField
        ceremony={ceremony}
        draftName="cue"
        label="Cue (for the officiant, not read aloud)"
        minRows={2}
        onChange={(cue) => onChange({ cue })}
        onDraft={(instruction) => onDraft("cue", instruction)}
        placeholder="Music starts, rings come forward, guests rise…"
        value={section.cue}
      />
    </li>
  );
};
