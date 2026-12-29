import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");

test("les niveaux scientifique et formel sont masqués par défaut", async () => {
  const [html, css] = await Promise.all([
    lire("apps/calculatrice/index.html"),
    lire("apps/calculatrice/styles.css"),
  ]);
  assert.match(html, /id="pave-scientifique"[^>]*hidden/);
  assert.match(html, /id="pave-formel"[^>]*hidden/);
  assert.match(html, /id="reglage-angle"[^>]*hidden/);
  // Régression du 2026-12-28 : display:grid écrasait l'attribut hidden.
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important/);
});

test("l'interface tient dans la hauteur de l'écran", async () => {
  const css = await lire("apps/calculatrice/styles.css");
  assert.match(css, /height:\s*100dvh/);
  assert.match(css, /overflow:\s*hidden/);
  assert.match(css, /grid-template-rows:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
  // Scientifique : grille de 2 rangées, tout visible, aucun défilement caché.
  assert.match(css, /\.grille-scientifique\s*\{[^}]*repeat\(9,/s);
  assert.match(css, /\.grille-scientifique\s*\{[^}]*repeat\(2,/s);
  assert.doesNotMatch(css, /overflow-x:\s*auto/);
  // Pavé flexible : il absorbe la hauteur restante, jamais hors écran.
  assert.match(css, /\.pave\s*\{[^}]*flex:\s*1 1 auto/s);
  // Réglages et historique hors du flux.
  assert.match(css, /\.panneau\s*\{[^}]*position:\s*fixed/s);
});

test("la version est cohérente partout", async () => {
  const [core, paquet, build] = await Promise.all([
    lire("packages/core/index.js"),
    lire("package.json"),
    lire("tools/build.mjs"),
  ]);
  const version = core.match(/VERSION = "([^"]+)"/)[1];
  assert.equal(JSON.parse(paquet).version, version);
  assert.ok(build.includes(version));
});

test("les caches des applications sont cloisonnés", async () => {
  const [portail, calculatrice] = await Promise.all([
    lire("service-worker.js"),
    lire("apps/calculatrice/service-worker.js"),
  ]);
  // Le portail ne supprime plus les caches des applications.
  assert.match(portail, /PREFIXE_CACHE = "pwavron-beta-portail-"/);
  assert.match(calculatrice, /PREFIXE_CACHE = "pwavron-beta-calculatrice-"/);
  assert.match(portail, /startsWith\(PREFIXE_CACHE\)/);
  // Aucun caches.match global : chaque service worker lit son propre cache.
  assert.doesNotMatch(portail, /caches\.match\(/);
  assert.doesNotMatch(calculatrice, /caches\.match\(/);
  assert.match(calculatrice, /pwavron-beta-calculatrice-v16/);
  assert.match(portail, /pwavron-beta-portail-v17/);
});

test("les interrupteurs de niveau sont visibles sans panneau", async () => {
  const html = await lire("apps/calculatrice/index.html");
  // Pastilles Scientifique et Formel dans le flux principal, pas cachées.
  assert.match(html, /id="pastille-scientifique"[^>]*aria-pressed="false">Scientifique</);
  assert.match(html, /id="pastille-formel"[^>]*aria-pressed="false">Formel \(x\)</);
  assert.doesNotMatch(html, /id="pastille-scientifique"[^>]*hidden/);
  // Boutons Historique et Réglages : icône vectorielle et libellé texte.
  assert.match(html, /id="bouton-historique"[\s\S]*?<svg[\s\S]*?<span>Historique<\/span>/);
  assert.match(html, /id="bouton-reglages"[\s\S]*?<svg[\s\S]*?<span>Réglages<\/span>/);
});

test("les assets de la calculatrice sont versionnés contre les caches mixtes", async () => {
  const [html, core] = await Promise.all([
    lire("apps/calculatrice/index.html"),
    lire("packages/core/index.js"),
  ]);
  const version = core.match(/VERSION = "([^"]+)"/)[1];
  // Régression du 2026-12-28 : un app.js ancien en cache face à un index
  // récent laissait les boutons Historique/Réglages sans gestionnaire.
  assert.ok(html.includes(`app.js?v=${version}`));
  assert.ok(html.includes(`styles.css?v=${version}`));
});
