import batch1 from "@/data/words/batch-1.json";
import clipWords from "@/data/words/clips.json";

export type Word = {
  id: string;
  word: string; // as shown, with the article: "l'emploi (m)"
  speak: string; // as read aloud: "l'emploi"
  pos: string;
  ipa: string;
  level: string;
  topic: string;
  meaning: string;
  example: string;
  target: string; // the form of the word that appears in the example
  exampleEn: string;
  note: string;
  auxiliary: string;
  rank: number | null; // spoken frequency rank (Lexique)
};

export const WORDS: Word[] = batch1 as Word[];
/** Words from listening clips. They are studied only once the person adds them. */
export const CLIP_WORDS: Word[] = clipWords as Word[];
export const ALL_WORDS: Word[] = [...WORDS, ...CLIP_WORDS];
const CLIP_IDS = new Set(CLIP_WORDS.map((w) => w.id));
export const isClipWord = (id: string) => CLIP_IDS.has(id);
const BY_ID = new Map(ALL_WORDS.map((w) => [w.id, w]));
export const getWord = (id: string) => BY_ID.get(id);

const kind = (w: Word) => w.pos.split(" ")[0];
const terms = (w: Word) =>
  new Set(w.meaning.toLowerCase().replace(/\(.*?\)/g, "").split(/[^a-z]+/).filter((t) => t.length > 3));

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The right meaning plus three wrong ones, of the same word type where there are enough. */
export function choicesFor(word: Word, words: Word[] = WORDS, random: () => number = Math.random): Word[] {
  const own = terms(word);
  const usable = words.filter((w) => w.id !== word.id && ![...terms(w)].some((t) => own.has(t)));
  const same = shuffle(usable.filter((w) => kind(w) === kind(word)), random);
  const other = shuffle(usable.filter((w) => kind(w) !== kind(word)), random);
  const picked: Word[] = [];
  for (const w of [...same, ...other]) {
    if (picked.length === 3) break;
    const t = terms(w);
    if (!picked.some((p) => [...terms(p)].some((x) => t.has(x)))) picked.push(w);
  }
  return shuffle([word, ...picked], random);
}
