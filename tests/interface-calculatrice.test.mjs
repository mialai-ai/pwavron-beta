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
  // Scientifique et formel : rangée dense à défilement horizontal.
  assert.match(css, /\.bandeau\s*\{[^}]*overflow-x:\s*auto/s);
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
  assert.match(portail, /startsWith\("pwavron-beta-portail-"\)/);
  // Aucun caches.match global : chaque service worker lit son propre cache.
  assert.doesNotMatch(portail, /caches\.match\(/);
  assert.doesNotMatch(calculatrice, /caches\.match\(/);
  assert.match(calculatrice, /pwavron-beta-calculatrice-v2/);
  assert.match(portail, /pwavron-beta-portail-v3/);
});
