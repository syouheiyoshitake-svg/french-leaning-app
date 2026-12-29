import bank from "@/data/assessment.json";
import { scoreYesNo, type PlacementItem } from "./placement";
import { eventsOf } from "./sounds";
import type { AppEvent, AssessmentData, CheckLevel, SkillResult } from "./types";
import { shuffle } from "./words";

export type CheckSkill = "grammar" | "listening" | "reading";
export type CheckItem = { id: string; skill: CheckSkill; level: "A2" | "B1" | "B2"; text: string; question: string; answer: string; wrong: string[]; en?: string };
const ITEMS = bank.items as CheckItem[];
export const LEVELS: CheckLevel[] = ["A1", "A2", "B1", "B2"];
export const SKILLS: CheckSkill[] = ["grammar", "listening", "reading"];
export const HALF: Record<CheckSkill, number> = { grammar: 6, listening: 5, reading: 3 };
export const PASS = 0.7;
export const WEEKS_BETWEEN = 8;

export const assessments = (events: AppEvent[]) => eventsOf(events, "assessment");

/** The check can be taken every 8 weeks, so its questions stay new. */
export function nextCheckDate(events: AppEvent[]): Date | null {
  const last = assessments(events).at(-1);
  return last ? new Date(Date.parse(last.at) + WEEKS_BETWEEN * 7 * 86_400_000) : null;
}

export function vocabularyForm(events: AppEvent[]) {
  const form = assessments(events).length % bank.vocabulary.length;
  const { bands, fake } = bank.vocabulary[form];
  const items: PlacementItem[] = [...bands.flatMap((b, band) => b.map((text) => ({ text, band }))), ...fake.map((text) => ({ text, band: null }))];
  return { form, items };
}

/** Questions for one half of a part: never-used ones first. */
export function checkItems(skill: CheckSkill, level: CheckLevel, events: AppEvent[], exclude: string[], random?: () => number): CheckItem[] {
  const used = assessments(events).flatMap((a) => a.items);
  return shuffle(ITEMS.filter((i) => i.skill === skill && i.level === level && !exclude.includes(i.id)), random)
    .sort((a, b) => used.lastIndexOf(a.id) - used.lastIndexOf(b.id))
    .slice(0, HALF[skill]);
}

const up = (l: CheckLevel) => LEVELS[Math.min(LEVELS.indexOf(l) + 1, LEVELS.length - 1)];
const down = (l: CheckLevel) => LEVELS[Math.max(LEVELS.indexOf(l) - 1, 1)]; // there are no questions below A2

export const startLevel = (skill: CheckSkill, events: AppEvent[]): CheckLevel => {
  const l = shownLevels(events)[skill];
  return !l || l === "A1" ? "A2" : l;
};
export const secondLevel = (first: CheckLevel, passed: boolean) => (passed ? up(first) : down(first));

export function skillResult(first: { level: CheckLevel; right: number; all: number }, second: { level: CheckLevel; right: number; all: number }): SkillResult {
  const pass = (h: { right: number; all: number }) => h.right / h.all >= PASS;
  const totals = { right: first.right + second.right, all: first.all + second.all };
  if (first.level === second.level) {
    // Both halves at the lowest or the highest level
    const lowest = first.level === "A2";
    return { level: pass(totals) ? first.level : lowest ? "A1" : LEVELS[LEVELS.indexOf(first.level) - 1], ...totals };
  }
  if (pass(first)) return { level: pass(second) ? second.level : first.level, ...totals };
  return { level: pass(second) ? second.level : LEVELS[LEVELS.indexOf(second.level) - 1], ...totals };
}

/** The level shown changes only when two checks in a row agree, because one short check can be off by a level. */
export function shownLevels(events: AppEvent[]): Partial<Record<CheckSkill, CheckLevel>> {
  const list = assessments(events);
  return Object.fromEntries(
    SKILLS.flatMap((s) => {
      let shown: CheckLevel | undefined;
      list.forEach((a, i) => {
        const now = a[s].level;
        if (!shown || (i > 0 && list[i - 1][s].level === now)) shown = now;
      });
      return shown ? [[s, shown]] : [];
    }),
  );
}

export function weakestSkill(events: AppEvent[]): CheckSkill | null {
  const last = assessments(events).at(-1);
  if (!last) return null;
  const rank = (s: CheckSkill) => LEVELS.indexOf(last[s].level) + last[s].right / last[s].all / 2;
  return SKILLS.reduce((a, b) => (rank(b) < rank(a) ? b : a));
}

export const wordEstimate = (answers: { item: PlacementItem; yes: boolean }[]) => {
  const r = scoreYesNo(answers);
  return { words: r.estimate, falseAlarms: Math.round(r.falseAlarms * 100) / 100 };
};
export type { AssessmentData };
