// Keeps the app itself on the device so it opens with no connection.
// Learning data is not here: that lives in IndexedDB.
const CACHE = "app-v1";
const STATIC = /^\/(_next\/static|icons)\//;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);

const keep = async (req, res) => {
  // A redirect to the login page must never be stored as the app
  if (res.ok && !res.redirected) await (await caches.open(CACHE)).put(req, res.clone());
  return res;
};

async function openApp(req) {
  const cached = await caches.match("/");
  const network = fetch(req).then((res) => (res.type === "basic" && res.ok ? keep("/", res) : res));
  if (!cached) return network;
  network.catch(() => {});
  // On a weak signal, don't leave the person waiting
  const slow = new Promise((r) => setTimeout(() => r(cached), 3000));
  return Promise.race([network.catch(() => cached), slow]);
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate" && url.pathname === "/") e.respondWith(openApp(e.request));
  else if (STATIC.test(url.pathname) || url.pathname === "/manifest.webmanifest") {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => keep(e.request, r))));
  }
});

self.addEventListener("message", (e) => {
  if (e.data?.type === "forget") e.waitUntil(caches.delete(CACHE));
  if (e.data?.type === "store") {
    // Files that loaded before this worker took over
    e.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE);
        await Promise.all(
          e.data.urls.map(async (u) => {
            if (await cache.match(u)) return;
            const res = await fetch(u).catch(() => null);
            if (res?.ok && !res.redirected) await cache.put(u, res);
          }),
        );
        e.ports[0]?.postMessage("done");
      })(),
    );
  }
});
