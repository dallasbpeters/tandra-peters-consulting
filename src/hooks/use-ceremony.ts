import { useCallback, useEffect, useRef, useState } from "react";

import type {
  Ceremony,
  CeremonyApiBody,
  CeremonyReading,
  CeremonySummary,
  DraftField,
} from "../lib/ceremony";
import type { AuthHeader } from "../lib/desk-types";

const API_PATH = "/api/desk-ceremony";
const AUTOSAVE_DELAY_MS = 900;

export type SaveState = "saved" | "saving" | "unsaved" | "error";

const request = async (
  authHeader: AuthHeader,
  query: string,
  init: { body?: unknown; method?: "GET" | "POST" | "DELETE" } = {}
): Promise<CeremonyApiBody> => {
  const headers: Record<string, string> = { ...authHeader };
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${API_PATH}${query}`, {
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers,
    method: init.method ?? "GET",
  });
  let body: CeremonyApiBody;
  try {
    body = (await response.json()) as CeremonyApiBody;
  } catch {
    body = { error: `Request failed (${response.status}).`, ok: false };
  }
  if (!(response.ok && body.ok)) {
    throw new Error(body.error ?? `Request failed (${response.status}).`);
  }
  return body;
};

export const createCeremony = async (
  authHeader: AuthHeader,
  payload: Partial<Ceremony>
): Promise<Ceremony> => {
  const body = await request(authHeader, "", {
    body: payload,
    method: "POST",
  });
  if (!body.ceremony) {
    throw new Error("The server did not return the new ceremony.");
  }
  return body.ceremony;
};

/** Asks the AI for one field of one section, in Tandra's voice. */
export const draftCeremonyField = async (
  authHeader: AuthHeader,
  payload: {
    ceremony: Ceremony;
    field: DraftField;
    instruction: string;
    sectionId: string;
  }
): Promise<string> => {
  const body = await request(authHeader, "?resource=draft", {
    body: payload,
    method: "POST",
  });
  if (!body.draft) {
    throw new Error("The AI did not return a draft.");
  }
  return body.draft;
};

export const deleteCeremony = async (
  authHeader: AuthHeader,
  id: string
): Promise<void> => {
  await request(authHeader, `?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
};

export const useCeremonyList = (authHeader: AuthHeader) => {
  const [ceremonies, setCeremonies] = useState<CeremonySummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const body = await request(authHeader, "");
      setCeremonies(body.ceremonies ?? []);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load."
      );
    } finally {
      setIsLoading(false);
    }
  }, [authHeader]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { ceremonies, error, isLoading, reload, setCeremonies };
};

export const useCeremonyReadings = (authHeader: AuthHeader) => {
  const [readings, setReadings] = useState<CeremonyReading[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const body = await request(authHeader, "?resource=readings");
        if (!cancelled) {
          setReadings(body.readings ?? []);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load readings."
          );
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [authHeader]);

  const addReading = useCallback(
    async (
      reading: Pick<CeremonyReading, "author" | "body" | "title" | "tradition">
    ): Promise<CeremonyReading> => {
      const body = await request(authHeader, "?resource=readings", {
        body: reading,
        method: "POST",
      });
      if (!body.reading) {
        throw new Error("The server did not return the reading.");
      }
      const saved = body.reading;
      setReadings((current) => [...current, saved]);
      return saved;
    },
    [authHeader]
  );

  const removeReading = useCallback(
    async (id: string): Promise<void> => {
      await request(
        authHeader,
        `?resource=readings&id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      setReadings((current) => current.filter((entry) => entry.id !== id));
    },
    [authHeader]
  );

  return { addReading, error, readings, removeReading };
};

/**
 * Loads one ceremony and keeps it saved: every edit marks it unsaved and
 * schedules a save; only the newest edit's response is kept.
 */
export const useCeremonyEditor = (authHeader: AuthHeader, id: string) => {
  const [ceremony, setCeremony] = useState<Ceremony | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const editVersion = useRef(0);
  const savedVersion = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<Ceremony | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCeremony(null);
    setLoadError(null);
    const load = async () => {
      try {
        const body = await request(authHeader, `?id=${encodeURIComponent(id)}`);
        if (!cancelled && body.ceremony) {
          latest.current = body.ceremony;
          setCeremony(body.ceremony);
          setSaveState("saved");
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "Could not load."
          );
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [authHeader, id]);

  const saveNow = useCallback(async (): Promise<void> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const snapshot = latest.current;
    const version = editVersion.current;
    if (!snapshot || version === savedVersion.current) {
      return;
    }
    setSaveState("saving");
    setSaveError(null);
    try {
      await request(authHeader, "", { body: snapshot, method: "POST" });
      savedVersion.current = Math.max(savedVersion.current, version);
      if (editVersion.current === version) {
        setSaveState("saved");
      }
    } catch (error) {
      setSaveState("error");
      setSaveError(error instanceof Error ? error.message : "Save failed.");
    }
  }, [authHeader]);

  const update = useCallback(
    (change: (current: Ceremony) => Ceremony) => {
      const current = latest.current;
      if (!current) {
        return;
      }
      const next = change(current);
      latest.current = next;
      editVersion.current += 1;
      setCeremony(next);
      setSaveState("unsaved");
      if (timer.current) {
        clearTimeout(timer.current);
      }
      timer.current = setTimeout(() => {
        saveNow();
      }, AUTOSAVE_DELAY_MS);
    },
    [saveNow]
  );

  // Flush a pending save when leaving the editor.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        saveNow();
      }
    },
    [saveNow]
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (editVersion.current !== savedVersion.current) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return { ceremony, loadError, saveError, saveNow, saveState, update };
};
