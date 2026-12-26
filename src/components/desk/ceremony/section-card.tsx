import {
  BookStack,
  Copy,
  Eye,
  EyeClosed,
  NavArrowDown,
  NavArrowUp,
  Trash,
} from "iconoir-react";
import { useId } from "react";

import type { CeremonySection } from "../../../lib/ceremony";
import { PLACEHOLDERS, SECTION_CATALOG } from "../../../lib/ceremony";

interface SectionCardProps {
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onChange: (patch: Partial<CeremonySection>) => void;
  onDuplicate: () => void;
  onMove: (direction: -1 | 1) => void;
  onPickReading: () => void;
  onRemove: () => void;
  section: CeremonySection;
}

const MINUTE_STEP = 0.5;

export const SectionCard = ({
  index,
  isFirst,
  isLast,
  onChange,
  onDuplicate,
  onMove,
  onPickReading,
  onRemove,
  section,
}: SectionCardProps) => {
  const baseId = useId();
  const kindLabel = SECTION_CATALOG[section.type]?.label ?? "Custom section";
  const canPickReading =
    section.type === "reading" || section.type === "custom";

  const insertPlaceholder = (key: string) => {
    const token = `{{${key}}}`;
    onChange({
      body: section.body ? `${section.body.trimEnd()} ${token}` : token,
    });
  };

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
        <label className="ceremony-field ceremony-field--grow">
          <span>Heading</span>
          <input
            onChange={(event) => onChange({ title: event.target.value })}
            value={section.title}
          />
        </label>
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

      <label className="ceremony-field">
        <span>Script</span>
        <textarea
          aria-describedby={`${baseId}-tokens`}
          onChange={(event) => onChange({ body: event.target.value })}
          placeholder="What is said out loud. Leave a blank line between paragraphs."
          rows={Math.min(14, Math.max(3, section.body.split("\n").length + 1))}
          value={section.body}
        />
      </label>
      <div className="ceremony-section__tokens" id={`${baseId}-tokens`}>
        <span>Insert:</span>
        {PLACEHOLDERS.map((placeholder) => (
          <button
            key={placeholder.key}
            onClick={() => insertPlaceholder(placeholder.key)}
            type="button"
          >
            {placeholder.label}
          </button>
        ))}
        {canPickReading ? (
          <button
            className="ceremony-section__reading"
            onClick={onPickReading}
            type="button"
          >
            <BookStack aria-hidden height={14} width={14} />
            Choose a reading
          </button>
        ) : null}
      </div>

      <label className="ceremony-field">
        <span>Cue (for the officiant, not read aloud)</span>
        <textarea
          onChange={(event) => onChange({ cue: event.target.value })}
          placeholder="Music starts, rings come forward, guests rise…"
          rows={2}
          value={section.cue}
        />
      </label>
    </li>
  );
};
