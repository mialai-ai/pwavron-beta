// Service worker Éditeur de code bêta : coquille hors connexion.
// Code original, aucune dépendance.

// Partage système (menu Partager Android) : interception locale du
// POST share_target, dépôt cloisonné, redirection sans contenu dans
// l'URL. « Ouvrir avec » (file_handlers) est bureau seulement.
importScripts("../../packages/integrations/partage-sw.js");
self.PwavronPartageSW.brancherPartageSysteme("editeur", ["txt", "text", "log", "ini", "cfg", "conf", "env", "gitignore", "ts", "tsx", "jsx", "java", "kt", "kts", "c", "h", "cpp", "cxx", "hpp", "cs", "rs", "go", "php", "rb", "pl", "lua", "r", "swift", "toml", "sql", "md", "markdown", "mdown", "tex", "latex", "sty", "cls", "bib", "py", "pyw", "js", "mjs", "cjs", "html", "htm", "xhtml", "css", "scss", "less", "json", "jsonc", "xml", "svg", "yml", "yaml", "sh", "bash", "zsh", "csv", "tsv"]);

const CACHE = "pwavron-beta-editeur-v31";
const PREFIXE_CACHE = "pwavron-beta-editeur-";
const CACHE_PYTHON = "pwavron-beta-python-314.0.8";
const COQUILLE = [
  ".",
  "index.html",
  "styles.css?v=0.13.13-beta.1",
  "app.js?v=0.13.13-beta.1",
  "python-worker.js?v=0.13.13-beta.1",
  "manifest.webmanifest",
  "assets/logo-editeur.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "../../packages/core/index.js",
  "../../packages/core/design.css?v=0.13.13-beta.1",
  "../../packages/core/menu.js",
  "../../packages/core/service-worker.js",
  "../../packages/storage/index.js",
  "../../packages/files/index.js",
  "../../packages/integrations/index.js",
  "../../packages/integrations/ouverture-systeme.js",
  "../../packages/editeur/types.js",
  "../../packages/editeur/langages.js",
  "../../packages/editeur/apercu.js",
  "../../packages/editeur/table-matieres.js",
  "../../packages/editeur/execution.js",
  "../../packages/python/index.js",
  "../../packages/site-local/index.js",
  "../../packages/convertisseur/catalogue.js",
  // CodeMirror et les moteurs d'aperçu Markdown, Marp et LaTeX sont
  // précachés par défaut : chacun fait moins de 10 Mo. Seul Python
  // (26 797 465 octets) reste optionnel, jamais précaché.
  "../../packages/editeur/vendor/codemirror-6.0.2.js",
  "../../packages/editeur/vendor/markdown-outils-18.4.5.js",
  "../../packages/editeur/vendor/marp-core-4.4.0.js",
  "../../packages/editeur/vendor/latex-0.13.2.js",
  "../../packages/editeur/vendor/latex-0.13.2/css/article.css",
  "../../packages/editeur/vendor/latex-0.13.2/css/base.css",
  "../../packages/editeur/vendor/latex-0.13.2/css/book.css",
  "../../packages/editeur/vendor/latex-0.13.2/css/katex.css",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/katex.css",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_AMS-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Caligraphic-Bold.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Caligraphic-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Fraktur-Bold.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Fraktur-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Main-Bold.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Main-BoldItalic.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Main-Italic.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Main-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Math-BoldItalic.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Math-Italic.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_SansSerif-Bold.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_SansSerif-Italic.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_SansSerif-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Script-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Size1-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Size2-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Size3-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Size4-Regular.woff2",
  "../../packages/editeur/vendor/katex-fonts-0.17.0/KaTeX_Typewriter-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_AMS-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Caligraphic-Bold.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Caligraphic-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Fraktur-Bold.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Fraktur-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Main-Bold.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Main-BoldItalic.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Main-Italic.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Main-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Math-BoldItalic.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Math-Italic.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_SansSerif-Bold.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_SansSerif-Italic.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_SansSerif-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Script-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Size1-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Size2-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Size3-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Size4-Regular.woff2",
  "../../packages/editeur/vendor/latex-0.13.2/fonts/KaTeX_Typewriter-Regular.woff2",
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

// Précache tolérant par fichier, bug « 405 Not Allowed » du 2026-12-31 :
// cache.addAll rejetait en bloc au premier fichier en échec (404, réseau
// coupé pendant l'installation, quota plein sur les modules), donc
// l'installation entière du service worker échouait silencieusement :
// ni hors-ligne, ni interception du partage système, et le POST du menu
// Partager partait sur GitHub Pages, qui répond 405. Ici chaque fichier
// est tenté séparément, les échecs sont journalisés en console, et
// l'installation réussit toujours : un service worker actif avec une
// coquille partielle vaut mieux que pas de service worker du tout.
async function precacherTolerant(nomCache, urls) {
  let cache;
  try {
    cache = await caches.open(nomCache);
  } catch (erreur) {
    console.warn("Précache impossible", nomCache, erreur);
    return;
  }
  const uniques = [...new Set(urls)];
  const resultats = await Promise.allSettled(uniques.map(async (url) => {
    const requete = new Request(url, { cache: "no-cache" });
    const reponse = await fetch(requete);
    if (!reponse.ok) throw new Error(`${reponse.status} ${url}`);
    await cache.put(requete, reponse);
  }));
  resultats.forEach((resultat, index) => {
    if (resultat.status === "rejected") {
      console.warn("Précache : fichier non mis en cache",
        uniques[index], resultat.reason);
    }
  });
}

self.addEventListener("install", (evenement) => {
  evenement.waitUntil((async () => {
    // Coquille critique d'abord, activation garantie ensuite.
    await precacherTolerant(CACHE, COQUILLE);
    await self.skipWaiting();
  })());
});

// Auto-réparation : la page peut réveiller un service worker resté en
// attente (voir packages/core/service-worker.js).
self.addEventListener("message", (evenement) => {
  if (evenement.data?.type === "pwavron-skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", (evenement) => {
  evenement.waitUntil(
    caches.keys()
      .then((cles) => Promise.allSettled(
        cles.filter((cle) => cle.startsWith(PREFIXE_CACHE) && cle !== CACHE)
          .map((cle) => caches.delete(cle))))
      .catch((erreur) => console.warn(
        "Nettoyage des anciens caches impossible", erreur))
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
      // Module Python optionnel : servi depuis son propre cache, rempli
      // seulement après téléchargement explicite, supprimable sans
      // toucher à la coquille de l'Éditeur de code.
      if (url.pathname.includes("/packages/python/vendor/")) {
        return await cacheDabord(evenement, await caches.open(CACHE_PYTHON));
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
