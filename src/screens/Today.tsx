"use client";

import type { Go } from "@/components/App";
import { Button, Card, whenDue } from "@/components/ui";
import { getStore, useApp } from "@/lib/app";
import { diagnosticStatus, duePatterns, nextStep } from "@/lib/grammar";
import { queueStatus, REVIEW_LIMIT, stats } from "@/lib/session";
import { useFrenchVoices } from "@/lib/speech";
import { isKnown } from "@/lib/srs";
import { useNow } from "@/lib/useNow";
import { WORDS } from "@/lib/words";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function Today({ go }: { go: Go }) {
  const app = useApp();
  const now = useNow();
  const voices = useFrenchVoices();
  const q = queueStatus({ words: WORDS, cards: app.cards, flags: app.flags, settings: app.settings, now });
  const s = stats([...app.logs, ...app.grammar], now);
  const lesson = nextStep(app.grammar);
  const rulesDue = duePatterns(app.patterns, now).length;
  const checking = !diagnosticStatus(app.grammar).done && !app.grammar.some((l) => l.mode === "learn");
  const known = [...app.cards.values()].filter(isKnown).length;
  const total = q.due.length + q.newLeft;
  const size = Math.min(total, app.settings.session_size);
  const next = [...app.cards.values()]
    .filter((c) => (app.flags.get(c.wordId)?.status ?? "active") === "active")
    .map((c) => c.dueAt)
    .sort((a, b) => a.getTime() - b.getTime())[0];

  return (
    <div className="space-y-4">
      <SyncLine />
      <div className="plaque px-6 py-8">
        {total > 0 ? (
          <>
            <h1 className="text-3xl font-bold leading-tight md:text-4xl">
              {q.due.length > 0 ? `${plural(q.due.length, "word")} to review` : `${plural(q.newLeft, "new word")} for today`}
            </h1>
            <p className="mt-2 text-white/85">
              {q.due.length > 0 && q.newLeft > 0 && `Then ${plural(q.newLeft, "new word")}.`}
              {q.paused && `New words are paused until fewer than ${REVIEW_LIMIT} reviews are waiting.`}
            </p>
            <button onClick={() => go({ study: true })} className="mt-6 w-full rounded-lg bg-white py-4 text-lg font-bold text-enamel md:w-auto md:px-10">
              Study {plural(size, "word")}
            </button>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-bold leading-tight md:text-4xl">Done for now</h1>
            <p className="mt-2 text-white/85">{next ? `Your next review is ${whenDue(next, now)}.` : "There are no words to study."}</p>
            {q.fresh.length > 0 && (
              <button onClick={() => go({ study: true, extraNew: 5 })} className="mt-6 rounded-lg border-2 border-white px-5 py-3 font-bold">
                Learn {Math.min(5, q.fresh.length)} more words
              </button>
            )}
          </>
        )}
      </div>

      {!app.settings.placement && (
        <Card>
          <h2 className="text-lg font-bold">Check your level first</h2>
          <p className="mt-1 text-soft">Say which of 64 words you know. It takes about 5 minutes, and words you&apos;re likely to know move to the end.</p>
          <Button tone="plain" className="mt-4" onClick={() => go("placement")}>Start the check</Button>
        </Card>
      )}

      {(lesson || rulesDue > 0) && (
        <Card className="flex flex-wrap items-center gap-4">
          <div className="min-w-48 flex-1">
            <h2 className="text-lg font-bold">Grammar</h2>
            <p className="mt-1 text-soft">
              {checking ? "Start with a 10-minute check, best done on the laptop." : lesson ? `Next: ${lesson.topic.title}.` : ""}
              {rulesDue > 0 && ` ${plural(rulesDue, "rule")} to review.`}
            </p>
          </div>
          <Button tone="plain" onClick={() => go("grammar")}>Open grammar</Button>
        </Card>
      )}

      {voices.length === 0 && (
        <Card>
          <h2 className="text-lg font-bold">No French voice found</h2>
          <p className="mt-1 text-soft">Listening exercises are off on this device. Add a French voice in your phone or laptop&apos;s text-to-speech settings, then reopen the app.</p>
        </Card>
      )}

      <dl className="grid grid-cols-3 gap-3 text-center">
        {[
          [String(s.streak), s.streak === 1 ? "day in a row" : "days in a row"],
          [`${Math.round(s.today.ms / 60_000)} min`, "studied today"],
          [String(known), known === 1 ? "word known" : "words known"],
        ].map(([v, label]) => (
          <div key={label} className="flex flex-col-reverse rounded-xl border border-line bg-card px-2 py-4">
            <dt className="text-sm text-soft">{label}</dt>
            <dd className="text-2xl font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function SyncLine() {
  const { sync, pending } = useApp();
  const waiting = pending > 0 ? ` ${plural(pending, "change")} waiting to sync.` : "";
  if (sync === "idle" || sync === "syncing") return null;
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-3 rounded-lg bg-tint px-4 py-2 text-sm">
      {sync === "offline" && <span>You&apos;re offline. Keep studying: everything is saved on this device.{waiting}</span>}
      {sync === "error" && (
        <>
          <span>Couldn&apos;t reach the server. Your answers are safe on this device.{waiting}</span>
          <button className="font-bold text-enamel underline" onClick={() => void getStore().sync()}>Try again</button>
        </>
      )}
      {sync === "signed-out" && (
        <>
          <span>You&apos;ve been signed out.{waiting}</span>
          <a className="font-bold text-enamel underline" href="/login">Sign in to sync</a>
        </>
      )}
    </p>
  );
}
