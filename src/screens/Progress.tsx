"use client";

import { Card } from "@/components/ui";
import { useApp } from "@/lib/app";
import { diagnosticStatus, LESSONS, topicProgress } from "@/lib/grammar";
import { dayKey, stats } from "@/lib/session";
import { isKnown } from "@/lib/srs";
import { useNow } from "@/lib/useNow";
import { WORDS } from "@/lib/words";

const PLAN_MINUTES = 9;
const GRAMMAR_SESSIONS = 3;

export default function Progress() {
  const app = useApp();
  const now = useNow();
  const s = stats(app.logs, now);
  const known = [...app.cards.values()].filter(isKnown).length;
  const skipped = [...app.flags.values()].filter((f) => f.status !== "active").length;
  const studied = s.last14.filter((d) => d.answers > 0);
  const average = studied.length ? studied.reduce((t, d) => t + d.minutes, 0) / studied.length : 0;
  const top = Math.max(PLAN_MINUTES * 1.3, ...s.last14.map((d) => d.minutes));
  const { solid } = diagnosticStatus(app.grammar);
  const first = app.grammar.filter((l) => l.attempt === 1 && l.mode !== "diagnostic");
  const finished = LESSONS.filter((t) => !topicProgress(t, app.grammar).next).length;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const week = new Set(first.filter((l) => l.mode !== "review" && Date.parse(l.reviewed_at) >= monday.getTime()).map((l) => `${dayKey(new Date(l.reviewed_at))} ${l.focus_id} ${l.mode}`)).size;
  const pct = (x: { right: number; all: number }) => (x.all ? `${Math.round((x.right / x.all) * 100)}%` : "–");

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Progress</h1>
      <Card>
        <h2 className="text-lg font-bold">Words</h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          {[
            ["Known", known],
            ["Learning", app.cards.size - known],
            ["Skipped", skipped],
            ["In this batch", WORDS.length],
          ].map(([k, v]) => (
            <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="text-2xl font-bold tabular-nums">{v}</dd></div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-soft">A word is known once you&apos;ve got it right both by reading and by listening.</p>
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Vocabulary, right first time</h2>
        <dl className="mt-3 grid grid-cols-2 gap-6">
          <div><dt className="text-sm text-soft">Reading</dt><dd className="text-2xl font-bold">{pct(s.skill.reading)}</dd></div>
          <div><dt className="text-sm text-soft">Listening</dt><dd className="text-2xl font-bold">{pct(s.skill.listening)}</dd></div>
        </dl>
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Grammar</h2>
        <dl className="mt-3 grid grid-cols-3 gap-4">
          <div><dt className="text-sm text-soft">Sessions this week</dt><dd className="text-2xl font-bold tabular-nums">{week} of {GRAMMAR_SESSIONS}</dd></div>
          <div><dt className="text-sm text-soft">Topics finished</dt><dd className="text-2xl font-bold tabular-nums">{finished}{solid.size > 0 && <span className="text-base font-normal text-soft"> + {solid.size} known</span>}</dd></div>
          <div><dt className="text-sm text-soft">Right first time</dt><dd className="text-2xl font-bold">{pct({ right: first.filter((l) => l.result !== "wrong").length, all: first.length })}</dd></div>
        </dl>
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Vocabulary minutes a day, last 14 days</h2>
        <p className="mt-1 text-soft">
          {studied.length ? `${average.toFixed(1)} minutes on days you studied. The plan is about ${PLAN_MINUTES}.` : `The plan is about ${PLAN_MINUTES} minutes a day.`}
        </p>
        <div className="relative mt-5 flex h-32 items-end gap-1.5 border-b border-line">
          <div className="absolute inset-x-0 border-t border-dashed border-soft" style={{ bottom: `${(PLAN_MINUTES / top) * 100}%` }} aria-hidden />
          {s.last14.map((d) => (
            <div key={d.key} className="flex h-full flex-1 items-end" title={`${d.key}: ${d.minutes.toFixed(1)} min`}>
              <div className="w-full rounded-t bg-enamel" style={{ height: `${(d.minutes / top) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-sm text-soft"><span>2 weeks ago</span><span>Today</span></div>
      </Card>
    </div>
  );
}
