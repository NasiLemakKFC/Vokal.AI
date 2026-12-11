import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  SavedSession,
  SessionSummary,
  SessionSummaryPage,
} from "@/lib/nlp/sessionStore";

interface StoredLocalSession extends SavedSession {
  userId: string;
  createdAt: string;
}

interface LocalSessionStoreFile {
  version: 1;
  sessions: StoredLocalSession[];
}

export class DuplicateSessionError extends Error {
  readonly code = 11000;
  constructor(message = "A session with this ID already exists.") {
    super(message);
    this.name = "DuplicateSessionError";
  }
}

const VALID_MODES = new Set(["company", "role", "general"]);

let mutationQueue: Promise<unknown> = Promise.resolve();

function withStoreLock<T>(task: () => Promise<T>): Promise<T> {
  const next = mutationQueue.then(task, task);
  mutationQueue = next.catch(() => {});
  return next;
}

export function resolveLocalSessionsPath(): string {
  const custom = process.env.LOCAL_SESSIONS_FILE?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  return path.join(process.cwd(), ".data", "sessions.json");
}

function toSavedSession(record: StoredLocalSession): SavedSession {
  return {
    id: record.id,
    completedAt: record.completedAt,
    mode: record.mode,
    company: record.company,
    role: record.role,
    jobDescription: record.jobDescription,
    tailorReport: record.tailorReport ?? null,
    answers: record.answers,
    overallScore: record.overallScore,
    starScore: record.starScore,
    deliveryScore: record.deliveryScore ?? null,
    presenceScore: record.presenceScore ?? null,
  };
}

function completedAtMs(value: string): number {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

async function readStoreRecords(): Promise<StoredLocalSession[]> {
  const filePath = resolveLocalSessionsPath();
  try {
    const raw = await fs.readFile(filePath, "utf8");
    if (!raw.trim()) return [];
    const parsed = JSON.parse(raw) as Partial<LocalSessionStoreFile> | StoredLocalSession[];
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return Array.isArray(parsed.sessions) ? parsed.sessions : [];
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

async function writeStoreRecords(records: StoredLocalSession[]): Promise<void> {
  const filePath = resolveLocalSessionsPath();
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const payload: LocalSessionStoreFile = {
    version: 1,
    sessions: records,
  };
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), "utf8");
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

export async function listLocalSessions(
  userId: string,
  limit = 50
): Promise<SavedSession[]> {
  const records = await readStoreRecords();
  return records
    .filter((r) => r.userId === userId)
    .sort((a, b) => completedAtMs(b.completedAt) - completedAtMs(a.completedAt))
    .slice(0, limit)
    .map(toSavedSession);
}

export async function listLocalSessionSummaries(
  userId: string,
  opts: {
    page: number;
    limit: number;
    q?: string;
    mode?: string;
    sort?: string;
  }
): Promise<SessionSummaryPage> {
  const records = await readStoreRecords();
  const qLower = (opts.q ?? "").trim().toLowerCase();
  const modeFilter = opts.mode && VALID_MODES.has(opts.mode) ? opts.mode : "";
  const sortParam = opts.sort ?? "newest";

  const filtered = records.filter((r) => {
    if (r.userId !== userId) return false;
    if (modeFilter && r.mode !== modeFilter) return false;
    if (qLower) {
      const company = (r.company ?? "").toLowerCase();
      const role = (r.role ?? "").toLowerCase();
      const firstQ = (r.answers?.[0]?.question ?? "").toLowerCase();
      if (
        !company.includes(qLower) &&
        !role.includes(qLower) &&
        !firstQ.includes(qLower)
      ) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => {
    const scoreA = typeof a.overallScore === "number" ? a.overallScore : 0;
    const scoreB = typeof b.overallScore === "number" ? b.overallScore : 0;
    const timeDiff = completedAtMs(b.completedAt) - completedAtMs(a.completedAt);
    if (sortParam === "highest") {
      return scoreB - scoreA || timeDiff;
    }
    if (sortParam === "lowest") {
      return scoreA - scoreB || timeDiff;
    }
    return timeDiff;
  });

  const total = filtered.length;
  const start = (opts.page - 1) * opts.limit;
  const pageRows = filtered.slice(start, start + opts.limit);

  const summaries: SessionSummary[] = pageRows.map((row) => ({
    id: row.id,
    completedAt: row.completedAt,
    mode: row.mode,
    company: typeof row.company === "string" ? row.company : "",
    role: typeof row.role === "string" ? row.role : "",
    answerCount: Array.isArray(row.answers) ? row.answers.length : 0,
    firstQuestion:
      typeof row.answers?.[0]?.question === "string" ? row.answers[0].question : "",
    overallScore: typeof row.overallScore === "number" ? row.overallScore : 0,
    starScore: typeof row.starScore === "number" ? row.starScore : 0,
    deliveryScore:
      typeof row.deliveryScore === "number" ? row.deliveryScore : null,
    presenceScore:
      typeof row.presenceScore === "number" ? row.presenceScore : null,
  }));

  return {
    summaries,
    total,
    page: opts.page,
    limit: opts.limit,
    hasMore: opts.page * opts.limit < total,
  };
}

export async function getLocalSessionById(
  userId: string,
  id: string
): Promise<SavedSession | null> {
  const records = await readStoreRecords();
  const match = records.find((r) => r.userId === userId && r.id === id);
  return match ? toSavedSession(match) : null;
}

export async function insertLocalSession(
  userId: string,
  session: SavedSession
): Promise<SavedSession> {
  return withStoreLock(async () => {
    const records = await readStoreRecords();
    if (records.some((r) => r.userId === userId && r.id === session.id)) {
      throw new DuplicateSessionError();
    }

    const stored: StoredLocalSession = {
      ...session,
      userId,
      createdAt: new Date().toISOString(),
    };
    records.push(stored);
    await writeStoreRecords(records);
    return toSavedSession(stored);
  });
}

export async function deleteLocalSession(
  userId: string,
  id: string
): Promise<boolean> {
  return withStoreLock(async () => {
    const records = await readStoreRecords();
    const next = records.filter((r) => !(r.userId === userId && r.id === id));
    if (next.length === records.length) {
      return false;
    }
    await writeStoreRecords(next);
    return true;
  });
}
