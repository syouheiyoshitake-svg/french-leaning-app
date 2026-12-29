import { NextResponse } from "next/server";
import { isAllowedEmail } from "@/lib/allowed";
import { assessmentHeader, azureUrl, MAX_SECONDS, readScores, wavSeconds } from "@/lib/azure";
import { createServer } from "@/lib/supabase/server";

export const maxDuration = 30;

const settings = () => ({ key: process.env.AZURE_SPEECH_KEY?.trim(), endpoint: process.env.AZURE_SPEECH_ENDPOINT?.trim() });
const fail = (error: string, status: number, extra = {}) => NextResponse.json({ error, ...extra }, { status });

async function signedIn() {
  const supabase = await createServer();
  const { data } = await supabase.auth.getClaims();
  return data && isAllowedEmail(data.claims.email) ? supabase : null;
}

/** Is scoring switched on, and how much has been used? */
export async function GET() {
  const supabase = await signedIn();
  if (!supabase) return fail("signed-out", 401);
  const { key, endpoint } = settings();
  if (!key || !endpoint) return NextResponse.json({ enabled: false });
  const { data, error } = await supabase.rpc("speech_totals");
  if (error) return NextResponse.json({ enabled: false, missing: true });
  return NextResponse.json({ enabled: true, usage: data });
}

/** Scores one recording. The seconds are counted before anything is sent to Azure. */
export async function POST(request: Request) {
  const supabase = await signedIn();
  if (!supabase) return fail("signed-out", 401);
  const { key, endpoint } = settings();
  if (!key || !endpoint) return fail("off", 503);

  if (Number(request.headers.get("content-length") ?? 0) > 700_000) return fail("too-long", 413);
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  const text = String(form?.get("text") ?? "").trim();
  if (!(audio instanceof Blob) || !text || text.length > 200 || audio.size > 600_000) return fail("bad-request", 400);
  const bytes = new Uint8Array(await audio.arrayBuffer());
  const seconds = wavSeconds(bytes);
  if (seconds === null) return fail("bad-request", 400);
  if (seconds > MAX_SECONDS + 0.5) return fail("too-long", 413);

  const { data: usage, error } = await supabase.rpc("reserve_speech", { p_seconds: Math.ceil(seconds * 10) / 10 });
  if (error) return fail("no-counter", 503); // No counting, no sending
  if (!usage.ok) return fail(usage.reason === "day" ? "day-limit" : "month-limit", 429, { usage });

  try {
    const res = await fetch(azureUrl(endpoint, "fr-FR"), {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000",
        "Pronunciation-Assessment": assessmentHeader(text),
        Accept: "application/json",
      },
      body: bytes,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.error("Azure Speech answered", res.status);
      return fail(res.status === 401 || res.status === 403 ? "bad-key" : res.status === 429 ? "azure-limit" : "azure", 502, { usage });
    }
    const scores = readScores(await res.json());
    return scores ? NextResponse.json({ scores, seconds, usage }) : fail("not-heard", 422, { usage });
  } catch (e) {
    console.error("Azure Speech failed", e instanceof Error ? e.message : e);
    return fail("azure", 502, { usage });
  }
}
