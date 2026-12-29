"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Go } from "@/components/App";
import { Choices, NextBar, SessionHeader } from "@/components/Choices";
import { Button, Card, SpeakerIcon } from "@/components/ui";
import { getStore, record, useApp } from "@/lib/app";
import { CLIPS, listeningLevel, nextClip, type Clip, type ClipLine } from "@/lib/clips";
import { eventsOf } from "@/lib/sounds";
import { hasQuebecVoice, playLines, speak, useFrenchVoices } from "@/lib/speech";
import { getWord, isClipWord, shuffle } from "@/lib/words";

export default function Listen({ go }: { go: Go }) {
  const { events } = useApp();
  const voices = useFrenchVoices();
  const { clip, exam, fresh } = nextClip(events);
  const best = new Map(eventsOf(events, "clip").map((d) => [d.clip, d]));
  const level = listeningLevel(events);
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Listen</h1>
      {voices.length === 0 ? (
        <Card><p>Listening needs a French voice on this device. Add one in its text-to-speech settings, then reopen the app.</p></Card>
      ) : (
        <div className="plaque px-6 py-8">
          <h2 lang="fr" className="text-3xl font-bold leading-tight">{clip.title}</h2>
          <p className="mt-2 text-white/85">
            {clip.level}, about 6 minutes.{!fresh && " You've heard this one before."}
            {exam && " Exam style: it plays once, and the questions are timed."}
            {clip.accent === "QC" && (hasQuebecVoice() ? " Quebec accent." : " Set in Quebec. Add a French (Canada) voice on this device to hear the accent.")}
          </p>
          <button onClick={() => go("listen-session")} className="mt-6 w-full rounded-lg bg-white px-8 py-4 text-lg font-bold text-enamel md:w-auto">Listen</button>
        </div>
      )}
      <Card>
        <h2 className="text-lg font-bold">Real French this week</h2>
        <p className="mt-1 text-soft">The clips here use computer voices. Real speech is faster and less tidy, so add one of these a week.</p>
        <p className="mt-3">
          <a className="font-semibold text-enamel underline" href="https://francaisfacile.rfi.fr/" target="_blank" rel="noreferrer">RFI: Français facile</a>
          <span className="text-soft">, {level === "A2" ? "choose the A2 exercises" : "choose the B1 exercises"}</span>
        </p>
      </Card>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {CLIPS.map((c) => {
          const d = best.get(c.id);
          return (
            <li key={c.id} className="flex items-baseline gap-3 px-4 py-3">
              <span className="w-7 text-sm text-soft">{c.level}</span>
              <span lang="fr" className="flex-1 font-semibold">{c.title}</span>
              <span className={`text-sm ${d ? "text-good" : "text-soft"}`}>{d ? `${d.first} of ${d.questions}` : "Not heard yet"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const EXAM_SECONDS = 30;

export function ListenSession({ onExit }: { onExit: () => void }) {
  const [{ clip, exam }] = useState(() => nextClip(getStore().getState().events));
  const [step, setStep] = useState<"listen" | "questions" | "transcript" | "catch" | "done">("listen");
  const [playing, setPlaying] = useState(-1);
  const [heard, setHeard] = useState(false);
  const [replays, setReplays] = useState(0);
  const [score, setScore] = useState({ first: 0, catches: 0 });
  const [failed, setFailed] = useState(false);
  const started = useRef(0);
  const stop = useRef<() => void>(() => {});
  useEffect(() => {
    started.current = performance.now();
    return () => stop.current();
  }, []);

  const play = (rate: number) => {
    stop.current();
    stop.current = playLines(clip.lines, { accent: clip.accent, rate, onLine: setPlaying, onEnd: () => { setPlaying(-1); setHeard(true); } });
  };
  const halt = () => { stop.current(); setPlaying(-1); };
  const move = (to: typeof step) => { halt(); window.scrollTo({ top: 0 }); setStep(to); };

  async function finish(catches: number) {
    try {
      await record("clip", { clip: clip.id, first: score.first, questions: clip.questions.length, catches, replays, exam, ms: Math.round(performance.now() - started.current) });
      setScore({ ...score, catches });
      move("done");
    } catch {
      setFailed(true);
    }
  }

  const slow = clip.level === "A2" ? 0.85 : 1;
  if (step === "questions") {
    return <Quiz label="Questions" items={clip.questions} exam={exam} onExit={onExit} onDone={(right) => { setScore({ ...score, first: right }); move("transcript"); }} />;
  }
  if (step === "catch") {
    return (
      <>
        {failed && <p role="alert" className="mx-auto max-w-2xl px-4 pt-4 text-bad">That couldn&apos;t be saved on this device. Free up some space, then try again.</p>}
        <Quiz label="Catch the words" french items={clip.catches.map((c) => ({ ...c, question: "What do they say?", say: c.answer }))} exam={false} onExit={onExit} onDone={(right) => void finish(right)} />
      </>
    );
  }
  return (
    <div className="safe-top mx-auto max-w-2xl px-4 pb-32">
      <button onClick={onExit} className="mb-2 py-2 font-semibold text-soft">Stop</button>
      {step === "listen" && (
        <div className="space-y-4">
          <div className="plaque flex flex-col items-center gap-5 px-6 py-10 text-center">
            <h1 lang="fr" className="text-3xl font-bold">{clip.title}</h1>
            {playing >= 0 ? (
              <>
                <p role="status">Playing, part {playing + 1} of {clip.lines.length}</p>
                {!exam && <button onClick={halt} className="rounded-lg border-2 border-white px-6 py-3 font-bold">Pause</button>}
              </>
            ) : exam && heard ? (
              <p>Exam style: no second play.</p>
            ) : (
              <button onClick={() => { if (heard) setReplays(replays + 1); play(heard ? 1 : slow); }} className="flex items-center gap-3 rounded-lg bg-white px-8 py-4 text-lg font-bold text-enamel">
                <SpeakerIcon /> {heard ? "Play again at normal speed" : "Play"}
              </button>
            )}
          </div>
          <p className="text-soft">Listen for the main idea first. You don&apos;t need every word.</p>
          <Button className="w-full" disabled={!heard} onClick={() => move("questions")}>Go to the questions</Button>
        </div>
      )}
      {step === "transcript" && (
        <div className="space-y-4">
          <h1 className="text-3xl font-bold">Listen again and read</h1>
          <p className="text-soft">You got {score.first} of {clip.questions.length}. Tap an underlined word to see its meaning and add it to your words.</p>
          <Button tone="plain" onClick={() => (playing >= 0 ? halt() : play(1))}>{playing >= 0 ? "Stop the sound" : "Play it all"}</Button>
          <Transcript clip={clip} playing={playing} />
          <Button className="w-full" onClick={() => move("catch")}>Catch the words</Button>
        </div>
      )}
      {step === "done" && (
        <div className="space-y-4">
          <div className="plaque px-6 py-8 text-center">
            <h1 className="text-3xl font-bold">{score.first} of {clip.questions.length} on the first listen</h1>
            <p className="mt-2 text-white/85">And you caught {score.catches} of {clip.catches.length} phrases.</p>
          </div>
          <Button className="w-full" onClick={onExit}>Finish</Button>
        </div>
      )}
    </div>
  );
}

type QuizItem = { question: string; answer: string; wrong: string[]; say?: string };
function Quiz({ label, items, exam, french = false, onExit, onDone }: { label: string; items: QuizItem[]; exam: boolean; french?: boolean; onExit: () => void; onDone: (right: number) => void }) {
  const [i, setI] = useState(0);
  const [right, setRight] = useState(0);
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 pb-40">
      <SessionHeader label={label} done={i} total={items.length} onExit={onExit} />
      <QuizQuestion key={i} item={items[i]} exam={exam} french={french} onNext={(ok) => {
        const total = right + Number(ok);
        setRight(total);
        if (i + 1 < items.length) setI(i + 1);
        else onDone(total);
      }} />
    </div>
  );
}

function QuizQuestion({ item, exam, french, onNext }: { item: QuizItem; exam: boolean; french: boolean; onNext: (ok: boolean) => void }) {
  const [options] = useState(() => shuffle([item.answer, ...item.wrong]).map((text) => ({ text })));
  const [given, setGiven] = useState<string | null>(null);
  const [left, setLeft] = useState(EXAM_SECONDS);
  useEffect(() => { if (item.say) speak(item.say, 1); }, [item]);
  useEffect(() => {
    if (!exam || given !== null) return;
    const t = setTimeout(() => (left > 1 ? setLeft(left - 1) : setGiven("")), 1000);
    return () => clearTimeout(t);
  }, [exam, given, left]);
  const ok = given === item.answer;
  const next = useCallback(() => onNext(ok), [onNext, ok]);
  return (
    <>
      <h1 className="text-2xl font-bold leading-snug">{item.question}</h1>
      {exam && given === null && <p className="mt-1 tabular-nums text-soft">{left} seconds left</p>}
      {item.say && <button onClick={() => speak(item.say!, 1)} className="mt-4 flex items-center gap-2 self-start rounded-lg bg-enamel px-5 py-3 font-bold text-white"><SpeakerIcon /> Play again</button>}
      <Choices options={options} answer={item.answer} given={given} onPick={setGiven} french={french} />
      {given !== null && <NextBar good={ok} message={ok ? "Correct" : given === "" ? "Out of time" : "Not this time"} onNext={next} />}
    </>
  );
}

function Transcript({ clip, playing }: { clip: Clip; playing: number }) {
  const { flags, cards } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [english, setEnglish] = useState(false);
  const word = open ? getWord(open) : undefined;
  const status = word && (flags.get(word.id)?.status ?? (isClipWord(word.id) ? null : "active"));
  const inUse = word && (cards.has(word.id) || (flags.has(word.id) && status === "active"));

  const pieces = (line: ClipLine) => {
    const out: React.ReactNode[] = [];
    const fr = line.fr.replace(/ (?=[?!:;»])|(?<=«) /g, "\u00a0"); // keeps ? on the same line as its word
    let at = 0;
    for (const [from, to, id] of line.links) {
      out.push(fr.slice(at, from), <button key={from} onClick={() => setOpen(id)} className={`underline decoration-dotted decoration-2 underline-offset-4 ${open === id ? "bg-tint text-enamel" : "decoration-enamel"}`}>{fr.slice(from, to)}</button>);
      at = to;
    }
    return [...out, fr.slice(at)];
  };
  return (
    <>
      <Card>
        <ol className="space-y-3">
          {clip.lines.map((l, i) => (
            <li key={i} className={`rounded-lg px-2 py-1 ${playing === i ? "bg-tint" : ""}`}>
              <p lang="fr" className="text-lg leading-relaxed">{pieces(l)}</p>
              {english && <p className="text-soft">{l.en}</p>}
            </li>
          ))}
        </ol>
        <button className="mt-4 font-semibold text-enamel underline" onClick={() => setEnglish(!english)}>{english ? "Hide the English" : "Show the English"}</button>
      </Card>
      {word && (
        <div role="status" className="safe-bottom rise fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card pt-4">
          <div className="mx-auto flex max-w-2xl items-center gap-3 px-4">
            <button onClick={() => speak(word.speak)} aria-label="Play the word" className="rounded-full bg-tint p-3 text-enamel"><SpeakerIcon /></button>
            <p className="flex-1"><strong lang="fr">{word.word}</strong> <span className="text-soft">{word.meaning}</span></p>
            {inUse ? <span className="font-semibold text-good">In your words</span> : <Button className="px-4" onClick={() => void getStore().setFlag(word.id, "active")}>{isClipWord(word.id) ? "Add" : "Learn next"}</Button>}
            <button onClick={() => setOpen(null)} className="py-2 font-semibold text-soft">Close</button>
          </div>
        </div>
      )}
    </>
  );
}
