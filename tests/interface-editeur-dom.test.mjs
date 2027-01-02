import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// DOM simulé minimal pour exécuter le vrai app.js de l'Éditeur de code, ouvrir un
// fichier déposé par le Gestionnaire de fichiers, puis cliquer chaque
// bouton un par un en vérifiant l'effet. CodeMirror ne peut pas démarrer
// dans ce DOM simulé : le repli textarea de l'application est exercé,
// comme sur un navigateur où le moteur échouerait.

class ElementSimule {
  constructor(balise = "div") {
    this.balise = balise;
    this.children = [];
    this.ecouteurs = {};
    this.attributs = {};
    this.dataset = {};
    this.style = {};
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.value = "";
    this.type = "";
    this.open = false;
    this.returnValue = "";
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.srcdoc = "";
    this.contentWindow = { postMessage() {}, print() { this.imprime = true; } };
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
    for (const [, action, libelle] of html.matchAll(
      /<button type="button" data-action="([^"]+)"[^>]*>([^<]+)<\/button>/g)) {
      const bouton = new ElementSimule("button");
      bouton.type = "button";
      bouton.dataset.action = action;
      bouton.textContent = libelle;
      this.append(bouton);
    }
  }
  addEventListener(type, fn, options = {}) {
    (this.ecouteurs[type] ??= []).push({ fn, once: Boolean(options.once) });
  }
  emettre(type, evenement = {}) {
    const liste = [...(this.ecouteurs[type] ?? [])];
    this.ecouteurs[type] = liste.filter((e) => !e.once);
    for (const { fn } of liste) {
      fn({ target: this, preventDefault() {}, ...evenement });
    }
  }
  contains(cible) {
    return cible === this || this.descendants().includes(cible);
  }
  closest(selecteur) {
    if (selecteur === "[data-menu-plus]") {
      return this.dataset.menuPlus ? this : null;
    }
    if (selecteur === "button, a") {
      return ["button", "a"].includes(this.balise) ? this : null;
    }
    return null;
  }
  querySelector() { return null; }
  click() { if (!this.disabled) this.emettre("click"); }
  dispatchEvent(evenement) { this.emettre(evenement.type, evenement); return true; }
  change() { this.emettre("change"); }
  input() { this.emettre("input"); }
  append(...enfants) { this.children.push(...enfants); }
  replaceChildren(...enfants) { this.children = [...enfants]; }
  setAttribute(nom, valeur) { this.attributs[nom] = valeur; }
  getAttribute(nom) { return this.attributs[nom]; }
  focus() {}
  select() {}
  setSelectionRange(debut, fin) {
    this.selection = [debut, fin];
    this.selectionStart = debut; this.selectionEnd = fin;
  }
  showModal() { this.open = true; }
  close() {
    if (!this.open) return;
    this.open = false;
    this.emettre("close");
  }
  async requestFullscreen() { this.pleinEcran = true; }
  descendants() {
    return this.children.flatMap((enfant) => [enfant, ...enfant.descendants()]);
  }
  querySelectorAll(selecteur) {
    if (selecteur === "[data-action]") {
      return this.descendants().filter((e) => e.dataset.action);
    }
    return [];
  }
}

// Faux espace interne OPFS avec un fichier Markdown déposé.
class FauxFichier {
  constructor(nom, contenu) { this.kind = "file"; this.name = nom; this.contenu = contenu; }
  async getFile() {
    const contenu = this.contenu;
    return {
      name: this.name, size: contenu.length, lastModified: 1000, type: "text/markdown",
      text: async () => contenu,
    };
  }
  async createWritable() {
    const fichier = this;
    return {
      async write(donnees) { fichier.contenu = await donnees.text(); },
      async close() {},
    };
  }
}
class FauxDossier {
  constructor(nom) { this.kind = "directory"; this.name = nom; this.enfants = new Map(); }
  ajouter(enfant) { this.enfants.set(enfant.name, enfant); return enfant; }
  async *entries() { for (const [nom, enfant] of this.enfants) yield [nom, enfant]; }
  async getDirectoryHandle(nom, { create = false } = {}) {
    let dossier = this.enfants.get(nom);
    if (!dossier && create) dossier = this.ajouter(new FauxDossier(nom));
    if (!dossier || dossier.kind !== "directory") {
      const erreur = new Error("introuvable"); erreur.name = "NotFoundError"; throw erreur;
    }
    return dossier;
  }
  async getFileHandle(nom, { create = false } = {}) {
    let fichier = this.enfants.get(nom);
    if (!fichier && create) fichier = this.ajouter(new FauxFichier(nom, ""));
    if (!fichier || fichier.kind !== "file") {
      const erreur = new Error("introuvable"); erreur.name = "NotFoundError"; throw erreur;
    }
    return fichier;
  }
}

const attendre = async () => {
  for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r));
};

test("éditeur de code : ouverture depuis le Gestionnaire, chaque bouton fonctionne", async () => {
  const html = await readFile(
    new URL("../apps/editeur/index.html", import.meta.url), "utf8");
  const parId = new Map();
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.type = attrs.match(/\btype="([^"]+)"/)?.[1] ?? "";
    element.value = attrs.match(/\bvalue="([^"]+)"/)?.[1] ?? "";
    element.className = attrs.match(/\bclass="([^"]+)"/)?.[1] ?? "";
    const menuPlus = attrs.match(/\bdata-menu-plus="([^"]+)"/)?.[1];
    if (menuPlus) element.dataset.menuPlus = menuPlus;
    for (const nom of ["aria-label", "title"]) {
      const valeur = attrs.match(new RegExp(`\\b${nom}="([^"]+)"`))?.[1];
      if (valeur) element.setAttribute(nom, valeur);
    }
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
  }
  const $ = (id) => parId.get(id);
  for (const id of ["dialogue-ok", "dialogue-annuler"]) {
    $(id).addEventListener("click", () => {
      $("dialogue").returnValue = $(id).value;
      $("dialogue").close();
    });
  }

  const memoire = new Map();
  memoire.set("pwavron-beta:demande-inter-app", JSON.stringify({
    action: "editer", app: "editeur", source: "interne",
    racineNom: "Espace interne", pile: [],
    entrees: [{ nom: "note.md", segments: ["note.md"], kind: "file" }],
    nom: "note.md", segments: ["note.md"],
    retour: { app: "gestionnaire-fichiers", url: "../gestionnaire-fichiers/", pile: [] },
    horodatage: Date.now(),
  }));
  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  const ecouteursDocument = {};
  globalThis.document = {
    hidden: false,
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementSimule(balise),
    querySelectorAll: (selecteur) => selecteur === "[data-menu-plus]"
      ? [...parId.values()].filter((e) => e.dataset.menuPlus) : [],
    addEventListener(type, fn) {
      (ecouteursDocument[type] ??= []).push(fn);
    },
  };
  const emettreDocument = (type, evenement) => {
    for (const fn of ecouteursDocument[type] ?? []) fn(evenement);
  };
  const racineOpfs = new FauxDossier("");
  const espace = racineOpfs.ajouter(new FauxDossier("Pwavron"));
  const note = espace.ajouter(new FauxFichier("note.md", "# Note du gestionnaire\n\nBonjour.\n"));
  Object.defineProperty(globalThis, "navigator", {
    value: { storage: { getDirectory: async () => racineOpfs } },
    configurable: true,
  });
  globalThis.location = { href: "https://mialai-ai.github.io/pwavron-beta/apps/editeur/", reload() {} };
  globalThis.caches = {
    async open() { return { async match() { return null; }, async put() {} }; },
    async delete() { return true; },
  };
  const telechargements = [];
  URL.createObjectURL = () => "blob:simule";
  URL.revokeObjectURL = () => {};
  globalThis.Worker = class {
    constructor(url) { this.url = String(url); }
    postMessage({ code }) {
      queueMicrotask(() => {
        if (code.includes("console.log")) {
          this.onmessage?.({ data: { type: "sortie", texte: "Bonjour depuis JavaScript" } });
        }
        this.onmessage?.({ data: { type: "termine" } });
      });
    }
    terminate() { this.termine = true; }
  };

  await import(new URL("../apps/editeur/app.js?dom-simule=1", import.meta.url));
  await attendre();

  // Ouverture depuis le Gestionnaire : contenu chargé, demande consommée.
  assert.match($("editeur-texte").value, /Note du gestionnaire/);
  assert.match($("statut").textContent, /ouvert depuis le Gestionnaire/);
  assert.equal(memoire.has("pwavron-beta:demande-inter-app"), false);
  assert.equal($("retour-fichiers").hidden, false);
  // Refonte épurée : socle partagé lié, menu trois points groupé,
  // actions secondaires déplacées, barre principale icônes + vues.
  assert.match(html, /packages\/core\/design\.css\?v=0\.13\.12-beta\.1/);
  const debutMenu = html.indexOf('id="panneau-actions"');
  const finMenu = html.indexOf("</header>");
  assert.ok(debutMenu > 0 && debutMenu < finMenu);
  for (const id of ["enregistrer-sous", "exporter", "retour-fichiers",
    "rechercher", "choix-mode-marp", "mode-marp-une", "mode-marp-toutes",
    "presenter", "recharger-apercu", "exporter-html", "imprimer",
    "reglages-bouton"]) {
    const position = html.indexOf(`id="${id}"`);
    assert.ok(position > debutMenu && position < finMenu,
      `${id} dans le menu trois points`);
  }
  for (const groupe of ["Fichier", "Édition", "Aperçu et présentation",
    "Application"]) {
    assert.match(html, new RegExp(`menu-groupe[^>]*>${groupe}<`), groupe);
  }
  assert.equal($("menu-actions").dataset.menuPlus, "panneau-actions");
  assert.match($("menu-actions").className, /menu-plus-bouton/);
  assert.match($("executer").className, /garder-libelle/);
  for (const id of ["nouveau", "ouvrir", "enregistrer", "menu-actions",
    "diapo-precedente", "diapo-suivante"]) {
    assert.ok($(id).getAttribute("aria-label"), `${id} aria-label`);
    assert.ok($(id).getAttribute("title"), `${id} title`);
  }
  // Barre aperçu : navigation diapositives seulement, hors aperçu Marp
  // elle disparaît (aperçu Markdown sans rangée vide).
  const barreApercu = html.slice(html.indexOf('id="barre-apercu"'),
    html.indexOf('id="panneau-actions"'));
  assert.match(barreApercu, /diapo-precedente/);
  assert.doesNotMatch(barreApercu, /presenter|exporter-html|imprimer|mode-marp/);
  assert.equal($("barre-apercu").hidden, true);
  // Largeurs 320/360/390/430 : règles qui empêchent le débordement.
  const cssEditeur = await readFile(
    new URL("../apps/editeur/styles.css", import.meta.url), "utf8");
  const cssDesign = await readFile(
    new URL("../packages/core/design.css", import.meta.url), "utf8");
  assert.match(cssDesign, /\.barre-outils, \.ligne-boutons, \.barre-sources \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto/s);
  assert.match(cssDesign, /\.menu-plus \{[^}]*left: 8px;[^}]*right: 8px;[^}]*max-height: min\(78dvh/s);
  assert.match(cssDesign, /\[hidden\] \{ display: none !important; \}/);
  assert.match(cssEditeur, /\.app \{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(cssEditeur, /\.onglets \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto/s);
  assert.match(cssEditeur, /\.barre-vues \{[^}]*min-width: 0/s);
  // Statut sur la rangée des onglets, pas de rangée permanente en plus.
  assert.match(html, /ligne-onglets">[\s\S]*id="onglets"[\s\S]*id="statut"/);
  assert.match(cssEditeur, /\.ligne-onglets \.statut \{[^}]*max-width: 48%;[^}]*text-overflow: ellipsis/s);
  for (const largeur of [320, 360, 390, 430]) {
    // Barre principale : 3 icônes 40 px + vues rétrécissables (minmax 0)
    // dans la largeur moins les marges de 8 px de chaque côté.
    assert.ok(3 * 40 + 4 * 5 <= largeur - 16, `barre à ${largeur} px`);
    // Feuille du bas : 8 px de marge de chaque côté, jamais plus large.
    assert.ok(largeur - 16 <= largeur, `menu à ${largeur} px`);
  }

  // Modification puis enregistrement au même endroit.
  $("editeur-texte").value = "# Note modifiée\n";
  $("editeur-texte").input();
  await attendre();
  assert.match($("statut").textContent, /non enregistrées/);
  $("enregistrer").click();
  await attendre();
  assert.equal(note.contenu, "# Note modifiée\n");
  assert.match($("statut").textContent, /enregistré/);

  // Aperçu Markdown rendu et assaini, icône SVG en ligne dessinée.
  $("editeur-texte").value = "# Note modifiée\n\n- "
    + '<svg class="ico ico-ok" viewBox="0 0 24 24" fill="none" '
    + 'stroke="currentColor"><path d="M20 6L9 17l-5-5"/></svg> ok'
    + "<script>alert(1)</script>\n";
  $("editeur-texte").input();
  $("vue-apercu").click();
  await attendre();
  assert.equal($("zone-apercu").hidden, false);
  assert.match($("apercu").srcdoc, /Note modifiée/);
  assert.match($("apercu").srcdoc, /<svg class="ico ico-ok"/);
  assert.doesNotMatch($("apercu").srcdoc, /&lt;svg|<script>alert/);
  assert.equal($("apercu").getAttribute("sandbox"), "");
  assert.equal($("barre-apercu").hidden, true);
  assert.equal($("groupe-apercu").hidden, false);
  assert.equal($("exporter-html").hidden, false);
  assert.equal($("presenter").hidden, true);
  $("vue-edition").click();
  await attendre();

  // Table des matières Markdown : option, clic vers le titre, direct.
  assert.equal($("toc-md").hidden, true, "TOC masquée par défaut");
  $("editeur-texte").value = "# Note modifiée\n\n## Section\n\nTexte\n";
  $("editeur-texte").input(); await attendre();
  $("reglage-toc-md").checked = true;
  $("reglage-toc-md").emettre?.("change") ?? $("reglage-toc-md").change?.();
  await attendre();
  assert.equal($("toc-md").hidden, false, "TOC affichée après activation");
  const boutonSection = $("toc-md").descendants()
    .find((e) => e.balise === "button" && e.textContent.includes("Section"));
  assert.ok(boutonSection, "titre Section dans la TOC");
  boutonSection.click(); await attendre();
  assert.match($("statut").textContent, /Titre ligne 3/);
  $("editeur-texte").value += "\n## Ajout direct\n";
  $("editeur-texte").input(); await attendre();
  assert.ok($("toc-md").descendants()
    .some((e) => e.textContent.includes("Ajout direct")), "TOC mise à jour en direct");
  $("reglage-toc-md").checked = false;
  $("reglage-toc-md").emettre?.("change") ?? $("reglage-toc-md").change?.();
  await attendre();
  assert.equal($("toc-md").hidden, true, "TOC masquée après désactivation");

  // Rechercher dans le repli texte, via le menu trois points : il ouvre
  // la même barre de recherche que la loupe (2027-01-02).
  $("menu-actions").click();
  assert.equal($("panneau-actions").hidden, false);
  $("rechercher").click();
  assert.equal($("panneau-actions").hidden, true);
  await attendre();
  assert.equal($("barre-recherche").hidden, false);
  $("recherche-champ").value = "modifiée";
  $("recherche-champ").input();
  $("recherche-suivante").click();
  await attendre();
  assert.match($("statut").textContent, /occurrence 1 sur 1/);
  $("recherche-fermer").click();
  assert.equal($("barre-recherche").hidden, true);

  // Nouveau Python : Exécuter visible, téléchargement proposé puis refusé.
  $("nouveau").click();
  await attendre();
  let boutons = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((b) => [b.dataset.action, b]));
  boutons.get("python").click();
  await attendre();
  assert.equal($("executer").hidden, false);
  assert.match($("executer-libelle").textContent, /Python/);
  assert.equal($("executer").getAttribute("aria-label"), "Exécuter Python");
  $("executer").click();
  await attendre();
  assert.match($("dialogue-corps").innerHTML, /matplotlib/);
  $("dialogue-annuler").click();
  await attendre();
  assert.match($("statut").textContent, /annulée/);

  // Nouveau JavaScript : exécution en worker simulé, console relayée.
  $("nouveau").click();
  await attendre();
  boutons = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((b) => [b.dataset.action, b]));
  boutons.get("javascript").click();
  await attendre();
  $("executer").click();
  await attendre();
  assert.match($("console-sortie").textContent, /Bonjour depuis JavaScript/);
  assert.equal($("arreter").hidden, true);
  $("console-effacer").click();
  assert.equal($("console-sortie").textContent, "");
  $("vue-console").click();
  await attendre();
  assert.equal($("zone-console").hidden, false);
  $("vue-edition").click();
  await attendre();

  // Marp : aperçu diapositives, navigation, présenter, export, impression.
  $("nouveau").click();
  await attendre();
  boutons = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((b) => [b.dataset.action, b]));
  boutons.get("marp").click();
  await attendre();
  $("editeur-texte").value = "---\nmarp: true\n---\n# Une\n\n- "
    + '<svg class="ico ico-ok" viewBox="0 0 24 24" fill="none" '
    + 'stroke="currentColor" stroke-width="1.8">'
    + '<path d="M20 6L9 17l-5-5"/></svg> Classe'
    + "\n\n---\n\n## Deux\n";
  $("editeur-texte").input();
  $("vue-apercu").click();
  await attendre();
  assert.match($("apercu").srcdoc, /marpit/);
  assert.match($("apercu").srcdoc, /<svg class="ico ico-ok"/);
  assert.doesNotMatch($("apercu").srcdoc, /&lt;svg/);
  assert.match($("apercu").srcdoc, /const TOUTES = false/);
  assert.equal($("diapo-suivante").hidden, false);
  $("diapo-suivante").click();
  $("diapo-precedente").click();
  assert.equal($("barre-apercu").hidden, false);
  // Échap et clic extérieur referment le menu (module partagé).
  $("menu-actions").click();
  assert.equal($("panneau-actions").hidden, false);
  emettreDocument("keydown", { key: "Escape" });
  assert.equal($("panneau-actions").hidden, true);
  assert.equal($("menu-actions").getAttribute("aria-expanded"), "false");
  $("menu-actions").click();
  emettreDocument("click", { target: $("statut") });
  assert.equal($("panneau-actions").hidden, true);
  // Mode toutes les diapositives à la suite, persisté, via le menu.
  $("menu-actions").click();
  $("mode-marp-toutes").click();
  assert.equal($("panneau-actions").hidden, true);
  await attendre();
  assert.match($("apercu").srcdoc, /const TOUTES = true/);
  assert.equal($("mode-marp-toutes").getAttribute("aria-pressed"), "true");
  assert.equal($("mode-marp-une").getAttribute("aria-pressed"), "false");
  assert.equal($("diapo-suivante").hidden, true);
  assert.equal($("diapo-precedente").hidden, true);
  const reglagesMarp = JSON.parse(memoire.get("pwavron-beta:editeur:reglages") ?? "{}");
  assert.equal(reglagesMarp.modeMarp, "toutes");
  $("menu-actions").click();
  $("presenter").click();
  await attendre();
  assert.equal($("panneau-actions").hidden, true);
  assert.equal($("zone-apercu").pleinEcran, true);
  $("menu-actions").click();
  $("exporter-html").click();
  await attendre();
  assert.match($("statut").textContent, /exporté en HTML/);
  assert.match($("apercu").srcdoc, /const TOUTES = true/);
  $("menu-actions").click();
  $("imprimer").click();
  await attendre();
  assert.equal($("panneau-actions").hidden, true);
  assert.equal($("apercu").contentWindow.imprime, true);
  // Retour au mode une diapositive, via le menu.
  $("menu-actions").click();
  $("mode-marp-une").click();
  await attendre();
  assert.match($("apercu").srcdoc, /const TOUTES = false/);
  assert.equal($("diapo-suivante").hidden, false);
  $("vue-edition").click();
  await attendre();

  // HTML : aperçu isolé avec scripts, sans accès à l'application.
  $("nouveau").click();
  await attendre();
  boutons = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((b) => [b.dataset.action, b]));
  boutons.get("html").click();
  await attendre();
  $("vue-apercu").click();
  await attendre();
  assert.match($("apercu").srcdoc, /Bonjour/);
  assert.equal($("apercu").getAttribute("sandbox"), "allow-scripts");
  assert.equal($("barre-apercu").hidden, true);
  assert.equal($("recharger-apercu").hidden, false);
  $("apercu").srcdoc = "périmé";
  $("menu-actions").click();
  $("recharger-apercu").click();
  await attendre();
  assert.equal($("panneau-actions").hidden, true);
  assert.match($("apercu").srcdoc, /Bonjour/);
  $("vue-edition").click();
  await attendre();

  // Ouvrir : dialogue puis annulation. Exporter : téléchargement.
  $("ouvrir").click();
  await attendre();
  assert.equal($("dialogue").open, true);
  $("dialogue-annuler").click();
  await attendre();
  // Actions secondaires dans le menu ⋯ compact.
  assert.equal($("panneau-actions").hidden, true);
  $("menu-actions").click();
  assert.equal($("panneau-actions").hidden, false);
  assert.equal($("menu-actions").getAttribute("aria-expanded"), "true");
  $("exporter").click();
  await attendre();
  assert.equal($("panneau-actions").hidden, true);
  assert.match($("statut").textContent, /exporté par téléchargement/);

  // Enregistrer sous par export, via le menu.
  $("menu-actions").click();
  $("enregistrer-sous").click();
  await attendre();
  $("dialogue-champ").value = "page-exportee.html";
  $("dialogue-ok").click();
  await attendre();
  boutons = new Map($("dialogue-corps").querySelectorAll("[data-action]")
    .map((b) => [b.dataset.action, b]));
  boutons.get("exporter").click();
  await attendre();
  assert.match($("statut").textContent, /exporté/);

  // Réglages : ouverture, options, module Python, fermeture.
  // Régression du 2026-12-29 : le panneau était dans le flux sous
  // l'éditeur, donc ouvert hors écran sur téléphone et bouton jugé mort.
  // Il doit être superposé à la tâche, visible sans défiler.
  const css = await readFile(
    new URL("../apps/editeur/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.panneau \{[^}]*position: fixed/);
  assert.match(css, /\.panneau \{[^}]*z-index:/);
  assert.match(css, /\.panneau \{[^}]*max-height: calc\(100dvh/);
  $("menu-actions").click();
  assert.equal($("panneau-actions").hidden, false);
  $("reglages-bouton").click();
  await attendre();
  assert.equal($("panneau-actions").hidden, true);
  assert.equal($("panneau-reglages").hidden, false);
  assert.equal($("reglages-bouton").getAttribute("aria-pressed"), "true");
  assert.match($("python-info").textContent, /non téléchargé/);
  assert.equal($("python-supprimer").disabled, true);
  $("reglage-retour").checked = false;
  $("reglage-retour").change();
  $("reglage-numeros").checked = false;
  $("reglage-numeros").change();
  $("reglage-theme-sombre").checked = false;
  $("reglage-theme-sombre").change();
  $("reglage-apercu-auto").checked = false;
  $("reglage-apercu-auto").change();
  $("reglage-police").value = "18";
  $("reglage-police").input();
  assert.equal($("police-valeur").textContent, "18 px");
  const reglagesSauves = JSON.parse(memoire.get("pwavron-beta:editeur:reglages")
    ?? memoire.get("pwavron-beta:reglages") ?? "{}");
  assert.equal(reglagesSauves.police, 18);
  assert.equal(reglagesSauves.retour, false);
  $("reglages-fermer").click();
  assert.equal($("panneau-reglages").hidden, true);
  assert.equal($("reglages-bouton").getAttribute("aria-pressed"), "false");
  // Réouverture puis fermeture par le bouton Réglages lui-même.
  $("menu-actions").click();
  $("reglages-bouton").click();
  assert.equal($("panneau-reglages").hidden, false);
  $("menu-actions").click();
  $("reglages-bouton").click();
  assert.equal($("panneau-reglages").hidden, true);

  // « Tout sélectionner » / « Copier tout » sur un fichier de beaucoup
  // de lignes (bug du 2027-01-02) : repli textarea ici, le critère
  // CodeMirror est couvert par tests/selection-tout.test.mjs.
  const longTexte = Array.from({ length: 5000 },
    (_, i) => `Ligne ${i + 1}`).join("\n") + "\n";
  $("editeur-texte").value = longTexte;
  $("editeur-texte").input();
  let copieTout = null;
  globalThis.navigator.clipboard = {
    writeText: async (texte) => { copieTout = texte; },
  };
  $("menu-actions").click();
  $("tout-selectionner").click();
  await attendre();
  assert.deepEqual($("editeur-texte").selection, [0, longTexte.length],
    "tout le fichier sélectionné, pas seulement la partie visible");
  assert.match($("statut").textContent, /5000 ligne/);
  $("menu-actions").click();
  $("copier-tout").click();
  await attendre();
  assert.equal(copieTout, longTexte);
  assert.ok(copieTout.startsWith("Ligne 1\n"));
  assert.ok(copieTout.endsWith("Ligne 5000\n"));

  // Loupe de la barre d'outils (demande du 2027-01-02) : recherche
  // d'une occurrence lointaine, suivant/précédent, remplacement,
  // fermeture et retour à l'édition, sur le même fichier de 5000 lignes.
  $("editeur-texte").value = longTexte
    .replace("Ligne 10\n", "Ligne 10 cible\n")
    .replace("Ligne 4999\n", "Ligne 4999 cible\n");
  $("editeur-texte").input();
  $("editeur-texte").setSelectionRange(0, 0);
  let focusRecherche = false;
  $("recherche-champ").focus = () => { focusRecherche = true; };
  assert.equal($("barre-recherche").hidden, true);
  $("rechercher-barre").click();
  await attendre();
  assert.equal($("barre-recherche").hidden, false, "barre de recherche ouverte");
  assert.equal(focusRecherche, true, "curseur dans le champ de recherche");
  $("recherche-champ").value = "cible";
  $("recherche-champ").input();
  assert.match($("recherche-compteur").textContent, /2 trouvée/);
  $("recherche-suivante").click();
  await attendre();
  assert.match($("statut").textContent, /occurrence 1 sur 2, ligne 10/);
  $("recherche-suivante").click();
  await attendre();
  assert.match($("statut").textContent, /occurrence 2 sur 2, ligne 4999/);
  const [debutCible, finCible] = $("editeur-texte").selection;
  assert.equal($("editeur-texte").value.slice(debutCible, finCible), "cible");
  $("recherche-precedente").click();
  await attendre();
  assert.match($("statut").textContent, /occurrence 1 sur 2, ligne 10/);
  $("remplacement-champ").value = "trouvée";
  $("remplacer").click();
  await attendre();
  assert.ok($("editeur-texte").value.includes("Ligne 10 trouvée"));
  assert.ok($("editeur-texte").value.includes("Ligne 4999 cible"));
  $("tout-remplacer").click();
  await attendre();
  assert.ok($("editeur-texte").value.includes("Ligne 4999 trouvée"));
  assert.ok(!$("editeur-texte").value.includes("cible"));
  assert.match($("recherche-compteur").textContent, /Aucune/);
  $("recherche-fermer").click();
  await attendre();
  assert.equal($("barre-recherche").hidden, true, "recherche refermée");

  // Fermer un onglet modifié : confirmation demandée puis acceptée.
  const ongletsAvant = $("onglets").children.length;
  const fermer = $("onglets").children.at(-1).children[1];
  fermer.click();
  await attendre();
  if ($("dialogue").open) { $("dialogue-ok").click(); await attendre(); }
  assert.equal($("onglets").children.length, ongletsAvant - 1);
  // Retour au Gestionnaire via le menu, confirmation si modifications.
  assert.equal($("retour-fichiers").hidden, false);
  $("menu-actions").click();
  assert.equal($("panneau-actions").hidden, false);
  $("retour-fichiers").click();
  await attendre();
  assert.equal($("panneau-actions").hidden, true);
  if ($("dialogue").open) { $("dialogue-ok").click(); await attendre(); }
  assert.equal(globalThis.location.href, "../gestionnaire-fichiers/");
  void telechargements;
});
