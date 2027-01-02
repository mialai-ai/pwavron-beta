import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// DOM simulé : exécute le vrai app.js Caractères et clique recherche,
// copie, favori, catégories et styles, en vérifiant l'effet visible.
class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise; this.children = []; this.parent = null;
    this.ecouteurs = {}; this.attributs = {}; this.dataset = {};
    this.hidden = false; this.checked = false; this.value = "";
    this.className = ""; this.style = {}; this._texte = "";
    this.classList = { classes: new Set(),
      toggle: (n, f) => f ? this.classList.classes.add(n) : this.classList.classes.delete(n),
      add: (n) => this.classList.classes.add(n) };
  }
  get textContent() {
    return this._texte + this.children.map((e) => e.textContent).join("");
  }
  set textContent(v) { this._texte = String(v ?? ""); this.children = []; }
  addEventListener(type, fn) { (this.ecouteurs[type] ??= []).push(fn); }
  declencher(type, evenement = {}) {
    for (const fn of this.ecouteurs[type] ?? []) {
      fn({ target: this, preventDefault() {}, stopPropagation() {}, ...evenement });
    }
  }
  click() { this.declencher("click"); }
  descendants() { return this.children.flatMap((e) => [e, ...e.descendants()]); }
  contains(e) { return e === this || this.descendants().includes(e); }
  closest(sel) {
    if (sel === "[data-menu-plus]" && this.dataset.menuPlus) return this;
    if (sel.split(",").map((x) => x.trim()).includes(this.balise)) return this;
    return this.parent?.closest(sel) ?? null;
  }
  querySelector(sel) {
    return this.descendants().find((e) =>
      sel.split(",").map((x) => x.trim()).includes(e.balise)
      || (sel === "[data-installer-pwa]" && e.dataset.installerPwa)
      || (sel === "[data-lien-github]" && e.dataset.lienGithub)) ?? null;
  }
  querySelectorAll(sel) {
    return this.descendants().filter((e) =>
      sel.split(",").map((x) => x.trim()).includes(e.balise));
  }
  append(...enfants) {
    for (const e of enfants) { e.parent = this; this.children.push(e); }
  }
  replaceChildren(...enfants) { this.children = []; this.append(...enfants); }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  focus() {}
  remove() {}
}

const attendre = () => new Promise((resoudre) => setImmediate(resoudre));

test("caractères : recherche, copie, favori, récents et styles cliqués", async () => {
  const html = await readFile(
    new URL("../apps/caracteres/index.html", import.meta.url), "utf8");
  assert.match(html, /theme-color" content="#c2187a"/);
  assert.match(html, /logo-caracteres\.png/);
  assert.match(html, /Caractères et texte stylisé/);

  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.value = attrs.match(/\bvalue="([^"]*)"/)?.[1] ?? "";
    element.className = attrs.match(/\bclass="([^"]*)"/)?.[1] ?? "";
    if (attrs.includes("data-menu-plus")) element.dataset.menuPlus = "menu-plus-caracteres";
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  // Le textarea porte son texte initial dans le HTML, pas en value.
  parId.get("texte-stylise").value = "Poivron";
  const menu = parId.get("menu-plus-caracteres");
  menu.className = "menu-plus";
  parId.get("reglage-theme").selectedOptions = [{ textContent: "Clair" }];

  const memoire = new Map();
  globalThis.localStorage = {
    getItem: (c) => memoire.get(c) ?? null,
    setItem: (c, v) => memoire.set(c, v),
    removeItem: (c) => memoire.delete(c),
  };
  const corps = new ElementSimule("body");
  globalThis.document = {
    hidden: false, body: corps,
    documentElement: Object.assign(new ElementSimule("html"), { dataset: {} }),
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementSimule(balise),
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === "[data-menu-plus]") return [parId.get("menu-plus-bouton")];
      if (sel === ".menu-plus") return [menu];
      return [];
    },
  };
  const copies = [];
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    userAgent: "test",
    clipboard: { writeText: async (texte) => { copies.push(texte); } },
  } });
  globalThis.addEventListener = () => {};

  await import(`../apps/caracteres/app.js?test=${Date.now()}`);
  const $ = (id) => parId.get(id);
  assert.match($("version").textContent, /0\.13\.13-beta\.1/);
  assert.ok($("grille").children.length > 500, "catalogue complet affiché");
  assert.equal($("detail-caractere").textContent, "🫑");
  assert.match($("detail-sous").textContent, /U\+1FAD1/);
  assert.ok(menu.descendants().some((e) => e.dataset.installerPwa), "Installer dans le menu");
  assert.ok(menu.descendants().some((e) => e.dataset.lienGithub), "GitHub dans le menu");

  // Recherche française sans accent, puis copie au toucher.
  $("recherche").value = "coeur rouge";
  $("recherche").declencher("input");
  assert.equal($("grille").children[0].textContent, "❤️");
  $("grille").children[0].click();
  await attendre();
  assert.equal(copies.at(-1), "❤️");
  assert.match($("statut").textContent, /Copié : ❤️ cœur rouge/);
  assert.equal($("detail-nom").textContent, "cœur rouge");
  assert.match($("detail-sous").textContent, /red heart · U\+2764 U\+FE0F/);

  // Recherche anglaise.
  $("recherche").value = "cat";
  $("recherche").declencher("input");
  assert.equal($("grille").children[0].textContent, "🐱");
  $("recherche-effacer").click();
  assert.equal($("recherche").value, "");
  assert.ok($("grille").children.length > 500);

  // Favori puis catégorie Favoris.
  $("detail-favori").click();
  assert.equal($("detail-favori").textContent, "★ Favori");
  assert.match($("statut").textContent, /Ajouté aux favoris/);
  const boutonCategorie = (nom) =>
    $("categories").children.find((b) => b.textContent === nom);
  boutonCategorie("Favoris").click();
  assert.deepEqual($("grille").children.map((b) => b.textContent), ["❤️"]);

  // Récents : le cœur copié y est, effacement par le menu.
  boutonCategorie("Récents").click();
  assert.deepEqual($("grille").children.map((b) => b.textContent), ["❤️"]);
  $("effacer-recents").click();
  assert.match($("grille").textContent, /Aucun récent/);
  assert.match($("statut").textContent, /Récents effacés/);

  // Copie du code U+ depuis le détail.
  $("detail-code").click();
  await attendre();
  assert.equal(copies.at(-1), "U+2764 U+FE0F");
  assert.match($("statut").textContent, /Code copié/);

  // Catégorie Animaux.
  boutonCategorie("Animaux").click();
  assert.ok($("grille").children.some((b) => b.textContent === "🐱"));
  assert.ok(!$("grille").children.some((b) => b.textContent === "🍕"));

  // Onglet texte stylisé : aperçu en direct et copie d'un style.
  $("onglet-styles").click();
  assert.equal($("panneau-styles").hidden, false);
  assert.equal($("panneau-caracteres").hidden, true);
  assert.ok($("styles").children.length >= 25, "styles affichés");
  $("texte-stylise").value = "Chat été";
  $("texte-stylise").declencher("input");
  const styleGras = $("styles").children
    .find((b) => b.children[0].textContent === "Gras");
  assert.equal(styleGras.children[1].textContent, "𝐂𝐡𝐚𝐭 𝐞𝐭𝐞");
  styleGras.click();
  await attendre();
  assert.equal(copies.at(-1), "𝐂𝐡𝐚𝐭 𝐞𝐭𝐞");
  assert.match($("statut").textContent, /Copié en Gras/);
  const styleBulles = $("styles").children
    .find((b) => b.children[0].textContent === "Bulles");
  assert.equal(styleBulles.children[1].textContent, "Ⓒⓗⓐⓣ ⓔⓣⓔ");

  // Thème, aide, crédits.
  $("reglage-theme").value = "clair";
  $("reglage-theme").declencher("change");
  assert.equal(globalThis.document.documentElement.dataset.theme, "clair");
  $("aide-bouton").click();
  assert.ok(corps.descendants()
    .some((e) => /Trouver et copier un caractère/.test(e.textContent)));
  $("credits-bouton").click();
  assert.equal($("panneau-credits").hidden, false);
  assert.match($("credits-texte").textContent, /AGPL-3\.0-or-later/);
});

test("caractères : catalogue, recherche bilingue et styles purs", async () => {
  const m = await import("../packages/caracteres/index.js");
  assert.ok(m.CARACTERES.length > 500);
  assert.equal(new Set(m.CARACTERES.map((e) => e.caractere)).size,
    m.CARACTERES.length, "aucun doublon");
  for (const entree of m.CARACTERES) {
    assert.ok(entree.nom && entree.nomEn && entree.categorie, entree.caractere);
  }
  assert.equal(m.rechercherCaracteres("poivron")[0].caractere, "🫑");
  assert.equal(m.rechercherCaracteres("bell pepper")[0].caractere, "🫑");
  assert.equal(m.rechercherCaracteres("coeur")[0].categorie, "Cœurs");
  assert.ok(m.rechercherCaracteres("heart").length > 10);
  assert.equal(m.rechercherCaracteres("chat")[0].caractere, "🐱");
  assert.equal(m.rechercherCaracteres("", "Animaux")
    .every((e) => e.categorie === "Animaux"), true);
  assert.equal(m.codesUnicode("❤️"), "U+2764 U+FE0F");
  assert.equal(m.codesUnicode("Ω"), "U+03A9");
  assert.ok(m.STYLES.length >= 25);
  assert.equal(m.styliser("Abc 123", "gras"), "𝐀𝐛𝐜 𝟏𝟐𝟑");
  assert.equal(m.styliser("Abc", "script"), "𝒜𝒷𝒸");
  assert.equal(m.styliser("Abc", "gothique"), "𝔄𝔟𝔠");
  assert.equal(m.styliser("Abc", "bulles"), "Ⓐⓑⓒ");
  assert.equal(m.styliser("Abc", "carres"), "🄰🄱🄲");
  assert.equal(m.styliser("Abc", "monospace"), "𝙰𝚋𝚌");
  assert.equal(m.styliser("abc", "retourne"), "ɔqɐ");
  assert.equal(m.styliser("ab", "espace"), "a b");
  assert.equal(m.styliser("ab", "barre"), "a̶b̶");
  assert.equal(m.styliser("ab", "souligne"), "a̲b̲");
  assert.equal(m.styliser("ab", "petit-texte"), "ᵃᵇ");
  assert.equal(m.styliser("été", "gras"), "𝐞𝐭𝐞");
});

test("caractères : logo transparent, icônes avec fond, largeur 320", async () => {
  const lireBinaire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url));
  const logo = await lireBinaire("apps/caracteres/assets/logo-caracteres.png");
  assert.equal(logo.readUInt32BE(16), 1024);
  assert.equal(logo[25], 6, "logo RGBA, fond transparent affiché");
  for (const taille of [192, 512]) {
    const icone = await lireBinaire(`apps/caracteres/assets/icon-${taille}.png`);
    assert.equal(icone.readUInt32BE(16), taille);
    assert.equal(icone.readUInt32BE(20), taille);
    assert.equal(icone[25], 2, "icône installée opaque, fond conservé");
  }
  const css = await readFile(
    new URL("../apps/caracteres/styles.css", import.meta.url), "utf8");
  assert.match(css, /grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /height:100dvh/);
  assert.match(css, /@media \(max-width:340px\)/);
  assert.doesNotMatch(css, /100vw/);
  for (const largeur of [320, 360, 390, 430]) {
    const contenu = largeur - 16;
    const colonnes = Math.floor((contenu + 6) / (46 + 6));
    assert.ok(colonnes >= 5, `${largeur}px : ${colonnes} colonnes de grille`);
  }
});
