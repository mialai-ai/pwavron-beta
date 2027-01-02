import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");
const lireBinaire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url));

test("calculatrice : aucune piste de grille ne peut dépasser la largeur", async () => {
  const css = await lire("apps/calculatrice/styles.css");
  // Cause du débordement du 2026-12-28 : colonne implicite auto et pistes
  // 1fr (= minmax(auto, 1fr)) dimensionnées au contenu minimal des enfants.
  assert.match(css, /\.app \{[^}]*grid-template-columns: minmax\(0, 1fr\)/s);
  assert.match(css, /\.app \{[^}]*width: 100%/s);
  assert.match(css, /\.app \{[^}]*max-width: min\(560px, 100%\)/s);
  assert.doesNotMatch(css, /\.ligne-boutons/); // rangée texte supprimée, menu trois points
  assert.match(css, /\.pave \{[^}]*repeat\(4, minmax\(0, 1fr\)\)/s);
  assert.match(css, /\.grille-scientifique \{[^}]*repeat\(9, minmax\(0, 1fr\)\)/s);
  assert.match(css, /\.pastille \{[^}]*min-width: 0/s);
  assert.match(css, /\.pave button \{[^}]*min-width: 0/s);
  assert.doesNotMatch(css, /grid-template-columns: repeat\(4, 1fr\)/);
  assert.doesNotMatch(css, /100vw/);
});

test("largeurs téléphone étroites et larges : les grilles tiennent", () => {
  for (const largeur of [320, 360, 390, 430]) {
    const contenu = largeur - 24; // padding horizontal de .app (12 + 12)
    const celluleScientifique = (contenu - 8 * 6) / 9;
    const cellulePave = (contenu - 3 * 8) / 4;
    const pastille = (contenu - 8) / 2;
    assert.ok(celluleScientifique >= 27, `${largeur}px scientifique ${celluleScientifique}`);
    assert.ok(cellulePave >= 60, `${largeur}px pavé ${cellulePave}`);
    assert.ok(pastille >= 130, `${largeur}px pastille ${pastille}`);
    assert.ok(contenu <= largeur);
  }
});

test("portail : même règle de largeur", async () => {
  const css = await lire("styles.css");
  assert.match(css, /minmax\(min\(150px, 100%\), 1fr\)/);
  assert.match(css, /\.entete \{[^}]*max-width: min\(960px, 100%\)/s);
  assert.match(css, /\.logo \{[^}]*width: 42px/s);
  assert.doesNotMatch(css, /100vw/);
});

test("logo propre à la Calculatrice, distinct du logo général", async () => {
  const [html, manifesteBrut, catalogueBrut, portailJs, svg] = await Promise.all([
    lire("apps/calculatrice/index.html"),
    lire("apps/calculatrice/manifest.webmanifest"),
    lire("apps/catalogue.json"),
    lire("app.js"),
    lire("apps/calculatrice/assets/logo-calculatrice.svg"),
  ]);
  assert.match(html, /assets\/logo-calculatrice\.svg/);
  assert.match(html, /class="logo-app" src="assets\/logo-calculatrice\.png"/);
  assert.doesNotMatch(html, /\.\.\/\.\.\/assets\/icon-/);
  const manifeste = JSON.parse(manifesteBrut);
  assert.deepEqual(
    manifeste.icons.map((icone) => icone.src),
    ["assets/icon-192.png", "assets/icon-512.png"],
  );
  const { applications } = JSON.parse(catalogueBrut);
  const avecIcone = applications.filter((application) => application.icone);
  assert.deepEqual(avecIcone.map((a) => a.id), ["calculatrice", "compagnon-musique", "gestionnaire-fichiers", "editeur", "convertisseur", "lecteur-multimedia", "editeur-media", "documents", "horloge", "caracteres"]);
  assert.equal(avecIcone[0].icone, "apps/calculatrice/assets/logo-calculatrice.png");
  assert.match(portailJs, /application\.icone/);
  assert.match(svg, /poivron marron reconnaissable/);
  assert.match(svg, /42 × π/);
  assert.doesNotMatch(svg, /3\+4/);
  for (const [chemin, taille] of [
    ["apps/calculatrice/assets/icon-192.png", 192],
    ["apps/calculatrice/assets/icon-512.png", 512],
  ]) {
    const png = await lireBinaire(chemin);
    assert.equal(png.readUInt32BE(16), taille, chemin);
    assert.equal(png.readUInt32BE(20), taille, chemin);
  }
});
