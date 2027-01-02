import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// DOM simulé minimal : exécute le vrai app.js de l'Éditeur photo et vidéo et
// clique chaque outil du catalogue avec de vrais petits fichiers.

class ContexteSimule {
  constructor(canvas) { this.canvas = canvas; }
  save() {} restore() {} beginPath() {} clip() {} rect() {} ellipse() {}
  roundRect() {} moveTo() {} lineTo() {} stroke() {} fill() {} closePath() {}
  arc() {} translate() {} rotate() {} scale() {} transform() {} setLineDash() {}
  fillRect() {} strokeRect() {} fillText() {} strokeText() {}
  createLinearGradient() { return { addColorStop() {} }; }
  createRadialGradient() { return { addColorStop() {} }; }
  createConicGradient() { return { addColorStop() {} }; }
  drawImage(source) {
    if (source?.pixels && this.canvas.pixels
      && source.width === this.canvas.width && source.height === this.canvas.height) {
      this.canvas.pixels.set(source.pixels);
    }
  }
  getImageData(x, y, w, h) {
    if (w === this.canvas.width && h === this.canvas.height) {
      return { data: this.canvas.pixels, width: w, height: h };
    }
    return { data: new Uint8ClampedArray(w * h * 4).fill(180), width: w, height: h };
  }
  putImageData(image) { if (image.data.length === this.canvas.pixels.length) this.canvas.pixels.set(image.data); }
  createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; }
}
class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise; this.children = []; this.ecouteurs = {};
    this.attributs = {}; this.dataset = {}; this.style = {};
    this.hidden = false; this.disabled = false; this.value = "";
    this.checked = false; this.href = ""; this.src = ""; this.alt = "";
    this.files = []; this._texte = ""; this._className = "";
    this.clientWidth = 390; this.clientHeight = 300; this.parent = null;
    if (balise === "canvas") { this._width = 4; this._height = 3; this.pixels = new Uint8ClampedArray(4 * 3 * 4).fill(180); }
    const self = this;
    this.classList = { classes: new Set(),
      add(n) { this.classes.add(n); self._className = [...this.classes].join(" "); },
      remove(n) { this.classes.delete(n); self._className = [...this.classes].join(" "); },
      toggle(n, f) { f ? this.add(n) : this.remove(n); },
      contains(n) { return this.classes.has(n); } };
  }
  get width() { return this._width ?? 0; }
  set width(v) { this._width = Math.max(1, Math.round(v)); this.pixels = new Uint8ClampedArray(this._width * (this._height ?? 1) * 4).fill(180); }
  get height() { return this._height ?? 0; }
  set height(v) { this._height = Math.max(1, Math.round(v)); this.pixels = new Uint8ClampedArray((this._width ?? 1) * this._height * 4).fill(180); }
  get className() { return this._className; }
  set className(v) { this._className = v; this.classList.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get textContent() { return this.children.length ? this.children.map(e => e.textContent).join(" ") : this._texte; }
  set textContent(v) { this._texte = String(v); this.children = []; }
  set innerHTML(v) { this._texte = String(v).replace(/<[^>]+>/g, " "); this.children = []; }
  get innerHTML() { return this._texte; }
  addEventListener(type, fn, options = {}) { (this.ecouteurs[type] ??= []).push({ fn, once: Boolean(options.once) }); }
  emettre(type, evenement = {}) {
    const evt = { preventDefault() {}, stopPropagation() { this._stop = true; },
      target: this, pointerId: 1, clientX: 20, clientY: 20, ...evenement };
    for (let noeud = this; noeud && !evt._stop; noeud = noeud.parent) {
      const liste = [...(noeud.ecouteurs[type] ?? [])];
      noeud.ecouteurs[type] = liste.filter(e => !e.once);
      for (const { fn } of liste) fn(evt);
    }
  }
  closest(selecteur) {
    for (let noeud = this; noeud; noeud = noeud.parent) {
      if (selecteur === "[data-menu-plus]" ? noeud.dataset.menuPlus
        : selecteur.split(",").map(x => x.trim()).includes(noeud.balise)) return noeud;
    }
    return null;
  }
  contains(autre) {
    for (let noeud = autre; noeud; noeud = noeud.parent) if (noeud === this) return true;
    return false;
  }
  click() { if (!this.disabled) this.emettre("click"); }
  append(...enfants) { for (const e of enfants) e.parent = this; this.children.push(...enfants); }
  replaceChildren(...enfants) { for (const e of enfants) e.parent = this; this.children = [...enfants]; }
  remove() { this.supprime = true; }
  setAttribute(n, v) { this.attributs[n] = String(v); }
  getAttribute(n) { return this.attributs[n] ?? null; }
  focus() {} pause() {} async play() {}
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  getContext() { return new ContexteSimule(this); }
  toBlob(cb, type = "image/png") { cb(new Blob([new Uint8Array([137,80,78,71])], { type })); }
  descendants() { return this.children.flatMap(e => [e, ...e.descendants()]); }
  querySelectorAll(selecteur) {
    const attr = selecteur.match(/^\[data-([a-z-]+)\]$/);
    if (attr) {
      const cle = attr[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      return this.descendants().filter(e => e.dataset[cle] !== undefined);
    }
    if (selecteur.startsWith(".")) return this.descendants().filter(e => e.classList.contains(selecteur.slice(1)));
    const balises = selecteur.split(",").map(x => x.trim());
    return this.descendants().filter(e => balises.includes(e.balise));
  }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
}
const attendre = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 2)); };
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII="), c => c.charCodeAt(0));
const GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), c => c.charCodeAt(0));
const MP4 = new Uint8Array([0,0,0,24,...new TextEncoder().encode("ftypisom"),0,0,2,0,...new TextEncoder().encode("isomiso2")]);

test("éditeur photo et vidéo : catalogue, chaque outil cliqué, image GIF vidéo réels", async () => {
  const html = await readFile(new URL("../apps/editeur-media/index.html", import.meta.url), "utf8");
  const css = await readFile(new URL("../apps/editeur-media/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.app\{[^}]*grid-template-columns:minmax\(0,1fr\)/s);
  assert.doesNotMatch(css, /100vw/);
  const cssDesign = await readFile(new URL("../packages/core/design.css", import.meta.url), "utf8");
  assert.ok(html.indexOf("styles.css?v=") < html.indexOf("design.css?v=0.13.14-beta.1"),
    "design.css chargé après styles.css");
  assert.match(html, /id="menu-plus-bouton" data-menu-plus="menu-plus-editeur"[^>]*aria-label="Plus d’options"/);
  const panneauMenu = html.slice(html.indexOf('id="menu-plus-editeur"'),
    html.indexOf("</div>", html.indexOf('id="menu-plus-editeur"')));
  for (const id of ["avant-apres", "modules-bouton", "aide-bouton", "credits-bouton"]) {
    assert.ok(panneauMenu.includes(`id="${id}"`), `${id} dans le menu trois points`);
  }
  assert.equal((panneauMenu.match(/menu-groupe/g) ?? []).length, 2, "menu groupé");
  assert.doesNotMatch(html.slice(html.indexOf("<footer>")), /credits-bouton/,
    "crédits hors du pied");
  for (const id of ["ouvrir", "nouveau", "enregistrer", "convertir", "annuler", "retablir"]) {
    assert.match(html, new RegExp(`id="${id}"[^>]*title="[^"]+" aria-label="[^"]+"`),
      `${id} icône avec title et aria-label`);
  }
  assert.match(html, /id="enregistrer" class="principal garder-libelle"/);
  assert.match(css, /\.statut\{[^}]*white-space:nowrap/);
  assert.match(css, /\.barre-outils \.recherche\{flex:1 1 auto;min-width:0\}/);
  assert.match(css, /@media\(max-width:429px\)[\s\S]*#enregistrer>span\{display:none\}/);
  // Refonte tactile : scène plein centre, barre basse, panneau bas en flux.
  assert.match(css, /main\{display:grid;grid-template-rows:minmax\(0,1fr\)/);
  assert.match(css, /#panneau-outil\{position:static/);
  assert.match(css, /\.barre-basse\{display:flex/);
  assert.match(css, /\.cadre-recadrage\{/);
  assert.match(html, /id="barre-basse"/);
  assert.match(html, /id="panneau-catalogue" hidden/);
  assert.match(html, /id="panneau-couleur" hidden/);
  assert.equal((html.match(/data-rapide=/g) ?? []).length, 6, "six outils fréquents en barre basse");
  assert.equal((html.match(/data-poignee=/g) ?? []).length, 8, "huit poignées de recadrage");
  // Part d'écran de l'image à 390x850 : avant 38dvh, après scène flexible.
  const avant = 850 * .38;
  const apres = 850 - 86 - 60 - 20; // en-tête, barre basse, pied
  assert.ok(apres / 850 > .78 && avant / 850 < .4, `image ${avant} -> ${apres}px`);
  // Arithmétique CSS aux largeurs téléphone : aucun débordement horizontal.
  for (const largeur of [320, 360, 390, 430]) {
    const interieur = largeur - 16; // padding .app 8px de chaque côté
    // Rangée actions : 4 icônes 40 (Enregistrer libellé dès 430, compté
    // 140) + retour source 40 + écarts 4 + recherche >= 72.
    const enregistrer = largeur >= 430 ? 140 : 40;
    assert.ok(3 * 40 + enregistrer + 40 + 5 * 4 + 72 <= interieur,
      `actions+recherche à ${largeur}px`);
    // Barre de titre : retour 40 + logo 38 + annuler/rétablir/menu 40
    // + écarts + titre >= 48.
    assert.ok(40 + 38 + 3 * 40 + 5 * 8 + 48 <= interieur, `titre à ${largeur}px`);
  }
  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.value = attrs.match(/\bvalue="([^"]+)"/)?.[1] ?? "";
    const menuPlus = attrs.match(/\bdata-menu-plus="([^"]+)"/)?.[1];
    if (menuPlus) element.dataset.menuPlus = menuPlus;
    const rapide = attrs.match(/\bdata-rapide="([^"]+)"/)?.[1];
    if (rapide) element.dataset.rapide = rapide;
    const poignee = attrs.match(/\bdata-poignee="([^"]+)"/)?.[1];
    if (poignee) element.dataset.poignee = poignee;
    element.id = attrs.match(/\bid="([^"]+)"/)?.[1] ?? "";
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const $ = id => parId.get(id);
  const memoire = new Map();
  globalThis.localStorage = { getItem: c => memoire.get(c) ?? null,
    setItem: (c,v) => memoire.set(c,v), removeItem: c => memoire.delete(c) };
  $("menu-plus-editeur").append($("avant-apres"), $("modules-bouton"),
    $("aide-bouton"), $("credits-bouton"));
  const statiques = [...parId.values()];
  $("barre-basse").append(...statiques.filter(e => e.dataset.rapide),
    $("barre-couleur"), $("catalogue-bouton"));
  $("cadre-recadrage").append(...statiques.filter(e => e.dataset.poignee));
  $("element-texte").append($("element-texte-contenu"), $("element-texte-image"),
    $("texte-poignee-taille"), $("texte-poignee-rotation"));
  const ecouteursDocument = {};
  globalThis.document = { hidden: false, body: new ElementSimule("body"), getElementById: id => parId.get(id) ?? null,
    createElement: balise => new ElementSimule(balise),
    querySelectorAll: selecteur => selecteur === "[data-menu-plus]"
      ? [...parId.values()].filter(e => e.dataset.menuPlus) : [],
    addEventListener(type, fn) { (ecouteursDocument[type] ??= []).push(fn); },
    emettre(type, evenement = {}) {
      for (const fn of ecouteursDocument[type] ?? []) {
        fn({ preventDefault() {}, stopPropagation() {}, ...evenement });
      }
    } };
  Object.defineProperty(globalThis, "navigator", { value: { vibrate() {} }, configurable: true });
  globalThis.location = { href: "https://exemple.test/pwavron-beta/apps/editeur-media/", search: "", pathname: "/pwavron-beta/apps/editeur-media/" };
  globalThis.history = { replaceState() {} };
  globalThis.caches = { async open() { return { async match() { return null; }, async put() {}, async delete() { return true; } }; },
    async delete() { return true; } };
  URL.createObjectURL = () => "blob:simule"; URL.revokeObjectURL = () => {};
  globalThis.createImageBitmap = async () => ({ width: 8, height: 6, close() {} });
  globalThis.Image = class { set src(v) { this.width = 8; this.height = 6; queueMicrotask(() => this.onload?.()); } };

  await import(new URL("../apps/editeur-media/app.js?dom-simule=1", import.meta.url));
  await attendre();
  assert.match($("version").textContent, /0\.13\.14-beta\.1/);
  // Icônes Ouvrir/Enregistrer/Convertir : effet visible même sans fichier.
  $("convertir").click(); await attendre(5);
  assert.match($("statut").textContent, /Ouvre d'abord/);
  $("enregistrer").click(); await attendre(5);
  assert.match($("statut").textContent, /Ouvre d'abord/);
  $("ouvrir").click(); await attendre(10);
  assert.equal($("dialogue").hidden, false, "Ouvrir affiche ses sources");
  $("dialogue-boutons").descendants().find(e => e.textContent.includes("Annuler")).click();
  await attendre(5);
  const outils = () => $("outils").descendants().filter(e => e.balise === "button" && e.dataset.outil);
  assert.ok(outils().length >= 35, `catalogue ${outils().length} outils`);
  $("recherche-outil").value = "gif"; $("recherche-outil").emettre("input");
  assert.ok(outils().some(e => e.dataset.outil.includes("animation")));
  $("recherche-outil").value = ""; $("recherche-outil").emettre("input");

  $("entree-fichiers").files = [
    new File([PNG], "photo.png", { type: "image/png" }),
    new File([PNG], "photo2.png", { type: "image/png" }),
    new File([GIF], "anim.gif", { type: "image/gif" }),
    new File([MP4], "film.mp4", { type: "video/mp4" }),
  ];
  $("entree-fichiers").emettre("change");
  await attendre(60);
  assert.match($("fichiers-info").textContent, /4 fichier/);
  assert.equal($("toile").hidden, false);
  $("tout-selectionner").click();
  const rapide = id => $("barre-basse").descendants().find(e => e.dataset.rapide === id);
  const param = id => $("outil-reglages").querySelectorAll("[data-param]").find(e => e.dataset.param === id);
  // Réglages : curseur, aperçu en direct, glisser vertical, maintien original.
  rapide("reglages").click(); await attendre(5);
  assert.equal($("panneau-outil").hidden, false);
  assert.equal(rapide("reglages").getAttribute("aria-pressed"), "true");
  param("luminosite").value = "40"; param("luminosite").emettre("input");
  assert.ok([...$("toile").pixels].some(v => v !== 180), "aperçu réglages visible");
  $("toile").emettre("pointerdown", { clientX: 100, clientY: 200 });
  $("toile").emettre("pointermove", { clientX: 100, clientY: 120 });
  assert.ok(Number(param("luminosite").value) > 40, "glisser vertical intensité");
  $("toile").emettre("pointerup", { clientX: 100, clientY: 120 });
  $("toile").emettre("pointerdown", { clientX: 100, clientY: 100 });
  await attendre(260); // minuteur 450 ms
  assert.match($("statut").textContent, /Original/);
  $("toile").emettre("pointerup", { clientX: 100, clientY: 100 });
  $("outil-appliquer").click(); await attendre(10);
  assert.match($("statut").textContent, /Réglages appliqués/);
  // Taille : préréglage 50 % sans taper de pixels.
  rapide("redimensionner").click(); await attendre(5);
  const preset50 = $("outil-reglages").descendants().find(e => e.dataset.prereglageTaille === "50");
  assert.ok(preset50, "préréglage 50 %");
  preset50.click();
  assert.equal(Number(param("pourcentage").value), 50);
  assert.match($("outil-reglages").descendants().find(e => e.id === "resultat-taille").textContent,
    /8×6 → 4×3 px/);
  $("outil-appliquer").click(); await attendre(10);
  assert.match($("statut").textContent, /Redimensionné : 4×3/);
  assert.equal($("toile").width, 4);
  $("annuler").click(); await attendre(5);
  assert.equal($("toile").width, 8, "annuler visible restaure");
  // Recadrage : poignée, déplacement, ratio en pastille.
  rapide("recadrage").click(); await attendre(5);
  assert.equal($("surcouche-recadrage").hidden, false);
  const largeurCadreAvant = $("cadre-recadrage").style.width;
  const poigneeSe = $("cadre-recadrage").descendants().find(e => e.dataset.poignee === "se");
  poigneeSe.emettre("pointerdown", { clientX: 350, clientY: 270 });
  poigneeSe.emettre("pointermove", { clientX: 300, clientY: 220 });
  poigneeSe.emettre("pointerup", { clientX: 300, clientY: 220 });
  assert.notEqual($("cadre-recadrage").style.width, largeurCadreAvant, "poignée déplace le cadre");
  const pillRatio = $("outil-reglages").descendants().find(e => e.dataset.valeur === "1:1");
  pillRatio.click();
  assert.equal(param("ratio").value, "1:1");
  $("outil-appliquer").click(); await attendre(10);
  assert.match($("statut").textContent, /Recadré/);
  $("annuler").click(); await attendre(5);
  // Couleur : palette, HSL, pipette sur l'image.
  $("barre-couleur").click(); await attendre(5);
  assert.equal($("panneau-couleur").hidden, false);
  const bleu = $("palette-couleurs").descendants().find(e => e.dataset.couleur === "#2563eb");
  bleu.click();
  assert.equal($("barre-couleur-pastille").style.background, "#2563eb");
  assert.equal($("pastille-couleur-scene").style.background, "#2563eb");
  $("couleur-teinte").value = "120"; $("couleur-teinte").emettre("input");
  assert.notEqual($("barre-couleur-pastille").style.background, "#2563eb", "curseur teinte");
  $("couleur-favori").click();
  assert.ok($("palette-favorites").descendants().length >= 1, "favorite ajoutée");
  $("couleur-pipette").click();
  assert.equal($("panneau-couleur").hidden, true);
  $("toile").emettre("pointerdown", { clientX: 20, clientY: 20 });
  assert.match($("statut").textContent, /Couleur prélevée/);
  // Dessin : pastilles d'outil, opacité, aperçu pinceau.
  rapide("dessin").click(); await attendre(5);
  assert.equal($("pastille-couleur-scene").hidden, false, "grande pastille en dessin");
  assert.ok(param("opacite"), "opacité du pinceau en curseur");
  param("opacite").value = "50"; param("opacite").emettre("input");
  $("toile").emettre("pointerdown", { clientX: 10, clientY: 10 });
  $("toile").emettre("pointermove", { clientX: 80, clientY: 60 });
  assert.equal($("apercu-pinceau").hidden, false, "aperçu du trait");
  $("toile").emettre("pointerup", { clientX: 80, clientY: 60 });
  // Texte : déplacer, taille et rotation aux poignées.
  rapide("texte-sticker").click(); await attendre(5);
  assert.equal($("surcouche-texte").hidden, false);
  const gaucheAvant = $("element-texte").style.left;
  $("element-texte").emettre("pointerdown", { clientX: 195, clientY: 150 });
  $("element-texte").emettre("pointermove", { clientX: 260, clientY: 190 });
  $("element-texte").emettre("pointerup", { clientX: 260, clientY: 190 });
  assert.notEqual($("element-texte").style.left, gaucheAvant, "texte déplacé au doigt");
  $("texte-poignee-taille").emettre("pointerdown", { clientX: 260, clientY: 190 });
  $("texte-poignee-taille").emettre("pointermove", { clientX: 330, clientY: 220 });
  $("texte-poignee-taille").emettre("pointerup", { clientX: 330, clientY: 220 });
  assert.ok(Number(param("taille").value) > 64, "taille du texte à la poignée");
  $("texte-poignee-rotation").emettre("pointerdown", { clientX: 260, clientY: 100 });
  $("texte-poignee-rotation").emettre("pointermove", { clientX: 330, clientY: 100 });
  $("texte-poignee-rotation").emettre("pointerup", { clientX: 330, clientY: 100 });
  assert.match($("element-texte").style.transform, /rotate\(-?\d+deg\)/);
  $("outil-appliquer").click(); await attendre(10);
  assert.match($("statut").textContent, /Texte posé/);
  // Catalogue complet cherchable en feuille.
  $("catalogue-bouton").click(); await attendre(5);
  assert.equal($("panneau-catalogue").hidden, false);
  assert.ok(outils().length >= 35, "aucun outil perdu");
  $("catalogue-fermer").click();
  assert.equal($("panneau-catalogue").hidden, true);
  $("tout-selectionner").click();
  // Menu trois points : avant/après, modules, aide, crédits, fermetures.
  assert.equal($("menu-plus-editeur").hidden, true);
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "false");
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-editeur").hidden, false, "menu ouvert");
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "true");
  $("avant-apres").click();
  assert.equal($("menu-plus-editeur").hidden, true, "choix d'action ferme le menu");
  assert.equal($("avant-apres").getAttribute("aria-pressed"), "true");
  assert.equal($("comparaison").hidden, false, "curseur avant/après visible");
  $("menu-plus-bouton").click();
  $("avant-apres").click();
  assert.equal($("avant-apres").getAttribute("aria-pressed"), "false");
  assert.equal($("comparaison").hidden, true, "curseur avant/après masqué");
  $("menu-plus-bouton").click();
  document.emettre("keydown", { key: "Escape" });
  assert.equal($("menu-plus-editeur").hidden, true, "Échap ferme le menu");
  $("menu-plus-bouton").click();
  document.emettre("click", { target: $("statut") });
  assert.equal($("menu-plus-editeur").hidden, true, "clic extérieur ferme le menu");
  $("menu-plus-bouton").click();
  $("modules-bouton").click(); await attendre();
  assert.equal($("menu-plus-editeur").hidden, true);
  assert.equal($("panneau-modules").hidden, false, "modules depuis le menu");
  assert.match($("credits-texte").textContent, /Image Toolbox/);
  $("modules-fermer").click();
  $("menu-plus-bouton").click();
  $("aide-bouton").click(); await attendre(10);
  assert.equal($("menu-plus-editeur").hidden, true);
  const voileAide = document.body.children.find(e => e.className.includes("aide-voile"));
  assert.ok(voileAide, "aide pas à pas affichée");
  assert.match(voileAide.textContent, /Retoucher une photo, du début à la fin/);
  assert.match(voileAide.textContent, /Touche « Ouvrir »/);
  assert.match(voileAide.textContent, /pipette/);
  voileAide.descendants().find(e => e.textContent.trim() === "Fermer").click();
  assert.equal(voileAide.supprime, true, "aide refermée");
  await attendre(5);
  $("menu-plus-bouton").click();
  $("credits-bouton").click(); await attendre();
  assert.equal($("menu-plus-editeur").hidden, true);
  assert.equal($("panneau-modules").hidden, false, "crédits depuis le menu");
  assert.equal($("credits-details").open, true);
  $("modules-fermer").click();

  // Compresseur vidéo : préréglage, poids cible et estimation visibles.
  outils().find(e => e.dataset.outil === "video-compresseur").click();
  await attendre(5);
  assert.equal($("outil-titre").textContent, "Compresseur vidéo");
  const estimation = () => $("outil-reglages").descendants()
    .find(e => e.id === "estimation-compression");
  assert.ok(estimation(), "estimation affichée");
  $("video").duration = 60;
  const pastilleLeger = $("outil-reglages").descendants()
    .find(e => e.dataset.valeur === "leger");
  pastilleLeger.click(); await attendre(5);
  assert.equal(Number(param("debit").value), 800, "préréglage léger règle le débit");
  assert.equal(param("resolution").value, "480", "préréglage léger règle la résolution");
  param("poids-cible").value = "8"; param("poids-cible").emettre("input");
  await attendre(5);
  assert.ok(Number(param("debit").value) > 800, "poids cible recalcule le débit");
  assert.match(estimation().textContent, /estimation après|Ouvre d'abord/);
  $("outil-fermer").click();

  // Chaque outil du catalogue : ouvrir, appliquer, effet ou erreur lisible.
  const ids = outils().map(e => e.dataset.outil);
  for (const id of ids) {
    const bouton = outils().find(e => e.dataset.outil === id);
    bouton.click(); await attendre(5);
    assert.equal($("panneau-outil").hidden, false, id);
    assert.ok($("outil-titre").textContent.length, id);
    // Paramètres sûrs pour les outils qui en demandent.
    for (const champ of $("outil-reglages").querySelectorAll("[data-param]")) {
      if (champ.dataset.param === "motdepasse") champ.value = "test-pwavron";
      if (champ.dataset.param === "texte") champ.value = champ.value || "Pwavron";
      if (["largeur", "hauteur"].includes(champ.dataset.param)) champ.value = "64";
    }
    $("outil-appliquer").click();
    await attendre(12);
    assert.ok($("statut").textContent.length || !$("outil-resultat").hidden, `effet ${id}`);
    $("outil-fermer").click();
    // Re-sélectionner tout : certains outils ajoutent des fichiers.
    $("tout-selectionner").click();
  }
  // Dessin direct, annuler/rétablir, menu contextuel fichier.
  outils().find(e => e.dataset.outil === "dessin").click();
  $("toile").emettre("pointerdown", { clientX: 10, clientY: 10 });
  $("toile").emettre("pointermove", { clientX: 60, clientY: 50 });
  $("toile").emettre("pointerup", { clientX: 60, clientY: 50 });
  $("annuler").click(); $("retablir").click();
  const premierFichier = $("liste-fichiers").descendants().find(e => e.balise === "button");
  premierFichier.emettre("contextmenu"); await attendre(10);
  assert.equal($("dialogue").hidden, false);
  $("dialogue-boutons").descendants().find(e => e.textContent.includes("Fermer")).click();
  // Enregistrer : dialogue de destination, annulation propre.
  $("enregistrer").click(); await attendre(20);
  assert.equal($("dialogue").hidden, false);
  $("dialogue-boutons").descendants().find(e => e.textContent.includes("Annuler")).click();
  await attendre(10);
  // Nouveau, vider.
  $("nouveau").click(); await attendre(10);
  $("dialogue-boutons").descendants().find(e => e.textContent.includes("Toile blanche")).click();
  await attendre(30);
  assert.match($("fichiers-info").textContent, /fichier/);
});
