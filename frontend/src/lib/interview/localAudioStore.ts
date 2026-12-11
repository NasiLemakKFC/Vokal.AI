/**
 * Client-side IndexedDB store for session audio recordings.
 * Keeps audio clips 100% local to the user's browser (never uploaded to MongoDB)
 * while allowing full audio playback in /reports after finishing a session.
 */

export interface StoredAnswerAudio {
  mainBlob?: Blob | null;
  followUpBlob?: Blob | null;
}

interface StoredSessionAudioRecord {
  sessionId: string;
  savedAt: number;
  answers: Record<number, StoredAnswerAudio>;
}

const DB_NAME = "vokalai_session_audio_v1";
const STORE_NAME = "sessions";
const DB_VERSION = 1;
const MAX_STORED_SESSIONS = 20;

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openAudioDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "sessionId" });
          store.createIndex("savedAt", "savedAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function pruneOldSessions(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const rows = (allReq.result as StoredSessionAudioRecord[]) ?? [];
        if (rows.length <= MAX_STORED_SESSIONS) return;
        rows.sort((a, b) => b.savedAt - a.savedAt);
        for (const stale of rows.slice(MAX_STORED_SESSIONS)) {
          store.delete(stale.sessionId);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Persist recorded audio blobs for a completed session in browser IndexedDB.
 * Silently no-ops if IndexedDB is unavailable or quota is exceeded.
 */
export async function saveSessionAudio(
  sessionId: string,
  answers: Record<number, StoredAnswerAudio>
): Promise<void> {
  if (!sessionId || !hasIndexedDb()) return;

  const cleaned: Record<number, StoredAnswerAudio> = {};
  let hasAnyBlob = false;
  for (const [key, entry] of Object.entries(answers)) {
    const mainBlob = entry?.mainBlob && entry.mainBlob.size > 0 ? entry.mainBlob : null;
    const followUpBlob =
      entry?.followUpBlob && entry.followUpBlob.size > 0 ? entry.followUpBlob : null;
    if (mainBlob || followUpBlob) {
      cleaned[Number(key)] = { mainBlob, followUpBlob };
      hasAnyBlob = true;
    }
  }
  if (!hasAnyBlob) return;

  const db = await openAudioDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const record: StoredSessionAudioRecord = {
          sessionId,
          savedAt: Date.now(),
          answers: cleaned,
        };
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    await pruneOldSessions(db);
  } finally {
    db.close();
  }
}

/**
 * Load locally stored audio blobs for a session (returns empty object if none found).
 */
export async function loadSessionAudio(
  sessionId: string
): Promise<Record<number, StoredAnswerAudio>> {
  if (!sessionId || !hasIndexedDb()) return {};

  const db = await openAudioDb();
  if (!db) return {};

  try {
    return await new Promise<Record<number, StoredAnswerAudio>>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(sessionId);
        req.onsuccess = () => {
          const rec = req.result as StoredSessionAudioRecord | undefined;
          resolve(rec?.answers ?? {});
        };
        req.onerror = () => resolve({});
      } catch {
        resolve({});
      }
    });
  } finally {
    db.close();
  }
}

/**
 * Delete locally stored audio for a session when the user deletes that report.
 */
export async function deleteSessionAudio(sessionId: string): Promise<void> {
  if (!sessionId || !hasIndexedDb()) return;

  const db = await openAudioDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(sessionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  } finally {
    db.close();
  }
}
