import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  annoterBoutonInfobulle,
  attacherMenuContextuel,
  initialiserInfobullesBoutons,
  initialiserInstallationPwa,
} from "../packages/core/menu.js";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");
const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class ElementSimule {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.attrs = new Map();
    this.listeners = new Map();
    this.parent = null;
  }
  setAttribute(nom, valeur) { this.attrs.set(nom, String(valeur)); }
  getAttribute(nom) { return this.attrs.get(nom) ?? null; }
  removeAttribute(nom) { this.attrs.delete(nom); }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  append(...enfants) {
    for (const enfant of enfants) {
      if (!enfant) continue;
      enfant.parent = this;
      this.children.push(enfant);
    }
  }
  prepend(...enfants) {
    const valides = enfants.filter(Boolean);
    for (const enfant of valides) enfant.parent = this;
    this.children = [...valides, ...this.children];
  }
  closest(selecteur) {
    let courant = this;
    while (courant) {
      if (selecteur.includes("button") && courant.tagName === "BUTTON") return courant;
      courant = courant.parent;
    }
    return null;
  }
  querySelector(selecteur) {
    const chercher = (element) => {
      for (const enfant of element.children) {
        if (selecteur === "[data-installer-pwa]" && enfant.dataset.installerPwa) return enfant;
        const trouve = chercher(enfant);
        if (trouve) return trouve;
      }
      return null;
    };
    return chercher(this);
  }
  matches() { return true; }
  getBoundingClientRect() {
    return { left: 100, top: 100, bottom: 140, width: 40, height: 40 };
  }
}

function documentSimule(boutons = [], panneaux = []) {
  const listeners = new Map();
  const doc = {
    body: new ElementSimule("body"),
    defaultView: { innerWidth: 390, innerHeight: 850 },
    createElement: (tag) => new ElementSimule(tag),
    querySelectorAll: (selecteur) => {
      if (selecteur === ".menu-plus") return panneaux;
      if (selecteur.includes("button")) return boutons;
      return [];
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    emettre: (type, evenement) => {
      for (const fn of listeners.get(type) ?? []) fn(evenement);
    },
  };
  return doc;
}

function boutonIcone(nom) {
  const bouton = new ElementSimule("button");
  bouton.setAttribute("aria-label", nom);
  bouton.setAttribute("title", nom);
  return bouton;
}

test("infobulle : appui long affiche nom et description, sans déclencher l'action", async () => {
  const noms = [
    "Plus d'actions", // portail et plusieurs applications
    "Effacer le dernier caractère", // Calculatrice
    "Diminuer le tempo", // Accordeur
    "Convertir", // Convertisseur
    "Exécuter", // Éditeur de code
    "Comparer avant et après", // Éditeur photo et vidéo
    "Lire ou pause", // Lecteur
  ];
  for (const nom of noms) {
    const bouton = boutonIcone(nom);
    let clics = 0;
    bouton.addEventListener("click", () => { clics += 1; });
    const doc = documentSimule([bouton]);
    initialiserInfobullesBoutons(doc, { delaiMs: 5, delaiMasquageMs: 5 });
    assert.match(bouton.getAttribute("title"), new RegExp(`^${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} — .+`));
    doc.emettre("pointerdown", { target: bouton, pointerType: "touch", clientX: 10, clientY: 10 });
    await attendre(20);
    const bulle = doc.body.children.find((e) => e.className === "infobulle-bouton");
    assert.ok(bulle, nom);
    assert.equal(bulle.hidden, false, nom);
    assert.equal(bulle.children[0].textContent, nom);
    assert.ok(bulle.children[1].textContent.length > 10, nom);
    assert.equal(bouton.getAttribute("aria-describedby"), "infobulle-bouton");
    doc.emettre("pointerup", { target: bouton, pointerType: "touch" });
    let empeche = false;
    doc.emettre("click", {
      target: bouton,
      preventDefault: () => { empeche = true; },
      stopPropagation: () => {},
      stopImmediatePropagation: () => {},
    });
    assert.equal(empeche, true, `clic supprimé après appui long : ${nom}`);
    assert.equal(clics, 0, nom);
    await attendre(15);
    assert.equal(bulle.hidden, true, `bulle masquée après relâchement : ${nom}`);
  }
});

test("infobulle : appui court et déplacement gardent le comportement normal", async () => {
  const bouton = boutonIcone("Réglages");
  const doc = documentSimule([bouton]);
  initialiserInfobullesBoutons(doc, { delaiMs: 30, delaiMasquageMs: 5 });
  doc.emettre("pointerdown", { target: bouton, pointerType: "touch", clientX: 0, clientY: 0 });
  doc.emettre("pointermove", { target: bouton, pointerType: "touch", clientX: 40, clientY: 0 });
  await attendre(50);
  const bulle = doc.body.children.find((e) => e.className === "infobulle-bouton");
  assert.ok(!bulle || bulle.hidden, "déplacement annule l'appui long");
  let empeche = false;
  doc.emettre("click", { target: bouton, preventDefault: () => { empeche = true; } });
  assert.equal(empeche, false, "clic normal non supprimé");
  // Focus clavier : même bulle.
  doc.emettre("focusin", { target: bouton });
  const bulleFocus = doc.body.children.find((e) => e.className === "infobulle-bouton");
  assert.equal(bulleFocus.hidden, false);
  assert.equal(bulleFocus.children[0].textContent, "Réglages");
  doc.emettre("keydown", { key: "Escape" });
  assert.equal(bulleFocus.hidden, true);
});

test("infobulle : appui long existant préservé, aucun doublon", async () => {
  const entree = new ElementSimule("article");
  entree.dataset.appuiLong = "personnalise";
  entree.setAttribute("data-appui-long", "personnalise");
  assert.equal(annoterBoutonInfobulle(entree), null);
  let menus = 0;
  attacherMenuContextuel(entree, () => { menus += 1; }, 5);
  for (const fn of entree.listeners.get("pointerdown")) {
    fn({ pointerType: "touch" });
  }
  await attendre(20);
  assert.equal(menus, 1, "menu contextuel existant toujours déclenché");
  // Bouton Actions imbriqué : il garde son infobulle propre.
  const actions = boutonIcone("Actions pour photo.png");
  const infos = annoterBoutonInfobulle(actions);
  assert.match(infos.description, /menu d'actions/);
});

test("couverture : portail, dix applications et page site branchent l'infobulle", async () => {
  const pages = [
    "app.js",
    "apps/calculatrice/app.js",
    "apps/compagnon-musique/app.js",
    "apps/gestionnaire-fichiers/app.js",
    "apps/editeur/app.js",
    "apps/convertisseur/app.js",
    "apps/lecteur-multimedia/app.js",
    "apps/editeur-media/app.js",
    "apps/documents/app.js",
    "apps/horloge/app.js",
    "apps/caracteres/app.js",
    "apps/gestionnaire-fichiers/site.js",
  ];
  for (const page of pages) {
    const js = await lire(page);
    assert.match(js, /initialiserInfobullesBoutons\(\)/, page);
  }
  const htmlPages = [
    "index.html",
    "apps/calculatrice/index.html",
    "apps/compagnon-musique/index.html",
    "apps/gestionnaire-fichiers/index.html",
    "apps/editeur/index.html",
    "apps/convertisseur/index.html",
    "apps/lecteur-multimedia/index.html",
    "apps/editeur-media/index.html",
    "apps/documents/index.html",
    "apps/horloge/index.html",
    "apps/caracteres/index.html",
  ];
  for (const page of htmlPages) {
    const html = await lire(page);
    assert.match(html, /beforeinstallprompt/, page);
    const js = await lire(page.replace("index.html", "app.js"));
    assert.match(js, /initialiserInstallationPwa\(\)/, page);
    // Aucun bouton icône statique muet : aria-label ou texte visible.
    for (const [, attrs, contenu] of html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
      const texte = contenu.replace(/<[^>]+>/g, "").trim();
      assert.ok(/aria-label=/.test(attrs) || texte, `${page} : bouton muet ${attrs}`);
    }
  }
});

function luminance(hex) {
  const canaux = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * canaux[0] + 0.7152 * canaux[1] + 0.0722 * canaux[2];
}
function contraste(a, b) {
  const [clair, sombre] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (clair + 0.05) / (sombre + 0.05);
}

test("contraste lecture/pause : cause prouvée et paires lisibles clair et sombre", async () => {
  // Avant : survol générique du socle écrasait le fond cyan en surface
  // sombre en gardant l'icône sombre du bouton principal.
  assert.ok(contraste("#04222a", "#1f1f2e") < 1.1, "ancien survol sombre sur sombre");
  // Après, sombre : fond cyan et icône sombre dans tous les états.
  assert.ok(contraste("#04222a", "#37c8d9") >= 4.5);
  // Clair : fond cyan foncé et icône blanche.
  assert.ok(contraste("#ffffff", "#0e7490") >= 4.5);
  // Visionneuse gardée sombre : mêmes paires explicites.
  assert.ok(contraste("#f4f2ea", "#171722") >= 4.5);
  assert.ok(contraste("#ffffff", "#2a2a3d") >= 4.5);
  // Actifs corrigés, infobulle, icônes génériques des deux thèmes.
  assert.ok(contraste("#ffffff", "#7c3aed") >= 4.5, "actif Éditeur de code");
  assert.ok(contraste("#ffffff", "#0e7490") >= 4.5, "actif Lecteur");
  assert.ok(contraste("#ffffff", "#232336") >= 4.5, "titre infobulle");
  assert.ok(contraste("#d7d7e6", "#232336") >= 4.5, "description infobulle");
  assert.ok(contraste("#f4f2ea", "#1f1f2e") >= 4.5, "icône sombre");
  const design = await lire("packages/core/design.css");
  assert.match(design, /\.bouton-icone\.principal:hover/);
  assert.match(design, /@media \(prefers-color-scheme: light\)/);
  assert.match(design, /\.infobulle-bouton \{/);
});

function fenetreSimulee(options = {}) {
  const listeners = new Map();
  return {
    navigator: { userAgent: options.agent ?? "Chrome Android", standalone: options.standalone },
    matchMedia: () => ({ matches: Boolean(options.autonome) }),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    emettre: (type, evenement) => {
      for (const fn of listeners.get(type) ?? []) fn(evenement);
    },
  };
}

test("installation : invite native appelée au clic, puis état installé", async () => {
  const panneau = new ElementSimule("div");
  panneau.className = "menu-plus";
  const doc = documentSimule([], [panneau]);
  const fenetre = fenetreSimulee();
  assert.equal(initialiserInstallationPwa(doc, fenetre), 1);
  const bouton = panneau.children.find((e) => e.dataset.installerPwa);
  assert.equal(bouton.textContent, "Installer l'application");
  assert.equal(bouton.dataset.garderOuvert, "1");
  let invites = 0;
  fenetre.emettre("beforeinstallprompt", {
    preventDefault: () => {},
    prompt: async () => { invites += 1; },
    userChoice: Promise.resolve({ outcome: "accepted" }),
  });
  for (const fn of bouton.listeners.get("click")) await fn();
  assert.equal(invites, 1, "invite native appelée");
  assert.equal(bouton.textContent, "Application installée");
  assert.equal(bouton.disabled, true);
});

test("installation : repli honnête sans invite, iOS et déjà installée", async () => {
  const panneau = new ElementSimule("div");
  const doc = documentSimule([], [panneau]);
  initialiserInstallationPwa(doc, fenetreSimulee({ agent: "iPhone Safari" }));
  const bouton = panneau.children.find((e) => e.dataset.installerPwa);
  const instructions = panneau.children.find((e) => e.className.includes("installer-instructions"));
  assert.equal(instructions.hidden, true);
  for (const fn of bouton.listeners.get("click")) await fn();
  assert.equal(instructions.hidden, false);
  assert.match(instructions.textContent, /Partager.*Sur l'écran d'accueil/);

  const panneau2 = new ElementSimule("div");
  const doc2 = documentSimule([], [panneau2]);
  initialiserInstallationPwa(doc2, fenetreSimulee({ autonome: true }));
  const bouton2 = panneau2.children.find((e) => e.dataset.installerPwa);
  assert.equal(bouton2.textContent, "Application installée");
  assert.equal(bouton2.disabled, true);
});
