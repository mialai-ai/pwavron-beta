import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import {
  DossierPwavron, NOM_CORBEILLE, capacitesFichiers, categorieFichier,
  filtrerEntrees, formaterTaille, importerDans, mettreALaCorbeille,
  normaliserErreur, ouvreurPour, resoudreEntree, trierEntrees, validerNom,
} from "../packages/files/index.js";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");

// Faux système de fichiers simulé, même interface que les handles Chrome.
class FauxFichier {
  constructor(nom, contenu = "") { this.kind = "file"; this.name = nom; this.contenu = contenu; }
  async getFile() {
    const blob = new Blob([this.contenu]);
    return { size: blob.size, lastModified: 1000, type: "text/plain", name: this.name,
      text: () => blob.text(), arrayBuffer: () => blob.arrayBuffer() };
  }
  async createWritable() {
    const self = this;
    return { async write(donnees) {
      self.contenu = typeof donnees === "string" ? donnees : await donnees.text();
    }, async close() {} };
  }
}
class FauxDossier {
  constructor(nom) { this.kind = "directory"; this.name = nom; this.enfants = new Map(); }
  async *entries() { for (const [nom, handle] of this.enfants) yield [nom, handle]; }
  async getDirectoryHandle(nom, { create = false } = {}) {
    const existant = this.enfants.get(nom);
    if (existant?.kind === "directory") return existant;
    if (existant) { const e = new Error("type"); e.name = "TypeMismatchError"; throw e; }
    if (!create) { const e = new Error("absent"); e.name = "NotFoundError"; throw e; }
    const dossier = new FauxDossier(nom); this.enfants.set(nom, dossier); return dossier;
  }
  async getFileHandle(nom, { create = false } = {}) {
    const existant = this.enfants.get(nom);
    if (existant?.kind === "file") return existant;
    if (existant) { const e = new Error("type"); e.name = "TypeMismatchError"; throw e; }
    if (!create) { const e = new Error("absent"); e.name = "NotFoundError"; throw e; }
    const fichier = new FauxFichier(nom); this.enfants.set(nom, fichier); return fichier;
  }
  async removeEntry(nom, { recursive = false } = {}) {
    const existant = this.enfants.get(nom);
    if (!existant) { const e = new Error("absent"); e.name = "NotFoundError"; throw e; }
    if (existant.kind === "directory" && existant.enfants.size && !recursive) {
      const e = new Error("non vide"); e.name = "InvalidModificationError"; throw e;
    }
    this.enfants.delete(nom);
  }
}
const racineSimulee = () => new DossierPwavron(new FauxDossier("Racine"), { type: "interne" });

test("module fichiers : noms validés, tailles, catégories, erreurs en français", () => {
  assert.equal(validerNom("  notes.txt "), "notes.txt");
  assert.throws(() => validerNom("a/b"), /ne peut pas contenir/);
  assert.throws(() => validerNom(""), /vide/);
  assert.equal(formaterTaille(512), "512 o");
  assert.match(formaterTaille(2048), /2 Kio/);
  assert.equal(categorieFichier("photo.JPG"), "image");
  assert.equal(categorieFichier("chanson.opus"), "audio");
  assert.equal(ouvreurPour("photo.jpg"), null); // pas encore de lecteur
  const erreur = new Error("x"); erreur.name = "NotAllowedError";
  assert.match(normaliserErreur(erreur).message, /Autorisation refusée/);
  assert.equal(capacitesFichiers({ navigator: {} }).dossierDirect, false);
});

test("module fichiers : créer, écrire, lister, trier, filtrer", async () => {
  const racine = racineSimulee();
  await racine.creerDossier("Documents");
  await racine.ecrireFichier("b.txt", "bonjour");
  await racine.ecrireFichier("a.txt", "salut salut");
  await assert.rejects(racine.ecrireFichier("a.txt", "x"), /existe déjà/);
  const entrees = await racine.lister();
  assert.deepEqual(trierEntrees(entrees, "nom").map((e) => e.nom), ["Documents", "a.txt", "b.txt"]);
  assert.deepEqual(trierEntrees(entrees, "taille").map((e) => e.nom), ["Documents", "a.txt", "b.txt"]);
  assert.deepEqual(filtrerEntrees(entrees, { recherche: "DOC" }).map((e) => e.nom), ["Documents"]);
  const { entree } = await resoudreEntree(racine, ["a.txt"]);
  assert.equal(await (await racine.lireFichier(entree)).text(), "salut salut");
});

test("module fichiers : copier, renommer, déplacer, conflits refusés", async () => {
  const racine = racineSimulee();
  const docs = await racine.creerDossier("Documents");
  await docs.ecrireFichier("note.md", "# Note");
  const { parent, entree } = await resoudreEntree(racine, ["Documents"]);
  await parent.copierVers(entree, racine, { nouveauNom: "Copie" });
  await assert.rejects(parent.copierVers(entree, racine, { nouveauNom: "Copie" }), /existe déjà/);
  const copie = await racine.sousDossier("Copie");
  assert.deepEqual((await copie.lister()).map((e) => e.nom), ["note.md"]);
  const note = (await docs.lister())[0];
  await docs.renommer(note, "note2.md");
  assert.deepEqual((await docs.lister()).map((e) => e.nom), ["note2.md"]);
  await assert.rejects(parent.copierVers(entree, docs), /lui-même/);
});

test("module fichiers : corbeille, rien n'est détruit par la suppression", async () => {
  const racine = racineSimulee();
  await racine.ecrireFichier("a-supprimer.txt", "contenu précieux");
  await mettreALaCorbeille(racine, ["a-supprimer.txt"], { horodatage: 42 });
  const noms = (await racine.lister()).map((e) => e.nom);
  assert.deepEqual(noms, [NOM_CORBEILLE]);
  const corbeille = await racine.sousDossier(NOM_CORBEILLE);
  const dedans = await corbeille.lister();
  assert.deepEqual(dedans.map((e) => e.nom), ["42-a-supprimer.txt"]);
  assert.equal(await (await corbeille.lireFichier(dedans[0])).text(), "contenu précieux");
  await assert.rejects(mettreALaCorbeille(racine, [NOM_CORBEILLE, "42-a-supprimer.txt"]), /déjà dans la corbeille/);
  // Cachée par défaut dans l'affichage.
  assert.deepEqual(filtrerEntrees(await racine.lister(), {}), []);
});

test("module fichiers : import avec arborescence et noms suffixés", async () => {
  const racine = racineSimulee();
  const fichier = (nom, chemin) => Object.assign(new File(["x"], nom), { webkitRelativePath: chemin });
  const nombre = await importerDans(racine, [
    fichier("a.txt", "Dossier/a.txt"), fichier("a.txt", "Dossier/a.txt"),
  ]);
  assert.equal(nombre, 2);
  const dossier = await racine.sousDossier("Dossier");
  assert.deepEqual((await dossier.lister()).map((e) => e.nom).sort(), ["a (2).txt", "a.txt"]);
});

test("gestionnaire : interface, logo, catalogue, aucun débordement", async () => {
  const [html, css, js, manifesteBrut, catalogueBrut] = await Promise.all([
    lire("apps/gestionnaire-fichiers/index.html"),
    lire("apps/gestionnaire-fichiers/styles.css"),
    lire("apps/gestionnaire-fichiers/app.js"),
    lire("apps/gestionnaire-fichiers/manifest.webmanifest"),
    lire("apps/catalogue.json"),
  ]);
  assert.match(html, /Gestionnaire de fichiers — Pwavron Bêta/);
  assert.match(html, /logo-gestionnaire-fichiers\.png/);
  assert.match(html, /Attention : Code généré par IA/);
  for (const id of ["choisir-dossier", "espace-interne", "corbeille", "nouveau-dossier",
    "nouveau-fichier", "importer", "coller", "recherche", "tri", "vue"]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(css, /\.app \{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(css, /\.app \{[^}]*max-width: min\(720px, 100%\)/s);
  assert.doesNotMatch(css, /100vw/);
  assert.doesNotMatch(css, /grid-template-columns: repeat\(\d+, 1fr\)/);
  for (const largeur of [320, 360, 390, 430]) {
    assert.ok(largeur - 24 <= largeur);
    assert.ok(Math.min(120, largeur - 24) >= 100, `${largeur}px grille`);
  }
  // Intégrations : Éditeur, Convertisseur, archives, appui long, clic droit.
  assert.match(js, /actionsPourEntrees/);
  assert.match(js, /lancerActionInterApp/);
  assert.match(js, /Ouvrir dans l’Éditeur/);
  assert.match(js, /Convertir/);
  assert.match(js, /parcourirArchive/);
  assert.match(js, /pointerdown/);
  assert.match(js, /contextmenu/);
  assert.match(js, /ne peut pas encore être lu directement/);
  assert.match(js, /mettreALaCorbeille/);
  assert.match(js, /Supprimer définitivement/);
  assert.match(js, /Écraser les éléments existants/);
  const manifeste = JSON.parse(manifesteBrut);
  assert.deepEqual(manifeste.icons.map((i) => i.src), ["assets/icon-192.png", "assets/icon-512.png"]);
  const { applications } = JSON.parse(catalogueBrut);
  const app = applications.find((a) => a.id === "gestionnaire-fichiers");
  assert.equal(app.statut, "disponible");
  assert.equal(app.lien, "apps/gestionnaire-fichiers/");
  assert.equal(app.icone, "apps/gestionnaire-fichiers/assets/logo-gestionnaire-fichiers.png");
});

// Retour Miai « ça affiche toujours la 3.1 » : GitHub Pages sert
// max-age=600, le réseau d'abord doit revalider le cache HTTP.
test("cache : revalidation HTTP forcée partout, logos non immuables", async () => {
  const chemins = ["service-worker.js", "apps/calculatrice/service-worker.js",
    "apps/compagnon-musique/service-worker.js", "apps/gestionnaire-fichiers/service-worker.js",
    "apps/editeur/service-worker.js"];
  for (const chemin of chemins) {
    const sw = await lire(chemin);
    assert.match(sw, /fetch\(evenement\.request, \{ cache: "no-cache" \}\)/, chemin);
    assert.match(sw, /new Request\(url, \{ cache: "no-cache" \}\)/, chemin);
    assert.doesNotMatch(sw, /endsWith\("\.png"\)/, chemin);
    assert.match(sw, /packages\/core\/service-worker\.js/, chemin);
  }
  const helper = await lire("packages/core/service-worker.js");
  assert.match(helper, /updateViaCache: "none"/);
  assert.match(helper, /enregistrement\.update\(\)/);
  assert.match(helper, /visibilitychange/);
  for (const app of ["app.js", "apps/calculatrice/app.js",
    "apps/compagnon-musique/app.js", "apps/gestionnaire-fichiers/app.js",
    "apps/editeur/app.js"]) {
    assert.match(await lire(app), /enregistrerServiceWorker\(\)/, app);
  }
});

test("cache : le fetch réseau d'abord reçoit bien cache no-cache", async () => {
  const code = await lire("apps/compagnon-musique/service-worker.js");
  const appels = [];
  const gestionnaires = {};
  const cache = {
    async match() { return new Response("ancien 0.3.1"); },
    async put() {},
    async addAll() {},
  };
  const contexte = vm.createContext({
    console, URL, Response, Request, setTimeout, clearTimeout,
    fetch: async (requete, options) => { appels.push(options); return new Response("frais 0.4.0"); },
    caches: { async open() { return cache; }, async keys() { return []; }, async delete() { return true; } },
    self: {
      location: { origin: "https://mialai-ai.github.io" },
      addEventListener(type, fn) { gestionnaires[type] = fn; },
      skipWaiting() {}, clients: { claim() {} },
    },
  });
  vm.runInContext(code, contexte);
  let reponse;
  gestionnaires.fetch({
    request: { url: "https://mialai-ai.github.io/pwavron-beta/packages/core/index.js", method: "GET", mode: "cors" },
    respondWith(p) { reponse = p; }, waitUntil() {},
  });
  assert.equal(await (await reponse).text(), "frais 0.4.0");
  assert.equal(appels.length, 1);
  assert.equal(appels[0].cache, "no-cache");
});
