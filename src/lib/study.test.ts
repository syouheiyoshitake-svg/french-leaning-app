import { beforeAll, describe, expect, it } from "vitest";
import { isAllowedEmail } from "./allowed";
import { isProbablyKnown, placementItems, scorePlacement } from "./placement";
import { advance, pickExercise, progress, queueStatus, skipKnown, startSession, stats } from "./session";
import { getScheduler, replayAll, replayWord, type CardState, type Scheduler } from "./srs";
import { DEFAULT_SETTINGS, type Flag, type LogEntry } from "./types";
import { WORDS } from "./words";

let scheduler: Scheduler;
beforeAll(async () => void (scheduler = await getScheduler()));

let n = 0;
const log = (word_id: string, at: string, over: Partial<LogEntry> = {}): LogEntry => ({
  id: `id-${String(n++).padStart(5, "0")}`, word_id, session_id: "s", exercise: "read", attempt: 1, selected: word_id,
  is_correct: true, rating: 3, response_ms: 4000, device: "phone", reviewed_at: at, ...over,
});
const at = (s: string) => new Date(s);
const base = { words: WORDS, flags: new Map<string, Flag>(), settings: DEFAULT_SETTINGS };
const T0 = "2026-01-05T10:00:00";

describe("schedule", () => {
  it("is the same whatever order the answers arrive in", () => {
    const logs = [log("a", "2026-01-01T10:00:00Z"), log("a", "2026-01-01T11:00:00Z", { exercise: "listen" }), log("a", "2026-01-13T11:00:00Z", { rating: 1, is_correct: false })];
    const a = replayWord(scheduler, logs)!;
    const b = replayWord(scheduler, [logs[2], logs[0], logs[1]])!;
    expect(b.dueAt).toEqual(a.dueAt);
    expect(a.passedListening && a.passedReading).toBe(true);
  });
  it("ignores repeat tries within a session", () => {
    const first = log("a", T0, { rating: 1, is_correct: false });
    const again = log("a", "2026-01-05T10:01:00", { attempt: 2, rating: null });
    expect(replayWord(scheduler, [first, again])!.dueAt).toEqual(replayWord(scheduler, [first])!.dueAt);
  });
});

describe("daily queue", () => {
  const cards = (logs: LogEntry[]) => replayAll(scheduler, logs);
  it("offers 6 new words, and none once 6 were started today", () => {
    expect(queueStatus({ ...base, cards: new Map(), now: at(T0) }).newLeft).toBe(6);
    const done = cards(WORDS.slice(0, 6).map((w) => log(w.id, "2026-01-05T09:55:00")));
    expect(queueStatus({ ...base, cards: done, now: at(T0) }).newLeft).toBe(0);
  });
  it("puts due reviews before new words", () => {
    const s = startSession({ ...base, id: "x", canListen: true, now: at(T0), cards: cards([log(WORDS[9].id, "2026-01-01T10:00:00")]) });
    expect(s.queue[0]).toMatchObject({ wordId: WORDS[9].id, exercise: "listen", isNew: false });
    expect(s.queue).toHaveLength(7);
  });
  it("pauses new words while over 100 reviews wait", () => {
    const q = queueStatus({ ...base, now: at(T0), cards: cards(WORDS.slice(0, 101).map((w) => log(w.id, "2026-01-01T10:00:00"))) });
    expect(q).toMatchObject({ paused: true, newLeft: 0 });
  });
  it("leaves out skipped words", () => {
    const flags = new Map([[WORDS[0].id, { word_id: WORDS[0].id, status: "known", updated_at: T0 } as Flag]]);
    expect(queueStatus({ ...base, flags, cards: new Map(), now: at(T0) }).fresh).not.toContain(WORDS[0].id);
  });
});

describe("session", () => {
  const start = () => startSession({ ...base, id: "x", canListen: true, cards: new Map(), now: at(T0) });
  it("repeats a missed word until it is right", () => {
    let s = advance(start(), false);
    expect(s.queue.at(-1)).toMatchObject({ wordId: s.queue[0].wordId, attempt: 2 });
    while (s.position < s.queue.length) s = advance(s, true);
    expect(progress(s)).toEqual({ done: 6, total: 6 });
    expect(Object.values(s.first).filter(Boolean)).toHaveLength(5);
  });
  it("replaces a word the person already knows", () => {
    const s = start();
    const t = skipKnown(s);
    expect(t.queue).toHaveLength(6);
    expect(t.queue[0].wordId).toBe(s.reserve[0]);
  });
  it("asks by ear until that is passed, unless there is no voice", () => {
    const c = { passedReading: true, passedListening: false, reviews: 1 } as CardState;
    expect(pickExercise(undefined, true)).toBe("read");
    expect(pickExercise(c, true)).toBe("listen");
    expect(pickExercise(c, false)).not.toBe("listen");
  });
});

describe("placement", () => {
  const answer = (yes: (band: number | null) => boolean) => scorePlacement(placementItems().map((item) => ({ item, yes: yes(item.band) })), at(T0));
  it("scores knowing the first two bands as 2,000 words", () => {
    const p = answer((b) => b !== null && b < 2);
    expect(p.estimate).toBe(2000);
    expect(isProbablyKnown(1500, p)).toBe(true);
    expect(isProbablyKnown(2500, p)).toBe(false);
  });
  it("gives nothing for saying yes to everything", () => expect(answer(() => true).estimate).toBe(0));
});

it("counts streaks and caps long pauses", () => {
  const s = stats([log("a", "2026-01-03T10:00:00"), log("a", "2026-01-04T10:00:00", { response_ms: 9_000_000 })], at(T0));
  expect(s.streak).toBe(2);
  expect(s.last14.at(-2)!.minutes).toBe(1);
});

it("lets in only listed addresses, and nobody when the list is empty", () => {
  expect(isAllowedEmail("Me@Gmail.com", "x@y.z, me@gmail.com")).toBe(true);
  expect(isAllowedEmail("other@gmail.com", "me@gmail.com")).toBe(false);
  expect(isAllowedEmail("me@gmail.com", "")).toBe(false);
});
