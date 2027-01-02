import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// DOM simulé : exécute le vrai app.js Horloge et clique chaque fonction.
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

test("horloge : mondiale, alarmes, chrono, minuteur, rebours cliqués", async () => {
  const html = await readFile(new URL("../apps/horloge/index.html", import.meta.url), "utf8");
  assert.match(html, /theme-color" content="#5b6470"/);
  assert.match(html, /logo-horloge\.png/);
  assert.match(html, /Application fermée, le navigateur ne garantit pas/);

  const parId = new Map();
  const tous = [];
  for (const [, balise, attrs] of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new ElementSimule(balise);
    element.hidden = /\bhidden\b/.test(attrs);
    element.checked = /\bchecked\b/.test(attrs);
    element.value = attrs.match(/\bvalue="([^"]*)"/)?.[1] ?? "";
    element.className = attrs.match(/\bclass="([^"]*)"/)?.[1] ?? "";
    if (attrs.includes("data-menu-plus")) element.dataset.menuPlus = "menu-plus-horloge";
    parId.set(attrs.match(/\bid="([^"]+)"/)[1], element);
    tous.push(element);
  }
  const menu = parId.get("menu-plus-horloge");
  menu.className = "menu-plus";
  const pastilles = [...html.matchAll(/data-minuteur="(\d+)"/g)].map(([, s]) => {
    const b = new ElementSimule("button"); b.dataset.minuteur = s; tous.push(b); return b;
  });
  const jours = [...html.matchAll(/data-jour="(\d)"/g)].map(([, j]) => {
    const c = new ElementSimule("input"); c.dataset.jour = j; tous.push(c); return c;
  });
  parId.get("reglage-format").selectedOptions = [{ textContent: "24 h" }];
  parId.get("reglage-theme").selectedOptions = [{ textContent: "Clair" }];

  const memoire = new Map();
  globalThis.localStorage = {
    getItem: (c) => memoire.get(c) ?? null,
    setItem: (c, v) => memoire.set(c, v),
    removeItem: (c) => memoire.delete(c),
  };
  const corps = new ElementSimule("body");
  globalThis.document = {
    hidden: false, fullscreenElement: null, body: corps,
    documentElement: Object.assign(new ElementSimule("html"), {
      dataset: {}, requestFullscreen: async () => { globalThis.document.fullscreenElement = {}; },
    }),
    exitFullscreen: async () => { globalThis.document.fullscreenElement = null; },
    getElementById: (id) => parId.get(id) ?? null,
    createElement: (balise) => new ElementSimule(balise),
    createElementNS: (_ns, balise) => new ElementSimule(balise),
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === "[data-menu-plus]") return [parId.get("menu-plus-bouton")];
      if (sel === ".menu-plus") return [menu];
      if (sel === "[data-minuteur]") return pastilles;
      if (sel === "[data-jour]:checked") return jours.filter((j) => j.checked);
      return tous.filter((e) => sel.split(",").map((x) => x.trim()).includes(e.balise));
    },
  };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { vibrate() {}, userAgent: "test" } });
  globalThis.addEventListener = () => {};
  const intervalles = [];
  const vraiSetInterval = globalThis.setInterval;
  globalThis.setInterval = (fn) => { intervalles.push(fn); return intervalles.length; };

  await import(`../apps/horloge/app.js?test=${Date.now()}`);
  const $ = (id) => parId.get(id);
  assert.match($("version").textContent, /0\.13\.12-beta\.1/);
  assert.match($("heure-locale").textContent, /\d{2}:\d{2}:\d{2}/);
  assert.equal($("liste-mondiale").children.length, 3, "trois fuseaux par défaut");
  assert.ok(menu.descendants().some((e) => e.dataset.installerPwa), "Installer dans le menu");
  assert.ok(menu.descendants().some((e) => e.dataset.lienGithub), "GitHub dans le menu");

  // Ajouter un fuseau.
  $("fuseau-select").value = "Europe/London";
  $("fuseau-ajouter").click();
  assert.equal($("liste-mondiale").children.length, 4);
  assert.match($("statut").textContent, /Europe\/London/);

  // Format 12 h, thème clair, plein écran.
  $("reglage-format").value = "12";
  $("reglage-format").declencher("change");
  assert.match($("statut").textContent, /12 heures/);
  $("reglage-theme").value = "clair";
  $("reglage-theme").declencher("change");
  assert.equal(globalThis.document.documentElement.dataset.theme, "clair");
  await $("plein-ecran").ecouteurs.click[0]();
  assert.ok(globalThis.document.fullscreenElement);

  // Onglet alarmes + ajout avec jour.
  $("onglet-alarmes").click();
  assert.equal($("panneau-alarmes").hidden, false);
  assert.equal($("panneau-horloge").hidden, true);
  $("alarme-heure").value = "07:30";
  $("alarme-nom").value = "Réveil";
  jours[0].checked = true;
  $("alarme-form").declencher("submit");
  assert.equal($("liste-alarmes").children.length, 1);
  assert.match($("liste-alarmes").textContent, /07:30 · Réveil/);
  assert.match($("statut").textContent, /Alarme ajoutée/);

  // Chronomètre : démarrer, tour, pause, réinitialiser.
  $("onglet-chrono").click();
  $("chrono-demarrer").click();
  assert.equal($("chrono-demarrer").textContent, "Pause");
  $("chrono-tour").click();
  assert.equal($("liste-tours").children.length, 1);
  $("chrono-demarrer").click();
  assert.equal($("chrono-demarrer").textContent, "Reprendre");
  $("chrono-reinitialiser").click();
  assert.equal($("chrono-affichage").textContent, "00:00.00");

  // Minuteur : pastille 10 min puis démarrer/pause.
  $("onglet-minuteur").click();
  pastilles[2].click();
  assert.equal($("minuteur-affichage").textContent, "10:00");
  $("minuteur-demarrer").click();
  assert.equal($("minuteur-demarrer").textContent, "Pause");
  $("minuteur-demarrer").click();
  assert.equal($("minuteur-demarrer").textContent, "Reprendre");

  // Compte à rebours.
  $("onglet-rebours").click();
  const demain = new Date(Date.now() + 26 * 3600000);
  $("rebours-date").value = demain.toISOString().slice(0, 16);
  $("rebours-nom").value = "Train";
  $("rebours-form").declencher("submit");
  assert.match($("rebours-cible").textContent, /Train/);
  assert.match($("rebours-affichage").textContent, /^\d{2}:\d{2}:\d{2}$/);
  $("rebours-effacer").click();
  assert.equal($("rebours-affichage").textContent, "--:--:--");

  // Aide et crédits.
  $("aide-bouton").click();
  assert.ok(corps.descendants().some((e) => /Horloge mondiale/.test(e.textContent)));
  $("credits-bouton").click();
  assert.equal($("panneau-credits").hidden, false);
  assert.match($("credits-texte").textContent, /AGPL-3\.0-or-later/);

  globalThis.setInterval = vraiSetInterval;
});

test("horloge : calculs purs fuseaux, alarmes, durées", async () => {
  const m = await import("../packages/horloge/index.js");
  assert.equal(m.formaterDuree(3723456, { centiemes: true }), "01:02:03.45");
  assert.equal(m.formaterDuree(300000), "05:00");
  const prochain = m.prochainDeclenchement(
    { heure: "07:30", jours: [1] }, new Date(2027, 0, 2, 8, 0));
  assert.equal(prochain.getDay(), 1);
  assert.equal(prochain.getHours(), 7);
  assert.match(m.formaterHeure(new Date(2027, 0, 2, 13, 5, 9),
    { format12: false, fuseau: "Europe/Paris" }), /14:05:09|13:05:09/);
  assert.ok(m.listeFuseaux().includes("Europe/Paris"));
});
