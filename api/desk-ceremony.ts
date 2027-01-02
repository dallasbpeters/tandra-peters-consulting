/**
 * Vercel serverless: GET/POST/DELETE /api/desk-ceremony.
 *
 * Tandra's Desk ceremony builder, stored in Neon Postgres
 * (CEREMONY_DATABASE_URL). Google-auth gated to the Desk allowlist.
 *
 *   GET    /api/desk-ceremony                    → { ok, ceremonies }
 *   GET    /api/desk-ceremony?id=…               → { ok, ceremony }
 *   POST   /api/desk-ceremony  { id?, ... }      → { ok, ceremony }
 *   DELETE /api/desk-ceremony?id=…               → { ok }
 *   GET    /api/desk-ceremony?resource=readings  → { ok, readings }
 *   POST   /api/desk-ceremony?resource=readings  → { ok, reading }
 *   DELETE /api/desk-ceremony?resource=readings&id=… → { ok }
 *   POST   /api/desk-ceremony?resource=draft  { ceremony, sectionId, field,
 *          instruction? }                     → { ok, draft }  (AI, Tandra's voice)
 *   POST   /api/desk-ceremony?resource=live-auth  { room }  → Liveblocks token
 *   POST   /api/desk-ceremony?resource=live-sync&id=…   → { ok, ceremony }
 *          (saves the live Liveblocks document to Neon)
 */
import type { VercelRequest, VercelResponse } from "@vercel/node";

import { draftCeremonyField } from "./lib/ceremony-ai.js";
import {
  authorizeCeremonyRoom,
  deleteCeremonyRoom,
  readLiveEnv,
  syncCeremonyRoom,
} from "./lib/ceremony-live.js";
import {
  handleCeremonyRequest,
  readCeremonyDatabaseUrl,
} from "./lib/desk-ceremony.js";
import { isAllowedGoogleUser, parseGoogleIdToken } from "./lib/google-auth.js";

const ALLOWED_METHODS = new Set(["GET", "POST", "DELETE"]);

const parseBody = (req: VercelRequest): Record<string, unknown> => {
  const raw = req.body;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (raw && typeof raw === "object") {
    return raw as Record<string, unknown>;
  }
  return {};
};

const queryString = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : undefined;

const parseAllowedOrigins = (): string[] =>
  (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const applyCors = (res: VercelResponse, origin: string | undefined): void => {
  const allowed = parseAllowedOrigins();
  if (allowed.length === 0) {
    res.setHeader("Access-Control-Allow-Origin", origin ?? "*");
    if (origin) {
      res.setHeader("Vary", "Origin");
    }
    return;
  }
  if (origin && allowed.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
};

const authenticate = (
  req: VercelRequest
): { email: string; name?: string } | null => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return null;
  }
  const user = parseGoogleIdToken(header.slice("Bearer ".length).trim());
  return user && isAllowedGoogleUser(user) ? user : null;
};

const ceremonyHandler = async (
  req: VercelRequest,
  res: VercelResponse
): Promise<void> => {
  applyCors(res, req.headers.origin as string | undefined);

  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization"
    );
    res.setHeader("Access-Control-Max-Age", "86400");
    res.status(204).end();
    return;
  }

  const method = req.method ?? "GET";
  if (!ALLOWED_METHODS.has(method)) {
    res.setHeader("Allow", "GET, POST, DELETE, OPTIONS");
    res.status(405).json({ error: "Method not allowed", ok: false });
    return;
  }

  const user = authenticate(req);
  const createdBy = user?.email;
  if (!(user && createdBy)) {
    res
      .status(401)
      .json({ error: "Missing authorized Google session.", ok: false });
    return;
  }

  const resource = queryString(req.query.resource);
  if (resource === "draft") {
    if (method !== "POST") {
      res.status(405).json({ error: "Use POST for drafts.", ok: false });
      return;
    }
    const draft = await draftCeremonyField(parseBody(req), {
      gatewayApiKey: process.env.AI_GATEWAY_API_KEY,
      groqApiKey: process.env.GROQ_API_KEY,
    });
    res.status(draft.status).json(draft.body);
    return;
  }

  if (resource === "live-auth" || resource === "live-sync") {
    if (method !== "POST") {
      res.status(405).json({ error: "Use POST.", ok: false });
      return;
    }
    if (resource === "live-auth") {
      const auth = await authorizeCeremonyRoom({
        databaseUrl: readCeremonyDatabaseUrl(),
        env: readLiveEnv(),
        room: parseBody(req).room,
        user,
      });
      if ("raw" in auth) {
        res.setHeader("Content-Type", "application/json");
        res.status(auth.status).send(auth.raw);
      } else {
        res.status(auth.status).json(auth.body);
      }
      return;
    }
    const synced = await syncCeremonyRoom({
      ceremonyId: queryString(req.query.id),
      createdBy,
      databaseUrl: readCeremonyDatabaseUrl(),
      env: readLiveEnv(),
    });
    res.status(synced.status).json(synced.body);
    return;
  }

  const result = await handleCeremonyRequest({
    body: method === "POST" ? parseBody(req) : {},
    createdBy,
    databaseUrl: readCeremonyDatabaseUrl(),
    id: queryString(req.query.id),
    method,
    resource,
  });
  const deletedId = queryString(req.query.id);
  if (method === "DELETE" && !resource && result.body.ok && deletedId) {
    await deleteCeremonyRoom(readLiveEnv(), deletedId);
  }
  res.status(result.status).json(result.body);
};

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  try {
    await ceremonyHandler(req, res);
  } catch (error) {
    console.error("[api/desk-ceremony]", error);
    if (!res.headersSent) {
      applyCors(res, req.headers.origin as string | undefined);
      res.status(500).json({
        error:
          error instanceof Error ? error.message : "Unexpected ceremony error.",
        ok: false,
      });
    }
  }
}
