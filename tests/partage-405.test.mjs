import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile as lireAsync } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { consommerPartage } from "../packages/integrations/ouverture-systeme.js";
import { typeDocument } from "../packages/documents/index.js";
import { enregistrerServiceWorker } from "../packages/core/service-worker.js";

// Bug « 405 Not Allowed » du 2026-12-31, 22 h 02 : Miai ouvre un .txt
// via Pwavron Passerelle, Documents affiche une page blanche 405. Le
// POST du partage système a atteint GitHub Pages au lieu d'être
// intercepté par le service worker de Documents : absent, non actif ou
// installation échouée. Fragilité prouvée dans le code : l'installation
// faisait cache.addAll en bloc, un seul fichier en échec (404, réseau
// coupé, quota plein sur les modules) tuait toute l'installation,
// silencieusement, donc le hors-ligne et le partage.
//
// Correctifs testés ici avec les vrais service workers : précache
// tolérant par fichier et activation garantie dans les neuf service
// workers, filet de partage dans le service worker du portail quand
// celui de l'application est absent, état signalé et retentative dans
// l'enregistrement partagé.

const lire = (chemin) => lireAsync(new URL(`../${chemin}`, import.meta.url), "utf8");
const ORIGINE = "https://mialai-ai.github.io";
const BASE = `${ORIGINE}/pwavron-beta/`;
const DOSSIERS = [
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

// Vrai service worker, Cache Storage et réseau simulés fidèlement :
// pannes = URL servies en 404, coupures = URL dont le fetch rejette,
// quota = URL dont le cache.put rejette (stockage plein).
async function chargerServiceWorker(dossier, { pannes = [], coupures = [], quota = [] } = {}) {
  const cheminSw = `${dossier}service-worker.js`;
  const code = await lire(cheminSw);
  let enLigne = true;
  const reseau = async (requete) => {
    if (!enLigne) throw new Error("hors connexion");
    const url = typeof requete === "string" ? requete : requete.url;
    if (coupures.some((morceau) => url.includes(morceau))) {
      throw new Error("réseau coupé pendant l'installation");
    }
    if (pannes.some((morceau) => url.includes(morceau))) {
      return new Response("introuvable", { status: 404 });
    }
    try {
      const contenu = readFileSync(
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
          if (quota.some((morceau) => cle.includes(morceau))) {
            const erreur = new Error("quota dépassé");
            erreur.name = "QuotaExceededError";
            throw erreur;
          }
          entrees.set(cle, reponse.clone());
        },
      });
    }
    return cachesParNom.get(nom);
  };
  const gestionnaires = { install: [], activate: [], fetch: [], message: [] };
  const etat = { skipWaiting: 0, claim: 0 };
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
        const chemin = cheminDepot(new URL(url, `${BASE}${dossier}`).href);
        vm.runInContext(
          readFileSync(new URL(`../${chemin}`, import.meta.url), "utf8"),
          contexte);
      }
    },
    self: {
      location: { origin: ORIGINE, href: `${BASE}${cheminSw}` },
      addEventListener(type, fn) { gestionnaires[type].push(fn); },
      skipWaiting() { etat.skipWaiting += 1; },
      clients: { claim() { etat.claim += 1; } },
    },
  });
  vm.runInContext(code, contexte);
  return {
    gestionnaires, cachesParNom, etat,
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
        request: requete, reponse: null,
        respondWith(p) { this.reponse = Promise.resolve(p); },
        waitUntil() {},
      };
      for (const fn of gestionnaires.fetch) fn(evenement);
      return evenement.reponse;
    },
    cachesImpl: {
      async open(nom) { return ouvrirCache(nom); },
      async delete(nom) { return cachesParNom.delete(nom); },
    },
  };
}

function requeteGet(url, mode = "cors") {
  return { url, method: "GET", mode, headers: new Headers() };
}

function requetePartage(application, nom, contenu, type) {
  const formulaire = new FormData();
  formulaire.append("fichiers", new File([contenu], nom, { type }));
  return {
    url: `${BASE}apps/${application}/partage`,
    method: "POST", mode: "navigate", headers: new Headers(),
    formData: async () => formulaire,
  };
}

test("panne de précache : Documents s'installe, s'active et reçoit le .txt", async () => {
  // Le scénario du 405 : un fichier de coquille en 404, le réseau coupé
  // sur un module, le quota plein sur les autres modules. Avant, addAll
  // rejetait en bloc et il n'y avait aucun service worker.
  const sw = await chargerServiceWorker("apps/documents/", {
    pannes: ["styles.css"],
    coupures: ["pdfjs-worker"],
    quota: ["vendor/pdf-", "vendor/donnees-"],
  });
  await sw.installer(); // ne doit pas rejeter
  assert.ok(sw.etat.skipWaiting >= 1, "skipWaiting garanti");
  assert.ok(sw.etat.claim >= 1, "clients.claim garanti");
  sw.couperReseau();
  // Coquille hors-ligne servie malgré le fichier manquant.
  const navigation = await sw.fetchEvenement(
    requeteGet(`${BASE}apps/documents/`, "navigate"));
  assert.equal((await navigation).status, 200);
  // POST .txt via Passerelle, réseau coupé : intercepté localement.
  const reponse = await sw.fetchEvenement(
    requetePartage("documents", "note.txt", "Bonjour le panettone", "text/plain"));
  assert.ok(reponse, "POST partage non intercepté, ce serait le 405");
  const redirection = await reponse;
  assert.equal(redirection.status, 303);
  assert.match(redirection.headers.get("location"),
    /apps\/documents\/\?partage=1$/);
  // Consommé par le vrai module de page, ouvert comme document texte.
  globalThis.location = { href: `${BASE}apps/documents/` };
  const partage = await consommerPartage("documents", sw.cachesImpl);
  assert.equal(partage.fichiers.length, 1);
  assert.equal(partage.fichiers[0].name, "note.txt");
  assert.equal(await partage.fichiers[0].text(), "Bonjour le panettone");
  assert.equal(typeDocument(partage.fichiers[0].name), "texte-riche");
  assert.ok(!sw.cachesParNom.has("pwavron-beta-partage-documents"),
    "cache de partage nettoyé après consommation");
});

test("chaque service worker s'installe malgré un fichier de précache en panne", async () => {
  for (const dossier of DOSSIERS) {
    const sw = await chargerServiceWorker(dossier, {
      pannes: ["manifest.webmanifest"],
      coupures: ["logo-"],
    });
    await sw.installer();
    assert.ok(sw.etat.skipWaiting >= 1, `${dossier} skipWaiting`);
    sw.couperReseau();
    const navigation = await sw.fetchEvenement(
      requeteGet(`${BASE}${dossier}`, "navigate"));
    assert.ok(navigation, `${dossier} navigation interceptée`);
    assert.equal((await navigation).status, 200, `${dossier} hors-ligne`);
  }
});

test("filet du portail : sans service worker Documents, le .txt arrive quand même", async () => {
  const portail = await chargerServiceWorker("");
  await portail.installer();
  portail.couperReseau();
  const reponse = await portail.fetchEvenement(
    requetePartage("documents", "note.txt", "via le filet", "text/plain"));
  assert.ok(reponse, "le filet du portail doit intercepter le POST");
  const redirection = await reponse;
  assert.equal(redirection.status, 303);
  assert.match(redirection.headers.get("location"),
    /apps\/documents\/\?partage=1$/);
  globalThis.location = { href: `${BASE}apps/documents/` };
  const partage = await consommerPartage("documents", portail.cachesImpl);
  assert.equal(await partage.fichiers[0].text(), "via le filet");
  // Type refusé pour l'application visée : erreur lisible, pas de dépôt.
  const refuse = await portail.fetchEvenement(
    requetePartage("documents", "programme.exe", "MZ", "application/octet-stream"));
  assert.match((await refuse).headers.get("location"), /partage=erreur/);
  // Application sans partage : le filet ne touche à rien.
  const inconnu = await portail.fetchEvenement(
    requetePartage("calculatrice", "note.txt", "x", "text/plain"));
  assert.equal(inconnu, null);
  // GET direct sur le chemin de partage : retour à l'application.
  const get = await portail.fetchEvenement(
    requeteGet(`${BASE}apps/documents/partage`, "navigate"));
  assert.equal((await get).status, 303);
  assert.match((await get).headers.get("location"), /apps\/documents\/$/);
});

test("partage intercepté par chaque application à share_target", async () => {
  const cas = [
    ["documents", "note.txt", "text/plain"],
    ["editeur", "code.py", "text/x-python"],
    ["lecteur-multimedia", "photo.png", "image/png"],
    ["editeur-media", "photo.png", "image/png"],
    ["gestionnaire-fichiers", "archive.zip", "application/zip"],
    ["convertisseur", "note.txt", "text/plain"],
  ];
  for (const [application, nom, type] of cas) {
    const sw = await chargerServiceWorker(`apps/${application}/`);
    await sw.installer();
    sw.couperReseau();
    const reponse = await sw.fetchEvenement(
      requetePartage(application, nom, "contenu", type));
    assert.ok(reponse, `${application} POST non intercepté`);
    const redirection = await reponse;
    assert.equal(redirection.status, 303, application);
    assert.match(redirection.headers.get("location"), /partage=1$/, application);
    const meta = await (await sw.cachesParNom
      .get(`pwavron-beta-partage-${application}`)
      .match(`${BASE}apps/${application}/partage-meta`)).json();
    assert.equal(meta.fichiers[0].nom, nom, application);
  }
});

test("enregistrement : état signalé, attente réveillée, échec retenté", async () => {
  const vraiSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => { fn(); return 0; };
  try {
    // Service worker en attente : réveillé par message, état activation.
    const messages = [];
    const etats = [];
    Object.defineProperty(globalThis, "navigator", {
      configurable: true, value: {
      serviceWorker: {
        controller: null,
        addEventListener() {},
        ready: Promise.resolve(),
        async register() {
          return {
            waiting: { postMessage(m) { messages.push(m); } },
            installing: null, active: null,
            addEventListener() {},
            async update() {},
          };
        },
      },
    } });
    globalThis.document = { hidden: false, addEventListener() {} };
    globalThis.location = { href: `${BASE}apps/documents/`, reload() {} };
    await enregistrerServiceWorker("service-worker.js", {
      onEtat: (etat) => etats.push(etat),
    });
    assert.deepEqual(messages, [{ type: "pwavron-skip-waiting" }]);
    assert.ok(etats.includes("activation"));

    // Premier enregistrement en échec, second réussi et contrôlant :
    // retentative automatique, état prêt au bout.
    let appels = 0;
    const etats2 = [];
    globalThis.navigator.serviceWorker.controller = {};
    globalThis.navigator.serviceWorker.register = async () => {
      appels += 1;
      if (appels === 1) throw new Error("installation échouée");
      return {
        waiting: null, installing: null, active: {},
        addEventListener() {},
        async update() {},
      };
    };
    await enregistrerServiceWorker("service-worker.js", {
      onEtat: (etat) => etats2.push(etat),
    });
    await new Promise((r) => vraiSetTimeout(r, 10));
    assert.equal(appels, 2, "retentative après échec");
    assert.ok(etats2.includes("pret"), etats2.join(","));
  } finally {
    globalThis.setTimeout = vraiSetTimeout;
  }
});

test("aucun addAll en bloc ne subsiste dans les service workers", async () => {
  for (const dossier of DOSSIERS) {
    const sw = await lire(`${dossier}service-worker.js`);
    assert.doesNotMatch(sw, /cache\.addAll\(/, dossier);
    assert.match(sw, /async function precacherTolerant/, dossier);
    assert.match(sw, /Promise\.allSettled/, dossier);
    assert.match(sw, /pwavron-skip-waiting/, dossier);
  }
  const documents = await lire("apps/documents/app.js");
  assert.match(documents, /Partage système \(menu Partager, Passerelle\)/);
  assert.match(documents, /onEtat/);
});
