// Service worker Convertisseur bêta : coquille hors connexion.
// Code original, aucune dépendance.

// Partage système (menu Partager Android) : interception locale du
// POST share_target, dépôt cloisonné, redirection sans contenu dans
// l'URL. « Ouvrir avec » (file_handlers) est bureau seulement.
importScripts("../../packages/integrations/partage-sw.js");
self.PwavronPartageSW.brancherPartageSysteme("convertisseur", ["png", "jpg", "jpeg", "webp", "avif", "gif", "bmp", "tiff", "tif", "ico", "svg", "heic", "heif", "mp3", "opus", "ogg", "wav", "flac", "m4a", "aac", "weba", "mp4", "m4v", "webm", "mkv", "mov", "docx", "odt", "rtf", "epub", "xlsx", "ods", "pptx", "odp", "pdf", "json", "csv", "tsv", "xml", "yaml", "yml", "ndjson", "zip", "7z", "rar", "tar", "gz", "tgz", "txt", "md", "markdown", "html", "htm", "tex"]);

const CACHE = "pwavron-beta-convertisseur-v20";
const PREFIXE_CACHE = "pwavron-beta-convertisseur-";
const CACHE_MODULES = "pwavron-beta-convertisseur-modules-v1";
const CACHE_ARCHIVES = "pwavron-beta-archives-zip2.31.0-7z1.2.0";
// Modules complémentaires de moins de 10 Mo : précachés par défaut
// avec cette application (règle du 2026-12-31), dans les caches
// partagés que les interfaces consultent. Images avancées
// (15 981 774 octets) reste optionnelle et absente d'ici.
const MODULES_DEFAUT = [
  "../../packages/convertisseur/vendor/donnees-1.0.0.js",
  "../../packages/convertisseur/vendor/media-1.66.8.js",
  "../../packages/convertisseur/vendor/pdf-1.0.0.js",
  "../../packages/convertisseur/vendor/pdfjs-6.5.438.mjs",
  "../../packages/convertisseur/vendor/pdfjs-worker-6.5.438.mjs",
];
const ARCHIVES_DEFAUT = [
  "../../packages/archives/vendor/zip-2.31.0.js",
  "../../packages/archives/vendor/zip-LICENSE.txt",
  "../../packages/archives/vendor/7zz-1.2.0.js",
  "../../packages/archives/vendor/7zz-1.2.0.wasm",
  "../../packages/archives/vendor/7zz-License.txt",
  "../../packages/archives/vendor/7zz-unRarLicense.txt",
];
const COQUILLE = [
  ".",
  "index.html",
  "styles.css?v=0.13.5-beta.1",
  "app.js?v=0.13.5-beta.1",
  "manifest.webmanifest",
  "assets/logo-convertisseur.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "../../packages/core/index.js",
  "../../packages/core/design.css?v=0.13.5-beta.1",
  "../../packages/core/menu.js",
  "../../packages/core/service-worker.js",
  "../../packages/storage/index.js",
  "../../packages/files/index.js",
  "../../packages/integrations/index.js",
  "../../packages/editeur/types.js",
  "../../packages/integrations/ouverture-systeme.js",
  "../../packages/archives/index.js",
  "../../packages/convertisseur/catalogue.js",
  "../../packages/convertisseur/conversions.js",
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
    || /\/vendor\/[^/]*-\d+\.\d+\.\d+[./]/.test(url.pathname)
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
  evenement.waitUntil(Promise.all([
      caches.open(CACHE).then((cache) => cache.addAll(
        [...new Set(COQUILLE)].map((url) => new Request(url, { cache: "no-cache" })))),
      caches.open(CACHE_MODULES).then((cache) => cache.addAll(
        [...new Set(MODULES_DEFAUT)].map((url) => new Request(url, { cache: "no-cache" })))),
      caches.open(CACHE_ARCHIVES).then((cache) => cache.addAll(
        [...new Set(ARCHIVES_DEFAUT)].map((url) => new Request(url, { cache: "no-cache" })))),
    ]).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (evenement) => {
  evenement.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(
        cles.filter((cle) => cle.startsWith(PREFIXE_CACHE) && cle !== CACHE && cle !== CACHE_MODULES && cle !== CACHE_ARCHIVES)
          .map((cle) => caches.delete(cle))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evenement) => {
  const url = new URL(evenement.request.url);
  if (evenement.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (/\/partage$/.test(url.pathname)) return; // géré par partage-sw.js
  evenement.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Modules : ceux de moins de 10 Mo sont précachés par défaut ;
      // les optionnels de 10 Mo et plus seulement après téléchargement
      // toucher à la coquille du Convertisseur.
      if (url.pathname.includes("/packages/archives/vendor/")) {
        const cacheArchives = await caches.open(CACHE_ARCHIVES);
        const enCache = await cacheArchives.match(evenement.request);
        if (enCache) return enCache;
        if (evenement.request.headers.get("x-pwavron-module") === "telechargement") {
          return fetch(evenement.request, { cache: "no-cache" });
        }
        return new Response("Module archives inclus manquant", { status: 404 });
      }
      if (url.pathname.includes("/packages/convertisseur/vendor/")) {
        return await cacheDabord(evenement, await caches.open(CACHE_MODULES));
      }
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
