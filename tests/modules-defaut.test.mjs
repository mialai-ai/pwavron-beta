import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

import { MODULES, SEUIL_MODULE_DEFAUT_OCTETS, moduleParDefaut }
  from "../packages/convertisseur/catalogue.js";
import { TAILLE_PYTHON } from "../packages/python/index.js";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");
const taille = async (chemin) => (await stat(new URL(`../${chemin}`, import.meta.url))).size;

test("modules : seuil strict de 10 Mo et poids réels vérifiés", async () => {
  assert.equal(SEUIL_MODULE_DEFAUT_OCTETS, 10_000_000);
  assert.equal(moduleParDefaut({ fichiers: ["x"], poidsOctets: 9_999_999 }), true);
  assert.equal(moduleParDefaut({ fichiers: ["x"], poidsOctets: 10_000_000 }), false);
  for (const id of ["archives", "donnees", "media", "pdf"]) {
    assert.equal(moduleParDefaut(MODULES[id]), true, id);
  }
  assert.equal(moduleParDefaut(MODULES.images), false);
  assert.ok(TAILLE_PYTHON >= SEUIL_MODULE_DEFAUT_OCTETS);
  for (const module of Object.values(MODULES)) {
    if (!module.fichiers) continue;
    let reel = 0;
    for (const fichier of module.fichiers) {
      reel += await taille(fichier.replace("../../", ""));
    }
    assert.equal(reel, module.poidsOctets, module.id);
  }
});

test("modules de moins de 10 Mo précachés par application utilisatrice", async () => {
  const attendus = {
    "apps/gestionnaire-fichiers/service-worker.js": ["7zz-1.2.0.wasm"],
    "apps/convertisseur/service-worker.js": [
      "donnees-1.0.0.js", "media-1.66.8.js", "pdfjs-worker-6.5.438.mjs", "7zz-1.2.0.wasm"],
    "apps/lecteur-multimedia/service-worker.js": ["media-1.66.8.js", "7zz-1.2.0.wasm"],
    "apps/editeur-media/service-worker.js": [
      "media-1.66.8.js", "donnees-1.0.0.js", "pdfjs-worker-6.5.438.mjs"],
    "apps/documents/service-worker.js": ["donnees-1.0.0.js", "pdfjs-worker-6.5.438.mjs"],
    "apps/calculatrice/service-worker.js": ["nerdamer-2.1.0.js"],
    "apps/compagnon-musique/service-worker.js": ["pitchy-4.1.0.js", "fft-4.0.4.js"],
    "apps/editeur/service-worker.js": [
      "markdown-outils-18.4.5.js", "marp-core-4.4.0.js", "latex-0.13.2.js"],
  };
  for (const [chemin, fichiers] of Object.entries(attendus)) {
    const sw = await lire(chemin);
    for (const fichier of fichiers) assert.match(sw, new RegExp(fichier.replaceAll(".", "\\.")), `${chemin} ${fichier}`);
    assert.doesNotMatch(sw, /magick-0\.0\.47\.(?:js|wasm)/, chemin);
    assert.doesNotMatch(sw, /pyodide-314\.0\.8\/[^"]+\.(?:wasm|whl|zip)/, chemin);
  }
});

test("interfaces : pas de bouton pour les modules inclus, optionnels conservés", async () => {
  for (const chemin of [
    "apps/convertisseur/app.js", "apps/lecteur-multimedia/app.js",
    "apps/editeur-media/app.js", "apps/documents/app.js",
  ]) {
    const app = await lire(chemin);
    assert.match(app, /moduleParDefaut\(/, chemin);
    assert.match(app, /inclus par défaut, installé avec l'application/, chemin);
    assert.match(app, /if \(!parDefaut\)/, chemin);
  }
  const gestionnaire = await lire("apps/gestionnaire-fichiers/app.js");
  assert.doesNotMatch(gestionnaire, /Télécharger le module|Supprimer le module/);
  assert.match(gestionnaire, /non supprimable séparément/);
});
