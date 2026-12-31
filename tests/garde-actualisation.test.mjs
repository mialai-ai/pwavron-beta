import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Retour de Miai du 2026-12-31, 22 h 13 : « sur toutes les apps, on
// peut actualiser (voir même actualisation de update automatique) sans
// confirmation avant save ». Aucun beforeunload dans la suite, et le
// rechargement sur controllerchange partait sans condition. Le garde
// partagé (packages/core/service-worker.js) est exercé ici avec de
// faux navigateur, document et service worker, état interrogé au moment
// venu comme dans les applications.

let compteur = 0;
async function chargerGarde() {
  compteur += 1;
  return import(`../packages/core/service-worker.js?garde=${compteur}`);
}

function fauxElement(balise) {
  return {
    balise, enfants: [], style: {}, textContent: "", type: "",
    append(...enfants) { this.enfants.push(...enfants); },
    addEventListener(type, fn) { (this.ecouteurs ??= {})[type] = fn; },
    setAttribute() {},
    remove() { this.retire = true; },
    boutons() {
      return this.enfants.flatMap((e) => [e, ...e.boutons?.() ?? []])
        .filter((e) => e.balise === "button");
    },
  };
}

function installerFauxNavigateur() {
  const ecouteursSw = {};
  const fenetre = {
    ecouteurs: {},
    rechargements: 0,
    addEventListener(type, fn) { this.ecouteurs[type] = fn; },
    document: {
      hidden: false,
      body: fauxElement("body"),
      createElement: (balise) => fauxElement(balise),
      addEventListener() {},
    },
  };
  fenetre.location = { reload: () => { fenetre.rechargements += 1; } };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      serviceWorker: {
        controller: {},
        ready: Promise.resolve(),
        addEventListener(type, fn) { ecouteursSw[type] = fn; },
        async register() {
          return {
            waiting: null, installing: null, active: {},
            addEventListener() {},
            async update() {},
          };
        },
      },
    },
  });
  globalThis.document = fenetre.document;
  globalThis.location = fenetre.location;
  return { fenetre, ecouteursSw };
}

function evenementBeforeUnload() {
  return {
    empeche: false,
    preventDefault() { this.empeche = true; },
  };
}

test("état modifié : beforeunload armé, mise à jour proposée sans recharger", async () => {
  const garde = await chargerGarde();
  const { fenetre, ecouteursSw } = installerFauxNavigateur();
  let modifie = true;
  let enregistrements = 0;
  garde.declarerTravailNonEnregistre(() => modifie
    ? { perdu: "modifications de « lettre.docx »",
        enregistrer: async () => { enregistrements += 1; modifie = false; } }
    : null, { fenetre });
  await garde.enregistrerServiceWorker("service-worker.js");

  const fermeture = evenementBeforeUnload();
  fenetre.ecouteurs.beforeunload(fermeture);
  assert.equal(fermeture.empeche, true, "confirmation avant fermeture");
  assert.match(fermeture.returnValue, /lettre\.docx/);

  ecouteursSw.controllerchange();
  assert.equal(fenetre.rechargements, 0, "aucun rechargement subi");
  const bandeau = fenetre.document.body.enfants[0];
  assert.ok(bandeau, "proposition de mise à jour affichée");
  const libelles = bandeau.boutons().map((b) => b.textContent);
  assert.deepEqual(libelles, [
    "Enregistrer puis recharger",
    "Recharger en perdant les modifications",
    "Plus tard",
  ]);
  await bandeau.boutons()[0].ecouteurs.click();
  assert.equal(enregistrements, 1);
  assert.equal(fenetre.rechargements, 1, "rechargement après enregistrement");
  ecouteursSw.controllerchange();
  assert.equal(fenetre.rechargements, 1, "jamais deux rechargements");
});

test("état propre : aucun avertissement, rechargement de mise à jour normal", async () => {
  const garde = await chargerGarde();
  const { fenetre, ecouteursSw } = installerFauxNavigateur();
  garde.declarerTravailNonEnregistre(() => null, { fenetre });
  await garde.enregistrerServiceWorker("service-worker.js");
  const fermeture = evenementBeforeUnload();
  fenetre.ecouteurs.beforeunload(fermeture);
  assert.equal(fermeture.empeche, false);
  ecouteursSw.controllerchange();
  assert.equal(fenetre.rechargements, 1);
  assert.equal(fenetre.document.body.enfants.length, 0, "pas de bandeau");
});

test("plus tard : la mise à jour s'applique dès l'état redevenu propre", async () => {
  const garde = await chargerGarde();
  const { fenetre, ecouteursSw } = installerFauxNavigateur();
  let modifie = true;
  garde.declarerTravailNonEnregistre(
    () => modifie ? { perdu: "image modifiée" } : null, { fenetre });
  await garde.enregistrerServiceWorker("service-worker.js");
  ecouteursSw.controllerchange();
  const bandeau = fenetre.document.body.enfants[0];
  bandeau.boutons().find((b) => b.textContent === "Plus tard")
    .ecouteurs.click();
  assert.equal(bandeau.retire, true);
  assert.equal(fenetre.rechargements, 0);
  modifie = false; // Miai enregistre de son côté
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(fenetre.rechargements, 1, "mise à jour appliquée après save");
});

test("recharger en perdant : un seul rechargement, choix explicite", async () => {
  const garde = await chargerGarde();
  const { fenetre, ecouteursSw } = installerFauxNavigateur();
  garde.declarerTravailNonEnregistre(
    () => ({ perdu: "onglets modifiés" }), { fenetre });
  await garde.enregistrerServiceWorker("service-worker.js");
  ecouteursSw.controllerchange();
  const bandeau = fenetre.document.body.enfants[0];
  bandeau.boutons()
    .find((b) => b.textContent.startsWith("Recharger en perdant"))
    .ecouteurs.click();
  assert.equal(fenetre.rechargements, 1);
  ecouteursSw.controllerchange();
  assert.equal(fenetre.rechargements, 1);
});

test("audit : chaque application et le portail déclarent leur état", async () => {
  const lire = (chemin) => readFile(
    new URL(`../${chemin}`, import.meta.url), "utf8");
  const attentes = {
    "app.js": /rien à perdre/,
    "apps/documents/app.js": /doc\?\.modifie/,
    "apps/editeur/app.js": /documents\.filter\(\(doc\) => doc\.modifie\)/,
    "apps/editeur-media/app.js": /items\.filter\(\(item\)=>item\.modifie\)/,
    "apps/convertisseur/app.js": /resultatEnregistre/,
    "apps/gestionnaire-fichiers/app.js": /operationFichierEnCours/,
    "apps/lecteur-multimedia/app.js": /Rien à protéger/,
    "apps/calculatrice/app.js": /rien à protéger/,
    "apps/compagnon-musique/app.js": /rien à protéger/,
  };
  for (const [chemin, motif] of Object.entries(attentes)) {
    const code = await lire(chemin);
    assert.match(code, /declarerTravailNonEnregistre/, chemin);
    assert.match(code, motif, chemin);
  }
});
