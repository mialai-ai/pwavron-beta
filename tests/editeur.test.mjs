import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { estMarp, estTexte, typeDeFichier, TYPES } from "../packages/editeur/types.js";
import {
  assainirSvg, documentMarkdown, documentMarp, echapperHtml, preparerSvgInline,
} from "../packages/editeur/apercu.js";
import { codeWorkerJavascript, PREAMBULE_PYTHON, RECOLTE_FIGURES_PYTHON } from "../packages/editeur/execution.js";
import { FICHIERS_PYTHON, TAILLE_PYTHON, VERSION_PYTHON } from "../packages/python/index.js";
import { enregistrerOuvreurPourExtensions, ouvreurPour, preparerOuverture, lireOuvertureEnAttente } from "../packages/files/index.js";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");

test("éditeur : détection des types, Marp seulement avec front matter", () => {
  assert.equal(typeDeFichier("note.md", "# Titre"), "markdown");
  assert.equal(typeDeFichier("slides.md", "---\nmarp: true\n---\n# Titre"), "marp");
  assert.equal(estMarp("---\ntheme: default\n---\n# Titre"), false);
  assert.equal(typeDeFichier("doc.tex"), "latex");
  assert.equal(typeDeFichier("script.py"), "python");
  assert.equal(typeDeFichier("app.js"), "javascript");
  assert.equal(typeDeFichier("page.html"), "html");
  assert.equal(typeDeFichier("photo.png"), null);
  assert.equal(typeDeFichier("rapport.pdf"), null);
  assert.equal(estTexte("donnees.json"), true);
  assert.equal(TYPES.python.execution, "python");
  assert.equal(TYPES.marp.apercu, true);
});

test("éditeur : registre d'ouvreurs par extension, sans revendiquer PDF", () => {
  const recus = [];
  enregistrerOuvreurPourExtensions(["md", "py"], (entree) => recus.push(entree.nom));
  ouvreurPour("note.md")({ nom: "note.md" });
  assert.deepEqual(recus, ["note.md"]);
  assert.equal(ouvreurPour("rapport.pdf"), null);
});

test("éditeur : demande d'ouverture Gestionnaire vers Éditeur de code, consommée une fois", () => {
  const memoire = new Map();
  globalThis.localStorage = {
    getItem: (c) => memoire.get(c) ?? null,
    setItem: (c, v) => memoire.set(c, v),
    removeItem: (c) => memoire.delete(c),
  };
  assert.equal(preparerOuverture({ nom: "a.md", segments: ["a.md"], source: "interne" }), true);
  const infos = lireOuvertureEnAttente();
  assert.equal(infos.nom, "a.md");
  assert.equal(lireOuvertureEnAttente(), null);
});

test("éditeur : aperçus construits sans script Markdown, navigation Marp isolée", () => {
  const md = documentMarkdown("<h1>Titre</h1>", "note.md");
  assert.match(md, /<h1>Titre<\/h1>/);
  assert.doesNotMatch(md, /<script/);
  assert.equal(echapperHtml("<script>"), "&lt;script&gt;");
  const marp = documentMarp({ html: '<div class="marpit"><svg></svg></div>', css: "section{}" });
  assert.match(marp, /pwavron-marp-suivant/);
  assert.match(marp, /marpit/);
  assert.match(marp, /const TOUTES = false/);
  const toutes = documentMarp(
    { html: '<div class="marpit"><svg></svg><svg></svg></div>', css: "section{}" },
    "Présentation", "toutes");
  assert.match(toutes, /const TOUTES = true/);
  assert.match(toutes, /TOUTES \|\| i === courante/);
  assert.match(toutes, /@media print/);
});

test("éditeur : icônes SVG en ligne dessinées, SVG malveillant neutralisé", async () => {
  // Document Marp de la capture de Miai : la coche doit être dessinée,
  // pas affichée en texte brut échappé.
  const icone = '<svg class="ico ico-ok" viewBox="0 0 24 24" fill="none" '
    + 'stroke="currentColor" stroke-width="1.8"><path d="M20 6L9 17l-5-5"/></svg>';
  const source = `---\nmarp: true\n---\n# Titre\n\n- ${icone} Classe\n`;
  const prepare = preparerSvgInline(source);
  assert.equal(prepare.nombre, 1);
  assert.doesNotMatch(prepare.contenu, /<svg/);
  const { Marp } = await import("../packages/editeur/vendor/marp-core-4.4.0.js");
  const rendu = new Marp({ html: false }).render(prepare.contenu);
  const html = prepare.restaurer(rendu.html);
  assert.match(html, /<svg class="ico ico-ok" viewBox="0 0 24 24"/);
  assert.match(html, /<path d="M20 6L9 17l-5-5"><\/path>/);
  assert.doesNotMatch(html, /&lt;svg/);
  // Même préparation côté Markdown.
  const md = preparerSvgInline(`- ${icone} ok\n\n\`\`\`\n${icone}\n\`\`\`\n`);
  assert.equal(md.nombre, 1, "le SVG en bloc de code reste du texte");
  assert.match(md.restaurer("<li>jeton</li>"), /<li>jeton<\/li>/);
  // Sécurité : script, gestionnaires, liens et URL dangereuses retirés.
  const malveillant = assainirSvg(
    '<svg onload="alert(1)" viewBox="0 0 24 24"><script>alert(1)</script>'
    + '<style>@import "https://evil.invalid/x.css"</style>'
    + '<a href="javascript:alert(1)"><path d="M1 1" onclick="alert(1)"/></a>'
    + '<foreignObject><div>evil</div></foreignObject>'
    + '<image href="https://evil.invalid/x.png"/>'
    + '<path fill="url(https://evil.invalid)" d="M2 2"/>'
    + '<path fill="url(#degrade)" d="M3 3"/></svg>');
  assert.match(malveillant, /<path d="M1 1"><\/path>/);
  assert.match(malveillant, /fill="url\(#degrade\)"/);
  assert.doesNotMatch(malveillant,
    /script|onload|onclick|javascript:|foreignObject|<image|<style|evil\.invalid/i);
});

test("éditeur : exécution JavaScript isolée simulée, console relayée, réseau coupé", async () => {
  const messages = [];
  let gestionnaire = null;
  const contexte = vm.createContext({
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    postMessage: (m) => messages.push(m),
    setTimeout, clearTimeout,
  });
  contexte.globalThis = contexte;
  Object.defineProperty(contexte, "onmessage", {
    set(fn) { gestionnaire = fn; }, get() { return gestionnaire; },
  });
  vm.runInContext(codeWorkerJavascript(), contexte);
  await gestionnaire({ data: { code: 'console.log("bonjour", 2 + 3); return 42;' } });
  assert.ok(messages.some((m) => m.type === "sortie" && m.texte === "bonjour 5"));
  assert.ok(messages.some((m) => m.type === "sortie" && m.texte === "42"));
  assert.ok(messages.some((m) => m.type === "termine"));
  messages.length = 0;
  await gestionnaire({ data: { code: 'await fetch("https://example.invalid/");' } });
  assert.ok(messages.some((m) => m.type === "erreur" && /Réseau désactivé/.test(m.texte)));
});

test("éditeur : Python matplotlib, préambule Agg et récolte de figures", () => {
  assert.match(PREAMBULE_PYTHON, /matplotlib\.use\("Agg"\)/);
  assert.match(RECOLTE_FIGURES_PYTHON, /savefig/);
  assert.match(RECOLTE_FIGURES_PYTHON, /base64/);
});

test("module Python : fichiers épinglés présents, tailles exactes, poids annoncé", async () => {
  assert.equal(VERSION_PYTHON, "314.0.8");
  let total = 0;
  for (const fichier of FICHIERS_PYTHON) {
    const info = await stat(new URL(
      `../packages/python/vendor/pyodide-314.0.8/${fichier.nom}`, import.meta.url));
    assert.equal(info.size, fichier.taille, fichier.nom);
    total += info.size;
  }
  assert.equal(total, TAILLE_PYTHON);
  assert.ok(FICHIERS_PYTHON.some((f) => f.nom.startsWith("matplotlib-")));
  assert.ok(FICHIERS_PYTHON.some((f) => f.nom.startsWith("numpy-")));
  // Python, plus de 10 Mo, n'est pas précaché ; Marp et LaTeX, moins
  // de 10 Mo, le sont par défaut. Aucun CDN.
  const [sw, app, worker] = await Promise.all([
    lire("apps/editeur/service-worker.js"),
    lire("apps/editeur/app.js"),
    lire("apps/editeur/python-worker.js"),
  ]);
  const coquille = sw.slice(sw.indexOf("const COQUILLE"), sw.indexOf("];", sw.indexOf("const COQUILLE")));
  assert.doesNotMatch(coquille, /pyodide|matplotlib/);
  assert.match(coquille, /marp-core-4\.4\.0\.js/);
  assert.match(coquille, /latex-0\.13\.2\.js/);
  assert.match(coquille, /codemirror-6\.0\.2\.js/);
  assert.match(sw, /CACHE_PYTHON/);
  for (const code of [app, worker]) {
    assert.doesNotMatch(code, /cdn\.|jsdelivr|unpkg|https:\/\/(?!mialai-ai)/);
  }
});

test("éditeur : interface, logo, catalogue, largeur, crédits", async () => {
  const [html, css, manifesteBrut, catalogueBrut, credits] = await Promise.all([
    lire("apps/editeur/index.html"),
    lire("apps/editeur/styles.css"),
    lire("apps/editeur/manifest.webmanifest"),
    lire("apps/catalogue.json"),
    lire("docs/CREDITS.md"),
  ]);
  assert.match(html, /logo-editeur\.png/);
  assert.match(html, /poivron violet reconnaissable/);
  assert.match(html, /Attention : Code généré par IA/);
  for (const id of ["nouveau", "ouvrir", "enregistrer", "enregistrer-sous", "exporter",
    "vue-edition", "vue-apercu", "vue-console", "executer", "arreter", "rechercher",
    "menu-actions", "panneau-actions", "mode-marp-une", "mode-marp-toutes",
    "reglages-bouton", "python-telecharger", "python-supprimer"]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(css, /\.app \{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(css, /\.app \{[^}]*max-width: min\(960px, 100%\)/s);
  assert.doesNotMatch(css, /100vw/);
  assert.doesNotMatch(css, /grid-template-columns: repeat\(\d+, 1fr\)/);
  // Barre compacte : une rangée d'icônes, onglets défilants, aperçu plein.
  assert.match(css, /\.barre-outils \{[^}]*display: flex/);
  assert.match(css, /\.bouton-icone \{[^}]*width: 40px; height: 40px/);
  assert.match(css, /\.onglets \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto/);
  assert.match(css, /height: 100dvh/);
  const manifeste = JSON.parse(manifesteBrut);
  assert.deepEqual(manifeste.icons.map((i) => i.src), ["assets/icon-192.png", "assets/icon-512.png"]);
  const { applications } = JSON.parse(catalogueBrut);
  const app = applications.find((a) => a.id === "editeur");
  assert.equal(app.statut, "disponible");
  assert.equal(app.lien, "apps/editeur/");
  assert.equal(app.icone, "apps/editeur/assets/logo-editeur.png");
  for (const [fichier, taille] of [["logo-editeur.png", 1024], ["icon-192.png", 192], ["icon-512.png", 512]]) {
    const png = await readFile(new URL(`../apps/editeur/assets/${fichier}`, import.meta.url));
    assert.equal(png.readUInt32BE(16), taille, fichier);
    assert.equal(png.readUInt32BE(20), taille, fichier);
  }
  for (const mention of ["CodeMirror", "Marp Core", "LaTeX.js", "Pyodide", "matplotlib", "DOMPurify"]) {
    assert.match(credits, new RegExp(mention), mention);
  }
});
