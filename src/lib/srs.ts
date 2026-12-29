import { DefaultScheduler, Rating } from "ts-fsrs";
import type { GrammarLog, LogEntry } from "./types";

export type Scheduler = Awaited<ReturnType<typeof DefaultScheduler<"FSRS-7">>>;
type ReviewInput = Parameters<Scheduler["review"]>[0];
export type FsrsCard = ReviewInput["card"];
type Grade = ReviewInput["grade"];

let promise: Promise<Scheduler> | null = null;
/**
 * 90% target retention. Fuzz is off on purpose: every device replays the same log,
 * so the same answers must always give the same schedule.
 */
export function getScheduler(): Promise<Scheduler> {
  promise ??= DefaultScheduler<"FSRS-7">({
    version: "FSRS-7",
    desiredRetention: 0.9,
    enableFuzz: false,
    enableShortTerm: true,
    learningSteps: ["10m", "1h"],
    relearningSteps: ["30m"],
    maximumInterval: 365,
    allowModelOverride: false,
  });
  return promise;
}

export type Confidence = "sure" | "unsure";
export function toRating(isCorrect: boolean, confidence: Confidence | null): 1 | 2 | 3 {
  if (!isCorrect) return Rating.Again as 1;
  return confidence === "unsure" ? (Rating.Hard as 2) : (Rating.Good as 3);
}

type Timed = { id: string; reviewed_at: string };

export type CardState = {
  wordId: string;
  fsrs: FsrsCard;
  dueAt: Date;
  firstSeen: string;
  reviews: number;
  passedReading: boolean;
  passedListening: boolean;
};

export const byTime = (a: Timed, b: Timed) =>
  Date.parse(a.reviewed_at) - Date.parse(b.reviewed_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Works out one word's state by replaying its answers in order. */
export function replayWord(scheduler: Scheduler, logs: LogEntry[]): CardState | null {
  const scored = logs.filter((l) => l.attempt === 1 && l.rating !== null).sort(byTime);
  if (scored.length === 0) return null;
  let fsrs = scheduler.newCard({ now: new Date(scored[0].reviewed_at) });
  let passedReading = false;
  let passedListening = false;
  for (const l of scored) {
    fsrs = scheduler.review({ card: fsrs, grade: l.rating as Grade, now: new Date(l.reviewed_at) }).card;
    if (l.is_correct && l.exercise === "listen") passedListening = true;
    if (l.is_correct && l.exercise !== "listen") passedReading = true;
  }
  return {
    wordId: scored[0].word_id,
    fsrs,
    dueAt: fsrs.dueAt,
    firstSeen: scored[0].reviewed_at,
    reviews: scored.length,
    passedReading,
    passedListening,
  };
}

export function replayAll(scheduler: Scheduler, logs: LogEntry[]): Map<string, CardState> {
  const groups = new Map<string, LogEntry[]>();
  for (const l of logs) {
    const g = groups.get(l.word_id);
    if (g) g.push(l);
    else groups.set(l.word_id, [l]);
  }
  const cards = new Map<string, CardState>();
  for (const [id, g] of groups) {
    const c = replayWord(scheduler, g);
    if (c) cards.set(id, c);
  }
  return cards;
}

/** "Known" means the word has been passed both by reading and by ear. */
export const isKnown = (c: CardState) => c.passedReading && c.passedListening;

export type PatternState = { patternId: string; dueAt: Date; reviews: number };

/**
 * Schedules each grammar pattern. A session often asks about one pattern several times,
 * so those answers count as a single review: any miss makes it "again".
 */
export function replayPatterns(scheduler: Scheduler, logs: GrammarLog[]): Map<string, PatternState> {
  const groups = new Map<string, Map<string, GrammarLog[]>>();
  for (const l of [...logs].sort(byTime)) {
    if (l.attempt !== 1 || l.mode === "diagnostic") continue;
    const sessions = groups.get(l.pattern_id) ?? new Map<string, GrammarLog[]>();
    sessions.set(l.session_id, [...(sessions.get(l.session_id) ?? []), l]);
    groups.set(l.pattern_id, sessions);
  }
  const states = new Map<string, PatternState>();
  for (const [patternId, sessions] of groups) {
    let card: FsrsCard | null = null;
    for (const answers of sessions.values()) {
      const now = new Date(answers.at(-1)!.reviewed_at);
      const results = answers.map((a) => a.result);
      const grade = results.includes("wrong") ? Rating.Again : results.includes("almost") ? Rating.Hard : Rating.Good;
      card = scheduler.review({ card: card ?? scheduler.newCard({ now }), grade: grade as Grade, now }).card;
    }
    if (card) states.set(patternId, { patternId, dueAt: card.dueAt, reviews: sessions.size });
  }
  return states;
}
