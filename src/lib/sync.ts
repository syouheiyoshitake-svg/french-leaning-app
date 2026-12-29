import type { LocalDB, StoredSettings } from "./local";
import { MissingTable, type FromServer, type Remote } from "./remote";
import type { AppEvent, Flag, GrammarLog, LogEntry } from "./types";

/**
 * Rows can become visible slightly out of order when two devices save at once,
 * so each fetch looks back a little. Rows already on the device are ignored.
 */
const OVERLAP_MS = 5 * 60_000;

const newer = (a: string, b: string) => Date.parse(a) > Date.parse(b);

function withoutPending<T extends { pending: 0 | 1 }>(row: T): Omit<T, "pending"> {
  const copy: Partial<T> = { ...row };
  delete copy.pending;
  return copy as Omit<T, "pending">;
}

/** Sends waiting answers and fetches new ones, for one of the append-only logs. */
async function syncLog<T extends LogEntry | GrammarLog | AppEvent>(
  db: LocalDB,
  store: "logs" | "grammar" | "events",
  push: (rows: T[]) => Promise<void>,
  pull: (since: string | null) => Promise<FromServer<T>[]>,
): Promise<boolean> {
  type Stored = LogEntry & GrammarLog & AppEvent & { pending: 0 | 1 }; // which of the two depends on the store
  let changed = false;
  const cursorKey = store === "logs" ? "cursor" : `${store}-cursor`;
  const waiting = (await db.getAll(store)).filter((l) => l.pending) as unknown as Stored[];
  if (waiting.length) {
    await push(waiting.map((l) => withoutPending(l) as unknown as T));
    const tx = db.transaction(store, "readwrite");
    for (const l of waiting) await tx.objectStore(store).put({ ...l, pending: 0 });
    await tx.done;
  }
  const cursor = (await db.get("kv", cursorKey)) as string | undefined;
  const pulled = await pull(cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null);
  const tx = db.transaction([store, "kv"], "readwrite");
  let last = cursor ?? null;
  for (const { received_at, ...row } of pulled) {
    const log = { ...row, pending: 0 } as unknown as Stored;
    if (!(await tx.objectStore(store).getKey(log.id))) {
      await tx.objectStore(store).put(log);
      changed = true;
    }
    if (!last || newer(received_at, last)) last = received_at;
  }
  if (last) await tx.objectStore("kv").put(last, cursorKey);
  await tx.done;
  return changed;
}

/** Sends what's waiting, then fetches what's new. Safe to repeat or interrupt at any point. */
export async function syncOnce(db: LocalDB, remote: Remote): Promise<{ changed: boolean; missing: string[] }> {
  let changed = await syncLog<LogEntry>(db, "logs", remote.pushLogs, remote.pullLogs);

  // Flags: the newest change wins
  const flags = (await db.getAll("flags")).filter((f) => f.pending);
  if (flags.length) {
    await remote.pushFlags(flags.map(({ word_id, status, updated_at }): Flag => ({ word_id, status, updated_at })));
    for (const f of flags) {
      const now = await db.get("flags", f.word_id);
      if (now?.updated_at === f.updated_at) await db.put("flags", { ...f, pending: 0 });
    }
  }
  for (const f of await remote.pullFlags()) {
    const mine = await db.get("flags", f.word_id);
    if (!mine || newer(f.updated_at, mine.updated_at)) {
      await db.put("flags", { ...f, pending: 0 });
      changed = true;
    }
  }

  // Settings: the newest change wins
  const own = (await db.get("kv", "settings")) as StoredSettings | undefined;
  if (own?.pending) {
    await remote.pushSettings(withoutPending(own));
    const now = (await db.get("kv", "settings")) as StoredSettings;
    if (now.updated_at === own.updated_at) await db.put("kv", { ...own, pending: 0 }, "settings");
  }
  const theirs = await remote.pullSettings();
  const mine = (await db.get("kv", "settings")) as StoredSettings | undefined;
  if (theirs && (!mine || newer(theirs.updated_at, mine.updated_at))) {
    await db.put("kv", { ...theirs, pending: 0 }, "settings");
    changed = true;
  }

  // The newer parts come last, so a database without their tables can't hold up the rest
  const missing: string[] = [];
  const optional = async (script: string, run: () => Promise<boolean>) => {
    try {
      if (await run()) changed = true;
    } catch (e) {
      if (!(e instanceof MissingTable)) throw e;
      missing.push(script);
    }
  };
  await optional("0002_grammar.sql", () => syncLog<GrammarLog>(db, "grammar", remote.pushGrammar, remote.pullGrammar));
  await optional("0003_events.sql", () => syncLog<AppEvent>(db, "events", remote.pushEvents, remote.pullEvents));
  return { changed, missing };
}
