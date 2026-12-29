"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Example, SpeakerIcon, whenDue } from "@/components/ui";
import { deviceKind, getStore, useApp } from "@/lib/app";
import { advance, progress, skipKnown, startSession, type Session } from "@/lib/session";
import { speak, useFrenchVoices } from "@/lib/speech";
import { toRating, type Confidence } from "@/lib/srs";
import { weakSounds } from "@/lib/sounds";
import { ALL_WORDS, choicesFor, getWord, type Word } from "@/lib/words";

const PROMPT = {
  read: "What does this mean?",
  listen: "Listen. What does it mean?",
  sentence: "What does the marked word mean here?",
};

export default function Study({ extraNew, onExit }: { extraNew?: number; onExit: () => void }) {
  const voices = useFrenchVoices();
  const [round, setRound] = useState(0);
  return <Round key={round} canListen={voices.length > 0} extraNew={extraNew} onExit={onExit} onAgain={() => setRound(round + 1)} />;
}

function Round({ canListen, extraNew, onExit, onAgain }: { canListen: boolean; extraNew?: number; onExit: () => void; onAgain: () => void }) {
  const [session, setSession] = useState<Session>(() => {
    const { cards, flags, settings, events } = getStore().getState();
    return startSession({ id: crypto.randomUUID(), words: ALL_WORDS, weakSounds: weakSounds(events), cards, flags, settings, now: new Date(), canListen, extraNew });
  });
  const item = session.queue[session.position];
  const word = item && getWord(item.wordId);
  const { done, total } = progress(session);

  if (!item || !word) return <Result session={session} onExit={onExit} onAgain={onAgain} />;
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4">
      <header className="safe-top flex items-center gap-4 pb-4">
        <button onClick={onExit} className="rounded-lg py-2 pr-2 font-semibold text-soft">Stop</button>
        <div role="progressbar" aria-label="Words finished" aria-valuenow={done} aria-valuemax={total} className="h-2 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-edge transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <span className="tabular-nums text-soft">{done} / {total}</span>
      </header>
      <Question
        key={`${session.position}-${item.wordId}-${item.attempt}`}
        session={session}
        word={word}
        onNext={(ok) => setSession((s) => advance(s, ok))}
        onKnown={() => {
          void getStore().setFlag(word.id, "known");
          setSession(skipKnown);
        }}
      />
    </div>
  );
}

function Question({ session, word, onNext, onKnown }: { session: Session; word: Word; onNext: (ok: boolean) => void; onKnown: () => void }) {
  const item = session.queue[session.position];
  const choices = useMemo(() => choicesFor(word), [word]);
  const [picked, setPicked] = useState<{ id: string; ms: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const started = useRef(0);
  const saving = useRef(false);
  const answered = picked !== null;
  const correct = picked?.id === word.id;
  const rate = correct && item.attempt === 1;

  useEffect(() => {
    started.current = performance.now();
    window.scrollTo({ top: 0 });
    if (item.exercise === "listen") speak(word.speak);
  }, [item.exercise, word]);

  const pick = useCallback(
    (id: string) => {
      if (picked) return;
      setPicked({ id, ms: Math.round(performance.now() - started.current) });
      if (item.exercise !== "listen") speak(word.speak);
    },
    [picked, item.exercise, word],
  );

  const next = useCallback(
    async (confidence: Confidence | null) => {
      if (!picked || saving.current) return;
      saving.current = true;
      try {
        await getStore().answer({
          id: crypto.randomUUID(),
          word_id: word.id,
          session_id: session.id,
          exercise: item.exercise,
          attempt: item.attempt,
          selected: picked.id,
          is_correct: correct,
          rating: item.attempt === 1 ? toRating(correct, confidence) : null,
          response_ms: picked.ms,
          device: deviceKind(),
          reviewed_at: new Date().toISOString(),
        });
        onNext(correct);
      } catch {
        setFailed(true);
        saving.current = false;
      }
    },
    [picked, word, session.id, item, correct, onNext],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const n = Number(e.key);
      if (e.key.toLowerCase() === "r") speak(word.speak);
      else if (!answered && n >= 1 && n <= choices.length) pick(choices[n - 1].id);
      else if (answered && rate && (n === 1 || n === 2)) void next(n === 1 ? "unsure" : "sure");
      else if (answered && e.key === "Enter") {
        e.preventDefault();
        void next(rate ? "sure" : null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answered, rate, choices, pick, next, word]);

  return (
    <>
      <div className="flex-1 pb-44">
        <p className="mb-3 font-semibold text-soft">
          {PROMPT[item.exercise]}
          {item.isNew && item.attempt === 1 && <span className="ml-2 rounded bg-edge px-2 py-0.5 text-sm text-white">New</span>}
          {item.attempt > 1 && <span className="ml-2 rounded bg-bad-tint px-2 py-0.5 text-sm text-bad">Again</span>}
        </p>

        <div className="plaque flex min-h-40 flex-col items-center justify-center gap-2 px-5 py-6 text-center">
          {item.exercise === "listen" && !answered ? (
            <button onClick={() => speak(word.speak)} aria-label="Play the word again" className="rounded-full bg-white p-5 text-enamel">
              <SpeakerIcon className="h-9 w-9" />
            </button>
          ) : item.exercise === "sentence" && !answered ? (
            <p className="text-2xl font-semibold leading-snug"><Example text={word.example} target={word.target} /></p>
          ) : (
            <>
              <p lang="fr" className="text-4xl font-bold leading-tight md:text-5xl">{word.word}</p>
              {answered && <p className="font-ipa text-lg text-white/90">/{word.ipa}/</p>}
            </>
          )}
        </div>

        <ul className="mt-4 grid gap-2 md:grid-cols-2">
          {choices.map((c, i) => {
            const right = answered && c.id === word.id;
            const wrong = answered && c.id === picked.id && !right;
            return (
              <li key={c.id}>
                <button
                  disabled={answered}
                  onClick={() => pick(c.id)}
                  className={`flex h-full w-full items-center gap-3 rounded-lg border-2 px-4 py-3.5 text-left text-lg ${
                    right ? "border-good bg-good-tint" : wrong ? "border-bad bg-bad-tint" : answered ? "border-line bg-card opacity-60" : "border-line bg-card hover:border-enamel"
                  }`}
                >
                  <span aria-hidden className="hidden w-4 text-sm text-soft md:block">{i + 1}</span>
                  <span className="flex-1">{c.meaning}</span>
                  {right && <span className="text-sm font-bold text-good">Correct</span>}
                  {wrong && <span className="text-sm font-bold text-bad">Your answer</span>}
                </button>
              </li>
            );
          })}
        </ul>

        {answered && <Details word={word} />}
        {failed && <p role="alert" className="mt-3 rounded-lg bg-bad-tint px-4 py-3 text-bad">That answer couldn&apos;t be saved on this device. Free up some space, then try again.</p>}
      </div>

      {answered && (
        <div className="safe-bottom rise fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card pt-3">
          <div className="mx-auto max-w-2xl px-4">
            <p role="status" className={`mb-2 font-bold ${correct ? "text-good" : "text-bad"}`}>
              {correct ? (rate ? "Correct. How sure were you?" : "Correct") : "Not this time. You'll see it again in a moment."}
            </p>
            {rate ? (
              <div className="grid grid-cols-2 gap-2">
                <Button tone="plain" onClick={() => void next("unsure")}>Guessed</Button>
                <Button tone="good" onClick={() => void next("sure")}>Sure</Button>
              </div>
            ) : (
              <Button className="w-full" onClick={() => void next(null)}>Next</Button>
            )}
            {rate && item.isNew && (
              <button onClick={onKnown} className="mt-1 w-full py-2 text-sm font-semibold text-soft underline">I already know this word well. Skip it</button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function Details({ word }: { word: Word }) {
  return (
    <section className="rise mt-4 rounded-xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="text-xl leading-snug"><Example text={word.example} target={word.target} /></p>
          <p className="mt-1 text-soft">{word.exampleEn}</p>
        </div>
        <button onClick={() => speak(word.example)} aria-label="Play the example sentence" className="rounded-full bg-tint p-3 text-enamel"><SpeakerIcon /></button>
      </div>
      {word.note && <p className="mt-3 border-t border-line pt-3">{word.note}</p>}
      <p className="mt-3 text-sm text-soft">
        {word.pos}
        {word.auxiliary === "être" && ", past tense with être"}, {word.level}
      </p>
    </section>
  );
}

function Result({ session, onExit, onAgain }: { session: Session; onExit: () => void; onAgain: () => void }) {
  const { cards } = useApp();
  const [now] = useState(() => new Date());
  const ids = Object.keys(session.first);
  const right = ids.filter((id) => session.first[id]).length;
  return (
    <main className="safe-top mx-auto max-w-2xl px-4 pb-12">
      <div className="plaque px-6 py-8 text-center">
        <h1 className="text-3xl font-bold">{ids.length ? `${right} of ${ids.length} right first time` : "Nothing left to study"}</h1>
      </div>
      <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-card">
        {ids.map((id) => {
          const w = getWord(id)!;
          return (
            <li key={id} className="flex items-baseline gap-3 px-4 py-3">
              <span className="flex-1"><span lang="fr" className="font-bold">{w.word}</span> <span className="text-soft">{w.meaning}</span></span>
              <span className={`text-sm ${session.first[id] ? "text-good" : "text-bad"}`}>{session.first[id] ? "Right" : "Missed"}</span>
              <span className="w-24 text-right text-sm text-soft">{cards.get(id) && whenDue(cards.get(id)!.dueAt, now)}</span>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button tone="plain" onClick={onExit}>Finish</Button>
        <Button onClick={onAgain}>Study more</Button>
      </div>
    </main>
  );
}
