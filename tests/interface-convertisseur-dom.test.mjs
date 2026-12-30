import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

// DOM simulé minimal pour exécuter le vrai app.js du Convertisseur et
// cliquer chaque bouton : panneaux, modules, choix de fichier,
// conversion réelle JSON vers CSV, téléchargement, vider.

class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise; this.children = []; this.ecouteurs = {};
    this.attributs = {}; this.dataset = {}; this.style = {};
    this.hidden = false; this.disabled = false; this.value = "";
    this.checked = false; this.href = ""; this.innerHTML = "";
    this.files = []; this._texte = ""; this._className = "";
    const self = this;
    this.classList = {
      classes: new Set(),
      add(nom) { this.classes.add(nom); self._className = [...this.classes].join(" "); },
      remove(nom) { this.classes.delete(nom); self._className = [...this.classes].join(" "); },
      toggle(nom, force) { force ? this.add(nom) : this.remove(nom); },
      contains(nom) { return this.classes.has(nom); },
    };
  }
  get className() { return this._className; }
  set className(valeur) {
    this._className = valeur;
    this.classList.classes = new Set(valeur.split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this.children.length
      ? this.children.map((e) => e.textContent).join(" ") : this._texte;
  }
  set textContent(valeur) { this._texte = String(valeur); this.children = []; }
  addEventListener(type, fn, options = {}) {
    (this.ecouteurs[type] ??= []).push({ fn, once: Boolean(options.once) });
  }
  emettre(type, evenement = {}) {
    const liste = [...(this.ecouteurs[type] ?? [])];
    this.ecouteurs[type] = liste.filter((e) => !e.once);
    for (const { fn } of liste) fn({ preventDefault() {}, target: this, ...evenement });
  }
  click() { if (!this.disabled) this.emettre("click"); }
  append(...enfants) { this.children.push(...enfants); }
  replaceChildren(...enfants) { this.children = [...enfants]; }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  descendants() { return this.children.flatMap((e) => [e, ...e.descendants()]); }
  querySelectorAll(selecteur) {
    return this.descendants().filter((e) => e.balise === selecteur);
  }
  querySelector(selecteur) { return this.querySelectorAll(selecteur)[0] ?? null; }
}

const attendre = async () => {
  for (let i = 0; i < 200; i++) await new Promise((r) => setTimeout(r, 5));
};

test("convertisseur : chaque bouton fonctionne, conversion JSON vers CSV réelle", async () => {
  const html = await readFile(
    new URL("../apps/convertisseur/index.html", import.meta.url), "utf8");
  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.value = attrs.match(/\bvalue="([^"]+)"/)?.[1] ?? "";
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const $ = (id) => parId.get(id);
  $("debit").value = "128000";
  $("largeur-max").value = "0";

  const memoire = new Map();
  memoire.set("pwavron-beta:demande-inter-app", JSON.stringify({
    action: "convertir", app: "convertisseur", source: "interne",
    racineNom: "Pwavron", pile: [],
    entrees: [{ nom: "personnes.json", segments: ["personnes.json"], kind: "file" }],
    nom: "personnes.json", segments: ["personnes.json"],
    retour: { app: "gestionnaire-fichiers", url: "../gestionnaire-fichiers/", pile: [] },
    horodatage: Date.now(),
  }));
  class FauxFichier {
    constructor(nom, contenu = "") { this.kind = "file"; this.name = nom; this.contenu = contenu; }
    async getFile() { return new File([this.contenu], this.name, { lastModified: 1000 }); }
    async createWritable() {
      const self = this;
      return {
        async write(donnees) {
          self.contenu = typeof donnees === "string" ? donnees
            : new Uint8Array(await donnees.arrayBuffer());
        },
        async close() {},
      };
    }
  }
  class FauxDossier {
    constructor(nom) { this.kind = "directory"; this.name = nom; this.enfants = new Map(); }
    ajouter(h) { this.enfants.set(h.name, h); return h; }
    async *entries() { for (const [nom, h] of this.enfants) yield [nom, h]; }
    async getDirectoryHandle(nom, { create = false } = {}) {
      const e = this.enfants.get(nom);
      if (e?.kind === "directory") return e;
      if (!create) { const err = new Error("absent"); err.name = "NotFoundError"; throw err; }
      return this.ajouter(new FauxDossier(nom));
    }
    async getFileHandle(nom, { create = false } = {}) {
      const e = this.enfants.get(nom);
      if (e?.kind === "file") return e;
      if (!create) { const err = new Error("absent"); err.name = "NotFoundError"; throw err; }
      return this.ajouter(new FauxFichier(nom));
    }
    async removeEntry(nom) { this.enfants.delete(nom); }
  }
  const racineOpfs = new FauxDossier("");
  const pwavron = racineOpfs.ajouter(new FauxDossier("Pwavron"));
  pwavron.ajouter(new FauxFichier("personnes.json", '[{"nom":"Ada","age":36}]'));
  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  const crees = [];
  globalThis.document = {
    hidden: false,
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => {
      const element = new ElementSimule(balise);
      crees.push(element);
      return element;
    },
    addEventListener() {},
  };
  Object.defineProperty(globalThis, "navigator", {
    value: { storage: { getDirectory: async () => racineOpfs } },
    configurable: true,
  });
  const base = new URL("../apps/convertisseur/", import.meta.url);
  globalThis.location = { href: base.href, reload() {} };

  const cacheModules = new Map();
  globalThis.caches = {
    async open() {
      return {
        async match(url) { return cacheModules.get(String(url)) ?? null; },
        async put(url, reponse) { cacheModules.set(String(url), reponse); },
        async delete(url) { return cacheModules.delete(String(url)); },
      };
    },
  };
  globalThis.fetch = async (url) => {
    const donnees = await readFile(fileURLToPath(String(url)));
    return { ok: true, status: 200, arrayBuffer: async () => donnees.buffer };
  };
  URL.createObjectURL = () => "blob:simule";
  URL.revokeObjectURL = () => {};

  await import(new URL("../apps/convertisseur/app.js?dom-simule=1", import.meta.url));
  await attendre();
  assert.match($("version").textContent, /0\.10\.0-beta\.1/);
  assert.match($("catalogue").textContent, /Opus/);
  assert.match($("catalogue").textContent, /LibreOffice/);
  assert.match($("catalogue").textContent, /7z/);
  // Demande du Gestionnaire chargée automatiquement, retour visible.
  assert.match($("file").textContent, /personnes\.json/);
  assert.equal($("barre-retour").hidden, false);
  assert.equal($("destination").value, "interne");
  $("vider").click();
  await attendre();

  // Panneaux Formats et Modules, ouverture et fermeture.
  $("catalogue-bouton").click();
  assert.equal($("panneau-catalogue").hidden, false);
  $("catalogue-fermer").click();
  assert.equal($("panneau-catalogue").hidden, true);
  $("modules-bouton").click();
  await attendre();
  assert.equal($("panneau-modules").hidden, false);
  assert.match($("modules").textContent, /Audio et vidéo/);
  assert.match($("modules").textContent, /Mo/);

  // Télécharger le module données, puis convertir un vrai fichier JSON.
  const boutonsModules = $("modules").descendants()
    .filter((e) => e.balise === "button");
  assert.ok(boutonsModules.length >= 4);
  boutonsModules[0].click(); // archives, partagé avec le Gestionnaire
  await attendre();
  assert.match($("statut").textContent, /installé/);
  const boutonsApres = $("modules").descendants().filter((e) => e.balise === "button");
  boutonsApres[1].click(); // données
  await attendre();
  assert.match($("statut").textContent, /installé/);
  $("modules-fermer").click();
  assert.equal($("panneau-modules").hidden, true);

  const contenu = '[{"nom":"Ada","age":36}]';
  const fichier = {
    name: "personnes.json", size: contenu.length, type: "application/json",
    text: async () => contenu,
    arrayBuffer: async () => new TextEncoder().encode(contenu).buffer,
  };
  $("entree-fichiers").files = [fichier];
  $("entree-fichiers").emettre("change");
  await attendre();
  assert.match($("file").textContent, /personnes\.json/);
  assert.equal($("convertir").disabled, false);

  // Choisir CSV comme sortie, convertir, télécharger le résultat.
  const select = $("file").descendants().find((e) => e.balise === "select");
  select.value = "csv";
  select.emettre("change");
  $("convertir").click();
  await attendre();
  assert.match($("file").textContent, /Terminé/);
  assert.match($("statut").textContent, /1 réussi/);
  const telecharger = $("file").descendants()
    .find((e) => e.balise === "button"
      && (e.getAttribute("aria-label") ?? "").startsWith("Télécharger"));
  assert.ok(telecharger);
  telecharger.click();
  await attendre();
  assert.ok(crees.some((e) => e.download === "personnes.csv"));

  // Enregistrer dans l'espace interne, puis conflit sans écrasement silencieux.
  const enregistrer = () => $("file").descendants()
    .find((e) => e.balise === "button"
      && (e.getAttribute("aria-label") ?? "").startsWith("Enregistrer"));
  enregistrer().click();
  assert.equal($("panneau-enregistrer").hidden, false);
  assert.equal($("enregistrer-nom").value, "personnes.csv");
  $("enregistrer-confirmer").click();
  await attendre();
  assert.ok(pwavron.enfants.has("personnes.csv"));
  enregistrer().click();
  $("enregistrer-confirmer").click();
  await attendre();
  assert.match($("enregistrer-info").textContent, /existe déjà/);
  assert.equal($("enregistrer-ecraser").hidden, false);
  $("enregistrer-ecraser").click();
  await attendre();
  assert.equal($("panneau-enregistrer").hidden, true);

  // Qualité, retirer, vider.
  $("qualite").value = "50";
  $("qualite").emettre("input");
  assert.match($("qualite-valeur").textContent, /50/);
  const retirer = $("file").descendants()
    .find((e) => e.balise === "button"
      && (e.getAttribute("aria-label") ?? "").startsWith("Retirer"));
  retirer.click();
  assert.equal($("convertir").disabled, true);
  $("entree-fichiers").files = [fichier];
  $("entree-fichiers").emettre("change");
  await attendre();
  $("vider").click();
  assert.match($("statut").textContent, /vidée/);

  // Charger depuis l'espace interne via le panneau Fichiers.
  $("charger-gestionnaire").click();
  assert.equal($("panneau-fichiers").hidden, false);
  $("source-interne").click();
  await attendre();
  const coches = $("source-liste").descendants().filter((e) => e.balise === "input");
  assert.ok(coches.length >= 2);
  coches[0].checked = true;
  coches[0].emettre("change");
  assert.equal($("source-charger").disabled, false);
  $("source-charger").click();
  await attendre();
  assert.equal($("panneau-fichiers").hidden, true);
  assert.equal($("convertir").disabled, false);
  $("vider").click();
  await attendre();

  // Conversion d'archives : ZIP chiffré vers 7z chiffré, même module partagé.
  const archives = await import("../packages/archives/index.js");
  const zipChiffre = await archives.creerArchive([
    { chemin: "secret.txt", donnees: new TextEncoder().encode("secret") },
  ], "zip", { motDePasse: "entree" });
  $("entree-fichiers").files = [{
    name: "secret.zip", size: zipChiffre.length, type: "application/zip",
    arrayBuffer: async () => zipChiffre.buffer.slice(
      zipChiffre.byteOffset, zipChiffre.byteOffset + zipChiffre.byteLength),
    text: async () => "",
  }];
  $("entree-fichiers").emettre("change");
  await attendre();
  const selectArchive = $("file").descendants().find((e) => e.balise === "select");
  selectArchive.value = "7z";
  selectArchive.emettre("change");
  $("mdp-entree").value = "entree";
  $("mdp-sortie").value = "sortie";
  $("mdp-entetes").checked = true;
  $("convertir").click();
  await attendre();
  assert.match($("file").textContent, /Terminé/, $("statut").textContent);
  assert.equal($("mdp-entree").value, ""); // jamais conservés
  assert.equal($("mdp-sortie").value, "");
});
