import { weakestSkill } from "./assessment";
import { dayKey, queueStatus } from "./session";
import { ALL_WORDS } from "./words";
import type { AppState } from "./store";

export type Task = { id: "vocabulary" | "grammar" | "listen" | "sounds"; label: string; minutes: number; done: boolean; extra: boolean };

/** Today's part of the weekly plan: short tasks on the phone, longer ones on the laptop. */
export function todaysPlan(app: AppState, device: "phone" | "laptop", now: Date): Task[] {
  const today = dayKey(now);
  const isToday = (x: { reviewed_at: string }) => dayKey(new Date(x.reviewed_at)) === today;
  const q = queueStatus({ words: ALL_WORDS, cards: app.cards, flags: app.flags, settings: app.settings, now });
  const weakest = weakestSkill(app.events);
  const vocabulary: Task = { id: "vocabulary", label: "Vocabulary", minutes: 9, done: q.due.length + q.newLeft === 0, extra: false };
  const listen: Task = { id: "listen", label: "Listening", minutes: 6, done: app.events.some((e) => e.kind === "clip" && isToday(e)), extra: weakest === "listening" };
  if (device === "phone") return [vocabulary, listen];
  return [
    vocabulary,
    { id: "grammar", label: "Grammar", minutes: 13, done: app.grammar.filter((l) => isToday(l) && l.attempt === 1).length >= 4, extra: weakest === "grammar" },
    { id: "sounds", label: "Pronunciation", minutes: 8, done: app.events.filter((e) => e.kind === "sound" && isToday(e)).length >= 10, extra: false },
    ...(weakest === "listening" ? [listen] : []),
  ];
}
