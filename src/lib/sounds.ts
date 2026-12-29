import data from "@/data/sounds.json";
import type { AppEvent, EventData, WordScore } from "./types";
import { shuffle } from "./words";

export type PairWord = { word: string; ipa: string; sounds: string[] };
export type Contrast = { id: string; title: string; tip: string; sounds: string[]; sets: PairWord[][] };
export const CONTRASTS = data.contrasts as Contrast[];
export type Phrase = { id: string; text: string; focus: string; words: { w: string; sounds: string[] }[] };
export const PHRASES = data.phrases as Phrase[];
export const TEST_WORDS = data.test as { word: string; ipa: string; sounds: string[]; wrong: string }[];

/** One listening question. say = what is played, or null when there is nothing to hear first. */
export type SoundItem = {
  id: string;
  group: string; // contrast id, "spelling" or "connected"
  prompt: string;
  shown: string | null;
  say: string | null;
  options: { text: string; ipa?: string; say: string }[];
  answer: string;
  reason: string;
};

type Stat = { right: number; all: number };
const only = <K extends AppEvent["kind"]>(events: AppEvent[], kind: K) =>
  events.filter((e): e is Extract<AppEvent, { kind: K }> => e.kind === kind).map((e) => ({ at: e.reviewed_at, ...(e.data as EventData<K>) }));
export { only as eventsOf };

const RECENT = 20;
/** First tries on each contrast, counting only the latest 20, so improvement shows. */
export function contrastStats(events: AppEvent[]): Map<string, Stat> {
  const all = only(events, "sound").filter((d) => d.attempt === 1);
  return new Map(
    CONTRASTS.map((c) => {
      const mine = all.filter((d) => d.group === c.id).slice(-RECENT);
      return [c.id, { right: mine.filter((d) => d.correct).length, all: mine.length }];
    }),
  );
}

/** Contrasts below 80% after at least 5 answers, weakest first. */
export function weakContrasts(events: AppEvent[]): Contrast[] {
  const stats = contrastStats(events);
  const rate = (c: Contrast) => stats.get(c.id)!.right / stats.get(c.id)!.all;
  return CONTRASTS.filter((c) => stats.get(c.id)!.all >= 5 && rate(c) < 0.8).sort((a, b) => rate(a) - rate(b));
}
/** The sounds in weak contrasts. l, s and the like are skipped: they are in half of all words. */
export function weakSounds(events: AppEvent[]): string[] {
  const common = new Set(["l", "s", "e", "ə", "b", "z", "ʁ"]);
  return [...new Set(weakContrasts(events).flatMap((c) => c.sounds))].filter((s) => !common.has(s));
}

const pick = <T>(list: T[], random: () => number) => list[Math.floor(random() * list.length)];

function pairItem(c: Contrast, random: () => number): SoundItem {
  const set = pick(c.sets, random);
  const answer = pick(set, random);
  return {
    id: `${c.id}:${set.map((w) => w.word).join("/")}:${answer.word}`,
    group: c.id,
    prompt: "Which word do you hear?",
    shown: null,
    say: answer.word,
    options: shuffle(set, random).map((w) => ({ text: w.word, ipa: w.ipa, say: w.word })),
    answer: answer.word,
    reason: c.tip,
  };
}

/** 10 sound pairs, 3 on spelling, 3 on connected speech. Weak and little-practised contrasts come up more. */
export function soundItems(events: AppEvent[], random: () => number = Math.random): SoundItem[] {
  const stats = contrastStats(events);
  const weight = (c: Contrast) => {
    const s = stats.get(c.id)!;
    return s.all < 5 ? 1.5 : 0.3 + 3 * (1 - s.right / s.all);
  };
  const pairs: SoundItem[] = [];
  const used = new Map<string, number>();
  while (pairs.length < 10) {
    const open = CONTRASTS.filter((c) => (used.get(c.id) ?? 0) < 3);
    let r = random() * open.reduce((t, c) => t + weight(c), 0);
    const c = open.find((x) => (r -= weight(x)) <= 0) ?? open[0];
    const item = pairItem(c, random);
    if (pairs.some((p) => p.id === item.id)) continue;
    used.set(c.id, (used.get(c.id) ?? 0) + 1);
    pairs.push(item);
  }
  const lastSeen = new Map(only(events, "sound").map((d) => [d.item, d.at]));
  const leastRecent = <T extends { id: string }>(list: T[], n: number) =>
    shuffle(list, random).sort((a, b) => (lastSeen.get(a.id) ?? "").localeCompare(lastSeen.get(b.id) ?? "")).slice(0, n);
  const spelling = leastRecent(data.spelling, 3).map((s): SoundItem => ({
    id: s.id,
    group: "spelling",
    prompt: s.kind === "same" ? "Which one sounds exactly the same?" : "In which word do you hear the last letter?",
    shown: s.prompt || null,
    say: null,
    options: shuffle([s.answer, ...s.wrong], random).map((t) => ({ text: t, say: t })),
    answer: s.answer,
    reason: s.reason || `${s.prompt} and ${s.answer} are spelled differently but both are said /${s.ipa}/.`,
  }));
  const connected = leastRecent(data.connected, 3).map((c): SoundItem => ({
    id: c.id,
    group: "connected",
    prompt: "What do you hear?",
    shown: null,
    say: c.say,
    options: shuffle([c.answer, ...c.wrong], random).map((t) => ({ text: t, say: t === c.answer ? c.say : t })),
    answer: c.answer,
    reason: c.reason,
  }));
  return [...pairs, ...spelling, ...connected];
}

/** 5 phrases to say, those with weak sounds first, then those said longest ago. */
export function phrasesToSay(events: AppEvent[], random: () => number = Math.random): Phrase[] {
  const weak = new Set(weakSounds(events));
  const last = new Map(only(events, "speech").map((d) => [d.text, d.at]));
  return shuffle(PHRASES, random)
    .sort((a, b) => (last.get(a.text) ?? "").localeCompare(last.get(b.text) ?? "") || Number(weak.has(b.focus)) - Number(weak.has(a.focus)))
    .slice(0, 5);
}

// ---- Speaking scores ----

const TIPS: Record<string, string> = {
  y: 'For the u in "tu", say "ee" and round your lips tightly.',
  u: 'For "ou", round your lips and pull your tongue back.',
  ø: 'For "eu" as in "peu", say "é" and round your lips.',
  œ: 'For "eu" as in "peur", open your mouth more than for "peu".',
  ə: 'For the e in "le", relax your mouth and round your lips slightly.',
  "ɑ̃": 'For "an", open your mouth and let the air go through your nose. Don\'t pronounce the n.',
  "ɛ̃": 'For "in", spread your lips and let the air go through your nose. Don\'t pronounce the n.',
  "ɔ̃": 'For "on", round your lips tightly and let the air go through your nose. Don\'t pronounce the n.',
  ʁ: "For r, bring the back of your tongue close to your throat, as if gargling softly.",
  l: "For l, touch the back of your top teeth with the tip of your tongue.",
  v: "For v, put your top teeth on your bottom lip and keep the air flowing.",
  b: "For b, close both lips completely.",
  ʃ: 'For "ch", round your lips and pull your tongue back a little.',
  ʒ: 'For "j", use the same position as "ch", but make your throat vibrate.',
  z: "For z, make your throat vibrate.",
  s: "For s, keep your throat still.",
  e: 'For "é", spread your lips and keep the sound short and steady.',
  ɛ: 'For "è", open your mouth more than for "é".',
};

/**
 * Azure gives French sounds a score but no name, so they are matched in order to the expected sounds.
 * If the numbers differ, the match can't be trusted and there is no tip.
 */
export function weakestSound(words: WordScore[], expected: { w: string; sounds: string[] }[]): { sound: string; word: string; score: number; tip: string } | null {
  let worst: { sound: string; word: string; score: number; tip: string } | null = null;
  words.filter((w) => w.e !== "Insertion").forEach((w, i) => {
    const sounds = expected[i]?.sounds;
    if (!sounds || sounds.length !== w.p.length) return;
    w.p.forEach((score, k) => {
      const tip = TIPS[sounds[k]];
      if (tip && score < 80 && (!worst || score < worst.score)) worst = { sound: sounds[k], word: w.w, score, tip };
    });
  });
  return worst;
}

export type Grade = "good" | "ok" | "weak";
export const gradeOf = (score: number): Grade => (score >= 80 ? "good" : score >= 60 ? "ok" : "weak");

/** Does scoring really catch mistakes? Compares each test word said well and said wrong on purpose. */
export function testResult(events: AppEvent[]) {
  const latest = new Map<string, EventData<"speech">>();
  for (const d of only(events, "speech")) if (d.variant !== "practice") latest.set(`${d.variant}:${d.text}`, d);
  const pairs = TEST_WORDS.flatMap((t) => {
    const right = latest.get(`right:${t.word}`);
    const wrong = latest.get(`wrong:${t.word}`);
    return right && wrong ? [{ word: t.word, right: right.accuracy, wrong: wrong.accuracy, matched: right.words[0]?.p.length === t.sounds.length }] : [];
  });
  const caught = pairs.filter((p) => p.right - p.wrong >= 10).length;
  const matched = pairs.filter((p) => p.matched).length;
  return { pairs, caught, matched, done: pairs.length === TEST_WORDS.length, reliable: caught >= TEST_WORDS.length * 0.7, tipsReliable: matched >= TEST_WORDS.length * 0.7 };
}
