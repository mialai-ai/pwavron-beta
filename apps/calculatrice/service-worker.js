// Service worker Calculatrice bêta : coquille et moteur numérique hors
// connexion ; le moteur formel est mis en cache à sa première utilisation.
// Code original, aucune dépendance.

const CACHE = "pwavron-beta-calculatrice-v1";
const COQUILLE = [
  ".",
  "index.html",
  "styles.css",
  "app.js",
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
  evenement.respondWith(
    caches.match(evenement.request).then((enCache) => {
      if (enCache) return enCache;
      return fetch(evenement.request).then((reponse) => {
        if (reponse.ok && url.pathname.includes("nerdamer")) {
          const copie = reponse.clone();
          caches.open(CACHE).then((cache) => cache.put(evenement.request, copie));
        }
        return reponse;
      });
    })
  );
});
