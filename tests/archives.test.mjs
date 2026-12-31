import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import * as A from "../packages/archives/index.js";
import * as zip from "../packages/archives/vendor/zip-2.31.0.js";
import SevenZip from "../packages/archives/vendor/7zz-1.2.0.js";

// Moteurs injectés directement depuis le vendor épinglé, comme le fera
// l'application après téléchargement du module optionnel.
const moteurs = { zip, sevenZip: SevenZip };
const encodeur = new TextEncoder();
const decodeur = new TextDecoder();

const ENTREES = [
  { chemin: "dossier été/fichier é.txt", donnees: encodeur.encode("bonjour é") },
  { chemin: "racine.txt", donnees: encodeur.encode("salut") },
  { chemin: "vide", dossier: true },
];

function texte(entrees, chemin) {
  const entree = entrees.find((e) => e.chemin === chemin);
  assert.ok(entree, `entrée absente : ${chemin}`);
  return decodeur.decode(entree.donnees);
}

async function rejetteCode(promesse, code) {
  await assert.rejects(promesse, (erreur) => {
    assert.equal(erreur.code, code, erreur.message);
    return true;
  });
}

test("module inclus par défaut : constantes, poids et empreintes du vendor exacts", async () => {
  const module = A.MODULE_ARCHIVES;
  assert.equal(module.optionnel, false);
  assert.equal(module.parDefaut, true);
  assert.match(module.licence, /BSD-3-Clause/);
  assert.match(module.licence, /LGPL-2\.1-or-later/);
  assert.match(module.licence, /unRAR/);
  assert.equal(module.cache, A.CACHE_ARCHIVES);
  let total = 0;
  for (const fichier of module.fichiers) {
    assert.equal(
      fichier.cheminDepuisApps,
      `../../packages/archives/vendor/${fichier.nom}`);
    const octets = await readFile(new URL(`../${fichier.chemin}`, import.meta.url));
    assert.equal(octets.length, fichier.taille, fichier.nom);
    assert.equal(
      createHash("sha256").update(octets).digest("hex"),
      fichier.sha256, fichier.nom);
    total += fichier.taille;
  }
  assert.equal(total, module.poidsOctets);
  assert.deepEqual(module.formatsEcriture, ["zip", "7z", "tar", "tar.gz", "gz"]);
  assert.ok(module.formatsLecture.includes("rar"));
});

test("détection de format par signature puis extension", async () => {
  const zipOctets = await A.creerArchive(ENTREES, "zip", { moteurs });
  assert.equal(A.detecterFormat(zipOctets, "x.bin"), "zip");
  const septOctets = await A.creerArchive(ENTREES, "7z", { moteurs });
  assert.equal(A.detecterFormat(septOctets, "x.bin"), "7z");
  const tarOctets = await A.creerArchive(ENTREES, "tar", { moteurs });
  assert.equal(A.detecterFormat(tarOctets, "x.bin"), "tar");
  const targz = await A.creerArchive(ENTREES, "tar.gz", { moteurs });
  assert.equal(A.detecterFormat(targz, "x.tar.gz"), "tar.gz");
  assert.equal(A.detecterFormat(targz, "x.tgz"), "tar.gz");
  assert.equal(A.detecterFormat(targz, "x.gz"), "gz");
  assert.equal(
    A.detecterFormat(encodeur.encode("Rar!\x1a\x07\x01\x00"), "x.bin"), "rar");
  assert.equal(A.detecterFormat(encodeur.encode("rien"), "x.bin"), null);
  await rejetteCode(A.listerArchive(encodeur.encode("rien"), "x.bin", { moteurs }),
    "FORMAT");
});

test("validation des chemins : traversée, absolu, lecteur, NUL refusés", () => {
  assert.equal(A.validerCheminArchive("a/b.txt"), "a/b.txt");
  assert.equal(A.validerCheminArchive("./a/b.txt"), "a/b.txt");
  assert.equal(A.validerCheminArchive("dossier/"), "dossier");
  for (const mauvais of [
    "../evil.txt", "a/../../evil.txt", "/etc/passwd", "C:\\Windows\\evil",
    "C:/evil", "a\0b", "a//b", "a/../b", "fichier. ", "dossier./fichier",
  ]) {
    assert.throws(() => A.validerCheminArchive(mauvais),
      (erreur) => erreur.code === "CHEMIN", mauvais);
  }
});

test("ZIP sans mot de passe : création, liste, extraction", async () => {
  const octets = await A.creerArchive(ENTREES, "zip", { moteurs });
  const liste = await A.listerArchive(octets, "test.zip", { moteurs });
  assert.equal(liste.format, "zip");
  assert.equal(liste.protege, false);
  assert.equal(liste.entrees.length, 3);
  const dossier = liste.entrees.find((e) => e.chemin === "vide");
  assert.equal(dossier.dossier, true);
  assert.equal(dossier.nom, "vide");
  const extraite = await A.extraireArchive(octets, "test.zip", { moteurs });
  assert.equal(texte(extraite.entrees, "dossier été/fichier é.txt"), "bonjour é");
  assert.equal(texte(extraite.entrees, "racine.txt"), "salut");
});

test("ZIP AES-256 : protégé, mauvais mot de passe refusé, bon accepté", async () => {
  const octets = await A.creerArchive(ENTREES, "zip",
    { moteurs, motDePasse: "secret zip" });
  const liste = await A.listerArchive(octets, "test.zip", { moteurs });
  assert.equal(liste.protege, true);
  assert.ok(liste.entrees.filter((e) => !e.dossier).every((e) => e.chiffre));
  await rejetteCode(A.extraireArchive(octets, "test.zip", { moteurs }),
    "MOT_DE_PASSE_REQUIS");
  await assert.rejects(
    A.extraireArchive(octets, "test.zip", { moteurs, motDePasse: "mauvais" }),
    (erreur) => erreur.code === "MOT_DE_PASSE" &&
      !erreur.message.includes("mauvais"));
  const extraite = await A.extraireArchive(octets, "test.zip",
    { moteurs, motDePasse: "secret zip" });
  assert.equal(texte(extraite.entrees, "racine.txt"), "salut");
});

test("7z sans mot de passe : création, liste, extraction, dossier vide", async () => {
  const octets = await A.creerArchive(ENTREES, "7z", { moteurs });
  const liste = await A.listerArchive(octets, "test.7z", { moteurs });
  assert.equal(liste.format, "7z");
  assert.equal(liste.protege, false);
  assert.ok(liste.entrees.some((e) => e.chemin === "vide" && e.dossier));
  const extraite = await A.extraireArchive(octets, "test.7z", { moteurs });
  assert.equal(texte(extraite.entrees, "dossier été/fichier é.txt"), "bonjour é");
  assert.equal(texte(extraite.entrees, "racine.txt"), "salut");
});

test("7z mot de passe sans en-têtes chiffrés : liste visible, contenu protégé", async () => {
  const octets = await A.creerArchive(ENTREES, "7z",
    { moteurs, motDePasse: "secret 7z" });
  const liste = await A.listerArchive(octets, "test.7z", { moteurs });
  assert.equal(liste.protege, true);
  assert.ok(liste.entrees.some((e) => e.chemin === "racine.txt" && e.chiffre));
  await rejetteCode(
    A.extraireArchive(octets, "test.7z", { moteurs, motDePasse: "mauvais" }),
    "MOT_DE_PASSE");
  const extraite = await A.extraireArchive(octets, "test.7z",
    { moteurs, motDePasse: "secret 7z" });
  assert.equal(texte(extraite.entrees, "racine.txt"), "salut");
});

test("7z en-têtes chiffrés : mot de passe exigé même pour lister", async () => {
  const octets = await A.creerArchive(ENTREES, "7z",
    { moteurs, motDePasse: "secret entetes", chiffrerEnTetes: true });
  await rejetteCode(A.listerArchive(octets, "test.7z", { moteurs }),
    "MOT_DE_PASSE_REQUIS");
  await rejetteCode(
    A.listerArchive(octets, "test.7z", { moteurs, motDePasse: "mauvais" }),
    "MOT_DE_PASSE");
  const liste = await A.listerArchive(octets, "test.7z",
    { moteurs, motDePasse: "secret entetes" });
  assert.equal(liste.protege, true);
  const extraite = await A.extraireArchive(octets, "test.7z",
    { moteurs, motDePasse: "secret entetes" });
  assert.equal(texte(extraite.entrees, "dossier été/fichier é.txt"), "bonjour é");
});

test("TAR, TAR.GZ et GZIP : aller-retour, chemin long, erreurs explicites", async () => {
  const cheminLong = `${"dossier-tres-long/".repeat(8)}fichier.txt`;
  const entrees = [...ENTREES,
    { chemin: cheminLong, donnees: encodeur.encode("loin") }];
  for (const [format, nom] of [["tar", "test.tar"], ["tar.gz", "test.tar.gz"]]) {
    const octets = await A.creerArchive(entrees, format, { moteurs });
    const extraite = await A.extraireArchive(octets, nom, { moteurs });
    assert.equal(extraite.format, format);
    assert.equal(texte(extraite.entrees, cheminLong), "loin");
    assert.equal(texte(extraite.entrees, "racine.txt"), "salut");
    assert.ok(extraite.entrees.some((e) => e.chemin === "vide" && e.dossier));
  }
  const gz = await A.creerArchive(
    [{ chemin: "notes.txt", donnees: encodeur.encode("une note") }],
    "gz", { moteurs });
  const listeGz = await A.listerArchive(gz, "notes.txt.gz", { moteurs });
  assert.equal(listeGz.format, "gz");
  assert.deepEqual(listeGz.entrees.map((e) => [e.chemin, e.taille]),
    [["notes.txt", 8]]);
  const extraitGz = await A.extraireArchive(gz, "notes.txt.gz", { moteurs });
  assert.equal(texte(extraitGz.entrees, "notes.txt"), "une note");

  await rejetteCode(A.creerArchive(ENTREES, "gz", { moteurs }), "FORMAT");
  await rejetteCode(
    A.creerArchive(ENTREES, "tar", { moteurs, motDePasse: "x" }),
    "NON_SUPPORTE");
  await rejetteCode(
    A.creerArchive(ENTREES, "tar.gz", { moteurs, motDePasse: "x" }),
    "NON_SUPPORTE");
  await rejetteCode(
    A.creerArchive(ENTREES, "zip", { moteurs, motDePasse: "x", chiffrerEnTetes: true }),
    "NON_SUPPORTE");
  await rejetteCode(
    A.creerArchive(ENTREES, "7z", { moteurs, chiffrerEnTetes: true }),
    "MOT_DE_PASSE_REQUIS");
  await rejetteCode(A.creerArchive(ENTREES, "rar", { moteurs }), "NON_SUPPORTE");
  await rejetteCode(A.creerArchive([], "7z", { moteurs }), "FORMAT");
});

test("ajout à une archive existante : ZIP chiffré, 7z en-têtes, TAR.GZ", async () => {
  const zipOctets = await A.creerArchive(ENTREES, "zip",
    { moteurs, motDePasse: "secret" });
  const zipAugmente = await A.ajouterArchive(zipOctets, "test.zip",
    [{ chemin: "nouveau.txt", donnees: encodeur.encode("ajouté") }],
    { moteurs, motDePasse: "secret" });
  const zipRelu = await A.extraireArchive(zipAugmente, "test.zip",
    { moteurs, motDePasse: "secret" });
  assert.equal(zipRelu.protege, true);
  assert.equal(texte(zipRelu.entrees, "nouveau.txt"), "ajouté");
  assert.equal(texte(zipRelu.entrees, "racine.txt"), "salut");
  await rejetteCode(A.ajouterArchive(zipAugmente, "test.zip",
    [{ chemin: "nouveau.txt", donnees: encodeur.encode("double") }],
    { moteurs, motDePasse: "secret" }), "DOUBLON");
  const zipRemplace = await A.ajouterArchive(zipAugmente, "test.zip",
    [{ chemin: "nouveau.txt", donnees: encodeur.encode("remplacé") }],
    { moteurs, motDePasse: "secret", remplacer: true });
  assert.equal(texte(
    (await A.extraireArchive(zipRemplace, "test.zip",
      { moteurs, motDePasse: "secret" })).entrees, "nouveau.txt"), "remplacé");

  const septOctets = await A.creerArchive(ENTREES, "7z",
    { moteurs, motDePasse: "secret", chiffrerEnTetes: true });
  await rejetteCode(A.ajouterArchive(septOctets, "test.7z",
    [{ chemin: "nouveau.txt", donnees: encodeur.encode("ajouté") }],
    { moteurs }), "MOT_DE_PASSE_REQUIS");
  const septAugmente = await A.ajouterArchive(septOctets, "test.7z",
    [{ chemin: "nouveau.txt", donnees: encodeur.encode("ajouté") }],
    { moteurs, motDePasse: "secret", chiffrerEnTetes: true });
  const septRelu = await A.extraireArchive(septAugmente, "test.7z",
    { moteurs, motDePasse: "secret" });
  assert.equal(texte(septRelu.entrees, "nouveau.txt"), "ajouté");
  assert.equal(texte(septRelu.entrees, "racine.txt"), "salut");

  const targz = await A.creerArchive(ENTREES, "tar.gz", { moteurs });
  const targzAugmente = await A.ajouterArchive(targz, "test.tar.gz",
    [{ chemin: "nouveau.txt", donnees: encodeur.encode("ajouté") }], { moteurs });
  assert.equal(texte(
    (await A.extraireArchive(targzAugmente, "test.tar.gz", { moteurs })).entrees,
    "nouveau.txt"), "ajouté");
});

test("conversion : ZIP chiffré → 7z chiffré → TAR.GZ relu", async () => {
  const zipOctets = await A.creerArchive(ENTREES, "zip",
    { moteurs, motDePasse: "entree" });
  const septOctets = await A.convertirArchive(zipOctets, "test.zip", "7z",
    { moteurs, motDePasseEntree: "entree", motDePasseSortie: "sortie",
      chiffrerEnTetes: true });
  assert.equal(A.detecterFormat(septOctets, "test.7z"), "7z");
  await rejetteCode(A.listerArchive(septOctets, "test.7z", { moteurs }),
    "MOT_DE_PASSE_REQUIS");
  const targz = await A.convertirArchive(septOctets, "test.7z", "tar.gz",
    { moteurs, motDePasseEntree: "sortie" });
  const relu = await A.extraireArchive(targz, "test.tar.gz", { moteurs });
  assert.equal(relu.format, "tar.gz");
  assert.equal(relu.protege, false);
  assert.equal(texte(relu.entrees, "dossier été/fichier é.txt"), "bonjour é");
  assert.equal(texte(relu.entrees, "racine.txt"), "salut");
  assert.ok(relu.entrees.some((e) => e.chemin === "vide" && e.dossier));
});

test("conversion : 7z en-têtes chiffrés → ZIP, erreurs mot de passe", async () => {
  const septOctets = await A.creerArchive(ENTREES, "7z",
    { moteurs, motDePasse: "entree", chiffrerEnTetes: true });
  await rejetteCode(A.convertirArchive(septOctets, "test.7z", "zip",
    { moteurs, motDePasseEntree: "mauvais" }), "MOT_DE_PASSE");
  const zipOctets = await A.convertirArchive(septOctets, "test.7z", "zip",
    { moteurs, motDePasseEntree: "entree", motDePasseSortie: "sortie" });
  const relu = await A.extraireArchive(zipOctets, "test.zip",
    { moteurs, motDePasse: "sortie" });
  assert.equal(relu.protege, true);
  assert.equal(texte(relu.entrees, "racine.txt"), "salut");
  await rejetteCode(A.convertirArchive(zipOctets, "test.zip", "gz",
    { moteurs, motDePasseEntree: "sortie" }), "FORMAT");
  await rejetteCode(A.convertirArchive(zipOctets, "test.zip", "rar",
    { moteurs, motDePasseEntree: "sortie" }), "NON_SUPPORTE");
});

test("sécurité : chemin ../ dans une archive étrangère refusé", async () => {
  // Archive fabriquée directement avec zip.js, en contournant notre
  // validation à la création, comme une archive reçue d'ailleurs.
  zip.configure({ useWebWorkers: false });
  const ecrivain = new zip.ZipWriter(new zip.Uint8ArrayWriter());
  await ecrivain.add("../evil.txt", new zip.TextReader("evil"));
  await ecrivain.add("ok.txt", new zip.TextReader("ok"));
  const octets = await ecrivain.close();
  await rejetteCode(A.listerArchive(octets, "evil.zip", { moteurs }), "CHEMIN");
  await rejetteCode(A.extraireArchive(octets, "evil.zip", { moteurs }), "CHEMIN");
  await rejetteCode(A.creerArchive(
    [{ chemin: "../evil.txt", donnees: encodeur.encode("evil") }],
    "zip", { moteurs }), "CHEMIN");
});

test("sécurité : doublons refusés à la création et à la lecture", async () => {
  await rejetteCode(A.creerArchive([
    { chemin: "a.txt", donnees: encodeur.encode("1") },
    { chemin: "a.txt", donnees: encodeur.encode("2") },
  ], "zip", { moteurs }), "DOUBLON");
  await rejetteCode(A.creerArchive([
    { chemin: "a", donnees: encodeur.encode("1") },
    { chemin: "a/b.txt", donnees: encodeur.encode("2") },
  ], "zip", { moteurs }), "DOUBLON");

  // Archive étrangère avec doublon : deux TAR concaténés (le writer ZIP
  // de zip.js refuse lui-même les doublons, pas moyen de la fabriquer
  // ainsi ; un TAR reçu d'ailleurs peut en contenir).
  const tar1 = await A.creerArchive(
    [{ chemin: "a.txt", donnees: encodeur.encode("1") }], "tar", { moteurs });
  const tar2 = await A.creerArchive(
    [{ chemin: "a.txt", donnees: encodeur.encode("2") }], "tar", { moteurs });
  const octets = new Uint8Array(tar1.length - 1024 + tar2.length);
  octets.set(tar1.subarray(0, tar1.length - 1024), 0);
  octets.set(tar2, tar1.length - 1024);
  await rejetteCode(A.listerArchive(octets, "double.tar", { moteurs }), "DOUBLON");
});

test("limites : entrées, taille par entrée, taille totale, ratio", async () => {
  const octets = await A.creerArchive(ENTREES, "zip", { moteurs });
  await rejetteCode(A.listerArchive(octets, "test.zip",
    { moteurs, limites: { entreesMax: 2 } }), "LIMITE");
  await rejetteCode(A.extraireArchive(octets, "test.zip",
    { moteurs, limites: { tailleParEntreeMax: 4 } }), "LIMITE");
  await rejetteCode(A.extraireArchive(octets, "test.zip",
    { moteurs, limites: { tailleTotaleMax: 10 } }), "LIMITE");

  const gz = await A.creerArchive(
    [{ chemin: "gros.txt", donnees: new Uint8Array(100000) }], "gz", { moteurs });
  await rejetteCode(A.extraireArchive(gz, "gros.txt.gz",
    { moteurs, limites: { tailleTotaleMax: 1000 } }), "LIMITE");

  // Ratio suspect : 17 Mio de zéros dans un petit ZIP.
  const bombe = await A.creerArchive(
    [{ chemin: "zeros.bin", donnees: new Uint8Array(17 * 1024 * 1024) }],
    "zip", { moteurs });
  assert.ok(bombe.length < 1024 * 1024);
  await rejetteCode(A.listerArchive(bombe, "bombe.zip",
    { moteurs, limites: { ratioMax: 5 } }), "LIMITE");
  const liste = await A.listerArchive(bombe, "bombe.zip",
    { moteurs, limites: { ratioMax: null } });
  assert.equal(liste.entrees[0].taille, 17 * 1024 * 1024);
});

test("entrées Blob/File et archive ArrayBuffer acceptées", async () => {
  const octets = await A.creerArchive([
    { chemin: "blob.txt", donnees: new Blob(["depuis un blob"]) },
    new File(["depuis un fichier"], "fichier.txt"),
  ], "zip", { moteurs });
  const extraite = await A.extraireArchive(
    octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength),
    "test.zip", { moteurs });
  assert.equal(texte(extraite.entrees, "blob.txt"), "depuis un blob");
  assert.equal(texte(extraite.entrees, "fichier.txt"), "depuis un fichier");
});

test("chargeurs par défaut : vendor local, wasm renommé retrouvé", async () => {
  const zipCharge = await A.chargerMoteurZip();
  assert.equal(typeof zipCharge.ZipWriter, "function");
  const septCharge = await A.chargerMoteur7z();
  assert.equal(typeof septCharge, "function");
  // Sans injection : création et relecture 7z passent par locateFile.
  const octets = await A.creerArchive(ENTREES, "7z", { motDePasse: "secret" });
  const extraite = await A.extraireArchive(octets, "test.7z",
    { motDePasse: "secret" });
  assert.equal(texte(extraite.entrees, "racine.txt"), "salut");
});

test("RAR : détection, lecture seule, archive factice refusée proprement", async () => {
  const factice = new Uint8Array([
    0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00, 1, 2, 3, 4,
  ]);
  assert.equal(A.detecterFormat(factice, "test.rar"), "rar");
  await rejetteCode(A.listerArchive(factice, "test.rar", { moteurs }), "ILLISIBLE");
  await rejetteCode(A.ajouterArchive(factice, "test.rar",
    [{ chemin: "a.txt", donnees: encodeur.encode("a") }], { moteurs }),
    "NON_SUPPORTE");
});

test("lister avec mot de passe le vérifie (ZIP et 7z sans en-têtes)", async () => {
  const zipOctets = await A.creerArchive(ENTREES, "zip",
    { moteurs, motDePasse: "secret" });
  await rejetteCode(A.listerArchive(zipOctets, "test.zip",
    { moteurs, motDePasse: "mauvais" }), "MOT_DE_PASSE");
  assert.equal((await A.listerArchive(zipOctets, "test.zip",
    { moteurs, motDePasse: "secret" })).protege, true);
  const septOctets = await A.creerArchive(ENTREES, "7z",
    { moteurs, motDePasse: "secret" });
  await rejetteCode(A.listerArchive(septOctets, "test.7z",
    { moteurs, motDePasse: "mauvais" }), "MOT_DE_PASSE");
  assert.equal((await A.listerArchive(septOctets, "test.7z",
    { moteurs, motDePasse: "secret" })).protege, true);
});

test("extraction sélective par chemins", async () => {
  const octets = await A.creerArchive(ENTREES, "zip", { moteurs });
  const une = await A.extraireArchive(octets, "test.zip",
    { moteurs, chemins: ["racine.txt"] });
  assert.deepEqual(une.entrees.map((e) => e.chemin), ["racine.txt"]);
  const dossier = await A.extraireArchive(octets, "test.zip",
    { moteurs, chemins: ["dossier été"] });
  assert.deepEqual(dossier.entrees.map((e) => e.chemin),
    ["dossier été/fichier é.txt"]);
});

test("archives vides : ZIP et TAR acceptés", async () => {
  const zipVide = await A.creerArchive([], "zip", { moteurs });
  assert.deepEqual(
    (await A.listerArchive(zipVide, "vide.zip", { moteurs })).entrees, []);
  const tarVide = await A.creerArchive([], "tar", { moteurs });
  assert.deepEqual(
    (await A.listerArchive(tarVide, "vide.tar", { moteurs })).entrees, []);
});
