import assert from "node:assert/strict";
import test from "node:test";

import { PDFLib } from "../packages/convertisseur/vendor/pdf-1.0.0.js";
import * as P from "../packages/documents/pdf.js";

// PNG 1×1 minimal (rouge), pour signature image et création depuis images.
const PNG_1PX = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);

async function pdfTroisPages() {
  return P.creerPdfTexte(PDFLib, [
    { type: "paragraphe", texte: "Première page." },
    { type: "sautDePage" },
    { type: "paragraphe", texte: "Deuxième page." },
    { type: "sautDePage" },
    { type: "paragraphe", texte: "Troisième page." },
  ], { titre: "Trois pages" });
}

test("création texte : blocs, pagination, infos relues", async () => {
  const long = "Un paragraphe assez long pour tenir sur plusieurs lignes "
    + "et vérifier le découpage automatique du texte dans la page. ";
  const octets = await P.creerPdfTexte(PDFLib, [
    { type: "titre2", texte: "Chapitre accentué" },
    { type: "paragraphe", texte: long.repeat(40) },
    { type: "liste", elements: ["Premier élément", "Deuxième élément très long ".repeat(6)] },
    {
      type: "tableau",
      entetes: ["Nom", "Valeur"],
      lignes: [["Alpha", "1"], ["Bêta", "2"], ["Gamma", "3"]],
    },
  ], { titre: "Mon document", auteur: "Miai" });
  assert.ok(octets instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(octets.slice(0, 5)), "%PDF-");
  const infos = await P.infosPdf(PDFLib, octets);
  assert.ok(infos.pages >= 2, `pagination attendue, ${infos.pages} page(s)`);
  assert.equal(infos.titre, "Mon document");
  assert.equal(infos.auteur, "Miai");
  assert.equal(infos.chiffre, false);
  assert.equal(infos.taillesPages.length, infos.pages);
  assert.ok(Math.abs(infos.taillesPages[0].largeur - 595.28) < 1);
  assert.equal(infos.taillesPages[0].rotation, 0);
  assert.ok(infos.dates.creation);
});

test("création texte simple (chaîne) et bloc inconnu refusé", async () => {
  const octets = await P.creerPdfTexte(PDFLib, "Bonjour le monde.\n\nDeuxième paragraphe.");
  assert.equal((await P.infosPdf(PDFLib, octets)).pages, 1);
  await assert.rejects(
    P.creerPdfTexte(PDFLib, [{ type: "video", texte: "x" }]),
    P.ErreurPdfClaire,
  );
});

test("métadonnées : définir puis relire", async () => {
  const base = await pdfTroisPages();
  const octets = await P.definirMetadonneesPdf(PDFLib, base, {
    titre: "Nouveau titre", auteur: "Autrice", sujet: "Sujet précis",
    motsCles: ["alpha", "bêta"],
  });
  const infos = await P.infosPdf(PDFLib, octets);
  assert.equal(infos.titre, "Nouveau titre");
  assert.equal(infos.auteur, "Autrice");
  assert.equal(infos.sujet, "Sujet précis");
  assert.match(infos.motsCles, /alpha/);
  assert.match(infos.motsCles, /bêta/);
  assert.equal(infos.pages, 3);
});

test("annotations : dessinées et vraies annotations relisibles", async () => {
  const base = await pdfTroisPages();
  const octets = await P.annoterPdf(PDFLib, base, [
    { page: 0, type: "surlignage", x: 56, y: 700, largeur: 180, hauteur: 16, couleur: [1, 0.85, 0], texte: "à retenir" },
    { page: 0, type: "note", x: 56, y: 640, texte: "Note accentuée : vérifier ce point." },
    { page: 1, type: "texte", x: 56, y: 700, largeur: 240, texte: "Texte ajouté sur la page.", couleur: [0.8, 0, 0] },
    { page: 1, type: "dessin", points: [[60, 600], [120, 640], [180, 600]], couleur: [0, 0, 1] },
    { page: 2, type: "signature", x: 56, y: 600, largeur: 80, hauteur: 80, imagePng: PNG_1PX },
    { page: 2, type: "signature", points: [[60, 520], [110, 545], [160, 520]] },
  ]);
  assert.equal((await P.infosPdf(PDFLib, octets)).pages, 3);
  const lues = await P.lireAnnotationsPdf(PDFLib, octets);
  assert.equal(lues.length, 6);
  assert.deepEqual(lues.map((a) => a.type),
    ["surlignage", "note", "texte", "dessin", "signature", "signature"]);
  assert.deepEqual(lues.map((a) => a.page), [0, 0, 1, 1, 2, 2]);
  assert.equal(lues[0].texte, "à retenir");
  assert.equal(lues[0].sousType, "Highlight");
  assert.equal(lues[1].texte, "Note accentuée : vérifier ce point.");
  assert.equal(lues[1].sousType, "Text");
  assert.equal(lues[3].sousType, "Ink");
  assert.equal(lues[4].sousType, "Stamp");
  assert.ok(Math.abs(lues[0].rect.largeur - 180) < 0.01);
  assert.ok(Math.abs(lues[0].rect.x - 56) < 0.01);
  // Un PDF sans annotation rend une liste vide, pas une erreur.
  assert.deepEqual(await P.lireAnnotationsPdf(PDFLib, base), []);
});

test("annotations : erreurs claires", async () => {
  const base = await pdfTroisPages();
  await assert.rejects(
    P.annoterPdf(PDFLib, base, [{ page: 9, type: "note", x: 0, y: 0, texte: "x" }]),
    /introuvable/,
  );
  await assert.rejects(
    P.annoterPdf(PDFLib, base, [{ page: 0, type: "tampon", x: 0, y: 0 }]),
    /Type d'annotation inconnu/,
  );
  await assert.rejects(
    P.annoterPdf(PDFLib, base, [{ page: 0, type: "signature", x: 0, y: 0 }]),
    /signature a besoin/,
  );
});

test("organiser, extraire, fusionner, diviser", async () => {
  const base = await pdfTroisPages();

  const organise = await P.organiserPdf(PDFLib, base, {
    ordre: [2, 0, 1], rotations: { 0: 90 },
  });
  let infos = await P.infosPdf(PDFLib, organise);
  assert.equal(infos.pages, 3);
  assert.equal(infos.taillesPages[1].rotation, 90);
  assert.equal(infos.taillesPages[0].rotation, 0);

  const supprime = await P.organiserPdf(PDFLib, base, { supprimer: [1] });
  assert.equal((await P.infosPdf(PDFLib, supprime)).pages, 2);
  await assert.rejects(
    P.organiserPdf(PDFLib, base, { supprimer: [0, 1, 2] }), /aucune page/);
  await assert.rejects(
    P.organiserPdf(PDFLib, base, { rotations: { 0: 45 } }), /multiples de 90/);

  const extrait = await P.extrairePagesPdf(PDFLib, base, [2, 0]);
  assert.equal((await P.infosPdf(PDFLib, extrait)).pages, 2);
  await assert.rejects(P.extrairePagesPdf(PDFLib, base, [3]), /introuvable/);
  await assert.rejects(P.extrairePagesPdf(PDFLib, base, []), /Aucune page/);

  const fusion = await P.fusionnerPdf(PDFLib, [base, extrait]);
  assert.equal((await P.infosPdf(PDFLib, fusion)).pages, 5);
  await assert.rejects(P.fusionnerPdf(PDFLib, []), /Aucun PDF/);

  const parPage = await P.diviserPdf(PDFLib, base, { parPage: true });
  assert.equal(parPage.length, 3);
  for (const morceau of parPage) {
    assert.equal((await P.infosPdf(PDFLib, morceau)).pages, 1);
  }
  const plages = await P.diviserPdf(PDFLib, base, { plages: [[0, 1], [2, 2]] });
  assert.equal(plages.length, 2);
  assert.equal((await P.infosPdf(PDFLib, plages[0])).pages, 2);
  assert.equal((await P.infosPdf(PDFLib, plages[1])).pages, 1);
  await assert.rejects(
    P.diviserPdf(PDFLib, base, { plages: [[2, 1]] }), /Plage de pages invalide/);
  await assert.rejects(P.diviserPdf(PDFLib, base, {}), /Précisez comment diviser/);
});

test("compresser : plus petit quand c'est possible, honnête sinon", async () => {
  // PDF volontairement non optimisé (pas de flux d'objets, beaucoup de texte).
  const doc = await PDFLib.PDFDocument.create();
  const police = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  for (let i = 0; i < 8; i++) {
    const page = doc.addPage([595, 842]);
    for (let ligne = 0; ligne < 40; ligne++) {
      page.drawText(`Ligne répétée numéro ${ligne} de la page ${i}, texte compressible.`,
        { x: 40, y: 800 - ligne * 18, size: 11, font: police });
    }
  }
  const gros = await doc.save({ useObjectStreams: false });
  const resultat = await P.compresserPdf(PDFLib, gros);
  assert.equal(resultat.avant, gros.length);
  assert.ok(resultat.apres < resultat.avant,
    `attendu plus petit : ${resultat.avant} -> ${resultat.apres}`);
  assert.equal(resultat.reduit, true);
  assert.equal((await P.infosPdf(PDFLib, resultat.octets)).pages, 8);

  // Déjà optimisé : jamais plus gros en sortie, et le drapeau dit la vérité.
  const petit = await pdfTroisPages();
  const second = await P.compresserPdf(PDFLib, petit);
  assert.ok(second.apres <= second.avant);
  assert.equal(second.reduit, second.apres < second.avant);
  assert.equal((await P.infosPdf(PDFLib, second.octets)).pages, 3);
});

async function pdfFormulaire() {
  const doc = await PDFLib.PDFDocument.create();
  const page = doc.addPage([400, 500]);
  const form = doc.getForm();
  const nom = form.createTextField("nom");
  nom.addToPage(page, { x: 20, y: 430, width: 220, height: 24 });
  const ok = form.createCheckBox("accord");
  ok.addToPage(page, { x: 20, y: 390, width: 20, height: 20 });
  const ville = form.createDropdown("ville");
  ville.addOptions(["Paris", "Lyon", "Nantes"]);
  ville.addToPage(page, { x: 20, y: 340, width: 220, height: 24 });
  const choix = form.createRadioGroup("reponse");
  choix.addOptionToPage("oui", page, { x: 20, y: 300, width: 20, height: 20 });
  choix.addOptionToPage("non", page, { x: 70, y: 300, width: 20, height: 20 });
  const bouton = form.createButton("envoyer");
  bouton.addToPage("Envoyer", page, { x: 20, y: 250, width: 120, height: 26 });
  return doc.save();
}

test("formulaire : lister, remplir, relire, aplatir", async () => {
  const base = await pdfFormulaire();
  const champs = await P.formulairesPdf(PDFLib, base);
  assert.deepEqual(champs.map((c) => [c.nom, c.type]), [
    ["nom", "texte"], ["accord", "case"], ["ville", "choix"],
    ["reponse", "radio"], ["envoyer", "bouton"],
  ]);
  assert.deepEqual(champs[2].options, ["Paris", "Lyon", "Nantes"]);

  const rempli = await P.remplirFormulairePdf(PDFLib, base, {
    nom: "Alice", accord: true, ville: "Lyon", reponse: "oui",
  });
  const relus = await P.formulairesPdf(PDFLib, rempli);
  const parNom = Object.fromEntries(relus.map((c) => [c.nom, c.valeur]));
  assert.deepEqual(parNom, {
    nom: "Alice", accord: true, ville: "Lyon", reponse: "oui", envoyer: null,
  });

  const aplati = await P.remplirFormulairePdf(PDFLib, base,
    { nom: "Bob" }, { aplatir: true });
  assert.deepEqual(await P.formulairesPdf(PDFLib, aplati), []);
  assert.equal((await P.infosPdf(PDFLib, aplati)).pages, 1);

  await assert.rejects(
    P.remplirFormulairePdf(PDFLib, base, { inconnu: "x" }),
    /pas de champ « inconnu »/,
  );
  await assert.rejects(
    P.remplirFormulairePdf(PDFLib, base, { ville: "Marseille" }),
    P.ErreurPdfClaire,
  );
});

test("protection : chiffrement réel, réouverture avec mot de passe", async () => {
  const base = await pdfTroisPages();
  const protege = await P.protegerPdf(PDFLib, base, {
    motDePasseUtilisateur: "secret",
    motDePasseProprietaire: "proprietaire",
    permissions: { copie: false, impression: "lowResolution" },
  });
  assert.ok(protege instanceof Uint8Array);
  // Sans mot de passe et avec un mauvais mot de passe : refus clair.
  await assert.rejects(P.infosPdf(PDFLib, protege), /protégé par un mot de passe/);
  await assert.rejects(
    P.infosPdf(PDFLib, protege, { motDePasse: "mauvais" }), /Mot de passe incorrect/);
  // Utilisateur et propriétaire ouvrent tous les deux.
  for (const motDePasse of ["secret", "proprietaire"]) {
    const infos = await P.infosPdf(PDFLib, protege, { motDePasse });
    assert.equal(infos.pages, 3);
    assert.equal(infos.chiffre, true);
    // Limite du bundle : il ne relit pas les métadonnées d'un PDF chiffré
    // (le fichier les contient pourtant, vérifié avec pdfinfo/poppler).
    assert.equal(infos.titre, null);
  }
  // Annoter un PDF protégé (déverrouillé) ne fait pas sauter la protection.
  const annote = await P.annoterPdf(PDFLib, protege,
    [{ page: 0, type: "note", x: 56, y: 700, texte: "Vu." }],
    { motDePasse: "secret" });
  await assert.rejects(P.infosPdf(PDFLib, annote), /protégé par un mot de passe/);
  assert.equal(
    (await P.lireAnnotationsPdf(PDFLib, annote, { motDePasse: "secret" })).length, 1);
  // Erreurs d'usage.
  await assert.rejects(P.protegerPdf(PDFLib, base, {}), /au moins un mot de passe/);
  await assert.rejects(
    P.protegerPdf(PDFLib, base, {
      motDePasseUtilisateur: "x", permissions: { teleporter: true },
    }),
    /Permission inconnue/,
  );
});

test("images : créer un PDF d'images puis les réextraire", async () => {
  const octets = await P.creerPdfImages(PDFLib, [
    { octets: PNG_1PX, type: "png" },
    { octets: PNG_1PX },
  ], { titre: "Images" });
  const infos = await P.infosPdf(PDFLib, octets);
  assert.equal(infos.pages, 2);
  assert.equal(infos.titre, "Images");

  const images = await P.extraireImagesPdf(PDFLib, octets);
  assert.equal(images.length, 2); // une intégration par page
  assert.deepEqual(images.map((i) => i.page), [0, 1]);
  assert.equal(images[0].type, "png");
  assert.equal(images[0].largeur, 1);
  assert.equal(images[0].hauteur, 1);
  assert.deepEqual([...images[0].octets.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

  // PDF sans image : liste vide.
  assert.deepEqual(await P.extraireImagesPdf(PDFLib, await pdfTroisPages()), []);
  await assert.rejects(P.creerPdfImages(PDFLib, []), /Aucune image/);
  await assert.rejects(
    P.creerPdfImages(PDFLib, [{ octets: new Uint8Array([1, 2, 3]) }]),
    /ni PNG ni JPEG/,
  );
});

test("PDF corrompu ou vide : erreur française claire", async () => {
  await assert.rejects(
    P.infosPdf(PDFLib, new TextEncoder().encode("pas un pdf")),
    P.ErreurPdfClaire,
  );
  await assert.rejects(P.infosPdf(PDFLib, new Uint8Array(0)), /vide/);
  await assert.rejects(P.infosPdf(null, new Uint8Array([1])), /module PDF/);
});
