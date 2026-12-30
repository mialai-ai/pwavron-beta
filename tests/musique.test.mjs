import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  PRESETS, bornerBpm, centsEntre, creerTapTempo, dureeTemps,
  frequenceDepuisMidi, nomNoteMidi, noteDepuisFrequence, planMesure,
} from "../packages/musique/index.js";
import { PitchDetector } from "../packages/musique/vendor/pitchy-4.1.0.js";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");
const lireBinaire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url));

test("fréquence, note et cents", () => {
  assert.equal(frequenceDepuisMidi(69, 440), 440);
  assert.ok(Math.abs(frequenceDepuisMidi(60, 440) - 261.63) < 0.01);
  const la = noteDepuisFrequence(440, 440);
  assert.deepEqual([la.nom, la.octave, la.cents], ["La", 4, 0]);
  assert.equal(noteDepuisFrequence(466.16, 440).nom, "La♯");
  assert.equal(centsEntre(880, 440), 1200);
  assert.equal(noteDepuisFrequence(442, 442).cents, 0);
  assert.equal(nomNoteMidi(40), "Mi2");
});

test("presets d'instruments", () => {
  assert.deepEqual(PRESETS.guitare.cordes.map(nomNoteMidi), ["Mi2", "La2", "Ré3", "Sol3", "Si3", "Mi4"]);
  assert.deepEqual(PRESETS.violon.cordes.map(nomNoteMidi), ["Sol3", "Ré4", "La4", "Mi5"]);
  assert.equal(PRESETS.chromatique.cordes.length, 0);
});

test("métronome : plan, durée, bornes, tap tempo", () => {
  const plan = planMesure(4, 2);
  assert.equal(plan.length, 8);
  assert.equal(plan.filter((e) => e.accent).length, 1);
  assert.equal(plan.filter((e) => e.principal).length, 4);
  assert.equal(dureeTemps(60), 1);
  assert.equal(bornerBpm(500), 240);
  assert.equal(bornerBpm(10), 30);
  const tap = creerTapTempo();
  assert.equal(tap.frapper(0), null);
  tap.frapper(500); tap.frapper(1000);
  assert.equal(tap.frapper(1500), 120);
  assert.equal(tap.frapper(10000), null);
});

test("Pitchy détecte un La4 synthétique", () => {
  const echantillonnage = 44100;
  const tampon = new Float32Array(4096);
  for (let i = 0; i < tampon.length; i++) tampon[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / echantillonnage);
  const detecteur = PitchDetector.forFloat32Array(tampon.length);
  const [frequence, clarte] = detecteur.findPitch(tampon, echantillonnage);
  assert.ok(Math.abs(frequence - 440) < 2, `${frequence}`);
  assert.ok(clarte > 0.9, `${clarte}`);
});

test("interface : onglets visibles, largeur bornée, piano présent", async () => {
  const [html, css, js] = await Promise.all([
    lire("apps/compagnon-musique/index.html"),
    lire("apps/compagnon-musique/styles.css"),
    lire("apps/compagnon-musique/app.js"),
  ]);
  for (const onglet of ["Métronome", "Accordeur", "Diapason"]) assert.match(html, new RegExp(onglet));
  assert.match(html, /id="piano"/);
  assert.match(css, /\.app \{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(css, /\.app \{[^}]*max-width: min\(560px, 100%\)/s);
  // Onglets compacts du socle : trois parts égales, aucun défilement caché.
  assert.match(css, /header \.onglets > button \{[^}]*flex: 1 1 0/s);
  assert.match(css, /\.piano \{[^}]*repeat\(8, minmax\(0, 1fr\)\)/s);
  assert.doesNotMatch(css, /100vw/);
  assert.match(js, /getUserMedia/);
  assert.match(js, /visibilitychange/);
  for (const largeur of [320, 360, 390, 430]) {
    const contenu = largeur - 24;
    assert.ok((contenu - 12) / 3 >= 90, `${largeur}px onglet`);
    assert.ok((contenu - 21) / 8 >= 34, `${largeur}px touche blanche`);
  }
});

test("logo propre à l’Accordeur et métronome, catalogue et nom à jour", async () => {
  const [html, manifesteBrut, catalogueBrut, logo] = await Promise.all([
    lire("apps/compagnon-musique/index.html"),
    lire("apps/compagnon-musique/manifest.webmanifest"),
    lire("apps/catalogue.json"),
    lireBinaire("apps/compagnon-musique/assets/logo-compagnon-musique.png"),
  ]);
  assert.match(html, /rel="icon" type="image\/png" href="assets\/icon-192\.png"/);
  assert.match(html, /class="logo-app" src="assets\/logo-compagnon-musique\.png"/);
  assert.doesNotMatch(html, /logo-compagnon-musique\.svg/);
  assert.equal(logo.readUInt32BE(16), 1024);
  assert.equal(logo.readUInt32BE(20), 1024);
  const manifeste = JSON.parse(manifesteBrut);
  assert.equal(manifeste.name, "Accordeur et métronome — Pwavron Bêta");
  assert.equal(manifeste.short_name, "Accordeur");
  assert.deepEqual(manifeste.icons.map((i) => i.src), ["assets/icon-192.png", "assets/icon-512.png"]);
  const { applications } = JSON.parse(catalogueBrut);
  const app = applications.find((a) => a.id === "compagnon-musique");
  assert.equal(app.nom, "Accordeur et métronome");
  assert.equal(app.description, "Accordeur, métronome et diapason piano.");
  assert.equal(app.statut, "disponible");
  assert.equal(app.lien, "apps/compagnon-musique/");
  assert.equal(app.icone, "apps/compagnon-musique/assets/logo-compagnon-musique.png");
  for (const [chemin, taille] of [
    ["apps/compagnon-musique/assets/icon-192.png", 192],
    ["apps/compagnon-musique/assets/icon-512.png", 512],
  ]) {
    const png = await lireBinaire(chemin);
    assert.equal(png.readUInt32BE(16), taille, chemin);
    assert.equal(png.readUInt32BE(20), taille, chemin);
  }
});

test("cache de l’Accordeur et métronome : stratégie commune", async () => {
  const sw = await lire("apps/compagnon-musique/service-worker.js");
  assert.match(sw, /pwavron-beta-compagnon-musique-v19/);
  assert.match(sw, /DELAI_RESEAU_MS = 2500/);
  assert.match(sw, /reseauDabord/);
  assert.match(sw, /cacheDabord/);
  assert.match(sw, /packages\/musique\/index\.js/);
});

test("refonte épurée : retour icône, menu trois points, crédits déplacés", async () => {
  const [html, css, design, js] = await Promise.all([
    lire("apps/compagnon-musique/index.html"),
    lire("apps/compagnon-musique/styles.css"),
    lire("packages/core/design.css"),
    lire("apps/compagnon-musique/app.js"),
  ]);
  assert.ok(html.indexOf("styles.css?v=") < html.indexOf("packages/core/design.css?v="));
  assert.match(js, /initialiserMenusPlus/);
  assert.match(html, /class="retour"[^>]*aria-label="Retour au portail"[^>]*title="Retour au portail">[\s\S]*?<svg[\s\S]*?<span class="libelle">Portail<\/span>/);
  assert.match(css, /\.retour \.libelle \{ display: none; \}/);
  assert.match(html, /id="menu-plus-bouton" data-menu-plus="menu-plus-musique" aria-label="Plus d'actions"/);
  assert.match(html, /id="menu-plus-musique" class="menu-plus"[^>]*hidden>[\s\S]*?menu-groupe">À propos<[\s\S]*?id="menu-credits"/);
  // Crédits hors du pied permanent, dans le panneau du menu.
  const pied = html.match(/<footer>([\s\S]*?)<\/footer>/)[1];
  assert.doesNotMatch(pied, /Pitchy|Crédits/);
  assert.match(html, /id="panneau-credits"[\s\S]*?id="credits-fermer"[\s\S]*?Pitchy/);
  assert.match(design, /\.menu-plus \{/);
  // Largeurs : retour 40 + logo 38 + menu 40 + 3 écarts de 8 = 142 px
  // fixes, titre en min-width 0, onglets en trois parts égales.
  for (const largeur of [320, 360, 390, 430]) {
    const contenu = largeur - 24;
    assert.ok(contenu - 142 >= 150, `${largeur}px titre`);
    assert.ok((contenu - 12) / 3 >= 90, `${largeur}px onglet compact`);
  }
});

// DOM simulé minimal : exécute le vrai app.js, clique le menu trois
// points et chaque action déplacée, effet visible vérifié.
class ElementMusique {
  constructor(balise = "div") {
    this.balise = balise;
    this.children = [];
    this.parent = null;
    this.ecouteurs = {};
    this.attributs = {};
    this.dataset = {};
    this.style = {};
    this.hidden = false;
    this.checked = false;
    this.value = "";
    this.textContent = "";
    this.className = "";
    const self = this;
    this.classList = {
      classes: new Set(),
      add(nom) { this.classes.add(nom); },
      remove(nom) { this.classes.delete(nom); },
      toggle(nom, force) { force ? this.add(nom) : this.remove(nom); },
      contains(nom) { return this.classes.has(nom); },
    };
    void self;
  }
  addEventListener(type, fn) { (this.ecouteurs[type] ??= []).push(fn); }
  emettre(type, evenement = {}) {
    for (const fn of [...(this.ecouteurs[type] ?? [])]) {
      fn({ target: this, preventDefault() {}, stopPropagation() {}, ...evenement });
    }
  }
  click() {
    // Remontée simulée comme dans le navigateur : panneau puis document.
    this.emettre("click");
    this.parent?.emettre("click", { target: this });
    for (const fn of ecouteursDocumentMusique.click ?? []) {
      fn({ target: this, preventDefault() {}, stopPropagation() {} });
    }
  }
  append(...enfants) { this.children.push(...enfants); }
  replaceChildren(...enfants) { this.children = [...enfants]; }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  focus() {}
  setPointerCapture() {}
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
  querySelectorAll() { return []; }
}
const ecouteursDocumentMusique = {};

test("menu trois points et crédits fonctionnent dans un DOM simulé", async () => {
  const html = await readFile(
    new URL("../apps/compagnon-musique/index.html", import.meta.url), "utf8");
  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementMusique(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.dataset.menuPlus = attrs.match(/data-menu-plus="([^"]+)"/)?.[1];
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const $ = (id) => parId.get(id);
  // Parenté du panneau de menu, pour la remontée des clics.
  $("menu-credits").parent = $("menu-plus-musique");
  $("menu-plus-musique").children = [$("menu-credits")];

  const memoire = new Map();
  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  globalThis.document = {
    hidden: false,
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementMusique(balise),
    querySelectorAll: (selecteur) =>
      (selecteur === "[data-menu-plus]" ? [$("menu-plus-bouton")] : []),
    addEventListener: (type, fn) => { (ecouteursDocumentMusique[type] ??= []).push(fn); },
  };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  globalThis.location = { reload() {} };

  await import(new URL("../apps/compagnon-musique/app.js?dom-simule=1", import.meta.url));

  // Onglets compacts : chaque outil devient visible à un toucher.
  assert.equal($("panneau-metronome").hidden, false);
  $("onglet-accordeur").click();
  assert.equal($("panneau-accordeur").hidden, false);
  assert.equal($("panneau-metronome").hidden, true);
  assert.equal($("onglet-accordeur").getAttribute("aria-selected"), "true");
  $("onglet-diapason").click();
  assert.equal($("panneau-diapason").hidden, false);
  assert.equal($("piano").children.length, 13);
  $("octave-plus").click();
  assert.equal($("octave").textContent, "Octave 5");
  $("octave-moins").click();
  assert.equal($("octave").textContent, "Octave 4");
  $("onglet-metronome").click();
  $("bpm-plus").click();
  assert.equal(String($("bpm").textContent), "81");
  $("bpm-moins").click();
  assert.equal(String($("bpm").textContent), "80");

  // Menu trois points : ouverture, fermeture au second toucher.
  assert.equal($("menu-plus-musique").hidden, true);
  assert.equal($("panneau-credits").hidden, true);
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-musique").hidden, false);
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "true");
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-musique").hidden, true);
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "false");

  // Action déplacée : Crédits ouvre le panneau et referme le menu.
  $("menu-plus-bouton").click();
  $("menu-credits").click();
  assert.equal($("panneau-credits").hidden, false);
  assert.equal($("menu-credits").getAttribute("aria-expanded"), "true");
  assert.equal($("menu-plus-musique").hidden, true);
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "false");
  $("credits-fermer").click();
  assert.equal($("panneau-credits").hidden, true);
  assert.equal($("menu-credits").getAttribute("aria-expanded"), "false");

  // Échap et clic extérieur referment le menu.
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-musique").hidden, false);
  for (const fn of ecouteursDocumentMusique.keydown ?? []) fn({ key: "Escape" });
  assert.equal($("menu-plus-musique").hidden, true);
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-musique").hidden, false);
  for (const fn of ecouteursDocumentMusique.click ?? []) {
    fn({ target: $("panneau-metronome"), preventDefault() {}, stopPropagation() {} });
  }
  assert.equal($("menu-plus-musique").hidden, true);
});
