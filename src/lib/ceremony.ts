/**
 * Ceremony builder: shared types, the section catalog, starter templates,
 * and helpers for filling in names and timing the script.
 *
 * Script text may use placeholders that fill in from the ceremony details:
 * {{partnerOne}}, {{partnerTwo}}, {{officiant}}, {{venue}}, {{date}}.
 */

export type CeremonyStyle =
  | "modern"
  | "traditional"
  | "interfaith"
  | "elopement"
  | "custom";

export type CeremonyLayout = "script" | "program";
export type CeremonyFontSize = "regular" | "large" | "xlarge";
/** The printed page: US Letter, or a 6 × 9 inch card. */
export type CeremonyPaperSize = "letter" | "card-6x9";

export interface CeremonySection {
  body: string;
  /** A color tag for the whole section ("" for none). */
  color: string;
  cue: string;
  /** The color of the cue at the top of the section ("" for the default). */
  cueColor: string;
  enabled: boolean;
  id: string;
  minutes: number;
  speaker: string;
  title: string;
  type: string;
}

export interface CeremonyPrintSettings {
  fontSize: CeremonyFontSize;
  layout: CeremonyLayout;
  paperSize: CeremonyPaperSize;
  showCues: boolean;
  showTimings: boolean;
}

export interface Ceremony {
  ceremonyDate: string | null;
  ceremonyTime: string;
  createdAt: string;
  createdBy: string;
  id: string;
  notes: string;
  officiant: string;
  partnerOne: string;
  partnerTwo: string;
  printSettings: CeremonyPrintSettings;
  sections: CeremonySection[];
  status: "draft" | "final";
  style: CeremonyStyle;
  targetMinutes: number;
  title: string;
  updatedAt: string;
  venue: string;
}

export interface CeremonySummary {
  ceremonyDate: string | null;
  id: string;
  partnerOne: string;
  partnerTwo: string;
  sectionCount: number;
  status: "draft" | "final";
  title: string;
  updatedAt: string;
}

export type ReadingTradition =
  | "secular"
  | "christian"
  | "jewish"
  | "interfaith"
  | "literary"
  | "blessing";

export interface CeremonyReading {
  author: string;
  body: string;
  createdAt: string;
  id: string;
  isCustom: boolean;
  title: string;
  tradition: ReadingTradition;
}

export interface CeremonyApiBody {
  ceremonies?: CeremonySummary[];
  ceremony?: Ceremony;
  draft?: string;
  error?: string;
  ok: boolean;
  reading?: CeremonyReading;
  readings?: CeremonyReading[];
}

/** Section fields the AI can draft. */
export type DraftField = "body" | "cue" | "title";

export const STYLE_LABELS: Record<CeremonyStyle, string> = {
  custom: "Start blank",
  elopement: "Short & sweet",
  interfaith: "Interfaith",
  modern: "Modern, non-religious",
  traditional: "Traditional",
};

export const TRADITION_LABELS: Record<ReadingTradition, string> = {
  blessing: "Blessing",
  christian: "Christian",
  interfaith: "Interfaith",
  jewish: "Jewish",
  literary: "Poetry & literature",
  secular: "Secular",
};

export const PLACEHOLDERS = [
  { key: "partnerOne", label: "Partner one" },
  { key: "partnerTwo", label: "Partner two" },
  { key: "officiant", label: "Officiant" },
  { key: "venue", label: "Venue" },
  { key: "date", label: "Date" },
] as const;

interface SectionBlueprint {
  body: string;
  cue: string;
  label: string;
  minutes: number;
  speaker: string;
  title: string;
}

/** Every kind of section Tandra can add, with a sensible starting draft. */
export const SECTION_CATALOG: Record<string, SectionBlueprint> = {
  announcements: {
    body: "Welcome, everyone. Before we begin, {{partnerOne}} and {{partnerTwo}} ask that you silence your phones and put away your cameras. Their photographer will capture every moment, so you can simply be here with them.",
    cue: "Officiant stands at the front, facing guests, about five minutes before the start time.",
    label: "Housekeeping",
    minutes: 1,
    speaker: "Officiant",
    title: "Housekeeping",
  },
  charge: {
    body: "{{partnerOne}} and {{partnerTwo}}, marriage asks a lot of two people. It asks you to be patient when you are tired, generous when you feel shortchanged, and honest when it would be easier to stay quiet. It also gives back more than it asks: a partner who knows you, a home you build together, and someone to laugh with for the rest of your life.",
    cue: "",
    label: "Charge to the couple",
    minutes: 2,
    speaker: "Officiant",
    title: "Charge to the Couple",
  },
  custom: {
    body: "",
    cue: "",
    label: "Custom section",
    minutes: 1,
    speaker: "",
    title: "New Section",
  },
  intent: {
    body: "{{partnerOne}}, do you come here freely, to give yourself to {{partnerTwo}} in marriage? Will you love, honor, and support them, in good times and in hard ones, for as long as you both shall live?\n\n(I do.)\n\n{{partnerTwo}}, do you come here freely, to give yourself to {{partnerOne}} in marriage? Will you love, honor, and support them, in good times and in hard ones, for as long as you both shall live?\n\n(I do.)",
    cue: "Couple faces each other and joins hands.",
    label: "Declaration of intent",
    minutes: 1,
    speaker: "Officiant",
    title: "Declaration of Intent",
  },
  introduction: {
    body: "Please be seated.\n\nGood afternoon, and welcome. We are gathered here at {{venue}} to celebrate the marriage of {{partnerOne}} and {{partnerTwo}}. Thank you for coming. Many of you have traveled to be here, and every one of you has helped make them who they are today.",
    cue: "After the couple reaches the front.",
    label: "Welcome",
    minutes: 2,
    speaker: "Officiant",
    title: "Welcome",
  },
  kiss: {
    body: "You may now kiss!",
    cue: "Officiant steps aside so photos are clear.",
    label: "The kiss",
    minutes: 0.5,
    speaker: "Officiant",
    title: "The Kiss",
  },
  pronouncement: {
    body: "{{partnerOne}} and {{partnerTwo}}, you have made your promises to each other in front of the people who love you most. By the authority given to me, it is my joy to pronounce you married.",
    cue: "",
    label: "Pronouncement",
    minutes: 0.5,
    speaker: "Officiant",
    title: "Pronouncement",
  },
  presentation: {
    body: "Friends and family, it is my honor to present, for the first time as a married couple, {{partnerOne}} and {{partnerTwo}}!",
    cue: "Couple turns to face guests. Cue recessional music.",
    label: "Presentation",
    minutes: 0.5,
    speaker: "Officiant",
    title: "Presentation of the Couple",
  },
  processional: {
    body: "",
    cue: "Music begins. Officiant asks guests to rise. Wedding party enters, then {{partnerOne}} and {{partnerTwo}}.",
    label: "Processional",
    minutes: 3,
    speaker: "",
    title: "Processional",
  },
  reading: {
    body: "",
    cue: "Reader comes forward when introduced, then returns to their seat.",
    label: "Reading",
    minutes: 2,
    speaker: "Reader",
    title: "Reading",
  },
  recessional: {
    body: "",
    cue: "Couple exits first, then the wedding party in pairs, then the officiant.",
    label: "Recessional",
    minutes: 2,
    speaker: "",
    title: "Recessional",
  },
  rings: {
    body: "Rings are a circle, with no beginning and no end. May they remind you, every time you see them, of the promises you make today.\n\n{{partnerOne}}, please place the ring on {{partnerTwo}}'s hand and repeat after me: With this ring, I marry you, and I give you my love, today and every day.\n\n{{partnerTwo}}, please place the ring on {{partnerOne}}'s hand and repeat after me: With this ring, I marry you, and I give you my love, today and every day.",
    cue: "Ring holder brings the rings forward.",
    label: "Ring exchange",
    minutes: 2,
    speaker: "Officiant",
    title: "Exchange of Rings",
  },
  ritual: {
    body: "{{partnerOne}} and {{partnerTwo}} have chosen a unity ritual to show two lives joining as one. As they take part, we hold them in our hearts.",
    cue: "Table with ritual items set to the officiant's left before guests arrive.",
    label: "Unity ritual",
    minutes: 3,
    speaker: "Officiant",
    title: "Unity Ritual",
  },
  story: {
    body: "{{partnerOne}} and {{partnerTwo}} met …\n\n[Tell how they met, what made them sure, and one small detail guests will recognize.]",
    cue: "",
    label: "Their story",
    minutes: 3,
    speaker: "Officiant",
    title: "Their Story",
  },
  vows: {
    body: "{{partnerOne}} and {{partnerTwo}} have written their own vows.\n\n{{partnerOne}}, when you are ready.\n\n[Vows]\n\n{{partnerTwo}}, when you are ready.\n\n[Vows]",
    cue: "Hand each partner their vow card.",
    label: "Vows",
    minutes: 4,
    speaker: "Couple",
    title: "Vows",
  },
};

export const SECTION_TYPES = Object.keys(SECTION_CATALOG);

export const newSectionId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `section-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const createSection = (
  type: string,
  overrides: Partial<CeremonySection> = {}
): CeremonySection => {
  const blueprint = SECTION_CATALOG[type] ?? SECTION_CATALOG.custom;
  return {
    body: blueprint.body,
    color: "",
    cue: blueprint.cue,
    cueColor: "",
    enabled: true,
    id: newSectionId(),
    minutes: blueprint.minutes,
    speaker: blueprint.speaker,
    title: blueprint.title,
    type: SECTION_CATALOG[type] ? type : "custom",
    ...overrides,
  };
};

const TEMPLATE_ORDER: Record<CeremonyStyle, string[]> = {
  custom: ["processional", "introduction", "vows", "pronouncement"],
  elopement: [
    "introduction",
    "vows",
    "rings",
    "pronouncement",
    "kiss",
    "presentation",
  ],
  interfaith: [
    "announcements",
    "processional",
    "introduction",
    "reading",
    "story",
    "ritual",
    "intent",
    "vows",
    "rings",
    "reading",
    "pronouncement",
    "kiss",
    "presentation",
    "recessional",
  ],
  modern: [
    "announcements",
    "processional",
    "introduction",
    "story",
    "reading",
    "charge",
    "intent",
    "vows",
    "rings",
    "pronouncement",
    "kiss",
    "presentation",
    "recessional",
  ],
  traditional: [
    "processional",
    "introduction",
    "reading",
    "charge",
    "intent",
    "vows",
    "rings",
    "ritual",
    "pronouncement",
    "kiss",
    "presentation",
    "recessional",
  ],
};

const ELOPEMENT_WELCOME =
  "We are here, in this beautiful place, because {{partnerOne}} and {{partnerTwo}} want to make a promise to each other. Nothing more is needed than the two of them, and the love they bring.";

const TRADITIONAL_VOWS =
  "{{partnerOne}}, please repeat after me: I, {{partnerOne}}, take you, {{partnerTwo}}, to be my spouse, to have and to hold from this day forward, for better, for worse, for richer, for poorer, in sickness and in health, to love and to cherish, for as long as we both shall live.\n\n{{partnerTwo}}, please repeat after me: I, {{partnerTwo}}, take you, {{partnerOne}}, to be my spouse, to have and to hold from this day forward, for better, for worse, for richer, for poorer, in sickness and in health, to love and to cherish, for as long as we both shall live.";

export const buildTemplateSections = (
  style: CeremonyStyle
): CeremonySection[] =>
  TEMPLATE_ORDER[style].map((type) => {
    if (style === "elopement" && type === "introduction") {
      return createSection(type, { body: ELOPEMENT_WELCOME, cue: "" });
    }
    if (style === "traditional" && type === "vows") {
      return createSection(type, { body: TRADITIONAL_VOWS, speaker: "" });
    }
    return createSection(type);
  });

export const DEFAULT_PRINT_SETTINGS: CeremonyPrintSettings = {
  fontSize: "large",
  layout: "script",
  paperSize: "letter",
  showCues: true,
  showTimings: false,
};

export const TARGET_MINUTES_BY_STYLE: Record<CeremonyStyle, number> = {
  custom: 20,
  elopement: 10,
  interfaith: 30,
  modern: 25,
  traditional: 25,
};

export const formatCeremonyDate = (isoDate: string | null): string => {
  if (!isoDate) {
    return "";
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!(year && month && day)) {
    return isoDate;
  }
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    weekday: "long",
    year: "numeric",
  });
};

type PlaceholderSource = Pick<
  Ceremony,
  "ceremonyDate" | "officiant" | "partnerOne" | "partnerTwo" | "venue"
>;

const PLACEHOLDER_PATTERN = /\{\{\s*(\w+)\s*\}\}/g;

const placeholderValues = (
  source: PlaceholderSource
): Record<string, string> => ({
  date: formatCeremonyDate(source.ceremonyDate),
  officiant: source.officiant,
  partnerOne: source.partnerOne,
  partnerTwo: source.partnerTwo,
  venue: source.venue,
});

export type PlaceholderStatus = "filled" | "missing" | "unknown";

export interface TextPart {
  /** Placeholder key, when this part is a {{placeholder}}. */
  key?: string;
  /** Friendly name of the placeholder, such as "Partner one". */
  label?: string;
  /** The original text, exactly as typed. */
  raw: string;
  status?: PlaceholderStatus;
  /** The ceremony detail the placeholder stands for (trimmed). */
  value?: string;
}

/**
 * Splits text into plain runs and {{placeholder}} tokens, each marked with
 * whether the ceremony detail behind it is filled, blank, or unknown. Joining
 * every `raw` gives back the original text.
 */
export const splitPlaceholders = (
  text: string,
  source: PlaceholderSource
): TextPart[] => {
  const values = placeholderValues(source);
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      parts.push({ raw: text.slice(cursor, start) });
    }
    const key = match[1] ?? "";
    const placeholder = PLACEHOLDERS.find((entry) => entry.key === key);
    const value = values[key]?.trim() ?? "";
    let status: PlaceholderStatus = "unknown";
    if (placeholder) {
      status = value ? "filled" : "missing";
    }
    parts.push({
      key,
      label: placeholder?.label,
      raw: match[0],
      status,
      value,
    });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    parts.push({ raw: text.slice(cursor) });
  }
  return parts;
};

/** Swaps {{placeholders}} for the ceremony's details. Unknown keys stay. */
export const fillPlaceholders = (
  text: string,
  source: PlaceholderSource
): string => {
  const values = placeholderValues(source);
  return text.replaceAll(PLACEHOLDER_PATTERN, (match, key: string) => {
    const value = values[key];
    return value?.trim() ? value : match;
  });
};

const placeholdersWithStatus = (
  sections: CeremonySection[],
  source: PlaceholderSource,
  status: PlaceholderStatus
): string[] => {
  const found = new Set<string>();
  for (const section of sections) {
    if (!section.enabled) {
      continue;
    }
    const text = `${section.title}\n${section.body}\n${section.cue}\n${section.speaker}`;
    for (const part of splitPlaceholders(text, source)) {
      if (part.status === status && part.key) {
        found.add(part.key);
      }
    }
  }
  return [...found];
};

/** Known placeholders still unfilled because a ceremony detail is blank. */
export const missingPlaceholders = (
  sections: CeremonySection[],
  source: PlaceholderSource
): string[] => placeholdersWithStatus(sections, source, "missing");

/** {{placeholders}} that match no ceremony detail, such as a typo. */
export const unknownPlaceholders = (
  sections: CeremonySection[],
  source: PlaceholderSource
): string[] => placeholdersWithStatus(sections, source, "unknown");

const BRACKET_NOTE_PATTERN = /\[[^\]\n]+\]/;

/** Headings of enabled sections that still hold [bracket notes] to replace. */
export const unfinishedNotes = (sections: CeremonySection[]): string[] =>
  sections
    .filter(
      (section) => section.enabled && BRACKET_NOTE_PATTERN.test(section.body)
    )
    .map((section) => section.title);

export const totalMinutes = (sections: CeremonySection[]): number =>
  sections.reduce(
    (sum, section) => (section.enabled ? sum + section.minutes : sum),
    0
  );

export const formatMinutes = (minutes: number): string => {
  if (minutes < 1) {
    return `${Math.round(minutes * 60)} sec`;
  }
  const whole = Math.floor(minutes);
  return minutes - whole >= 0.5 ? `${whole}½ min` : `${whole} min`;
};

/** Running start time of each enabled section, in minutes from the top. */
export const startOffsets = (
  sections: CeremonySection[]
): Map<string, number> => {
  const offsets = new Map<string, number>();
  let elapsed = 0;
  for (const section of sections) {
    if (!section.enabled) {
      continue;
    }
    offsets.set(section.id, elapsed);
    elapsed += section.minutes;
  }
  return offsets;
};

export const coupleNames = (
  ceremony: Pick<Ceremony, "partnerOne" | "partnerTwo">
): string => {
  const names = [ceremony.partnerOne, ceremony.partnerTwo]
    .map((name) => name.trim())
    .filter(Boolean);
  return names.join(" & ");
};

export const moveItem = <T>(items: T[], from: number, to: number): T[] => {
  if (to < 0 || to >= items.length || from === to) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) {
    next.splice(to, 0, moved);
  }
  return next;
};
