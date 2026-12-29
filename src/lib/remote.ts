import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppEvent, Flag, GrammarLog, LogEntry, Settings } from "./types";

export type FromServer<T> = T & { received_at: string };

/** The database script for a newer part of the app hasn't been run yet. */
export class MissingTable extends Error {}

/** The server side of syncing. Tests use an in-memory version. */
export interface Remote {
  pushLogs(logs: LogEntry[]): Promise<void>;
  pullLogs(since: string | null): Promise<FromServer<LogEntry>[]>;
  pushGrammar(logs: GrammarLog[]): Promise<void>;
  pullGrammar(since: string | null): Promise<FromServer<GrammarLog>[]>;
  pushEvents(events: AppEvent[]): Promise<void>;
  pullEvents(since: string | null): Promise<FromServer<AppEvent>[]>;
  pushFlags(flags: Flag[]): Promise<void>;
  pullFlags(): Promise<Flag[]>;
  pushSettings(s: Settings): Promise<void>;
  pullSettings(): Promise<Settings | null>;
}

const PAGE = 500;
const LOG_COLUMNS =
  "id, word_id, session_id, exercise, attempt, selected, is_correct, rating, response_ms, device, reviewed_at, received_at";
const GRAMMAR_COLUMNS =
  "id, item_id, topic_id, pattern_id, focus_id, session_id, mode, attempt, response, result, response_ms, device, reviewed_at, received_at";

function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error?.code === "PGRST205" || res.error?.code === "42P01") throw new MissingTable(res.error.message);
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function supabaseRemote(client: () => SupabaseClient): Remote {
  async function push(table: string, rows: { id: string }[]) {
    for (let i = 0; i < rows.length; i += PAGE) {
      check(await client().from(table).upsert(rows.slice(i, i + PAGE), { onConflict: "id", ignoreDuplicates: true }));
    }
  }
  async function pull<T>(table: string, columns: string, since: string | null): Promise<FromServer<T>[]> {
    const all: FromServer<T>[] = [];
    for (;;) {
      let q = client().from(table).select(columns).order("received_at").order("id");
      if (since) q = q.gte("received_at", since);
      const page = check(await q.range(all.length, all.length + PAGE - 1)) as unknown as FromServer<T>[];
      all.push(...page);
      if (page.length < PAGE) return all;
    }
  }
  return {
    pushLogs: (logs) => push("review_log", logs),
    pullLogs: (since) => pull<LogEntry>("review_log", LOG_COLUMNS, since),
    pushGrammar: (logs) => push("grammar_log", logs),
    pullGrammar: (since) => pull<GrammarLog>("grammar_log", GRAMMAR_COLUMNS, since),
    pushEvents: (events) => push("event_log", events),
    pullEvents: (since) => pull<AppEvent>("event_log", "id, kind, data, device, reviewed_at, received_at", since),
    async pushFlags(flags) {
      check(await client().from("word_flags").upsert(flags, { onConflict: "user_id,word_id" }));
    },
    async pullFlags() {
      const all: Flag[] = [];
      for (;;) {
        const page = check(
          await client().from("word_flags").select("word_id, status, updated_at").order("word_id").range(all.length, all.length + PAGE - 1),
        ) as Flag[];
        all.push(...page);
        if (page.length < PAGE) return all;
      }
    },
    async pushSettings(s) {
      check(await client().from("user_settings").upsert(s, { onConflict: "user_id" }));
    },
    async pullSettings() {
      const rows = check(
        await client().from("user_settings").select("session_size, new_per_day, placement, updated_at").limit(1),
      ) as Settings[];
      return rows[0] ?? null;
    },
  };
}
