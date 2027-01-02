/**
 * The ceremony as a real PDF (US Letter or a 6 × 9 card), built in the browser with
 * react-pdf. Same words, order and settings as the page: officiant script
 * or guest program, text size, cues and timings.
 *
 * Type: IBM Plex Serif for what is read aloud and for names; Hanken Grotesk
 * for small labels, cues and page furniture.
 *
 * Load this file lazily: react-pdf is large and only needed for the PDF.
 */
import hanken400Italic from "@fontsource/hanken-grotesk/files/hanken-grotesk-latin-400-italic.woff?url";
import hanken400 from "@fontsource/hanken-grotesk/files/hanken-grotesk-latin-400-normal.woff?url";
import hanken600 from "@fontsource/hanken-grotesk/files/hanken-grotesk-latin-600-normal.woff?url";
import plex300Italic from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-300-italic.woff?url";
import plex300 from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-300-normal.woff?url";
import plex400Italic from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-italic.woff?url";
import plex400 from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-normal.woff?url";
import plex500 from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-500-normal.woff?url";
// This whole file is loaded with import() when the PDF button is pressed.
// oxlint-disable-next-line react-doctor/prefer-dynamic-import
import {
  Document,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
  pdf,
} from "@react-pdf/renderer";

import type {
  Ceremony,
  CeremonyFontSize,
  CeremonyPaperSize,
  CeremonySection,
} from "../../../../lib/ceremony";
import {
  coupleNames,
  formatCeremonyDate,
  formatMinutes,
  splitPlaceholders,
  startOffsets,
  totalMinutes,
} from "../../../../lib/ceremony";
import {
  COLOR_SWATCHES,
  DEFAULT_CUE_COLOR,
  colorOrNone,
  scriptBlocks,
  splitHighlights,
} from "../../../../lib/ceremony-text";
import type { CeremonyColor } from "../../../../lib/ceremony-text";

const SANS = "Hanken Grotesk";
const SERIF = "IBM Plex Serif";

Font.register({
  family: SANS,
  fonts: [
    { fontWeight: 400, src: hanken400 },
    { fontStyle: "italic", fontWeight: 400, src: hanken400Italic },
    { fontWeight: 600, src: hanken600 },
  ],
});
Font.register({
  family: SERIF,
  fonts: [
    { fontWeight: 300, src: plex300 },
    { fontStyle: "italic", fontWeight: 300, src: plex300Italic },
    { fontWeight: 400, src: plex400 },
    { fontStyle: "italic", fontWeight: 400, src: plex400Italic },
    { fontWeight: 500, src: plex500 },
  ],
});
// Keep words whole; the default hyphenation splits names.
Font.registerHyphenationCallback((word) => [word]);

/** Body size in points, matching the page's A A A buttons. */
const BODY_PT: Record<CeremonyFontSize, number> = {
  large: 14.5,
  regular: 12,
  xlarge: 18,
};

/** Small labels (number, speaker, timing) grow with the body text. */
const labelSize = (size: number): number => Math.max(8, size * 0.62);

const INK = "#1f211e";
const MUTED = "#6b6f68";
const FAINT = "#a3a69e";
const RULE = "#d8d6cc";
const ACCENT = "#2f5d4a";
const POINTS_PER_INCH = 72;

/** Page size and margins in points; `scale` shrinks cover and program type. */
interface PaperSpec {
  /** Body text in points for each text size button. */
  bodyPt: Record<CeremonyFontSize, number>;
  /** Tight spacing and no cover page, to use as few pages as it can. */
  compact: boolean;
  footerBottom: number;
  marginBottom: number;
  marginTop: number;
  marginX: number;
  scale: number;
  size: "LETTER" | [number, number];
}

const PAPER: Record<CeremonyPaperSize, PaperSpec> = {
  "card-6x9": {
    // 10.5 pt is the smallest body text that still reads well aloud.
    bodyPt: { large: 11.5, regular: 10.5, xlarge: 13 },
    compact: true,
    footerBottom: 16,
    marginBottom: 40,
    marginTop: 30,
    marginX: 30,
    scale: 0.75,
    size: [6 * POINTS_PER_INCH, 9 * POINTS_PER_INCH],
  },
  letter: {
    bodyPt: BODY_PT,
    compact: false,
    footerBottom: 36,
    marginBottom: 80,
    marginTop: 64,
    marginX: 72,
    scale: 1,
    size: "LETTER",
  },
};

const pageStyle = (paper: PaperSpec) => ({
  paddingBottom: paper.marginBottom,
  paddingHorizontal: paper.marginX,
  paddingTop: paper.marginTop,
});

const styles = StyleSheet.create({
  body: {
    fontFamily: SERIF,
    fontWeight: 400,
  },
  centered: { alignItems: "center", textAlign: "center" },
  cue: {
    borderLeftColor: ACCENT,
    borderLeftWidth: 1.5,
    color: MUTED,
    fontFamily: SANS,
    fontStyle: "italic",
    lineHeight: 1.45,
    marginBottom: 10,
    paddingLeft: 10,
  },
  footer: {
    borderTopColor: RULE,
    borderTopWidth: 0.5,
    color: FAINT,
    flexDirection: "row",
    fontFamily: SANS,
    fontSize: 8,
    justifyContent: "space-between",
    letterSpacing: 0.6,
    paddingTop: 8,
    position: "absolute",
  },
  label: {
    color: MUTED,
    fontFamily: SANS,
    fontSize: 8,
    fontWeight: 600,
    letterSpacing: 1.6,
    textTransform: "uppercase",
  },
  ornament: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    marginVertical: 22,
  },
  ornamentDot: {
    backgroundColor: ACCENT,
    height: 3,
    marginHorizontal: 8,
    transform: "rotate(45deg)",
    width: 3,
  },
  ornamentLine: { backgroundColor: RULE, height: 0.5, width: 56 },
  page: {
    color: INK,
    fontFamily: SERIF,
  },
  sectionHead: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  sectionTitle: {
    fontFamily: SERIF,
    fontWeight: 500,
    lineHeight: 1.25,
    marginBottom: 8,
  },
});

/** Placeholders filled in; a blank detail prints as [Partner one]. */
const fill = (text: string, ceremony: Ceremony): string =>
  splitPlaceholders(text, ceremony)
    .map((part) => {
      if (part.status === "filled") {
        return part.value ?? "";
      }
      if (part.status === "missing") {
        return `[${part.label}]`;
      }
      return part.raw;
    })
    .join("");

/** One paragraph with its highlights as marker color behind the words. */
const MarkedText = ({
  ceremony,
  text,
}: {
  ceremony: Ceremony;
  text: string;
}) => (
  <>
    {splitHighlights(text).map((run, index) =>
      run.highlight ? (
        <Text
          // oxlint-disable-next-line no-array-index-key
          key={`${index}-${run.text.slice(0, 12)}`}
          style={{ backgroundColor: COLOR_SWATCHES[run.highlight].tint }}
        >
          {fill(run.text, ceremony)}
        </Text>
      ) : (
        fill(run.text, ceremony)
      )
    )}
  </>
);

/** A cue as a box in its own color: tint behind, a thick stripe, ink text. */
const cueStyle = (color: CeremonyColor, size: number) => [
  styles.cue,
  {
    backgroundColor: COLOR_SWATCHES[color].tint,
    borderLeftColor: COLOR_SWATCHES[color].ink,
    borderLeftWidth: 3,
    color: COLOR_SWATCHES[color].ink,
    fontSize: size,
    fontStyle: "normal" as const,
    paddingBottom: 2,
    paddingRight: 5,
    paddingTop: 2,
    paddingLeft: 6,
  },
];

/** The bold label that starts each cue. */
const CueLabel = () => (
  <Text style={{ fontWeight: 600, letterSpacing: 0.8 }}>CUE </Text>
);

const paragraphs = (text: string): string[] =>
  text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

const orBlank = (value: string, label: string): string =>
  value.trim() || `[${label}]`;

const Ornament = ({ scale = 1 }: { scale?: number }) => (
  <View style={[styles.ornament, { marginVertical: 22 * scale }]}>
    <View style={styles.ornamentLine} />
    <View style={styles.ornamentDot} />
    <View style={styles.ornamentLine} />
  </View>
);

const Footer = ({ label, paper }: { label: string; paper: PaperSpec }) => (
  <View
    fixed
    style={[
      styles.footer,
      { bottom: paper.footerBottom, left: paper.marginX, right: paper.marginX },
    ]}
  >
    <Text>{label.toUpperCase()}</Text>
    <Text
      render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
    />
  </View>
);

/** Partner one, ampersand, partner two, stacked like an invitation. */
const Names = ({ ceremony, size }: { ceremony: Ceremony; size: number }) => (
  <View style={styles.centered}>
    <Text style={{ fontSize: size, fontWeight: 300, lineHeight: 1.15 }}>
      {orBlank(ceremony.partnerOne, "Partner one")}
    </Text>
    <Text
      style={{
        color: ACCENT,
        fontSize: size * 0.6,
        fontStyle: "italic",
        fontWeight: 300,
        lineHeight: 1.3,
      }}
    >
      &amp;
    </Text>
    <Text style={{ fontSize: size, fontWeight: 300, lineHeight: 1.15 }}>
      {orBlank(ceremony.partnerTwo, "Partner two")}
    </Text>
  </View>
);

/** Spacing for one section, as multiples of the body size. */
const sectionSpacing = (compact: boolean) =>
  compact
    ? { cueGap: 4, gap: 1.1, line: 1.32, paragraph: 0.42, title: 1.2 }
    : { cueGap: 10, gap: 2, line: 1.45, paragraph: 0.72, title: 1.45 };

const ScriptSection = ({
  ceremony,
  compact,
  number,
  offset,
  section,
  size,
}: {
  ceremony: Ceremony;
  compact: boolean;
  number: number;
  offset: number | undefined;
  section: CeremonySection;
  size: number;
}) => {
  const { showCues, showTimings } = ceremony.printSettings;
  const cue = section.cue.trim();
  const sectionColor = colorOrNone(section.color);
  const speaker = section.speaker ? fill(section.speaker, ceremony) : "";
  const timing =
    showTimings && offset !== undefined
      ? `${offset === 0 ? "Start" : formatMinutes(offset)}  ·  ${formatMinutes(section.minutes)}`
      : "";
  const space = sectionSpacing(compact);
  const cueSize = Math.max(9, size * 0.8);
  const cueLook = (color: CeremonyColor) => [
    ...cueStyle(color, cueSize),
    compact ? { lineHeight: 1.22, marginBottom: space.cueGap } : {},
  ];

  return (
    // A section never splits across two pages.
    <View
      style={[
        { marginBottom: size * space.gap },
        sectionColor
          ? {
              borderLeftColor: COLOR_SWATCHES[sectionColor].ink,
              borderLeftWidth: 2,
              marginLeft: -14,
              paddingLeft: 12,
            }
          : {},
      ]}
      wrap={false}
    >
      <View>
        <View style={[styles.sectionHead, compact ? { marginBottom: 2 } : {}]}>
          <Text
            style={[styles.label, { color: ACCENT, fontSize: labelSize(size) }]}
          >
            {String(number).padStart(2, "0")}
            {speaker ? `   ${speaker}` : ""}
          </Text>
          {timing ? (
            <Text style={[styles.label, { fontSize: labelSize(size) }]}>
              {timing}
            </Text>
          ) : null}
        </View>
        <Text
          style={[
            styles.sectionTitle,
            { fontSize: size * space.title },
            compact ? { marginBottom: 4 } : {},
          ]}
        >
          {fill(section.title, ceremony)}
        </Text>
      </View>
      {showCues && cue ? (
        <Text
          style={cueLook(colorOrNone(section.cueColor) || DEFAULT_CUE_COLOR)}
        >
          <CueLabel />
          {fill(cue, ceremony)}
        </Text>
      ) : null}
      {scriptBlocks(section.body).map((block, index) => {
        const key = `${index}-${block.text.slice(0, 16)}`;
        if (block.kind === "cue") {
          return showCues ? (
            <Text key={key} style={cueLook(block.color)}>
              <CueLabel />
              <MarkedText ceremony={ceremony} text={block.text} />
            </Text>
          ) : null;
        }
        return (
          <Text
            key={key}
            style={[
              styles.body,
              // Set the size here so the line height follows it.
              {
                fontSize: size,
                lineHeight: space.line,
                marginBottom: size * space.paragraph,
              },
            ]}
          >
            <MarkedText ceremony={ceremony} text={block.text} />
          </Text>
        );
      })}
    </View>
  );
};

const ScriptPdf = ({
  ceremony,
  paper,
}: {
  ceremony: Ceremony;
  paper: PaperSpec;
}) => {
  const size = paper.bodyPt[ceremony.printSettings.fontSize];
  const { compact, scale } = paper;
  const sections = ceremony.sections.filter((section) => section.enabled);
  const offsets = startOffsets(ceremony.sections);
  const names = coupleNames(ceremony) || ceremony.title;
  const date = formatCeremonyDate(ceremony.ceremonyDate);
  const when = [date, ceremony.ceremonyTime].map((item) => item.trim());
  const facts = [
    ceremony.officiant ? `Officiant  ${ceremony.officiant}` : "",
    ceremony.printSettings.showTimings
      ? `Run time  about ${formatMinutes(totalMinutes(ceremony.sections))}`
      : "",
    `${sections.length} parts`,
  ].filter(Boolean);

  const place = [
    when.filter(Boolean).join("  ·  ") || "[Date]",
    orBlank(ceremony.venue, "Venue"),
  ].join("  ·  ");

  return (
    <>
      {/* A card has no cover page: a short header starts the script. */}
      {compact ? null : (
        <Page size={paper.size} style={[styles.page, pageStyle(paper)]}>
          <View
            style={[styles.centered, { flexGrow: 1, justifyContent: "center" }]}
          >
            <Text style={styles.label}>Ceremony script</Text>
            <Ornament scale={scale} />
            <Names ceremony={ceremony} size={40 * scale} />
            <Ornament scale={scale} />
            <Text
              style={{ fontSize: 13 * scale, fontWeight: 400, lineHeight: 1.6 }}
            >
              {when.filter(Boolean).join("  ·  ") || "[Date]"}
            </Text>
            <Text
              style={{
                color: MUTED,
                fontSize: 13 * scale,
                fontStyle: "italic",
                fontWeight: 300,
                lineHeight: 1.6,
              }}
            >
              {orBlank(ceremony.venue, "Venue")}
            </Text>
            <View style={[styles.centered, { marginTop: 48 * scale }]}>
              {facts.map((fact) => (
                <Text key={fact} style={[styles.label, { lineHeight: 2.2 }]}>
                  {fact}
                </Text>
              ))}
            </View>
          </View>
        </Page>
      )}

      {/* The script */}
      <Page
        size={paper.size}
        style={[styles.page, pageStyle(paper), { fontSize: size }]}
      >
        {compact ? (
          <View
            style={{
              borderBottomColor: RULE,
              borderBottomWidth: 0.5,
              marginBottom: size * 1.1,
              paddingBottom: 8,
            }}
          >
            <Text style={[styles.label, { color: ACCENT }]}>
              Ceremony script
            </Text>
            <Text
              style={{
                fontSize: size * 1.6,
                fontWeight: 300,
                lineHeight: 1.2,
                marginTop: 3,
              }}
            >
              {names}
            </Text>
            <Text
              style={{
                color: MUTED,
                fontFamily: SANS,
                fontSize: labelSize(size),
                lineHeight: 1.5,
              }}
            >
              {[place, ...facts.map((fact) => fact.replace("  ", " "))].join(
                "  ·  "
              )}
            </Text>
          </View>
        ) : null}
        {sections.map((section, index) => (
          <ScriptSection
            ceremony={ceremony}
            compact={compact}
            key={section.id}
            number={index + 1}
            offset={offsets.get(section.id)}
            section={section}
            size={size}
          />
        ))}
        {ceremony.notes.trim() ? (
          <View style={{ marginTop: size }}>
            <Text
              style={[
                styles.label,
                { fontSize: labelSize(size), marginBottom: 8 },
              ]}
            >
              Notes
            </Text>
            {paragraphs(ceremony.notes).map((block, index) => (
              <Text
                // oxlint-disable-next-line no-array-index-key
                key={`${index}-${block.slice(0, 16)}`}
                style={[styles.cue, { fontSize: size * 0.85 }]}
              >
                {block}
              </Text>
            ))}
          </View>
        ) : null}
        <Footer label={names} paper={paper} />
      </Page>
    </>
  );
};

/** Officiant-only sections stay out of the guest program. */
const PROGRAM_HIDDEN_TYPES = new Set(["announcements"]);

const showsSpeaker = (speaker: string): boolean => {
  const name = speaker.trim().toLowerCase();
  return name !== "" && name !== "officiant" && name !== "{{officiant}}";
};

const ProgramPdf = ({
  ceremony,
  paper,
}: {
  ceremony: Ceremony;
  paper: PaperSpec;
}) => {
  const { scale } = paper;
  const sections = ceremony.sections.filter(
    (section) => section.enabled && !PROGRAM_HIDDEN_TYPES.has(section.type)
  );
  const date = formatCeremonyDate(ceremony.ceremonyDate);
  const when = [date, ceremony.ceremonyTime].map((item) => item.trim());
  // Fewer lines get more room, so short programs still fill the page.
  const rowGap = (sections.length > 12 ? 7 : 11) * scale;

  return (
    <Page size={paper.size} style={[styles.page, pageStyle(paper)]}>
      <View
        style={[styles.centered, { flexGrow: 1, justifyContent: "center" }]}
      >
        <Text style={styles.label}>Please join us for the marriage of</Text>
        <View style={{ marginTop: 22 * scale }}>
          <Names ceremony={ceremony} size={36 * scale} />
        </View>
        <Text
          style={{
            fontSize: 12 * scale,
            lineHeight: 1.6,
            marginTop: 18 * scale,
          }}
        >
          {when.filter(Boolean).join("  ·  ") || "[Date]"}
        </Text>
        <Text
          style={{
            color: MUTED,
            fontSize: 12 * scale,
            fontStyle: "italic",
            fontWeight: 300,
            lineHeight: 1.6,
          }}
        >
          {orBlank(ceremony.venue, "Venue")}
        </Text>

        <Ornament scale={scale} />
        <Text style={[styles.label, { marginBottom: 14 * scale }]}>
          Order of ceremony
        </Text>
        {sections.map((section) => (
          <View
            key={section.id}
            style={[styles.centered, { marginBottom: rowGap }]}
            wrap={false}
          >
            <Text
              style={{
                fontSize: 13 * scale,
                fontWeight: 400,
                lineHeight: 1.35,
              }}
            >
              {fill(section.title, ceremony)}
            </Text>
            {showsSpeaker(section.speaker) ? (
              <Text
                style={{
                  color: MUTED,
                  fontSize: 10 * scale,
                  fontStyle: "italic",
                  fontWeight: 300,
                }}
              >
                {fill(section.speaker, ceremony)}
              </Text>
            ) : null}
          </View>
        ))}
        <Ornament scale={scale} />
        <Text style={styles.label}>Officiated by</Text>
        <Text
          style={{
            fontSize: 13 * scale,
            fontStyle: "italic",
            fontWeight: 300,
            marginTop: 4,
          }}
        >
          {orBlank(ceremony.officiant, "Officiant")}
        </Text>
      </View>
    </Page>
  );
};

export const CeremonyPdf = ({ ceremony }: { ceremony: Ceremony }) => {
  const names = coupleNames(ceremony) || ceremony.title;
  const isProgram = ceremony.printSettings.layout === "program";
  const paper = PAPER[ceremony.printSettings.paperSize] ?? PAPER.letter;
  return (
    <Document
      author="Tandra Peters"
      title={`${names} · ${isProgram ? "Guest program" : "Ceremony script"}`}
    >
      {isProgram ? (
        <ProgramPdf ceremony={ceremony} paper={paper} />
      ) : (
        <ScriptPdf ceremony={ceremony} paper={paper} />
      )}
    </Document>
  );
};

/** File name such as "lexi-and-manny-ceremony-script.pdf". */
export const pdfFileName = (ceremony: Ceremony): string => {
  const names = (coupleNames(ceremony) || ceremony.title || "ceremony")
    .toLowerCase()
    .replaceAll("&", "and")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
  const kind =
    ceremony.printSettings.layout === "program"
      ? "guest-program"
      : "ceremony-script";
  const card = ceremony.printSettings.paperSize === "card-6x9" ? "-6x9" : "";
  return `${names || "ceremony"}-${kind}${card}.pdf`;
};

export const renderCeremonyPdf = async (ceremony: Ceremony): Promise<Blob> =>
  await pdf(<CeremonyPdf ceremony={ceremony} />).toBlob();
