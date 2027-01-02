/**
 * Live (collaborative) ceremony editing through Liveblocks.
 *
 * - authorizeCeremonyRoom: checks the Desk user, makes sure the ceremony's
 *   room exists and holds the ceremony (seeding it from Neon the first time),
 *   then returns a Liveblocks access token for that one room.
 * - syncCeremonyRoom: reads the room's live document and saves it to Neon,
 *   so lists, the AI and anything else that reads Neon stay current.
 * - deleteCeremonyRoom: removes a deleted ceremony's room.
 *
 * Env: LIVEBLOCKS_SECRET_KEY (server only). LIVEBLOCKS_BASE_URL points at a
 * local Liveblocks dev server (`npx liveblocks dev`, key sk_localdev).
 */
import { Liveblocks } from "@liveblocks/node";
import * as Y from "yjs";

import {
  ceremonyIdFromRoom,
  ceremonyRoomId,
  isSeeded,
  readCeremonyFields,
  seedCeremonyUpdate,
} from "../../src/lib/ceremony-ydoc.js";
import type { Ceremony } from "../../src/lib/ceremony.js";
import type { CeremonyResult } from "./desk-ceremony.js";
import { getCeremony, saveCeremony } from "./desk-ceremony.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Calm colors for other people's cursors, picked by email. */
const CURSOR_COLORS = [
  "#2f7d5b",
  "#b4562b",
  "#3b6fb6",
  "#8a4fb0",
  "#b0306e",
  "#7a7a12",
  "#1f8a8a",
];

export interface LiveEnv {
  baseUrl?: string;
  secretKey?: string;
}

export interface LiveUser {
  email: string;
  name?: string;
}

export const readLiveEnv = (
  env: Record<string, string | undefined> = process.env
): LiveEnv => ({
  baseUrl: env.LIVEBLOCKS_BASE_URL || undefined,
  secretKey: env.LIVEBLOCKS_SECRET_KEY || undefined,
});

const client = (env: LiveEnv): Liveblocks | null =>
  env.secretKey
    ? new Liveblocks({ baseUrl: env.baseUrl, secret: env.secretKey })
    : null;

const fail = (error: string, status: number): CeremonyResult => ({
  body: { error, ok: false },
  status,
});

const cursorColor = (email: string): string => {
  let hash = 0;
  for (const char of email) {
    hash = Math.trunc(hash * 31 + (char.codePointAt(0) ?? 0));
  }
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length] ?? "#2f7d5b";
};

const displayName = (user: LiveUser): string => {
  if (user.name?.trim()) {
    return user.name.trim();
  }
  const local = user.email.split("@")[0] ?? user.email;
  return local.charAt(0).toUpperCase() + local.slice(1);
};

const loadRoomDoc = async (
  liveblocks: Liveblocks,
  roomId: string
): Promise<Y.Doc> => {
  const doc = new Y.Doc();
  const update = await liveblocks.getYjsDocumentAsBinaryUpdate(roomId);
  if (update.byteLength > 0) {
    Y.applyUpdate(doc, new Uint8Array(update));
  }
  return doc;
};

/** Makes sure the room exists and holds the ceremony. */
const ensureSeededRoom = async (
  liveblocks: Liveblocks,
  ceremony: Ceremony
): Promise<void> => {
  const roomId = ceremonyRoomId(ceremony.id);
  await liveblocks.getOrCreateRoom(roomId, {
    defaultAccesses: [],
    metadata: { kind: "ceremony" },
  });
  const doc = await loadRoomDoc(liveblocks, roomId);
  const seeded = isSeeded(doc);
  doc.destroy();
  if (!seeded) {
    await liveblocks.sendYjsBinaryUpdate(roomId, seedCeremonyUpdate(ceremony));
  }
};

/**
 * POST body { room } from the Liveblocks client. Returns the Liveblocks
 * token response as `raw` (a JSON string) for the caller to send as is.
 */
export const authorizeCeremonyRoom = async (options: {
  databaseUrl: string | undefined;
  env: LiveEnv;
  room: unknown;
  user: LiveUser;
}): Promise<{ raw: string; status: number } | CeremonyResult> => {
  const liveblocks = client(options.env);
  if (!liveblocks) {
    return fail("Live editing is not set up (LIVEBLOCKS_SECRET_KEY).", 503);
  }
  const roomId = typeof options.room === "string" ? options.room : "";
  const ceremonyId = ceremonyIdFromRoom(roomId);
  if (!(ceremonyId && UUID.test(ceremonyId))) {
    return fail("Unknown room.", 403);
  }
  const found = await getCeremony(ceremonyId, options.databaseUrl);
  const ceremony = found.body.ceremony as Ceremony | undefined;
  if (!ceremony) {
    return found;
  }
  await ensureSeededRoom(liveblocks, ceremony);

  const session = liveblocks.prepareSession(options.user.email, {
    userInfo: {
      color: cursorColor(options.user.email),
      name: displayName(options.user),
    },
  });
  session.allow(roomId, session.FULL_ACCESS);
  const { body, status } = await session.authorize();
  return { raw: body, status };
};

/** Saves the room's live document to Neon. */
export const syncCeremonyRoom = async (options: {
  ceremonyId: unknown;
  createdBy: string;
  databaseUrl: string | undefined;
  env: LiveEnv;
}): Promise<CeremonyResult> => {
  const liveblocks = client(options.env);
  if (!liveblocks) {
    return fail("Live editing is not set up (LIVEBLOCKS_SECRET_KEY).", 503);
  }
  const ceremonyId =
    typeof options.ceremonyId === "string" ? options.ceremonyId : "";
  if (!UUID.test(ceremonyId)) {
    return fail("A valid ceremony id is required.", 400);
  }
  const doc = await loadRoomDoc(liveblocks, ceremonyRoomId(ceremonyId));
  try {
    if (!isSeeded(doc)) {
      return fail("The live ceremony has not loaded yet.", 409);
    }
    return await saveCeremony(
      { ...readCeremonyFields(doc), id: ceremonyId },
      { createdBy: options.createdBy, databaseUrl: options.databaseUrl }
    );
  } finally {
    doc.destroy();
  }
};

/** Best effort: a missing room or missing key is not an error. */
export const deleteCeremonyRoom = async (
  env: LiveEnv,
  ceremonyId: string
): Promise<void> => {
  const liveblocks = client(env);
  if (!(liveblocks && UUID.test(ceremonyId))) {
    return;
  }
  try {
    await liveblocks.deleteRoom(ceremonyRoomId(ceremonyId));
  } catch {
    // The room may never have been opened.
  }
};
