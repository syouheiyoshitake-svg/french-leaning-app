import { beforeEach, describe, expect, it, vi } from "vitest";
import bank from "@/data/assessment.json";
import sounds from "@/data/sounds.json";
import { checkItems, HALF, LEVELS, nextCheckDate, secondLevel, shownLevels, SKILLS, skillResult, vocabularyForm, weakestSkill } from "./assessment";
import { assessmentHeader, azureUrl, readScores, wavSeconds } from "./azure";
import { CLIPS, listeningLevel, nextClip } from "./clips";
import { encodeWav } from "./record";
import { queueStatus } from "./session";
import { CONTRASTS, PHRASES, phrasesToSay, soundItems, TEST_WORDS, testResult, weakContrasts, weakestSound, weakSounds } from "./sounds";
import { DEFAULT_SETTINGS, type AppEvent, type AssessmentData, type CheckLevel, type EventData, type EventKind, type Flag } from "./types";
import { ALL_WORDS, CLIP_WORDS, getWord, WORDS } from "./words";

let clock = Date.parse("2026-01-05T10:00:00Z");
const event = <K extends EventKind>(kind: K, data: EventData<K>): AppEvent =>
  ({ id: crypto.randomUUID(), kind, data, device: "laptop", reviewed_at: new Date((clock += 60_000)).toISOString() }) as AppEvent;

describe("sounds", () => {
  const answer = (group: string, correct: boolean) => event("sound", { item: `${group}:x`, group, response: "", correct, attempt: 1, ms: 1, session: "s" });
  it("asks 16 answerable questions, never one contrast more than 3 times", () => {
    for (let k = 0; k < 50; k++) {
      const items = soundItems([]);
      expect(items).toHaveLength(16);
      expect(new Set(items.map((i) => i.id)).size).toBe(16);
      for (const i of items) {
        const texts = i.options.map((o) => o.text);
        expect(texts, i.id).toContain(i.answer);
        expect(new Set(texts).size, i.id).toBe(texts.length);
      }
      for (const c of CONTRASTS) expect(items.filter((i) => i.group === c.id).length).toBeLessThanOrEqual(3);
    }
    expect(new Set([...sounds.spelling, ...sounds.connected].map((x) => x.id)).size).toBe(sounds.spelling.length + sounds.connected.length);
  });
  it("brings back what is mixed up", () => {
    const events = CONTRASTS.flatMap((c) => Array.from({ length: 10 }, (_, k) => answer(c.id, c.id !== "y-u" || k < 3)));
    expect(weakContrasts(events).map((c) => c.id)).toEqual(["y-u"]);
    expect(weakSounds(events)).toEqual(["y", "u"]);
    let count = 0;
    for (let k = 0; k < 40; k++) count += soundItems(events).filter((i) => i.group === "y-u").length;
    expect(count / 40).toBeGreaterThan(2);
    const improved = [...events, ...Array.from({ length: 20 }, () => answer("y-u", true))];
    expect(weakContrasts(improved)).toEqual([]);
  });
  it("offers 5 phrases, and new ones next time", () => {
    const first = phrasesToSay([]);
    const said = first.map((p) => event("speech", { text: p.text, variant: "practice", accuracy: 90, fluency: 90, completeness: 100, words: [], seconds: 2 }));
    expect(phrasesToSay(said).filter((p) => first.includes(p))).toHaveLength(0);
  });
  it("gives a tip only when the sounds line up", () => {
    const rue = [{ w: "rue", sounds: ["ʁ", "y"] }];
    expect(weakestSound([{ w: "rue", s: 60, e: "None", p: [90, 30] }], rue)).toMatchObject({ sound: "y", word: "rue" });
    expect(weakestSound([{ w: "rue", s: 60, e: "None", p: [90, 30, 20] }], rue)).toBeNull();
    expect(weakestSound([{ w: "euh", s: 0, e: "Insertion", p: [1, 1] }, { w: "rue", s: 60, e: "None", p: [30, 90] }], rue)).toMatchObject({ sound: "ʁ" });
    for (const p of PHRASES) expect(p.words.flatMap((w) => w.sounds), p.text).toContain(p.focus);
  });
  it("judges whether scores catch deliberate mistakes", () => {
    const say = (variant: "right" | "wrong", accuracy: number) => TEST_WORDS.map((t) => event("speech", { text: t.word, variant, accuracy, fluency: 0, completeness: 0, words: [{ w: t.word, s: accuracy, e: "None", p: t.sounds.map(() => 50) }], seconds: 1 }));
    expect(testResult([...say("right", 90), ...say("wrong", 40)])).toMatchObject({ done: true, reliable: true, tipsReliable: true, caught: 20 });
    expect(testResult([...say("right", 90), ...say("wrong", 88)])).toMatchObject({ done: true, reliable: false });
    expect(testResult(say("right", 90)).done).toBe(false);
  });
});

describe("Azure", () => {
  it("builds the address from a region or an endpoint, and refuses other sites", () => {
    const regional = "https://canadacentral.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=fr-FR&format=detailed";
    expect(azureUrl("canadacentral", "fr-FR")).toBe(regional);
    expect(azureUrl("https://canadacentral.api.cognitive.microsoft.com/", "fr-FR")).toBe(regional);
    expect(azureUrl("https://my-speech.cognitiveservices.azure.com/", "fr-FR")).toBe("https://my-speech.cognitiveservices.azure.com/stt/speech/recognition/conversation/cognitiveservices/v1?language=fr-FR&format=detailed");
    expect(() => azureUrl("https://example.com", "fr-FR")).toThrow();
    expect(JSON.parse(Buffer.from(assessmentHeader("Où êtes-vous ?"), "base64").toString("utf8")).ReferenceText).toBe("Où êtes-vous ?");
  });
  it("measures recordings itself", async () => {
    const wav = new Uint8Array(await encodeWav(new Float32Array(32000)).arrayBuffer());
    expect(wavSeconds(wav)).toBe(2);
    expect(wavSeconds(new Uint8Array(1000))).toBeNull();
  });
  it("reads scores in both layouts", () => {
    const word = (x: object) => ({ RecognitionStatus: "Success", NBest: [x] });
    const flat = readScores(word({ AccuracyScore: 81.4, FluencyScore: 90, CompletenessScore: 100, Words: [{ Word: "rue", AccuracyScore: 81.4, ErrorType: "None", Phonemes: [{ AccuracyScore: 95 }, { AccuracyScore: 60 }] }] }));
    const s = (n: number) => ({ PronunciationAssessment: { AccuracyScore: n, FluencyScore: 90, CompletenessScore: 100, ErrorType: "None" } });
    const nested = readScores(word({ ...s(81.4), Words: [{ Word: "rue", ...s(81.4), Phonemes: [s(95), s(60)] }] }));
    expect(flat).toEqual({ accuracy: 81, fluency: 90, completeness: 100, words: [{ w: "rue", s: 81, e: "None", p: [95, 60] }] });
    expect(nested).toEqual(flat);
    expect(readScores({ RecognitionStatus: "NoMatch" })).toBeNull();
  });
});

const rpc = vi.fn();
const claims = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServer: async () => ({ auth: { getClaims: claims }, rpc }) }));

describe("scoring server", () => {
  const post = async (seconds: number, text = "Tu as vu la rue ?") => {
    const { POST } = await import("@/app/api/speech/route");
    const form = new FormData();
    form.set("audio", encodeWav(new Float32Array(Math.round(seconds * 16000))), "a.wav");
    form.set("text", text);
    return POST(new Request("http://x/api/speech", { method: "POST", body: form }));
  };
  const azure = vi.fn();
  beforeEach(() => {
    vi.stubEnv("ALLOWED_EMAILS", "me@gmail.com");
    vi.stubEnv("AZURE_SPEECH_KEY", "k");
    vi.stubEnv("AZURE_SPEECH_ENDPOINT", "canadacentral");
    vi.stubGlobal("fetch", azure);
    azure.mockReset().mockResolvedValue(Response.json({ RecognitionStatus: "Success", NBest: [{ AccuracyScore: 80, Words: [] }] }));
    rpc.mockReset().mockResolvedValue({ data: { ok: true, day: 2, month: 2 }, error: null });
    claims.mockReset().mockResolvedValue({ data: { claims: { email: "me@gmail.com" } } });
  });
  it("counts the seconds, then scores", async () => {
    const res = await post(2.04);
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("reserve_speech", { p_seconds: 2.1 });
    expect((await res.json()).scores.accuracy).toBe(80);
  });
  it("never reaches Azure over the limit, without a counter, signed out, or with a long recording", async () => {
    rpc.mockResolvedValue({ data: { ok: false, reason: "month" }, error: null });
    expect((await post(2)).status).toBe(429);
    rpc.mockResolvedValue({ data: null, error: { message: "no function" } });
    expect((await post(2)).status).toBe(503);
    expect((await post(17)).status).toBe(413);
    claims.mockResolvedValue({ data: { claims: { email: "someone@else.com" } } });
    expect((await post(2)).status).toBe(401);
    claims.mockResolvedValue({ data: null });
    expect((await post(2)).status).toBe(401);
    expect(azure).not.toHaveBeenCalled();
  });
});

describe("listening", () => {
  const heard = (id: string, first: number) => event("clip", { clip: id, first, questions: 3, catches: 2, replays: 0, exam: false, ms: 1 });
  const a2 = CLIPS.filter((c) => c.level === "A2");
  const b1 = CLIPS.filter((c) => c.level === "B1");
  it("links every word to a real entry in the right place", () => {
    expect(CLIPS).toHaveLength(20);
    for (const c of CLIPS) {
      for (const id of c.words) expect(getWord(id), id).toBeTruthy();
      for (const l of c.lines) for (const [from, to, id] of l.links) { expect(getWord(id), id).toBeTruthy(); expect(l.fr.slice(from, to)).toMatch(/^[\p{L}-]+$/u); }
      for (const q of [...c.questions, ...c.catches]) expect(new Set([q.answer, ...q.wrong]).size).toBe(q.wrong.length + 1);
    }
    for (const w of CLIP_WORDS) expect(w.example, w.id).toContain(w.target);
    expect(new Set(ALL_WORDS.map((w) => w.id)).size).toBe(ALL_WORDS.length);
  });
  it("moves up at 80% over 10 clips, and back while B1 is too hard", () => {
    const good = a2.slice(0, 10).map((c) => heard(c.id, 3));
    expect(listeningLevel(good.slice(0, 9))).toBe("A2");
    expect(listeningLevel(good)).toBe("B1");
    expect(listeningLevel(a2.slice(0, 10).map((c) => heard(c.id, 2)))).toBe("A2");
    expect(listeningLevel([...good, ...b1.slice(0, 5).map((c) => heard(c.id, 1))])).toBe("A2");
  });
  it("plays every clip once before repeating, with every fourth B1 clip in exam style", () => {
    const events: AppEvent[] = [];
    const exams: boolean[] = [];
    for (let i = 0; i < 18; i++) {
      const n = nextClip(events);
      expect(n.fresh).toBe(true);
      if (n.clip.level === "B1") exams.push(n.exam);
      events.push(heard(n.clip.id, 3));
    }
    expect(exams).toEqual([false, false, false, true, false, false, false, true]);
    expect(nextClip(events)).toMatchObject({ fresh: false, clip: { id: b1[0].id } });
  });
  it("studies clip words only once added, and then first", () => {
    const base = { words: ALL_WORDS, cards: new Map(), settings: DEFAULT_SETTINGS, now: new Date(clock) };
    expect(queueStatus({ ...base, flags: new Map() }).fresh).toHaveLength(WORDS.length);
    const id = CLIP_WORDS[3].id;
    const flags = new Map<string, Flag>([[id, { word_id: id, status: "active", updated_at: "2026-01-01" }]]);
    expect(queueStatus({ ...base, flags }).fresh[0]).toBe(id);
  });
});

describe("level check", () => {
  const half = (level: CheckLevel, right: number, all = 6) => ({ level, right, all });
  const check = (g: CheckLevel, over: Partial<AssessmentData> = {}) =>
    event("assessment", { grammar: { level: g, right: 6, all: 12 }, listening: { level: "A2", right: 5, all: 10 }, reading: { level: "B1", right: 5, all: 6 }, words: 1500, falseAlarms: 0, form: 0, items: [], ms: 1, ...over });
  it("works out a level from two halves", () => {
    expect(secondLevel("A2", true)).toBe("B1");
    expect(secondLevel("A2", false)).toBe("A2");
    expect(secondLevel("B2", true)).toBe("B2");
    expect(skillResult(half("A2", 6), half("B1", 5)).level).toBe("B1");
    expect(skillResult(half("A2", 6), half("B1", 2)).level).toBe("A2");
    expect(skillResult(half("A2", 4), half("A2", 5)).level).toBe("A2");
    expect(skillResult(half("A2", 1), half("A2", 2))).toEqual({ level: "A1", right: 3, all: 12 });
    expect(skillResult(half("B1", 1), half("A2", 6)).level).toBe("A2");
    expect(skillResult(half("B1", 1), half("A2", 1)).level).toBe("A1");
    expect(skillResult(half("B2", 6), half("B2", 6)).level).toBe("B2");
  });
  it("changes the level shown only after two checks agree", () => {
    expect(shownLevels([check("A2"), check("B1")]).grammar).toBe("A2");
    expect(shownLevels([check("A2"), check("B1"), check("B1")]).grammar).toBe("B1");
    expect(shownLevels([check("A2"), check("B1"), check("A2")]).grammar).toBe("A2");
    expect(shownLevels([])).toEqual({});
    expect(weakestSkill([check("B1")])).toBe("listening");
  });
  it("has enough questions for two checks with none repeated", () => {
    expect(bank.items).toHaveLength(84);
    for (const skill of SKILLS)
      for (const level of LEVELS.slice(1)) {
        const one = checkItems(skill, level, [], []).map((i) => i.id);
        expect(one).toHaveLength(HALF[skill]);
        const two = checkItems(skill, level, [check("A2", { items: one })], []).map((i) => i.id);
        expect(two.filter((id) => one.includes(id))).toHaveLength(0);
        expect(checkItems(skill, level, [], one)).toHaveLength(HALF[skill]);
      }
    expect(vocabularyForm([]).items).toHaveLength(40);
    expect(vocabularyForm([check("A2")]).form).toBe(1);
  });
  it("opens again after 8 weeks", () => {
    const e = check("A2");
    expect(nextCheckDate([e])!.getTime() - Date.parse(e.reviewed_at)).toBe(56 * 86_400_000);
    expect(nextCheckDate([])).toBeNull();
  });
});
