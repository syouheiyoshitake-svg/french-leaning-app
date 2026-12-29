"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "./supabase/client";
import { supabaseRemote } from "./remote";
import { Store } from "./store";
import type { AppEvent, EventData, EventKind } from "./types";

let store: Store | null = null;
export function getStore(): Store {
  if (!store) {
    store = new Store({
      remote: supabaseRemote(createClient),
      getUserId: async () => (await createClient().auth.getSession()).data.session?.user.id ?? null,
      isOnline: () => navigator.onLine,
    });
  }
  return store;
}

export function useApp() {
  const s = getStore();
  return useSyncExternalStore(s.subscribe, s.getState, s.getState);
}

export async function signOut() {
  await createClient().auth.signOut();
  await getStore().clear();
  navigator.serviceWorker?.controller?.postMessage({ type: "forget" });
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load, so nothing of this account stays in memory
  location.assign("/login");
}

export const deviceKind = () => (window.matchMedia("(pointer: coarse)").matches ? "phone" : "laptop") as "phone" | "laptop";

/** Saves a result from sounds, speaking, listening or a level check. */
export function record<K extends EventKind>(kind: K, data: EventData<K>): Promise<void> {
  return getStore().addEvent({ id: crypto.randomUUID(), kind, data, device: deviceKind(), reviewed_at: new Date().toISOString() } as AppEvent);
}
