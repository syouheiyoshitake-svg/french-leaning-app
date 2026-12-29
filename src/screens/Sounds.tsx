"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Go } from "@/components/App";
import { Choices, NextBar, SessionHeader } from "@/components/Choices";
import { Button, Card, SpeakerIcon } from "@/components/ui";
import { getStore, record, useApp } from "@/lib/app";
import type { SpeechScores } from "@/lib/azure";
import { startRecording, type Recording } from "@/lib/record";
import { contrastStats, CONTRASTS, eventsOf, gradeOf, phrasesToSay, soundItems, TEST_WORDS, testResult, weakestSound, type SoundItem } from "@/lib/sounds";
import { speak, speakVaried, useFrenchVoices } from "@/lib/speech";

type Usage = { day: number; month: number; dayLimit: number; monthLimit: number };
type Scoring = { enabled: boolean; usage?: Usage; missing?: boolean } | null;

/** Whether recordings can be scored right now. null while finding out. */
function useScoring() {
  const [scoring, setScoring] = useState<Scoring>(null);
  useEffect(() => {
    fetch("/api/speech")
      .then((r) => (r.ok && !r.redirected ? r.json() : { enabled: false }))
      .catch(() => ({ enabled: false }))
      .then(setScoring);
  }, []);
  return [scoring, setScoring] as const;
}

export default function Sounds({ go }: { go: Go }) {
  const { events } = useApp();
  const voices = useFrenchVoices();
  const [scoring] = useScoring();
  const stats = contrastStats(events);
  const test = testResult(events);
  const spoken = eventsOf(events, "speech").filter((d) => d.variant === "practice").slice(-20);
  const average = spoken.length ? Math.round(spoken.reduce((t, d) => t + d.accuracy, 0) / spoken.length) : null;

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Sounds</h1>
      <div className="plaque px-6 py-8">
        <h2 className="text-3xl font-bold leading-tight">Hear the difference</h2>
        <p className="mt-2 text-white/85">16 short questions, about 4 minutes. Sounds you mix up come back more often.</p>
        <button disabled={voices.length === 0} onClick={() => go("sound-session")} className="mt-6 w-full rounded-lg bg-white px-8 py-4 text-lg font-bold text-enamel disabled:opacity-60 md:w-auto">Start listening</button>
        {voices.length === 0 && <p className="mt-3">Add a French voice in this device&apos;s text-to-speech settings first.</p>}
      </div>
      <Card>
        <h2 className="text-lg font-bold">Say it</h2>
        <p className="mt-1 text-soft">Record 5 phrases and compare yourself with the model{scoring?.enabled ? ", with a score for each word" : ""}.{average !== null && ` Your recent average is ${average} out of 100.`}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => go("speak-session")}>Start speaking</Button>
          {scoring?.enabled && !test.done && <Button tone="plain" onClick={() => go("speech-test")}>{test.pairs.length ? "Continue the scoring test" : "Test the scoring first"}</Button>}
        </div>
        {scoring && !scoring.enabled && (
          <p className="mt-3 text-sm text-soft">
            {scoring.missing ? "Scores are off until 0003_events.sql has been run in Supabase." : "Scores are off. To turn them on, follow step 6 in the setup guide (docs/SETUP.md). You can still record and compare by ear."}
          </p>
        )}
        {scoring?.usage && <Meter usage={scoring.usage} />}
        {test.done && <TestVerdict result={test} />}
      </Card>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {CONTRASTS.map((c) => {
          const s = stats.get(c.id)!;
          const rate = s.all ? s.right / s.all : 0;
          return (
            <li key={c.id}>
              <details className="px-4 py-3">
                <summary className="flex items-center gap-3">
                  <span className="flex-1 font-semibold">{c.title}</span>
                  <span className={`text-sm ${!s.all ? "text-soft" : rate >= 0.8 ? "text-good" : "text-bad"}`}>{s.all ? `${s.right} of ${s.all}` : "Not tried yet"}</span>
                </summary>
                <p className="mt-2">{c.tip}</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {c.sets.flat().map((w, i) => (
                    <li key={i}><button lang="fr" onClick={() => speakVaried(w.word)} className="rounded-lg border border-line px-3 py-2 hover:border-enamel">{w.word} <span className="font-ipa text-soft">/{w.ipa}/</span></button></li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Meter({ usage }: { usage: Usage }) {
  const share = Number(usage.month) / Number(usage.monthLimit);
  return (
    <div className="mt-4">
      <div className="h-2 overflow-hidden rounded-full bg-line"><div className={share >= 0.8 ? "h-full bg-bad" : "h-full bg-edge"} style={{ width: `${Math.min(100, share * 100)}%` }} /></div>
      <p className="mt-1 text-sm text-soft">
        {Math.ceil(Number(usage.month) / 60)} of {Math.round(Number(usage.monthLimit) / 60)} free minutes used in the last 30 days.{share >= 0.8 && " Scoring pauses when they run out."}
      </p>
    </div>
  );
}

function TestVerdict({ result }: { result: ReturnType<typeof testResult> }) {
  return (
    <p className="mt-4 rounded-lg bg-tint px-4 py-3">
      <strong>Scoring test:</strong> it caught {result.caught} of {result.pairs.length} deliberate mistakes.{" "}
      {result.reliable ? "The scores are useful." : "That's too few to trust. Compare by ear, and treat scores as a rough hint."}{" "}
      {result.reliable && !result.tipsReliable && "Tips for single sounds matched too rarely, so ignore those."}
    </p>
  );
}

// ---- Listening for sounds ----

export function SoundSession({ onExit, onSpeak }: { onExit: () => void; onSpeak: () => void }) {
  const [items] = useState(() => soundItems(getStore().getState().events));
  const [queue, setQueue] = useState(() => items.map((item) => ({ item, attempt: 1 })));
  const [i, setI] = useState(0);
  const [right, setRight] = useState(0);
  const [session] = useState(() => crypto.randomUUID());
  const turn = queue[i];
  if (!turn) {
    return (
      <main className="safe-top mx-auto max-w-2xl space-y-4 px-4 pb-12">
        <div className="plaque px-6 py-8 text-center"><h1 className="text-3xl font-bold">{right} of {items.length} right first time</h1></div>
        <Button className="w-full" onClick={onSpeak}>Now say 5 phrases</Button>
        <Button tone="plain" className="w-full" onClick={onExit}>Finish</Button>
      </main>
    );
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 pb-44">
      <SessionHeader label="Questions finished" done={i} total={queue.length} onExit={onExit} />
      <SoundQuestion key={i} item={turn.item} attempt={turn.attempt} session={session} onNext={(ok) => {
        if (ok && turn.attempt === 1) setRight(right + 1);
        if (!ok && turn.attempt < 3) setQueue([...queue, { item: turn.item, attempt: turn.attempt + 1 }]);
        setI(i + 1);
      }} />
    </div>
  );
}

function SoundQuestion({ item, attempt, session, onNext }: { item: SoundItem; attempt: number; session: string; onNext: (ok: boolean) => void }) {
  const [given, setGiven] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const time = useRef({ start: 0, ms: 0 });
  const saving = useRef(false);
  useEffect(() => {
    time.current.start = performance.now();
    window.scrollTo({ top: 0 });
    if (item.say) speakVaried(item.say);
  }, [item]);
  const ok = given === item.answer;
  const pick = useCallback((text: string) => {
    time.current.ms = Math.round(performance.now() - time.current.start);
    setGiven(text);
    if (!item.say) speak(item.answer);
  }, [item]);
  const next = useCallback(async () => {
    if (given === null || saving.current) return;
    saving.current = true;
    try {
      await record("sound", { item: item.id, group: item.group, response: given, correct: ok, attempt, ms: time.current.ms, session });
      onNext(ok);
    } catch {
      setFailed(true);
      saving.current = false;
    }
  }, [given, item, ok, attempt, session, onNext]);
  return (
    <>
      <p className="mb-3 font-semibold text-soft">{item.prompt}{attempt > 1 && <span className="ml-2 rounded bg-bad-tint px-2 py-0.5 text-sm text-bad">Again</span>}</p>
      <div className="plaque flex min-h-36 items-center justify-center px-5 py-6 text-center">
        {item.say ? (
          <button onClick={() => speakVaried(item.say!)} aria-label="Play it again" className="rounded-full bg-white p-5 text-enamel"><SpeakerIcon className="h-9 w-9" /></button>
        ) : (
          <p lang="fr" className="text-4xl font-bold">{item.shown ?? "?"}</p>
        )}
      </div>
      <Choices french options={item.options.map((o) => ({ text: o.text, note: o.ipa, onPlay: () => speak(o.say) }))} answer={item.answer} given={given} onPick={pick} />
      {given !== null && <p className="rise mt-4 rounded-xl border border-line bg-card p-5 text-lg leading-relaxed">{item.reason}</p>}
      {failed && <p role="alert" className="mt-3 text-bad">That answer couldn&apos;t be saved on this device. Free up some space, then try again.</p>}
      {given !== null && <NextBar good={ok} message={ok ? "Correct" : "Not this time. Play both to compare."} onNext={() => void next()} />}
    </>
  );
}

// ---- Speaking ----

const ERRORS: Record<string, string> = {
  "day-limit": "You've reached today's scoring limit. You can still record and compare by ear.",
  "month-limit": "The free scoring minutes for the last 30 days are used up. You can still record and compare by ear.",
  "azure-limit": "Azure says its free allowance is used up for now. You can still compare by ear.",
  "bad-key": "Azure didn't accept the key. Check AZURE_SPEECH_KEY and AZURE_SPEECH_ENDPOINT in Vercel.",
  "not-heard": "No speech was recognized. Move closer to the microphone and try again.",
  "signed-out": "You've been signed out. Sign in again to get scores.",
};

type Target = { text: string; words: { w: string; sounds: string[] }[] };

/** One thing to say: hear the model, record, compare, and get a score if scoring is on. */
function Speaker({ target, variant, scoring, setScoring, onScored }: { target: Target; variant: "practice" | "right" | "wrong"; scoring: Scoring; setScoring: (s: Scoring) => void; onScored?: () => void }) {
  const { events } = useApp();
  const [state, setState] = useState<"idle" | "starting" | "recording" | "working">("idle");
  const [take, setTake] = useState<Recording | null>(null);
  const [scores, setScores] = useState<SpeechScores | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<Awaited<ReturnType<typeof startRecording>> | null>(null);
  const finishRef = useRef<() => void>(() => {});
  const alive = useRef(true);
  const trustTips = !testResult(events).done || testResult(events).tipsReliable;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      recorder.current?.cancel();
    };
  }, []);
  // The recording lives only in this page, and is dropped with it
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);

  async function begin() {
    window.speechSynthesis?.cancel();
    setError(null);
    setScores(null);
    setState("starting");
    try {
      const r = await startRecording(() => finishRef.current());
      if (!alive.current) return r.cancel();
      recorder.current = r;
      setState("recording");
    } catch {
      setState("idle");
      setError("The microphone isn't available. Allow it for this site in your browser's settings, then try again.");
    }
  }

  async function score(rec: Recording) {
    const form = new FormData();
    form.set("audio", rec.wav, "take.wav");
    form.set("text", target.text);
    let res: Response;
    try {
      res = await fetch("/api/speech", { method: "POST", body: form });
    } catch {
      return setError("Scores need an internet connection. You can still compare by ear.");
    }
    const body = res.redirected ? { error: "signed-out" } : await res.json().catch(() => ({ error: "azure" }));
    if (!alive.current) return;
    if (body.usage) setScoring({ enabled: true, usage: body.usage });
    if (!body.scores) return setError(ERRORS[body.error] ?? "Scoring didn't work this time. You can still compare by ear.");
    const s = body.scores as SpeechScores;
    setScores(s);
    await record("speech", { text: target.text, variant, accuracy: s.accuracy, fluency: s.fluency, completeness: s.completeness, words: s.words, seconds: Math.round(rec.seconds * 10) / 10 });
    onScored?.();
  }

  async function finish() {
    const r = recorder.current;
    if (!r) return;
    recorder.current = null;
    setState("working");
    try {
      const rec = await r.stop();
      if (!alive.current) return;
      setTake(rec);
      if (rec.seconds < 0.3) setError("That was too short. Hold on a moment before you stop.");
      else if (scoring?.enabled) await score(rec);
    } catch {
      setError("That recording couldn't be read. Please try again.");
    }
    if (alive.current) setState("idle");
  }
  useEffect(() => { finishRef.current = () => void finish(); });

  const weakest = scores && trustTips ? weakestSound(scores.words, target.words) : null;
  const colors = { good: "text-good", ok: "text-[#8a5a00]", weak: "text-bad" };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Button tone="plain" disabled={state !== "idle"} onClick={() => speak(target.text, 0.85)}>Hear the model</Button>
        {state === "recording" ? (
          <button onClick={() => void finish()} className="rounded-lg bg-bad px-5 py-3 font-bold text-white">Stop recording</button>
        ) : (
          <Button disabled={state !== "idle"} onClick={() => void begin()}>{state === "working" ? "One moment…" : take ? "Record again" : "Record"}</Button>
        )}
      </div>
      {state === "recording" && <p role="status" className="font-semibold text-bad">Recording. It stops by itself after 15 seconds.</p>}
      {take && state === "idle" && (
        <Card>
          <h2 className="font-bold">Compare</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button tone="plain" onClick={() => speak(target.text, 0.95)}>Model</Button>
            <audio controls src={take.url} aria-label="Your recording" className="h-11 max-w-full flex-1" />
          </div>
        </Card>
      )}
      {scores && variant === "practice" && (
        <Card>
          <p className="text-lg"><strong className="text-3xl tabular-nums">{scores.accuracy}</strong> out of 100 <span className="text-soft">for accuracy, {scores.fluency} for fluency</span></p>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xl">
            {scores.words.map((w, i) => (
              <li key={i} lang="fr" className={`font-bold ${w.e === "Omission" ? "text-bad line-through" : colors[gradeOf(w.s)]}`}>{w.w} <span className="text-sm font-normal tabular-nums">{w.e === "Omission" ? "" : w.s}</span></li>
            ))}
          </ul>
          {weakest && <p className="mt-4 border-t border-line pt-3"><strong>Work on this:</strong> the <span className="font-ipa">/{weakest.sound}/</span> in <strong lang="fr">{weakest.word}</strong>. {weakest.tip}</p>}
          <p className="mt-3 text-sm text-soft">A guide, not a verdict. Noise and your microphone also change the score.</p>
        </Card>
      )}
      {error && <p role="alert" className="rounded-lg bg-bad-tint px-4 py-3 text-bad">{error}</p>}
    </div>
  );
}

export function SpeakSession({ onExit }: { onExit: () => void }) {
  const [phrases] = useState(() => phrasesToSay(getStore().getState().events));
  const [i, setI] = useState(0);
  const [scoring, setScoring] = useScoring();
  const p = phrases[i];
  return (
    <div className="mx-auto max-w-2xl px-4 pb-12">
      <SessionHeader label="Phrases" done={i} total={phrases.length} onExit={onExit} />
      <div className="plaque mb-4 px-5 py-8 text-center">
        <p lang="fr" className="text-3xl font-bold leading-snug">{p.text}</p>
        <p className="mt-2 text-white/85">Listen for <span className="font-ipa">/{p.focus}/</span></p>
      </div>
      <Speaker key={p.id} target={p} variant="practice" scoring={scoring} setScoring={setScoring} />
      <Button tone="plain" className="mt-6 w-full" onClick={() => (i + 1 < phrases.length ? setI(i + 1) : onExit())}>{i + 1 < phrases.length ? "Next phrase" : "Finish"}</Button>
    </div>
  );
}

/** 20 words, each said well and then wrong on purpose, to see whether the scores can be trusted. */
export function SpeechTest({ onExit }: { onExit: () => void }) {
  const { events } = useApp();
  const [scoring, setScoring] = useScoring();
  const [steps] = useState(() => {
    const done = new Set(eventsOf(getStore().getState().events, "speech").map((d) => `${d.variant}:${d.text}`));
    return TEST_WORDS.flatMap((w) => (["right", "wrong"] as const).map((variant) => ({ ...w, variant }))).filter((s) => !done.has(`${s.variant}:${s.word}`));
  });
  const [i, setI] = useState(0);
  const [scored, setScored] = useState(false);
  const step = steps[i];
  const result = testResult(events);
  if (!step) {
    return (
      <main className="safe-top mx-auto max-w-2xl space-y-4 px-4 pb-12">
        <h1 className="pt-4 text-3xl font-bold">Scoring test finished</h1>
        <TestVerdict result={result} />
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {result.pairs.map((p) => <li key={p.word} className="flex gap-4 px-4 py-2 tabular-nums"><span lang="fr" className="flex-1 font-semibold">{p.word}</span><span>{p.right} said well</span><span className="w-28 text-right">{p.wrong} said wrong</span></li>)}
        </ul>
        <Button className="w-full" onClick={onExit}>Finish</Button>
      </main>
    );
  }
  return (
    <div className="mx-auto max-w-2xl px-4 pb-12">
      <SessionHeader label="Recordings" done={i} total={steps.length} onExit={onExit} />
      <div className="plaque mb-4 px-5 py-8 text-center">
        <p className="text-lg text-white/85">{step.variant === "right" ? "Say it as well as you can:" : `This time, say it wrong on purpose. Say “${step.wrong}” instead of:`}</p>
        <p lang="fr" className="mt-2 text-4xl font-bold">{step.word}</p>
      </div>
      <Speaker key={i} target={{ text: step.word, words: [{ w: step.word, sounds: step.sounds }] }} variant={step.variant} scoring={scoring} setScoring={setScoring} onScored={() => setScored(true)} />
      <Button className="mt-6 w-full" disabled={!scored} onClick={() => { setScored(false); setI(i + 1); }}>{scored ? "Next" : "Record it to go on"}</Button>
    </div>
  );
}
