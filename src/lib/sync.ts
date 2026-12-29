import type { LocalDB, StoredSettings } from "./local";
import type { Remote } from "./remote";
import type { Flag } from "./types";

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

/** Sends what's waiting, then fetches what's new. Safe to repeat or interrupt at any point. */
export async function syncOnce(db: LocalDB, remote: Remote): Promise<{ changed: boolean }> {
  let changed = false;

  // Answers
  const waiting = await db.getAllFromIndex("logs", "pending", 1);
  if (waiting.length) {
    await remote.pushLogs(waiting.map(withoutPending));
    const tx = db.transaction("logs", "readwrite");
    for (const l of waiting) await tx.store.put({ ...l, pending: 0 });
    await tx.done;
  }
  const cursor = (await db.get("kv", "cursor")) as string | undefined;
  const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
  const pulled = await remote.pullLogs(since);
  {
    const tx = db.transaction(["logs", "kv"], "readwrite");
    let last = cursor ?? null;
    for (const { received_at, ...log } of pulled) {
      if (!(await tx.objectStore("logs").getKey(log.id))) {
        await tx.objectStore("logs").put({ ...log, pending: 0 });
        changed = true;
      }
      if (!last || newer(received_at, last)) last = received_at;
    }
    if (last) await tx.objectStore("kv").put(last, "cursor");
    await tx.done;
  }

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
  return { changed };
}
