import type { IncomingMessage, ServerResponse } from "node:http";

import type { Plugin } from "vite";

import { draftCeremonyField } from "../api/lib/ceremony-ai.js";
import {
  handleCeremonyRequest,
  readCeremonyDatabaseUrl,
} from "../api/lib/desk-ceremony.js";
import { parseGoogleIdToken } from "../api/lib/google-auth";
import { readRequestBody } from "./request-body";

const CEREMONY_PATH = "/api/desk-ceremony";
const ALLOWED_METHODS = new Set(["GET", "POST", "DELETE"]);

const json = (res: ServerResponse, status: number, body: unknown): void => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
};

const parseJson = (buffer: Buffer): Record<string, unknown> => {
  if (!buffer.length) {
    return {};
  }
  try {
    return JSON.parse(buffer.toString("utf-8")) as Record<string, unknown>;
  } catch {
    return {};
  }
};

/** Dev only: any verified Google session (or none) may use the builder. */
const devUserEmail = (req: IncomingMessage): string => {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length).trim()
    : "";
  return (token && parseGoogleIdToken(token)?.email) || "local-dev";
};

const handle = async (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
  env: Record<string, string>
): Promise<void> => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== CEREMONY_PATH) {
    next();
    return;
  }

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const method = req.method ?? "GET";
  if (!ALLOWED_METHODS.has(method)) {
    json(res, 405, { error: "Method not allowed", ok: false });
    return;
  }

  if (url.searchParams.get("resource") === "draft") {
    // The gateway reads an OIDC token from process.env; Vite keeps
    // .env.local values in `env` only.
    if (!process.env.VERCEL_OIDC_TOKEN && env.VERCEL_OIDC_TOKEN) {
      process.env.VERCEL_OIDC_TOKEN = env.VERCEL_OIDC_TOKEN;
    }
    const draft = await draftCeremonyField(
      parseJson(await readRequestBody(req)),
      {
        gatewayApiKey: env.AI_GATEWAY_API_KEY ?? process.env.AI_GATEWAY_API_KEY,
        groqApiKey: env.GROQ_API_KEY ?? process.env.GROQ_API_KEY,
      }
    );
    json(res, draft.status, draft.body);
    return;
  }

  const result = await handleCeremonyRequest({
    body: method === "POST" ? parseJson(await readRequestBody(req)) : {},
    createdBy: devUserEmail(req),
    databaseUrl: readCeremonyDatabaseUrl({ ...process.env, ...env }),
    id: url.searchParams.get("id") ?? undefined,
    method,
    resource: url.searchParams.get("resource") ?? undefined,
  });
  json(res, result.status, result.body);
};

export const viteDeskCeremonyApi = (env: Record<string, string>): Plugin => ({
  configureServer(server) {
    // oxlint-disable-next-line no-async-endpoint-handlers
    server.middlewares.use(async (req, res, next) => {
      try {
        await handle(req, res, next, env);
      } catch (error) {
        console.error("[vite-desk-ceremony-api]", error);
        json(res, 500, {
          error:
            error instanceof Error
              ? error.message
              : "Unexpected ceremony API error.",
          ok: false,
        });
      }
    });
  },
  name: "vite-desk-ceremony-api",
});
