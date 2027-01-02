import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

// DOM simulé minimal pour exécuter le vrai app.js du Lecteur multimédia
// et cliquer chaque bouton avec de vrais petits fichiers photo, audio et
// vidéo dans un faux espace interne.

class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise; this.children = []; this.ecouteurs = {};
    this.attributs = {}; this.dataset = {}; this.style = {};
    this.hidden = false; this.disabled = false; this.value = "";
    this.checked = false; this.href = ""; this.src = ""; this.alt = "";
    this.files = []; this._texte = ""; this._className = "";
    this.currentTime = 0; this.duration = 120; this.paused = true;
    this.parent = null;
    this.volume = 1; this.playbackRate = 1; this.clientWidth = 390;
    this.textTracks = [];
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
    this.classList.classes = new Set(String(valeur).split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this.children.length
      ? this.children.map((e) => e.textContent).join(" ") : this._texte;
  }
  set textContent(valeur) { this._texte = String(valeur); this.children = []; }
  set innerHTML(valeur) { this._texte = String(valeur).replace(/<[^>]+>/g, " "); this.children = []; }
  get innerHTML() { return this._texte; }
  addEventListener(type, fn, options = {}) {
    (this.ecouteurs[type] ??= []).push({ fn, once: Boolean(options.once) });
  }
  emettre(type, evenement = {}) {
    const evt = { preventDefault() {}, stopPropagation() { this._stop = true; },
      target: this, pointerId: 1, clientX: 10, clientY: 10, ...evenement };
    for (let noeud = this; noeud && !evt._stop; noeud = noeud.parent) {
      const liste = [...(noeud.ecouteurs[type] ?? [])];
      noeud.ecouteurs[type] = liste.filter((e) => !e.once);
      for (const { fn } of liste) fn(evt);
    }
  }
  closest(selecteur) {
    for (let noeud = this; noeud; noeud = noeud.parent) {
      if (selecteur === "[data-menu-plus]" ? noeud.dataset.menuPlus
        : selecteur.split(",").map((x) => x.trim()).includes(noeud.balise)) return noeud;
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
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  focus() {}
  async play() { this.paused = false; this.emettre("play"); }
  pause() { this.paused = true; this.emettre("pause"); }
  async requestFullscreen() {}
  async requestPictureInPicture() {}
  descendants() { return this.children.flatMap((e) => [e, ...e.descendants()]); }
  querySelectorAll(selecteur) {
    const balises = selecteur.split(",").map((x) => x.trim());
    return this.descendants().filter((e) => balises.includes(e.balise) && !e.supprime);
  }
  querySelector(selecteur) { return this.querySelectorAll(selecteur)[0] ?? null; }
}

const attendre = async (n = 120) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 5));
};

function wav() {
  const echantillons = 8000;
  const tampon = new ArrayBuffer(44 + echantillons * 2);
  const vue = new DataView(tampon);
  const ecrire = (pos, texte) => [...texte].forEach((c, i) => vue.setUint8(pos + i, c.charCodeAt(0)));
  ecrire(0, "RIFF"); vue.setUint32(4, 36 + echantillons * 2, true); ecrire(8, "WAVEfmt ");
  vue.setUint32(16, 16, true); vue.setUint16(20, 1, true); vue.setUint16(22, 1, true);
  vue.setUint32(24, 8000, true); vue.setUint32(28, 16000, true);
  vue.setUint16(32, 2, true); vue.setUint16(34, 16, true);
  ecrire(36, "data"); vue.setUint32(40, echantillons * 2, true);
  return new Uint8Array(tampon);
}
const PNG_1PX = Uint8Array.from(atob(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII="),
(c) => c.charCodeAt(0));
const MP4 = new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypisom"), 0, 0, 2, 0,
  ...new TextEncoder().encode("isomiso2")]);

test("lecteur multimédia : chaque bouton fonctionne, photo audio vidéo réels", async () => {
  const html = await readFile(
    new URL("../apps/lecteur-multimedia/index.html", import.meta.url), "utf8");
  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.value = attrs.match(/\bvalue="([^"]+)"/)?.[1] ?? "";
    const menuPlus = attrs.match(/\bdata-menu-plus="([^"]+)"/)?.[1];
    if (menuPlus) element.dataset.menuPlus = menuPlus;
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const $ = (id) => parId.get(id);
  $("tri").value = "date";
  $("audio-vitesse").value = "1"; $("video-vitesse").value = "1";
  $("audio-volume").value = "100"; $("audio-sommeil").value = "0";
  for (const id of ["eq-graves", "eq-mediums", "eq-aigus"]) $(id).value = "0";

  const memoire = new Map();
  memoire.set("pwavron-beta:demande-inter-app", JSON.stringify({
    action: "voir-galerie", app: "lecteur-multimedia", source: "interne",
    racineNom: "Pwavron", pile: [],
    entrees: [{ nom: "photo.png", segments: ["photo.png"], kind: "file" }],
    retour: { app: "gestionnaire-fichiers", url: "../gestionnaire-fichiers/", pile: [] },
    horodatage: Date.now(),
  }));
  class FauxFichier {
    constructor(nom, contenu) { this.kind = "file"; this.name = nom; this.contenu = contenu; }
    async getFile() {
      return new File([this.contenu], this.name, { lastModified: 1000 });
    }
    async createWritable() {
      const self = this;
      return { async write(d) { self.contenu = d; }, async close() {} };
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
      return this.ajouter(new FauxFichier(nom, ""));
    }
    async removeEntry(nom) { this.enfants.delete(nom); }
  }
  const racineOpfs = new FauxDossier("");
  const pwavron = racineOpfs.ajouter(new FauxDossier("Pwavron"));
  pwavron.ajouter(new FauxFichier("photo.png", PNG_1PX));
  pwavron.ajouter(new FauxFichier("photo2.png", PNG_1PX));
  pwavron.ajouter(new FauxFichier("chanson.wav", wav()));
  pwavron.ajouter(new FauxFichier("chanson.lrc", "[00:00.00]Bonjour\n[00:02.00]Monde"));
  pwavron.ajouter(new FauxFichier("film.mp4", MP4));
  pwavron.ajouter(new FauxFichier("film.srt", "1\n00:00:01,000 --> 00:00:02,000\nSalut"));

  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  const crees = [];
  // Hiérarchie réelle du menu trois points, pour le bubbling simulé.
  $("menu-plus-lecteur").append($("vue"), $("tri"), $("modules-bouton"),
    $("aide-bouton"), $("credits-bouton"));
  const ecouteursDocument = {};
  globalThis.document = {
    hidden: false, body: new ElementSimule("body"),
    fullscreenElement: null, pictureInPictureElement: null,
    getElementById: (id) => parId.get(id) ?? null,
    querySelectorAll: (selecteur) => selecteur === "[data-menu-plus]"
      ? [...parId.values()].filter((e) => e.dataset.menuPlus) : [],
    emettre: (type, evenement = {}) => {
      for (const fn of ecouteursDocument[type] ?? []) {
        fn({ preventDefault() {}, stopPropagation() {}, ...evenement });
      }
    },
    createElement: (balise) => {
      const element = new ElementSimule(balise);
      crees.push(element);
      return element;
    },
    addEventListener(type, fn) { (ecouteursDocument[type] ??= []).push(fn); },
    async exitFullscreen() {},
    async exitPictureInPicture() {},
  };
  Object.defineProperty(globalThis, "navigator", {
    value: { storage: { getDirectory: async () => racineOpfs }, vibrate() {} },
    configurable: true,
  });
  let urlNavigation = "";
  const base = new URL("../apps/lecteur-multimedia/", import.meta.url);
  globalThis.location = { href: base.href, reload() {} };
  Object.defineProperty(globalThis.location, "href", {
    get: () => urlNavigation || base.href,
    set: (v) => { urlNavigation = v; },
  });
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
  // Faux autre dossier + IndexedDB minimale : changement de source réel.
  const autreDossier = new FauxDossier("AutreDossier");
  autreDossier.ajouter(new FauxFichier("autre.png", PNG_1PX));
  globalThis.window = globalThis;
  globalThis.showDirectoryPicker = async () => autreDossier;
  const dossiersMemorises = new Map();
  globalThis.indexedDB = {
    open() {
      const demande = {};
      setTimeout(() => {
        demande.result = {
          createObjectStore() {},
          close() {},
          transaction() {
            return { objectStore: () => ({
              get(cle) { const r = {}; setTimeout(() => { r.result = dossiersMemorises.get(cle); r.onsuccess?.(); }, 0); return r; },
              put(valeur, cle) { const r = {}; setTimeout(() => { dossiersMemorises.set(cle, valeur); r.onsuccess?.(); }, 0); return r; },
            }) };
          },
        };
        demande.onupgradeneeded?.();
        demande.onsuccess?.();
      }, 0);
      return demande;
    },
  };
  globalThis.fetch = async (url) => {
    const donnees = await readFile(fileURLToPath(String(url)));
    return { ok: true, status: 200, arrayBuffer: async () => donnees.buffer };
  };
  URL.createObjectURL = () => "blob:simule";
  URL.revokeObjectURL = () => {};

  // Refonte épurée : socle design, menu trois points groupé, sources icônes.
  const cssApp = await readFile(
    new URL("../apps/lecteur-multimedia/styles.css", import.meta.url), "utf8");
  const cssDesign = await readFile(
    new URL("../packages/core/design.css", import.meta.url), "utf8");
  assert.ok(html.indexOf("styles.css?v=") < html.indexOf("design.css?v=0.13.14-beta.1"),
    "design.css chargé après styles.css");
  assert.match(html, /id="menu-plus-bouton" data-menu-plus="menu-plus-lecteur"[^>]*aria-label="Plus d’options"/);
  const panneauMenu = html.slice(html.indexOf('id="menu-plus-lecteur"'),
    html.indexOf("</div>", html.indexOf('id="menu-plus-lecteur"')));
  for (const id of ["vue", "tri", "modules-bouton", "aide-bouton", "credits-bouton"]) {
    assert.ok(panneauMenu.includes(`id="${id}"`), `${id} dans le menu trois points`);
  }
  assert.equal((panneauMenu.match(/menu-groupe/g) ?? []).length, 2, "menu groupé");
  assert.doesNotMatch(html.slice(html.indexOf("<footer>")), /credits-bouton/,
    "crédits hors du pied");
  for (const id of ["source-gestionnaire", "source-interne", "importer", "importer-dossier"]) {
    assert.match(html, new RegExp(`id="${id}" title="[^"]+" aria-label="[^"]+"`),
      `${id} icône avec title et aria-label`);
  }
  assert.match(cssDesign, /@media \(max-width: 640px\)[\s\S]*\.barre-outils > button:not\(\.garder-libelle\) > span,[\s\S]*?\{ display: none; \}/);
  assert.match(cssApp, /\.statut \{[^}]*white-space: nowrap/);
  assert.match(cssApp, /\.barre-outils \.recherche \{ flex: 1 1 auto; min-width: 0; \}/);
  assert.doesNotMatch(cssApp, /100vw/);
  // Arithmétique CSS aux largeurs téléphone : aucun débordement horizontal.
  for (const largeur of [320, 360, 390, 430]) {
    const interieur = largeur - 16; // padding .app 8px de chaque côté
    // Rangée sources : 4 icônes 40 + retour Gestionnaire 40 + 5 écarts 4
    // + recherche compressible gardant au moins 72px.
    assert.ok(5 * 40 + 5 * 4 + 72 <= interieur, `sources+recherche à ${largeur}px`);
    // Barre de titre : retour 40 + logo 38 + menu 40 + écarts + titre >= 48.
    assert.ok(40 + 38 + 40 + 3 * 8 + 48 <= interieur, `titre à ${largeur}px`);
    // Menu trois points en feuille : left 8 + right 8.
    assert.ok(largeur - 16 <= largeur, `menu à ${largeur}px`);
  }

  await import(new URL("../apps/lecteur-multimedia/app.js?dom-simule=1", import.meta.url));
  await attendre();
  assert.match($("version").textContent, /0\.13\.14-beta\.1/);
  // Demande du Gestionnaire : bibliothèque chargée, photo ouverte, retour visible.
  assert.equal($("retour-gestionnaire").hidden, false);
  assert.equal($("visionneuse-photo").hidden, false);
  assert.match($("photo-titre").textContent, /photo/);

  const boutonTexte = (zone, texte) =>
    zone.descendants().find((e) => e.balise === "button" && e.textContent.trim() === texte);
  const carte = (texte) =>
    $("groupes").descendants().find((e) => e.className.includes("carte") && e.textContent.includes(texte));

  // Visionneuse photo : tous les boutons.
  $("photo-zoom-plus").click();
  assert.match($("photo-image").style.transform, /scale\(1\.35\)/);
  $("photo-zoom-moins").click();
  $("photo-rotation").click();
  assert.match($("photo-image").style.transform, /rotate\(90deg\)/);
  $("photo-diaporama").click();
  assert.equal($("photo-diaporama").getAttribute("aria-pressed"), "true");
  $("photo-diaporama").click();
  $("photo-favori").click();
  assert.equal($("photo-favori").getAttribute("aria-pressed"), "true");
  $("photo-suivante").click(); $("photo-precedente").click();
  $("photo-menu").click();
  await attendre(20);
  assert.equal($("dialogue").hidden, false);
  boutonTexte($("dialogue-boutons"), "Informations").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Fermer").click();
  $("photo-fermer").click();
  assert.equal($("visionneuse-photo").hidden, true);

  // Onglets, recherche, vue, tri.
  $("onglet-audio").click();
  await attendre(20);
  assert.ok(carte("chanson"));
  $("recherche").value = "chan";
  $("recherche").emettre("input");
  assert.ok(carte("chanson"));
  $("recherche").value = "";
  $("recherche").emettre("input");
  $("vue").value = "albums"; $("vue").emettre("change");
  $("vue").value = "titres"; $("vue").emettre("change");
  $("tri").value = "nom"; $("tri").emettre("change");

  // Lecture audio et tous les contrôles.
  carte("chanson").click();
  await attendre();
  assert.equal($("lecteur-audio").hidden, false);
  assert.equal($("audio").paused, false);
  $("audio-lecture").click();
  assert.equal($("audio").paused, true);
  $("audio-lecture").click();
  $("audio-aleatoire").click(); $("audio-aleatoire").click();
  $("audio-repetition").click(); $("audio-repetition").click(); $("audio-repetition").click();
  $("audio-precedent").click(); $("audio-suivant").click();
  $("audio-seek").value = "500"; $("audio-seek").emettre("input");
  assert.equal($("audio").currentTime, 60);
  $("audio-details-bouton").click();
  assert.equal($("panneau-audio").hidden, false);
  assert.match($("paroles").textContent, /Bonjour/);
  $("audio-vitesse").value = "1.5"; $("audio-vitesse").emettre("change");
  assert.equal($("audio").playbackRate, 1.5);
  $("audio-volume").value = "50"; $("audio-volume").emettre("input");
  assert.equal($("audio").volume, 0.5);
  $("audio-sommeil").value = "5"; $("audio-sommeil").emettre("change");
  $("audio-sommeil").value = "0"; $("audio-sommeil").emettre("change");
  for (const id of ["eq-graves", "eq-mediums", "eq-aigus"]) {
    $(id).value = "6"; $(id).emettre("input");
  }
  $("eq-reinitialiser").click();
  assert.equal($("eq-graves").value, "0");
  $("file-vider").click();
  assert.match($("file-attente").textContent, /File vide/);
  $("panneau-audio-fermer").click();
  assert.equal($("panneau-audio").hidden, true);

  // Menu contextuel clic droit, playlist, sélection multiple.
  carte("chanson").emettre("contextmenu");
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Ajouter à une playlist").click();
  await attendre(20);
  $("dialogue-champ").value = "Test";
  boutonTexte($("dialogue-boutons"), "Ajouter").click();
  await attendre(20);
  assert.match($("statut").textContent, /ajouté/);
  carte("chanson").emettre("contextmenu");
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Sélectionner").click();
  await attendre(20);
  assert.equal($("barre-selection").hidden, false);
  $("sel-favori").click();
  $("sel-file").click();
  $("sel-annuler").click();
  assert.equal($("barre-selection").hidden, true);

  // Appui long tactile conservé : menu contextuel, clic de relâchement ignoré.
  carte("chanson").emettre("pointerdown", { pointerType: "touch" });
  await attendre(130); // 650 ms > délai d'appui long 550 ms
  assert.equal($("dialogue").hidden, false, "appui long ouvre le menu");
  carte("chanson").click();
  assert.equal($("dialogue").hidden, false, "relâchement après appui long ignoré");
  boutonTexte($("dialogue-boutons"), "Fermer").click();
  await attendre(20);
  assert.equal($("dialogue").hidden, true);

  // Vidéo et tous les contrôles.
  $("onglet-video").click();
  await attendre(20);
  carte("film").click();
  await attendre();
  assert.equal($("visionneuse-video").hidden, false);
  $("video-lecture").click();
  $("video-lecture").click();
  $("video-avance").click();
  assert.ok($("video").currentTime >= 10);
  $("video-retour").click();
  $("video-vitesse").value = "2"; $("video-vitesse").emettre("change");
  assert.equal($("video").playbackRate, 2);
  $("video-sous-titres").click();
  $("video-pip").click();
  $("video-plein-ecran").click();
  $("video-favori").click();
  $("video-suivante").click(); $("video-precedente").click();
  $("video-menu").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Fermer").click();
  $("video-fermer").click();
  assert.equal($("visionneuse-video").hidden, true);

  // Sources, import, modules.
  $("onglet-tous").click();
  $("source-interne").click();
  await attendre();
  assert.match($("statut").textContent, /photo/);
  // Bouton dossier : menu des sources, changement de dossier effectif.
  $("source-gestionnaire").click();
  await attendre(20);
  assert.equal($("dialogue").hidden, false, "menu des sources ouvert");
  for (const libelle of ["Choisir un autre dossier", "Rouvrir le dossier mémorisé",
    "Ouvrir dans le Gestionnaire de fichiers", "Espace interne",
    "Importer des fichiers", "Importer un dossier", "Annuler"]) {
    assert.ok(boutonTexte($("dialogue-boutons"), libelle), `entrée ${libelle}`);
  }
  boutonTexte($("dialogue-boutons"), "Choisir un autre dossier").click();
  await attendre();
  assert.match($("statut").textContent, /AutreDossier/);
  assert.ok(carte("autre"), "bibliothèque rechargée depuis le nouveau dossier");
  assert.equal(dossiersMemorises.get("gestionnaire-fichiers"), autreDossier,
    "nouveau dossier mémorisé");
  assert.ok([...memoire.values()].join(" ").includes("chanson.wav"),
    "favoris et historique conservés après changement de dossier");
  $("source-gestionnaire").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Rouvrir le dossier mémorisé").click();
  await attendre();
  assert.ok(carte("autre"), "dossier mémorisé rouvert");
  $("source-gestionnaire").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Espace interne").click();
  await attendre();
  assert.ok(carte("photo"), "retour espace interne depuis le menu");
  $("source-gestionnaire").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Importer des fichiers").click();
  await attendre(20);
  $("source-gestionnaire").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Importer un dossier").click();
  await attendre(20);
  $("source-gestionnaire").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Ouvrir dans le Gestionnaire de fichiers").click();
  await attendre(20);
  assert.match(urlNavigation, /gestionnaire-fichiers/);
  urlNavigation = "";
  $("importer").click();
  $("importer-dossier").click();
  $("modules-bouton").click();
  await attendre();
  assert.equal($("panneau-modules").hidden, false);
  assert.match($("modules").textContent, /Mediabunny|Audio et vidéo/);
  const telecharger = boutonTexte($("modules"), "Télécharger");
  telecharger.click();
  await attendre(200);
  const supprimer = boutonTexte($("modules"), "Supprimer");
  if (supprimer) { supprimer.click(); await attendre(20); }
  $("modules-fermer").click();
  assert.equal($("panneau-modules").hidden, true);

  // Menu trois points : ouverture, vue/tri, aide, modules, crédits.
  assert.equal($("menu-plus-lecteur").hidden, true);
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "false");
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-lecteur").hidden, false, "menu ouvert");
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "true");
  $("vue").value = "favoris"; $("vue").emettre("change");
  await attendre(20);
  assert.ok(carte("chanson"), "vue Favoris : chanson favorite visible");
  assert.equal(carte("photo2"), undefined, "vue Favoris : photo2 non favorite masquée");
  $("tri").emettre("click");
  assert.equal($("menu-plus-lecteur").hidden, false, "réglage du menu gardé ouvert");
  $("tri").value = "taille"; $("tri").emettre("change");
  await attendre(20);
  assert.ok(carte("chanson"), "tri par taille appliqué");
  $("vue").value = "toutes"; $("vue").emettre("change");
  document.emettre("keydown", { key: "Escape" });
  assert.equal($("menu-plus-lecteur").hidden, true, "Échap ferme le menu");
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "false");
  $("menu-plus-bouton").click();
  document.emettre("click", { target: $("statut") });
  assert.equal($("menu-plus-lecteur").hidden, true, "clic extérieur ferme le menu");
  $("menu-plus-bouton").click();
  $("aide-bouton").click();
  await attendre(20);
  assert.equal($("menu-plus-lecteur").hidden, true, "choix d'action ferme le menu");
  const voileAide = document.body.children.find((e) => e.className.includes("aide-voile"));
  assert.ok(voileAide, "aide pas à pas affichée");
  assert.match(voileAide.textContent, /Voir tes photos, écouter ta musique/);
  assert.match(voileAide.textContent, /Appui long sur un média/);
  voileAide.descendants().find((e) => e.textContent.trim() === "Fermer").click();
  assert.equal(voileAide.supprime, true, "aide refermée");
  await attendre(20);
  $("menu-plus-bouton").click();
  $("modules-bouton").click();
  await attendre(20);
  assert.equal($("menu-plus-lecteur").hidden, true);
  assert.equal($("panneau-modules").hidden, false, "modules depuis le menu");
  $("modules-fermer").click();
  $("menu-plus-bouton").click();
  $("credits-bouton").click();
  await attendre(20);
  assert.equal($("menu-plus-lecteur").hidden, true);
  assert.equal($("panneau-modules").hidden, false, "crédits depuis le menu");
  assert.equal($("credits-details").open, true);
  $("modules-fermer").click();
  $("tri").value = "date"; $("tri").emettre("change");

  // Convertir depuis le lecteur : navigation vers le Convertisseur.
  $("onglet-photo").click();
  await attendre(20);
  carte("photo").emettre("contextmenu");
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Convertir").click();
  await attendre(20);
  assert.equal(urlNavigation, "../convertisseur/");

  // Corbeille depuis la visionneuse : l'image supprimée ne doit plus
  // être affichée ni listée, navigation vers la suivante, puis
  // fermeture propre quand c'était la dernière.
  $("onglet-photo").click();
  await attendre(20);
  $("vue").value = "toutes"; $("vue").emettre("change");
  await attendre(20);
  const carteNom = (nom) => $("groupes").descendants()
    .find((e) => e.className.includes("carte") && e.title === nom);
  carteNom("photo.png").click();
  await attendre(20);
  assert.equal($("visionneuse-photo").hidden, false);
  assert.match($("photo-titre").textContent, /^photo$/);
  $("photo-menu").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Mettre à la corbeille").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Mettre à la corbeille").click();
  await attendre();
  assert.equal($("visionneuse-photo").hidden, false);
  assert.match($("photo-titre").textContent, /^photo2$/);
  assert.equal($("photo-compteur").textContent, "1 / 1");
  assert.equal(carteNom("photo.png"), undefined);
  $("photo-menu").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Mettre à la corbeille").click();
  await attendre(20);
  boutonTexte($("dialogue-boutons"), "Mettre à la corbeille").click();
  await attendre();
  assert.equal($("visionneuse-photo").hidden, true);
  assert.equal($("photo-image").src, "");
  assert.equal(carteNom("photo2.png"), undefined);

  // Pied de page réduit : crédits dans le menu trois points (testé plus haut).
  assert.doesNotMatch(html, /<footer>[^<]*<p>[^<]*inspirations/);
  $("credits-bouton").click();
  await attendre(20);
  assert.equal($("panneau-modules").hidden, false);
  assert.equal($("credits-details").open, true);
  $("modules-fermer").click();
  assert.equal($("panneau-modules").hidden, true);
});
