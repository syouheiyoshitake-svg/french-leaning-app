import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Flag, LogEntry, Settings } from "./types";

/** What is kept on the device. pending = 1 until the server has it. */
interface Schema extends DBSchema {
  logs: { key: string; value: LogEntry & { pending: 0 | 1 }; indexes: { pending: number } };
  flags: { key: string; value: Flag & { pending: 0 | 1 } };
  kv: { key: string; value: unknown };
}
export type LocalDB = IDBPDatabase<Schema>;

export function openLocal(name = "french"): Promise<LocalDB> {
  return openDB<Schema>(name, 1, {
    upgrade(db) {
      db.createObjectStore("logs", { keyPath: "id" }).createIndex("pending", "pending");
      db.createObjectStore("flags", { keyPath: "word_id" });
      db.createObjectStore("kv");
    },
  });
}

export async function clearLocal(db: LocalDB): Promise<void> {
  const tx = db.transaction(["logs", "flags", "kv"], "readwrite");
  await Promise.all([
    tx.objectStore("logs").clear(),
    tx.objectStore("flags").clear(),
    tx.objectStore("kv").clear(),
    tx.done,
  ]);
}

export type StoredSettings = Settings & { pending: 0 | 1 };
export { deleteDB };
