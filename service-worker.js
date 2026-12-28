// Service worker du portail bêta : coquille hors connexion.
// Code original, aucune dépendance.

const CACHE = "pwavron-beta-portail-v4";
const COQUILLE = [
  ".",
  "index.html",
  "styles.css?v=0.2.2-beta.1",
  "app.js?v=0.2.2-beta.1",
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
      .then((cles) => Promise.all(cles.filter((cle) => cle.startsWith("pwavron-beta-portail-") && cle !== CACHE).map((cle) => caches.delete(cle))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evenement) => {
  const url = new URL(evenement.request.url);
  if (evenement.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Cache propre au portail seulement, réseau d'abord pour les mises à jour.
  evenement.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const reponse = await fetch(evenement.request);
      if (reponse.ok) cache.put(evenement.request, reponse.clone());
      return reponse;
    } catch {
      const enCache = await cache.match(evenement.request);
      if (enCache) return enCache;
      throw new Error("Hors connexion et absent du cache");
    }
  })());
});
