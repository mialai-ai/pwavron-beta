import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  PRESETS, bornerBpm, centsEntre, creerTapTempo, dureeTemps,
  frequenceDepuisMidi, nomNoteMidi, noteDepuisFrequence, planMesure,
} from "../packages/musique/index.js";
import { PitchDetector } from "../packages/musique/vendor/pitchy-4.1.0.js";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");
const lireBinaire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url));

test("fréquence, note et cents", () => {
  assert.equal(frequenceDepuisMidi(69, 440), 440);
  assert.ok(Math.abs(frequenceDepuisMidi(60, 440) - 261.63) < 0.01);
  const la = noteDepuisFrequence(440, 440);
  assert.deepEqual([la.nom, la.octave, la.cents], ["La", 4, 0]);
  assert.equal(noteDepuisFrequence(466.16, 440).nom, "La♯");
  assert.equal(centsEntre(880, 440), 1200);
  assert.equal(noteDepuisFrequence(442, 442).cents, 0);
  assert.equal(nomNoteMidi(40), "Mi2");
});

test("presets d'instruments", () => {
  assert.deepEqual(PRESETS.guitare.cordes.map(nomNoteMidi), ["Mi2", "La2", "Ré3", "Sol3", "Si3", "Mi4"]);
  assert.deepEqual(PRESETS.violon.cordes.map(nomNoteMidi), ["Sol3", "Ré4", "La4", "Mi5"]);
  assert.equal(PRESETS.chromatique.cordes.length, 0);
});

test("métronome : plan, durée, bornes, tap tempo", () => {
  const plan = planMesure(4, 2);
  assert.equal(plan.length, 8);
  assert.equal(plan.filter((e) => e.accent).length, 1);
  assert.equal(plan.filter((e) => e.principal).length, 4);
  assert.equal(dureeTemps(60), 1);
  assert.equal(bornerBpm(500), 240);
  assert.equal(bornerBpm(10), 30);
  const tap = creerTapTempo();
  assert.equal(tap.frapper(0), null);
  tap.frapper(500); tap.frapper(1000);
  assert.equal(tap.frapper(1500), 120);
  assert.equal(tap.frapper(10000), null);
});

test("Pitchy détecte un La4 synthétique", () => {
  const echantillonnage = 44100;
  const tampon = new Float32Array(4096);
  for (let i = 0; i < tampon.length; i++) tampon[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / echantillonnage);
  const detecteur = PitchDetector.forFloat32Array(tampon.length);
  const [frequence, clarte] = detecteur.findPitch(tampon, echantillonnage);
  assert.ok(Math.abs(frequence - 440) < 2, `${frequence}`);
  assert.ok(clarte > 0.9, `${clarte}`);
});

test("interface : onglets visibles, largeur bornée, piano présent", async () => {
  const [html, css, js] = await Promise.all([
    lire("apps/compagnon-musique/index.html"),
    lire("apps/compagnon-musique/styles.css"),
    lire("apps/compagnon-musique/app.js"),
  ]);
  for (const onglet of ["Métronome", "Accordeur", "Diapason"]) assert.match(html, new RegExp(onglet));
  assert.match(html, /id="piano"/);
  assert.match(css, /\.app \{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(css, /\.app \{[^}]*max-width: min\(560px, 100%\)/s);
  assert.match(css, /\.onglets \{[^}]*repeat\(3, minmax\(0, 1fr\)\)/s);
  assert.match(css, /\.piano \{[^}]*repeat\(8, minmax\(0, 1fr\)\)/s);
  assert.doesNotMatch(css, /100vw/);
  assert.match(js, /getUserMedia/);
  assert.match(js, /visibilitychange/);
  for (const largeur of [320, 360, 390, 430]) {
    const contenu = largeur - 24;
    assert.ok((contenu - 16) / 3 >= 90, `${largeur}px onglet`);
    assert.ok((contenu - 21) / 8 >= 34, `${largeur}px touche blanche`);
  }
});

test("logo propre au Compagnon de musique, catalogue à jour", async () => {
  const [html, manifesteBrut, catalogueBrut, logo] = await Promise.all([
    lire("apps/compagnon-musique/index.html"),
    lire("apps/compagnon-musique/manifest.webmanifest"),
    lire("apps/catalogue.json"),
    lireBinaire("apps/compagnon-musique/assets/logo-compagnon-musique.png"),
  ]);
  assert.match(html, /rel="icon" type="image\/png" href="assets\/icon-192\.png"/);
  assert.match(html, /class="logo-app" src="assets\/logo-compagnon-musique\.png"/);
  assert.doesNotMatch(html, /logo-compagnon-musique\.svg/);
  assert.equal(logo.readUInt32BE(16), 1024);
  assert.equal(logo.readUInt32BE(20), 1024);
  const manifeste = JSON.parse(manifesteBrut);
  assert.deepEqual(manifeste.icons.map((i) => i.src), ["assets/icon-192.png", "assets/icon-512.png"]);
  const { applications } = JSON.parse(catalogueBrut);
  const app = applications.find((a) => a.id === "compagnon-musique");
  assert.equal(app.statut, "disponible");
  assert.equal(app.lien, "apps/compagnon-musique/");
  assert.equal(app.icone, "apps/compagnon-musique/assets/logo-compagnon-musique.png");
  for (const [chemin, taille] of [
    ["apps/compagnon-musique/assets/icon-192.png", 192],
    ["apps/compagnon-musique/assets/icon-512.png", 512],
  ]) {
    const png = await lireBinaire(chemin);
    assert.equal(png.readUInt32BE(16), taille, chemin);
    assert.equal(png.readUInt32BE(20), taille, chemin);
  }
});

test("cache du Compagnon de musique : stratégie commune", async () => {
  const sw = await lire("apps/compagnon-musique/service-worker.js");
  assert.match(sw, /pwavron-beta-compagnon-musique-v15/);
  assert.match(sw, /DELAI_RESEAU_MS = 2500/);
  assert.match(sw, /reseauDabord/);
  assert.match(sw, /cacheDabord/);
  assert.match(sw, /packages\/musique\/index\.js/);
});
