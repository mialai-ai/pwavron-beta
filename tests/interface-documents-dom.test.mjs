import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

// DOM simulé minimal pour exécuter le vrai app.js de Documents et cliquer
// chaque bouton principal avec de vrais petits fichiers PDF, DOCX, XLSX,
// PPTX et EPUB dans un faux espace interne. Les modules optionnels PDF et
// données sont « installés » dans le faux cache : les vrais bundles
// épinglés sont importés depuis le dépôt, comme sur le site.

Uint8Array.prototype.toHex ??= function () {
  return [...this].map((b) => b.toString(16).padStart(2, "0")).join("");
};
Map.prototype.getOrInsertComputed ??= function (cle, fabrique) {
  if (!this.has(cle)) this.set(cle, fabrique(cle));
  return this.get(cle);
};
Map.prototype.getOrInsert ??= function (cle, valeur) {
  if (!this.has(cle)) this.set(cle, valeur);
  return this.get(cle);
};

class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise; this.children = []; this.ecouteurs = {};
    this.attributs = {}; this.dataset = {};
    // Style simulé avec variables CSS : la TextLayer de PDF.js pose
    // --total-scale-factor, --font-height, --scale-x via setProperty.
    this.style = {
      proprietes: {},
      setProperty(nom, valeur) { this.proprietes[nom] = String(valeur); },
      getPropertyValue(nom) { return this.proprietes[nom] ?? ""; },
    };
    this.hidden = false; this.disabled = false; this.value = "";
    this.checked = false; this.href = ""; this.src = ""; this.alt = "";
    this.files = []; this._texte = ""; this._className = ""; this._html = "";
    this.parent = null; this.clientWidth = 390; this.scrollTop = 0;
    this.width = 520; this.height = 220; this.type = "";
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
    // _texte garde tout le HTML aplati, les enfants (titres, champs)
    // s'ajoutent : sans cela un EPUB avec titre perdait son corps.
    return [this._texte, ...this.children.map((e) => e.textContent)]
      .filter(Boolean).join(" ");
  }
  set textContent(valeur) { this._texte = String(valeur); this.children = []; }
  set innerHTML(valeur) {
    this._html = String(valeur);
    this._texte = this._html.replace(/<[^>]+>/g, " ");
    this.children = [];
    // Champs de formulaire du dialogue : recréés pour être remplissables.
    for (const [, balise, attrs, contenu] of this._html.matchAll(
      /<(input|select|h[1-6])([^>]*)>(?:([^<]*)<\/\1>)?/g)) {
      const champ = new ElementSimule(balise);
      champ.dataset.champ = attrs.match(/data-champ="(\d+)"/)?.[1] ?? "";
      champ.type = attrs.match(/type="([^"]+)"/)?.[1] ?? "text";
      champ.value = attrs.match(/value="([^"]*)"/)?.[1] ?? "";
      champ.checked = /\bchecked\b/.test(attrs);
      if (contenu) champ._texte = contenu;
      champ.parent = this;
      this.children.push(champ);
    }
  }
  get innerHTML() { return this._html || this._texte; }
  addEventListener(type, fn, options = {}) {
    (this.ecouteurs[type] ??= []).push({ fn, once: Boolean(options.once) });
  }
  emettre(type, evenement = {}) {
    const evt = {
      preventDefault() {}, stopPropagation() { this._stop = true; },
      target: this, type, pointerId: 1, pointerType: "touch",
      clientX: 10, clientY: 10, ...evenement,
    };
    for (let noeud = this; noeud && !evt._stop; noeud = noeud.parent) {
      const liste = [...(noeud.ecouteurs[type] ?? [])];
      noeud.ecouteurs[type] = liste.filter((e) => !e.once);
      for (const { fn } of liste) fn(evt);
    }
  }
  closest(selecteur) {
    for (let noeud = this; noeud; noeud = noeud.parent) {
      if (selecteur === "[data-menu-plus]" ? noeud.dataset.menuPlus
        : selecteur.split(",").map((x) => x.trim()).some((s) =>
          s === noeud.balise || (s.startsWith(".") && noeud.classList.contains(s.slice(1)))))
        return noeud;
    }
    return null;
  }
  contains(autre) {
    for (let noeud = autre; noeud; noeud = noeud.parent) if (noeud === this) return true;
    return false;
  }
  click() { if (!this.disabled) this.emettre("click"); }
  append(...enfants) {
    for (const e of enfants) if (e) { e.parent = this; this.children.push(e); }
  }
  prepend(...enfants) {
    for (const e of enfants) if (e) e.parent = this;
    this.children = [...enfants.filter(Boolean), ...this.children];
  }
  replaceChildren(...enfants) {
    for (const e of enfants) if (e) e.parent = this;
    this.children = enfants.filter(Boolean);
    this._texte = ""; this._html = "";
  }
  remove() { this.supprime = true; }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom] ?? null; }
  removeAttribute(nom) { delete this.attributs[nom]; }
  focus() { this.focused = true; this.emettre("focus"); }
  scrollIntoView() {}
  async requestFullscreen() {}
  getBoundingClientRect() {
    // La TextLayer mesure la hauteur d'un « X » à 1 px pour
    // --min-font-size : la hauteur suit la taille de police posée.
    const taille = Number.parseFloat(this.style.fontSize);
    const hauteur = Number.isFinite(taille) && taille > 0 ? taille : 220;
    return { left: 0, top: 0, width: 390, height: hauteur, right: 390, bottom: hauteur };
  }
  setPointerCapture() {}
  getContext() {
    // Canvas de mesure caché de la TextLayer : measureText seulement.
    if (String(this.style.cssText ?? "").includes("display:none")) {
      return {
        font: "",
        measureText(texte) {
          const taille = Number.parseFloat(this.font) || 10;
          return {
            width: texte.length * taille * 0.5,
            fontBoundingBoxAscent: taille * 0.8,
            fontBoundingBoxDescent: taille * 0.2,
          };
        },
      };
    }
    if (!this.contexteReel) return null; // PDF.js ne rend pas dans un faux canvas
    return {
      fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "",
      fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    };
  }
  toBlob(rappel, type = "image/png") { rappel(new Blob(["png"], { type })); }
  descendants() { return this.children.flatMap((e) => [e, ...e.descendants()]); }
  querySelectorAll(selecteur) {
    return this.descendants().filter((e) => !e.supprime && (
      selecteur === "[data-champ]" ? e.dataset.champ !== undefined && e.dataset.champ !== ""
        : selecteur === "[data-onglet]" ? e.dataset.onglet
          : selecteur === "[data-menu-plus]" ? e.dataset.menuPlus
            : selecteur === ".menu-plus" ? e.classList.contains("menu-plus")
              : selecteur.split(",").map((x) => x.trim()).includes(e.balise)));
  }
  querySelector(selecteur) { return this.querySelectorAll(selecteur)[0] ?? null; }
}

const attendre = async (n = 80) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 12));
};

test("documents : chaque bouton principal fonctionne, vrais fichiers", async () => {
  const html = await readFile(
    new URL("../apps/documents/index.html", import.meta.url), "utf8");
  const parId = new Map();
  const onglets = [];
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^\"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.value = attrs.match(/\bvalue="([^"]+)"/)?.[1] ?? "";
    const menuPlus = attrs.match(/\bdata-menu-plus="([^"]+)"/)?.[1];
    if (menuPlus) element.dataset.menuPlus = menuPlus;
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  for (const [, attrs] of html.matchAll(/<button([^>]*\bdata-onglet="([^"]+)"[^>]*)>/g)) {
    const bouton = new ElementSimule("button");
    bouton.dataset.onglet = attrs.match(/data-onglet="([^"]+)"/)[1];
    onglets.push(bouton);
  }
  const $ = (id) => parId.get(id);
  $("tri").value = "date"; $("vue").value = "grille";
  $("dialogue-canvas").contexteReel = true;

  // Vrais petits fichiers, créés par les modules purs de la suite.
  const donnees = await import("../packages/convertisseur/vendor/donnees-1.0.0.js");
  const { PDFLib } = await import("../packages/convertisseur/vendor/pdf-1.0.0.js");
  const Docs = await import("../packages/documents/index.js");
  const Pdf = await import("../packages/documents/pdf.js");
  const pdfOctets = await Pdf.creerPdfTexte(PDFLib,
    "Rapport\nBonjour documents Pwavron", { titre: "Rapport" });
  // Formulaire réel ajouté au PDF de test.
  const docForm = await PDFLib.PDFDocument.load(pdfOctets);
  const champ = docForm.getForm().createTextField("nom");
  champ.addToPage(docForm.getPage(0), { x: 60, y: 600, width: 200, height: 24 });
  const pdfFormulaire = await docForm.save();
  const docxOctets = Docs.ecrireTexteRiche([
    { type: "h1", runs: [{ texte: "Lettre" }] },
    { type: "p", runs: [{ texte: "Bonjour ", gras: true }, { texte: "monde" }] },
  ], "docx", donnees.fflate, { titre: "Lettre" });
  const xlsxOctets = Docs.ecrireTableur({ feuilles: [{ nom: "Feuille1", cellules: {
    A1: { valeur: "Nom" }, B1: { valeur: "Valeur" },
    A2: { valeur: "Pommes" }, B2: { valeur: 3 },
    A3: { valeur: "Poires" }, B3: { valeur: 4 },
    B4: { valeur: "", formule: "SOMME(B2:B3)" },
  } }] }, "xlsx", donnees.fflate);
  const pptxOctets = Docs.ecrirePresentation([
    { titre: "Accueil", paragraphes: ["Bienvenue"], images: [], notes: "Note orateur" },
    { titre: "Suite", paragraphes: ["Deuxième"], images: [], notes: "" },
  ], "pptx", donnees.fflate);
  const epubOctets = Docs.ecrireTexteRiche([
    { type: "h1", runs: [{ texte: "Chapitre un" }] },
    { type: "p", runs: [{ texte: "Il était une fois" }] },
  ], "epub", donnees.fflate, { titre: "Conte" });

  const memoire = new Map();
  class FauxFichier {
    constructor(nom, contenu) { this.kind = "file"; this.name = nom; this.contenu = contenu; }
    async getFile() {
      return new File([this.contenu], this.name, { lastModified: 1000 });
    }
    async createWritable() {
      const self = this;
      return {
        async write(d) {
          self.contenu = d instanceof Blob
            ? new Uint8Array(await d.arrayBuffer()) : d;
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
      return this.ajouter(new FauxFichier(nom, ""));
    }
    async removeEntry(nom) { this.enfants.delete(nom); }
  }
  const racineOpfs = new FauxDossier("");
  const pwavron = racineOpfs.ajouter(new FauxDossier("Pwavron"));
  pwavron.ajouter(new FauxFichier("rapport.pdf", pdfFormulaire));
  pwavron.ajouter(new FauxFichier("lettre.docx", docxOctets));
  pwavron.ajouter(new FauxFichier("note.txt", new TextEncoder().encode("Note brute\n")));
  pwavron.ajouter(new FauxFichier("budget.xlsx", xlsxOctets));
  pwavron.ajouter(new FauxFichier("expo.pptx", pptxOctets));
  pwavron.ajouter(new FauxFichier("conte.epub", epubOctets));

  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  const crees = [];
  $("menu-plus-documents").append($("tri"), $("vue"), $("modules-bouton"),
    $("aide-bouton"), $("credits-bouton"));
  const ecouteursDocument = {};
  const commandes = [];
  globalThis.document = {
    hidden: false, body: new ElementSimule("body"),
    getElementById: (id) => parId.get(id) ?? null,
    querySelectorAll: (selecteur) => selecteur === "[data-menu-plus]"
      ? [...parId.values()].filter((e) => e.dataset.menuPlus)
      : selecteur === "[data-onglet]" ? onglets
        : selecteur === ".menu-plus" ? [$("menu-plus-documents")]
          : selecteur === "[data-champ]"
            ? $("dialogue-corps").querySelectorAll("[data-champ]")
            : [],
    querySelector: (selecteur) => {
      const m = selecteur.match(/\[data-page="(\d+)"\]/);
      if (m) return $("pdf-pages-zone").descendants()
        .find((e) => e.dataset.page === m[1]) ?? null;
      return null;
    },
    createElement: (balise) => {
      const element = new ElementSimule(balise);
      crees.push(element);
      return element;
    },
    addEventListener(type, fn) { (ecouteursDocument[type] ??= []).push(fn); },
    execCommand(commande, _ui, valeur) {
      commandes.push([commande, valeur]);
      if (commande === "insertHTML") $("riche-zone").innerHTML += valeur;
      return true;
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    value: {
      storage: { getDirectory: async () => racineOpfs }, vibrate() {},
      // PDF.js lit la plateforme pour sa TextLayer (fontFamilyMap).
      platform: "Linux armv8l",
      userAgent: "Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile",
    },
    configurable: true,
  });
  let urlNavigation = "";
  const base = new URL("../apps/documents/", import.meta.url);
  globalThis.location = { reload() {} };
  Object.defineProperty(globalThis.location, "href", {
    get: () => urlNavigation || base.href,
    set: (v) => { urlNavigation = v; },
  });
  // Modules PDF et données « installés » : le faux cache répond présent,
  // l'import charge les vrais bundles depuis le dépôt.
  const cacheModules = new Map();
  for (const fichier of [
    "../../packages/convertisseur/vendor/pdf-1.0.0.js",
    "../../packages/convertisseur/vendor/pdfjs-6.5.438.mjs",
    "../../packages/convertisseur/vendor/pdfjs-worker-6.5.438.mjs",
    "../../packages/convertisseur/vendor/donnees-1.0.0.js",
  ]) cacheModules.set(new URL(fichier, base).href, new Response("module"));
  globalThis.caches = {
    async open() {
      return {
        async match(url) { return cacheModules.get(String(url)) ?? null; },
        async put(url, reponse) { cacheModules.set(String(url), reponse); },
        async delete(url) { return cacheModules.delete(String(url)); },
      };
    },
  };
  globalThis.window = globalThis;
  globalThis.devicePixelRatio = 2; // téléphone haute densité simulé
  globalThis.fetch = async (url) => {
    const donneesFichier = await readFile(fileURLToPath(String(url)));
    return { ok: true, status: 200, arrayBuffer: async () => donneesFichier.buffer };
  };
  URL.createObjectURL = () => "blob:simule";
  URL.revokeObjectURL = () => {};
  globalThis.FileReader = class {
    readAsDataURL(fichier) {
      fichier.arrayBuffer().then((tampon) => {
        this.result = `data:${fichier.type};base64,${Buffer.from(tampon).toString("base64")}`;
        this.onload?.();
      });
    }
  };

  // Largeurs téléphone : arithmétique CSS, aucun débordement.
  const css = await readFile(new URL("../apps/documents/styles.css", import.meta.url), "utf8");
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\)/);
  assert.doesNotMatch(css, /100vw/);
  for (const largeur of [320, 360, 390, 430]) {
    const interieur = largeur - 16;
    assert.ok(4 * 40 + 4 * 5 + 72 <= interieur, `sources+recherche à ${largeur}px`);
    assert.ok(40 + 38 + 40 + 40 + 3 * 8 + 40 <= interieur, `titre à ${largeur}px`);
  }

  await import(new URL("../apps/documents/app.js?dom-simule=1", import.meta.url));
  await attendre();
  assert.match($("version").textContent, /0\.13\.13-beta\.1/);

  const boutonTexte = (zone, texte) =>
    zone.descendants().find((e) => e.balise === "button" && e.textContent.trim() === texte);
  const carte = (texte) =>
    $("grille").descendants().find((e) => e.className.includes("carte") && e.textContent.includes(texte));
  const dialogueBouton = (texte) => boutonTexte($("dialogue-boutons"), texte);

  // Bibliothèque depuis l'espace interne.
  $("source-interne").click();
  await attendre(160);
  for (const nom of ["rapport.pdf", "lettre.docx", "budget.xlsx", "expo.pptx", "conte.epub"]) {
    assert.ok(carte(nom), `${nom} dans la bibliothèque`);
  }
  // Onglets, recherche, tri, vue.
  onglets.find((b) => b.dataset.onglet === "pdf").click();
  assert.ok(carte("rapport.pdf"));
  assert.ok(!carte("lettre.docx"));
  onglets.find((b) => b.dataset.onglet === "tous").click();
  $("recherche").value = "budget";
  $("recherche").emettre("input");
  assert.ok(carte("budget.xlsx"));
  assert.ok(!carte("rapport.pdf"));
  $("recherche").value = "";
  $("recherche").emettre("input");
  $("tri").value = "nom"; $("tri").emettre("change");
  $("vue").value = "liste"; $("vue").emettre("change");
  assert.match($("grille").className, /liste/);
  $("vue").value = "grille"; $("vue").emettre("change");

  // Menu trois points, aide, crédits, modules.
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-documents").hidden, false);
  $("aide-bouton").click();
  await attendre(10);
  const voileAide = document.body.children.find((e) => e.className.includes("aide-voile"));
  assert.ok(voileAide, "aide pas à pas affichée");
  assert.match(voileAide.textContent, /Lire un document/);
  assert.match(voileAide.textContent, /Annoter et signer un PDF/);
  assert.match(voileAide.textContent, /Tout copier/);
  assert.match(voileAide.textContent, /Partage système et hors-ligne/);
  voileAide.descendants().find((e) => e.textContent.trim() === "Fermer").click();
  assert.equal(voileAide.supprime, true, "aide refermée");
  $("credits-bouton").click();
  await attendre(20);
  assert.equal($("panneau-modules").hidden, false);
  assert.match($("credits-texte").textContent, /ZetaOffice/);
  $("modules-fermer").click();
  assert.equal($("panneau-modules").hidden, true);

  // PDF : ouverture, pages, mode, zoom, recherche, sommaire.
  carte("rapport.pdf").click();
  await attendre(200);
  assert.equal($("vue-pdf").hidden, false);
  assert.match($("pdf-compteur").textContent, /1 \/ 1/);
  assert.match($("pdf-pages-zone").textContent, /Bonjour documents/);
  $("pdf-mode").click();
  await attendre(120);
  assert.equal($("pdf-mode-libelle").textContent, "Page");
  $("pdf-mode").click();
  await attendre(120);
  $("doc-zoom-plus").click();
  await attendre(120);
  $("doc-zoom-moins").click();
  await attendre(120);
  // Rendu net : canvas dessiné au devicePixelRatio, pas étiré depuis 1x.
  const pageRendue = () => $("pdf-pages-zone").descendants()
    .find((e) => e.dataset.page === "1");
  const toile = () => pageRendue().descendants().find((e) => e.balise === "canvas");
  assert.ok(Number(pageRendue().dataset.echelleRendu) > 0, "échelle de rendu posée");
  assert.ok(toile().width >= Number(pageRendue().dataset.largeurCss) * 1.9,
    `canvas ${toile().width} pour ${pageRendue().dataset.largeurCss} CSS px à DPR 2`);
  // Couche texte : vraie TextLayer PDF.js (bug sélection du 2026-12-31).
  // Les spans portent --font-height et --scale-x, left/top en % de la
  // page, et la couche --total-scale-factor : sans cela la sélection
  // tombe à côté du texte rendu.
  const coucheTexte = pageRendue().descendants()
    .find((e) => e.classList.contains("couche-texte"));
  assert.ok(coucheTexte, "couche texte présente");
  assert.ok(Number(coucheTexte.style.getPropertyValue("--total-scale-factor")) > 0,
    "--total-scale-factor posé sur la couche");
  const spansTexte = coucheTexte.descendants()
    .filter((e) => e.balise === "span" && e.textContent.trim());
  assert.ok(spansTexte.length >= 1, "spans de texte présents");
  for (const span of spansTexte) {
    assert.match(span.style.left, /%$/, "left en % de la page : " + span.style.left);
    assert.match(span.style.top, /%$/, "top en % de la page : " + span.style.top);
    assert.ok(Number.parseFloat(span.style.getPropertyValue("--font-height")) > 0,
      "--font-height posé : " + span.textContent);
  }
  assert.ok(spansTexte.some((s) =>
    Number(s.style.getPropertyValue("--scale-x")) > 0),
  "--scale-x posé (largeur exacte de l'item PDF)");
  assert.ok(coucheTexte.descendants()
    .some((e) => e.classList.contains("endOfContent")),
  "fin de contenu pour étendre la sélection");
  const largeurAvantPince = Number(pageRendue().dataset.largeurCss);
  // Pincé deux doigts : écartement doublé, re-rendu plus grand au relâchement.
  const zonePdf = $("pdf-pages-zone");
  zonePdf.emettre("pointerdown", { pointerId: 11, clientX: 100, clientY: 300 });
  zonePdf.emettre("pointerdown", { pointerId: 12, clientX: 200, clientY: 300 });
  zonePdf.emettre("pointermove", { pointerId: 12, clientX: 300, clientY: 300 });
  assert.ok(Number(zonePdf.dataset.zoomApercu) > 1.5, "aperçu de pincé");
  zonePdf.emettre("pointerup", { pointerId: 12, clientX: 300, clientY: 300 });
  zonePdf.emettre("pointerup", { pointerId: 11, clientX: 100, clientY: 300 });
  await attendre(160);
  assert.ok(Number(pageRendue().dataset.largeurCss) > largeurAvantPince * 1.5,
    "pincé : page re-rendue plus grande");
  // Double toucher : retour au zoom 1.
  zonePdf.emettre("pointerdown", { pointerId: 21, clientX: 150, clientY: 300 });
  zonePdf.emettre("pointerup", { pointerId: 21, clientX: 150, clientY: 300 });
  zonePdf.emettre("pointerdown", { pointerId: 22, clientX: 152, clientY: 302 });
  zonePdf.emettre("pointerup", { pointerId: 22, clientX: 152, clientY: 302 });
  await attendre(160);
  assert.ok(Math.abs(Number(pageRendue().dataset.largeurCss) - largeurAvantPince) < 3,
    "double toucher : retour " + pageRendue().dataset.largeurCss + " vs " + largeurAvantPince);
  // Double toucher à nouveau : zoom avant.
  zonePdf.emettre("pointerdown", { pointerId: 23, clientX: 150, clientY: 300 });
  zonePdf.emettre("pointerup", { pointerId: 23, clientX: 150, clientY: 300 });
  zonePdf.emettre("pointerdown", { pointerId: 24, clientX: 151, clientY: 301 });
  zonePdf.emettre("pointerup", { pointerId: 24, clientX: 151, clientY: 301 });
  await attendre(160);
  assert.ok(Number(pageRendue().dataset.largeurCss) > largeurAvantPince * 2,
    "double toucher : zoom avant re-rendu");
  // Zoom sans page blanche : l'ancien rendu reste affiché, étiré,
  // pendant le re-rendu net en arrière-plan (retour du 2027-01-01).
  const toileAvantZoom = toile();
  const largeurAvantZoomBouton = Number(pageRendue().dataset.largeurCss);
  $("doc-zoom-plus").click();
  assert.equal(toile(), toileAvantZoom,
    "ancien canvas toujours affiché pendant le re-rendu");
  assert.ok(Number(pageRendue().dataset.largeurCss) > largeurAvantZoomBouton,
    "ancien rendu étiré immédiatement à la nouvelle taille");
  await attendre(160);
  assert.ok(toile().width > 0, "rendu net échangé après le zoom");
  // Zoom maximum relevé : au-delà de l'ancien plafond de 4.
  for (let i = 0; i < 8; i++) {
    $("doc-zoom-plus").click(); await attendre(80);
  }
  assert.ok(Number(pageRendue().dataset.largeurCss) > largeurAvantPince * 4,
    "zoom au-delà de 4 : " + pageRendue().dataset.largeurCss);
  for (let i = 0; i < 12; i++) {
    $("doc-zoom-moins").click(); await attendre(40);
  }
  $("pdf-suivante").click();
  $("pdf-precedente").click();
  $("doc-rechercher").click();
  await attendre(10);
  $("dialogue-champ").value = "Bonjour";
  dialogueBouton("Valider").click();
  await attendre(160);
  assert.match($("statut").textContent, /trouvé page 1/);
  $("doc-sommaire").click();
  await attendre(10);
  $("dialogue-champ").value = "1";
  dialogueBouton("Valider").click();
  await attendre(120);

  // « Tout copier » PDF (bug du 2027-01-02) : extraction de toutes les
  // pages sans les rendre, copie vérifiée dans le presse-papiers simulé.
  let copiePdf = null;
  globalThis.navigator.clipboard = {
    writeText: async (texte) => { copiePdf = texte; },
  };
  $("pdf-copier-tout").click();
  await attendre(160);
  assert.match(copiePdf ?? "", /Bonjour documents/);
  assert.match($("statut").textContent, /Tout le texte copié/);
  assert.match($("statut").textContent, /1 page/);

  // Annotation note, relue dans les octets via le module pur.
  $("pdf-annoter").click();
  await attendre(10);
  dialogueBouton("Note").click();
  await attendre(10);
  $("dialogue-champ").value = "À relire";
  dialogueBouton("Valider").click();
  await attendre(200);
  assert.match($("statut").textContent, /Annotation posée/);

  // Formulaire rempli.
  $("pdf-formulaire").click();
  await attendre(40);
  const champNom = $("dialogue-corps").querySelectorAll("[data-champ]")[0];
  assert.ok(champNom, "champ de formulaire affiché");
  champNom.value = "Miai";
  dialogueBouton("Remplir").click();
  await attendre(200);
  assert.match($("statut").textContent, /Formulaire rempli/);

  // Pages : rotation puis extraction (téléchargement simulé).
  $("pdf-pages").click();
  await attendre(10);
  dialogueBouton("Pivoter la page de 90°").click();
  await attendre(200);
  assert.match($("statut").textContent, /réorganisées/);
  // Outils : compression.
  $("pdf-outils").click();
  await attendre(10);
  dialogueBouton("Compresser").click();
  await attendre(200);
  assert.match($("statut").textContent, /Compression/);
  // Informations et métadonnées.
  $("doc-infos").click();
  await attendre(40);
  assert.match($("dialogue-corps").textContent, /Pages/);
  dialogueBouton("Fermer").click();
  // Enregistrement au même emplacement après confirmation.
  $("doc-sauver").click();
  await attendre(20);
  dialogueBouton("Remplacer").click();
  await attendre(60);
  assert.match($("statut").textContent, /enregistré dans son dossier/);
  const pdfRelu = pwavron.enfants.get("rapport.pdf").contenu;
  const annotations = await Pdf.lireAnnotationsPdf(PDFLib, pdfRelu);
  assert.ok(annotations.some((a) => a.texte === "À relire"),
    "annotation relue dans le fichier enregistré");
  const champsRelus = await Pdf.formulairesPdf(PDFLib, pdfRelu);
  assert.equal(champsRelus.find((c) => c.nom === "nom")?.valeur, "Miai");

  // Retour bibliothèque, texte riche DOCX.
  $("retour-bibliotheque").click();
  await attendre(20);
  carte("lettre.docx").click();
  await attendre(120);
  assert.equal($("vue-riche").hidden, false);
  assert.match($("riche-zone").innerHTML, /Lettre/);
  $("riche-gras").click();
  $("riche-italique").click();
  $("riche-titre").click();
  $("riche-liste").click();
  $("riche-tableau").click();
  assert.ok(commandes.length >= 4, "commandes de mise en forme exécutées");
  assert.match($("riche-zone").innerHTML, /<table>/);
  $("riche-zone").innerHTML += "<p>Ajout test</p>";
  $("riche-zone").emettre("input");
  $("doc-sauver").click();
  await attendre(20);
  dialogueBouton("Remplacer").click();
  await attendre(60);
  const docxRelu = Docs.lireTexteRiche(
    pwavron.enfants.get("lettre.docx").contenu, "docx", donnees.fflate);
  assert.match(Docs.texteBlocs(docxRelu), /Ajout test/);

  // Texte brut .txt : aucun outil de mise en forme promis (bug du
  // 2026-12-31), note honnête, avertissement avant perte.
  $("retour-bibliotheque").click();
  await attendre(20);
  carte("note.txt").click();
  await attendre(120);
  assert.equal($("vue-riche").hidden, false);
  for (const id of ["riche-gras", "riche-italique", "riche-titre",
    "riche-liste", "riche-lien", "riche-tableau", "riche-image"]) {
    assert.equal($(id).hidden, true, `${id} masqué dans un .txt`);
  }
  assert.equal($("riche-code").hidden, false, "Code reste proposé");
  assert.equal($("riche-note-format").hidden, false);
  assert.match($("riche-note-format").textContent, /Texte brut/);
  const richeFormate = "<h2>Section</h2><p>Un <strong>gras</strong></p>"
    + "<ul><li>Point</li></ul>";
  $("riche-zone").innerHTML = richeFormate;
  $("riche-zone").emettre("input");
  // Annuler : rien n'est écrit.
  $("doc-sauver").click();
  await attendre(30);
  assert.match($("dialogue-titre").textContent, /Mise en forme perdue en \.txt/);
  assert.match($("dialogue-corps").textContent, /titres, gras/);
  dialogueBouton("Annuler").click();
  await attendre(30);
  assert.equal(new TextDecoder().decode(
    pwavron.enfants.get("note.txt").contenu), "Note brute\n");
  // Texte brut quand même : choix explicite, puis confirmation d'écrasement.
  $("doc-sauver").click();
  await attendre(30);
  dialogueBouton("Enregistrer en texte brut quand même").click();
  await attendre(30);
  dialogueBouton("Remplacer").click();
  await attendre(60);
  const txtRelu = new TextDecoder().decode(
    pwavron.enfants.get("note.txt").contenu);
  assert.match(txtRelu, /Section/);
  assert.match(txtRelu, /- Point/);
  assert.doesNotMatch(txtRelu, /\*\*/);
  // Enregistrer en .md : mise en forme conservée, barre réadaptée.
  $("riche-zone").innerHTML = richeFormate;
  $("riche-zone").emettre("input");
  $("doc-sauver").click();
  await attendre(30);
  dialogueBouton("Enregistrer en .md").click();
  await attendre(30);
  assert.equal($("dialogue-champ").value, "note.md");
  dialogueBouton("Espace interne").click();
  await attendre(80);
  const mdRelu = new TextDecoder().decode(
    pwavron.enfants.get("note.md").contenu);
  assert.match(mdRelu, /## Section/);
  assert.match(mdRelu, /\*\*gras\*\*/);
  assert.match(mdRelu, /- Point/);
  assert.equal($("riche-gras").hidden, false, "outils revenus en .md");
  assert.equal($("riche-note-format").hidden, true);
  // Table des matières Markdown : option, titres cliquables, désactivation.
  assert.equal($("toc-md").hidden, true, "TOC masquée par défaut");
  $("toc-md-option").checked = true;
  $("toc-md-option").emettre("change");
  await attendre(10);
  assert.equal($("toc-md").hidden, false, "TOC affichée après activation");
  const boutonTitre = $("toc-md").descendants()
    .find((e) => e.balise === "button" && e.textContent.includes("Section"));
  assert.ok(boutonTitre, "titre Section dans la TOC");
  boutonTitre.click(); await attendre(10);
  assert.match($("statut").textContent, /Titre : Section/);
  $("toc-md-option").checked = false;
  $("toc-md-option").emettre("change");
  await attendre(10);
  assert.equal($("toc-md").hidden, true, "TOC masquée après désactivation");


  // Tableur XLSX : formule recalculée, édition, tri, filtre, feuille.
  $("retour-bibliotheque").click();
  await attendre(20);
  carte("budget.xlsx").click();
  await attendre(120);
  assert.equal($("vue-tableur").hidden, false);
  assert.equal($("tableur-table").descendants()
    .find((e) => e.getAttribute("aria-label") === "Cellule A2").value, "Pommes");
  const celluleB4 = $("tableur-table").descendants()
    .find((e) => e.getAttribute("aria-label") === "Cellule B4");
  assert.equal(celluleB4.value, "7", "SOMME recalculée");
  const celluleB2 = $("tableur-table").descendants()
    .find((e) => e.getAttribute("aria-label") === "Cellule B2");
  celluleB2.value = "10";
  celluleB2.emettre("change");
  await attendre(20);
  const celluleB4b = $("tableur-table").descendants()
    .find((e) => e.getAttribute("aria-label") === "Cellule B4");
  assert.equal(celluleB4b.value, "14", "recalcul après édition");
  $("tableur-filtrer").click();
  await attendre(10);
  $("dialogue-champ").value = "Poires";
  dialogueBouton("Valider").click();
  await attendre(20);
  assert.ok(!$("tableur-table").descendants()
    .some((e) => e.value === "Pommes"), "filtre masque Pommes");
  $("tableur-filtrer").click();
  await attendre(10);
  $("dialogue-champ").value = "";
  dialogueBouton("Valider").click();
  await attendre(20);
  $("tableur-feuille").click();
  await attendre(10);
  $("dialogue-champ").value = "Suite";
  dialogueBouton("Valider").click();
  await attendre(20);
  assert.match($("feuilles").textContent, /Suite/);
  $("doc-sauver").click();
  await attendre(20);
  dialogueBouton("Remplacer").click();
  await attendre(60);
  const xlsxRelu = Docs.lireTableur(
    pwavron.enfants.get("budget.xlsx").contenu, "xlsx", donnees.fflate);
  assert.equal(xlsxRelu.feuilles.length, 2);

  // Présentation PPTX.
  $("retour-bibliotheque").click();
  await attendre(20);
  carte("expo.pptx").click();
  await attendre(120);
  assert.equal($("vue-presentation").hidden, false);
  assert.match($("pres-zone").textContent, /Accueil/);
  assert.match($("pres-notes").textContent, /Note orateur/);
  $("pres-suivante").click();
  assert.match($("pres-zone").textContent, /Suite/);
  $("pres-precedente").click();
  $("pres-ajouter").click();
  assert.match($("pres-compteur").textContent, /2 \/ 3/);
  $("pres-editer").click();
  await attendre(10);
  $("dialogue-champ").value = "Nouvelle";
  dialogueBouton("Valider").click();
  await attendre(10);
  $("dialogue-champ").value = "Point un | Point deux";
  dialogueBouton("Valider").click();
  await attendre(20);
  assert.match($("pres-zone").textContent, /Point un/);
  $("doc-sauver").click();
  await attendre(20);
  dialogueBouton("Remplacer").click();
  await attendre(60);

  // EPUB.
  $("retour-bibliotheque").click();
  await attendre(20);
  carte("conte.epub").click();
  await attendre(120);
  assert.equal($("vue-epub").hidden, false);
  assert.match($("epub-zone").textContent, /Il était une fois/);
  $("epub-texte-plus").click();
  $("epub-texte-moins").click();
  $("epub-theme").click();
  assert.match($("epub-zone").className, /theme-sepia/);
  $("epub-suivant").click();
  $("epub-precedent").click();
  $("doc-sommaire").click();
  await attendre(10);
  dialogueBouton("Annuler").click();

  // Créer un document texte, puis retour.
  $("retour-bibliotheque").click();
  await attendre(20);
  $("creer").click();
  await attendre(10);
  dialogueBouton("Document texte (DOCX)").click();
  await attendre(120);
  assert.equal($("vue-riche").hidden, false);
  assert.match($("doc-titre").textContent, /Sans titre\.docx/);
  $("retour-bibliotheque").click();
  await attendre(20);
  assert.equal($("bibliotheque").hidden, false);

  // Source : menu complet, changement de dossier toujours possible.
  $("source-dossier").click();
  await attendre(10);
  assert.equal($("dialogue").hidden, false);
  for (const libelle of ["Choisir un autre dossier", "Rouvrir le dossier mémorisé",
    "Ouvrir dans le Gestionnaire de fichiers", "Espace interne",
    "Importer des fichiers", "Importer un dossier"]) {
    assert.ok(dialogueBouton(libelle), `${libelle} dans le menu des sources`);
  }
  dialogueBouton("Annuler").click();
});

test("documents : CSS de la couche texte PDF alignée et sélection transparente", async () => {
  // Bug du 2026-12-31 : sélection décalée et texte blanc en double.
  // Le CSS doit appliquer les variables de la TextLayer PDF.js et garder
  // le texte sélectionné transparent malgré le ::selection global blanc.
  const css = await readFile(
    new URL("../apps/documents/styles.css", import.meta.url), "utf8");
  assert.match(css, /--text-scale-factor:\s*calc\(var\(--total-scale-factor/);
  assert.match(css, /font-size:\s*calc\(var\(--text-scale-factor\) \* var\(--font-height\)\)/);
  assert.match(css, /transform:\s*rotate\(var\(--rotate\)\) scaleX\(var\(--scale-x\)\)/);
  const regleSelection = css.match(
    /\.couche-texte span::selection[^{]*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(regleSelection, /color:\s*transparent/,
    "texte sélectionné transparent, pas de double texte blanc");
  assert.match(regleSelection, /background:/, "fond de sélection visible");
  assert.match(css, /\.couche-texte \.endOfContent/);
  assert.match(css, /\.couche-recherche/);
});
