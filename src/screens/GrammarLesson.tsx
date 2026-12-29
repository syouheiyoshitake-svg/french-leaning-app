"use client";

import { useState } from "react";
import { Card, SpeakerIcon } from "@/components/ui";
import { speak } from "@/lib/speech";
import type { Topic } from "@/lib/grammar";

/** The reading part of a topic: a short text to notice the pattern in, then the rules. */
export function Lesson({ topic }: { topic: Topic }) {
  const [english, setEnglish] = useState(false);
  const text = topic.text ?? "";
  return (
    <article className="space-y-4">
      <h1 className="text-3xl font-bold leading-tight">{topic.title}</h1>
      <Card>
        <p className="text-soft">Read this first. What do the marked words have in common?</p>
        <p lang="fr" className="mt-3 text-xl leading-relaxed">
          {text.split("*").map((part, i) => (i % 2 ? <mark key={i} className="rounded bg-tint px-1 text-enamel">{part}</mark> : part))}
        </p>
        {english && <p className="mt-3 text-soft">{topic.textEn}</p>}
        <div className="mt-4 flex items-center gap-4">
          <button onClick={() => speak(text.replaceAll("*", ""))} aria-label="Play the text" className="rounded-full bg-tint p-3 text-enamel"><SpeakerIcon /></button>
          <button className="font-semibold text-enamel underline" onClick={() => setEnglish(!english)}>{english ? "Hide the English" : "Show the English"}</button>
        </div>
      </Card>
      {topic.points?.map((p) => (
        <section key={p.title} className="border-t border-line pt-4">
          <h2 className="text-xl font-bold">{p.title}</h2>
          <p className="mt-1 leading-relaxed">{p.body}</p>
          <ul className="mt-3 space-y-2">
            {p.examples.map((e) => (
              <li key={e.fr}><span lang="fr" className="font-bold text-enamel">{e.fr}</span> <span className="text-soft">{e.en}</span></li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
