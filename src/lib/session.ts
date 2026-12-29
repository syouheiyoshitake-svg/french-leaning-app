import { isProbablyKnown } from "./placement";
import type { CardState } from "./srs";
import type { Exercise, Flag, Settings } from "./types";
import { isClipWord, type Word } from "./words";

/** New words pause while more reviews than this are waiting. */
export const REVIEW_LIMIT = 100;

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Input = {
  words: Word[];
  cards: Map<string, CardState>;
  flags: Map<string, Flag>;
  settings: Settings;
  now: Date;
};

/** What there is to study right now. */
export function queueStatus({ words, cards, flags, settings, now }: Input) {
  const active = words.filter((w) => (flags.get(w.id)?.status ?? (isClipWord(w.id) ? "removed" : "active")) === "active");
  const due = active
    .filter((w) => (cards.get(w.id)?.dueAt.getTime() ?? Infinity) <= now.getTime())
    .sort((a, b) => cards.get(a.id)!.dueAt.getTime() - cards.get(b.id)!.dueAt.getTime())
    .map((w) => w.id);
  const unseen = active.filter((w) => !cards.has(w.id));
  const chosen = (w: Word) => flags.has(w.id); // picked by hand, such as from a listening clip
  const rest = unseen.filter((w) => !chosen(w));
  const fresh = [
    ...unseen.filter(chosen),
    ...rest.filter((w) => !isProbablyKnown(w.rank, settings.placement)),
    ...rest.filter((w) => isProbablyKnown(w.rank, settings.placement)),
  ].map((w) => w.id);
  const today = dayKey(now);
  const startedToday = [...cards.values()].filter((c) => dayKey(new Date(c.firstSeen)) === today).length;
  const paused = due.length > REVIEW_LIMIT;
  const newLeft = paused ? 0 : Math.min(fresh.length, Math.max(0, settings.new_per_day - startedToday));
  return { due, fresh, startedToday, paused, newLeft };
}

/** The next exercise for a word: read it first, then hear it, then rotate. */
export function pickExercise(card: CardState | undefined, canListen: boolean, hardToHear = false): Exercise {
  if (!card) return "read";
  if (canListen && !card.passedListening) return "listen";
  if (!card.passedReading) return "read";
  const order: Exercise[] = canListen ? (hardToHear ? ["listen", "sentence"] : ["sentence", "listen", "read"]) : ["sentence", "read"];
  return order[card.reviews % order.length];
}

export type Item = { wordId: string; exercise: Exercise; attempt: number; isNew: boolean };
export type Session = {
  id: string;
  queue: Item[];
  position: number;
  /** New words that step in when one is marked as already known */
  reserve: string[];
  first: Record<string, boolean>;
};

export function startSession(input: Input & { id: string; canListen: boolean; extraNew?: number; weakSounds?: string[] }): Session {
  const { due, fresh, newLeft } = queueStatus(input);
  const size = input.settings.session_size;
  const reviews = due.slice(0, size);
  const ipa = new Map(input.words.map((w) => [w.id, w.ipa]));
  const hard = (id: string) => (input.weakSounds ?? []).some((s) => ipa.get(id)?.includes(s));
  const newCount = input.extraNew
    ? Math.min(input.extraNew, fresh.length)
    : Math.min(newLeft, size - reviews.length);
  return {
    id: input.id,
    position: 0,
    first: {},
    reserve: fresh.slice(newCount),
    queue: [
      ...reviews.map((id) => ({
        wordId: id,
        exercise: pickExercise(input.cards.get(id), input.canListen, hard(id)),
        attempt: 1,
        isNew: false,
      })),
      ...fresh.slice(0, newCount).map((id) => ({ wordId: id, exercise: "read" as const, attempt: 1, isNew: true })),
    ],
  };
}

/** Moves on. A wrong answer sends the word to the end of the queue until it is right. */
export function advance(s: Session, isCorrect: boolean): Session {
  const item = s.queue[s.position];
  if (!item) return s;
  return {
    ...s,
    position: s.position + 1,
    first: item.attempt === 1 ? { ...s.first, [item.wordId]: isCorrect } : s.first,
    queue: isCorrect ? s.queue : [...s.queue, { ...item, attempt: item.attempt + 1 }],
  };
}

/** Drops the current new word and brings in the next one. */
export function skipKnown(s: Session): Session {
  const [next, ...reserve] = s.reserve;
  const queue = s.queue.filter((_, i) => i !== s.position);
  if (next) queue.splice(s.position, 0, { wordId: next, exercise: "read", attempt: 1, isNew: true });
  return { ...s, queue, reserve };
}

export function progress(s: Session) {
  const total = new Set(s.queue.map((q) => q.wordId)).size;
  const left = new Set(s.queue.slice(s.position).map((q) => q.wordId)).size;
  return { done: total - left, total };
}

// ---- Figures for the progress screen ----

const MAX_ANSWER_MS = 60_000; // a phone left lying around doesn't count as study time
const MAX_LONG_MS = 25 * 60_000; // clips and level checks are saved as one long answer

type Answer = { reviewed_at: string; response_ms: number; attempt: number; exercise?: Exercise; is_correct?: boolean; long?: boolean };

export function stats(logs: Answer[], now: Date) {
  const days = new Map<string, { answers: number; ms: number }>();
  const skill = { reading: { right: 0, all: 0 }, listening: { right: 0, all: 0 } };
  for (const l of logs) {
    const k = dayKey(new Date(l.reviewed_at));
    const d = days.get(k) ?? { answers: 0, ms: 0 };
    d.answers += 1;
    d.ms += Math.min(l.response_ms, l.long ? MAX_LONG_MS : MAX_ANSWER_MS);
    days.set(k, d);
    if (l.attempt === 1 && l.exercise) {
      const s = l.exercise === "listen" ? skill.listening : skill.reading;
      s.all += 1;
      if (l.is_correct) s.right += 1;
    }
  }
  const back = (n: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  let streak = 0;
  for (let n = days.has(back(0)) ? 0 : 1; days.has(back(n)); n++) streak += 1;
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const key = back(13 - i);
    return { key, minutes: (days.get(key)?.ms ?? 0) / 60_000, answers: days.get(key)?.answers ?? 0 };
  });
  return { streak, today: days.get(back(0)) ?? { answers: 0, ms: 0 }, last14, skill };
}
