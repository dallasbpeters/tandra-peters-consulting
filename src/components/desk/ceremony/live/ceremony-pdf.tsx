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
  large: 14,
  regular: 12.5,
  xlarge: 17,
};

const INK = "#1f211e";
const MUTED = "#6b6f68";
const FAINT = "#a3a69e";
const RULE = "#d8d6cc";
const ACCENT = "#2f5d4a";
const POINTS_PER_INCH = 72;

/** Page size and margins in points; `scale` shrinks cover and program type. */
interface PaperSpec {
  footerBottom: number;
  marginBottom: number;
  marginTop: number;
  marginX: number;
  scale: number;
  size: "LETTER" | [number, number];
}

const PAPER: Record<CeremonyPaperSize, PaperSpec> = {
  "card-6x9": {
    footerBottom: 22,
    marginBottom: 52,
    marginTop: 40,
    marginX: 40,
    scale: 0.75,
    size: [6 * POINTS_PER_INCH, 9 * POINTS_PER_INCH],
  },
  letter: {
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
    lineHeight: 1.45,
    marginBottom: 9,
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

const cueStyle = (color: CeremonyColor, size: number) => [
  styles.cue,
  { borderLeftColor: COLOR_SWATCHES[color].ink, fontSize: size },
];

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

const ScriptSection = ({
  ceremony,
  number,
  offset,
  section,
  size,
}: {
  ceremony: Ceremony;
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

  return (
    <View
      style={[
        { marginBottom: size * 2 },
        sectionColor
          ? {
              borderLeftColor: COLOR_SWATCHES[sectionColor].ink,
              borderLeftWidth: 2,
              marginLeft: -14,
              paddingLeft: 12,
            }
          : {},
      ]}
    >
      {/* Keep a heading with a few lines of what follows. */}
      <View minPresenceAhead={size * 5} wrap={false}>
        <View style={styles.sectionHead}>
          <Text style={[styles.label, { color: ACCENT }]}>
            {String(number).padStart(2, "0")}
            {speaker ? `   ${speaker}` : ""}
          </Text>
          {timing ? <Text style={styles.label}>{timing}</Text> : null}
        </View>
        <Text style={[styles.sectionTitle, { fontSize: size * 1.45 }]}>
          {fill(section.title, ceremony)}
        </Text>
      </View>
      {showCues && cue ? (
        <Text
          style={cueStyle(
            colorOrNone(section.cueColor) || DEFAULT_CUE_COLOR,
            size * 0.78
          )}
        >
          {fill(cue, ceremony)}
        </Text>
      ) : null}
      {scriptBlocks(section.body).map((block, index) => {
        const key = `${index}-${block.text.slice(0, 16)}`;
        if (block.kind === "cue") {
          return showCues ? (
            <Text key={key} style={cueStyle(block.color, size * 0.78)}>
              <MarkedText ceremony={ceremony} text={block.text} />
            </Text>
          ) : null;
        }
        return (
          <Text key={key} style={styles.body}>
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
  const size = BODY_PT[ceremony.printSettings.fontSize];
  const { scale } = paper;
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

  return (
    <>
      {/* Cover */}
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

      {/* The script */}
      <Page
        size={paper.size}
        style={[styles.page, pageStyle(paper), { fontSize: size }]}
      >
        {sections.map((section, index) => (
          <ScriptSection
            ceremony={ceremony}
            key={section.id}
            number={index + 1}
            offset={offsets.get(section.id)}
            section={section}
            size={size}
          />
        ))}
        {ceremony.notes.trim() ? (
          <View style={{ marginTop: size }}>
            <Text style={[styles.label, { marginBottom: 8 }]}>Notes</Text>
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
