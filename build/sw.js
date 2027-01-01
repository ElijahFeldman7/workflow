/* Workflow service worker.
 *
 * Pages: network first, so a deploy shows up on the next open; the cached
 * page is used only when the network is down or slower than NETWORK_WAIT_MS.
 * Built assets (/static/, content-hashed): cache first, pruned to the set the
 * newest page references. Everything else, including Firebase and Google
 * calls, is left to the browser.
 */
const VERSION = "v1";
const PAGE_CACHE = `workflow-page-${VERSION}`;
const ASSET_CACHE = `workflow-assets-${VERSION}`;
const SHELL = "/index.html";
// Bump VERSION when one of these changes; they are served cache first.
const PRECACHE = ["/logo.png", "/icons/icon-192.png"];
const NETWORK_WAIT_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const assets = await caches.open(ASSET_CACHE);
      await assets.addAll(PRECACHE).catch(() => {});
      // Cache the page and the bundles it loads now: the first visit fetched
      // them before this worker was in control, so they never passed through it.
      try {
        const response = await fetch(new Request(SHELL, { cache: "reload" }));
        if (response.ok) {
          const pages = await caches.open(PAGE_CACHE);
          await pages.put(SHELL, response.clone());
          await assets.addAll(staticPaths(await response.text()));
        }
      } catch {
        // Offline at install time: the next online visit fills the caches.
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGE_CACHE, ASSET_CACHE]);
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("workflow-") && !keep.has(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

const staticPaths = (html) =>
  Array.from(new Set(Array.from(html.matchAll(/["'](\/static\/[^"']+)["']/g), (match) => match[1])));

// Drop cached /static/ files the newest page no longer points at, and fetch
// the ones it needs so the next offline open has a full set.
async function pruneAssets(html) {
  const referenced = new Set(staticPaths(html));
  if (referenced.size === 0) return;
  const cache = await caches.open(ASSET_CACHE);
  const requests = await cache.keys();
  await Promise.all(
    requests
      .filter((request) => {
        const path = new URL(request.url).pathname;
        return path.startsWith("/static/") && !referenced.has(path);
      })
      .map((request) => cache.delete(request))
  );
  const have = new Set(requests.map((request) => new URL(request.url).pathname));
  const missing = [...referenced].filter((path) => !have.has(path));
  if (missing.length) await cache.addAll(missing);
}

async function fromNetwork(request) {
  const response = await fetch(request);
  if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
    const copy = response.clone();
    const cache = await caches.open(PAGE_CACHE);
    await cache.put(SHELL, copy.clone());
    pruneAssets(await copy.text()).catch(() => {});
  }
  return response;
}

async function handlePage(event) {
  const network = fromNetwork(event.request);
  event.waitUntil(network.catch(() => {}));

  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS));
  const first = await Promise.race([network.catch(() => null), timeout]);
  if (first) return first;

  const cached = await caches.match(SHELL);
  if (cached) return cached;
  return network;
}

async function handleAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/__")) return;

  if (request.mode === "navigate") {
    event.respondWith(handlePage(event));
    return;
  }
  if (url.pathname.startsWith("/static/") || PRECACHE.includes(url.pathname)) {
    event.respondWith(handleAsset(request));
  }
});
