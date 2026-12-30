import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// DOM simulé minimal pour exécuter le vrai app.js de la calculatrice
// et cliquer réellement sur ses boutons, sans navigateur.
class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise;
    this.children = [];
    this.parent = null;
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
  click() {
    for (const fn of this.ecouteurs.click ?? []) {
      fn({ target: this, preventDefault() {}, stopPropagation() {} });
    }
    // Remontée simulée pour les actions du menu trois points.
    if (this.parent) {
      for (const fn of this.parent.ecouteurs.click ?? []) {
        fn({ target: this, preventDefault() {}, stopPropagation() {} });
      }
      for (const fn of ecouteursDocumentCalculatrice.click ?? []) {
        fn({ target: this, preventDefault() {}, stopPropagation() {} });
      }
    }
  }
  descendants() { return this.children.flatMap((e) => [e, ...e.descendants()]); }
  contains(element) { return element === this || this.descendants().includes(element); }
  closest(selecteur) {
    if (selecteur === "[data-menu-plus]" && this.dataset.menuPlus) return this;
    if (selecteur.split(",").map((x) => x.trim()).includes(this.balise)) return this;
    return this.parent?.closest(selecteur) ?? null;
  }
  querySelector(selecteur) {
    return this.descendants().find((e) =>
      selecteur.split(",").map((x) => x.trim()).includes(e.balise)) ?? null;
  }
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

const ecouteursDocumentCalculatrice = {};

test("panneaux, pastilles et cos fonctionnent dans un DOM simulé", async () => {
  const html = await readFile(
    new URL("../apps/calculatrice/index.html", import.meta.url), "utf8");

  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.dataset.menuPlus = attrs.match(/data-menu-plus="([^"]+)"/)?.[1];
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
  // Parenté du menu trois points, pour la remontée des clics.
  for (const id of ["bouton-historique", "bouton-reglages"]) {
    parId.get(id).parent = parId.get("menu-plus-calculatrice");
  }
  parId.get("menu-plus-calculatrice").children =
    ["bouton-historique", "bouton-reglages"].map((id) => parId.get(id));
  parId.get("menu-plus-bouton").parent = new ElementSimule("header");
  globalThis.document = {
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementSimule(balise),
    querySelectorAll: (selecteur) => (selecteur === "[data-fermer]" ? boutonsFermer
      : selecteur === "[data-menu-plus]" ? [parId.get("menu-plus-bouton")] : []),
    addEventListener: (type, fn) => { (ecouteursDocumentCalculatrice[type] ??= []).push(fn); },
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

  // Menu trois points : ouverture, choix Réglages, menu refermé,
  // panneau ouvert. Échap et clic extérieur referment aussi.
  assert.equal($("menu-plus-calculatrice").hidden, true);
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-calculatrice").hidden, false);
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "true");
  for (const fn of ecouteursDocumentCalculatrice.keydown ?? []) fn({ key: "Escape" });
  assert.equal($("menu-plus-calculatrice").hidden, true);
  $("menu-plus-bouton").click();
  for (const fn of ecouteursDocumentCalculatrice.click ?? []) {
    fn({ target: $("pave"), preventDefault() {}, stopPropagation() {} });
  }
  assert.equal($("menu-plus-calculatrice").hidden, true);

  // Panneau Réglages via le menu : ouverture, fermeture, réouverture.
  assert.equal($("panneau-reglages").hidden, true);
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-calculatrice").hidden, false);
  $("bouton-reglages").click();
  assert.equal($("menu-plus-calculatrice").hidden, true, "menu refermé après le choix");
  assert.equal($("panneau-reglages").hidden, false);
  assert.equal($("bouton-reglages").getAttribute("aria-expanded"), "true");
  boutonsFermer.find((b) => b.dataset.fermer === "panneau-reglages").click();
  assert.equal($("panneau-reglages").hidden, true);
  $("bouton-reglages").click();
  assert.equal($("panneau-reglages").hidden, false);
  $("bouton-reglages").click();
  assert.equal($("panneau-reglages").hidden, true);

  // Panneau Historique via le menu : ouverture et fermeture.
  $("menu-plus-bouton").click();
  $("bouton-historique").click();
  assert.equal($("menu-plus-calculatrice").hidden, true);
  assert.equal($("historique-bloc").hidden, false);
  assert.equal($("bouton-historique").getAttribute("aria-expanded"), "true");
  boutonsFermer.find((b) => b.dataset.fermer === "historique-bloc").click();
  assert.equal($("historique-bloc").hidden, true);

  // Effacer l'historique : effet visible, liste vidée et stockage nettoyé.
  $("bouton-historique").click();
  assert.equal($("historique-bloc").hidden, false);
  $("effacer-historique").click();
  assert.equal($("historique").children.length, 0);
  assert.equal(JSON.parse(memoire.get("pwavron-beta:calculatrice:historique")).length, 0);
  boutonsFermer.find((b) => b.dataset.fermer === "historique-bloc").click();
  assert.equal($("historique-bloc").hidden, true);

  // Retour arrière du champ : supprime le dernier caractère.
  $("expression").value = "12+3";
  $("retour-arriere").click();
  assert.equal($("expression").value, "12+");

  // La case Scientifique du panneau pilote la même grille et la pastille.
  $("opt-scientifique").checked = false;
  $("opt-scientifique").change();
  assert.equal($("pave-scientifique").hidden, true);
  assert.equal($("pastille-scientifique").getAttribute("aria-pressed"), "false");
});
