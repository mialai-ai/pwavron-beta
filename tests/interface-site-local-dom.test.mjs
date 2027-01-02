import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise; this.children = []; this.ecouteurs = {};
    this.attributs = {}; this.hidden = false; this._texte = "";
    this.srcdoc = ""; this.contentWindow = {};
    const self = this;
    this.classList = {
      classes: new Set(),
      toggle(nom, force) { force ? this.classes.add(nom) : this.classes.delete(nom); },
      contains(nom) { return this.classes.has(nom); },
    };
    void self;
  }
  get textContent() {
    return this.children.length
      ? this.children.map((e) => e.textContent).join(" ") : this._texte;
  }
  set textContent(valeur) { this._texte = String(valeur); this.children = []; }
  addEventListener(type, fn) { (this.ecouteurs[type] ??= []).push(fn); }
  click() { for (const fn of this.ecouteurs.click ?? []) fn({ target: this }); }
  append(...enfants) { this.children.push(...enfants); }
  replaceChildren(...enfants) { this.children = [...enfants]; }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
}

const attendre = async (n = 80) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 5));
};

test("lire le site : chaque bouton fonctionne, vrai mini-site interne", async () => {
  const html = await readFile(
    new URL("../apps/gestionnaire-fichiers/site.html", import.meta.url), "utf8");
  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const $ = (id) => parId.get(id);

  class FauxFichier {
    constructor(nom, contenu) { this.kind = "file"; this.name = nom; this.contenu = contenu; }
    async getFile() { return new File([this.contenu], this.name); }
  }
  class FauxDossier {
    constructor(nom) { this.kind = "directory"; this.name = nom; this.enfants = new Map(); }
    ajouter(h) { this.enfants.set(h.name, h); return h; }
    async *entries() { for (const [nom, h] of this.enfants) yield [nom, h]; }
    async getDirectoryHandle(nom) {
      const e = this.enfants.get(nom);
      if (e?.kind === "directory") return e;
      const err = new Error("absent"); err.name = "NotFoundError"; throw err;
    }
    async getFileHandle(nom) {
      const e = this.enfants.get(nom);
      if (e?.kind === "file") return e;
      const err = new Error("absent"); err.name = "NotFoundError"; throw err;
    }
  }
  const racineOpfs = new FauxDossier("");
  const pwavron = racineOpfs.ajouter(new FauxDossier("Pwavron"));
  const site = pwavron.ajouter(new FauxDossier("monsite"));
  site.ajouter(new FauxFichier("index.html",
    `<html><head><link rel="stylesheet" href="style.css"></head>
     <body><h1>Mon site</h1><img src="absente.png"></body></html>`));
  site.ajouter(new FauxFichier("style.css", "h1 { color: teal; }"));

  const memoire = new Map();
  memoire.set("pwavron-beta:demande-inter-app", JSON.stringify({
    action: "lire-site", appCible: "gestionnaire-fichiers",
    entrees: [{ nom: "index.html", kind: "file", segments: ["monsite", "index.html"] }],
    source: "interne", racineNom: "Espace interne", pile: ["monsite"],
    retour: { app: "gestionnaire-fichiers", url: "../gestionnaire-fichiers/", pile: ["monsite"] },
    horodatage: Date.now(),
  }));
  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  globalThis.document = {
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementSimule(balise),
  };
  Object.defineProperty(globalThis, "navigator", {
    value: { storage: { getDirectory: async () => racineOpfs } },
    configurable: true,
  });
  let navigation = "";
  globalThis.location = { reload() {} };
  Object.defineProperty(globalThis.location, "href", {
    get: () => navigation,
    set: (v) => { navigation = v; },
  });
  const ecouteursMessage = [];
  globalThis.addEventListener = (type, fn) => {
    if (type === "message") ecouteursMessage.push(fn);
  };

  await import(new URL("../apps/gestionnaire-fichiers/site.js?dom-simule=1", import.meta.url));
  await attendre();
  assert.match($("version").textContent, /0\.13\.12-beta\.1/);
  assert.equal($("titre").textContent, "index.html");
  assert.match($("cadre").srcdoc, /Mon site/);
  assert.match($("cadre").srcdoc, /color: teal/);
  assert.match($("statut").textContent, /lu en local/);
  assert.equal($("cadre").getAttribute("sandbox"), "allow-scripts");
  // Problème lisible : image absente listée, bouton bascule.
  assert.equal($("problemes-bouton").hidden, false);
  assert.match($("problemes").textContent, /absente\.png/);
  $("problemes-bouton").click();
  assert.equal($("problemes").hidden, true);
  $("problemes-bouton").click();
  assert.equal($("problemes").hidden, false);
  // Rechargement : relit le dossier.
  $("cadre").srcdoc = "";
  $("recharger").click();
  await attendre();
  assert.match($("cadre").srcdoc, /Mon site/);
  // Message d'une autre source ignoré.
  for (const fn of ecouteursMessage) {
    fn({ source: {}, data: { type: "pwavron-site-page", page: "page-1" } });
  }
  assert.match($("cadre").srcdoc, /Mon site/);
  // Retour au Gestionnaire.
  $("retour").click();
  assert.equal(navigation, "../gestionnaire-fichiers/");
});
