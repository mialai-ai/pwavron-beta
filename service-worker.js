// Service worker du portail bêta : coquille hors connexion.
// Code original, aucune dépendance.

const CACHE = "pwavron-beta-portail-v1";
const COQUILLE = [
  ".",
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  "apps/catalogue.json",
  "assets/logo-pwavron.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "packages/core/index.js",
  "packages/files/index.js",
  "packages/storage/index.js",
  "packages/modules/index.js",
];

self.addEventListener("install", (evenement) => {
  evenement.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(COQUILLE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evenement) => {
  evenement.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((cle) => cle !== CACHE).map((cle) => caches.delete(cle))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evenement) => {
  const url = new URL(evenement.request.url);
  if (evenement.request.method !== "GET" || url.origin !== self.location.origin) return;
  evenement.respondWith(
    caches.match(evenement.request).then((enCache) => enCache ?? fetch(evenement.request))
  );
});
