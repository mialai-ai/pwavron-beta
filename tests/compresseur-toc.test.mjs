import assert from "node:assert/strict";
import test from "node:test";
import { extraireTitresMarkdown } from "../packages/editeur/table-matieres.js";
import {
  PREREGLAGES_COMPRESSION, debitPourPoidsCible, dimensionsCompression,
  estimerTailleVideo,
} from "../packages/editeur-media/compression-video.js";

test("table des matières : ATX, Setext, code ignoré, liens nettoyés", () => {
  const md = [
    "# Titre **principal**",
    "",
    "## [Section](https://exemple.fr) une",
    "```",
    "# Pas un titre",
    "```",
    "Sous-titre",
    "----------",
    "### Détail `code`",
    "####### Trop profond",
  ].join("\n");
  assert.deepEqual(extraireTitresMarkdown(md), [
    { niveau: 1, texte: "Titre principal", ligne: 0 },
    { niveau: 2, texte: "Section une", ligne: 2 },
    { niveau: 2, texte: "Sous-titre", ligne: 6 },
    { niveau: 3, texte: "Détail code", ligne: 8 },
  ]);
  assert.deepEqual(extraireTitresMarkdown(""), []);
  assert.deepEqual(extraireTitresMarkdown("texte\n---\n"), [
    { niveau: 2, texte: "texte", ligne: 0 },
  ]);
});

test("compresseur vidéo : préréglages, débit cible, estimation, dimensions", () => {
  assert.equal(PREREGLAGES_COMPRESSION.leger.hauteurMax, 480);
  assert.equal(PREREGLAGES_COMPRESSION.equilibre.debitVideo, 2500);
  // 8 Mo en 60 s, audio 96 kb/s : débit vidéo proche de 1000 kb/s.
  const debit = debitPourPoidsCible(
    { dureeSecondes: 60, poidsCibleMo: 8, debitAudio: 96 });
  assert.ok(debit > 900 && debit < 1100, `débit ${debit}`);
  const estimation = estimerTailleVideo(
    { dureeSecondes: 60, debitVideo: debit, debitAudio: 96 });
  assert.ok(Math.abs(estimation - 8 * 1024 * 1024) < 0.05 * 8 * 1024 * 1024,
    `estimation ${estimation}`);
  assert.equal(debitPourPoidsCible({ dureeSecondes: 0, poidsCibleMo: 8 }), 0);
  assert.deepEqual(
    dimensionsCompression({ largeur: 1920, hauteur: 1080, hauteurMax: 720 }),
    { largeur: 1280, hauteur: 720 });
  assert.deepEqual(
    dimensionsCompression({ largeur: 641, hauteur: 361, hauteurMax: 720 }),
    { largeur: 640, hauteur: 360 }, "jamais d'agrandissement, côtés pairs");
  assert.deepEqual(
    dimensionsCompression({ largeur: 1080, hauteur: 1920, hauteurMax: 720 }),
    { largeur: 404, hauteur: 720 }, "portrait conservé");
});
