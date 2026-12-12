import { manifest, revision } from "./offline.js";

const scope = self.registration.scope;
const prefix = "skyflick:" + scope + ":";
const name = prefix + revision;

// Stage a complete, hash-matched set before retiring a working offline version.
async function prepare() {
  const cache = await caches.open(name);
  await Promise.all(
    Object.entries(manifest).map(async ([file, expected]) => {
      const url = new URL(file, scope);
      const response = await fetch(url, { cache: "reload" });
      if (!response.ok) throw new Error("Missing " + file);
      const digest = await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer());
      const actual = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
      if (actual !== expected) throw new Error("Revision mismatch for " + file);
      await cache.put(url, response);
    }),
  );
  await self.skipWaiting();
}

self.addEventListener("install", (event) => event.waitUntil(prepare()));
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== name) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  const file = request.url.slice(scope.length).split("?")[0] || "index.html";
  if (!Object.hasOwn(manifest, file)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(name);
      return (await cache.match(new URL(file, scope))) || fetch(request);
    })(),
  );
});
