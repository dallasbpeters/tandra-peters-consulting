/**
 * Ceremony builder storage for Tandra's Desk.
 *
 * Backed by its own Neon Postgres project (CEREMONY_DATABASE_URL). Two
 * tables: `ceremonies` (one row per ceremony, its ordered sections kept as a
 * JSONB array so a reorder is one atomic save) and `ceremony_readings` (the
 * readings library, seeded with public-domain texts plus Tandra's own).
 */
import { randomUUID } from "node:crypto";

import { neon } from "@neondatabase/serverless";

import { colorOrNone } from "../../src/lib/ceremony-text.js";

const MAX_SHORT = 200;
const MAX_NOTES = 4000;
const MAX_BODY = 12_000;
const MAX_SECTIONS = 60;
const MIN_TARGET_MINUTES = 1;
const MAX_TARGET_MINUTES = 180;
const MAX_SECTION_MINUTES = 60;
const LIST_LIMIT = 200;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STYLE_OPTIONS = new Set([
  "modern",
  "traditional",
  "interfaith",
  "elopement",
  "custom",
]);
const STATUS_OPTIONS = new Set(["draft", "final"]);
const TRADITION_OPTIONS = new Set([
  "secular",
  "christian",
  "jewish",
  "interfaith",
  "literary",
  "blessing",
]);
const LAYOUT_OPTIONS = new Set(["script", "program"]);
const FONT_SIZE_OPTIONS = new Set(["regular", "large", "xlarge"]);
const PAPER_SIZE_OPTIONS = new Set(["letter", "card-6x9"]);

export interface CeremonySection {
  body: string;
  color: string;
  cue: string;
  cueColor: string;
  enabled: boolean;
  id: string;
  minutes: number;
  speaker: string;
  title: string;
  type: string;
}

export interface CeremonyPrintSettings {
  fontSize: string;
  layout: string;
  paperSize: string;
  showCues: boolean;
  showTimings: boolean;
}

export interface CeremonyRecord {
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
  status: string;
  style: string;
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
  status: string;
  title: string;
  updatedAt: string;
}

export interface ReadingRecord {
  author: string;
  body: string;
  createdAt: string;
  id: string;
  isCustom: boolean;
  title: string;
  tradition: string;
}

export interface CeremonyBody {
  ceremonies?: CeremonySummary[];
  ceremony?: CeremonyRecord;
  /** AI-written text for one field (resource=draft). */
  draft?: string;
  error?: string;
  ok: boolean;
  reading?: ReadingRecord;
  readings?: ReadingRecord[];
}

export interface CeremonyResult {
  body: CeremonyBody;
  status: number;
}

type SqlRow = Record<string, unknown>;
type SqlClient = ReturnType<typeof neon<false, false>>;

export const readCeremonyDatabaseUrl = (
  env: Record<string, string | undefined> = process.env
): string | undefined =>
  env.CEREMONY_DATABASE_URL?.trim() || env.DATABASE_URL?.trim() || undefined;

const clientCache = new Map<string, SqlClient>();

const clientFor = (url: string): SqlClient => {
  const cached = clientCache.get(url);
  if (cached) {
    return cached;
  }
  const client = neon(url);
  clientCache.set(url, client);
  return client;
};

const runQuery = async (
  url: string,
  text: string,
  params: unknown[] = []
): Promise<SqlRow[]> =>
  (await clientFor(url).query(text, params)) as unknown as SqlRow[];

const ok = (body: Omit<CeremonyBody, "ok">, status = 200): CeremonyResult => ({
  body: { ...body, ok: true },
  status,
});

const fail = (error: string, status: number): CeremonyResult => ({
  body: { error, ok: false },
  status,
});

const missingDatabase = (): CeremonyResult =>
  fail("CEREMONY_DATABASE_URL is not set.", 500);

const trimTo = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

/** Like trimTo but keeps inner/edge newlines and spacing of long text. */
const clipText = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.slice(0, maxLength) : "";

const pick = (value: unknown, allowed: Set<string>, fallback: string) => {
  const candidate = trimTo(value, 40);
  return allowed.has(candidate) ? candidate : fallback;
};

const clampInt = (
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(parsed)));
};

/** Keeps half-minute precision for section timings. */
const clampMinutes = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return Math.min(MAX_SECTION_MINUTES, Math.round(parsed * 2) / 2);
};

export const normalizeSection = (raw: unknown): CeremonySection | null => {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const entry = raw as Record<string, unknown>;
  const title = trimTo(entry.title, MAX_SHORT);
  const type = trimTo(entry.type, 40) || "custom";
  return {
    body: clipText(entry.body, MAX_BODY),
    color: colorOrNone(entry.color),
    cue: clipText(entry.cue, MAX_NOTES),
    cueColor: colorOrNone(entry.cueColor),
    enabled: entry.enabled !== false,
    id: trimTo(entry.id, 64) || randomUUID(),
    minutes: clampMinutes(entry.minutes),
    speaker: trimTo(entry.speaker, MAX_SHORT),
    title: title || "Untitled section",
    type,
  };
};

export const normalizeSections = (raw: unknown): CeremonySection[] => {
  if (!Array.isArray(raw)) {
    return [];
  }
  const sections: CeremonySection[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_SECTIONS)) {
    const section = normalizeSection(item);
    if (!section) {
      continue;
    }
    if (seen.has(section.id)) {
      section.id = randomUUID();
    }
    seen.add(section.id);
    sections.push(section);
  }
  return sections;
};

export const normalizePrintSettings = (raw: unknown): CeremonyPrintSettings => {
  const entry =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    fontSize: pick(entry.fontSize, FONT_SIZE_OPTIONS, "large"),
    layout: pick(entry.layout, LAYOUT_OPTIONS, "script"),
    paperSize: pick(entry.paperSize, PAPER_SIZE_OPTIONS, "letter"),
    showCues: entry.showCues !== false,
    showTimings: entry.showTimings === true,
  };
};

const normalizeDate = (value: unknown): string | null => {
  const candidate = trimTo(value, 10);
  return ISO_DATE.test(candidate) ? candidate : null;
};

const toIso = (value: unknown): string => {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return typeof value === "string" ? value : "";
};

const toDateString = (value: unknown): string | null => {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return typeof value === "string" && value ? value.slice(0, 10) : null;
};

const rowToCeremony = (row: SqlRow): CeremonyRecord => ({
  ceremonyDate: toDateString(row.ceremony_date),
  ceremonyTime: String(row.ceremony_time ?? ""),
  createdAt: toIso(row.created_at),
  createdBy: String(row.created_by ?? ""),
  id: String(row.id),
  notes: String(row.notes ?? ""),
  officiant: String(row.officiant ?? ""),
  partnerOne: String(row.partner_one ?? ""),
  partnerTwo: String(row.partner_two ?? ""),
  printSettings: normalizePrintSettings(row.print_settings),
  sections: normalizeSections(row.sections),
  status: String(row.status ?? "draft"),
  style: String(row.style ?? "modern"),
  targetMinutes: Number(row.target_minutes ?? 20),
  title: String(row.title ?? ""),
  updatedAt: toIso(row.updated_at),
  venue: String(row.venue ?? ""),
});

const rowToSummary = (row: SqlRow): CeremonySummary => ({
  ceremonyDate: toDateString(row.ceremony_date),
  id: String(row.id),
  partnerOne: String(row.partner_one ?? ""),
  partnerTwo: String(row.partner_two ?? ""),
  sectionCount: Number(row.section_count ?? 0),
  status: String(row.status ?? "draft"),
  title: String(row.title ?? ""),
  updatedAt: toIso(row.updated_at),
});

const rowToReading = (row: SqlRow): ReadingRecord => ({
  author: String(row.author ?? ""),
  body: String(row.body ?? ""),
  createdAt: toIso(row.created_at),
  id: String(row.id),
  isCustom: row.is_custom === true,
  title: String(row.title ?? ""),
  tradition: String(row.tradition ?? "secular"),
});

const CEREMONY_COLUMNS = `id, title, partner_one, partner_two, ceremony_date,
  ceremony_time, venue, officiant, style, target_minutes, notes, status,
  sections, print_settings, created_by, created_at, updated_at`;

export const listCeremonies = async (
  databaseUrl: string | undefined
): Promise<CeremonyResult> => {
  if (!databaseUrl) {
    return missingDatabase();
  }
  const rows = await runQuery(
    databaseUrl,
    `SELECT id, title, partner_one, partner_two, ceremony_date, status,
       updated_at, jsonb_array_length(sections) AS section_count
     FROM ceremonies ORDER BY updated_at DESC LIMIT ${LIST_LIMIT}`
  );
  return ok({ ceremonies: rows.map(rowToSummary) });
};

export const getCeremony = async (
  id: unknown,
  databaseUrl: string | undefined
): Promise<CeremonyResult> => {
  if (!databaseUrl) {
    return missingDatabase();
  }
  const ceremonyId = trimTo(id, 64);
  if (!UUID.test(ceremonyId)) {
    return fail("A valid ceremony id is required.", 400);
  }
  const rows = await runQuery(
    databaseUrl,
    `SELECT ${CEREMONY_COLUMNS} FROM ceremonies WHERE id = $1`,
    [ceremonyId]
  );
  const [row] = rows;
  return row ? ok({ ceremony: rowToCeremony(row) }) : fail("Not found.", 404);
};

export interface CeremonyInput {
  ceremonyDate: string | null;
  ceremonyTime: string;
  notes: string;
  officiant: string;
  partnerOne: string;
  partnerTwo: string;
  printSettings: CeremonyPrintSettings;
  sections: CeremonySection[];
  status: string;
  style: string;
  targetMinutes: number;
  title: string;
  venue: string;
}

export const normalizeCeremonyInput = (
  raw: Record<string, unknown>
): CeremonyInput => ({
  ceremonyDate: normalizeDate(raw.ceremonyDate),
  ceremonyTime: trimTo(raw.ceremonyTime, 40),
  notes: clipText(raw.notes, MAX_NOTES),
  officiant: trimTo(raw.officiant, MAX_SHORT),
  partnerOne: trimTo(raw.partnerOne, MAX_SHORT),
  partnerTwo: trimTo(raw.partnerTwo, MAX_SHORT),
  printSettings: normalizePrintSettings(raw.printSettings),
  sections: normalizeSections(raw.sections),
  status: pick(raw.status, STATUS_OPTIONS, "draft"),
  style: pick(raw.style, STYLE_OPTIONS, "modern"),
  targetMinutes: clampInt(
    raw.targetMinutes,
    MIN_TARGET_MINUTES,
    MAX_TARGET_MINUTES,
    20
  ),
  title: trimTo(raw.title, MAX_SHORT) || "Untitled ceremony",
  venue: trimTo(raw.venue, MAX_SHORT),
});

const inputParams = (input: CeremonyInput): unknown[] => [
  input.title,
  input.partnerOne,
  input.partnerTwo,
  input.ceremonyDate,
  input.ceremonyTime,
  input.venue,
  input.officiant,
  input.style,
  input.targetMinutes,
  input.notes,
  input.status,
  JSON.stringify(input.sections),
  JSON.stringify(input.printSettings),
];

/** Creates a ceremony when `id` is absent, otherwise updates that row. */
export const saveCeremony = async (
  raw: Record<string, unknown>,
  options: { createdBy: string; databaseUrl: string | undefined }
): Promise<CeremonyResult> => {
  const { createdBy, databaseUrl } = options;
  if (!databaseUrl) {
    return missingDatabase();
  }
  const input = normalizeCeremonyInput(raw);
  const id = trimTo(raw.id, 64);

  if (id) {
    if (!UUID.test(id)) {
      return fail("A valid ceremony id is required.", 400);
    }
    const rows = await runQuery(
      databaseUrl,
      `UPDATE ceremonies SET title = $1, partner_one = $2, partner_two = $3,
         ceremony_date = $4, ceremony_time = $5, venue = $6, officiant = $7,
         style = $8, target_minutes = $9, notes = $10, status = $11,
         sections = $12::jsonb, print_settings = $13::jsonb, updated_at = now()
       WHERE id = $14 RETURNING ${CEREMONY_COLUMNS}`,
      [...inputParams(input), id]
    );
    const [row] = rows;
    return row ? ok({ ceremony: rowToCeremony(row) }) : fail("Not found.", 404);
  }

  const rows = await runQuery(
    databaseUrl,
    `INSERT INTO ceremonies (title, partner_one, partner_two, ceremony_date,
       ceremony_time, venue, officiant, style, target_minutes, notes, status,
       sections, print_settings, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb,
       $13::jsonb, $14)
     RETURNING ${CEREMONY_COLUMNS}`,
    [...inputParams(input), createdBy]
  );
  const [row] = rows;
  return row
    ? ok({ ceremony: rowToCeremony(row) }, 201)
    : fail("Could not create the ceremony.", 500);
};

export const deleteCeremony = async (
  id: unknown,
  databaseUrl: string | undefined
): Promise<CeremonyResult> => {
  if (!databaseUrl) {
    return missingDatabase();
  }
  const ceremonyId = trimTo(id, 64);
  if (!UUID.test(ceremonyId)) {
    return fail("A valid ceremony id is required.", 400);
  }
  await runQuery(databaseUrl, "DELETE FROM ceremonies WHERE id = $1", [
    ceremonyId,
  ]);
  return ok({});
};

export const listReadings = async (
  databaseUrl: string | undefined
): Promise<CeremonyResult> => {
  if (!databaseUrl) {
    return missingDatabase();
  }
  const rows = await runQuery(
    databaseUrl,
    `SELECT id, title, author, tradition, body, is_custom, created_at
     FROM ceremony_readings ORDER BY is_custom, tradition, title
     LIMIT ${LIST_LIMIT}`
  );
  return ok({ readings: rows.map(rowToReading) });
};

export const saveReading = async (
  raw: Record<string, unknown>,
  options: { createdBy: string; databaseUrl: string | undefined }
): Promise<CeremonyResult> => {
  const { createdBy, databaseUrl } = options;
  if (!databaseUrl) {
    return missingDatabase();
  }
  const title = trimTo(raw.title, MAX_SHORT);
  const body = clipText(raw.body, MAX_BODY).trim();
  if (!(title && body)) {
    return fail("A reading needs a title and its text.", 400);
  }
  const rows = await runQuery(
    databaseUrl,
    `INSERT INTO ceremony_readings (title, author, tradition, body, is_custom,
       created_by)
     VALUES ($1, $2, $3, $4, true, $5)
     RETURNING id, title, author, tradition, body, is_custom, created_at`,
    [
      title,
      trimTo(raw.author, MAX_SHORT),
      pick(raw.tradition, TRADITION_OPTIONS, "secular"),
      body,
      createdBy,
    ]
  );
  const [row] = rows;
  return row
    ? ok({ reading: rowToReading(row) }, 201)
    : fail("Could not save the reading.", 500);
};

/** Only Tandra's own readings can be removed; seeded ones stay. */
export const deleteReading = async (
  id: unknown,
  databaseUrl: string | undefined
): Promise<CeremonyResult> => {
  if (!databaseUrl) {
    return missingDatabase();
  }
  const readingId = trimTo(id, 64);
  if (!UUID.test(readingId)) {
    return fail("A valid reading id is required.", 400);
  }
  await runQuery(
    databaseUrl,
    "DELETE FROM ceremony_readings WHERE id = $1 AND is_custom = true",
    [readingId]
  );
  return ok({});
};

export interface CeremonyRequest {
  body: Record<string, unknown>;
  createdBy: string;
  databaseUrl: string | undefined;
  id: string | undefined;
  method: string;
  resource: string | undefined;
}

/** Shared router for the Vercel function and the Vite dev middleware. */
export const handleCeremonyRequest = async (
  request: CeremonyRequest
): Promise<CeremonyResult> => {
  const { body, createdBy, databaseUrl, id, method, resource } = request;
  const targetId = id ?? body.id;

  if (resource === "readings") {
    if (method === "GET") {
      return await listReadings(databaseUrl);
    }
    if (method === "DELETE") {
      return await deleteReading(targetId, databaseUrl);
    }
    return await saveReading(body, { createdBy, databaseUrl });
  }

  if (method === "GET") {
    return id
      ? await getCeremony(id, databaseUrl)
      : await listCeremonies(databaseUrl);
  }
  if (method === "DELETE") {
    return await deleteCeremony(targetId, databaseUrl);
  }
  return await saveCeremony(body, { createdBy, databaseUrl });
};
