"use client";

import type { Go } from "@/components/App";
import { Button, Card } from "@/components/ui";
import { getStore, signOut, useApp } from "@/lib/app";
import { chooseVoice, chosenVoice, speak, useFrenchVoices } from "@/lib/speech";

const field = "mt-1 w-full rounded-lg border border-line bg-card px-3 py-3 text-base";

export default function SettingsScreen({ go }: { go: Go }) {
  const { settings, pending, sync } = useApp();
  const voices = useFrenchVoices();
  const save = (p: Parameters<ReturnType<typeof getStore>["saveSettings"]>[0]) => void getStore().saveSettings(p);

  async function leave() {
    if (pending > 0 && !window.confirm(`${pending} changes haven't synced yet and will be lost if you sign out. Sign out anyway?`)) return;
    await signOut();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Settings</h1>
      <Card className="space-y-4">
        <label className="block font-semibold">
          New words a day
          <select className={field} value={settings.new_per_day} onChange={(e) => save({ new_per_day: Number(e.target.value) })}>
            {[...new Set([0, 3, 6, 8, 10, 15, settings.new_per_day])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 0 ? "None, reviews only" : n}</option>)}
          </select>
        </label>
        <label className="block font-semibold">
          Words in one session
          <select className={field} value={settings.session_size} onChange={(e) => save({ session_size: Number(e.target.value) })}>
            {[5, 10, 20].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </Card>
      <Card>
        <label className="block font-semibold">
          French voice on this device
          <select className={field} disabled={!voices.length} value={chosenVoice()?.voiceURI ?? ""} onChange={(e) => { chooseVoice(e.target.value); speak("Bonjour, on commence ?"); }}>
            {voices.length ? voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang}){v.localService ? "" : ", needs internet"}</option>) : <option value="">None found</option>}
          </select>
        </label>
        {voices.length > 0 && <Button tone="plain" className="mt-3" onClick={() => speak("La réunion commence à neuf heures.")}>Test the voice</Button>}
      </Card>
      <Card>
        <h2 className="font-semibold">Vocabulary check</h2>
        <p className="mt-1 text-soft">
          {settings.placement ? `About ${settings.placement.estimate.toLocaleString("en")} words on ${new Date(settings.placement.takenAt).toLocaleDateString("en-CA")}.` : "Not taken yet."}
        </p>
        <Button tone="plain" className="mt-3" onClick={() => go("placement")}>{settings.placement ? "Take it again" : "Start the check"}</Button>
      </Card>
      <Card>
        <h2 className="font-semibold">Account</h2>
        <p className="mt-1 text-soft">{pending ? `${pending} changes waiting to sync.` : sync === "idle" ? "Everything is synced." : "Nothing is waiting to sync."}</p>
        <Button tone="plain" className="mt-3" onClick={() => void leave()}>Sign out</Button>
      </Card>
      <p className="px-1 text-sm text-soft">
        Word frequency, gender and pronunciation come from Lexique 3.83 (lexique.org), CC BY-SA 4.0, with some corrections. Meanings and examples were written by Claude.
      </p>
    </div>
  );
}
