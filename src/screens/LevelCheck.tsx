"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Go } from "@/components/App";
import { Choices, SessionHeader } from "@/components/Choices";
import { Button, Card, SpeakerIcon } from "@/components/ui";
import {
  assessments, checkItems, HALF, nextCheckDate, PASS, secondLevel, shownLevels, SKILLS, skillResult, startLevel, vocabularyForm, WEEKS_BETWEEN, wordEstimate,
  type AssessmentData, type CheckItem, type CheckSkill,
} from "@/lib/assessment";
import { getStore, record, useApp } from "@/lib/app";
import type { PlacementItem } from "@/lib/placement";
import { eventsOf } from "@/lib/sounds";
import { speak, useFrenchVoices } from "@/lib/speech";
import { shuffle } from "@/lib/words";
import type { CheckLevel, SkillResult } from "@/lib/types";
import { useNow } from "@/lib/useNow";

const NAMES: Record<CheckSkill, string> = { grammar: "Grammar", listening: "Listening", reading: "Reading" };
const levelName = (l: CheckLevel) => (l === "A1" ? "Below A2" : l);
const date = (s: string | Date) => new Date(s).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });

export default function LevelCheck({ go }: { go: Go }) {
  const { events } = useApp();
  const now = useNow();
  const voices = useFrenchVoices();
  const list = assessments(events);
  const levels = shownLevels(events);
  const last = list.at(-1);
  const next = nextCheckDate(events);
  const open = !next || next <= now;
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Level check</h1>
      <div className="plaque px-6 py-8">
        {open ? (
          <>
            <h2 className="text-3xl font-bold leading-tight">{last ? "Time for your next check" : "See where you are"}</h2>
            <p className="mt-2 text-white/85">About 20 minutes: vocabulary, grammar, listening and reading. Use a quiet place, and no dictionary.</p>
            <button disabled={voices.length === 0} onClick={() => go("check-session")} className="mt-6 w-full rounded-lg bg-white px-8 py-4 text-lg font-bold text-enamel disabled:opacity-60 md:w-auto">Start the level check</button>
            {voices.length === 0 && <p className="mt-3">The listening part needs a French voice on this device.</p>}
          </>
        ) : (
          <>
            <h2 className="text-3xl font-bold leading-tight">Next check: {date(next)}</h2>
            <p className="mt-2 text-white/85">Checks are {WEEKS_BETWEEN} weeks apart, so the questions stay new and there is time to improve.</p>
          </>
        )}
      </div>
      {last && (
        <Card>
          <h2 className="text-lg font-bold">Your levels</h2>
          <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {SKILLS.map((s) => <div key={s}><dt className="text-sm text-soft">{NAMES[s]}</dt><dd className="text-2xl font-bold">{levelName(levels[s]!)}</dd></div>)}
            <div><dt className="text-sm text-soft">Words</dt><dd className="text-2xl font-bold tabular-nums">about {last.words.toLocaleString("en")}</dd></div>
          </dl>
          <p className="mt-4 text-sm text-soft">An estimate, not an official CEFR, TEF or TCF result. A level changes only after two checks in a row agree.{last.falseAlarms > 0.25 && " You said yes to several invented words, so the word count isn't reliable."}</p>
          <table className="mt-4 w-full text-left">
            <thead><tr className="border-b border-line text-sm text-soft"><th className="py-2 font-semibold">Date</th>{SKILLS.map((s) => <th key={s} className="font-semibold">{NAMES[s]}</th>)}<th className="text-right font-semibold">Words</th></tr></thead>
            <tbody>{[...list].reverse().map((a) => <tr key={a.at} className="border-b border-line tabular-nums"><td className="py-2">{date(a.at)}</td>{SKILLS.map((s) => <td key={s}>{levelName(a[s].level)}</td>)}<td className="text-right">{a.words.toLocaleString("en")}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
      <Official />
    </div>
  );
}

function Official() {
  const { events } = useApp();
  const list = eventsOf(events, "official");
  const [form, setForm] = useState({ test: "TCF sample", date: "", listening: "A2", reading: "A2" });
  const field = "mt-1 w-full rounded-lg border border-line bg-card px-3 py-2.5 text-base";
  const choose = (key: "listening" | "reading", label: string) => (
    <label className="block font-semibold">{label}
      <select className={field} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>{["A1", "A2", "B1", "B2", "C1", "C2"].map((l) => <option key={l}>{l}</option>)}</select>
    </label>
  );
  return (
    <Card>
      <h2 className="text-lg font-bold">Compare with an official sample test</h2>
      <p className="mt-1 text-soft">Every 6 months, take a TCF or TEF sample test and enter the result here. It shows whether this app is too generous.</p>
      {list.length > 0 && <ul className="mt-3 divide-y divide-line">{list.map((o) => <li key={o.at} className="py-2">{o.date}, {o.test}: listening {o.listening}, reading {o.reading}</li>)}</ul>}
      <details className="mt-3">
        <summary className="font-semibold text-enamel underline">Add a result</summary>
        <form className="mt-3 grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); void record("official", form).then(() => setForm({ ...form, date: "" })); }}>
          <label className="block font-semibold">Test<select className={field} value={form.test} onChange={(e) => setForm({ ...form, test: e.target.value })}>{["TCF sample", "TEF sample", "TCF Canada", "TEF Canada"].map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="block font-semibold">Date<input required type="date" className={field} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          {choose("listening", "Listening")}{choose("reading", "Reading")}
          <Button type="submit" className="col-span-2">Save the result</Button>
        </form>
      </details>
    </Card>
  );
}

type Half = { level: CheckLevel; right: number; all: number };
type Draft = { words?: { words: number; falseAlarms: number }; results: Partial<Record<CheckSkill, SkillResult>>; items: string[] };

/** Vocabulary, then each skill in two halves: the second is harder or easier depending on the first. */
export function CheckSession({ onExit }: { onExit: () => void }) {
  const [events] = useState(() => getStore().getState().events);
  const [vocabulary] = useState(() => { const f = vocabularyForm(events); return { ...f, items: shuffle(f.items) }; });
  const [draft, setDraft] = useState<Draft>({ results: {}, items: [] });
  const [begun, setBegun] = useState(false);
  const [saved, setSaved] = useState<AssessmentData | null>(null);
  const [failed, setFailed] = useState<AssessmentData | null>(null);
  const started = useRef(0);
  useEffect(() => { started.current = performance.now(); }, []);
  const total = vocabulary.items.length + SKILLS.reduce((t, s) => t + HALF[s] * 2, 0);
  const skill = SKILLS.find((s) => !draft.results[s]);

  const save = useCallback(async (data: AssessmentData) => {
    try {
      await record("assessment", data);
      setFailed(null);
      setSaved(data);
    } catch {
      setFailed(data);
    }
  }, []);

  if (saved) {
    return (
      <main className="safe-top mx-auto max-w-2xl space-y-4 px-4 pb-12">
        <div className="plaque px-6 py-8 text-center">
          <h1 className="text-3xl font-bold">Check finished</h1>
          <p className="mt-2 text-white/85">You know about {saved.words.toLocaleString("en")} of the 6,000 most common words.</p>
        </div>
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {SKILLS.map((s) => <li key={s} className="flex items-baseline gap-4 px-4 py-4"><span className="flex-1 font-semibold">{NAMES[s]}</span><span className="text-soft">{saved[s].right} of {saved[s].all}</span><span className="w-24 text-right text-xl font-bold">{levelName(saved[s].level)}</span></li>)}
        </ul>
        <p className="text-soft">One short check can be off by a level. The trend over several checks tells you more.</p>
        <Button className="w-full" onClick={onExit}>Finish</Button>
      </main>
    );
  }
  if (failed) return <main className="mx-auto max-w-md space-y-4 p-6"><p role="alert" className="text-bad">The result couldn&apos;t be saved on this device. Free up some space, then try again.</p><Button onClick={() => void save(failed)}>Save again</Button></main>;
  if (!begun) {
    return (
      <main className="safe-top mx-auto max-w-lg space-y-4 px-4 pb-12">
        <h1 className="pt-4 text-3xl font-bold">Before you start</h1>
        <p>{total} questions in about 20 minutes. If you stop in the middle, you start again from the beginning.</p>
        <p>You won&apos;t see which answers are right, and each recording plays once. If you don&apos;t know, take your best guess, except in the first part: there, say no.</p>
        <Button className="w-full" onClick={() => setBegun(true)}>Begin</Button>
        <button className="w-full py-2 font-semibold text-soft" onClick={onExit}>Not now</button>
      </main>
    );
  }
  if (!draft.words) return <Vocabulary items={vocabulary.items} total={total} onExit={onExit} onDone={(words) => setDraft({ ...draft, words })} />;
  if (skill) {
    const offset = vocabulary.items.length + SKILLS.slice(0, SKILLS.indexOf(skill)).reduce((t, s) => t + HALF[s] * 2, 0);
    return (
      <Part key={skill} skill={skill} offset={offset} total={total} onExit={onExit} onDone={(result, ids) => {
        const nextDraft = { ...draft, results: { ...draft.results, [skill]: result }, items: [...draft.items, ...ids] };
        setDraft(nextDraft);
        const r = nextDraft.results;
        if (r.grammar && r.listening && r.reading) {
          void save({ grammar: r.grammar, listening: r.listening, reading: r.reading, ...draft.words!, form: vocabulary.form, items: nextDraft.items, ms: Math.round(performance.now() - started.current) });
        }
      }} />
    );
  }
  return <p className="p-10 text-center text-soft">Saving your result…</p>;
}

function Vocabulary({ items, total, onExit, onDone }: { items: PlacementItem[]; total: number; onExit: () => void; onDone: (r: { words: number; falseAlarms: number }) => void }) {
  const [answers, setAnswers] = useState<boolean[]>([]);
  const i = answers.length;
  const reply = (yes: boolean) => {
    const all = [...answers, yes];
    if (all.length < items.length) setAnswers(all);
    else onDone(wordEstimate(items.map((item, n) => ({ item, yes: all[n] }))));
  };
  return (
    <div className="mx-auto max-w-2xl px-4">
      <SessionHeader label="Questions finished" done={i} total={total} onExit={onExit} />
      <p className="mb-3 font-semibold text-soft">Vocabulary. Do you know what this word means? Some are invented.</p>
      <p lang="fr" className="plaque px-4 py-14 text-center text-4xl font-bold">{items[i].text}</p>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button tone="plain" className="py-5" onClick={() => reply(false)}>No</Button>
        <Button className="py-5" onClick={() => reply(true)}>Yes, I know it</Button>
      </div>
    </div>
  );
}

function Part({ skill, offset, total, onExit, onDone }: { skill: CheckSkill; offset: number; total: number; onExit: () => void; onDone: (r: SkillResult, ids: string[]) => void }) {
  const { events } = useApp();
  const [level] = useState(() => startLevel(skill, events));
  const [items, setItems] = useState<CheckItem[]>(() => checkItems(skill, level, events, []));
  const [first, setFirst] = useState<Half | null>(null);
  const [right, setRight] = useState(0);
  const [i, setI] = useState(0);

  function answer(ok: boolean) {
    const n = right + Number(ok);
    if (i + 1 === HALF[skill]) {
      const half = { level, right: n, all: HALF[skill] };
      const second = secondLevel(level, n / HALF[skill] >= PASS);
      setFirst(half);
      setItems([...items, ...checkItems(skill, second, events, items.map((x) => x.id))]);
      setRight(0);
      setI(i + 1);
    } else if (first && i + 1 === items.length) {
      onDone(skillResult(first, { level: items[i].level, right: n, all: HALF[skill] }), items.map((x) => x.id));
    } else {
      setRight(n);
      setI(i + 1);
    }
  }
  return (
    <div className="mx-auto max-w-2xl px-4 pb-12">
      <SessionHeader label="Questions finished" done={offset + i} total={total} onExit={onExit} />
      <CheckQuestion key={items[i].id} item={items[i]} onAnswer={answer} />
    </div>
  );
}

function CheckQuestion({ item, onAnswer }: { item: CheckItem; onAnswer: (ok: boolean) => void }) {
  const options = useMemo(() => shuffle([item.answer, ...item.wrong]).map((text) => ({ text })), [item]);
  const [played, setPlayed] = useState(false);
  const pick = useCallback((text: string) => onAnswer(text === item.answer), [onAnswer, item]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, []);
  const [before, after] = item.text.split("___");
  return (
    <>
      <p className="mb-3 font-semibold text-soft">{NAMES[item.skill]}. {item.skill === "grammar" ? "Choose what fits" : item.skill === "listening" ? "It plays once" : "Read, then answer"}</p>
      {item.skill === "reading" ? (
        <Card><p lang="fr" className="text-lg leading-relaxed">{item.text}</p></Card>
      ) : (
        <div className="plaque flex min-h-36 items-center justify-center px-5 py-6 text-center">
          {item.skill === "grammar" ? (
            <p lang="fr" className="text-2xl font-semibold leading-snug md:text-3xl">{before}<span aria-label="blank" className="mx-1 inline-block w-20 border-b-4 border-white/70 align-baseline" />{after}</p>
          ) : played ? (
            <p>Played</p>
          ) : (
            <button onClick={() => { setPlayed(true); speak(item.text, 1); }} className="flex items-center gap-3 rounded-lg bg-white px-8 py-4 text-lg font-bold text-enamel"><SpeakerIcon /> Play</button>
          )}
        </div>
      )}
      {item.question && <h2 className="mt-5 text-xl font-bold">{item.question}</h2>}
      {(item.skill !== "listening" || played) && <Choices options={options} answer={item.answer} given={null} onPick={pick} french={item.skill === "grammar"} />}
    </>
  );
}
