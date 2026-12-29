import diagnostic from "@/data/grammar/diagnostic.json";
import topics from "@/data/grammar/topics.json";
import type { PatternState } from "./srs";
import type { GrammarLog, GrammarMode, GrammarResult } from "./types";
import { shuffle } from "./words";

export type GrammarItem = {
  id: string;
  pattern: string;
  kind: "choose" | "type" | "meaning" | "listen";
  sentence: string; // has ___ where the answer goes, except for meaning and listen
  question?: string;
  hint?: string;
  answer: string;
  wrong: string[];
  en: string;
  reason: string;
};
export type Example = { fr: string; en: string };
export type Topic = {
  id: string;
  level: string;
  title: string;
  summary: string;
  text?: string; // *marks* show the pattern
  textEn?: string;
  points?: { title: string; body: string; examples: Example[] }[];
  patterns: { id: string; label: string }[];
  items: GrammarItem[];
};

export const TOPICS = topics as Topic[];
export const LESSONS = TOPICS.filter((t) => t.items.length > 0);
export const DIAGNOSTIC = diagnostic as GrammarItem[]; // pattern = topic id
const ITEMS = new Map([...LESSONS.flatMap((t) => t.items), ...DIAGNOSTIC].map((i) => [i.id, i]));
const TOPIC_OF = new Map(LESSONS.flatMap((t) => t.patterns.map((p) => [p.id, t] as const)));
export const getItem = (id: string) => ITEMS.get(id);
export const topicOfPattern = (pattern: string) => TOPIC_OF.get(pattern);

/** The full sentence, with the answer in place. */
export function fillIn(item: GrammarItem, answer = item.answer): string {
  const s = item.sentence.replace("___", answer);
  return answer.endsWith("'") ? s.replace("' ", "'") : s;
}

// ---- Checking a typed answer ----

const tidy = (s: string) => s.normalize("NFC").trim().toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, " ").replace(/' /g, "'");
const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/œ/g, "oe");

/**
 * A missing accent is "almost". The exception is a final é, as in mangé:
 * without it the word is a different form (mange), which is the mistake being tested.
 */
export function checkTyped(typed: string, answer: string): GrammarResult {
  const t = tidy(typed);
  const a = tidy(answer);
  if (t === a || (a.endsWith("'") && t === a.slice(0, -1))) return "right";
  if (bare(t) !== bare(a)) return "wrong";
  const participle = /é(e?s?)$/;
  return participle.test(a) && !participle.test(t) ? "wrong" : "almost";
}

// ---- Where the person is ----

export const STEPS = ["learn", "practise", "mix"] as const;
export type Step = (typeof STEPS)[number];
export const STEP_SIZE: Record<Step, number> = { learn: 4, practise: 12, mix: 12 };

export function diagnosticStatus(logs: GrammarLog[]) {
  const answered = new Map(logs.filter((l) => l.mode === "diagnostic" && l.attempt === 1).map((l) => [l.item_id, l]));
  const solid = new Set(
    TOPICS.filter((t) => DIAGNOSTIC.filter((i) => i.pattern === t.id).every((i) => answered.get(i.id)?.result === "right")).map((t) => t.id),
  );
  /** Right answers out of 3 for each topic */
  const score = new Map(TOPICS.map((t) => [t.id, DIAGNOSTIC.filter((i) => i.pattern === t.id && answered.get(i.id)?.result === "right").length]));
  const left = DIAGNOSTIC.filter((i) => !answered.has(i.id));
  return { left, answered: answered.size, done: left.length === 0, solid, score };
}

/** How many questions of each step have been answered. A session stopped halfway keeps what was done. */
export function topicProgress(topic: Topic, logs: GrammarLog[]) {
  const mine = logs.filter((l) => l.focus_id === topic.id && l.attempt === 1);
  const answered = Object.fromEntries(STEPS.map((s) => [s, new Set(mine.filter((l) => l.mode === s).map((l) => l.id)).size])) as Record<Step, number>;
  const next = STEPS.find((s) => answered[s] < STEP_SIZE[s]) ?? null;
  return { answered, next, started: mine.length > 0 };
}

/** The next lesson step: a topic already begun, or else the first in order that the diagnostic didn't find solid. */
export function nextStep(logs: GrammarLog[]): { topic: Topic; step: Step } | null {
  const { solid } = diagnosticStatus(logs);
  const open = LESSONS.map((topic) => ({ topic, ...topicProgress(topic, logs) })).filter((t) => t.next);
  const found = open.find((t) => t.started) ?? open.find((t) => !solid.has(t.topic.id));
  return found ? { topic: found.topic, step: found.next! } : null;
}

export function duePatterns(patterns: Map<string, PatternState>, now: Date): string[] {
  return [...patterns.values()]
    .filter((p) => p.dueAt <= now && TOPIC_OF.has(p.patternId))
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
    .map((p) => p.patternId);
}

// ---- Choosing questions ----

type Pool = { logs: GrammarLog[]; canListen: boolean };

/** Questions for a pattern, never-seen ones first, then those seen longest ago. */
function candidates(pattern: string, { logs, canListen }: Pool): GrammarItem[] {
  const seen = new Map<string, number>();
  for (const l of logs) if (l.pattern_id === pattern) seen.set(l.item_id, Math.max(seen.get(l.item_id) ?? 0, Date.parse(l.reviewed_at)));
  return (TOPIC_OF.get(pattern)?.items ?? [])
    .filter((i) => i.pattern === pattern && (canListen || i.kind !== "listen"))
    .sort((a, b) => (seen.get(a.id) ?? 0) - (seen.get(b.id) ?? 0));
}

type GrammarItemKind = GrammarItem["kind"];

function take(pattern: string, pool: Pool, used: Set<string>, prefer: GrammarItemKind[]): GrammarItem | undefined {
  const all = candidates(pattern, pool).filter((i) => !used.has(i.id));
  const known = new Set(pool.logs.map((l) => l.item_id));
  const fresh = all.filter((i) => !known.has(i.id));
  const item = fresh.find((i) => prefer.includes(i.kind)) ?? fresh[0] ?? all[0];
  if (item) used.add(item.id);
  return item;
}

export function lessonItems(topic: Topic, step: Step, pool: Pool & { due: string[]; random?: () => number }): GrammarItem[] {
  const done = pool.logs.filter((l) => l.focus_id === topic.id && l.mode === step && l.attempt === 1);
  const left = STEP_SIZE[step] - done.length;
  const used = new Set<string>();
  const out: GrammarItem[] = [];
  const count = new Map(topic.patterns.map((p) => [p.id, done.filter((l) => l.pattern_id === p.id).length]));
  const add = (pattern: string, prefer: GrammarItemKind[]) => {
    const item = take(pattern, pool, used, prefer);
    if (item) out.push(item);
    count.set(pattern, (count.get(pattern) ?? 0) + 1);
  };
  const least = () => topic.patterns.reduce((a, b) => (count.get(b.id)! < count.get(a.id)! ? b : a)).id;

  if (step === "mix") {
    // A third from this topic, the rest from earlier ones, with patterns due for review first
    const earlier = [...new Set(pool.logs.filter((l) => l.focus_id !== topic.id && l.mode !== "diagnostic").map((l) => l.pattern_id))].filter(
      (p) => TOPIC_OF.has(p) && TOPIC_OF.get(p) !== topic,
    );
    const order = [...pool.due.filter((p) => earlier.includes(p)), ...shuffle(earlier.filter((p) => !pool.due.includes(p)), pool.random)];
    const doneEarlier = done.filter((l) => l.topic_id !== topic.id).length;
    for (let i = 0; order.length && i < Math.min(left, 8 - doneEarlier); i++) add(order[i % order.length], i % 2 ? ["choose"] : ["type"]);
    while (out.length < left) add(least(), ["type", "choose"]);
    return shuffle(out, pool.random);
  }
  for (let i = 0; i < left; i++) {
    const p = least();
    const round = count.get(p)!;
    add(p, step === "learn" ? ["choose"] : round === 0 ? ["choose"] : round === 1 ? ["meaning", "listen"] : ["type"]);
  }
  // Choosing comes before typing
  return [...out.filter((i) => i.kind !== "type"), ...out.filter((i) => i.kind === "type")];
}

export const REVIEW_SIZE = 10;
export function reviewItems(pool: Pool & { due: string[] }): GrammarItem[] {
  const used = new Set<string>();
  return pool.due.slice(0, REVIEW_SIZE).flatMap((p) => take(p, pool, used, ["type", "choose"]) ?? []);
}

export function optionsFor(item: GrammarItem, random?: () => number): string[] {
  return shuffle([item.answer, ...item.wrong], random);
}

export type GrammarSession = { mode: GrammarMode; focus: Topic | null; items: GrammarItem[] };
