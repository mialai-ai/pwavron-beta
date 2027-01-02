import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// Stratégie de cache commune, demandée par Miai le 2026-12-28 :
// charger depuis le serveur, et en cas d'échec chercher dans le cache.

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");
const ORIGINE = "https://mialai-ai.github.io";
const BASE = `${ORIGINE}/pwavron-beta/`;

// Exécute un vrai service worker dans un contexte simulé et renvoie son
// gestionnaire fetch, avec un cache et un réseau contrôlés par le test.
async function chargerServiceWorker(chemin, { cacheInitial = {}, reseau } = {}) {
  const code = await lire(chemin);
  const entrees = new Map(Object.entries(cacheInitial));
  const cache = {
    async match(requete) {
      const cle = typeof requete === "string" ? new URL(requete, BASE).href : requete.url;
      const valeur = entrees.get(cle);
      return valeur === undefined ? undefined : new Response(valeur);
    },
    async put(requete, reponse) {
      entrees.set(requete.url, await reponse.text());
    },
    async addAll() {},
  };
  const gestionnaires = {};
  const contexte = vm.createContext({
    console,
    URL,
    Response,
    Request,
    Headers,
    FormData,
    File,
    Blob,
    setTimeout,
    clearTimeout,
    // Le portail branche le filet de partage par importScripts.
    importScripts: (...urls) => {
      for (const url of urls) {
        const chemin = new URL(url, BASE).pathname.replace(/^\/pwavron-beta\//, "");
        vm.runInContext(
          readFileSync(new URL(`../${chemin}`, import.meta.url), "utf8"),
          contexte);
      }
    },
    fetch: reseau,
    caches: {
      async open() { return cache; },
      async keys() { return []; },
      async delete() { return true; },
    },
    self: {
      location: { origin: ORIGINE },
      addEventListener(type, fn) { (gestionnaires[type] ??= []).push(fn); },
      skipWaiting() {},
      clients: { claim() {} },
    },
  });
  vm.runInContext(code, contexte);
  return { gestionnaires, entrees };
}

function evenementFetch(url, { mode = "cors" } = {}) {
  const attentes = [];
  return {
    request: { url, method: "GET", mode },
    reponse: null,
    respondWith(promesse) { this.reponse = promesse; },
    waitUntil(promesse) { attentes.push(Promise.resolve(promesse).catch(() => {})); },
    async attendreFond() { await Promise.all(attentes); },
  };
}

test("les deux service workers partagent la même stratégie documentée", async () => {
  const [portail, calculatrice, archi] = await Promise.all([
    lire("service-worker.js"),
    lire("apps/calculatrice/service-worker.js"),
    lire("docs/ARCHITECTURE.md"),
  ]);
  for (const sw of [portail, calculatrice]) {
    assert.match(sw, /const DELAI_RESEAU_MS = 2500;/);
    assert.match(sw, /async function reseauDabord/);
    assert.match(sw, /async function cacheDabord/);
    assert.match(sw, /searchParams\.has\("v"\)/);
    assert.doesNotMatch(sw, /caches\.match\(/);
  }
  assert.match(archi, /charger depuis le serveur, et en cas d.échec chercher dans le cache/);
  assert.match(archi, /2,5 secondes/);
});

test("page fraîche servie depuis le réseau, cache mis à jour", async () => {
  const { gestionnaires, entrees } = await chargerServiceWorker("service-worker.js", {
    cacheInitial: { [`${BASE}index.html`]: "ancien" },
    reseau: async () => new Response("frais"),
  });
  const evenement = evenementFetch(`${BASE}index.html`);
  for (const fn of gestionnaires.fetch) fn(evenement);
  assert.equal(await (await evenement.reponse).text(), "frais");
  assert.equal(entrees.get(`${BASE}index.html`), "frais");
});

test("réseau en échec : repli sur le cache", async () => {
  const { gestionnaires } = await chargerServiceWorker("service-worker.js", {
    cacheInitial: { [`${BASE}apps/catalogue.json`]: "{\"applications\":[]}" },
    reseau: async () => { throw new Error("hors connexion"); },
  });
  const evenement = evenementFetch(`${BASE}apps/catalogue.json`);
  for (const fn of gestionnaires.fetch) fn(evenement);
  assert.equal(await (await evenement.reponse).text(), "{\"applications\":[]}");
});

test("réseau lent au-delà du délai : cache servi, mise à jour en arrière-plan", async () => {
  let resoudreReseau;
  const { gestionnaires, entrees } = await chargerServiceWorker("service-worker.js", {
    cacheInitial: { [`${BASE}index.html`]: "ancien" },
    reseau: () => new Promise((resoudre) => { resoudreReseau = resoudre; }),
  });
  const evenement = evenementFetch(`${BASE}index.html`);
  for (const fn of gestionnaires.fetch) fn(evenement);
  // Le délai de 2,5 s doit faire servir le cache sans attendre le réseau.
  assert.equal(await (await evenement.reponse).text(), "ancien");
  resoudreReseau(new Response("frais"));
  await evenement.attendreFond();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(entrees.get(`${BASE}index.html`), "frais");
});

test("asset immuable versionné : cache d'abord, réseau non sollicité", async () => {
  let appelsReseau = 0;
  const url = `${BASE}apps/calculatrice/app.js?v=0.13.12-beta.1`;
  const { gestionnaires } = await chargerServiceWorker("apps/calculatrice/service-worker.js", {
    cacheInitial: { [url]: "code-versionne" },
    reseau: async () => { appelsReseau += 1; return new Response("reseau"); },
  });
  const evenement = evenementFetch(url);
  for (const fn of gestionnaires.fetch) fn(evenement);
  assert.equal(await (await evenement.reponse).text(), "code-versionne");
  assert.equal(appelsReseau, 0);
});

test("gros moteur épinglé absent du cache : réseau puis mise en cache", async () => {
  const url = `${BASE}packages/calcul/vendor/nerdamer-2.1.0.js`;
  const { gestionnaires, entrees } = await chargerServiceWorker("apps/calculatrice/service-worker.js", {
    reseau: async () => new Response("moteur"),
  });
  const evenement = evenementFetch(url);
  for (const fn of gestionnaires.fetch) fn(evenement);
  assert.equal(await (await evenement.reponse).text(), "moteur");
  await evenement.attendreFond();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(entrees.get(url), "moteur");
});

test("navigation hors connexion : repli sur la coquille", async () => {
  const { gestionnaires } = await chargerServiceWorker("apps/calculatrice/service-worker.js", {
    cacheInitial: { [`${BASE}index.html`]: "coquille" },
    reseau: async () => { throw new Error("hors connexion"); },
  });
  const evenement = evenementFetch(`${BASE}apps/calculatrice/`, { mode: "navigate" });
  for (const fn of gestionnaires.fetch) fn(evenement);
  assert.equal(await (await evenement.reponse).text(), "coquille");
});

test("enregistrement anti-mélange partagé par toutes les applications", async () => {
  const [portail, calculatrice, musique, fichiers, editeur, helper] = await Promise.all([
    lire("app.js"),
    lire("apps/calculatrice/app.js"),
    lire("apps/compagnon-musique/app.js"),
    lire("apps/gestionnaire-fichiers/app.js"),
    lire("apps/editeur/app.js"),
    lire("packages/core/service-worker.js"),
  ]);
  for (const app of [portail, calculatrice, musique, fichiers, editeur]) {
    assert.match(app, /enregistrerServiceWorker\(\)/);
  }
  assert.match(helper, /updateViaCache: "none"/);
  assert.match(helper, /controllerchange/);
  assert.match(helper, /!avaitControleur \|\| rechargeFaite/);
  assert.match(helper, /enregistrement\.update\(\)/);
});
