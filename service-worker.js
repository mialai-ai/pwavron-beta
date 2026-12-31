// Service worker du portail bêta.
// Code original, aucune dépendance.

const CACHE = "pwavron-beta-portail-v35";
const PREFIXE_CACHE = "pwavron-beta-portail-";
const COQUILLE = [
  ".",
  "index.html",
  "styles.css?v=0.13.5-beta.1",
  "app.js?v=0.13.5-beta.1",
  "manifest.webmanifest",
  "apps/catalogue.json",
  "assets/logo-pwavron.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "apps/calculatrice/assets/logo-calculatrice.png",
  "apps/compagnon-musique/assets/logo-compagnon-musique.png",
  "apps/gestionnaire-fichiers/assets/logo-gestionnaire-fichiers.png",
  "apps/editeur/assets/logo-editeur.png",
  "packages/core/index.js",
  "packages/core/design.css?v=0.13.5-beta.1",
  "packages/core/menu.js",
  "packages/core/service-worker.js",
  "packages/files/index.js",
  "packages/storage/index.js",
  "packages/modules/index.js",
];

// Stratégie de cache Pwavron, règle commune à toutes les applications
// (voir docs/ARCHITECTURE.md) :
// - Réseau d'abord, cache en secours, pour la page, la coquille, le
//   catalogue et tout fichier non versionné : on sert toujours la version
//   fraîche quand le réseau répond, et le cache quand il échoue ou dépasse
//   le délai maximal. Le cache est mis à jour en arrière-plan.
// - Cache d'abord pour les assets immuables : URL versionnée (?v=...),
//   gros moteurs épinglés dans vendor/. Les images au nom stable
//   (logos) passent en réseau d'abord : elles peuvent changer à URL égale. Leur contenu ne change
//   jamais à URL égale, le réseau ne sert que si le cache est absent.
// - Chaque application ne lit et ne supprime que son propre cache, jamais
//   celui d'une autre application sur la même origine.

const DELAI_RESEAU_MS = 2500;

function estImmuable(url) {
  return url.searchParams.has("v")
    || /\/vendor\/[^/]*-\d+\.\d+\.\d+\./.test(url.pathname)
}

async function cacheDabord(evenement, cache) {
  const enCache = await cache.match(evenement.request);
  if (enCache) return enCache;
  const reponse = await fetch(evenement.request);
  if (reponse.ok) {
    evenement.waitUntil(cache.put(evenement.request, reponse.clone()));
  }
  return reponse;
}

async function reseauDabord(evenement, cache) {
  const enCache = await cache.match(evenement.request);
  // cache: "no-cache" force la revalidation HTTP : GitHub Pages sert
  // max-age=600, un fetch par défaut pourrait rendre l'ancienne version
  // sans jamais demander au serveur (retour « toujours la 3.1 »).
  const reseau = fetch(evenement.request, { cache: "no-cache" }).then(async (reponse) => {
    if (reponse.ok) await cache.put(evenement.request, reponse.clone());
    return reponse;
  });
  // Évite un rejet non géré si le délai gagne et que le réseau échoue ensuite.
  reseau.catch(() => {});
  let minuteur;
  const delai = new Promise((_, rejeter) => {
    minuteur = setTimeout(() => rejeter(new Error("Délai réseau dépassé")), DELAI_RESEAU_MS);
  });
  try {
    const reponse = await Promise.race([reseau, delai]);
    clearTimeout(minuteur);
    if (!reponse.ok && enCache) return enCache;
    return reponse;
  } catch {
    clearTimeout(minuteur);
    if (enCache) {
      // Le réseau continue en arrière-plan et met le cache à jour.
      evenement.waitUntil(reseau.catch(() => {}));
      return enCache;
    }
    // Rien en cache : on attend le réseau jusqu'au bout, même lent.
    return reseau;
  }
}

// [...new Set(...)] : une URL en double fait rejeter cache.addAll
// (InvalidStateError) et échouer toute l'installation, donc tout le
// hors-ligne et le partage système. Bug Documents du 2026-12-31.
self.addEventListener("install", (evenement) => {
  evenement.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(
      [...new Set(COQUILLE)].map((url) => new Request(url, { cache: "no-cache" })))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evenement) => {
  evenement.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(
        cles.filter((cle) => cle.startsWith(PREFIXE_CACHE) && cle !== CACHE)
          .map((cle) => caches.delete(cle))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evenement) => {
  const url = new URL(evenement.request.url);
  if (evenement.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Ne jamais capturer les applications : scope du manifeste réduit à
  // index.html, et ce gestionnaire laisse passer apps/ pour que chaque
  // application installée s'ouvre séparément, contrôlée par son propre
  // service worker au scope plus spécifique.
  if (evenement.request.mode === "navigate"
    && /\/apps\/[^/]+\//.test(url.pathname)) return;
  evenement.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      return estImmuable(url)
        ? await cacheDabord(evenement, cache)
        : await reseauDabord(evenement, cache);
    } catch (erreur) {
      // Hors connexion : repli sur la coquille pour les navigations.
      if (evenement.request.mode === "navigate") {
        const coquille = await cache.match("index.html") ?? await cache.match(".");
        if (coquille) return coquille;
      }
      throw erreur;
    }
  })());
});
