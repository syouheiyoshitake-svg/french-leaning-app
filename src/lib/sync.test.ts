import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { openDB } from "idb";
import { MissingTable, type FromServer, type Remote } from "./remote";
import { Store } from "./store";
import type { AppEvent, Flag, GrammarLog, LogEntry, Settings } from "./types";
import { WORDS } from "./words";

function server() {
  const logs = new Map<string, FromServer<LogEntry>>();
  const grammar = new Map<string, FromServer<GrammarLog>>();
  const events = new Map<string, FromServer<AppEvent>>();
  const flags = new Map<string, Flag>();
  let settings: Settings | null = null;
  let tick = Date.parse("2026-01-05T12:00:00Z");
  const remote: Remote = {
    async pushLogs(l) {
      for (const x of l) if (!logs.has(x.id)) logs.set(x.id, { ...x, received_at: new Date((tick += 1000)).toISOString() });
    },
    async pullLogs(since) {
      return [...logs.values()].filter((l) => !since || l.received_at >= since);
    },
    async pushGrammar(l) {
      for (const x of l) if (!grammar.has(x.id)) grammar.set(x.id, { ...x, received_at: new Date((tick += 1000)).toISOString() });
    },
    pullGrammar: async (since) => [...grammar.values()].filter((l) => !since || l.received_at >= since),
    async pushEvents(l) {
      for (const x of l) if (!events.has(x.id)) events.set(x.id, { ...x, received_at: new Date((tick += 1000)).toISOString() });
    },
    pullEvents: async (since) => [...events.values()].filter((l) => !since || l.received_at >= since),
    async pushFlags(f) {
      for (const x of f) if (!flags.has(x.word_id) || flags.get(x.word_id)!.updated_at <= x.updated_at) flags.set(x.word_id, x);
    },
    pullFlags: async () => [...flags.values()],
    async pushSettings(s) {
      if (!settings || settings.updated_at <= s.updated_at) settings = s;
    },
    pullSettings: async () => settings,
  };
  return { remote, logs };
}

let n = 0;
function device(remote: Remote, user = "u1", dbName = `db${n++}`) {
  const d = { online: true, user };
  const store = new Store({ remote, dbName, isOnline: () => d.online, getUserId: async () => d.user });
  return Object.assign(d, { store, dbName });
}
const [A, B] = WORDS;
const entry = (word_id: string, over: Partial<LogEntry> = {}): LogEntry => ({
  id: crypto.randomUUID(), word_id, session_id: "s", exercise: "read", attempt: 1, selected: word_id, is_correct: true,
  rating: 3, response_ms: 1000, device: "phone", reviewed_at: "2026-01-05T10:00:00.000Z", ...over,
});

it("brings an offline phone review to the laptop", async () => {
  const { remote } = server();
  const phone = device(remote);
  const laptop = device(remote);
  await phone.store.init();
  await laptop.store.init();
  phone.online = false;
  await phone.store.answer(entry(A.id));
  await phone.store.sync();
  expect(phone.store.getState()).toMatchObject({ sync: "offline", pending: 1 });
  phone.online = true;
  await phone.store.sync();
  await laptop.store.sync();
  expect(phone.store.getState().pending).toBe(0);
  expect(laptop.store.getState().cards.get(A.id)!.dueAt).toEqual(phone.store.getState().cards.get(A.id)!.dueAt);
});

it("keeps both devices' offline answers to the same word", async () => {
  const { remote, logs } = server();
  const phone = device(remote);
  const laptop = device(remote);
  await Promise.all([phone.store.init(), laptop.store.init()]);
  phone.online = laptop.online = false;
  await phone.store.answer(entry(A.id));
  await laptop.store.answer(entry(A.id, { reviewed_at: "2026-01-05T11:30:00.000Z", exercise: "listen", device: "laptop" }));
  phone.online = laptop.online = true;
  await laptop.store.sync();
  await phone.store.sync();
  await laptop.store.sync();
  expect(logs.size).toBe(2);
  const [p, l] = [phone, laptop].map((d) => d.store.getState().cards.get(A.id)!);
  expect(p.reviews).toBe(2);
  expect(l.dueAt).toEqual(p.dueAt);
});

it("doesn't duplicate when the connection drops after sending", async () => {
  const { remote, logs } = server();
  let drop = true;
  const flaky: Remote = { ...remote, pushLogs: async (l) => { await remote.pushLogs(l); if (drop) throw new Error("lost"); } };
  const phone = device(flaky);
  await phone.store.init();
  await phone.store.answer(entry(A.id));
  await phone.store.sync();
  expect(phone.store.getState().sync).toBe("error");
  drop = false;
  await phone.store.sync();
  expect(phone.store.getState()).toMatchObject({ sync: "idle", pending: 0 });
  expect(phone.store.getState().logs).toHaveLength(1);
  expect(logs.size).toBe(1);
});

it("lets the newest change to a skipped word win", async () => {
  const { remote } = server();
  const phone = device(remote);
  const laptop = device(remote);
  await Promise.all([phone.store.init(), laptop.store.init()]);
  phone.online = false;
  await phone.store.setFlag(A.id, "known");
  await new Promise((r) => setTimeout(r, 5));
  await laptop.store.setFlag(A.id, "active");
  await laptop.store.sync();
  phone.online = true;
  await phone.store.sync();
  await laptop.store.sync();
  expect(phone.store.getState().flags.get(A.id)!.status).toBe("active");
  expect(laptop.store.getState().flags.get(A.id)!.status).toBe("active");
});

it("keeps history after closing the app, and separates two accounts", async () => {
  const one = server();
  const phone = device(one.remote);
  await phone.store.init();
  await phone.store.answer(entry(A.id));
  await phone.store.answer(entry(B.id));
  await phone.store.sync();
  const reopened = device(one.remote, "u1", phone.dbName);
  reopened.online = false;
  await reopened.store.init();
  expect(reopened.store.getState().cards.size).toBe(2);
  const other = device(server().remote, "u2", phone.dbName);
  await other.store.init();
  expect(other.store.getState().cards.size).toBe(0);
});

const answer = (over: Partial<GrammarLog> = {}): GrammarLog => ({
  id: crypto.randomUUID(), item_id: "pc-etre-01", topic_id: "passe-compose", pattern_id: "pc-etre", focus_id: "passe-compose", session_id: "g",
  mode: "learn", attempt: 1, response: "x", result: "right", response_ms: 1000, device: "laptop", reviewed_at: "2026-01-05T10:00:00.000Z", ...over,
});

it("syncs grammar answers between devices", async () => {
  const { remote } = server();
  const phone = device(remote);
  const laptop = device(remote);
  await Promise.all([phone.store.init(), laptop.store.init()]);
  await laptop.store.answerGrammar(answer());
  await laptop.store.sync();
  await phone.store.sync();
  expect(phone.store.getState().patterns.get("pc-etre")).toEqual(laptop.store.getState().patterns.get("pc-etre"));
});

it("keeps vocabulary syncing, and grammar answers safe, when the grammar table is missing", async () => {
  const { remote, logs } = server();
  const missing = async () => { throw new MissingTable("no table"); };
  const parts: Remote = { ...remote, pushGrammar: missing, pullGrammar: missing };
  const phone = device(parts);
  await phone.store.init();
  await phone.store.answerGrammar(answer());
  await phone.store.answer(entry(A.id));
  await phone.store.sync();
  expect(logs.size).toBe(1);
  expect(phone.store.getState()).toMatchObject({ sync: "idle", missing: ["0002_grammar.sql"], pending: 1 });
  Object.assign(parts, { pushGrammar: remote.pushGrammar, pullGrammar: remote.pullGrammar });
  await phone.store.sync();
  expect(phone.store.getState()).toMatchObject({ missing: [], pending: 0 });
});

it("keeps the history of someone updating from the first version", async () => {
  const old = await openDB("upgrade", 1, {
    upgrade(db) {
      db.createObjectStore("logs", { keyPath: "id" }).createIndex("pending", "pending");
      db.createObjectStore("flags", { keyPath: "word_id" });
      db.createObjectStore("kv");
    },
  });
  await old.put("logs", { ...entry(A.id), pending: 1 });
  await old.put("kv", "u1", "owner");
  old.close();
  const phone = device(server().remote, "u1", "upgrade");
  await phone.store.init();
  expect(phone.store.getState()).toMatchObject({ error: null, ready: true, pending: 0 });
  expect(phone.store.getState().cards.size).toBe(1);
});

it("syncs listening and speaking results", async () => {
  const { remote } = server();
  const phone = device(remote);
  const laptop = device(remote);
  await Promise.all([phone.store.init(), laptop.store.init()]);
  phone.online = false;
  await phone.store.addEvent({ id: crypto.randomUUID(), kind: "clip", data: { clip: "a01", first: 3, questions: 3, catches: 2, replays: 0, exam: false, ms: 1 }, device: "phone", reviewed_at: "2026-01-05T10:00:00.000Z" });
  phone.online = true;
  await phone.store.sync();
  await laptop.store.sync();
  expect(laptop.store.getState().events).toMatchObject([{ kind: "clip", data: { clip: "a01" } }]);
});
