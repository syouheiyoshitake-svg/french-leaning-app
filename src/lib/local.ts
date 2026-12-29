import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AppEvent, Flag, GrammarLog, LogEntry, Settings } from "./types";

/** What is kept on the device. pending = 1 until the server has it. */
interface Schema extends DBSchema {
  logs: { key: string; value: LogEntry & { pending: 0 | 1 }; indexes: { pending: number } };
  grammar: { key: string; value: GrammarLog & { pending: 0 | 1 }; indexes: { pending: number } };
  events: { key: string; value: AppEvent & { pending: 0 | 1 } };
  flags: { key: string; value: Flag & { pending: 0 | 1 } };
  kv: { key: string; value: unknown };
}
export type LocalDB = IDBPDatabase<Schema>;

export function openLocal(name = "french", onBlocked?: () => void): Promise<LocalDB> {
  return openDB<Schema>(name, 3, {
    upgrade(db, from) {
      if (from < 2) db.createObjectStore("grammar", { keyPath: "id" }).createIndex("pending", "pending");
      if (from < 3) db.createObjectStore("events", { keyPath: "id" });
      if (from >= 1) return;
      db.createObjectStore("logs", { keyPath: "id" }).createIndex("pending", "pending");
      db.createObjectStore("flags", { keyPath: "word_id" });
      db.createObjectStore("kv");
    },
    // An older version of the app is still open in another tab
    blocked: () => onBlocked?.(),
    // A newer version wants to open: step aside instead of holding it up
    blocking: (_from, _to, event) => (event.target as IDBDatabase).close(),
  });
}

export async function clearLocal(db: LocalDB): Promise<void> {
  const tx = db.transaction(["logs", "grammar", "events", "flags", "kv"], "readwrite");
  await Promise.all([
    tx.objectStore("logs").clear(),
    tx.objectStore("grammar").clear(),
    tx.objectStore("events").clear(),
    tx.objectStore("flags").clear(),
    tx.objectStore("kv").clear(),
    tx.done,
  ]);
}

export type StoredSettings = Settings & { pending: 0 | 1 };
