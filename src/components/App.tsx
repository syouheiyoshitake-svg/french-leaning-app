"use client";

import { useEffect, useState } from "react";
import Grammar from "@/screens/Grammar";
import GrammarSession, { type GrammarRequest } from "@/screens/GrammarSession";
import Placement from "@/screens/Placement";
import Progress from "@/screens/Progress";
import SettingsScreen from "@/screens/Settings";
import Study from "@/screens/Study";
import Today from "@/screens/Today";
import Words from "@/screens/Words";
import { getStore, useApp } from "@/lib/app";

const TABS = [
  ["today", "Today"],
  ["grammar", "Grammar"],
  ["words", "Words"],
  ["progress", "Progress"],
  ["settings", "Settings"],
] as const;
type Tab = (typeof TABS)[number][0];
export type Go = (to: Tab | "placement" | { study: true; extraNew?: number } | GrammarRequest) => void;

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
  const [overlay, setOverlay] = useState<null | "placement" | { extraNew?: number } | GrammarRequest>(null);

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
    if (to === "placement") setOverlay("placement");
    else if (typeof to === "object" && "grammar" in to) setOverlay(to);
    else if (typeof to === "object") setOverlay({ extraNew: to.extraNew });
    else {
      setOverlay(null);
      setTab(to);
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
          {TABS.map(([id, label]) => (
            <li key={id}>
              <button
                onClick={() => go(id)}
                aria-current={tab === id ? "page" : undefined}
                className={`w-full rounded-lg px-1 py-3 text-sm font-semibold md:px-3 md:text-left md:text-base ${
                  tab === id ? "bg-tint text-enamel" : "text-soft"
                }`}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <main className="safe-top mx-auto w-full max-w-2xl px-4 pb-28 md:mx-0 md:pb-12 md:pt-10">
        {tab === "today" && <Today go={go} />}
        {tab === "grammar" && <Grammar go={go} />}
        {tab === "words" && <Words />}
        {tab === "progress" && <Progress />}
        {tab === "settings" && <SettingsScreen go={go} />}
      </main>
    </div>
  );
}
