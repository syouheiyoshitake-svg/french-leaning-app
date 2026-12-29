"use client";

import { useEffect, useState } from "react";
import Grammar from "@/screens/Grammar";
import GrammarSession, { type GrammarRequest } from "@/screens/GrammarSession";
import Listen, { ListenSession } from "@/screens/Listen";
import LevelCheck, { CheckSession } from "@/screens/LevelCheck";
import Placement from "@/screens/Placement";
import Progress from "@/screens/Progress";
import SettingsScreen from "@/screens/Settings";
import Sounds, { SoundSession, SpeakSession, SpeechTest } from "@/screens/Sounds";
import Study from "@/screens/Study";
import Today from "@/screens/Today";
import Words from "@/screens/Words";
import { getStore, useApp } from "@/lib/app";

const TABS = [
  ["today", "Today"],
  ["grammar", "Grammar"],
  ["listen", "Listen"],
  ["sounds", "Sounds"],
  ["words", "Words"],
  ["progress", "Progress"],
  ["check", "Level check"],
  ["settings", "Settings"],
] as const;
const ON_PHONE = ["today", "grammar", "listen", "sounds"]; // the rest are under More
type Tab = (typeof TABS)[number][0] | "more";
type Screen = "placement" | "listen-session" | "sound-session" | "speak-session" | "speech-test" | "check-session";
export type Go = (to: Tab | Screen | { study: true; extraNew?: number } | GrammarRequest) => void;
const SCREENS: string[] = ["placement", "listen-session", "sound-session", "speak-session", "speech-test", "check-session"];

/** Asks the service worker to keep every file this page has loaded. */
async function storeForOffline() {
  if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  const urls = performance
    .getEntriesByType("resource")
    .map((r) => new URL(r.name))
    .filter((u) => u.origin === location.origin && /^\/(_next\/static|icons)\//.test(u.pathname))
    .map((u) => u.pathname + u.search);
  reg.active?.postMessage({ type: "store", urls: ["/", "/manifest.webmanifest", ...new Set(urls)] });
}

export default function App() {
  const app = useApp();
  const [tab, setTab] = useState<Tab>("today");
  const [overlay, setOverlay] = useState<null | Screen | { extraNew?: number } | GrammarRequest>(null);

  useEffect(() => {
    const store = getStore();
    void store.init().then(storeForOffline).catch(() => {});
    const sync = () => {
      if (document.visibilityState === "visible" && store.getState().ready) void store.sync();
    };
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  const go: Go = (to) => {
    window.scrollTo({ top: 0 });
    if (typeof to === "object") setOverlay("grammar" in to ? to : { extraNew: to.extraNew });
    else if (SCREENS.includes(to)) setOverlay(to as Screen);
    else {
      setOverlay(null);
      setTab(to as Tab);
    }
  };

  if (app.error) {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-2xl font-bold">The app couldn&apos;t open its storage</h1>
        <p className="mt-2">{app.error}</p>
        <p className="mt-2 text-soft">Private browsing can also cause this. If so, use a normal window.</p>
      </main>
    );
  }
  if (!app.ready) return <p className="p-10 text-center text-soft">Opening your words…</p>;
  if (overlay === "placement") return <Placement onDone={() => go("today")} />;
  if (overlay === "listen-session") return <ListenSession onExit={() => go("listen")} />;
  if (overlay === "sound-session") return <SoundSession onExit={() => go("sounds")} onSpeak={() => go("speak-session")} />;
  if (overlay === "speak-session") return <SpeakSession onExit={() => go("sounds")} />;
  if (overlay === "speech-test") return <SpeechTest onExit={() => go("sounds")} />;
  if (overlay === "check-session") return <CheckSession onExit={() => go("check")} />;
  if (overlay && "grammar" in overlay) return <GrammarSession request={overlay} onExit={() => go("grammar")} />;
  if (overlay) return <Study extraNew={overlay.extraNew} onExit={() => go("today")} />;

  return (
    <div className="md:mx-auto md:flex md:max-w-5xl md:gap-10 md:px-8">
      <nav
        aria-label="Main"
        className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pt-2 md:static md:w-44 md:shrink-0 md:border-0 md:bg-transparent md:pt-10"
      >
        <button onClick={() => go("today")} className="mb-6 hidden px-3 text-xl font-bold text-enamel md:block">Mot à mot</button>
        <ul className="grid grid-cols-5 px-1 md:grid-cols-1 md:gap-1 md:px-0">
          {[...TABS, ["more", "More"] as const].map(([id, label]) => {
            const phone = id === "more" || ON_PHONE.includes(id);
            const current = tab === id || (id === "more" && !ON_PHONE.includes(tab));
            return (
              <li key={id} className={id === "more" ? "md:hidden" : phone ? "" : "hidden md:block"}>
                <button
                  onClick={() => go(id)}
                  aria-current={current ? "page" : undefined}
                  className={`w-full rounded-lg px-1 py-3 text-sm font-semibold md:px-3 md:text-left md:text-base ${current ? "bg-tint text-enamel" : "text-soft"}`}
                >
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <main className="safe-top mx-auto w-full max-w-2xl px-4 pb-28 md:mx-0 md:pb-12 md:pt-10">
        {tab === "today" && <Today go={go} />}
        {tab === "grammar" && <Grammar go={go} />}
        {tab === "listen" && <Listen go={go} />}
        {tab === "sounds" && <Sounds go={go} />}
        {tab === "check" && <LevelCheck go={go} />}
        {tab === "more" && (
          <>
            <h1 className="text-3xl font-bold">More</h1>
            <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-card">
              {TABS.filter(([id]) => !ON_PHONE.includes(id)).map(([id, label]) => (
                <li key={id}><button onClick={() => go(id)} className="w-full px-4 py-4 text-left text-lg font-semibold">{label}</button></li>
              ))}
            </ul>
          </>
        )}
        {tab === "words" && <Words />}
        {tab === "progress" && <Progress />}
        {tab === "settings" && <SettingsScreen go={go} />}
      </main>
    </div>
  );
}
