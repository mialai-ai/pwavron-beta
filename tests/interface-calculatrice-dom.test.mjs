import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// DOM simulé minimal pour exécuter le vrai app.js de la calculatrice
// et cliquer réellement sur ses boutons, sans navigateur.
class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise;
    this.children = [];
    this.ecouteurs = {};
    this.attributs = {};
    this.dataset = {};
    this.hidden = false;
    this.checked = false;
    this.value = "";
    this.textContent = "";
    this.className = "";
    this.selectionStart = null;
    this.selectionEnd = null;
    this.classList = {
      classes: new Set(),
      toggle: (nom, force) => {
        if (force) this.classList.classes.add(nom);
        else this.classList.classes.delete(nom);
      },
    };
  }
  addEventListener(type, fn) { (this.ecouteurs[type] ??= []).push(fn); }
  click() { for (const fn of this.ecouteurs.click ?? []) fn(); }
  change() { for (const fn of this.ecouteurs.change ?? []) fn(); }
  append(...enfants) { this.children.push(...enfants); }
  replaceChildren() { this.children = []; }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  focus() {}
  setRangeText(texte, debut, fin) {
    this.value = this.value.slice(0, debut) + texte + this.value.slice(fin);
    this.selectionStart = this.selectionEnd = debut + texte.length;
  }
}

test("panneaux, pastilles et cos fonctionnent dans un DOM simulé", async () => {
  const html = await readFile(
    new URL("../apps/calculatrice/index.html", import.meta.url), "utf8");

  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const boutonsFermer = [...html.matchAll(/data-fermer="([^"]+)"/g)].map(([, cible]) => {
    const bouton = new ElementSimule("button");
    bouton.dataset.fermer = cible;
    return bouton;
  });

  const memoire = new Map();
  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  globalThis.document = {
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementSimule(balise),
    querySelectorAll: (selecteur) => (selecteur === "[data-fermer]" ? boutonsFermer : []),
  };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  globalThis.location = { reload() {} };

  await import(new URL("../apps/calculatrice/app.js?dom-simule=1", import.meta.url));

  const $ = (id) => parId.get(id);

  // Par défaut : simple seulement, cos masqué mais présent dans la grille.
  assert.equal($("pave-scientifique").hidden, true);
  assert.equal($("pave-formel").hidden, true);
  const etiquettes = $("pave-scientifique").children.map((b) => b.textContent);
  assert.equal(etiquettes[1], "cos");
  assert.ok(etiquettes.includes("sin") && etiquettes.includes("tan"));

  // Une touche sur la pastille Scientifique : cos devient visible.
  $("pastille-scientifique").click();
  assert.equal($("pave-scientifique").hidden, false);
  assert.equal($("pastille-scientifique").getAttribute("aria-pressed"), "true");
  assert.equal($("opt-scientifique").checked, true);
  assert.equal($("angle-rapide").hidden, false);
  const reglagesSauves = JSON.parse(memoire.get("pwavron-beta:calculatrice:reglages"));
  assert.equal(reglagesSauves.scientifique, true);

  // Toucher cos insère cos( dans l'expression.
  $("pave-scientifique").children[1].click();
  assert.equal($("expression").value, "cos(");

  // Formel : actions visibles, puis masquées au second toucher.
  $("pastille-formel").click();
  assert.equal($("pave-formel").hidden, false);
  const actions = $("pave-formel").children.map((b) => b.textContent);
  assert.ok(actions.includes("Dériver") && actions.includes("Résoudre"));
  $("pastille-formel").click();
  assert.equal($("pave-formel").hidden, true);

  // Panneau Réglages : ouverture, fermeture par le bouton, réouverture.
  assert.equal($("panneau-reglages").hidden, true);
  $("bouton-reglages").click();
  assert.equal($("panneau-reglages").hidden, false);
  assert.equal($("bouton-reglages").getAttribute("aria-expanded"), "true");
  boutonsFermer.find((b) => b.dataset.fermer === "panneau-reglages").click();
  assert.equal($("panneau-reglages").hidden, true);
  $("bouton-reglages").click();
  assert.equal($("panneau-reglages").hidden, false);
  $("bouton-reglages").click();
  assert.equal($("panneau-reglages").hidden, true);

  // Panneau Historique : ouverture et fermeture.
  $("bouton-historique").click();
  assert.equal($("historique-bloc").hidden, false);
  assert.equal($("bouton-historique").getAttribute("aria-expanded"), "true");
  boutonsFermer.find((b) => b.dataset.fermer === "historique-bloc").click();
  assert.equal($("historique-bloc").hidden, true);

  // La case Scientifique du panneau pilote la même grille et la pastille.
  $("opt-scientifique").checked = false;
  $("opt-scientifique").change();
  assert.equal($("pave-scientifique").hidden, true);
  assert.equal($("pastille-scientifique").getAttribute("aria-pressed"), "false");
});
