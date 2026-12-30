import assert from "node:assert/strict";
import test from "node:test";
import {
  analyserExif, analyserLrc, analyserMetadonneesAudio, balayerBibliotheque,
  filtrerMedias, formaterDuree, grouperMedias, indexSuivant, ligneParolesA,
  melangerFile, srtVersVtt, trierMedias, typeMedia,
} from "../packages/media/index.js";

function id3() {
  const cadre = (id, texte) => {
    const corps = new Uint8Array([3, ...new TextEncoder().encode(texte)]);
    const entete = new Uint8Array(10);
    entete.set(new TextEncoder().encode(id));
    entete[7] = corps.length;
    return [...entete, ...corps];
  };
  const cadres = [
    ...cadre("TIT2", "Chanson test"), ...cadre("TPE1", "Artiste test"),
    ...cadre("TALB", "Album test"), ...cadre("TRCK", "3/9"),
  ];
  const taille = cadres.length;
  return new Uint8Array([
    0x49, 0x44, 0x33, 3, 0, 0,
    (taille >> 21) & 0x7f, (taille >> 14) & 0x7f, (taille >> 7) & 0x7f, taille & 0x7f,
    ...cadres, 0xff, 0xfb,
  ]);
}

function flac() {
  const commentaires = ["TITLE=Titre FLAC", "ARTIST=Artiste FLAC", "ALBUM=Album FLAC"];
  const corps = [];
  const le32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
  corps.push(...le32(0), ...le32(commentaires.length));
  for (const c of commentaires) {
    const octets = new TextEncoder().encode(c);
    corps.push(...le32(octets.length), ...octets);
  }
  return new Uint8Array([
    ...new TextEncoder().encode("fLaC"),
    0x84, (corps.length >> 16) & 255, (corps.length >> 8) & 255, corps.length & 255,
    ...corps,
  ]);
}

function jpegExif() {
  // TIFF petit-bout minimal : marque, modèle, orientation, date.
  const chaines = [];
  const entrees = [];
  let decalageChaines = 8 + 2 + 4 * 12 + 4;
  const ajouterChaine = (tag, texte) => {
    const octets = [...new TextEncoder().encode(texte), 0];
    entrees.push({ tag, type: 2, compte: octets.length, valeur: decalageChaines });
    chaines.push(...octets);
    decalageChaines += octets.length;
  };
  ajouterChaine(0x010f, "Pwavron");
  ajouterChaine(0x0110, "Téléphone test");
  entrees.push({ tag: 0x0112, type: 3, compte: 1, valeur: 6 });
  ajouterChaine(0x0132, "2026:12:30 08:40:00");
  const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0, entrees.length, 0];
  for (const e of entrees) {
    tiff.push(e.tag & 255, e.tag >> 8, e.type & 255, e.type >> 8,
      e.compte & 255, (e.compte >> 8) & 255, 0, 0,
      e.valeur & 255, (e.valeur >> 8) & 255, 0, 0);
  }
  tiff.push(0, 0, 0, 0, ...chaines);
  const app1 = [...new TextEncoder().encode("Exif\0\0"), ...tiff];
  const longueur = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, longueur >> 8, longueur & 255, ...app1, 0xff, 0xd9]);
}

test("média : classification, durée, paroles et sous-titres", () => {
  assert.equal(typeMedia("photo.HEIC"), "photo");
  assert.equal(typeMedia("chanson.opus"), "audio");
  assert.equal(typeMedia("film.mkv"), "video");
  assert.equal(typeMedia("sauvegarde.7z"), "archive");
  assert.equal(formaterDuree(3661), "1:01:01");
  const lignes = analyserLrc("[offset:+500]\n[00:01.00]Bonjour\n[00:03.50]Monde");
  assert.equal(lignes[0].temps, 1.5);
  assert.equal(ligneParolesA(lignes, 3.9), 0);
  assert.equal(ligneParolesA(lignes, 4.1), 1);
  assert.match(srtVersVtt("1\n00:00:01,000 --> 00:00:02,000\nSalut"), /^WEBVTT\n\n1\n00:00:01\.000/);
});

test("média : métadonnées ID3, FLAC et EXIF lues localement", () => {
  const mp3 = analyserMetadonneesAudio(id3(), "chanson.mp3");
  assert.equal(mp3.titre, "Chanson test");
  assert.equal(mp3.artiste, "Artiste test");
  assert.equal(mp3.album, "Album test");
  assert.equal(mp3.piste, 3);
  const fl = analyserMetadonneesAudio(flac(), "chanson.flac");
  assert.equal(fl.titre, "Titre FLAC");
  assert.equal(fl.artiste, "Artiste FLAC");
  const exif = analyserExif(jpegExif());
  assert.equal(exif.marque, "Pwavron");
  assert.equal(exif.modele, "Téléphone test");
  assert.equal(exif.orientation, 6);
  assert.equal(exif.date, "2026:12:30 08:40:00");
});

test("média : balayage borné, compagnons, groupes, tri et file", async () => {
  const fichier = (nom, segments) => ({
    nom, kind: "file", segments, taille: 10, modifieLe: segments.length,
  });
  const dossier = (nom, segments, enfants) => ({
    nom, kind: "directory", segments,
    async lister() { return enfants; },
    async sousDossier(n) { return enfants.find((e) => e.nom === n); },
  });
  const album = dossier("Album", ["Album"], [
    fichier("a.mp3", ["Album", "a.mp3"]),
    fichier("a.lrc", ["Album", "a.lrc"]),
    fichier("photo.png", ["Album", "photo.png"]),
  ]);
  const racine = dossier("Racine", [], [
    album,
    fichier("film.mkv", ["film.mkv"]),
    fichier("film.srt", ["film.srt"]),
    fichier("archive.zip", ["archive.zip"]),
    fichier("notes.txt", ["notes.txt"]),
  ]);
  const { medias, tronque } = await balayerBibliotheque(racine);
  assert.equal(tronque, false);
  assert.equal(medias.length, 4);
  assert.equal(medias.find((m) => m.nom === "a.mp3").parolesCompagnon.nom, "a.lrc");
  assert.equal(medias.find((m) => m.nom === "film.mkv").sousTitres.nom, "film.srt");
  assert.equal(filtrerMedias(medias, { type: "audio" }).length, 1);
  assert.equal(grouperMedias(medias, "dossier")[0].nom, "Album");
  assert.equal(trierMedias(medias, "nom")[0].nom, "a.mp3");
  const file = ["a", "b", "c"];
  assert.equal(indexSuivant(file, 2, { repetition: "toutes" }), 0);
  assert.equal(indexSuivant(file, 2), -1);
  assert.deepEqual(melangerFile(file, 0, () => 0), [0, 2, 1]);
});
