import type { SupabaseClient } from "@supabase/supabase-js";
import type { Flag, LogEntry, Settings } from "./types";

export type ServerLog = LogEntry & { received_at: string };

/** The server side of syncing. Tests use an in-memory version. */
export interface Remote {
  pushLogs(logs: LogEntry[]): Promise<void>;
  pullLogs(since: string | null): Promise<ServerLog[]>;
  pushFlags(flags: Flag[]): Promise<void>;
  pullFlags(): Promise<Flag[]>;
  pushSettings(s: Settings): Promise<void>;
  pullSettings(): Promise<Settings | null>;
}

const PAGE = 500;
const LOG_COLUMNS =
  "id, word_id, session_id, exercise, attempt, selected, is_correct, rating, response_ms, device, reviewed_at, received_at";

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function supabaseRemote(client: () => SupabaseClient): Remote {
  return {
    async pushLogs(logs) {
      for (let i = 0; i < logs.length; i += PAGE) {
        check(await client().from("review_log").upsert(logs.slice(i, i + PAGE), { onConflict: "id", ignoreDuplicates: true }));
      }
    },
    async pullLogs(since) {
      const all: ServerLog[] = [];
      for (;;) {
        let q = client().from("review_log").select(LOG_COLUMNS).order("received_at").order("id");
        if (since) q = q.gte("received_at", since);
        const page = check(await q.range(all.length, all.length + PAGE - 1)) as ServerLog[];
        all.push(...page);
        if (page.length < PAGE) return all;
      }
    },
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
