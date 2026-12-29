import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { FORMATS, MODULES, formatDe, nomSortie, sortiesPour }
  from "../packages/convertisseur/catalogue.js";
import * as C from "../packages/convertisseur/conversions.js";
import * as donnees from "../packages/convertisseur/vendor/donnees-1.0.0.js";
import * as magick from "../packages/convertisseur/vendor/magick-0.0.47.js";

const encodeur = new TextEncoder();
const decodeur = new TextDecoder();

test("catalogue : familles, modules et sorties cohérents", () => {
  const familles = new Set(FORMATS.map((f) => f.famille));
  for (const famille of ["Images", "Audio", "Vidéo", "Documents", "Données", "Archives", "Texte"]) {
    assert.ok(familles.has(famille), famille);
  }
  for (const format of FORMATS) {
    for (const sortie of format.sorties) {
      assert.ok(MODULES[sortie.module], `${format.ext} → ${sortie.ext}`);
      if (sortie.module !== "base") assert.ok(MODULES[sortie.module].poidsOctets > 0);
    }
  }
  assert.ok(sortiesPour("photo.webp").some((s) => s.ext === "png"));
  assert.ok(sortiesPour("voix.opus").some((s) => s.ext === "mp3"));
  assert.ok(sortiesPour("rapport.docx").some((s) => s.ext === "pdf"));
  assert.ok(sortiesPour("tableur.ods").some((s) => s.ext === "xlsx"));
  assert.equal(formatDe("archive.tar.gz").ext, "tar.gz");
  assert.equal(nomSortie("photo.webp", "png"), "photo.png");
});

test("données : JSON, CSV, YAML, XML aller-retour", async () => {
  const csv = await C.convertirDonnees('[{"nom":"Ada","age":36},{"nom":"Bo","age":4}]',
    "json", "csv", donnees);
  assert.match(csv, /nom,age/);
  assert.match(csv, /Ada,36/);
  const json = await C.convertirDonnees(csv, "csv", "json", donnees);
  assert.equal(JSON.parse(json)[0].nom, "Ada");
  const yaml = await C.convertirDonnees(json, "json", "yaml", donnees);
  assert.match(yaml, /nom: Ada/);
  const xml = await C.convertirDonnees('{"racine":{"@id":"1","titre":"Salut"}}',
    "json", "xml", donnees);
  assert.match(xml, /<racine id="1">/);
  const retour = JSON.parse(await C.convertirDonnees(xml, "xml", "json", donnees));
  assert.equal(retour.racine.titre, "Salut");
  const tsv = await C.convertirDonnees("a\tb\n1\t2\n", "tsv", "csv", donnees);
  assert.match(tsv, /a,b/);
});

test("archives : ZIP, TAR, GZIP et chemins refusés", () => {
  const entrees = [
    { nom: "dossier/a.txt", donnees: encodeur.encode("salut") },
    { nom: "b.txt", donnees: encodeur.encode("monde") },
  ];
  const zip = C.ecrireZip(entrees, donnees.fflate);
  assert.deepEqual(C.lireZip(zip, donnees.fflate).map((e) => e.nom),
    ["dossier/a.txt", "b.txt"]);
  const tar = C.ecrireTar(entrees);
  assert.equal(decodeur.decode(C.lireTar(tar)[0].donnees), "salut");
  const gz = donnees.fflate.gzipSync(tar);
  assert.equal(C.lireTar(donnees.fflate.gunzipSync(gz)).length, 2);
  const stocke = C.ecrireZipStocke(entrees);
  assert.equal(C.lireZip(stocke, donnees.fflate).length, 2);
  assert.throws(() => C.validerCheminArchive("../evil.txt"));
  assert.throws(() => C.validerCheminArchive("/etc/passwd"));
});

test("documents : DOCX, ODT, XLSX, ODS, EPUB créés et relus", () => {
  const docx = C.creerDocx("Titre\n\nBonjour le monde.", donnees.fflate);
  assert.match(C.extraireTexteBureautique(docx, "docx", donnees.fflate), /Bonjour le monde/);
  const odt = C.creerOdt("Bonjour LibreOffice.", donnees.fflate);
  assert.match(C.extraireTexteBureautique(odt, "odt", donnees.fflate), /Bonjour LibreOffice/);
  const lignes = [["nom", "age"], ["Ada", "36"]];
  assert.deepEqual(C.extraireTableur(C.creerXlsx(lignes, donnees.fflate), "xlsx", donnees.fflate), lignes);
  assert.deepEqual(C.extraireTableur(C.creerOds(lignes, donnees.fflate), "ods", donnees.fflate), lignes);
  const epub = C.creerEpub("Chapitre un.", "Mon livre", donnees.fflate);
  assert.match(C.extraireTexteBureautique(epub, "epub", donnees.fflate), /Chapitre un/);
  assert.match(C.texteVersRtf("café"), /caf\\u233/);
  assert.match(C.rtfVersTexte(C.texteVersRtf("café")), /café/);
  assert.match(C.markdownVersHtmlSimple("# Titre\n\n- **gras**"), /<h1>Titre<\/h1>/);
  assert.match(C.htmlVersMarkdown("<h1>Titre</h1><p>texte</p>"), /# Titre/);
});

test("images avancées : WebP vers PNG, AVIF et TIFF via ImageMagick", async () => {
  const wasm = await readFile(new URL(
    "../packages/convertisseur/vendor/magick-0.0.47.wasm", import.meta.url));
  await magick.initializeImageMagick(new Uint8Array(wasm));
  // PNG 2x2 rouge construit par le moteur lui-même.
  const pngRouge = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGM8ISfHAANMDEgANwcANHYBDK9qubUAAAAASUVORK5CYII=",
    "base64");
  const png = magick.ImageMagick.read(new Uint8Array(pngRouge), (image) =>
    image.write(magick.MagickFormat.WebP, (d) => d.slice()));
  assert.equal(decodeur.decode(png.slice(0, 4)), "RIFF");
  for (const [format, signature] of [["Png", [0x89, 0x50]], ["Tiff", [0x49, 0x49]]]) {
    const sortie = magick.ImageMagick.read(png, (image) =>
      image.write(magick.MagickFormat[format], (d) => d.slice()));
    assert.deepEqual([...sortie.slice(0, 2)], signature);
  }
  const avif = magick.ImageMagick.read(png, (image) =>
    image.write(magick.MagickFormat.Avif, (d) => d.slice()));
  assert.equal(decodeur.decode(avif.slice(4, 8)), "ftyp");
});

test("GIF animé et ZIP stocké valides", () => {
  const frame = new Uint8ClampedArray(4 * 4 * 4).fill(180);
  const gif = C.encoderGif([frame, frame], 4, 4);
  assert.equal(decodeur.decode(gif.slice(0, 6)), "GIF89a");
  assert.equal(gif[gif.length - 1], 0x3b);
});
