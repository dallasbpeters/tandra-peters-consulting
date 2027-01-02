/**
 * AI drafts for the ceremony builder: one field at a time (a section's
 * script, cue or heading), written in Tandra's voice through the Vercel AI
 * Gateway. On Vercel the gateway signs in with the project's OIDC token; for
 * local dev set AI_GATEWAY_API_KEY (or pull VERCEL_OIDC_TOKEN).
 *
 * If the gateway refuses (for example, Claude needs paid gateway credit), it
 * falls back to Groq with GROQ_API_KEY, like the rest of the Desk.
 */
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";
import { createGateway, gateway, generateText } from "ai";

import type { CeremonyInput, CeremonyResult } from "./desk-ceremony.js";
import { normalizeCeremonyInput } from "./desk-ceremony.js";

/** Claude through the Vercel AI Gateway: the best writer, tried first. */
export const CEREMONY_GATEWAY_MODEL = "anthropic/claude-sonnet-5.5";
/** Groq fallbacks, in order (same models as the Desk planner). */
export const CEREMONY_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "llama-3.3-70b-versatile",
] as const;

/** A relaxed speaking pace for a wedding, in words per minute. */
const SPOKEN_WORDS_PER_MINUTE = 130;
const MIN_SCRIPT_WORDS = 40;
const MAX_SCRIPT_WORDS = 900;
const MAX_INSTRUCTION = 600;
const NEIGHBOUR_PREVIEW = 600;

export const DRAFT_FIELDS = ["body", "cue", "title"] as const;
export type DraftField = (typeof DRAFT_FIELDS)[number];

const STYLE_NOTES: Record<string, string> = {
  custom: "No set style. Keep it warm and neutral.",
  elopement:
    "A short, intimate elopement with few or no guests. Keep every part brief and personal.",
  interfaith:
    "An interfaith ceremony. Honor both families' traditions with inclusive language. Do not favor one faith.",
  modern:
    "A modern, non-religious ceremony. Do not mention God, prayer or scripture.",
  traditional:
    "A traditional ceremony. Classic structure and familiar phrasing are welcome, including gentle faith language.",
};

/**
 * Tandra's voice, from tandra-peters-content-style-guide.md, adapted from her
 * roofing articles to her officiant work: same person, same warmth.
 */
export const TANDRA_CEREMONY_VOICE = `You are writing wedding ceremony text for Tandra Peters, a Texas wedding officiant. Write it the way Tandra talks.

Who Tandra is: a friendly Texas straight-talker with mom energy. Warm, direct, practical and caring. The neighbor everyone trusts. She explains things the way she would to a friend at a backyard barbecue.

Voice pillars:
- Warm and personal. When she speaks, she speaks in first person ("I've had the joy of getting to know these two...").
- Straight-talking. Honest and heartfelt, never syrupy. No greeting-card clichés ("two hearts become one", "fairy tale", "soulmates destined by the stars").
- Plain-spoken. Everyday words. Contractions ("I'll", "you're", "that's"). No fancy or formal language she wouldn't say out loud.
- Texan, lightly. An occasional "y'all" or nod to Texas is fine. Don't overdo it.
- Caring, not performative. A little gentle humor where it fits. Never sarcastic, never preachy.

Written to be spoken:
- Short sentences that are easy to say out loud from a printed page.
- Short paragraphs of 2 to 4 sentences, with a blank line between paragraphs.
- Active voice.
- No headings, bullet points, markdown, emojis or stage directions inside spoken text.

Never mention roofing, roofs, insurance or Birdcreek.`;

const RULES = `Rules:
- For these details, write the placeholder exactly as shown, never the actual value: {{partnerOne}}, {{partnerTwo}}, {{officiant}}, {{venue}}, {{date}}. The builder fills them in.
- Use every fact Tandra gives you in her note, written out in full as part of the text. Never put a fact she gave you in brackets.
- Never invent facts about the couple that nobody gave you: no names of family or friends, no places, no stories, no dates. Where a personal detail belongs and you don't know it, leave a short bracket note for Tandra to fill in, like [a moment that shows who they are together].
- Never quote song lyrics, poems or published texts that are under copyright. If a reading needs text, write an original one, or use a short passage that is in the public domain and say who wrote it.
- Write one version only. Reply with the finished text only. No preamble, no quotation marks around it, no notes to me.`;

interface DraftRequestBody {
  ceremony: CeremonyInput;
  field: DraftField;
  instruction: string;
  sectionId: string;
}

const isDraftField = (value: unknown): value is DraftField =>
  typeof value === "string" && DRAFT_FIELDS.includes(value as DraftField);

const describeDetail = (label: string, value: string, token: string): string =>
  value
    ? `- ${label}: ${value} (write ${token})`
    : `- ${label}: not filled in yet (still write ${token})`;

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max)}…` : text;

export const buildDraftPrompt = ({
  ceremony,
  field,
  instruction,
  sectionId,
}: DraftRequestBody): string | null => {
  const index = ceremony.sections.findIndex(
    (section) => section.id === sectionId
  );
  const section = ceremony.sections[index];
  if (!section) {
    return null;
  }

  const order = ceremony.sections
    .filter((item) => item.enabled || item.id === sectionId)
    .map((item, position) => {
      const marker = item.id === sectionId ? "  ← this part" : "";
      return `${position + 1}. ${item.title} (${item.speaker || "Officiant"}, ${item.minutes} min)${marker}`;
    })
    .join("\n");

  const previous = ceremony.sections
    .slice(0, index)
    .findLast((item) => item.enabled && item.body.trim());
  const next = ceremony.sections
    .slice(index + 1)
    .find((item) => item.enabled && item.body.trim());

  const words = Math.round(
    Math.min(
      MAX_SCRIPT_WORDS,
      Math.max(MIN_SCRIPT_WORDS, section.minutes * SPOKEN_WORDS_PER_MINUTE)
    )
  );
  const speaker = section.speaker || "Officiant";

  const tasks: Record<DraftField, string> = {
    body: `Write what ${speaker === "Couple" ? "the couple say" : `the ${speaker.toLowerCase()} says`} out loud for "${section.title}" (a ${section.type} part). Aim for about ${words} words, which takes about ${section.minutes} minutes to say.${speaker === "Couple" ? " Vows are the couple's own words: write them in first person for each partner, with bracket notes for the personal promises." : ""}`,
    cue: `Write the officiant's cue for "${section.title}": one or two short sentences on what happens and who moves, such as music, standing, or rings coming forward. It is printed for the officiant and never read aloud.`,
    title: `Write a short heading for this part of the ceremony, 2 to 6 words, as it would appear in a printed program. Reply with the heading only.`,
  };

  const current = section[field].trim();
  const lines = [
    "Ceremony details:",
    describeDetail("Partner one", ceremony.partnerOne, "{{partnerOne}}"),
    describeDetail("Partner two", ceremony.partnerTwo, "{{partnerTwo}}"),
    describeDetail("Officiant", ceremony.officiant, "{{officiant}}"),
    describeDetail("Venue", ceremony.venue, "{{venue}}"),
    describeDetail("Date", ceremony.ceremonyDate ?? "", "{{date}}"),
    `- Style: ${STYLE_NOTES[ceremony.style] ?? STYLE_NOTES.custom}`,
    `- Whole ceremony: about ${ceremony.targetMinutes} minutes.`,
    "",
    "Order of ceremony:",
    order,
  ];
  if (previous && field === "body") {
    lines.push(
      "",
      `The part before ("${previous.title}") ends:`,
      clip(previous.body.trim().slice(-NEIGHBOUR_PREVIEW), NEIGHBOUR_PREVIEW)
    );
  }
  if (next && field === "body") {
    lines.push(
      "",
      `The part after ("${next.title}") starts:`,
      clip(next.body.trim(), NEIGHBOUR_PREVIEW)
    );
  }
  lines.push("", `Task: ${tasks[field]}`);
  if (current) {
    lines.push(
      "",
      "Tandra already wrote this. Rewrite it in her voice. Keep her ideas, any {{placeholders}} and any [bracket notes] that still apply:",
      current
    );
    if (field === "body" && /^>>|==\w+:/mu.test(current)) {
      lines.push(
        "",
        'Lines that start with ">> " are cues for the officiant, not read aloud: keep each one, as its own paragraph, where it fits. Text like ==gold:words== is highlighted: keep those marks on the same words.'
      );
    }
  }
  if (instruction) {
    lines.push("", `Tandra's note for this draft: ${instruction}`);
  }
  return lines.join("\n");
};

/** Strips wrapping quotes or a code fence a model sometimes adds anyway. */
export const cleanDraft = (text: string, field: DraftField): string => {
  let cleaned = text
    .trim()
    .replaceAll(/^```\w*\n?|\n?```$/g, "")
    .trim();
  if (/^["“].*["”]$/su.test(cleaned)) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (field === "title") {
    cleaned =
      cleaned
        .split("\n")[0]
        ?.replace(/^#+\s*/u, "")
        .trim() ?? "";
  }
  return cleaned;
};

const escapeRegExp = (text: string): string =>
  text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Models sometimes write the couple's real names despite the rules. Swap
 * exact, whole-word detail values back to {{placeholders}} so later edits to
 * Details still flow through.
 */
export const restorePlaceholders = (
  text: string,
  ceremony: Pick<
    CeremonyInput,
    "officiant" | "partnerOne" | "partnerTwo" | "venue"
  >
): string => {
  const pairs: [string, string][] = [
    [ceremony.venue, "{{venue}}"],
    [ceremony.officiant, "{{officiant}}"],
    [ceremony.partnerOne, "{{partnerOne}}"],
    [ceremony.partnerTwo, "{{partnerTwo}}"],
  ];
  let result = text;
  // Longest first, so "Sam Lee" is swapped before "Sam".
  for (const [value, token] of pairs.toSorted(
    (a, b) => b[0].length - a[0].length
  )) {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      continue;
    }
    const pattern = new RegExp(
      `(?<![\\w{])${escapeRegExp(trimmed)}(?![\\w}])`,
      "gu"
    );
    result = result.replaceAll(pattern, token);
  }
  return result;
};

/**
 * Some models write the text, then write a revised copy after it. When the
 * opening line comes back a second time, keep only the last copy.
 */
export const keepLastCopy = (text: string): string => {
  const opening = text.slice(0, 40);
  if (opening.length < 20) {
    return text;
  }
  const repeat = text.lastIndexOf(opening);
  return repeat > 0 ? text.slice(repeat).trim() : text;
};

export const draftCeremonyField = async (
  raw: Record<string, unknown>,
  options: { gatewayApiKey?: string; groqApiKey?: string } = {}
): Promise<CeremonyResult> => {
  if (!isDraftField(raw.field)) {
    return {
      body: { error: "Pick a field to draft: body, cue or title.", ok: false },
      status: 400,
    };
  }
  const ceremonyRaw =
    raw.ceremony && typeof raw.ceremony === "object"
      ? (raw.ceremony as Record<string, unknown>)
      : {};
  const ceremony = normalizeCeremonyInput(ceremonyRaw);
  const prompt = buildDraftPrompt({
    ceremony,
    field: raw.field,
    instruction:
      typeof raw.instruction === "string"
        ? raw.instruction.trim().slice(0, MAX_INSTRUCTION)
        : "",
    sectionId: typeof raw.sectionId === "string" ? raw.sectionId : "",
  });
  if (!prompt) {
    return {
      body: { error: "That section is not in this ceremony.", ok: false },
      status: 400,
    };
  }

  const gatewayProvider = options.gatewayApiKey?.trim()
    ? createGateway({ apiKey: options.gatewayApiKey.trim() })
    : gateway;
  const models: LanguageModel[] = [gatewayProvider(CEREMONY_GATEWAY_MODEL)];
  if (options.groqApiKey?.trim()) {
    const groq = createGroq({ apiKey: options.groqApiKey.trim() });
    models.push(...CEREMONY_GROQ_MODELS.map((modelId) => groq(modelId)));
  }

  let lastError: unknown;
  for (const model of models) {
    try {
      const { text } = await generateText({
        model,
        prompt,
        system: `${TANDRA_CEREMONY_VOICE}\n\n${RULES}`,
      });
      const draft = restorePlaceholders(
        keepLastCopy(cleanDraft(text, raw.field)),
        ceremony
      );
      if (draft) {
        return { body: { draft, ok: true }, status: 200 };
      }
      lastError = new Error("The AI came back empty. Try again.");
    } catch (error) {
      // Try the next model: the gateway may refuse Claude without credit.
      lastError = error;
    }
  }
  const message =
    lastError instanceof Error ? lastError.message : "The AI draft failed.";
  return { body: { error: message, ok: false }, status: 502 };
};
