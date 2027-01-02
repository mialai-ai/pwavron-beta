import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { CANAL, LIEN_GITHUB } from "../packages/core/index.js";
import { afficherAide, ajouterLiensGithub } from "../packages/core/menu.js";

// Aide pas à pas et lien GitHub, retour de Miai du 2027-01-02 :
// « Je ne comprend pas en quoi l'aide aide l'utilisateur... » et
// « Liens des GitHub dans les menus trois points ».

const APPLICATIONS = [
  "calculatrice", "compagnon-musique", "gestionnaire-fichiers", "editeur",
  "convertisseur", "lecteur-multimedia", "editeur-media", "documents",
  "horloge", "caracteres",
];

test("chaque application a une aide pas à pas, crédits séparés", async () => {
  for (const app of APPLICATIONS) {
    const html = await readFile(
      new URL(`../apps/${app}/index.html`, import.meta.url), "utf8");
    const code = await readFile(
      new URL(`../apps/${app}/app.js`, import.meta.url), "utf8");
    assert.match(html, /id="aide-bouton"/, `${app} : bouton Aide dans le menu`);
    assert.match(code, /afficherAide\("Aide — /, `${app} : aide pas à pas`);
    // Des gestes concrets numérotés, pas un pavé : au moins deux sections
    // et des étapes qui disent quoi toucher.
    assert.ok((code.match(/"?titre"?:/g) ?? []).length >= 2, `${app} : sections`);
    assert.ok((code.match(/"?etapes"?:/g) ?? []).length >= 2, `${app} : étapes`);
    assert.match(code, /Touche|Ouvre|Choisis|Glisse|Appui long/,
      `${app} : gestes concrets`);
    // L'ancien pavé de l'Éditeur photo ne doit pas revenir.
    assert.doesNotMatch(code, /On touche l'image, pas les sous-menus/,
      `${app} : ancien pavé absent`);
  }
  const portail = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.match(portail, /Comment ça marche : touche une application/);
});

class ElementSimule {
  constructor(balise) {
    this.balise = balise; this.children = []; this.dataset = {};
    this.attributs = {}; this._texte = ""; this.className = "";
  }
  get textContent() {
    return this.children.length
      ? this.children.map((e) => e.textContent).join(" ") : this._texte;
  }
  set textContent(v) { this._texte = String(v); this.children = []; }
  append(...enfants) { this.children.push(...enfants); }
  setAttribute(n, v) { this.attributs[n] = String(v); }
  getAttribute(n) { return this.attributs[n] ?? null; }
  addEventListener() {}
  focus() {}
  remove() { this.supprime = true; }
  descendants() { return this.children.flatMap((e) => [e, ...e.descendants()]); }
  querySelectorAll(selecteur) {
    if (selecteur === ".menu-plus") {
      return this.descendants().filter((e) => e.className.includes("menu-plus"));
    }
    if (selecteur === "[data-lien-github]") {
      return this.descendants().filter((e) => e.dataset.lienGithub);
    }
    return [];
  }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
}

test("afficherAide rend des étapes numérotées et se referme", () => {
  const body = new ElementSimule("body");
  const racine = {
    body,
    createElement: (b) => new ElementSimule(b),
    querySelector: () => null,
    addEventListener() {}, removeEventListener() {},
  };
  assert.equal(afficherAide("Aide — Essai", [
    { titre: "Faire", etapes: ["Touche Ouvrir.", "Choisis une photo."] },
    { titre: "Limites", etapes: [], note: "Dit simplement." },
  ], racine), true);
  const voile = body.children[0];
  assert.match(voile.textContent, /Faire/);
  assert.match(voile.textContent, /Touche Ouvrir/);
  assert.match(voile.textContent, /Dit simplement/);
  const liste = voile.descendants().find((e) => e.balise === "ol");
  assert.equal(liste.children.length, 2, "étapes en liste numérotée");
});

test("lien GitHub du canal courant, injecté une fois par menu", () => {
  assert.equal(LIEN_GITHUB,
    CANAL === "beta"
      ? "https://github.com/mialai-ai/pwavron-beta"
      : "https://github.com/mialai-ai/pwavron");
  const body = new ElementSimule("body");
  const menu = new ElementSimule("div");
  menu.className = "menu-plus";
  body.append(menu);
  const racine = {
    body,
    createElement: (b) => new ElementSimule(b),
    querySelectorAll: (s) => body.querySelectorAll(s),
  };
  assert.equal(ajouterLiensGithub(racine), 1);
  assert.equal(ajouterLiensGithub(racine), 0, "pas de doublon");
  const lien = menu.children.find((e) => e.dataset.lienGithub);
  assert.equal(lien.href, LIEN_GITHUB);
  assert.equal(lien.target, "_blank");
  assert.match(lien.rel, /noopener/);
  assert.match(lien.textContent, /Code source sur GitHub/);
  assert.ok(lien.dataset.description.length > 10, "appui long décrit");
});

test("promotion : le lien GitHub suit le canal production", async () => {
  const executer = promisify(execFile);
  const sortie = await mkdtemp(join(tmpdir(), "pwavron-prod-aide-"));
  try {
    await executer(process.execPath,
      ["tools/promouvoir.mjs", "--canal", "production", "--sortie", sortie],
      { cwd: new URL("..", import.meta.url).pathname });
    const core = await readFile(join(sortie, "packages/core/index.js"), "utf8");
    assert.match(core, /CANAL = "production"/);
    // Le lien est construit depuis CANAL : en production il vise
    // mialai-ai/pwavron, jamais un dépôt pwavron-prod inexistant.
    assert.match(core, /github\.com\/mialai-ai\/pwavron\$\{CANAL === "beta" \? "-beta" : ""\}/);
    assert.doesNotMatch(core, /pwavron-prod/);
    const menu = await readFile(join(sortie, "packages/core/menu.js"), "utf8");
    assert.match(menu, /Code source sur GitHub/);
    assert.match(menu, /afficherAide/);
  } finally {
    await rm(sortie, { recursive: true, force: true });
  }
});
