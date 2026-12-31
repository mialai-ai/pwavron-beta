import assert from "node:assert/strict";
import test from "node:test";

import * as C from "../packages/convertisseur/conversions.js";
import * as D from "../packages/documents/index.js";
import * as donnees from "../packages/convertisseur/vendor/donnees-1.0.0.js";

const fflate = donnees.fflate;
const encodeur = new TextEncoder();
const decodeur = new TextDecoder();
// PNG 1x1 transparent.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

const blocsExemple = [
  { type: "h1", runs: [{ texte: "Titre principal" }] },
  { type: "p", runs: [
    { texte: "Bonjour " },
    { texte: "gras", gras: true },
    { texte: " et " },
    { texte: "italique", italique: true },
    { texte: " et " },
    { texte: "lien", lien: "https://example.org/page" },
    { texte: "." },
  ] },
  { type: "h2", runs: [{ texte: "Section" }] },
  { type: "li", runs: [{ texte: "Premier point" }] },
  { type: "li", runs: [{ texte: "Second ", }, { texte: "point", gras: true }] },
  { type: "table", lignes: [["Nom", "Valeur"], ["Alpha", "1"], ["Bêta", "2"]] },
  { type: "image", src: PNG, alt: "Pixel" },
  { type: "p", runs: [{ texte: "Fin accentuée : café, où, ça." }] },
];

function verifierBlocs(blocs, { tableau = true, image = true } = {}) {
  const texte = D.texteBlocs(blocs);
  assert.match(texte, /Titre principal/);
  assert.match(texte, /Bonjour gras et italique et lien\./);
  assert.match(texte, /Premier point/);
  assert.match(texte, /café/);
  const h1 = blocs.find((b) => b.type === "h1");
  assert.equal(D.texteBlocs([h1]), "Titre principal");
  const paragraphe = blocs.find((b) => b.type === "p"
    && D.texteBlocs([b]).startsWith("Bonjour"));
  assert.ok(paragraphe.runs.some((r) => r.texte.includes("gras") && r.gras));
  assert.ok(paragraphe.runs.some((r) => r.texte.includes("italique") && r.italique));
  assert.ok(paragraphe.runs.some((r) => r.lien === "https://example.org/page"));
  assert.equal(blocs.filter((b) => b.type === "li").length, 2);
  if (tableau) {
    const table = blocs.find((b) => b.type === "table");
    assert.deepEqual(table.lignes, [["Nom", "Valeur"], ["Alpha", "1"], ["Bêta", "2"]]);
  }
  if (image) {
    const img = blocs.find((b) => b.type === "image");
    assert.ok(img, "image présente");
    assert.match(img.src, /^data:image\/png;base64,/);
  }
}

test("types et familles de documents", () => {
  assert.equal(D.typeDocument("rapport.PDF"), "pdf");
  assert.equal(D.typeDocument("notes.docx"), "texte-riche");
  assert.equal(D.typeDocument("budget.xlsx"), "tableur");
  assert.equal(D.typeDocument("expo.odp"), "presentation");
  assert.equal(D.typeDocument("livre.epub"), "epub");
  assert.equal(D.typeDocument("photo.png"), null);
  assert.equal(D.typeDocument("sans-extension"), null);
  assert.equal(D.familleDocument("tableur"), "tableur");
  assert.equal(D.familleDocument(".csv"), "tableur");
  assert.equal(D.EXTENSIONS_DOCUMENTS.md, "texte-riche");
});

test("lecture de vrais fichiers créés par conversions.js", () => {
  const docx = C.creerDocx("Titre\n\nBonjour le monde.", fflate);
  assert.match(D.texteBlocs(D.lireTexteRiche(docx, "docx", fflate)),
    /Bonjour le monde/);
  const odt = C.creerOdt("Bonjour LibreOffice.", fflate);
  assert.match(D.texteBlocs(D.lireTexteRiche(odt, "odt", fflate)),
    /Bonjour LibreOffice/);
  const lignes = [["a", "1"], ["b", "2"]];
  assert.deepEqual(
    D.feuilleVersGrille(D.lireTableur(C.creerXlsx(lignes, fflate), "xlsx", fflate).feuilles[0]),
    [["a", 1], ["b", 2]]);
  assert.deepEqual(
    D.feuilleVersGrille(D.lireTableur(C.creerOds(lignes, fflate), "ods", fflate).feuilles[0]),
    [["a", 1], ["b", 2]]);
  const epub = C.creerEpub("Chapitre un.\n\nChapitre deux.", "Mon livre", fflate);
  const livre = D.lireEpub(epub, fflate);
  assert.equal(livre.titre, "Mon livre");
  assert.match(livre.chapitres[0].texte, /Chapitre un/);
});

test("roundtrips texte riche docx/odt/rtf/md/html/txt/epub", () => {
  for (const ext of ["docx", "odt"]) {
    const octets = D.ecrireTexteRiche(blocsExemple, ext, fflate);
    verifierBlocs(D.lireTexteRiche(octets, ext, fflate));
  }
  const rtf = D.ecrireTexteRiche(blocsExemple, "rtf", fflate);
  verifierBlocs(D.lireTexteRiche(rtf, "rtf", fflate),
    { tableau: false, image: false });
  const md = D.ecrireTexteRiche(blocsExemple, "md", fflate);
  verifierBlocs(D.lireTexteRiche(md, "md", fflate));
  const html = D.ecrireTexteRiche(blocsExemple, "html", fflate, { titre: "Essai" });
  verifierBlocs(D.lireTexteRiche(html, "html", fflate));
  const txt = decodeur.decode(D.ecrireTexteRiche(blocsExemple, "txt", fflate));
  assert.match(txt, /Bonjour gras/);
  assert.match(txt, /- Premier point/);
  const epub = D.ecrireTexteRiche(blocsExemple, "epub", fflate, { titre: "Essai" });
  verifierBlocs(D.lireTexteRiche(epub, "epub", fflate));
});

test("blocs <-> html pour contenteditable, assaini", () => {
  const html = D.blocsVersHtml(blocsExemple);
  assert.match(html, /<h1>Titre principal<\/h1>/);
  assert.match(html, /<strong>gras<\/strong>/);
  assert.match(html, /<ul>/);
  verifierBlocs(D.htmlVersBlocs(html));
  const blocs = D.htmlVersBlocs(
    `<div><p>Un <b>mot</b></p><img src="images/photo.png" alt="Photo"></div>`);
  assert.equal(blocs[0].runs[1].gras, true);
  assert.deepEqual(blocs[1],
    { type: "image", src: "images/photo.png", alt: "Photo", relative: true });
});

test("html malveillant neutralisé", () => {
  const mechant = `<p onclick="alert(1)">Salut<script>alert(2)</script>`
    + `<style>p{color:red}</style>`
    + `<a href="javascript:alert(3)">clique</a>`
    + `<a href="https://example.org" onmouseover="x()">sûr</a>`
    + `<img src="x" onerror="alert(4)">`
    + `<img src="data:text/html;base64,PHNjcmlwdD4=">`
    + `<iframe src="https://evil.example"></iframe></p>`;
  const propre = D.assainirHtml(mechant);
  assert.doesNotMatch(propre, /script|onclick|onerror|onmouseover|javascript:|iframe|style/i);
  assert.match(propre, /Salut/);
  assert.match(propre, /href="https:\/\/example\.org"/);
  const blocs = D.htmlVersBlocs(mechant);
  const texte = D.texteBlocs(blocs);
  assert.match(texte, /Salut/);
  assert.doesNotMatch(texte, /alert/);
  assert.ok(!blocs.some((b) => b.runs?.some((r) => r.lien?.startsWith("javascript:"))));
});

test("tableur : roundtrips xlsx/ods/csv/tsv multi-feuilles et formules", () => {
  const modele = { feuilles: [
    { nom: "Budget", cellules: {
      A1: { valeur: "Poste" }, B1: { valeur: "Montant" },
      A2: { valeur: "Loyer" }, B2: { valeur: 800 },
      A3: { valeur: "Courses" }, B3: { valeur: 250.5 },
      A4: { valeur: "Total" }, B4: { valeur: null, formule: "=SOMME(B2:B3)" },
      A5: { valeur: "Moyenne" }, B5: { valeur: null, formule: "=MOYENNE(B2:B3)" },
      C2: { valeur: true },
    } },
    { nom: "Notes", cellules: { A1: { valeur: "Deuxième feuille" },
      B1: { valeur: null, formule: "=Budget!B4*2" } } },
  ] };
  for (const ext of ["xlsx", "ods"]) {
    const relu = D.lireTableur(D.ecrireTableur(modele, ext, fflate), ext, fflate);
    assert.equal(relu.feuilles.length, 2, ext);
    assert.equal(relu.feuilles[0].nom, "Budget");
    assert.equal(relu.feuilles[0].cellules.B2.valeur, 800);
    assert.equal(relu.feuilles[0].cellules.C2.valeur, true);
    assert.match(relu.feuilles[0].cellules.B4.formule, /SUM\(B2:B3\)/);
    D.recalculer(relu);
    assert.equal(relu.feuilles[0].cellules.B4.valeur, 1050.5, ext);
    assert.equal(relu.feuilles[0].cellules.B5.valeur, 525.25, ext);
    assert.equal(relu.feuilles[1].cellules.B1.valeur, 2101, ext);
  }
  const csv = D.ecrireTableur(modele, "csv", fflate);
  const reluCsv = D.lireTableur(csv, "csv", fflate);
  assert.equal(reluCsv.feuilles[0].cellules.B4.valeur, 1050.5);
  assert.match(reluCsv.feuilles[0].cellules.B4.formule, /SOMME/);
  const tsv = decodeur.decode(D.ecrireTableur(modele, "tsv", fflate));
  assert.match(tsv, /Loyer\t800/);
});

test("csv maison : guillemets, point-virgule français, Papa optionnel", () => {
  const csv = 'nom;note;commentaire\n"Alice; A";12,5;"dit ""bonjour"""\nBob;9;simple\n';
  const modele = D.lireTableur(encodeur.encode(csv), "csv", fflate);
  assert.equal(modele.feuilles[0].cellules.A2.valeur, "Alice; A");
  assert.equal(modele.feuilles[0].cellules.B2.valeur, 12.5);
  assert.equal(modele.feuilles[0].cellules.C2.valeur, 'dit "bonjour"');
  const avecPapa = D.lireTableur(encodeur.encode(csv), "csv", fflate, donnees.Papa);
  assert.equal(avecPapa.feuilles[0].cellules.B2.valeur, 12.5);
  assert.deepEqual(D.analyserCsv('a,"b\nc",d\n'), [["a", "b\nc", "d"]]);
});

test("formules : arithmétique, fonctions, erreurs, cycles", () => {
  const cellules = {
    A1: { valeur: 10 }, A2: { valeur: 20 }, A3: { valeur: 30 },
    B1: { valeur: "texte" },
  };
  const obtenir = (ref) => cellules[ref] ?? null;
  assert.equal(D.evaluerFormule("=1+2*3", obtenir), 7);
  assert.equal(D.evaluerFormule("=(1+2)*3", obtenir), 9);
  assert.equal(D.evaluerFormule("=2^3^2", obtenir), 512);
  assert.equal(D.evaluerFormule("=50%", obtenir), 0.5);
  assert.equal(D.evaluerFormule("=SOMME(A1:A3)", obtenir), 60);
  assert.equal(D.evaluerFormule("=SUM(A1;A3)", obtenir), 40);
  assert.equal(D.evaluerFormule("=MOYENNE(A1:A3)", obtenir), 20);
  assert.equal(D.evaluerFormule("=MIN(A1:A3)+MAX(A1:A3)", obtenir), 40);
  assert.equal(D.evaluerFormule("=NB(A1:B3)", obtenir), 3);
  assert.equal(D.evaluerFormule('=SI(A1>5;"grand";"petit")', obtenir), "grand");
  assert.equal(D.evaluerFormule('=IF(A1>50,"grand","petit")', obtenir), "petit");
  assert.equal(D.evaluerFormule('=B1&"!"', obtenir), "texte!");
  assert.equal(D.evaluerFormule("=1/0", obtenir), "#DIV/0!");
  assert.equal(D.evaluerFormule("=B1+1", obtenir), "#VALEUR!");
  assert.equal(D.evaluerFormule("=FONCTIONINCONNUE(1)", obtenir), "#NOM?");
  assert.equal(D.evaluerFormule("=A1+", obtenir), "#VALEUR!");

  const cycliques = {
    A1: { valeur: null, formule: "=B1+1" },
    B1: { valeur: null, formule: "=A1+1" },
  };
  const feuille = { nom: "F", cellules: cycliques };
  D.recalculer(feuille);
  assert.equal(cycliques.A1.valeur, "#CYCLE!");
  assert.equal(D.evaluerFormule("=A1", (ref) => cycliques[ref] ?? null), "#CYCLE!");
});

test("tri et filtre purs", () => {
  const lignes = [["Nom", "Score"], ["Bob", 9], ["Alice", 12], ["Chloé", ""], ["Dan", 12]];
  const triees = D.trierLignes(lignes, 1, { entete: true, decroissant: true });
  assert.deepEqual(triees.map((l) => l[0]), ["Nom", "Alice", "Dan", "Bob", "Chloé"]);
  assert.equal(lignes[1][0], "Bob", "entrée non mutée");
  assert.deepEqual(
    D.filtrerLignes(lignes, { colonne: 0, contient: "ali" }).map((l) => l[0]),
    ["Alice"]);
  assert.deepEqual(
    D.filtrerLignes(lignes, (l) => typeof l[1] === "number" && l[1] >= 12)
      .map((l) => l[0]),
    ["Alice", "Dan"]);
});

test("présentation : roundtrips pptx et odp", () => {
  const diapos = [
    { titre: "Introduction", paragraphes: ["Bienvenue", "Plan du jour"],
      images: [{ src: PNG, alt: "Pixel" }], notes: "Dire bonjour." },
    { titre: "Conclusion", paragraphes: ["Merci"], images: [], notes: "" },
  ];
  for (const ext of ["pptx", "odp"]) {
    const relu = D.lirePresentation(D.ecrirePresentation(diapos, ext, fflate), ext, fflate);
    assert.equal(relu.diapos.length, 2, ext);
    assert.equal(relu.diapos[0].titre, "Introduction", ext);
    assert.deepEqual(relu.diapos[0].paragraphes, ["Bienvenue", "Plan du jour"], ext);
    assert.match(relu.diapos[0].images[0].src, /^data:image\/png;base64,/);
    assert.equal(relu.diapos[0].notes, "Dire bonjour.", ext);
    assert.equal(relu.diapos[1].titre, "Conclusion", ext);
    assert.deepEqual(relu.diapos[1].paragraphes, ["Merci"], ext);
  }
});

test("epub : chapitres, sommaire, images internes, liens neutralisés", () => {
  const blocs = [
    { type: "h1", runs: [{ texte: "Chapitre un" }] },
    { type: "p", runs: [{ texte: "Il était une fois." }] },
    { type: "image", src: PNG, alt: "Pixel" },
    { type: "h1", runs: [{ texte: "Chapitre deux" }] },
    { type: "p", runs: [{ texte: "Suite et fin." }] },
  ];
  const epub = D.creerEpubDepuisBlocs(blocs,
    { titre: "Mon roman", auteur: "Miai" }, fflate);
  const livre = D.lireEpub(epub, fflate);
  assert.equal(livre.titre, "Mon roman");
  assert.equal(livre.auteur, "Miai");
  assert.equal(livre.chapitres.length, 2);
  assert.equal(livre.chapitres[0].titre, "Chapitre un");
  assert.match(livre.chapitres[0].html, /data:image\/png;base64,/);
  assert.match(livre.chapitres[1].texte, /Suite et fin/);
  assert.deepEqual(livre.sommaire.map((s) => s.titre),
    ["Chapitre un", "Chapitre deux"]);

  // EPUB artisanal avec lien interne et script : neutralisés à la lecture.
  const mechant = fflate.zipSync({
    "mimetype": encodeur.encode("application/epub+zip"),
    "META-INF/container.xml": encodeur.encode(
      `<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`),
    "OEBPS/content.opf": encodeur.encode(
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Test</dc:title></metadata><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>`),
    "OEBPS/c1.xhtml": encodeur.encode(
      `<html><body><h1>Début</h1><p><a href="c2.xhtml">suivant</a> <a href="https://example.org">dehors</a></p><script>alert(1)</script></body></html>`),
  });
  const relu = D.lireEpub(mechant, fflate);
  assert.doesNotMatch(relu.chapitres[0].html, /script|c2\.xhtml/);
  assert.match(relu.chapitres[0].html, /https:\/\/example\.org/);
  assert.match(relu.chapitres[0].texte, /suivant/);
});

test("sécurité : chemins d'archive et limites", () => {
  const traversal = fflate.zipSync({
    "../evil.xml": encodeur.encode("<x/>"),
    "word/document.xml": encodeur.encode("<w:document/>"),
  });
  assert.throws(() => D.lireTexteRiche(traversal, "docx", fflate), /refusé/);
  const nombreuses = {};
  for (let i = 0; i <= D.LIMITES_DOCUMENTS.entreesZip; i++) {
    nombreuses[`f${i}.txt`] = encodeur.encode("x");
  }
  assert.throws(
    () => D.lireTexteRiche(fflate.zipSync(nombreuses), "docx", fflate),
    /trop nombreuse/);
  assert.throws(() => D.lireTexteRiche(encodeur.encode("x"), "xyz", fflate),
    /non pris en charge/);
  assert.throws(() => D.ecrireTableur({ feuilles: [] }, "docx", fflate),
    /non pris en charge/);
});

test("copie PDF : espaces et retours de ligne entre fragments sélectionnés", () => {
  // Items PDF voisins sans espace (mot en gras) : un espace est inséré.
  assert.equal(D.texteDepuisFragmentsPdf([
    { texte: "Spécialités :", gauche: 35, droite: 120, haut: 60, hauteur: 10 },
    { texte: "Créations modernes", gauche: 126, droite: 230, haut: 60, hauteur: 10 },
    { texte: "le panettone artisanal.", gauche: 35, droite: 160, haut: 78, hauteur: 9 },
  ]), "Spécialités : Créations modernes\nle panettone artisanal.");
  // Espaces déjà présents : aucun doublon.
  assert.equal(D.texteDepuisFragmentsPdf([
    { texte: "avec un mot ", gauche: 35, droite: 120, haut: 60, hauteur: 8 },
    { texte: "gras", gauche: 120, droite: 145, haut: 60, hauteur: 8 },
    { texte: " au milieu.", gauche: 145, droite: 200, haut: 60, hauteur: 8 },
  ]), "avec un mot gras au milieu.");
  assert.equal(D.texteDepuisFragmentsPdf([]), "");
});

test("honnêteté des outils par format, matrice aller-retour", () => {
  // Bug du 2026-12-31 : titres, listes, etc. proposés dans un .txt,
  // jamais enregistrés. Chaque outil proposé doit survivre à un
  // aller-retour écriture puis réouverture, sinon il est masqué et la
  // perte est annoncée avant enregistrement.
  const survivants = (ext) => {
    const relu = D.lireTexteRiche(
      D.ecrireTexteRiche(blocsExemple, ext, fflate, { titre: "Essai" }),
      ext, fflate);
    const paragraphe = relu.find((b) => b.type === "p"
      && D.texteBlocs([b]).startsWith("Bonjour"));
    return {
      titre: relu.some((b) => b.type === "h1" || b.type === "h2"),
      gras: paragraphe?.runs.some((r) => r.gras) ?? false,
      italique: paragraphe?.runs.some((r) => r.italique) ?? false,
      lien: paragraphe?.runs.some((r) => r.lien) ?? false,
      liste: relu.filter((b) => b.type === "li").length === 2,
      tableau: relu.some((b) => b.type === "table"),
      image: relu.some((b) => b.type === "image"),
    };
  };
  for (const ext of ["txt", "md", "markdown", "html", "htm", "rtf", "docx", "odt"]) {
    const outils = D.outilsTexteRiche(ext);
    const survie = survivants(ext);
    for (const outil of Object.keys(survie)) {
      // Exception assumée et dite : la liste .txt est relue comme item
      // depuis « - texte », mais ce n'est pas de la mise en forme, donc
      // l'outil reste masqué et la perte est annoncée.
      if (ext === "txt" && outil === "liste") {
        assert.equal(outils.liste, false);
        continue;
      }
      assert.equal(outils[outil], survie[outil],
        `${ext} : outil ${outil} proposé=${outils[outil]} survie=${survie[outil]}`);
    }
  }
  assert.match(D.outilsTexteRiche("txt").note, /Texte brut/);
  assert.match(D.outilsTexteRiche("rtf").note, /tableaux et images/);
  assert.equal(D.outilsTexteRiche("docx").note, "");
  // Pertes annoncées avant écriture, rien de silencieux.
  assert.deepEqual(D.pertesMiseEnForme(blocsExemple, "docx"), []);
  assert.deepEqual(D.pertesMiseEnForme(blocsExemple, "md"), []);
  assert.deepEqual(D.pertesMiseEnForme(blocsExemple, "rtf"),
    ["tableaux", "images"]);
  const pertesTxt = D.pertesMiseEnForme(blocsExemple, "txt");
  for (const attendu of ["titres", "gras", "italique", "liens", "tableaux", "images"]) {
    assert.ok(pertesTxt.includes(attendu), `txt : perte ${attendu} annoncée`);
  }
  assert.ok(pertesTxt.some((perte) => perte.startsWith("listes")));
  assert.deepEqual(
    D.pertesMiseEnForme([{ type: "p", runs: [{ texte: "brut" }] }], "txt"), []);
});
