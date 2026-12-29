import data from "@/data/clips.json";
import { eventsOf } from "./sounds";
import type { AppEvent } from "./types";

export type ClipLine = { speaker: "F" | "M"; fr: string; en: string; links: [number, number, string][] };
export type Clip = {
  id: string;
  level: "A2" | "B1";
  title: string;
  accent: "FR" | "QC";
  lines: ClipLine[];
  questions: { question: string; answer: string; wrong: string[] }[];
  catches: { answer: string; wrong: string[] }[];
  words: string[];
};
export const CLIPS = data as unknown as Clip[];

/** Up to B1 after 80% on the latest 10 A2 clips. Back to A2 while the latest 5 B1 clips are under 50%. */
export function listeningLevel(events: AppEvent[]): "A2" | "B1" {
  const done = eventsOf(events, "clip");
  const level = (id: string) => CLIPS.find((c) => c.id === id)?.level;
  const rate = (list: typeof done) => list.reduce((t, d) => t + d.first / d.questions, 0) / list.length;
  const a2 = done.filter((d) => level(d.clip) === "A2").slice(-10);
  const b1 = done.filter((d) => level(d.clip) === "B1").slice(-5);
  if (a2.length < 10 || rate(a2) < 0.8 - 1e-9) return "A2";
  return b1.length === 5 && rate(b1) < 0.5 ? "A2" : "B1";
}

/** The next clip: a new one at the person's level, or else the one heard longest ago. */
export function nextClip(events: AppEvent[]): { clip: Clip; exam: boolean; fresh: boolean } {
  const done = eventsOf(events, "clip");
  const level = listeningLevel(events);
  const last = new Map(done.map((d) => [d.clip, d.at]));
  const unheard = CLIPS.filter((c) => !last.has(c.id));
  const clip =
    unheard.find((c) => c.level === level) ??
    [...CLIPS].filter((c) => c.level === level).sort((a, b) => last.get(a.id)!.localeCompare(last.get(b.id)!))[0];
  const b1Done = done.filter((d) => CLIPS.find((c) => c.id === d.clip)?.level === "B1").length;
  return { clip, exam: clip.level === "B1" && b1Done % 4 === 3, fresh: !last.has(clip.id) };
}
