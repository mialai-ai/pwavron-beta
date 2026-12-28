// Service worker Calculatrice bêta : coquille et moteur numérique hors
// connexion ; le moteur formel est mis en cache à sa première utilisation.
// Code original, aucune dépendance.

const CACHE = "pwavron-beta-calculatrice-v3";
const COQUILLE = [
  ".",
  "index.html",
  "styles.css?v=0.2.2-beta.1",
  "app.js?v=0.2.2-beta.1",
  "manifest.webmanifest",
  "../../assets/icon-192.png",
  "../../assets/icon-512.png",
  "../../packages/core/index.js",
  "../../packages/storage/index.js",
  "../../packages/calcul/index.js",
  "../../packages/calcul/vendor/mathjs-15.3.0.js",
];

self.addEventListener("install", (evenement) => {
  evenement.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(COQUILLE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evenement) => {
  evenement.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(
        cles.filter((cle) => cle.startsWith("pwavron-beta-calculatrice-") && cle !== CACHE)
          .map((cle) => caches.delete(cle))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evenement) => {
  const url = new URL(evenement.request.url);
  if (evenement.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Ne jamais lire le cache d'une autre application : sur une même origine,
  // caches.match global servait l'ancien socle du portail (version périmée).
  const lourd = url.pathname.includes("/vendor/") || url.pathname.endsWith(".png");
  evenement.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (lourd) {
      const enCache = await cache.match(evenement.request);
      if (enCache) return enCache;
    }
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
