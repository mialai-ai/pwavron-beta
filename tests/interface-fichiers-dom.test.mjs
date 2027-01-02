import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// DOM simulé minimal pour exécuter le vrai app.js du Gestionnaire de
// fichiers avec un faux système de fichiers, ouvrir réellement le menu
// d'actions et cliquer chaque bouton un par un.
// Régression verrouillée : retour de Miai le 2026-12-29, « Les boutons du
// menu action ne fonctionnent pas. » Cause : les boutons fermaient le
// dialogue avec leur action comme returnValue, mais dialogue() ne résolvait
// que true pour "ok" et null sinon, donc l'action choisie était jetée.

class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise;
    this.children = [];
    this.parent = null;
    this.ecouteurs = {};
    this.attributs = {};
    this.dataset = {}; this.style = {};
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.value = "";
    this.type = "";
    this.files = [];
    this.open = false;
    this.returnValue = "";
    this._texte = "";
    this._innerHTML = "";
    this._className = "";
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
    this.classList.classes = new Set(valeur.split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this.children.length
      ? this.children.map((enfant) => enfant.textContent).join("")
      : this._texte;
  }
  set textContent(valeur) { this._texte = String(valeur); this.children = []; }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(html) {
    this._innerHTML = html;
    this.children = [];
    this._texte = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (html.includes('class="infos"')) {
      // Ligne d'entrée de la liste.
      const nom = html.match(/<span class="nom">([^<]*)<\/span>/)?.[1] ?? "";
      const detail = html.match(/<span class="detail">([^<]*)<\/span>/)?.[1] ?? "";
      const caseSel = new ElementSimule("input"); caseSel.type = "checkbox";
      const icone = new ElementSimule("svg"); icone.className = "icone";
      const infos = new ElementSimule("span"); infos.className = "infos";
      const spanNom = new ElementSimule("span"); spanNom.className = "nom"; spanNom.textContent = nom;
      const spanDetail = new ElementSimule("span"); spanDetail.className = "detail"; spanDetail.textContent = detail;
      infos.append(spanNom, spanDetail);
      const actions = new ElementSimule("button"); actions.className = "actions";
      actions.setAttribute("aria-label", `Actions pour ${nom}`);
      actions.title = `Actions pour ${nom}`;
      this.append(caseSel, icone, infos, actions);
    } else {
      for (const [, action, classe, libelle] of html.matchAll(
        /<button type="button" data-action="([^"]+)"(?: class="([^"]+)")?>([^<]+)<\/button>/g)) {
        const bouton = new ElementSimule("button");
        bouton.type = "button";
        bouton.dataset.action = action;
        if (classe) bouton.className = classe;
        bouton.textContent = libelle;
        this.append(bouton);
      }
    }
    for (const observateur of observateursMutation) {
      if (observateur.cible === this) queueMicrotask(() => observateur.rappel());
    }
  }
  addEventListener(type, fn, options = {}) {
    (this.ecouteurs[type] ??= []).push({ fn, once: Boolean(options.once) });
  }
  emettre(type, evenement = {}) {
    const liste = [...(this.ecouteurs[type] ?? [])];
    this.ecouteurs[type] = liste.filter((e) => !e.once);
    for (const { fn } of liste) {
      fn({ preventDefault() {}, stopPropagation() {}, target: this, ...evenement });
    }
  }
  click() {
    if (this.disabled) return;
    this.emettre("click");
    // Remontée simulée pour les éléments du menu trois points, dont le
    // test déclare la parenté : panneau puis document, comme le navigateur.
    if (this.parent) {
      this.parent.emettre("click", { target: this });
      for (const fn of ecouteursDocumentFichiers.click ?? []) {
        fn({ target: this, preventDefault() {}, stopPropagation() {} });
      }
    }
    if (this.balise === "a" && this.download) telechargements.push(this.download);
    if (this.balise === "input" && this.type === "file" && fichiersEnAttente) {
      this.files = fichiersEnAttente;
      fichiersEnAttente = null;
      queueMicrotask(() => this.emettre("change"));
    }
  }
  change() { this.emettre("change"); }
  input() { this.emettre("input"); }
  append(...enfants) { for (const e of enfants) e.parent = this; this.children.push(...enfants); }
  remove() { this.supprime = true; }
  replaceChildren(...enfants) { this.children = [...enfants]; }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  focus() {}
  select() {}
  showModal() { this.open = true; }
  close() {
    if (!this.open) return;
    this.open = false;
    this.emettre("close");
  }
  descendants() {
    return this.children.flatMap((enfant) => [enfant, ...enfant.descendants()]);
  }
  querySelector(selecteur) { return this.querySelectorAll(selecteur)[0] ?? null; }
  querySelectorAll(selecteur) {
    return this.descendants().filter((element) => {
      if (selecteur.startsWith(".")) return element.classList.contains(selecteur.slice(1));
      if (selecteur === "[data-action]") return Boolean(element.dataset.action);
      return selecteur.split(",").map((x) => x.trim()).includes(element.balise);
    });
  }
  contains(element) { return element === this || this.descendants().includes(element); }
  closest(selecteur) {
    if (selecteur === "[data-menu-plus]" && this.dataset.menuPlus) return this;
    if (selecteur.startsWith(".") && this.classList.contains(selecteur.slice(1))) return this;
    if (selecteur.split(",").map((x) => x.trim()).includes(this.balise)) return this;
    return this.parent?.closest(selecteur) ?? null;
  }
}

const observateursMutation = [];
const ecouteursDocumentFichiers = {};
const telechargements = [];
let fichiersEnAttente = null;

// Faux système de fichiers, même interface que les handles Chrome/OPFS.
class FauxFichier {
  constructor(nom, contenu = "") { this.kind = "file"; this.name = nom; this.contenu = contenu; }
  async getFile() {
    return new File([this.contenu], this.name, { type: "text/plain", lastModified: 1000 });
  }
  async createWritable() {
    const self = this;
    return {
      async write(donnees) {
        self.contenu = typeof donnees === "string" ? donnees
          : donnees instanceof Uint8Array ? donnees
          : new Uint8Array(await donnees.arrayBuffer());
      },
      async close() {},
    };
  }
}
class FauxDossier {
  constructor(nom) { this.kind = "directory"; this.name = nom; this.enfants = new Map(); }
  ajouter(handle) { this.enfants.set(handle.name, handle); return handle; }
  async *entries() { for (const [nom, handle] of this.enfants) yield [nom, handle]; }
  async getDirectoryHandle(nom, { create = false } = {}) {
    const existant = this.enfants.get(nom);
    if (existant?.kind === "directory") return existant;
    if (existant) { const e = new Error("type"); e.name = "TypeMismatchError"; throw e; }
    if (!create) { const e = new Error("absent"); e.name = "NotFoundError"; throw e; }
    return this.ajouter(new FauxDossier(nom));
  }
  async getFileHandle(nom, { create = false } = {}) {
    const existant = this.enfants.get(nom);
    if (existant?.kind === "file") return existant;
    if (existant) { const e = new Error("type"); e.name = "TypeMismatchError"; throw e; }
    if (!create) { const e = new Error("absent"); e.name = "NotFoundError"; throw e; }
    return this.ajouter(new FauxFichier(nom));
  }
  async removeEntry(nom, { recursive = false } = {}) {
    const existant = this.enfants.get(nom);
    if (!existant) { const e = new Error("absent"); e.name = "NotFoundError"; throw e; }
    if (existant.kind === "directory" && existant.enfants.size && !recursive) {
      const e = new Error("non vide"); e.name = "InvalidModificationError"; throw e;
    }
    this.enfants.delete(nom);
  }
}

async function semerArchive(pwavron) {
  const archives = await import("../packages/archives/index.js");
  const zip = await archives.creerArchive([
    { chemin: "dedans/bonjour.txt", donnees: new TextEncoder().encode("bonjour archive") },
  ], "zip");
  pwavron.ajouter(new FauxFichier("archive.zip", zip));
  pwavron.ajouter(new FauxFichier("photo.png", "png"));
  pwavron.ajouter(new FauxFichier("photo2.png", "png2"));
}

function semer() {
  const racineOpfs = new FauxDossier("");
  const pwavron = racineOpfs.ajouter(new FauxDossier("Pwavron"));
  pwavron.ajouter(new FauxDossier("Documents"));
  for (const nom of ["note.txt", "a-copier.txt", "a-couper.txt", "a-exporter.txt",
    "a-partager.txt", "a-supprimer.txt", "sel-copier1.txt", "sel-copier2.txt",
    "sel-couper.txt", "sel-export.txt", "sel-supprimer.txt", ".cache.txt"]) {
    pwavron.ajouter(new FauxFichier(nom, `contenu de ${nom}`));
  }
  for (const nom of ["dossier-a-renommer", "dossier-a-copier", "dossier-a-couper", "dossier-a-supprimer"]) {
    const dossier = pwavron.ajouter(new FauxDossier(nom));
    dossier.ajouter(new FauxFichier("dedans.txt", "dedans"));
  }
  return racineOpfs;
}

const attendre = async () => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};
const attendreLong = async () => {
  for (let i = 0; i < 200; i++) await new Promise((r) => setTimeout(r, 5));
};

test("menu d'actions : chaque bouton fonctionne, fichier, dossier, sélection", async () => {
  const html = await readFile(
    new URL("../apps/gestionnaire-fichiers/index.html", import.meta.url), "utf8");
  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.type = attrs.match(/\btype="([^"]+)"/)?.[1] ?? "";
    element.value = attrs.match(/\bvalue="([^"]+)"/)?.[1] ?? "";
    const aria = attrs.match(/\baria-label="([^"]+)"/)?.[1];
    if (aria) element.setAttribute("aria-label", aria);
    element.title = attrs.match(/\btitle="([^"]+)"/)?.[1] ?? "";
    element.dataset.menuPlus = attrs.match(/data-menu-plus="([^"]+)"/)?.[1];
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const $ = (id) => parId.get(id);
  // Parenté du menu trois points, pour la remontée des clics.
  for (const id of ["tri", "caches", "module-archives", "aide-bouton"]) {
    $(id).parent = $("menu-plus-fichiers");
  }
  $("menu-plus-fichiers").children =
    ["tri", "caches", "module-archives", "aide-bouton"].map((id) => $(id));
  $("menu-plus-bouton").parent = new ElementSimule("header");

  // Comportement natif du navigateur simulé : les boutons submit d'un
  // formulaire method="dialog" ferment le dialogue avec leur valeur.
  for (const id of ["dialogue-ok", "dialogue-annuler"]) {
    $(id).addEventListener("click", () => {
      $("dialogue").returnValue = $(id).value;
      $("dialogue").close();
    });
  }

  const memoire = new Map();
  const partages = [];
  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  globalThis.document = {
    hidden: false, body: new ElementSimule("body"),
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementSimule(balise),
    querySelectorAll: (selecteur) => (selecteur === "#dialogue-corps [data-action]"
      ? $("dialogue-corps").querySelectorAll("[data-action]")
      : selecteur === "[data-menu-plus]" ? [$("menu-plus-bouton")] : []),
    addEventListener: (type, fn) => { (ecouteursDocumentFichiers[type] ??= []).push(fn); },
  };
  globalThis.MutationObserver = class {
    constructor(rappel) { this.rappel = rappel; }
    observe(cible) { this.cible = cible; observateursMutation.push(this); }
  };
  const racineOpfs = semer();
  await semerArchive(racineOpfs.enfants.get("Pwavron"));
  globalThis.caches = {
    async open() {
      return {
        async match() { return { ok: true }; },
        async put() {},
        async delete() { return true; },
      };
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    value: {
      storage: { getDirectory: async () => racineOpfs },
      canShare: () => true,
      share: async (donnees) => { partages.push(donnees.files.map((f) => f.name)); },
    },
    configurable: true,
  });
  globalThis.location = { href: new URL("../apps/gestionnaire-fichiers/", import.meta.url).href, reload() {} };
  URL.createObjectURL = () => "blob:simule";
  URL.revokeObjectURL = () => {};
  const vraiSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, delai, ...args) =>
    (delai >= 1000 ? { unref() {} } : vraiSetTimeout(fn, delai, ...args));

  await import(new URL("../apps/gestionnaire-fichiers/app.js?dom-simule=1", import.meta.url));
  await attendre();

  const noms = () => $("liste").children.map((ligne) => ligne.querySelector(".nom").textContent);
  const ligne = (nom) => $("liste").children.find(
    (l) => l.querySelector(".nom").textContent === nom);
  const ouvrirActions = async (nom) => {
    assert.ok(ligne(nom), `entrée ${nom} visible`);
    ligne(nom).querySelector(".actions").click();
    await attendre();
    assert.equal($("dialogue").open, true, `menu d'actions ouvert pour ${nom}`);
    assert.equal($("dialogue-titre").textContent, nom);
    return new Map($("dialogue-corps").querySelectorAll("[data-action]")
      .map((bouton) => [bouton.dataset.action, bouton]));
  };
  const cliquerAction = async (nom, action) => {
    const boutons = await ouvrirActions(nom);
    assert.ok(boutons.has(action), `bouton ${action} présent pour ${nom}`);
    boutons.get(action).click();
    await attendre();
  };
  const validerDialogue = async () => { $("dialogue-ok").click(); await attendre(); };
  const annulerDialogue = async () => { $("dialogue-annuler").click(); await attendre(); };
  const allerDans = async (nom) => { ligne(nom).querySelector(".infos").click(); await attendre(); };
  const retourRacine = async () => { $("ariane").children[0].click(); await attendre(); };

  // Ouverture de l'espace interne, faux système de fichiers.
  assert.equal($("choisir-dossier").disabled, true); // pas de picker Chrome ici
  $("espace-interne").click();
  await attendre();
  assert.ok(noms().includes("note.txt") && noms().includes("Documents"));
  // Capacité courte dans le bloc titre, aide dans le menu trois points :
  // ouverture du menu, choix de l'aide, menu refermé, dialogue complet.
  assert.ok($("capacite").textContent.length < 60, "capacité permanente courte");
  assert.match($("capacite").textContent, /Vrais dossiers/);
  assert.doesNotMatch($("capacite").textContent, /Ouvrir avec/);
  assert.equal($("menu-plus-fichiers").hidden, true);
  $("menu-plus-bouton").click();
  await attendre();
  assert.equal($("menu-plus-fichiers").hidden, false);
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "true");
  $("aide-bouton").click();
  await attendre();
  assert.equal($("menu-plus-fichiers").hidden, true, "menu refermé après le choix");
  assert.equal($("menu-plus-bouton").getAttribute("aria-expanded"), "false");
  const voileAide = document.body.children.find((e) => e.className.includes("aide-voile"));
  assert.ok(voileAide, "aide pas à pas affichée");
  assert.match(voileAide.textContent, /Ouvrir tes fichiers/);
  assert.match(voileAide.textContent, /Appui long sur un fichier/);
  assert.match(voileAide.textContent, /réinstallation/);
  assert.doesNotMatch(voileAide.textContent, /Crédits et licences/);
  voileAide.descendants().find((e) => e.textContent.trim() === "Fermer").click();
  await attendre();
  assert.equal(voileAide.supprime, true, "aide refermée");

  // Menu trois points : second toucher et clic extérieur le referment.
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-fichiers").hidden, false);
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-fichiers").hidden, true);
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-fichiers").hidden, false);
  for (const fn of ecouteursDocumentFichiers.click ?? []) {
    fn({ target: $("liste"), preventDefault() {}, stopPropagation() {} });
  }
  assert.equal($("menu-plus-fichiers").hidden, true);

  assert.ok(!noms().includes(".cache.txt")); // cachés masqués par défaut

  // --- Fichier : Informations, puis Fermer du dialogue d'informations ---
  await cliquerAction("note.txt", "infos");
  assert.equal($("dialogue").open, true);
  assert.equal($("dialogue-titre").textContent, "Informations");
  assert.match($("dialogue-corps").innerHTML, /note\.txt/);
  await validerDialogue();
  assert.equal($("dialogue").open, false);

  // --- Fichier : Fermer et Retour du menu lui-même ---
  await ouvrirActions("note.txt");
  await validerDialogue(); // Fermer
  assert.equal($("dialogue").open, false);
  await ouvrirActions("note.txt");
  await annulerDialogue(); // Retour
  assert.equal($("dialogue").open, false);
  assert.ok(noms().includes("note.txt"));

  // --- Fichier : Renommer ---
  await cliquerAction("note.txt", "renommer");
  assert.equal($("dialogue").open, true);
  assert.equal($("dialogue-champ").value, "note.txt");
  $("dialogue-champ").value = "note-renommee.txt";
  await validerDialogue();
  assert.ok(noms().includes("note-renommee.txt") && !noms().includes("note.txt"));
  assert.match($("message").textContent, /Renommé/);

  // --- Fichier : Copier puis Coller dans Documents ---
  await cliquerAction("a-copier.txt", "copier");
  assert.equal($("coller").disabled, false);
  assert.match($("message").textContent, /Copié/);
  await allerDans("Documents");
  $("coller").click();
  await attendre();
  assert.ok(noms().includes("a-copier.txt"));
  await retourRacine();
  assert.ok(noms().includes("a-copier.txt")); // original toujours là

  // --- Fichier : Couper puis Coller dans Documents ---
  await cliquerAction("a-couper.txt", "couper");
  assert.match($("message").textContent, /Coupé/);
  await allerDans("Documents");
  $("coller").click();
  await attendre();
  assert.ok(noms().includes("a-couper.txt"));
  await retourRacine();
  assert.ok(!noms().includes("a-couper.txt")); // déplacé, plus à la racine
  assert.equal($("coller").disabled, true);

  // --- Fichier : Exporter et Partager ---
  await cliquerAction("a-exporter.txt", "exporter");
  assert.deepEqual(telechargements, ["a-exporter.txt"]);
  await cliquerAction("a-partager.txt", "partager");
  assert.deepEqual(partages, [["a-partager.txt"]]);

  // --- Fichier : Supprimer, annulation d'abord, puis corbeille ---
  await cliquerAction("a-supprimer.txt", "supprimer");
  assert.equal($("dialogue").open, true);
  assert.match($("dialogue-titre").textContent, /corbeille/);
  await annulerDialogue();
  assert.ok(noms().includes("a-supprimer.txt")); // rien n'a bougé
  await cliquerAction("a-supprimer.txt", "supprimer");
  await validerDialogue();
  assert.ok(!noms().includes("a-supprimer.txt"));
  assert.match($("message").textContent, /corbeille/);
  $("corbeille").click();
  await attendre();
  const dansCorbeille = noms().find((nom) => nom.endsWith("-a-supprimer.txt"));
  assert.ok(dansCorbeille, "fichier présent dans la corbeille");
  await cliquerAction(dansCorbeille, "supprimer");
  assert.match($("dialogue-titre").textContent, /définitivement/);
  await validerDialogue();
  assert.ok(!noms().includes(dansCorbeille));
  await retourRacine();

  // --- Dossier : boutons présents, pas d'exporter/partager inventés ---
  const boutonsDossier = await ouvrirActions("Documents");
  assert.deepEqual([...boutonsDossier.keys()],
    ["creer-archive", "infos", "renommer", "copier", "couper", "supprimer"]);
  boutonsDossier.get("infos").click();
  await attendre();
  assert.equal($("dialogue-titre").textContent, "Informations");
  assert.match($("dialogue-corps").innerHTML, /Dossier/);
  await validerDialogue();

  await cliquerAction("dossier-a-renommer", "renommer");
  $("dialogue-champ").value = "dossier-renomme";
  await validerDialogue();
  assert.ok(noms().includes("dossier-renomme"));

  await cliquerAction("dossier-a-copier", "copier");
  await allerDans("Documents");
  $("coller").click();
  await attendre();
  assert.ok(noms().includes("dossier-a-copier"));
  await retourRacine();
  assert.ok(noms().includes("dossier-a-copier"));

  await cliquerAction("dossier-a-couper", "couper");
  await allerDans("Documents");
  $("coller").click();
  await attendre();
  assert.ok(noms().includes("dossier-a-couper"));
  await retourRacine();
  assert.ok(!noms().includes("dossier-a-couper"));

  await cliquerAction("dossier-a-supprimer", "supprimer");
  await validerDialogue();
  assert.ok(!noms().includes("dossier-a-supprimer"));

  // --- Sélection multiple : chaque bouton de la barre ---
  const cocher = (nom) => {
    const caseSel = ligne(nom).querySelector("input");
    caseSel.checked = true;
    caseSel.change();
  };
  cocher("sel-copier1.txt"); cocher("sel-copier2.txt");
  assert.equal($("barre-selection").hidden, false);
  assert.match($("selection-info").textContent, /2 éléments/);
  $("sel-copier").click();
  await attendre();
  await allerDans("Documents");
  $("coller").click();
  await attendre();
  assert.ok(noms().includes("sel-copier1.txt") && noms().includes("sel-copier2.txt"));
  await retourRacine();

  cocher("sel-couper.txt");
  $("sel-couper").click();
  await attendre();
  await allerDans("Documents");
  $("coller").click();
  await attendre();
  assert.ok(noms().includes("sel-couper.txt"));
  await retourRacine();
  assert.ok(!noms().includes("sel-couper.txt"));

  cocher("sel-export.txt");
  $("sel-exporter").click();
  await attendre();
  assert.ok(telechargements.includes("sel-export.txt"));
  $("sel-annuler").click();
  await attendre();
  assert.equal($("barre-selection").hidden, true);
  assert.equal(ligne("sel-export.txt").querySelector("input").checked, false);

  cocher("sel-supprimer.txt");
  $("sel-supprimer").click();
  await attendre();
  assert.equal($("dialogue").open, true);
  await validerDialogue();
  assert.ok(!noms().includes("sel-supprimer.txt"));

  // --- Autres panneaux et outils du même écran ---
  $("nouveau-dossier").click();
  await attendre();
  $("dialogue-champ").value = "Nouveau";
  await validerDialogue();
  assert.ok(noms().includes("Nouveau"));

  $("nouveau-fichier").click();
  await attendre();
  $("dialogue-champ").value = "nouveau.txt";
  await validerDialogue();
  assert.ok(noms().includes("nouveau.txt"));

  fichiersEnAttente = [new File(["importé"], "importe.txt")];
  $("importer").click();
  await attendre();
  assert.ok(noms().includes("importe.txt"));

  const fichierDossier = new File(["dedans"], "inner.txt");
  Object.defineProperty(fichierDossier, "webkitRelativePath", { value: "Importe/inner.txt" });
  fichiersEnAttente = [fichierDossier];
  $("importer-dossier").click();
  await attendre();
  assert.ok(noms().includes("Importe"));
  await allerDans("Importe");
  assert.ok(noms().includes("inner.txt"));
  await retourRacine();

  $("recherche").value = "note-renommee";
  $("recherche").input();
  await attendre();
  assert.deepEqual(noms(), ["note-renommee.txt"]);
  $("recherche").value = "";
  $("recherche").input();
  await attendre();

  // Tri et fichiers cachés vivent dans le menu trois points, qui reste
  // ouvert pendant le réglage, puis se referme à Échap.
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-fichiers").hidden, false);
  $("tri").click();
  assert.equal($("menu-plus-fichiers").hidden, false, "réglage sans fermeture");
  $("tri").value = "taille";
  $("tri").change();
  await attendre();
  assert.ok(noms().length > 1);
  $("caches").checked = true;
  $("caches").click();
  assert.equal($("menu-plus-fichiers").hidden, false, "case sans fermeture");
  $("caches").change();
  await attendre();
  assert.ok(noms().includes(".cache.txt"));
  $("caches").checked = false;
  $("caches").change();
  await attendre();
  assert.ok(!noms().includes(".cache.txt"));
  for (const fn of ecouteursDocumentFichiers.keydown ?? []) fn({ key: "Escape" });
  assert.equal($("menu-plus-fichiers").hidden, true);

  // Vue grille/liste : icône conservée, libellé et aria suivent.
  $("vue").click();
  await attendre();
  assert.match($("liste").className, /grille/);
  assert.equal($("vue-libelle").textContent, "Liste");
  assert.equal($("vue").getAttribute("aria-label"), "Afficher en liste");
  $("vue").click();
  await attendre();
  assert.doesNotMatch($("liste").className, /grille/);
  assert.equal($("vue-libelle").textContent, "Grille");

  // --- Clic droit : même menu, avec Convertir ---
  ligne("photo.png").emettre("contextmenu");
  await attendre();
  assert.equal($("dialogue").open, true);
  let actionsMenu = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((bouton) => [bouton.dataset.action, bouton]));
  assert.ok(actionsMenu.has("convertir") && actionsMenu.has("creer-archive"));
  actionsMenu.get("convertir").click();
  await attendre();
  assert.equal(globalThis.location.href, "../convertisseur/");
  let demande = JSON.parse(memoire.get("pwavron-beta:demande-inter-app"));
  assert.equal(demande.action, "convertir");
  assert.deepEqual(demande.entrees[0].segments, ["photo.png"]);
  assert.equal(demande.retour.url, "../gestionnaire-fichiers/");
  globalThis.location.href = new URL("../apps/gestionnaire-fichiers/", import.meta.url).href;
  $("sel-annuler").click();
  await attendre();

  // --- Appui long tactile : sélection + menu contextuel ---
  ligne("photo.png").emettre("pointerdown", { pointerType: "touch" });
  await new Promise((r) => setTimeout(r, 650));
  await attendre();
  assert.equal($("dialogue").open, true);
  assert.match($("selection-info").textContent, /1 élément/);
  await annulerDialogue();
  $("sel-annuler").click();
  await attendre();

  // --- Archive : parcourir, extraire, créer, ajouter ---
  const boutonsArchive = await ouvrirActions("archive.zip");
  for (const action of ["convertir", "parcourir-archive", "extraire",
    "extraire-vers", "creer-archive", "ajouter-archive"]) {
    assert.ok(boutonsArchive.has(action), `action archive ${action}`);
  }
  boutonsArchive.get("parcourir-archive").click();
  await attendreLong();
  assert.ok(noms().includes("dedans"), $("message").textContent);
  await allerDans("dedans");
  assert.ok(noms().includes("bonjour.txt"));
  await cliquerAction("bonjour.txt", "extraire");
  await attendreLong();
  assert.match($("message").textContent, /extrait/);
  await retourRacine();
  assert.ok(noms().includes("dedans"), $("message").textContent); // extrait dans le dossier de l'archive

  await cliquerAction("importe.txt", "creer-archive");
  assert.equal($("dialogue-titre").textContent, "Créer une archive");
  let formats = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((bouton) => [bouton.dataset.action, bouton]));
  formats.get("zip").click();
  await attendre();
  assert.equal($("dialogue-champ").value, "importe.zip");
  await validerDialogue(); // nom
  await attendre();
  assert.equal($("dialogue-champ").type, "password");
  await validerDialogue(); // mot de passe vide
  await attendreLong();
  assert.ok(noms().includes("importe.zip"), $("message").textContent);

  await cliquerAction("nouveau.txt", "ajouter-archive");
  let destinations = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((bouton) => [bouton.dataset.action, bouton]));
  destinations.get("archive:importe.zip").click();
  await attendre();
  await validerDialogue(); // mot de passe vide
  await attendreLong();
  assert.match($("message").textContent, /ajouté/);

  // Module archives déplacé dans le menu : panneau d'état, menu refermé.
  assert.match($("module-archives").getAttribute("aria-label") ?? "", /archives/);
  $("menu-plus-bouton").click();
  assert.equal($("menu-plus-fichiers").hidden, false);
  $("module-archives").click();
  await attendre();
  assert.equal($("menu-plus-fichiers").hidden, true);
  assert.equal($("dialogue").open, true);
  assert.match($("dialogue-corps").innerHTML, /installé/);
  await validerDialogue();

  // Toucher un fichier texte : aperçu rapide intégré, sans changer
  // d'application ; bouton Éditer ensuite, demande déposée en stockage
  // local même origine avec le chemin à résoudre.
  ligne("note-renommee.txt").querySelector(".infos").click();
  await attendre();
  assert.equal($("apercu").hidden, false);
  assert.equal($("apercu-ouvrir-app").textContent, "Éditer");
  $("apercu-ouvrir-app").click();
  await attendre();
  assert.equal(globalThis.location.href, "../editeur/");
  const enAttente = JSON.parse(memoire.get("pwavron-beta:demande-inter-app"));
  assert.equal(enAttente.nom, "note-renommee.txt");
  assert.deepEqual(enAttente.segments, ["note-renommee.txt"]);
  assert.equal(enAttente.source, "interne");
  assert.equal(enAttente.action, "editer");

  // Aperçu rapide intégré : toucher une image l'affiche dans le
  // Gestionnaire, sans ouvrir le Lecteur ; balayage, zoom, fermeture,
  // puis bouton application complète seulement sur demande.
  await retourRacine();
  const urlAvant = globalThis.location.href;
  ligne("photo.png").querySelector(".infos").click();
  await attendreLong();
  assert.equal($("apercu").hidden, false);
  assert.equal($("apercu-titre").textContent, "photo.png");
  assert.equal($("apercu-image").hidden, false);
  assert.equal(globalThis.location.href, urlAvant);
  $("apercu-suivant").click();
  await attendreLong();
  assert.equal($("apercu-titre").textContent, "photo2.png");
  assert.equal($("apercu-compteur").textContent, "2 / 2");
  $("apercu-precedent").click();
  await attendreLong();
  assert.equal($("apercu-titre").textContent, "photo.png");
  $("apercu-zoom").click();
  assert.match($("apercu-image").style.transform, /scale\(2\.5\)/);
  $("apercu-fermer").click();
  assert.equal($("apercu").hidden, true);
  assert.ok(noms().includes("photo.png"));
  ligne("note-renommee.txt").querySelector(".infos").click();
  await attendreLong();
  assert.equal($("apercu").hidden, false);
  assert.match($("apercu-texte").textContent, /contenu de note/);
  assert.equal($("apercu-ouvrir-app").textContent, "Éditer");
  // « Copier tout » de l'aperçu (bug du 2027-01-02) : le fichier
  // entier, pas seulement l'aperçu affiché.
  assert.equal($("apercu-copier-tout").hidden, false);
  let copieApercu = null;
  globalThis.navigator.clipboard = {
    writeText: async (texte) => { copieApercu = texte; },
  };
  $("apercu-copier-tout").click();
  await attendreLong();
  assert.match(copieApercu ?? "", /contenu de note/);
  assert.match($("apercu-compteur").textContent, /ligne\(s\) copiées/);
  $("apercu-fermer").click();
  ligne("photo.png").querySelector(".infos").click();
  await attendreLong();
  assert.equal($("apercu-ouvrir-app").textContent, "Ouvrir dans le Lecteur");
  $("apercu-ouvrir-app").click();
  await attendreLong();
  assert.equal($("apercu").hidden, true);
  assert.match(globalThis.location.href, /lecteur-multimedia/);
});
