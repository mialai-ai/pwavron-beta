import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

// Hors-ligne réel, bug Documents du 2026-12-31 : Miai partage un PDF
// hors connexion vers Documents, gros message hors connexion du
// navigateur, « l'app entière n'est pas chargée hors co », alors que le
// Gestionnaire de fichiers fonctionne.
// Cause prouvée : la COQUILLE de Documents listait
// packages/convertisseur/conversions.js en double. cache.addAll rejette
// les URL en double (InvalidStateError, Chrome 72+), l'installation du
// service worker échouait donc entièrement : aucun précache, aucun
// gestionnaire fetch actif, le POST de partage partait sur le réseau.
// Le Gestionnaire n'avait aucun doublon, d'où la différence.
//
// Ce test exécute les vrais service workers avec un Cache Storage
// fidèle sur ce point (addAll rejette les doublons), installe en ligne
// depuis les vrais fichiers du dépôt, coupe le réseau, puis vérifie
// l'ouverture de chaque application et le partage d'un PDF.

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");
const existe = async (chemin) => {
  try { await stat(new URL(`../${chemin}`, import.meta.url)); return true; }
  catch { return false; }
};
const ORIGINE = "https://mialai-ai.github.io";
const BASE = `${ORIGINE}/pwavron-beta/`;
const APPLICATIONS = [
  "", "apps/calculatrice/", "apps/compagnon-musique/",
  "apps/gestionnaire-fichiers/", "apps/editeur/", "apps/convertisseur/",
  "apps/lecteur-multimedia/", "apps/editeur-media/", "apps/documents/",
];

function cheminDepot(url) {
  let chemin = decodeURIComponent(new URL(url).pathname)
    .replace(/^\/pwavron-beta\//, "");
  if (chemin === "" || chemin.endsWith("/")) chemin += "index.html";
  return chemin;
}

async function chargerServiceWorker(dossier) {
  const cheminSw = `${dossier}service-worker.js`;
  const code = await lire(cheminSw);
  let enLigne = true;
  const reseau = async (requete) => {
    if (!enLigne) throw new Error("hors connexion");
    const url = typeof requete === "string" ? requete : requete.url;
    try {
      const contenu = await readFile(
        new URL(`../${cheminDepot(url)}`, import.meta.url));
      return new Response(contenu, { status: 200 });
    } catch {
      return new Response("introuvable", { status: 404 });
    }
  };
  const cachesParNom = new Map();
  const ouvrirCache = (nom) => {
    if (!cachesParNom.has(nom)) {
      const entrees = new Map();
      cachesParNom.set(nom, {
        entrees,
        async match(requete) {
          const cle = typeof requete === "string"
            ? new URL(requete, `${BASE}${dossier}`).href : requete.url;
          const valeur = entrees.get(cle);
          return valeur === undefined ? undefined : valeur.clone();
        },
        async put(requete, reponse) {
          const cle = typeof requete === "string"
            ? new URL(requete, `${BASE}${dossier}`).href : requete.url;
          entrees.set(cle, reponse.clone());
        },
        // Fidèle à la spécification : URL en double ou réponse non 2xx
        // rejettent tout l'appel, rien n'est ajouté.
        async addAll(requetes) {
          const urls = requetes.map((r) => r.url);
          if (new Set(urls).size !== urls.length) {
            const erreur = new Error(
              "Cache.addAll : URL en double, InvalidStateError");
            erreur.name = "InvalidStateError";
            throw erreur;
          }
          const reponses = [];
          for (const requete of requetes) {
            const reponse = await reseau(requete);
            if (!reponse.ok) {
              throw new TypeError(`addAll : ${reponse.status} ${requete.url}`);
            }
            reponses.push([requete.url, reponse]);
          }
          for (const [url, reponse] of reponses) entrees.set(url, reponse);
        },
      });
    }
    return cachesParNom.get(nom);
  };
  const gestionnaires = { install: [], activate: [], fetch: [], message: [] };
  class RequeteRelative extends Request {
    constructor(entree, init) {
      super(new URL(entree, `${BASE}${dossier}`).href, init);
    }
  }
  const contexte = vm.createContext({
    console, URL, Response, Headers, FormData, File, Blob,
    setTimeout, clearTimeout,
    Request: RequeteRelative,
    fetch: reseau,
    caches: {
      async open(nom) { return ouvrirCache(nom); },
      async keys() { return [...cachesParNom.keys()]; },
      async delete(nom) { return cachesParNom.delete(nom); },
    },
    importScripts: (...urls) => {
      for (const url of urls) {
        // Chargement synchrone du vrai partage-sw.js du dépôt.
        const chemin = cheminDepot(new URL(url, `${BASE}${dossier}`).href);
        const source = requireLireSync(chemin);
        vm.runInContext(source, contexte);
      }
    },
    self: {
      location: { origin: ORIGINE, href: `${BASE}${cheminSw}` },
      addEventListener(type, fn) { gestionnaires[type].push(fn); },
      skipWaiting() {},
      clients: { claim() {} },
    },
  });
  contexte.self.PwavronPartageSW = undefined;
  vm.runInContext(code, contexte);
  return {
    gestionnaires,
    cachesParNom,
    couperReseau() { enLigne = false; },
    async installer() {
      for (const type of ["install", "activate"]) {
        const attentes = [];
        const evenement = { waitUntil(p) { attentes.push(Promise.resolve(p)); } };
        for (const fn of gestionnaires[type]) fn(evenement);
        await Promise.all(attentes);
      }
    },
    async fetchEvenement(requete) {
      const evenement = {
        request: requete,
        reponse: null,
        respondWith(p) { this.reponse = Promise.resolve(p); },
        waitUntil() {},
      };
      for (const fn of gestionnaires.fetch) fn(evenement);
      return evenement.reponse;
    },
  };
}

// Lecture synchrone pour importScripts, sans dépendance.
import { readFileSync } from "node:fs";
function requireLireSync(chemin) {
  return readFileSync(new URL(`../${chemin}`, import.meta.url), "utf8");
}

function requeteGet(url, mode = "cors") {
  return {
    url, method: "GET", mode,
    headers: new Headers(),
  };
}

test("aucun doublon ni fichier manquant dans les précaches, imports couverts", async () => {
  for (const dossier of APPLICATIONS) {
    const sw = await lire(`${dossier}service-worker.js`);
    const listes = [...sw.matchAll(/const (COQUILLE|MODULES_DEFAUT|ARCHIVES_DEFAUT) = \[(.*?)\];/gs)];
    assert.ok(listes.length >= 1, dossier);
    const precache = new Set();
    for (const [, nom, corps] of listes) {
      const urls = [...corps.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      assert.equal(new Set(urls).size, urls.length,
        `${dossier} ${nom} : URL en double, addAll rejetterait tout`);
      for (const url of urls) {
        const chemin = cheminDepot(new URL(url, `${BASE}${dossier}`).href);
        assert.ok(await existe(chemin), `${dossier} ${nom} : ${url} absent`);
        precache.add(chemin);
      }
    }
    // Imports transitifs statiques de app.js : tous précachés, sinon
    // l'application ne démarre pas hors-ligne à la première visite.
    const vus = new Set();
    const visiter = async (chemin) => {
      if (vus.has(chemin) || !(await existe(chemin))) return;
      vus.add(chemin);
      const source = await lire(chemin);
      for (const m of source.matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)) {
        const cible = new URL(m[1], `${BASE}${chemin}`).pathname
          .replace(/^\/pwavron-beta\//, "");
        await visiter(cible);
      }
    };
    await visiter(`${dossier}app.js`);
    for (const chemin of vus) {
      assert.ok(precache.has(chemin),
        `${dossier} : ${chemin} importé mais non précaché`);
    }
  }
});

test("chaque application s'installe en ligne puis s'ouvre hors connexion", async () => {
  for (const dossier of APPLICATIONS) {
    const sw = await chargerServiceWorker(dossier);
    await sw.installer(); // rejetterait si addAll voyait un doublon
    sw.couperReseau();
    const navigation = await sw.fetchEvenement(
      requeteGet(`${BASE}${dossier}`, "navigate"));
    assert.ok(navigation, `${dossier} : navigation non interceptée`);
    const reponse = await navigation;
    assert.equal(reponse.status, 200, `${dossier} hors-ligne`);
    assert.match(await reponse.text(), /<html/i, dossier);
    // Le code de l'application est servi depuis le cache, sans réseau,
    // à l'URL versionnée que l'index demande réellement.
    const index = await lire(`${dossier}index.html`);
    const srcApp = index.match(/src="(app\.js[^"]*)"/)[1];
    const code = await sw.fetchEvenement(
      requeteGet(new URL(srcApp, `${BASE}${dossier}`).href));
    assert.equal((await code).status, 200, `${dossier} app.js hors-ligne`);
  }
});

test("Documents : module PDF précaché et partage PDF hors-ligne lisible", async () => {
  const sw = await chargerServiceWorker("apps/documents/");
  await sw.installer();
  sw.couperReseau();
  // Module PDF inclus par défaut, servi depuis le cache partagé.
  for (const fichier of [
    "packages/convertisseur/vendor/pdf-1.0.0.js",
    "packages/convertisseur/vendor/pdfjs-6.5.438.mjs",
    "packages/convertisseur/vendor/pdfjs-worker-6.5.438.mjs",
    "packages/convertisseur/vendor/donnees-1.0.0.js",
  ]) {
    const reponse = await sw.fetchEvenement(requeteGet(`${BASE}${fichier}`));
    assert.equal((await reponse).status, 200, `${fichier} hors-ligne`);
  }
  // Partage Android d'un PDF, réseau coupé : intercepté localement,
  // déposé dans le cache de partage, redirection vers l'application.
  const formulaire = new FormData();
  formulaire.append("fichiers",
    new File(["%PDF-1.4 contenu"], "colle.pdf", { type: "application/pdf" }));
  const reponse = await sw.fetchEvenement({
    url: `${BASE}apps/documents/partage`,
    method: "POST",
    mode: "navigate",
    headers: new Headers(),
    formData: async () => formulaire,
  });
  assert.ok(reponse, "POST partage non intercepté");
  const redirection = await reponse;
  assert.equal(redirection.status, 303);
  assert.match(redirection.headers.get("location"), /partage=1/);
  const cachePartage = sw.cachesParNom.get("pwavron-beta-partage-documents");
  assert.ok(cachePartage, "cache de partage absent");
  const cles = [...cachePartage.entrees.keys()];
  assert.ok(cles.some((c) => c.endsWith("partage-fichier-0")), cles.join());
  assert.ok(cles.some((c) => c.endsWith("partage-meta")), cles.join());
  const meta = await (await cachePartage.match(
    `${BASE}apps/documents/partage-meta`)).json();
  assert.equal(meta.fichiers[0].nom, "colle.pdf");
  // Et l'application elle-même s'ouvre ensuite, toujours hors-ligne.
  const ouverture = await sw.fetchEvenement(
    requeteGet(`${BASE}apps/documents/?partage=1`, "navigate"));
  assert.equal((await ouverture).status, 200);
});
