"use client";

import { useMemo, useState } from "react";
import { SpeakerIcon, whenDue } from "@/components/ui";
import { getStore, useApp } from "@/lib/app";
import { speak } from "@/lib/speech";
import { isKnown } from "@/lib/srs";
import { useNow } from "@/lib/useNow";
import { ALL_WORDS, isClipWord, type Word } from "@/lib/words";
import { Details } from "./Study";

const plain = (s: string) => s.toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/\p{M}/gu, "");
const FILTERS = ["All", "Learning", "Known", "New", "Skipped"] as const;
type Filter = (typeof FILTERS)[number];

export default function Words() {
  const { cards, flags } = useApp();
  const now = useNow();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [open, setOpen] = useState<string | null>(null);

  const groupOf = (w: Word): Filter => {
    if ((flags.get(w.id)?.status ?? "active") !== "active") return "Skipped";
    const c = cards.get(w.id);
    return !c ? "New" : isKnown(c) ? "Known" : "Learning";
  };
  const mine = useMemo(() => ALL_WORDS.filter((w) => !isClipWord(w.id) || flags.has(w.id)), [flags]);
  const found = useMemo(() => {
    const q = plain(query.trim());
    return q ? mine.filter((w) => plain(w.word).includes(q) || plain(w.meaning).includes(q)) : mine;
  }, [query, mine]);
  const list = filter === "All" ? found : found.filter((w) => groupOf(w) === filter);

  return (
    <div>
      <h1 className="text-3xl font-bold">Words</h1>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search French or English"
        aria-label="Search words"
        className="mt-4 w-full rounded-lg border border-line bg-card px-4 py-3 text-base"
      />
      <div role="group" aria-label="Show" className="mt-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${filter === f ? "bg-enamel text-white" : "bg-card text-soft"}`}>
            {f}
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-soft">{list.length} {list.length === 1 ? "word" : "words"}</p>
      <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-card">
        {list.map((w) => {
          const group = groupOf(w);
          const card = cards.get(w.id);
          return (
            <li key={w.id}>
              <button aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)} className="flex w-full items-baseline gap-3 px-4 py-3 text-left">
                <span className="flex-1"><span lang="fr" className="font-bold">{w.word}</span> <span className="text-soft">{w.meaning}</span></span>
                <span className="text-sm text-soft">{group}</span>
              </button>
              {open === w.id && (
                <div className="px-4 pb-5">
                  <div className="flex items-center gap-3">
                    <button onClick={() => speak(w.speak)} aria-label="Play the word" className="rounded-full bg-enamel p-3 text-white"><SpeakerIcon /></button>
                    <span className="font-ipa text-lg">/{w.ipa}/</span>
                    {card && group !== "Skipped" && <span className="ml-auto text-sm text-soft">Next review {whenDue(card.dueAt, now)}</span>}
                  </div>
                  <Details word={w} />
                  <button
                    className="mt-3 font-semibold text-enamel underline"
                    onClick={() => void getStore().setFlag(w.id, group === "Skipped" ? "active" : "known")}
                  >
                    {group === "Skipped" ? "Study this word" : "Skip this word"}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
