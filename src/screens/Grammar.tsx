"use client";

import { useState } from "react";
import type { Go } from "@/components/App";
import { Button, Card, whenDue } from "@/components/ui";
import { useApp } from "@/lib/app";
import { DIAGNOSTIC, diagnosticStatus, duePatterns, nextStep, STEP_SIZE, STEPS, topicProgress, TOPICS, type Step, type Topic } from "@/lib/grammar";
import { useNow } from "@/lib/useNow";
import { Lesson } from "./GrammarLesson";

export const STEP_NAMES: Record<Step, string> = { learn: "Learn", practise: "Practise", mix: "Mix" };
const STEP_LABEL: Record<Step, string> = {
  learn: "Read the lesson, then 4 questions",
  practise: "12 questions on this topic",
  mix: "12 questions, mixed with earlier topics",
};

export default function Grammar({ go }: { go: Go }) {
  const { grammar, patterns, grammarMissing } = useApp();
  const now = useNow();
  const [reading, setReading] = useState<Topic | null>(null);
  const check = diagnosticStatus(grammar);
  const next = nextStep(grammar);
  const due = duePatterns(patterns, now);
  const soonest = [...patterns.values()].map((p) => p.dueAt).sort((a, b) => a.getTime() - b.getTime())[0];
  const askCheck = !check.done && !grammar.some((l) => l.mode === "learn");

  if (reading) {
    return (
      <div>
        <button className="mb-4 font-semibold text-enamel underline" onClick={() => setReading(null)}>Back to topics</button>
        <Lesson topic={reading} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Grammar</h1>
      {grammarMissing && (
        <p role="alert" className="rounded-lg bg-bad-tint px-4 py-3 text-bad">
          Grammar answers are saved on this device but can&apos;t sync yet. Run supabase/migrations/0002_grammar.sql in Supabase&apos;s SQL Editor, then reopen the app.
        </p>
      )}
      <div className="plaque px-6 py-8">
        {askCheck ? (
          <>
            <h2 className="text-3xl font-bold leading-tight">Find out what to skip</h2>
            <p className="mt-2 text-white/85">{DIAGNOSTIC.length} questions, about 10 minutes. Topics you already know are left out of the plan.</p>
            <button onClick={() => go({ grammar: "diagnostic" })} className="mt-6 w-full rounded-lg bg-white px-8 py-4 text-lg font-bold text-enamel md:w-auto">
              {check.answered ? `Continue, ${check.left.length} left` : "Start the check"}
            </button>
            {next && (
              <button onClick={() => go({ grammar: "lesson", topic: next.topic.id, step: next.step })} className="mt-3 block w-full py-2 font-semibold text-white underline md:w-auto">
                Skip this and start with topic 1
              </button>
            )}
          </>
        ) : next ? (
          <>
            <h2 className="text-3xl font-bold leading-tight">{next.topic.title}</h2>
            <p className="mt-2 text-white/85">{STEP_LABEL[next.step]}.</p>
            <button onClick={() => go({ grammar: "lesson", topic: next.topic.id, step: next.step })} className="mt-6 w-full rounded-lg bg-white px-8 py-4 text-lg font-bold text-enamel md:w-auto">
              {STEP_NAMES[next.step]}
            </button>
          </>
        ) : (
          <>
            <h2 className="text-3xl font-bold leading-tight">All lessons finished</h2>
            <p className="mt-2 text-white/85">{due.length === 0 && soonest ? `Your next review is ${whenDue(soonest, now)}. ` : ""}More topics are on the way.</p>
          </>
        )}
      </div>

      {due.length > 0 && (
        <Card className="flex flex-wrap items-center gap-4">
          <div className="flex-1">
            <h2 className="text-lg font-bold">{due.length} {due.length === 1 ? "rule" : "rules"} to review</h2>
            <p className="text-soft">One question each, with sentences you haven&apos;t seen where possible.</p>
          </div>
          <Button tone="plain" onClick={() => go({ grammar: "review" })}>Review</Button>
        </Card>
      )}

      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {TOPICS.map((t, i) => {
          const p = topicProgress(t, grammar);
          const ready = t.items.length > 0;
          const solid = check.solid.has(t.id);
          return (
            <li key={t.id} className="flex items-start gap-4 px-4 py-4">
              <span className="w-5 pt-0.5 text-right tabular-nums text-soft">{i + 1}</span>
              <div className="flex-1">
                <h3 className="font-bold">{t.title}</h3>
                <p className="text-soft">{t.summary}</p>
                {ready && (p.started || !solid) && (
                  <ol className="mt-2 flex gap-4 text-sm" aria-label="Steps">
                    {STEPS.map((s) => {
                      const done = p.answered[s] >= STEP_SIZE[s];
                      return <li key={s} className={done ? "font-bold text-good" : "text-soft"}>{STEP_NAMES[s]}{done ? " done" : p.answered[s] ? ` ${p.answered[s]}/${STEP_SIZE[s]}` : ""}</li>;
                    })}
                  </ol>
                )}
                {check.done && !solid && !p.started && <p className="mt-2 text-sm text-soft">{check.score.get(t.id)} of 3 right in the check</p>}
                {solid && !p.started && <p className="mt-2 text-sm font-bold text-good">You know this already</p>}
              </div>
              {ready ? (
                <div className="flex flex-col items-end gap-1">
                  <button className="font-semibold text-enamel underline" onClick={() => setReading(t)} aria-label={`Read the lesson: ${t.title}`}>Read</button>
                  {p.next && t.id !== next?.topic.id && (
                    <button className="font-semibold text-enamel underline" onClick={() => go({ grammar: "lesson", topic: t.id, step: p.next! })} aria-label={`${STEP_NAMES[p.next]}: ${t.title}`}>{STEP_NAMES[p.next]}</button>
                  )}
                </div>
              ) : (
                <span className="text-sm text-soft">Coming later</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
