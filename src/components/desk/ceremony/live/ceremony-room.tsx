import {
  LiveblocksProvider,
  RoomProvider,
  useRoom,
  useSelf,
  useSyncStatus,
} from "@liveblocks/react";
import type { LiveblocksYjsProvider } from "@liveblocks/yjs";
import { getYjsProviderForRoom } from "@liveblocks/yjs";
import type { ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type * as Y from "yjs";

import type { Ceremony } from "../../../../lib/ceremony";
import type { LiveCeremonyFields } from "../../../../lib/ceremony-ydoc";
import {
  ceremonyRoomId,
  isSeeded,
  readCeremonyFields,
} from "../../../../lib/ceremony-ydoc";
import type { AuthHeader } from "../../../../lib/desk-types";

const API_PATH = "/api/desk-ceremony";
/** Wait this long after the last edit before saving a copy to Neon. */
const SYNC_DELAY_MS = 1500;

/** A local Liveblocks dev server (`npx liveblocks dev`) in development. */
const LIVEBLOCKS_BASE_URL =
  (import.meta.env.VITE_LIVEBLOCKS_BASE_URL as string | undefined) || undefined;

/**
 * Connects to the ceremony's Liveblocks room. The server checks the Desk
 * session, seeds the room from Neon the first time, and hands back a token.
 */
export const CeremonyRoom = ({
  authHeader,
  ceremonyId,
  children,
}: {
  authHeader: AuthHeader;
  ceremonyId: string;
  children: ReactNode;
}) => {
  // The Google token renews; the provider must not reconnect when it does.
  const headerRef = useRef(authHeader);
  headerRef.current = authHeader;

  const authEndpoint = useCallback(async (room?: string) => {
    const response = await fetch(`${API_PATH}?resource=live-auth`, {
      body: JSON.stringify({ room }),
      headers: { "Content-Type": "application/json", ...headerRef.current },
      method: "POST",
    });
    const body = (await response.json()) as
      | { token: string }
      | { error?: string };
    if (!(response.ok && "token" in body)) {
      const message =
        "error" in body && body.error ? body.error : "Could not join.";
      return { error: "forbidden" as const, reason: message };
    }
    return body;
  }, []);

  return (
    <LiveblocksProvider
      authEndpoint={authEndpoint}
      baseUrl={LIVEBLOCKS_BASE_URL}
    >
      <RoomProvider id={ceremonyRoomId(ceremonyId)}>{children}</RoomProvider>
    </LiveblocksProvider>
  );
};

export interface LiveDoc {
  doc: Y.Doc;
  provider: LiveblocksYjsProvider;
}

/** The room's Yjs document, once it has loaded and holds the ceremony. */
export const useLiveDoc = (): LiveDoc | null => {
  const room = useRoom();
  const provider = useMemo(() => getYjsProviderForRoom(room), [room]);
  const doc = provider.getYDoc();
  const [ready, setReady] = useState(() => provider.synced && isSeeded(doc));

  useEffect(() => {
    const check = () => setReady(provider.synced && isSeeded(doc));
    check();
    provider.on("sync", check);
    doc.on("update", check);
    return () => {
      provider.off("sync", check);
      doc.off("update", check);
    };
  }, [doc, provider]);

  return ready ? { doc, provider } : null;
};

/** Re-reads the document's fields after every change, for rendering. */
export const useLiveFields = (doc: Y.Doc): LiveCeremonyFields => {
  const cache = useRef<{ fields: LiveCeremonyFields; version: number } | null>(
    null
  );
  const version = useRef(0);

  const subscribe = useCallback(
    (notify: () => void) => {
      const onChange = () => {
        version.current += 1;
        notify();
      };
      doc.on("afterTransaction", onChange);
      return () => doc.off("afterTransaction", onChange);
    },
    [doc]
  );

  const getSnapshot = useCallback(() => {
    if (cache.current?.version !== version.current) {
      cache.current = {
        fields: readCeremonyFields(doc),
        version: version.current,
      };
    }
    return cache.current.fields;
  }, [doc]);

  return useSyncExternalStore(subscribe, getSnapshot);
};

/** The fields as a full Ceremony, for code (the AI, the PDF) that wants one. */
export const toCeremony = (
  ceremonyId: string,
  fields: LiveCeremonyFields
): Ceremony => ({
  ...fields,
  createdAt: "",
  createdBy: "",
  id: ceremonyId,
  updatedAt: "",
});

export type LiveSaveState = "saved" | "saving" | "unsaved" | "error";

/**
 * Saves a copy of the live document to Neon after local edits. The server
 * reads the room itself, so whoever saves last still saves everyone's work.
 */
export const useNeonCopy = (
  doc: Y.Doc,
  ceremonyId: string,
  authHeader: AuthHeader
) => {
  const syncStatus = useSyncStatus({ smooth: true });
  const [state, setState] = useState<LiveSaveState>("saved");
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headerRef = useRef(authHeader);
  headerRef.current = authHeader;
  const statusRef = useRef(syncStatus);
  statusRef.current = syncStatus;

  const save = useCallback(async (): Promise<void> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (!dirty.current) {
      return;
    }
    dirty.current = false;
    setState("saving");
    try {
      const response = await fetch(
        `${API_PATH}?resource=live-sync&id=${encodeURIComponent(ceremonyId)}`,
        { headers: { ...headerRef.current }, method: "POST" }
      );
      if (!response.ok) {
        throw new Error(`Save failed (${response.status}).`);
      }
      setState(dirty.current ? "unsaved" : "saved");
    } catch {
      dirty.current = true;
      setState("error");
    }
  }, [ceremonyId]);

  const schedule = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => {
      // Liveblocks must hold the edit before the server reads the room.
      if (statusRef.current === "synchronized") {
        save();
      } else {
        schedule();
      }
    }, SYNC_DELAY_MS);
  }, [save]);

  useEffect(() => {
    const onTransaction = (transaction: Y.Transaction) => {
      if (transaction.local && transaction.changed.size > 0) {
        dirty.current = true;
        setState("unsaved");
        schedule();
      }
    };
    doc.on("afterTransaction", onTransaction);
    return () => doc.off("afterTransaction", onTransaction);
  }, [doc, schedule]);

  // Save what is left when the editor closes.
  useEffect(
    () => () => {
      if (dirty.current) {
        save();
      }
    },
    [save]
  );

  /** Saves now (waiting for Liveblocks first), for Print and leaving. */
  const flush = useCallback(async (): Promise<void> => {
    for (
      let tries = 0;
      tries < 20 && statusRef.current !== "synchronized";
      tries += 1
    ) {
      await new Promise((resolve) => {
        setTimeout(resolve, 150);
      });
    }
    await save();
  }, [save]);

  return { flush, state, syncStatus };
};

/** This person's name and cursor color, from the Liveblocks session. */
export const useCaretUser = (): { color: string; name: string } => {
  const info = useSelf((me) => me.info) as
    | { color?: string; name?: string }
    | undefined;
  return {
    color: info?.color ?? "#2f7d5b",
    name: info?.name ?? "You",
  };
};
