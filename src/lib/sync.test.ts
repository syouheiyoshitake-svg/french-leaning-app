import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import type { Remote, ServerLog } from "./remote";
import { Store } from "./store";
import type { Flag, LogEntry, Settings } from "./types";
import { WORDS } from "./words";

function server() {
  const logs = new Map<string, ServerLog>();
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
