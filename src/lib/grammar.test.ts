import { beforeAll, describe, expect, it } from "vitest";
import { checkTyped, DIAGNOSTIC, diagnosticStatus, fillIn, LESSONS, lessonItems, nextStep, reviewItems, STEP_SIZE, topicOfPattern, topicProgress, TOPICS, type GrammarItem, type Step } from "./grammar";
import { getScheduler, replayPatterns, type Scheduler } from "./srs";
import type { GrammarLog, GrammarMode } from "./types";

let scheduler: Scheduler;
beforeAll(async () => void (scheduler = await getScheduler()));

let n = 0;
let clock = Date.parse("2026-01-05T10:00:00Z");
const log = (item: GrammarItem, mode: GrammarMode, focus: string | null, over: Partial<GrammarLog> = {}): GrammarLog => ({
  id: `g${String(n++).padStart(6, "0")}`, item_id: item.id, topic_id: mode === "diagnostic" ? item.pattern : topicOfPattern(item.pattern)!.id, pattern_id: item.pattern,
  focus_id: focus, session_id: `s-${mode}-${focus}`, mode, attempt: 1, response: item.answer, result: "right", response_ms: 5000, device: "laptop",
  reviewed_at: new Date((clock += 30_000)).toISOString(), ...over,
});

describe("grammar content", () => {
  const all = [...LESSONS.flatMap((t) => t.items), ...DIAGNOSTIC];
  it("has 10 lessons, 10 questions a pattern, and 3 diagnostic questions a topic", () => {
    expect(LESSONS).toHaveLength(10);
    for (const t of LESSONS) for (const p of t.patterns) expect(t.items.filter((i) => i.pattern === p.id), p.id).toHaveLength(10);
    for (const t of TOPICS) expect(DIAGNOSTIC.filter((i) => i.pattern === t.id), t.id).toHaveLength(3);
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
  });
  it("never lists the right answer among the wrong ones", () => {
    for (const i of all) {
      expect(new Set([i.answer, ...i.wrong]).size, i.id).toBe(i.wrong.length + 1);
      for (const w of i.wrong) if (i.kind === "type") expect(checkTyped(w, i.answer), `${i.id} ${w}`).toBe("wrong");
    }
  });
  it("joins l' to the next word", () => {
    expect(fillIn({ sentence: "Je ___ écoute.", answer: "l'" } as GrammarItem)).toBe("Je l'écoute.");
  });
});

it("marks typed answers", () => {
  expect(checkTyped("  Écrit ", "écrit")).toBe("right");
  expect(checkTyped("l’avons", "l'avons")).toBe("right");
  expect(checkTyped("l", "l'")).toBe("right");
  expect(checkTyped("etaient", "étaient")).toBe("almost");
  expect(checkTyped("recu", "reçu")).toBe("almost");
  expect(checkTyped("fermee", "fermée")).toBe("wrong"); // the é is what's being tested
  expect(checkTyped("mange", "mangé")).toBe("wrong");
  expect(checkTyped("avons mange", "avons mangé")).toBe("wrong");
  expect(checkTyped("buvait", "buvais")).toBe("wrong");
});

describe("plan", () => {
  const run = (logs: GrammarLog[], canListen = true) => {
    const { topic, step } = nextStep(logs)!;
    const items = lessonItems(topic, step, { logs, canListen, due: [] });
    return { topic, step, items, logs: [...logs, ...items.map((i) => log(i, step, topic.id))] };
  };
  it("goes learn, practise, mix, then the next topic, always with new questions", () => {
    let logs: GrammarLog[] = [];
    const steps: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = run(logs);
      steps.push(`${r.topic.id} ${r.step}`);
      expect(r.items).toHaveLength(STEP_SIZE[r.step]);
      const seen = new Set(logs.map((l) => l.item_id));
      expect(r.items.filter((x) => seen.has(x.id)), steps.at(-1)).toHaveLength(0);
      logs = r.logs;
    }
    expect(steps).toEqual(["articles learn", "articles practise", "articles mix", "negation learn", "negation practise", "negation mix"]);
    const mix = logs.filter((l) => l.mode === "mix" && l.focus_id === "negation");
    expect(mix.filter((l) => l.topic_id === "articles")).toHaveLength(8);
  });
  it("covers every pattern in the first questions", () => expect(new Set(run([]).items.map((i) => i.pattern)).size).toBe(4));
  it("continues a session that was stopped halfway", () => {
    const first = run(run([]).logs);
    const half = first.logs.slice(0, 4 + 5);
    expect(topicProgress(LESSONS[0], half)).toMatchObject({ next: "practise", answered: { practise: 5 } });
    expect(run(half).items).toHaveLength(7);
  });
  it("puts typing last, and works without a voice", () => {
    const { items } = run(run([], false).logs, false);
    expect(items).toHaveLength(12);
    expect(items.some((i) => i.kind === "listen")).toBe(false);
    const kinds = items.map((i) => i.kind === "type");
    expect(kinds.indexOf(true)).toBeGreaterThan(kinds.lastIndexOf(false));
  });
  it("skips topics the diagnostic found solid", () => {
    const logs = DIAGNOSTIC.map((i) => log(i, "diagnostic", null, { result: i.id === "dx-imparfait-02" ? "wrong" : "right" }));
    expect(diagnosticStatus(logs)).toMatchObject({ done: true });
    expect(diagnosticStatus(logs).solid.size).toBe(9);
    expect(nextStep(logs)!.topic.id).toBe("imparfait");
  });
  it("carries on with a topic already begun, even if others now come before it", () => {
    const pc = LESSONS.find((t) => t.id === "passe-compose")!;
    expect(nextStep([log(pc.items[0], "learn", pc.id)])).toMatchObject({ topic: { id: "passe-compose" }, step: "learn" });
  });
  it("finishes every lesson", () => {
    let logs: GrammarLog[] = [];
    for (let i = 0; i < 30; i++) logs = run(logs).logs;
    expect(nextStep(logs)).toBeNull();
  });
});

describe("reviews", () => {
  const items = LESSONS.find((t) => t.id === "passe-compose")!.items.filter((i) => i.pattern === "pc-etre");
  it("brings a missed rule back sooner, and ignores the diagnostic", () => {
    const at = "2026-01-05T10:00:00.000Z";
    const due = (result: "right" | "wrong") =>
      replayPatterns(scheduler, [log(items[0], "learn", "x", { reviewed_at: at }), log(items[1], "learn", "x", { reviewed_at: at, result })]).get("pc-etre")!;
    expect(due("wrong").dueAt.getTime()).toBeLessThan(due("right").dueAt.getTime());
    expect(due("right").reviews).toBe(1);
    expect(replayPatterns(scheduler, [log(DIAGNOSTIC[0], "diagnostic", null)]).size).toBe(0);
  });
  it("uses a sentence that hasn't been seen", () => {
    const logs = items.slice(0, 6).map((i) => log(i, "practise" as Step, "passe-compose"));
    const [q] = reviewItems({ logs, canListen: true, due: ["pc-etre"] });
    expect(items.slice(6)).toContain(q);
  });
});
