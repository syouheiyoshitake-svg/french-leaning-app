import { clearLocal, openLocal, type LocalDB, type StoredSettings } from "./local";
import type { Remote } from "./remote";
import { byTime, getScheduler, replayAll, replayPatterns, replayWord, type CardState, type PatternState, type Scheduler } from "./srs";
import { syncOnce } from "./sync";
import { DEFAULT_SETTINGS, type AppEvent, type Flag, type FlagStatus, type GrammarLog, type LogEntry, type Settings } from "./types";

export type SyncState = "idle" | "syncing" | "offline" | "error" | "signed-out";
export type AppState = {
  ready: boolean;
  error: string | null;
  logs: LogEntry[];
  grammar: GrammarLog[];
  /** Review state for each grammar pattern */
  patterns: Map<string, PatternState>;
  events: AppEvent[];
  /** Database scripts that haven't been run in Supabase yet */
  missing: string[];
  cards: Map<string, CardState>;
  flags: Map<string, Flag>;
  settings: Settings;
  pending: number;
  sync: SyncState;
};

const EMPTY: AppState = {
  ready: false,
  error: null,
  logs: [],
  grammar: [],
  patterns: new Map(),
  events: [],
  missing: [],
  cards: new Map(),
  flags: new Map(),
  settings: DEFAULT_SETTINGS,
  pending: 0,
  sync: "idle",
};

type Options = {
  remote: Remote;
  /** The signed-in user, or null if that can't be found out (offline) or nobody is signed in */
  getUserId: () => Promise<string | null>;
  isOnline: () => boolean;
  dbName?: string;
};

/** Everything the screens show. All reads and writes go to the device first; the server follows. */
export class Store {
  private state = EMPTY;
  private listeners = new Set<() => void>();
  private db!: LocalDB;
  private scheduler!: Scheduler;
  private running: Promise<void> | null = null;
  private again = false;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private opts: Options) {}

  /** Device writes and reloads take turns, so a reload can't drop an answer that is being saved. */
  private turn<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => {});
    return next;
  }

  getState = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private set(patch: Partial<AppState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  async init(): Promise<void> {
    try {
      [this.db, this.scheduler] = await Promise.all([openLocal(this.opts.dbName, () => this.set({ error: "Another tab has an older version of the app open. Close it, then reload this page." })), getScheduler()]);
      await this.load();
      this.set({ ready: true, error: null });
    } catch (e) {
      this.set({ error: e instanceof Error ? e.message : String(e) });
      return;
    }
    await this.sync();
  }

  private load = () => this.turn(async () => {
    const [logs, grammar, events, flags, settings] = await Promise.all([
      this.db.getAll("logs"),
      this.db.getAll("grammar"),
      this.db.getAll("events"),
      this.db.getAll("flags"),
      this.db.get("kv", "settings") as Promise<StoredSettings | undefined>,
    ]);
    this.set({
      logs,
      cards: replayAll(this.scheduler, logs),
      grammar,
      patterns: replayPatterns(this.scheduler, grammar),
      events: events.sort(byTime),
      flags: new Map(flags.map((f) => [f.word_id, f])),
      settings: settings ?? DEFAULT_SETTINGS,
      pending: logs.filter((l) => l.pending).length + grammar.filter((l) => l.pending).length + events.filter((l) => l.pending).length + flags.filter((f) => f.pending).length + (settings?.pending ?? 0),
    });
  });

  async answer(entry: LogEntry): Promise<void> {
    await this.turn(() => this.saveAnswer(entry));
    void this.sync();
  }

  private async saveAnswer(entry: LogEntry) {
    await this.db.put("logs", { ...entry, pending: 1 });
    const logs = [...this.state.logs, entry];
    const card = replayWord(this.scheduler, logs.filter((l) => l.word_id === entry.word_id));
    const cards = new Map(this.state.cards);
    if (card) cards.set(entry.word_id, card);
    this.set({ logs, cards, pending: this.state.pending + 1 });
  }

  async answerGrammar(entry: GrammarLog): Promise<void> {
    await this.turn(async () => {
      await this.db.put("grammar", { ...entry, pending: 1 });
      const grammar = [...this.state.grammar, entry];
      this.set({ grammar, patterns: replayPatterns(this.scheduler, grammar), pending: this.state.pending + 1 });
    });
    void this.sync();
  }

  async addEvent(event: AppEvent): Promise<void> {
    await this.turn(async () => {
      await this.db.put("events", { ...event, pending: 1 });
      this.set({ events: [...this.state.events, event], pending: this.state.pending + 1 });
    });
    void this.sync();
  }

  async setFlag(word_id: string, status: FlagStatus): Promise<void> {
    const flag: Flag = { word_id, status, updated_at: new Date().toISOString() };
    await this.turn(async () => {
      await this.db.put("flags", { ...flag, pending: 1 });
      this.set({ flags: new Map(this.state.flags).set(word_id, flag), pending: this.state.pending + 1 });
    });
    void this.sync();
  }

  async saveSettings(patch: Partial<Settings>): Promise<void> {
    const { session_size, new_per_day, placement } = { ...this.state.settings, ...patch };
    const settings: Settings = { session_size, new_per_day, placement, updated_at: new Date().toISOString() };
    await this.turn(async () => {
      await this.db.put("kv", { ...settings, pending: 1 }, "settings");
      this.set({ settings, pending: this.state.pending + 1 });
    });
    void this.sync();
  }

  /** One sync at a time. A request made during a sync runs another right after it. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.runSync();
      } while (this.again && this.state.sync === "idle");
      this.running = null;
    })();
    return this.running;
  }

  private async runSync() {
    if (!this.opts.isOnline()) return this.set({ sync: "offline" });
    this.set({ sync: "syncing" });
    try {
      const user = await this.opts.getUserId();
      if (!user) return this.set({ sync: "signed-out" });
      const owner = await this.db.get("kv", "owner");
      if (owner !== user) {
        // Another person signed in on this device: never mix two people's history
        if (owner) await clearLocal(this.db);
        await this.db.put("kv", user, "owner");
        await this.load();
      }
      const { missing } = await syncOnce(this.db, this.opts.remote);
      await this.load();
      this.set({ sync: "idle", missing });
    } catch {
      this.set({ sync: this.opts.isOnline() ? "error" : "offline" });
    }
  }

  async clear() {
    await clearLocal(this.db);
    this.set({ ...EMPTY });
  }
}
