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
    const liste = [...(this.ecouteurs[type] ?? [])];
    this.ecouteurs[type] = liste.filter((e) => !e.once);
    for (const { fn } of liste) {
      fn({ preventDefault() {}, target: this, pointerId: 1, clientX: 10, clientY: 10, ...evenement });
    }
  }
  click() { if (!this.disabled) this.emettre("click"); }
  append(...enfants) { this.children.push(...enfants); }
  replaceChildren(...enfants) { this.children = [...enfants]; }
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
    return this.descendants().filter((e) => e.balise === selecteur && !e.supprime);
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
  globalThis.document = {
    hidden: false, fullscreenElement: null, pictureInPictureElement: null,
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => {
      const element = new ElementSimule(balise);
      crees.push(element);
      return element;
    },
    addEventListener() {},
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
  globalThis.fetch = async (url) => {
    const donnees = await readFile(fileURLToPath(String(url)));
    return { ok: true, status: 200, arrayBuffer: async () => donnees.buffer };
  };
  URL.createObjectURL = () => "blob:simule";
  URL.revokeObjectURL = () => {};

  await import(new URL("../apps/lecteur-multimedia/app.js?dom-simule=1", import.meta.url));
  await attendre();
  assert.match($("version").textContent, /0\.10\.0-beta\.1/);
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
  $("source-gestionnaire").click();
  await attendre(20);
  if (!$("dialogue").hidden) boutonTexte($("dialogue-boutons"), "Annuler").click();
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

  // Pied de page réduit : crédits dans le panneau, bouton Crédits.
  assert.doesNotMatch(html, /<footer>[^<]*<p>[^<]*inspirations/);
  $("credits-bouton").click();
  await attendre(20);
  assert.equal($("panneau-modules").hidden, false);
  assert.equal($("credits-details").open, true);
  $("modules-fermer").click();
  assert.equal($("panneau-modules").hidden, true);
});
