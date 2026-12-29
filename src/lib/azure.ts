import type { WordScore } from "./types";

export { MAX_SECONDS } from "./azure-limits";

/** Accepts the resource's endpoint address, or just its region, such as canadacentral. */
export function azureUrl(endpointOrRegion: string, locale: string): string {
  const v = endpointOrRegion.trim().replace(/\/+$/, "");
  const query = `?language=${encodeURIComponent(locale)}&format=detailed`;
  if (/^[a-z0-9]+$/i.test(v)) return `https://${v}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1${query}`;
  const { origin, hostname } = new URL(v);
  if (!/\.(microsoft|azure)\.com$/.test(hostname)) throw new Error("AZURE_SPEECH_ENDPOINT isn't an Azure address");
  // Regional addresses look like canadacentral.api.cognitive.microsoft.com
  const region = hostname.match(/^([a-z0-9]+)\.(?:api\.cognitive|stt\.speech)\.microsoft\.com$/)?.[1];
  return region ? azureUrl(region, locale) : `${origin}/stt/speech/recognition/conversation/cognitiveservices/v1${query}`;
}

export function assessmentHeader(text: string): string {
  return Buffer.from(
    JSON.stringify({ ReferenceText: text, GradingSystem: "HundredMark", Granularity: "Phoneme", Dimension: "Comprehensive", EnableMiscue: "True" }),
    "utf8",
  ).toString("base64");
}

/** Length of a 16 kHz, 16-bit, mono WAV file, or null if it is anything else. */
export function wavSeconds(bytes: Uint8Array): number | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (bytes.length < 45 || tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(12) !== "fmt " || tag(36) !== "data") return null;
  if (v.getUint16(20, true) !== 1 || v.getUint16(22, true) !== 1 || v.getUint32(24, true) !== 16000 || v.getUint16(34, true) !== 16) return null;
  return (bytes.length - 44) / 32000; // counted from the file itself, not from what its header says
}

type Scores = { AccuracyScore?: number; FluencyScore?: number; CompletenessScore?: number; ErrorType?: string };
type Scored = Scores & { PronunciationAssessment?: Scores };
type Reply = { RecognitionStatus?: string; NBest?: (Scored & { Words?: (Scored & { Word: string; Phonemes?: Scored[] })[] })[] };

export type SpeechScores = { accuracy: number; fluency: number; completeness: number; words: WordScore[] };

/** Reads Azure's answer. Scores sit beside the word or inside PronunciationAssessment, depending on the version. */
export function readScores(reply: Reply): SpeechScores | null {
  const best = reply.NBest?.[0];
  if (reply.RecognitionStatus !== "Success" || !best) return null;
  const of = (x: Scored): Scores => ({ ...x.PronunciationAssessment, ...x });
  const round = (n: number | undefined) => Math.round(n ?? 0);
  const total = of(best);
  if (total.AccuracyScore === undefined) return null;
  return {
    accuracy: round(total.AccuracyScore),
    fluency: round(total.FluencyScore),
    completeness: round(total.CompletenessScore),
    words: (best.Words ?? []).slice(0, 40).map((w) => ({
      w: w.Word.slice(0, 40),
      s: round(of(w).AccuracyScore),
      e: of(w).ErrorType ?? "None",
      p: (w.Phonemes ?? []).slice(0, 30).map((p) => round(of(p).AccuracyScore)),
    })),
  };
}
