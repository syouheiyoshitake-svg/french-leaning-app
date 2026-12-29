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
