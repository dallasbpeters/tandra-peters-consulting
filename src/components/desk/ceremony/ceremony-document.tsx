import type { Ceremony, CeremonySection } from "../../../lib/ceremony";
import {
  coupleNames,
  formatCeremonyDate,
  formatMinutes,
  splitPlaceholders,
  startOffsets,
  totalMinutes,
} from "../../../lib/ceremony";
import {
  DEFAULT_CUE_COLOR,
  colorOrNone,
  scriptBlocks,
  splitHighlights,
} from "../../../lib/ceremony-text";

/**
 * Text with {{placeholders}} swapped for ceremony details. Filled values and
 * blank details get a span so the on-screen preview can mark them; a blank
 * detail prints as its name in brackets, such as [Partner one].
 */
const Filled = ({ ceremony, text }: { ceremony: Ceremony; text: string }) => (
  <>
    {splitPlaceholders(text, ceremony).map((part, index) => {
      const key = `${index}-${part.raw}`;
      if (part.status === "filled") {
        return (
          <span className="ceremony-doc__var" key={key}>
            {part.value}
          </span>
        );
      }
      if (part.status === "missing") {
        return (
          <span className="ceremony-doc__var is-missing" key={key}>
            [{part.label}]
          </span>
        );
      }
      if (part.status === "unknown") {
        return (
          <span className="ceremony-doc__var is-unknown" key={key}>
            {part.raw}
          </span>
        );
      }
      return part.raw;
    })}
  </>
);

const Paragraphs = ({
  ceremony,
  text,
}: {
  ceremony: Ceremony;
  text: string;
}) => {
  const blocks = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  return (
    <>
      {blocks.map((block, index) => (
        // Paragraph order is the identity here; text can repeat.
        // oxlint-disable-next-line no-array-index-key
        <p key={`${index}-${block.slice(0, 24)}`}>
          <Filled ceremony={ceremony} text={block} />
        </p>
      ))}
    </>
  );
};

/** Text with its highlights drawn as marker color. */
const Marked = ({ ceremony, text }: { ceremony: Ceremony; text: string }) => (
  <>
    {splitHighlights(text).map((run, index) => {
      const key = `${index}-${run.text.slice(0, 12)}`;
      return run.highlight ? (
        <mark className="live-mark" data-color={run.highlight} key={key}>
          <Filled ceremony={ceremony} text={run.text} />
        </mark>
      ) : (
        <Filled ceremony={ceremony} key={key} text={run.text} />
      );
    })}
  </>
);

/** The script: paragraphs read aloud, and cue lines when cues are shown. */
const ScriptBody = ({
  ceremony,
  text,
}: {
  ceremony: Ceremony;
  text: string;
}) => (
  <>
    {scriptBlocks(text).map((block, index) => {
      // Paragraph order is the identity here; text can repeat.
      const key = `${index}-${block.text.slice(0, 24)}`;
      if (block.kind === "cue") {
        return ceremony.printSettings.showCues ? (
          <p className="ceremony-doc__cue" data-color={block.color} key={key}>
            <strong>Cue:</strong>{" "}
            <Marked ceremony={ceremony} text={block.text} />
          </p>
        ) : null;
      }
      return (
        <p key={key}>
          <Marked ceremony={ceremony} text={block.text} />
        </p>
      );
    })}
  </>
);

const ScriptSection = ({
  ceremony,
  offset,
  section,
}: {
  ceremony: Ceremony;
  offset: number | undefined;
  section: CeremonySection;
}) => {
  const { showCues, showTimings } = ceremony.printSettings;
  const fill = (text: string) => <Filled ceremony={ceremony} text={text} />;
  const cue = section.cue.trim();
  const body = section.body.trim();

  return (
    <section
      className="ceremony-doc__section"
      data-color={colorOrNone(section.color) || undefined}
    >
      <header className="ceremony-doc__section-head">
        <h2>{fill(section.title)}</h2>
        <span className="ceremony-doc__meta">
          {section.speaker ? <span>{fill(section.speaker)}</span> : null}
          {showTimings && offset !== undefined ? (
            <span>
              {formatMinutes(offset)} · {formatMinutes(section.minutes)}
            </span>
          ) : null}
        </span>
      </header>
      {showCues && cue ? (
        <p
          className="ceremony-doc__cue"
          data-color={colorOrNone(section.cueColor) || DEFAULT_CUE_COLOR}
        >
          <strong>Cue:</strong> {fill(cue)}
        </p>
      ) : null}
      {body ? (
        <div className="ceremony-doc__body">
          <ScriptBody ceremony={ceremony} text={body} />
        </div>
      ) : null}
    </section>
  );
};

const ScriptLayout = ({ ceremony }: { ceremony: Ceremony }) => {
  const sections = ceremony.sections.filter((section) => section.enabled);
  const offsets = startOffsets(ceremony.sections);
  const names = coupleNames(ceremony);
  const date = formatCeremonyDate(ceremony.ceremonyDate);
  const details = [date, ceremony.ceremonyTime, ceremony.venue]
    .map((item) => item.trim())
    .filter(Boolean);

  return (
    <>
      <header className="ceremony-doc__cover">
        <span className="ceremony-doc__eyebrow">Ceremony script</span>
        <h1>{names || ceremony.title}</h1>
        {details.length > 0 ? <p>{details.join(" · ")}</p> : null}
        {ceremony.officiant ? <p>Officiant: {ceremony.officiant}</p> : null}
        {ceremony.printSettings.showTimings ? (
          <p>Run time about {formatMinutes(totalMinutes(ceremony.sections))}</p>
        ) : null}
      </header>
      {sections.map((section) => (
        <ScriptSection
          ceremony={ceremony}
          key={section.id}
          offset={offsets.get(section.id)}
          section={section}
        />
      ))}
      {ceremony.notes.trim() ? (
        <section className="ceremony-doc__section ceremony-doc__notes">
          <h2>Notes</h2>
          <Paragraphs ceremony={ceremony} text={ceremony.notes} />
        </section>
      ) : null}
    </>
  );
};

/** Guest-facing order of service: names, date, and the running order. */
/** Officiant-only sections that guests never see in the program. */
const PROGRAM_HIDDEN_TYPES = new Set(["announcements"]);

/** Guests already know the officiant leads; name anyone else who speaks. */
const showsSpeaker = (speaker: string): boolean => {
  const name = speaker.trim().toLowerCase();
  return name !== "" && name !== "officiant" && name !== "{{officiant}}";
};

/** A ceremony detail, or a marked [Label] when it is still blank. */
const Detail = ({ label, value }: { label: string; value: string }) =>
  value.trim() ? (
    <>{value.trim()}</>
  ) : (
    <span className="ceremony-doc__var is-missing">[{label}]</span>
  );

const ProgramLayout = ({ ceremony }: { ceremony: Ceremony }) => {
  const sections = ceremony.sections.filter(
    (section) => section.enabled && !PROGRAM_HIDDEN_TYPES.has(section.type)
  );
  const fill = (text: string) => <Filled ceremony={ceremony} text={text} />;
  const date = formatCeremonyDate(ceremony.ceremonyDate);

  return (
    <div className="ceremony-doc__program">
      <span className="ceremony-doc__eyebrow">The marriage of</span>
      <h1>
        <Detail label="Partner one" value={ceremony.partnerOne} />
        <span className="ceremony-doc__amp">&amp;</span>
        <Detail label="Partner two" value={ceremony.partnerTwo} />
      </h1>
      <p>
        <Detail label="Date" value={date} />
        {" · "}
        <Detail label="Time" value={ceremony.ceremonyTime} />
      </p>
      <p>
        <Detail label="Venue" value={ceremony.venue} />
      </p>
      <hr />
      <h2>Order of Ceremony</h2>
      <ol className="ceremony-doc__order">
        {sections.map((section) => (
          <li key={section.id}>
            <span>{fill(section.title)}</span>
            {showsSpeaker(section.speaker) ? (
              <em>{fill(section.speaker)}</em>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="ceremony-doc__officiant">
        Officiated by <Detail label="Officiant" value={ceremony.officiant} />
      </p>
    </div>
  );
};

export const CeremonyDocument = ({ ceremony }: { ceremony: Ceremony }) => (
  <article
    className="ceremony-doc"
    data-font-size={ceremony.printSettings.fontSize}
    data-layout={ceremony.printSettings.layout}
  >
    {ceremony.printSettings.layout === "program" ? (
      <ProgramLayout ceremony={ceremony} />
    ) : (
      <ScriptLayout ceremony={ceremony} />
    )}
  </article>
);
