import assert from "node:assert/strict";
import test from "node:test";
import { inflateSync } from "node:zlib";
import {
  FILTRES, FILTRES_PRIMITIFS, OUTILS, PROFILS_EXPORT,
  analyserAPNG, analyserCube, analyserGif, analyserWebPAnime,
  appliquerChaineFiltres, appliquerFiltrePixels, appliquerLUT1D, appliquerLUT3D,
  appliquerMotifRepete, appliquerProfilExport, asciiArt,
  base64VersOctets, base64VersTexte, cacherTexteLSB, capaciteStego,
  choisirTuilesPhotomosaique, comparerPixels, contrasteCouleurs, couleurMoyenne,
  creerLUTCourbe, creerPerlin, dataUrlVersOctets, decoderChainePartage,
  decouperGrille, deserialiserChaine, detecterFormat, dispositionCollage,
  encoderAPNG, encoderChainePartage, encoderPNG, extraireTexteLSB,
  genererBruit, genererFractaleMandelbrot, genererTexture, harmoniesCouleur,
  hexVersRgb, histogramme, hslVersRgb, lireExif, matriceCode39, matriceEAN13,
  nettoyerMetadonnees, octetsVersBase64, octetsVersDataUrl, paletteCouleurs,
  pivoterPixels, positionsFiligrane, recadrerPixels, rechercherFiltres,
  rechercherOutils, redimensionnerPixels, rendreCodeBarresPixels, rgbVersHex,
  rgbVersHsl, serialiserChaine, supprimerExif, texteVersBase64,
} from "../packages/editeur-media/index.js";

// Petit tampon 2×2 : rouge, vert / bleu, blanc.
const PIXELS_2X2 = () => new Uint8ClampedArray([
  255, 0, 0, 255, 0, 255, 0, 255,
  0, 0, 255, 255, 255, 255, 255, 255,
]);
const pixel = (data, largeur, x, y) => [...data.subarray((y * largeur + x) * 4, (y * largeur + x) * 4 + 4)];

// ------------------------------------------------------------------ catalogue

test("OUTILS : catalogue structuré, ids uniques, disponibilité honnête", () => {
  assert.ok(OUTILS.length >= 40);
  const ids = new Set(OUTILS.map((o) => o.id));
  assert.equal(ids.size, OUTILS.length);
  for (const outil of OUTILS) {
    assert.ok(outil.famille && outil.libelle, outil.id);
    assert.ok(Array.isArray(outil.motsCles) && outil.motsCles.length, outil.id);
    assert.ok(["disponible", "partiel", "navigateur", "non-disponible"].includes(outil.disponibilite), outil.id);
  }
  // Honnêteté : ce qu'on ne sait pas faire sans dépendance est dit.
  assert.equal(OUTILS.find((o) => o.id === "qr-code").disponibilite, "non-disponible");
  assert.equal(OUTILS.find((o) => o.id === "gif-creation").disponibilite, "non-disponible");
  assert.equal(OUTILS.find((o) => o.id === "apng-creation").disponibilite, "disponible");
  assert.ok(rechercherOutils("sépia").some((o) => o.id === "sepia")); // accents ignorés
  assert.ok(rechercherOutils("watermark").some((o) => o.id === "filigrane"));
});

test("FILTRES : au moins 80 presets combinables et paramétrables", () => {
  assert.ok(FILTRES.length >= 80, `${FILTRES.length} presets`);
  const ids = new Set(FILTRES.map((f) => f.id));
  assert.equal(ids.size, FILTRES.length);
  for (const filtre of FILTRES) {
    assert.ok(filtre.libelle && filtre.famille && filtre.motsCles.length, filtre.id);
    assert.equal(filtre.parametrable, true, filtre.id);
    assert.ok(filtre.chaine.length >= 1, filtre.id);
    for (const etape of filtre.chaine) {
      assert.ok(FILTRES_PRIMITIFS.includes(etape.filtre), `${filtre.id} → ${etape.filtre}`);
    }
  }
  assert.ok(rechercherFiltres("vintage").length >= 2);
  // Combinaison de presets dans une même chaîne.
  const combine = appliquerChaineFiltres(PIXELS_2X2(), 2, 2, [
    { preset: "sepia" }, { preset: "vignette-legere" }, { filtre: "contraste", params: { valeur: 10 } },
  ]);
  assert.equal(combine.length, 16);
});

// ------------------------------------------------------------------ filtres pixels

test("appliquerFiltrePixels ne mute jamais l'entrée", () => {
  const entree = PIXELS_2X2();
  const copieAvant = [...entree];
  const sortie = appliquerFiltrePixels(entree, 2, 2, "vintage");
  assert.deepEqual([...entree], copieAvant);
  assert.notEqual(sortie, entree);
});

test("inversion, noir et blanc, sépia", () => {
  const inverse = appliquerFiltrePixels(PIXELS_2X2(), 2, 2, "inversion");
  assert.deepEqual(pixel(inverse, 2, 0, 0), [0, 255, 255, 255]);
  assert.deepEqual(pixel(inverse, 2, 1, 1), [0, 0, 0, 255]);

  const nb = appliquerFiltrePixels(PIXELS_2X2(), 2, 2, "noir-blanc");
  for (let i = 0; i < 4; i++) {
    const [r, g, b] = pixel(nb, 2, i % 2, Math.floor(i / 2));
    assert.equal(r, g); assert.equal(g, b);
  }
  assert.ok(pixel(nb, 2, 0, 1)[0] < pixel(nb, 2, 1, 0)[0]); // bleu plus sombre que vert (Rec.709)

  const sepia = appliquerFiltrePixels(new Uint8ClampedArray([200, 200, 200, 255]), 1, 1, "sepia");
  assert.ok(sepia[0] > sepia[1] && sepia[1] > sepia[2], "sépia : R > V > B");
  // Paramètre surchargé : intensité 0 = original.
  const neutre = appliquerFiltrePixels(PIXELS_2X2(), 2, 2, "sepia", { intensite: 0 });
  assert.deepEqual([...neutre], [...PIXELS_2X2()]);
});

test("réglages : luminosité, contraste, exposition, gamma, niveaux", () => {
  const gris = () => new Uint8ClampedArray([100, 100, 100, 255]);
  assert.equal(appliquerFiltrePixels(gris(), 1, 1, "luminosite", { valeur: 30 })[0], 130);
  assert.equal(appliquerFiltrePixels(gris(), 1, 1, "contraste", { valeur: -100 })[0], 128);
  assert.equal(appliquerFiltrePixels(gris(), 1, 1, "exposition", { valeur: 1 })[0], 200);
  assert.ok(appliquerFiltrePixels(gris(), 1, 1, "gamma", { valeur: 0.5 })[0] > 100);
  assert.equal(appliquerFiltrePixels(gris(), 1, 1, "niveaux", { entreeMin: 100, entreeMax: 200 })[0], 0);
});

test("postérisation, seuil, solarisation, canaux, duotone", () => {
  const data = new Uint8ClampedArray([30, 90, 200, 255]);
  assert.deepEqual([...appliquerFiltrePixels(data, 1, 1, "posterisation", { niveaux: 2 })], [0, 0, 255, 255]);
  assert.deepEqual([...appliquerFiltrePixels(data, 1, 1, "seuil", { seuil: 50 })], [255, 255, 255, 255]);
  assert.deepEqual([...appliquerFiltrePixels(data, 1, 1, "solarisation", { seuil: 128 })], [30, 90, 55, 255]);
  assert.deepEqual([...appliquerFiltrePixels(data, 1, 1, "canaux", { ordre: "bvr" })], [200, 90, 30, 255]);
  const duo = appliquerFiltrePixels(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1,
    "duotone", { sombre: "#10203c", clair: "#cfe4ff" });
  assert.deepEqual(pixel(duo, 2, 0, 0), [0x10, 0x20, 0x3c, 255]);
  assert.deepEqual(pixel(duo, 2, 1, 0), [0xcf, 0xe4, 0xff, 255]);
});

test("teinte, saturation, température, balance", () => {
  const rouge = () => new Uint8ClampedArray([255, 0, 0, 255]);
  const vert = appliquerFiltrePixels(rouge(), 1, 1, "teinte", { valeur: 120 });
  assert.ok(vert[1] > 200 && vert[0] < 60, `rouge +120° ≈ vert, obtenu ${[...vert]}`);
  const gris = appliquerFiltrePixels(rouge(), 1, 1, "saturation", { valeur: -1 });
  assert.equal(gris[0], gris[1]); assert.equal(gris[1], gris[2]);
  const neutre = () => new Uint8ClampedArray([128, 128, 128, 255]);
  const chaud = appliquerFiltrePixels(neutre(), 1, 1, "temperature", { valeur: 60 });
  assert.ok(chaud[0] > 128 && chaud[2] < 128);
  const froid = appliquerFiltrePixels(neutre(), 1, 1, "temperature", { valeur: -60 });
  assert.ok(froid[0] < 128 && froid[2] > 128);
  assert.deepEqual([...appliquerFiltrePixels(neutre(), 1, 1, "balance", { rouge: 10, bleu: -10 })],
    [138, 128, 118, 255]);
});

test("dithering Bayer et Floyd : sortie binaire, motif présent", () => {
  const gris = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < 64; i++) gris.set([128, 128, 128, 255], i * 4);
  for (const filtre of ["dithering-bayer", "dithering-floyd"]) {
    const sortie = appliquerFiltrePixels(gris, 8, 8, filtre, { matrice: 4 });
    const valeurs = new Set();
    for (let i = 0; i < 64; i++) valeurs.add(sortie[i * 4]);
    assert.deepEqual([...valeurs].sort((a, b) => a - b), [0, 255], filtre);
    const blancs = [...sortie].filter((v, i) => i % 4 === 0 && v === 255).length;
    assert.ok(blancs > 16 && blancs < 48, `${filtre} : gris moyen ≈ moitié de blancs (${blancs})`);
  }
});

test("pixelisation, flou, netteté, contours Sobel, gaufrage", () => {
  const pix = appliquerFiltrePixels(PIXELS_2X2(), 2, 2, "pixelisation", { taille: 2 });
  assert.deepEqual(pixel(pix, 2, 0, 0), pixel(pix, 2, 1, 1));
  assert.equal(pixel(pix, 2, 0, 0)[0], 128); // moyenne des rouges : (255+0+0+255)/4

  const uniforme = new Uint8ClampedArray(5 * 5 * 4);
  for (let i = 0; i < 25; i++) uniforme.set([80, 120, 160, 255], i * 4);
  assert.deepEqual([...appliquerFiltrePixels(uniforme, 5, 5, "flou-boite", { rayon: 2 })], [...uniforme]);
  assert.deepEqual([...appliquerFiltrePixels(uniforme, 5, 5, "nettete", { intensite: 1 })], [...uniforme]);
  const gaufre = appliquerFiltrePixels(uniforme, 5, 5, "gaufrage");
  assert.ok(Math.abs(gaufre[0] - 128) <= 1, "gaufrage d'un aplat ≈ gris moyen");

  // Frontière verticale noir|blanc : Sobel doit répondre sur la frontière.
  const frontiere = new Uint8ClampedArray(6 * 4 * 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
    const v = x < 3 ? 0 : 255;
    frontiere.set([v, v, v, 255], (y * 6 + x) * 4);
  }
  const contours = appliquerFiltrePixels(frontiere, 6, 4, "contours-sobel");
  assert.ok(pixel(contours, 6, 2, 1)[0] > 200, "contour fort à la frontière");
  assert.equal(pixel(contours, 6, 0, 1)[0], 0, "pas de contour dans l'aplat");
});

test("vignette, grain déterministe, décalage RGB, miroir, bordure, fond, opacité", () => {
  const blanc = new Uint8ClampedArray(9 * 9 * 4).fill(255);
  const vignette = appliquerFiltrePixels(blanc, 9, 9, "vignette", { intensite: 0.9 });
  assert.equal(pixel(vignette, 9, 4, 4)[0], 255, "centre intact");
  assert.ok(pixel(vignette, 9, 0, 0)[0] < 80, "coin assombri");

  const grain1 = appliquerFiltrePixels(blanc, 9, 9, "grain", { intensite: 0.5, graine: 42 });
  const grain2 = appliquerFiltrePixels(blanc, 9, 9, "grain", { intensite: 0.5, graine: 42 });
  const grain3 = appliquerFiltrePixels(blanc, 9, 9, "grain", { intensite: 0.5, graine: 43 });
  assert.deepEqual([...grain1], [...grain2], "même graine = même grain");
  assert.notDeepEqual([...grain1], [...grain3]);

  const decale = appliquerFiltrePixels(PIXELS_2X2(), 2, 2, "decalage-rgb", { valeur: 1 });
  assert.equal(pixel(decale, 2, 1, 0)[0], 255, "le rouge vient du voisin de gauche");

  const miroir = appliquerFiltrePixels(PIXELS_2X2(), 2, 2, "miroir-horizontal");
  assert.deepEqual(pixel(miroir, 2, 0, 0), [0, 255, 0, 255]);

  const bordure = appliquerFiltrePixels(blanc, 9, 9, "bordure-interieure", { epaisseur: 1, couleur: "#000000" });
  assert.equal(pixel(bordure, 9, 0, 0)[0], 0);
  assert.equal(pixel(bordure, 9, 4, 4)[0], 255);

  const transparent = new Uint8ClampedArray([255, 0, 0, 128]);
  assert.deepEqual([...appliquerFiltrePixels(transparent, 1, 1, "fond", { couleur: "#ffffff" })],
    [255, 127, 127, 255]);
  assert.equal(appliquerFiltrePixels(transparent, 1, 1, "opacite", { valeur: 0.5 })[3], 64);
});

test("filtre inconnu et dimensions invalides : erreurs explicites", () => {
  assert.throws(() => appliquerFiltrePixels(PIXELS_2X2(), 2, 2, "inexistant"), /Filtre inconnu/);
  assert.throws(() => appliquerFiltrePixels(PIXELS_2X2(), 4, 4, "inversion"), /Tampon trop petit/);
});

test("chaînes : sérialisation JSON et partage base64url", () => {
  const chaine = [{ preset: "sepia", params: { intensite: 0.5 } }, { filtre: "vignette", params: { intensite: 0.4 } }];
  const json = serialiserChaine(chaine, { nom: "Mon style" });
  const relu = deserialiserChaine(json);
  assert.deepEqual(relu.map((e) => e.filtre), ["sepia", "vignette"]);
  assert.equal(relu[0].params.intensite, 0.5);
  const partage = encoderChainePartage(chaine);
  assert.match(partage, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decoderChainePartage(partage), relu);
  const direct = appliquerChaineFiltres(PIXELS_2X2(), 2, 2, chaine);
  const viaRelu = appliquerChaineFiltres(PIXELS_2X2(), 2, 2, relu);
  assert.deepEqual([...direct], [...viaRelu]);
});

// ------------------------------------------------------------------ couleurs et analyse

test("histogramme, palette, couleur moyenne", () => {
  const histo = histogramme(PIXELS_2X2(), 2, 2);
  assert.equal(histo.total, 4);
  assert.equal(histo.rouge[255], 2);
  assert.equal(histo.rouge[0], 2);
  assert.equal(histo.moyennes.r, 127.5);
  assert.equal(histo.luminanceMax, 255);

  const data = new Uint8ClampedArray(4 * 1 * 4);
  data.set([250, 10, 10, 255, 245, 15, 12, 255, 10, 10, 250, 255, 12, 12, 245, 255]);
  const palette = paletteCouleurs(data, 4, 1, { nombre: 2 });
  assert.equal(palette.length, 2);
  assert.ok(Math.abs(palette[0].proportion - 0.5) < 0.01);
  assert.ok(palette.some((c) => c.r > 200) && palette.some((c) => c.b > 200));

  assert.equal(couleurMoyenne(PIXELS_2X2(), 2, 2).hex, "#808080");
});

test("conversions de couleurs, harmonies, contraste WCAG", () => {
  assert.equal(rgbVersHex(255, 136, 0), "#ff8800");
  assert.deepEqual(hexVersRgb("#f80"), { r: 255, g: 136, b: 0 });
  assert.equal(hexVersRgb("nimporte"), null);
  const hsl = rgbVersHsl(255, 0, 0);
  assert.deepEqual([Math.round(hsl.h), hsl.s, hsl.l], [0, 1, 0.5]);
  assert.deepEqual(hslVersRgb(120, 1, 0.5), { r: 0, g: 255, b: 0 });

  const harmonies = harmoniesCouleur("#ff0000");
  assert.equal(harmonies.complementaire[1], "#00ffff");
  assert.equal(harmonies.triadique.length, 3);
  assert.equal(harmonies.monochromes.length, 5);

  assert.ok(Math.abs(contrasteCouleurs("#000000", "#ffffff") - 21) < 0.1);
  assert.equal(contrasteCouleurs("#808080", "#808080"), 1);
});

test("courbes LUT 1D", () => {
  const lut = creerLUTCourbe([[0, 0], [128, 200], [255, 255]]);
  assert.equal(lut[0], 0); assert.equal(lut[128], 200); assert.equal(lut[255], 255);
  assert.ok(lut[64] > 64, "la courbe éclaircit les tons moyens");
  const sortie = appliquerLUT1D(new Uint8ClampedArray([128, 128, 128, 255]), 1, 1, lut);
  assert.equal(sortie[0], 200);
});

test("LUT .cube : analyse et application trilinéaire", () => {
  const identite = analyserCube([
    'TITLE "Identité"', "LUT_3D_SIZE 2",
    "0 0 0", "1 0 0", "0 1 0", "1 1 0", "0 0 1", "1 0 1", "0 1 1", "1 1 1",
  ].join("\n"));
  assert.equal(identite.titre, "Identité");
  assert.equal(identite.taille, 2);
  const data = new Uint8ClampedArray([64, 128, 192, 255]);
  const sortie = appliquerLUT3D(data, 1, 1, identite);
  assert.ok(Math.abs(sortie[0] - 64) <= 1 && Math.abs(sortie[2] - 192) <= 1);

  // LUT qui échange rouge et bleu.
  const echange = analyserCube("LUT_3D_SIZE 2\n0 0 0\n0 0 1\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1\n");
  assert.deepEqual([...appliquerLUT3D(new Uint8ClampedArray([255, 0, 0, 255]), 1, 1, echange)],
    [0, 0, 255, 255]);
  assert.throws(() => analyserCube("LUT_3D_SIZE 4\n0 0 0\n"), /incomplète/);
});

// ------------------------------------------------------------------ géométrie et composition

test("recadrage, redimensionnement, pivot", () => {
  const recadre = recadrerPixels(PIXELS_2X2(), 2, 2, { x: 1, y: 0, largeur: 1, hauteur: 2 });
  assert.deepEqual([recadre.largeur, recadre.hauteur], [1, 2]);
  assert.deepEqual(pixel(recadre.data, 1, 0, 0), [0, 255, 0, 255]);

  const agrandi = redimensionnerPixels(PIXELS_2X2(), 2, 2, 4, 4, { methode: "proche" });
  assert.deepEqual(pixel(agrandi.data, 4, 0, 0), [255, 0, 0, 255]);
  assert.deepEqual(pixel(agrandi.data, 4, 3, 3), [255, 255, 255, 255]);
  const doux = redimensionnerPixels(PIXELS_2X2(), 2, 2, 1, 1);
  assert.ok(Math.abs(doux.data[0] - 128) <= 2);

  const pivote = pivoterPixels(PIXELS_2X2(), 2, 2, 90);
  assert.deepEqual(pixel(pivote.data, 2, 0, 0), [0, 0, 255, 255]); // bleu monte en haut à gauche
  assert.deepEqual(pixel(pivote.data, 2, 1, 0), [255, 0, 0, 255]);
});

test("comparaison de pixels", () => {
  const a = PIXELS_2X2();
  assert.equal(comparerPixels(a, PIXELS_2X2(), 2, 2).identiques, true);
  assert.equal(comparerPixels(a, PIXELS_2X2(), 2, 2).psnr, Infinity);
  const b = PIXELS_2X2(); b[0] = 0;
  const comparaison = comparerPixels(a, b, 2, 2);
  assert.equal(comparaison.pixelsDifferents, 1);
  assert.equal(comparaison.differenceMax, 255);
  assert.ok(comparaison.psnr > 0 && comparaison.psnr < 30);
});

test("grille de découpe, collage, photomosaïque, filigrane", () => {
  const cellules = decouperGrille(10, 10, 3, 3);
  assert.equal(cellules.length, 9);
  assert.equal(cellules.reduce((s, c) => s + c.largeur, 0) / 3, 10); // couverture exacte

  const collage = dispositionCollage(4, 400, 400, { marge: 8 });
  assert.equal(collage.length, 4);
  assert.ok(collage.every((c) => c.x + c.largeur <= 400 && c.y + c.hauteur <= 400));

  // Moitié gauche rouge, moitié droite bleue ; tuiles rouge/bleu/vert.
  const image = new Uint8ClampedArray(8 * 4 * 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
    image.set(x < 4 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * 8 + x) * 4);
  }
  const placements = choisirTuilesPhotomosaique(image, 8, 4, [
    { id: "rouge", couleurMoyenne: "#ff0000" },
    { id: "bleu", couleurMoyenne: "#0000ff" },
    { id: "vert", couleurMoyenne: "#00ff00" },
  ], { colonnes: 2, lignes: 1 });
  assert.deepEqual(placements.map((p) => p.tuileId), ["rouge", "bleu"]);
  assert.equal(placements[0].distance, 0);

  const positions = positionsFiligrane(800, 600, { motifLargeur: 200, motifHauteur: 60 });
  assert.ok(positions.length > 4, "motif répété sur toute l'image");
  assert.equal(positionsFiligrane(800, 600, { mode: "centre" }).length, 1);
  assert.equal(positionsFiligrane(800, 600, { mode: "coins" }).length, 4);

  const fond = new Uint8ClampedArray(4 * 4 * 4).fill(255);
  const motif = new Uint8ClampedArray([0, 0, 0, 255]);
  const filigrane = appliquerMotifRepete(fond, 4, 4, motif, 1, 1,
    { mode: "centre", opacite: 1, espacementX: 0, espacementY: 0 });
  assert.ok([...filigrane].some((v, i) => i % 4 === 0 && v === 0), "motif appliqué");
});

// ------------------------------------------------------------------ formats et métadonnées

function segmentJpeg(marqueur, corps) {
  const longueur = corps.length + 2;
  return [0xff, marqueur, longueur >> 8, longueur & 0xff, ...corps];
}
const ascii = (s) => [...new TextEncoder().encode(s)];

function jpegAvecExif() {
  // TIFF petit-bout minimal : une entrée Make = "Canon\0".
  const tiff = [
    0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0, // "II", 42, IFD à 8
    1, 0, // 1 entrée
    0x0f, 0x01, 2, 0, 6, 0, 0, 0, 26, 0, 0, 0, // tag Make, ASCII, 6 octets, offset 26
    0, 0, 0, 0, // IFD suivant
    ...ascii("Canon\0"),
  ];
  return new Uint8Array([
    0xff, 0xd8,
    ...segmentJpeg(0xe0, [...ascii("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...segmentJpeg(0xe1, [...ascii("Exif\0\0"), ...tiff]),
    ...segmentJpeg(0xfe, ascii("commentaire secret")),
    0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, // SOS minimal
    0x11, 0x22, 0xff, 0xd9,
  ]);
}

test("détection de format et suppression EXIF JPEG (lecture via media)", () => {
  const jpeg = jpegAvecExif();
  assert.equal(detecterFormat(jpeg), "jpeg");
  assert.equal(lireExif(jpeg).marque, "Canon");

  const nettoye = nettoyerMetadonnees(jpeg);
  assert.deepEqual(nettoye.supprimes.sort(), ["Commentaire", "EXIF"]);
  assert.equal(lireExif(nettoye.octets).marque, undefined);
  assert.ok(nettoye.octets.length < jpeg.length);
  // Les données d'image (après SOS) sont intactes.
  assert.deepEqual([...nettoye.octets.subarray(-4)], [0x11, 0x22, 0xff, 0xd9]);
  assert.deepEqual([...supprimerExif(jpeg)], [...nettoye.octets]);
});

function crc32Test(octets) {
  let crc = -1;
  for (const octet of octets) {
    crc ^= octet;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ -1) >>> 0;
}
function chunkTest(type, donnees) {
  const sortie = new Uint8Array(12 + donnees.length);
  const vue = new DataView(sortie.buffer);
  vue.setUint32(0, donnees.length);
  sortie.set(new TextEncoder().encode(type), 4);
  sortie.set(donnees, 8);
  vue.setUint32(8 + donnees.length, crc32Test(sortie.subarray(4, 8 + donnees.length)));
  return sortie;
}

test("suppression des métadonnées PNG et WebP", () => {
  const png = encoderPNG(PIXELS_2X2(), 2, 2);
  const chunkTexte = chunkTest("tEXt", new TextEncoder().encode("Auteur\0Secret"));
  const avecTexte = new Uint8Array(png.length + chunkTexte.length);
  avecTexte.set(png.subarray(0, png.length - 12)); // avant IEND
  avecTexte.set(chunkTexte, png.length - 12);
  avecTexte.set(png.subarray(png.length - 12), png.length - 12 + chunkTexte.length);
  const nettoyePng = nettoyerMetadonnees(avecTexte);
  assert.deepEqual(nettoyePng.supprimes, ["tEXt"]);
  assert.deepEqual([...nettoyePng.octets], [...png]);

  // WebP minimal : VP8X (drapeaux EXIF+XMP) + EXIF + VP8 factice.
  const chunkWebp = (type, donnees) => {
    const sortie = new Uint8Array(8 + donnees.length + (donnees.length % 2));
    sortie.set(new TextEncoder().encode(type));
    new DataView(sortie.buffer).setUint32(4, donnees.length, true);
    sortie.set(donnees, 8);
    return sortie;
  };
  const vp8x = chunkWebp("VP8X", new Uint8Array([0x0c, 0, 0, 0, 9, 0, 0, 9, 0, 0]));
  const exif = chunkWebp("EXIF", new TextEncoder().encode("II*\0secret"));
  const vp8 = chunkWebp("VP8 ", new Uint8Array([1, 2, 3, 4]));
  const corps = vp8x.length + exif.length + vp8.length;
  const webp = new Uint8Array(12 + corps);
  webp.set(new TextEncoder().encode("RIFF"));
  new DataView(webp.buffer).setUint32(4, 4 + corps, true);
  webp.set(new TextEncoder().encode("WEBP"), 8);
  webp.set(vp8x, 12); webp.set(exif, 12 + vp8x.length); webp.set(vp8, 12 + vp8x.length + exif.length);

  const nettoyeWebp = nettoyerMetadonnees(webp);
  assert.deepEqual(nettoyeWebp.supprimes, ["EXIF"]);
  assert.equal(detecterFormat(nettoyeWebp.octets), "webp");
  assert.equal(new DataView(nettoyeWebp.octets.buffer).getUint32(4, true), nettoyeWebp.octets.length - 8);
  assert.equal(nettoyeWebp.octets[20] & 0x0c, 0, "drapeaux EXIF/XMP effacés");

  const inconnu = nettoyerMetadonnees(new Uint8Array([1, 2, 3]));
  assert.ok(inconnu.avertissement);
});

// GIF89a minimal construit à la main : 2 images 1×1, délais 20 et 50
// centièmes, boucle NETSCAPE infinie.
function gifMinimal() {
  const image = (delaiCentiemes) => [
    0x21, 0xf9, 4, 0x00, delaiCentiemes & 0xff, delaiCentiemes >> 8, 0, 0, // GCE
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, // descripteur 1×1
    2, 2, 0x44, 0x01, 0, // code LZW minimal + sous-bloc + terminateur
  ];
  return new Uint8Array([
    ...ascii("GIF89a"),
    1, 0, 1, 0, 0x80, 0, 0, // 1×1, table globale de 2 couleurs
    0, 0, 0, 255, 255, 255,
    0x21, 0xff, 11, ...ascii("NETSCAPE2.0"), 3, 1, 0, 0, 0, // boucle infinie
    ...image(20), ...image(50),
    0x3b,
  ]);
}

test("analyse GIF : images, délais, boucle", () => {
  const gif = gifMinimal();
  assert.equal(detecterFormat(gif), "gif");
  const analyse = analyserGif(gif);
  assert.deepEqual([analyse.largeur, analyse.hauteur], [1, 1]);
  assert.equal(analyse.nombreImages, 2);
  assert.deepEqual(analyse.images.map((i) => i.delaiMs), [200, 500]);
  assert.equal(analyse.dureeMs, 700);
  assert.equal(analyse.repetitions, 0);
  assert.throws(() => analyserGif(new Uint8Array([1, 2, 3])), /pas un GIF/);
});

test("APNG : encodage valide (zlib vérifié) et relecture", () => {
  const rouge = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
  const bleu = new Uint8ClampedArray([0, 0, 255, 255, 255, 255, 0, 255]);
  const apng = encoderAPNG([{ data: rouge, delaiMs: 200 }, { data: bleu, delaiMs: 300 }], 2, 1);
  assert.equal(detecterFormat(apng), "png");

  const analyse = analyserAPNG(apng);
  assert.equal(analyse.anime, true);
  assert.equal(analyse.nombreImages, 2);
  assert.deepEqual(analyse.images.map((i) => i.delaiMs), [200, 300]);
  assert.equal(analyse.dureeMs, 500);
  assert.deepEqual(analyse.chunks.map((c) => c.type),
    ["IHDR", "acTL", "fcTL", "IDAT", "fcTL", "fdAT", "IEND"]);

  // Le flux IDAT doit se décompresser en lignes filtrées valides.
  let pos = 8, idat = null;
  while (pos + 12 <= apng.length) {
    const longueur = new DataView(apng.buffer, apng.byteOffset).getUint32(pos);
    const type = String.fromCharCode(...apng.subarray(pos + 4, pos + 8));
    if (type === "IDAT") idat = apng.subarray(pos + 8, pos + 8 + longueur);
    pos += 12 + longueur;
  }
  const brut = inflateSync(idat);
  assert.deepEqual([...brut], [0, 255, 0, 0, 255, 0, 255, 0, 255]); // filtre 0 + 2 pixels

  const pngFixe = encoderPNG(rouge, 2, 1);
  assert.equal(analyserAPNG(pngFixe).anime, false);
});

test("WebP animé : détection et délais", () => {
  const chunkWebp = (type, donnees) => {
    const sortie = new Uint8Array(8 + donnees.length + (donnees.length % 2));
    sortie.set(new TextEncoder().encode(type));
    new DataView(sortie.buffer).setUint32(4, donnees.length, true);
    sortie.set(donnees, 8);
    return sortie;
  };
  const vp8x = chunkWebp("VP8X", new Uint8Array([0x02, 0, 0, 0, 99, 0, 0, 49, 0, 0]));
  const anim = chunkWebp("ANIM", new Uint8Array([0, 0, 0, 0, 0, 0]));
  const anmf = (delai) => chunkWebp("ANMF", new Uint8Array([
    0, 0, 0, 0, 0, 0, 99, 0, 0, 49, 0, 0, delai & 0xff, delai >> 8, 0, 0,
  ]));
  const morceaux = [vp8x, anim, anmf(120), anmf(80)];
  const corps = morceaux.reduce((s, m) => s + m.length, 0);
  const webp = new Uint8Array(12 + corps);
  webp.set(new TextEncoder().encode("RIFF"));
  new DataView(webp.buffer).setUint32(4, 4 + corps, true);
  webp.set(new TextEncoder().encode("WEBP"), 8);
  let curseur = 12;
  for (const m of morceaux) { webp.set(m, curseur); curseur += m.length; }

  const analyse = analyserWebPAnime(webp);
  assert.equal(analyse.anime, true);
  assert.deepEqual([analyse.largeur, analyse.hauteur], [100, 50]);
  assert.deepEqual(analyse.images.map((i) => i.delaiMs), [120, 80]);
  assert.equal(analyse.dureeMs, 200);
});

// ------------------------------------------------------------------ utilitaires

test("base64, texte UTF-8 et data URL", () => {
  const octets = new Uint8Array([0, 1, 2, 250, 255, 128]);
  assert.deepEqual([...base64VersOctets(octetsVersBase64(octets))], [...octets]);
  assert.equal(octetsVersBase64(new TextEncoder().encode("Man")), "TWFu");
  assert.equal(base64VersTexte(texteVersBase64("héllo ✓")), "héllo ✓");
  const url = octetsVersDataUrl(octets, "image/png");
  assert.ok(url.startsWith("data:image/png;base64,"));
  const relu = dataUrlVersOctets(url);
  assert.equal(relu.mime, "image/png");
  assert.deepEqual([...relu.octets], [...octets]);
  assert.equal(dataUrlVersOctets("pas une url"), null);
});

test("ASCII art", () => {
  const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
  assert.equal(asciiArt(data, 2, 1, { colonnes: 2 }), "@ ");
  assert.equal(asciiArt(data, 2, 1, { colonnes: 2, inverser: true }), " @");
  const degrade = genererTexture({ type: "degrade", largeur: 16, hauteur: 16 });
  const art = asciiArt(degrade.data, 16, 16, { colonnes: 8 });
  assert.equal(art.split("\n").length, 4);
  assert.ok(art.split("\n").every((ligne) => ligne.length === 8));
});

test("stéganographie LSB : aller-retour, capacité, absence", () => {
  const fond = new Uint8ClampedArray(20 * 20 * 4).fill(200);
  assert.equal(capaciteStego(20, 20), 142);
  const cache = cacherTexteLSB(fond, 20, 20, "rendez-vous à Lyoko ✓");
  assert.equal(extraireTexteLSB(cache, 20, 20), "rendez-vous à Lyoko ✓");
  assert.equal(extraireTexteLSB(fond, 20, 20), null);
  assert.deepEqual([...fond].slice(0, 8), Array(8).fill(200), "entrée non mutée");
  assert.throws(() => cacherTexteLSB(fond, 20, 20, "x".repeat(200)), /trop long/);
  // Différence visuelle maximale : 1 par canal.
  const comparaison = comparerPixels(fond, cache, 20, 20);
  assert.ok(comparaison.differenceMax <= 1);
});

test("Code 39 : structure, somme de contrôle, caractères refusés", () => {
  const code = matriceCode39("CODE39", { sommeControle: true, silence: 0 });
  assert.equal(code.sommeControle, "W"); // modulo 43 de CODE39
  assert.equal(code.texte, "CODE39W");
  assert.equal(code.modules[0], true, "commence par une barre (astérisque)");
  // 9 caractères (astérisques inclus) × 12 modules + 8 espaces inter-caractères.
  assert.equal(code.largeurModules, 9 * 13 - 1); // 8 caractères + astérisques… voir ci-dessous
  assert.throws(() => matriceCode39("héllo"), /non pris en charge/);
  const rendu = rendreCodeBarresPixels(code.modules, { echelle: 2, hauteur: 10 });
  assert.equal(rendu.largeur, code.largeurModules * 2);
  assert.equal(rendu.data[3], 255);
});

test("EAN-13 : exemple connu, contrôle calculé et vérifié", () => {
  const ean = matriceEAN13("400638133393", { silence: 0 });
  assert.equal(ean.code, "4006381333931"); // exemple classique, contrôle = 1
  assert.equal(ean.chiffreControle, "1");
  assert.equal(ean.modules.length, 95);
  assert.deepEqual(ean.modules.slice(0, 3), [true, false, true]); // garde de début
  assert.deepEqual(ean.modules.slice(-3), [true, false, true]); // garde de fin
  assert.deepEqual(ean.modules.slice(45, 50), [false, true, false, true, false]); // garde centrale
  assert.throws(() => matriceEAN13("4006381333932"), /contrôle invalide/);
  assert.throws(() => matriceEAN13("123"), /12 ou 13 chiffres/);
});

// ------------------------------------------------------------------ génération et export

test("Perlin déterministe et borné, bruit coloré", () => {
  const perlin = creerPerlin(7);
  assert.equal(perlin(1.5, 2.5), creerPerlin(7)(1.5, 2.5));
  assert.notEqual(perlin(1.5, 2.5), creerPerlin(8)(1.5, 2.5));
  for (let x = 0; x < 10; x++) for (let y = 0; y < 10; y++) {
    assert.ok(Math.abs(perlin(x / 3, y / 3)) <= 1.2);
  }
  const bruit1 = genererBruit({ largeur: 24, hauteur: 24, graine: 3 });
  const bruit2 = genererBruit({ largeur: 24, hauteur: 24, graine: 3 });
  assert.deepEqual([...bruit1.data], [...bruit2.data]);
  const valeurs = new Set([...bruit1.data].filter((_, i) => i % 4 === 0));
  assert.ok(valeurs.size > 8, "texture variée, pas un aplat");
});

test("Mandelbrot : intérieur noir, extérieur coloré", () => {
  const fractale = genererFractaleMandelbrot({ largeur: 32, hauteur: 32, iterations: 50 });
  assert.deepEqual(pixel(fractale.data, 32, 16, 16), [0, 0, 0, 255]); // centre dans l'ensemble
  assert.notDeepEqual(pixel(fractale.data, 32, 0, 0), [0, 0, 0, 255]); // coin extérieur
});

test("textures procédurales", () => {
  const damier = genererTexture({ type: "damier", largeur: 4, hauteur: 4, taille: 2 });
  assert.equal(pixel(damier.data, 4, 0, 0)[0], 0);
  assert.equal(pixel(damier.data, 4, 2, 0)[0], 255);
  assert.equal(pixel(damier.data, 4, 2, 2)[0], 0);
  const degrade = genererTexture({ type: "degrade", largeur: 16, hauteur: 2 });
  assert.ok(pixel(degrade.data, 16, 15, 0)[0] > pixel(degrade.data, 16, 0, 0)[0]);
  const bruit1 = genererTexture({ type: "bruit", largeur: 8, hauteur: 8, graine: 5 });
  const bruit2 = genererTexture({ type: "bruit", largeur: 8, hauteur: 8, graine: 5 });
  assert.deepEqual([...bruit1.data], [...bruit2.data]);
  assert.throws(() => genererTexture({ type: "inconnue" }), /Texture inconnue/);
});

test("profils d'export", () => {
  assert.ok(PROFILS_EXPORT.length >= 10);
  const web = appliquerProfilExport(4000, 2000, "web-jpeg");
  assert.deepEqual([web.largeur, web.hauteur], [1920, 960]);
  assert.equal(web.mime, "image/jpeg");
  assert.equal(web.disponibilite, "navigateur"); // encodage Canvas, dit honnêtement
  const petit = appliquerProfilExport(800, 600, "web-jpeg");
  assert.deepEqual([petit.largeur, petit.hauteur], [800, 600], "jamais d'agrandissement");
  const story = appliquerProfilExport(800, 600, "story");
  assert.deepEqual([story.largeur, story.hauteur, story.recadrer], [1080, 1920, true]);
  assert.equal(appliquerProfilExport(10, 10, "animation-apng").disponibilite, "disponible");
  assert.throws(() => appliquerProfilExport(10, 10, "inexistant"), /inconnu/);
});
