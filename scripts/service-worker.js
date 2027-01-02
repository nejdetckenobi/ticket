// The build copies this file to sw.js with a new version, see netlify.toml.
// Every version has its own cache, so files of two versions are never mixed.
const CACHE_PREFIX = "tickettoken-";
const CACHE = `${CACHE_PREFIX}__VERSION__`;
const NETWORK_TIMEOUT_MS = 3000;
const FILES = [
  "./",
  "styles.css",
  "theme-loader.js",
  "google-config.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "js/dialog.js",
  "js/download.js",
  "js/fit-element.js",
  "js/generate.js",
  "js/google.js",
  "js/history.js",
  "js/i18n.js",
  "js/libraries.js",
  "js/locales/ar.js",
  "js/locales/de.js",
  "js/locales/es.js",
  "js/locales/fr.js",
  "js/locales/ja.js",
  "js/locales/ko.js",
  "js/locales/ru.js",
  "js/locales/tr.js",
  "js/locales/zh.js",
  "js/main.js",
  "js/qr-image.js",
  "js/scanner.js",
  "js/settings.js",
  "js/store.js",
  "js/ticket-image.js",
  "js/token.js",
  "js/validation.js",
  "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/css/all.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/webfonts/fa-solid-900.woff2",
  "https://cdn.jsdelivr.net/npm/qrious@4.0.2/dist/qrious.min.js",
  "https://cdn.jsdelivr.net/npm/qartjs@1.1.1/dist/qart.js",
  "https://cdn.jsdelivr.net/npm/crypto-js@4.2.0/crypto-js.js",
  "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js"
];

// Set by every page load, so that a page on a bad connection takes all of its
// files from the cache instead of waiting for each of them.
let offline = false;

async function install() {
  const cache = await caches.open(CACHE);
  await cache.addAll(
    FILES.map((file) => new Request(file, { cache: "no-cache" }))
  );
  // Safe while the app is open: a page loads all of its modules at the start.
  await self.skipWaiting();
}

async function removeOldCaches() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name))
  );
}

function fetchInTime(request) {
  return Promise.race([
    fetch(request),
    new Promise((_, reject) => {
      setTimeout(reject, NETWORK_TIMEOUT_MS, new Error("Network timeout"));
    })
  ]);
}

// The network comes first, so a new deployment is visible at once.
async function respond(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, {
    ignoreSearch: true,
    ignoreVary: true
  });
  if (!cached) return fetch(request);

  const isPage = request.mode === "navigate";
  const isPinnedLibrary = !request.url.startsWith(self.location.origin);
  if (isPinnedLibrary || (offline && !isPage)) return cached;

  try {
    const response = await fetchInTime(request);
    if (isPage) offline = false;
    return response;
  } catch {
    offline = true;
    return cached;
  }
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(removeOldCaches()));
self.addEventListener("fetch", (event) => {
  event.respondWith(respond(event.request));
});
