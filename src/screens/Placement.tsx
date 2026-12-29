"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { getStore } from "@/lib/app";
import { isUnreliable, placementItems, scorePlacement } from "@/lib/placement";
import type { Placement as Result } from "@/lib/types";

export default function Placement({ onDone }: { onDone: () => void }) {
  const [items] = useState(() => placementItems());
  const [answers, setAnswers] = useState<boolean[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  if (result) {
    const unreliable = isUnreliable(result);
    return (
      <main className="safe-top mx-auto max-w-lg space-y-4 px-4 pb-12">
        <div className="plaque px-6 py-8 text-center">
          <h1 className="text-3xl font-bold">You know about {result.estimate.toLocaleString("en")} words</h1>
          <p className="mt-2 text-white/85">Out of the 6,000 most common in spoken French.</p>
        </div>
        <Card>
          <ul className="space-y-2">
            {result.bands.map((b, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className="w-32 text-sm tabular-nums text-soft">{(i * 1000 + 1).toLocaleString("en")}–{((i + 1) * 1000).toLocaleString("en")}</span>
                <span className="h-3 flex-1 overflow-hidden rounded-full bg-line"><span className="block h-full bg-edge" style={{ width: `${b * 100}%` }} /></span>
                <span className="w-12 text-right tabular-nums">{Math.round(b * 100)}%</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-soft">
            {unreliable
              ? "You said yes to several invented words, so this estimate isn't reliable. Take it again from Settings, and say no when unsure."
              : "This is a rough estimate from 48 words, corrected for the invented ones you said yes to."}
          </p>
        </Card>
        <Button className="w-full" onClick={onDone}>Go to today&apos;s words</Button>
      </main>
    );
  }

  if (!answers) {
    return (
      <main className="safe-top mx-auto max-w-lg space-y-4 px-4 pb-12">
        <h1 className="pt-4 text-3xl font-bold">Which words do you know?</h1>
        <p>You&apos;ll see 64 words. Say yes only if you could give the meaning right now.</p>
        <p>Some words are invented, to check for guessing. If you&apos;re not sure, say no.</p>
        <Button className="w-full" onClick={() => setAnswers([])}>Start</Button>
        <button className="w-full py-2 font-semibold text-soft" onClick={onDone}>Not now</button>
      </main>
    );
  }

  const i = answers.length;
  async function reply(yes: boolean) {
    const all = [...answers!, yes];
    if (all.length < items.length) return setAnswers(all);
    const r = scorePlacement(items.map((item, n) => ({ item, yes: all[n] })), new Date());
    await getStore().saveSettings({ placement: r });
    setResult(r);
  }
  return (
    <main className="safe-top mx-auto flex min-h-dvh max-w-lg flex-col px-4 pb-8">
      <div className="flex items-center justify-between py-2 text-soft">
        <button className="font-semibold" onClick={onDone}>Stop</button>
        <span className="tabular-nums">{i + 1} / {items.length}</span>
      </div>
      <div className="flex flex-1 flex-col justify-center gap-6">
        <p lang="fr" className="plaque px-4 py-14 text-center text-4xl font-bold">{items[i].text}</p>
        <div className="grid grid-cols-2 gap-3">
          <Button tone="plain" className="py-5" onClick={() => void reply(false)}>No</Button>
          <Button className="py-5" onClick={() => void reply(true)}>Yes, I know it</Button>
        </div>
        {i > 0 && <button className="font-semibold text-soft" onClick={() => setAnswers(answers.slice(0, -1))}>Go back one</button>}
      </div>
    </main>
  );
}
