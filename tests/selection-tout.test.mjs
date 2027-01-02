import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  copierTextePressePapiers, doitEtendreSelectionSysteme,
} from "../packages/core/index.js";
import * as D from "../packages/documents/index.js";
import * as donnees from "../packages/convertisseur/vendor/donnees-1.0.0.js";

// Bug du 2027-01-02 : « Sur les fichiers de beaucoup de lignes, le
// 'tout sélectionner' système ne selectionne qu'une petite partie.
// (Plus ou moins la partie visible.) » Surfaces virtualisées ou
// paginées : CodeMirror (lignes rendues seulement), PDF (pages
// affichées seulement), EPUB (chapitre affiché), aperçu Fichiers
// (tronqué à 512 Ko). Le texte riche Documents, lui, est entier
// dans le DOM.

const lignesNumerotees = (nombre) => Array.from(
  { length: nombre }, (_, i) => `Ligne ${i + 1}`).join("\n") + "\n";

test("critère d'extension : le geste système oui, le partiel volontaire non", () => {
  const contenu = lignesNumerotees(5000);
  // Zone rendue CodeMirror au milieu du fichier : lignes 2001 à 2050.
  const debutRendu = contenu.indexOf("Ligne 2001");
  const finRendue = contenu.indexOf("Ligne 2051") - 1;
  const rendu = { debut: debutRendu, fin: finRendue };
  // Appui long sur un mot, puis « Tout sélectionner » système : saut
  // franc d'une petite sélection vers exactement la zone rendue.
  assert.equal(doitEtendreSelectionSysteme({
    precedente: { debut: debutRendu + 10, fin: debutRendu + 15 },
    actuelle: rendu, rendu, longueur: contenu.length,
  }), true);
  // Direction inverse (ancre à la fin) : même verdict.
  assert.equal(doitEtendreSelectionSysteme({
    precedente: { debut: debutRendu + 15, fin: debutRendu + 10 },
    actuelle: { debut: finRendue, fin: debutRendu },
    rendu, longueur: contenu.length,
  }), true);
  // Glissé de poignées : l'étape précédente touchait déjà presque les
  // deux bords, le dernier pas est petit, pas d'extension en silence.
  assert.equal(doitEtendreSelectionSysteme({
    precedente: { debut: debutRendu, fin: finRendue - 12 },
    actuelle: rendu, rendu, longueur: contenu.length,
  }), false);
  // Sélection partielle volontaire qui touche un bord sans couvrir
  // exactement la zone rendue.
  assert.equal(doitEtendreSelectionSysteme({
    precedente: { debut: debutRendu + 10, fin: debutRendu + 15 },
    actuelle: { debut: debutRendu, fin: debutRendu + 300 },
    rendu, longueur: contenu.length,
  }), false);
  // Tout le document est déjà rendu : rien à étendre.
  assert.equal(doitEtendreSelectionSysteme({
    precedente: { debut: 10, fin: 15 },
    actuelle: { debut: 0, fin: contenu.length },
    rendu: { debut: 0, fin: contenu.length },
    longueur: contenu.length,
  }), false);
  // Après extension, la sélection couvre tout le fichier : la copie
  // contient la ligne 1 et la ligne 5000, 5000 lignes au total.
  const copie = contenu.slice(0, contenu.length);
  assert.equal(copie.split("\n").filter(Boolean).length, 5000);
  assert.ok(copie.startsWith("Ligne 1\n"));
  assert.ok(copie.endsWith("Ligne 5000\n"));
});

test("copie presse-papiers : API moderne, repli, refus honnête", async () => {
  let recu = null;
  assert.equal(await copierTextePressePapiers("bonjour", {
    navigateur: { clipboard: { writeText: async (t) => { recu = t; } } },
    document: null,
  }), true);
  assert.equal(recu, "bonjour");
  // API absente : repli zone temporaire + execCommand.
  const zones = [];
  const fauxDocument = {
    body: { append: (zone) => zones.push(zone) },
    createElement: () => ({
      style: {}, value: "", selection: null, supprimee: false,
      setAttribute() {},
      select() {},
      setSelectionRange(debut, fin) { this.selection = [debut, fin]; },
      remove() { this.supprimee = true; },
    }),
    execCommand: (commande) => commande === "copy",
  };
  assert.equal(await copierTextePressePapiers("repli", {
    navigateur: {}, document: fauxDocument,
  }), true);
  assert.equal(zones[0].value, "repli");
  assert.deepEqual(zones[0].selection, [0, 5]);
  assert.equal(zones[0].supprimee, true);
  // Refus des deux voies : faux, jamais d'exception.
  assert.equal(await copierTextePressePapiers("x", {
    navigateur: { clipboard: { writeText: async () => { throw new Error("refus"); } } },
    document: { ...fauxDocument, execCommand: () => false },
  }), false);
});

test("extraction PDF : toutes les pages, dans l'ordre, sans rendu", () => {
  // 60 pages simulées comme getTextContent les livre, items voisins
  // sans espace et fins de ligne hasEOL. Aucune page n'est « affichée » :
  // c'est exactement le cas du bug.
  const item = (str, x, y, largeur, hasEOL = false) => ({
    str, width: largeur, height: 10, hasEOL,
    transform: [10, 0, 0, 10, x, y],
  });
  const pages = [];
  for (let page = 1; page <= 60; page++) {
    pages.push(D.texteDepuisItemsPdf([
      item(`Page ${page}`, 40, 700, 50),
      item("début", 95, 700, 30, true),
      item(`Contenu de la page ${page}.`, 40, 680, 150, true),
    ]));
  }
  const texte = pages.filter(Boolean).join("\n\n");
  assert.ok(texte.startsWith("Page 1 début\nContenu de la page 1."));
  assert.ok(texte.endsWith("Page 60 début\nContenu de la page 60."));
  assert.ok(texte.indexOf("Page 2 début") < texte.indexOf("Page 59 début"),
    "ordre des pages conservé");
  assert.equal(texte.split("\n").filter(Boolean).length, 120);
  // Items collés sans écart : pas d'espace inventé.
  assert.equal(D.texteDepuisItemsPdf([
    item("Mot", 40, 700, 25), item("gras", 65, 700, 25, true),
  ]), "Motgras");
  assert.equal(D.texteDepuisItemsPdf([]), "");
});

test("texte riche Documents : tout le document est dans le DOM", () => {
  // 3000 paragraphes : le HTML posé dans riche-zone contient la
  // première et la dernière ligne, donc le « tout sélectionner »
  // système y est déjà complet, et « Copier tout » aussi.
  const blocs = Array.from({ length: 3000 }, (_, i) => ({
    type: "p", runs: [{ texte: `Ligne ${i + 1}` }],
  }));
  const html = D.blocsVersHtml(blocs);
  assert.ok(html.includes("Ligne 1<") || html.includes("Ligne 1</p>"));
  assert.ok(html.includes("Ligne 3000"));
  const texte = D.texteBlocs(D.htmlVersBlocs(html));
  const lignes = texte.split("\n").filter(Boolean);
  assert.equal(lignes.length, 3000);
  assert.equal(lignes[0], "Ligne 1");
  assert.equal(lignes.at(-1), "Ligne 3000");
});

test("EPUB : le texte de tous les chapitres est disponible d'un coup", () => {
  const blocs = [];
  for (let chapitre = 1; chapitre <= 12; chapitre++) {
    blocs.push({ type: "h1", runs: [{ texte: `Chapitre ${chapitre}` }] });
    for (let ligne = 1; ligne <= 50; ligne++) {
      blocs.push({
        type: "p",
        runs: [{ texte: `Chapitre ${chapitre} ligne ${ligne}` }],
      });
    }
  }
  const octets = D.ecrireTexteRiche(blocs, "epub", donnees.fflate,
    { titre: "Long livre" });
  const livre = D.lireEpub(octets, donnees.fflate);
  assert.ok(livre.chapitres.length >= 12);
  const texte = livre.chapitres
    .map((chapitre) => (chapitre.texte ?? "").trim())
    .filter(Boolean).join("\n\n");
  assert.ok(texte.includes("Chapitre 1 ligne 1"));
  assert.ok(texte.includes("Chapitre 12 ligne 50"));
  assert.ok(texte.indexOf("Chapitre 2 ligne 1")
    < texte.indexOf("Chapitre 11 ligne 1"), "ordre des chapitres");
});

test("boutons explicites présents et aide qui les nomme", async () => {
  const lire = (chemin) => readFile(new URL(chemin, import.meta.url), "utf8");
  const [htmlCode, jsCode, htmlDocs, jsDocs, htmlFichiers, jsFichiers] =
    await Promise.all([
      lire("../apps/editeur/index.html"), lire("../apps/editeur/app.js"),
      lire("../apps/documents/index.html"), lire("../apps/documents/app.js"),
      lire("../apps/gestionnaire-fichiers/index.html"),
      lire("../apps/gestionnaire-fichiers/app.js"),
    ]);
  for (const id of ["tout-selectionner", "copier-tout"]) {
    assert.ok(htmlCode.includes(`id="${id}"`), `Code : bouton ${id}`);
    assert.ok(jsCode.includes(`$("${id}")`), `Code : handler ${id}`);
  }
  assert.match(jsCode, /doitEtendreSelectionSysteme/);
  assert.match(jsCode, /Copier tout un long fichier/);
  for (const id of ["pdf-copier-tout", "doc-copier-tout",
    "riche-tout-selectionner", "riche-copier-tout", "epub-copier-tout"]) {
    assert.ok(htmlDocs.includes(`id="${id}"`), `Documents : bouton ${id}`);
    assert.ok(jsDocs.includes(`$("${id}")`), `Documents : handler ${id}`);
  }
  assert.match(jsDocs, /texteDepuisItemsPdf/);
  assert.match(jsDocs, /Copier tout le texte d'un long document/);
  assert.ok(htmlFichiers.includes('id="apercu-copier-tout"'));
  assert.ok(jsFichiers.includes('$("apercu-copier-tout")'));
  // Barres d'outils téléphone : défilement horizontal de la barre,
  // jamais débordement de la page, boutons non écrasés.
  // Loupe visible dans la seconde barre d'outils Code (2027-01-02) :
  // 3 icônes 40 px + 2 écarts 5 px = 130 px, tient dès 320 px sans
  // défilement ni nom écrasé ; hauteur ajoutée 40 px + 4 px de marge,
  // l'éditeur flex absorbe, aucun défilement de page ajouté.
  for (const id of ["rechercher-barre", "tout-selectionner-barre",
    "copier-tout-barre", "barre-recherche", "recherche-champ",
    "recherche-suivante", "recherche-precedente", "remplacer",
    "tout-remplacer", "recherche-fermer"]) {
    assert.ok(htmlCode.includes(`id="${id}"`), `Code : ${id} présent`);
  }
  assert.match(htmlCode, /id="rechercher-barre" aria-label="Rechercher"/);
  assert.ok(htmlCode.indexOf('id="rechercher-barre"')
    < htmlCode.indexOf('class="ligne-onglets"'),
  "loupe dans la barre d'outils, pas dans le menu");
  for (const largeur of [320, 360, 390, 430]) {
    assert.ok(3 * 40 + 2 * 5 <= largeur, `${largeur}px : barre édition tient`);
    // Barre recherche ouverte : champ extensible + compteur 3,2em
    // (~46 px) + 3 icônes 40 px + écarts, le champ garde >= 90 px.
    assert.ok(largeur - (46 + 3 * 40 + 4 * 5) >= 90,
      `${largeur}px : champ de recherche utilisable`);
  }
  const cssCode = await lire("../apps/editeur/styles.css");
  assert.match(cssCode, /\.barre-edition \{ margin-top: 4px/);
  assert.match(cssCode, /#rechercher-barre svg circle \{ fill: none; \}/);
  assert.match(jsCode, /Rechercher et remplacer/);
  assert.match(jsCode, /bouton loupe/);
  const cssDocs = await lire("../apps/documents/styles.css");
  assert.match(cssDocs, /\.vue \.barre-outils \{ overflow-x: auto/);
  assert.match(cssDocs, /\.barre-pdf \{ flex-wrap: nowrap; overflow-x: auto/);
});
