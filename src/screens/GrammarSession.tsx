"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, SpeakerIcon } from "@/components/ui";
import { deviceKind, getStore, useApp } from "@/lib/app";
import {
  checkTyped,
  DIAGNOSTIC,
  diagnosticStatus,
  duePatterns,
  fillIn,
  lessonItems,
  optionsFor,
  reviewItems,
  topicOfPattern,
  TOPICS,
  type GrammarItem,
  type GrammarSession as Plan,
  type Step,
} from "@/lib/grammar";
import { speak, useFrenchVoices } from "@/lib/speech";
import type { GrammarResult } from "@/lib/types";
import { Lesson } from "./GrammarLesson";

export type GrammarRequest = { grammar: "diagnostic" } | { grammar: "review" } | { grammar: "lesson"; topic: string; step: Step };

function makePlan(req: GrammarRequest, canListen: boolean): Plan {
  const { grammar: logs, patterns } = getStore().getState();
  const due = duePatterns(patterns, new Date());
  if (req.grammar === "diagnostic") return { mode: "diagnostic", focus: null, items: diagnosticStatus(logs).left };
  if (req.grammar === "review") return { mode: "review", focus: null, items: reviewItems({ logs, canListen, due }) };
  const focus = TOPICS.find((t) => t.id === req.topic)!;
  return { mode: req.step, focus, items: lessonItems(focus, req.step, { logs, canListen, due }) };
}

type Turn = { item: GrammarItem; attempt: number };

export default function GrammarSession({ request, onExit }: { request: GrammarRequest; onExit: () => void }) {
  const voices = useFrenchVoices();
  const [plan] = useState(() => makePlan(request, voices.length > 0));
  const [sessionId] = useState(() => crypto.randomUUID());
  const [queue, setQueue] = useState<Turn[]>(() => plan.items.map((item) => ({ item, attempt: 1 })));
  const [position, setPosition] = useState(0);
  const [results, setResults] = useState<GrammarResult[]>([]);
  const [reading, setReading] = useState(plan.mode === "learn");
  const turn = queue[position];

  if (reading && plan.focus) {
    return (
      <div className="safe-top mx-auto max-w-2xl px-4 pb-12">
        <button onClick={onExit} className="mb-4 py-2 font-semibold text-soft">Stop</button>
        <Lesson topic={plan.focus} />
        <Button className="mt-8 w-full" onClick={() => { window.scrollTo({ top: 0 }); setReading(false); }}>Try {plan.items.length} questions</Button>
      </div>
    );
  }
  if (!turn) return <Result plan={plan} results={results} onExit={onExit} />;

  function next(result: GrammarResult) {
    if (turn.attempt === 1) setResults((r) => [...r, result]);
    // The diagnostic measures, so it doesn't repeat questions
    if (result === "wrong" && plan.mode !== "diagnostic") setQueue((q) => [...q, { item: turn.item, attempt: turn.attempt + 1 }]);
    setPosition((p) => p + 1);
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4">
      <header className="safe-top flex items-center gap-4 pb-4">
        <button onClick={onExit} className="rounded-lg py-2 pr-2 font-semibold text-soft">Stop</button>
        <div role="progressbar" aria-label="Questions finished" aria-valuenow={position} aria-valuemax={queue.length} className="h-2 flex-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-edge transition-[width]" style={{ width: `${(position / queue.length) * 100}%` }} />
        </div>
        <span className="tabular-nums text-soft">{position + 1} / {queue.length}</span>
      </header>
      <Question key={position} turn={turn} plan={plan} sessionId={sessionId} onNext={next} />
    </div>
  );
}

const ACCENTS = ["é", "è", "ê", "à", "â", "ç", "î", "ô", "û", "ù", "œ"];

function Question({ turn, plan, sessionId, onNext }: { turn: Turn; plan: Plan; sessionId: string; onNext: (r: GrammarResult) => void }) {
  const { item, attempt } = turn;
  const typing = item.kind === "type" && deviceKind() === "laptop";
  const options = useMemo(() => optionsFor(item), [item]);
  const [given, setGiven] = useState<{ response: string; result: GrammarResult; ms: number } | null>(null);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const started = useRef(0);
  const saving = useRef(false);
  const full = item.sentence.includes("___") ? fillIn(item) : item.sentence;

  useEffect(() => {
    started.current = performance.now();
    window.scrollTo({ top: 0 });
    if (item.kind === "listen") speak(item.sentence);
    if (typing) input.current?.focus();
  }, [item, typing]);

  const answer = useCallback(
    (response: string, result: GrammarResult) => {
      if (given) return;
      setGiven({ response, result, ms: Math.round(performance.now() - started.current) });
      if (item.kind !== "listen") speak(full);
    },
    [given, item, full],
  );
  const pick = useCallback((o: string) => answer(o, o === item.answer ? "right" : "wrong"), [answer, item]);

  const next = useCallback(async () => {
    if (!given || saving.current) return;
    saving.current = true;
    try {
      await getStore().answerGrammar({
        id: crypto.randomUUID(),
        item_id: item.id,
        topic_id: plan.mode === "diagnostic" ? item.pattern : topicOfPattern(item.pattern)!.id,
        pattern_id: item.pattern,
        focus_id: plan.focus?.id ?? null,
        session_id: sessionId,
        mode: plan.mode,
        attempt,
        response: given.response.slice(0, 200),
        result: given.result,
        response_ms: given.ms,
        device: deviceKind(),
        reviewed_at: new Date().toISOString(),
      });
      onNext(given.result);
    } catch {
      setFailed(true);
      saving.current = false;
    }
  }, [given, item, plan, sessionId, attempt, onNext]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const inField = e.target instanceof HTMLInputElement && !given;
      const n = Number(e.key);
      if (given && e.key === "Enter") {
        e.preventDefault();
        void next();
      } else if (inField) return;
      else if (e.key.toLowerCase() === "r" && (given || item.kind === "listen")) speak(full);
      else if (!given && !typing && n >= 1 && n <= options.length) pick(options[n - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [given, typing, options, pick, next, full, item.kind]);

  function insert(ch: string) {
    const el = input.current;
    if (!el) return;
    const [a, b] = [el.selectionStart ?? text.length, el.selectionEnd ?? text.length];
    setText(text.slice(0, a) + ch + text.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + ch.length, a + ch.length);
    });
  }

  const [before, after] = item.sentence.split("___");
  const label = item.question ?? (typing ? "Type the missing word" : "Choose what fits");
  const verdict = !given ? "" : given.result === "right" ? "Correct" : given.result === "almost" ? "Almost. Check the accents" : plan.mode === "diagnostic" ? "Not this time" : "Not this time. It comes back at the end.";
  return (
    <>
      <div className="flex-1 pb-40">
        <p className="mb-3 font-semibold text-soft">
          {item.kind === "listen" && !given ? "Listen. " : ""}{label}
          {attempt > 1 && <span className="ml-2 rounded bg-bad-tint px-2 py-0.5 text-sm text-bad">Again</span>}
        </p>
        <div className="plaque flex min-h-36 flex-col items-center justify-center gap-3 px-5 py-6 text-center">
          {item.kind === "listen" && !given ? (
            <button onClick={() => speak(item.sentence)} aria-label="Play the sentence again" className="rounded-full bg-white p-5 text-enamel"><SpeakerIcon className="h-9 w-9" /></button>
          ) : (
            <p lang="fr" className="text-2xl font-semibold leading-snug md:text-3xl">
              {given || after === undefined ? full : <>{before}<span aria-label="blank" className="mx-1 inline-block w-20 border-b-4 border-white/70 align-baseline" />{after}</>}
            </p>
          )}
          {item.hint && !given && <p lang="fr" className="text-lg text-white/85">({item.hint})</p>}
        </div>

        {typing ? (
          <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (!given && text.trim()) answer(text.trim(), checkTyped(text, item.answer)); }}>
            <div className="flex gap-2">
              <input
                ref={input}
                lang="fr"
                value={text}
                onChange={(e) => setText(e.target.value)}
                readOnly={given !== null}
                maxLength={100}
                aria-label="Your answer"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className={`w-full rounded-lg border-2 bg-card px-4 py-3 text-xl ${!given ? "border-line" : given.result === "wrong" ? "border-bad" : "border-good"}`}
              />
              {!given && <Button type="submit" disabled={!text.trim()}>Check</Button>}
            </div>
            {!given && (
              <div role="group" aria-label="Accents" className="mt-3 flex flex-wrap gap-1.5">
                {ACCENTS.map((ch) => <button key={ch} type="button" onClick={() => insert(ch)} className="h-11 w-11 rounded-lg border border-line bg-card text-lg hover:border-enamel">{ch}</button>)}
              </div>
            )}
          </form>
        ) : (
          <ul className="mt-4 grid gap-2 md:grid-cols-2">
            {options.map((o, i) => {
              const right = given && o === item.answer;
              const wrong = given && o === given.response && !right;
              return (
                <li key={o}>
                  <button
                    disabled={given !== null}
                    lang={item.question ? undefined : "fr"}
                    onClick={() => pick(o)}
                    className={`flex h-full w-full items-center gap-3 rounded-lg border-2 px-4 py-3.5 text-left text-lg ${right ? "border-good bg-good-tint" : wrong ? "border-bad bg-bad-tint" : given ? "border-line bg-card opacity-60" : "border-line bg-card hover:border-enamel"}`}
                  >
                    <span aria-hidden className="hidden w-4 text-sm text-soft md:block">{i + 1}</span>
                    <span className="option flex-1">{o}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {given && (
          <section className="rise mt-4 rounded-xl border border-line bg-card p-5">
            {typing && given.result !== "right" && <p className="mb-3 text-lg">The answer is <strong lang="fr" className="text-enamel">{item.answer}</strong></p>}
            <p className="text-lg leading-relaxed">{item.reason}</p>
            <div className="mt-3 flex items-center gap-3 border-t border-line pt-3">
              <p className="flex-1 text-soft">{item.en}</p>
              <button onClick={() => speak(full)} aria-label="Play the sentence" className="rounded-full bg-tint p-3 text-enamel"><SpeakerIcon /></button>
            </div>
          </section>
        )}
        {failed && <p role="alert" className="mt-3 rounded-lg bg-bad-tint px-4 py-3 text-bad">That answer couldn&apos;t be saved on this device. Free up some space, then try again.</p>}
      </div>
      {given && (
        <div className="safe-bottom rise fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card pt-3">
          <div className="mx-auto max-w-2xl px-4">
            <p role="status" className={`mb-2 font-bold ${given.result === "wrong" ? "text-bad" : "text-good"}`}>{verdict}</p>
            <Button className="w-full" onClick={() => void next()}>Next</Button>
          </div>
        </div>
      )}
    </>
  );
}

function Result({ plan, results, onExit }: { plan: Plan; results: GrammarResult[]; onExit: () => void }) {
  const { grammar } = useApp();
  const right = results.filter((r) => r !== "wrong").length;
  const { solid, score } = diagnosticStatus(grammar);
  const points = [...score.values()].reduce((a, b) => a + b, 0);
  return (
    <main className="safe-top mx-auto max-w-2xl space-y-4 px-4 pb-12">
      <div className="plaque px-6 py-8 text-center">
        <h1 className="text-3xl font-bold">
          {plan.mode === "diagnostic" ? `${points} of ${DIAGNOSTIC.length} right` : results.length ? `${right} of ${results.length} right first time` : "Nothing left to do here"}
        </h1>
        {plan.mode === "diagnostic" && <p className="mt-2 text-white/85">{solid.size ? `You can skip ${solid.size} of ${TOPICS.length} topics: those with all 3 right.` : "Topics with all 3 right would be skipped. For now, you'll go through all of them."}</p>}
      </div>
      {plan.mode === "diagnostic" && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {TOPICS.map((t) => (
            <li key={t.id} className="flex gap-3 px-4 py-3">
              <span className="flex-1 font-semibold">{t.title}</span>
              <span className={solid.has(t.id) ? "text-good" : "text-soft"}>{score.get(t.id)} of 3{solid.has(t.id) ? ", skipped" : ""}</span>
            </li>
          ))}
        </ul>
      )}
      <Button className="w-full" onClick={onExit}>{plan.mode === "diagnostic" ? "See your plan" : "Back to grammar"}</Button>
    </main>
  );
}
