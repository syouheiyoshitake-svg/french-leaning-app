"use client";

import { useEffect } from "react";

type Option = { text: string; note?: string; onPlay?: () => void };

/** Answer buttons, also reachable with the number keys. After answering, options can be played to compare. */
export function Choices({ options, answer, given, onPick, french = false }: { options: Option[]; answer: string; given: string | null; onPick: (text: string) => void; french?: boolean }) {
  useEffect(() => {
    if (given !== null) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && n >= 1 && n <= options.length) onPick(options[n - 1].text);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [given, options, onPick]);

  return (
    <ul className="mt-4 grid gap-2 md:grid-cols-2">
      {options.map((o, i) => {
        const right = given !== null && o.text === answer;
        const wrong = given !== null && o.text === given && !right;
        const playable = given !== null && o.onPlay;
        return (
          <li key={o.text}>
            <button
              disabled={given !== null && !playable}
              onClick={() => (playable ? o.onPlay!() : onPick(o.text))}
              className={`flex h-full w-full items-center gap-3 rounded-lg border-2 px-4 py-3.5 text-left text-lg ${right ? "border-good bg-good-tint" : wrong ? "border-bad bg-bad-tint" : given !== null ? "border-line bg-card" : "border-line bg-card hover:border-enamel"}`}
            >
              <span aria-hidden className="hidden w-4 text-sm text-soft md:block">{i + 1}</span>
              <span lang={french ? "fr" : undefined} className="option flex-1">{o.text}</span>
              {given !== null && o.note && <span className="font-ipa text-soft">/{o.note}/</span>}
              {playable && <span className="text-sm font-semibold text-enamel">Play</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function SessionHeader({ label, done, total, onExit }: { label: string; done: number; total: number; onExit: () => void }) {
  return (
    <header className="safe-top flex items-center gap-4 pb-4">
      <button onClick={onExit} className="rounded-lg py-2 pr-2 font-semibold text-soft">Stop</button>
      <div role="progressbar" aria-label={label} aria-valuenow={done} aria-valuemax={total} className="h-2 flex-1 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-edge transition-[width]" style={{ width: `${(done / Math.max(total, 1)) * 100}%` }} />
      </div>
      <span className="tabular-nums text-soft">{Math.min(done + 1, total)} / {total}</span>
    </header>
  );
}

/** The bar at the bottom after an answer. Enter also moves on. */
export function NextBar({ message, good, label = "Next", onNext }: { message: string; good: boolean; label?: string; onNext: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      e.preventDefault();
      onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext]);
  return (
    <div className="safe-bottom rise fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card pt-3">
      <div className="mx-auto max-w-2xl px-4">
        <p role="status" className={`mb-2 font-bold ${good ? "text-good" : "text-bad"}`}>{message}</p>
        <button onClick={onNext} className="w-full rounded-lg bg-enamel px-5 py-3 font-bold text-white">{label}</button>
      </div>
    </div>
  );
}
