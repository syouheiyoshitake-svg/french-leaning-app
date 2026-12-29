import { useSyncExternalStore } from "react";

/**
 * Uses the French voices built into the phone or laptop: free, and most work offline.
 * Recorded audio files can replace this later without changing the screens.
 */
const KEY = "voice";
let voices: SpeechSynthesisVoice[] = [];
const listeners = new Set<() => void>();
const supported = () => typeof window !== "undefined" && "speechSynthesis" in window;

function refresh() {
  const lang = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  const score = (v: SpeechSynthesisVoice) => (lang(v) === "fr-fr" ? 2 : 0) + (v.localService ? 1 : 0);
  voices = window.speechSynthesis
    .getVoices()
    .filter((v) => lang(v).startsWith("fr"))
    .sort((a, b) => score(b) - score(a));
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (listeners.size === 1 && supported()) {
    window.speechSynthesis.addEventListener("voiceschanged", refresh);
    refresh();
  }
  return () => void listeners.delete(fn);
}

const NONE: SpeechSynthesisVoice[] = [];
export const useFrenchVoices = () => useSyncExternalStore(subscribe, () => voices, () => NONE);

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function chosenVoice(): SpeechSynthesisVoice | undefined {
  return voices.find((v) => v.voiceURI === saved()) ?? voices[0];
}
export function chooseVoice(uri: string) {
  try {
    localStorage.setItem(KEY, uri);
  } catch {
    // Private browsing: the choice lasts until the page closes
  }
  voices = [...voices];
  listeners.forEach((fn) => fn());
}

export function speak(text: string, rate = 0.95) {
  const voice = supported() ? chosenVoice() : undefined;
  if (!voice) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  window.speechSynthesis.speak(u);
}

/** Two voices for a dialogue. With only one French voice, the pitch tells the speakers apart. */
function castFor(accent: "FR" | "QC") {
  const quebec = (v: SpeechSynthesisVoice) => /^fr[-_]ca/i.test(v.lang);
  const local = voices.filter((v) => (accent === "QC" ? quebec(v) : !quebec(v)));
  const pool = local.length ? local : voices;
  const main = pool.find((v) => v === chosenVoice()) ?? pool[0];
  const other = pool.find((v) => v !== main);
  return { F: { voice: main, pitch: other ? 1 : 1.1 }, M: { voice: other ?? main, pitch: other ? 0.95 : 0.75 } };
}
export const hasQuebecVoice = () => voices.some((v) => /^fr[-_]ca/i.test(v.lang));

type Line = { speaker: "F" | "M"; fr: string };
/** Reads a dialogue line by line. Returns a function that stops it. */
export function playLines(lines: Line[], opts: { accent: "FR" | "QC"; rate: number; onLine?: (i: number) => void; onEnd?: () => void }): () => void {
  let stopped = !supported() || voices.length === 0;
  if (stopped) return () => {};
  const cast = castFor(opts.accent);
  window.speechSynthesis.cancel();
  const say = (i: number) => {
    if (stopped) return;
    if (i >= lines.length) {
      stopped = true;
      opts.onEnd?.();
      return;
    }
    opts.onLine?.(i);
    const u = new SpeechSynthesisUtterance(lines[i].fr);
    const { voice, pitch } = cast[lines[i].speaker];
    u.voice = voice;
    u.lang = voice.lang;
    u.pitch = pitch;
    u.rate = opts.rate;
    let moved = false;
    const go = () => {
      if (moved) return;
      moved = true;
      clearTimeout(guard);
      setTimeout(() => say(i + 1), 250);
    };
    // Some browsers now and then forget to say that a line has ended
    const guard = setTimeout(go, 4000 + (lines[i].fr.length * 130) / opts.rate);
    u.onend = go;
    u.onerror = go;
    window.speechSynthesis.speak(u);
  };
  say(0);
  return () => {
    stopped = true;
    window.speechSynthesis.cancel();
  };
}

/** One word in a random French voice, so the ear learns the sound and not the speaker. */
export function speakVaried(text: string) {
  const local = voices.filter((v) => !/^fr[-_]ca/i.test(v.lang));
  const pool = local.length ? local : voices;
  if (!pool.length) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = pool[Math.floor(Math.random() * pool.length)];
  u.lang = u.voice.lang;
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}
