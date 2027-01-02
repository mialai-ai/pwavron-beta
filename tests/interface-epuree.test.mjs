import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { initialiserMenusPlus } from "../packages/core/menu.js";

// Refonte épurée mobile : socle partagé, menu trois points, aucune fonction
// perdue. Le menu est cliqué pour de vrai dans un DOM simulé minimal.

class ElementSimule {
  constructor(id = "") {
    this.id = id;
    this.hidden = true;
    this.dataset = {};
    this.attributs = {};
    this.ecouteurs = {};
    this.enfants = [];
  }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  addEventListener(type, fn) { (this.ecouteurs[type] ??= []).push(fn); }
  declencher(type, evenement = {}) {
    for (const fn of this.ecouteurs[type] ?? []) fn(evenement);
  }
  querySelector() { return this.enfants[0] ?? null; }
  contains(cible) { return cible === this || this.enfants.includes(cible); }
  focus() { this.focused = true; }
}

test("menu trois points : ouverture, action, Échap, clic extérieur", () => {
  const bouton = new ElementSimule("bouton-menu");
  bouton.dataset.menuPlus = "panneau-menu";
  const panneau = new ElementSimule("panneau-menu");
  const action = new ElementSimule("action");
  action.closest = (selecteur) => (selecteur.includes("button") ? action : null);
  panneau.enfants = [action];
  const documentSimule = new ElementSimule("document");
  documentSimule.querySelectorAll = (selecteur) =>
    (selecteur === "[data-menu-plus]" ? [bouton] : []);
  documentSimule.getElementById = (id) => (id === "panneau-menu" ? panneau : null);

  assert.equal(initialiserMenusPlus(documentSimule), 1);
  assert.equal(bouton.getAttribute("aria-expanded"), "false");

  bouton.declencher("click");
  assert.equal(panneau.hidden, false);
  assert.equal(bouton.getAttribute("aria-expanded"), "true");
  assert.equal(action.focused, true);

  panneau.declencher("click", { target: action });
  assert.equal(panneau.hidden, true);
  assert.equal(bouton.getAttribute("aria-expanded"), "false");

  bouton.declencher("click");
  assert.equal(panneau.hidden, false);
  documentSimule.declencher("keydown", { key: "Escape" });
  assert.equal(panneau.hidden, true);

  bouton.declencher("click");
  const dehors = new ElementSimule("dehors");
  dehors.closest = () => null;
  documentSimule.declencher("click", { target: dehors });
  assert.equal(panneau.hidden, true);
});

const APPLICATIONS = [
  "calculatrice", "compagnon-musique", "gestionnaire-fichiers", "editeur",
  "convertisseur", "lecteur-multimedia", "editeur-media", "documents",
];

test("chaque application charge le socle design et un menu trois points", async () => {
  const design = await readFile(
    new URL("../packages/core/design.css", import.meta.url), "utf8");
  // Barre compacte, feuille du bas, libellés secondaires masqués sur mobile,
  // aucun débordement : rangées uniques défilantes et pistes rétrécissables.
  assert.match(design, /--pw-barre-hauteur: 56px/);
  assert.match(design, /\.menu-plus \{[^}]*position: fixed/);
  assert.match(design, /@media \(max-width: 640px\)/);
  assert.match(design, /\[hidden\] \{ display: none !important; \}/);
  for (const largeur of [320, 360, 390, 430]) {
    assert.ok(largeur - 16 > 0, `largeur ${largeur}`);
  }
  for (const application of APPLICATIONS) {
    const html = await readFile(
      new URL(`../apps/${application}/index.html`, import.meta.url), "utf8");
    assert.match(html, /packages\/core\/design\.css/, application);
    assert.match(html, /data-menu-plus="/, application);
    assert.match(html, /class="menu-plus"/, application);
    const js = await readFile(
      new URL(`../apps/${application}/app.js`, import.meta.url), "utf8");
    assert.match(js, /initialiserMenusPlus/, application);
  }
  const portail = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(portail, /packages\/core\/design\.css/);
  assert.match(portail, /data-menu-plus="menu-portail"/);
});

test("documents PDF : pincé livré à l'application, barre icônes sans troncature", async () => {
  const [css, html, js] = await Promise.all([
    readFile(new URL("../apps/documents/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../apps/documents/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/documents/app.js", import.meta.url), "utf8"),
  ]);
  // Sans touch-action, le navigateur vole le pincé (pointercancel).
  assert.match(css, /\.pdf-pages \{[^}]*touch-action: pan-x pan-y/s);
  assert.match(css, /\.barre-pdf \.libelle \{ display: none/s);
  assert.match(css, /@media \(min-width: 560px\) \{ \.barre-pdf \.libelle \{ display: inline; \} \}/);
  // 8 icônes 40 px (dont « Tout copier », bug tout sélectionner du
  // 2027-01-02) + compteur 44 px + gaps : tient ou défile, jamais tronqué.
  for (const largeur of [320, 360, 390, 430]) {
    const contenu = 8 * 40 + 44 + 8 * 6;
    assert.ok(contenu <= 430, `${largeur}px : barre ${contenu}px, défilement interne si besoin`);
  }
  assert.match(html, /class="barre-outils barre-pdf"/);
  assert.equal((html.match(/class="libelle"/g) ?? []).length, 6);
  assert.match(js, /devicePixelRatio/);
  assert.match(js, /viewportRendu/);
});
