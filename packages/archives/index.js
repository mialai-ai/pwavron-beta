// Module « Archives », inclus par défaut car inférieur à 10 Mo, de Pwavron (bêta) : lecture, extraction,
// création, ajout et conversion d'archives ZIP, 7z, TAR, TAR.GZ et GZIP,
// avec ou sans mot de passe, partagé par le Gestionnaire de fichiers et
// le Convertisseur. Aucun CDN : les moteurs sont épinglés et hébergés
// localement dans vendor/, précachés par défaut avec chaque application
// qui les utilise, dans le cache partagé entre applications.
//
// Moteurs tiers épinglés (audit et intégrités npm vérifiées) :
// - @zip.js/zip.js 2.31.0, BSD-3-Clause : ZIP, AES-256 et ZipCrypto en
//   lecture, AES-256 en écriture. Fichier : vendor/zip-2.31.0.js
//   (build ESM index.min.js du paquet), licence vendor/zip-LICENSE.txt.
// - 7z-wasm 1.2.0 (7-Zip 24.09 compilé en WebAssembly),
//   LGPL-2.1-or-later + restriction unRAR : 7z avec mot de passe et
//   en-têtes chiffrés, et lecture RAR. Fichiers : vendor/7zz-1.2.0.js,
//   vendor/7zz-1.2.0.wasm, licences vendor/7zz-License.txt et
//   vendor/7zz-unRarLicense.txt.
//
// Décision RAR : lecture et extraction seulement, via 7-Zip. Créer ou
// modifier une archive RAR est refusé : le format de compression RAR est
// propriétaire et la restriction unRAR interdit de recréer l'algorithme
// de compression RAR. Ce module ne doit pas être utilisé pour développer
// un archiveur compatible RAR (WinRAR).
//
// TAR/GZIP : implémentation propre à ce module (ustar, noms longs GNU,
// en-têtes pax « path »). packages/convertisseur/conversions.js contient
// déjà un TAR minimal, mais il tronque silencieusement les chemins de
// plus de 100 caractères, ignore les dossiers et les noms longs : il ne
// suffit pas à un gestionnaire d'archives, d'où cette implémentation
// testée ici plutôt qu'un import qui perdrait des données. Le
// Convertisseur doit à terme réutiliser ce module pour les archives.
//
// Sécurité : chemins validés (absolus, lecteur Windows, « .. », NUL et
// caractères de contrôle refusés), doublons et conflits fichier/dossier
// refusés, liens symboliques refusés à l'extraction, limites d'entrées,
// de taille par entrée, de taille totale décompressée et de ratio de
// compression appliquées avant et pendant la décompression (bombes).
// Le mot de passe n'est jamais stocké, journalisé ni inclus dans les
// messages d'erreur ; il ne sert qu'à l'appel en cours.
//
// Code d'intégration original, licence du projet (AGPL-3.0-or-later).

const encodeur = new TextEncoder();
const decodeur = new TextDecoder("utf-8");

// ---------- Constantes du module inclus par défaut ----------

// Cache partagé proposé : un seul cache pour toutes les applications de
// l'origine, nommé d'après les versions épinglées des moteurs. Les
// fichiers vendor sont immuables (leur nom porte la version) : cache
// d'abord. Précaché par défaut : 1 956 202 octets, moins de 10 Mo.
export const CACHE_ARCHIVES = "pwavron-beta-archives-zip2.31.0-7z1.2.0";

export const MODULE_ARCHIVES = {
  id: "archives",
  nom: "Archives (ZIP, 7z, TAR, GZIP)",
  optionnel: false,
  parDefaut: true,
  licence:
    "BSD-3-Clause (zip.js 2.31.0) ; LGPL-2.1-or-later + restriction unRAR (7-Zip 24.09 via 7z-wasm 1.2.0)",
  cache: CACHE_ARCHIVES,
  // Poids exact des fichiers vendor ci-dessous (moteurs + licences).
  poidsOctets: 1956202,
  poidsMoteursOctets: 1950808,
  fichiers: [
    {
      nom: "zip-2.31.0.js",
      chemin: "packages/archives/vendor/zip-2.31.0.js",
      cheminDepuisApps: "../../packages/archives/vendor/zip-2.31.0.js",
      taille: 215959,
      sha256: "a42eb0b028421c8a3bed71f608b1d099f383f80a42a5754a115e8846936cea33",
      licence: "BSD-3-Clause",
    },
    {
      nom: "zip-LICENSE.txt",
      chemin: "packages/archives/vendor/zip-LICENSE.txt",
      cheminDepuisApps: "../../packages/archives/vendor/zip-LICENSE.txt",
      taille: 1501,
      sha256: "1b7ebc8d7889ed25491484ab2b102370742ca6c0b26650a0c62cc2269b579b84",
      licence: "BSD-3-Clause",
    },
    {
      nom: "7zz-1.2.0.js",
      chemin: "packages/archives/vendor/7zz-1.2.0.js",
      cheminDepuisApps: "../../packages/archives/vendor/7zz-1.2.0.js",
      taille: 82918,
      sha256: "f2010cb8d734cac7290a2b27278b30f2bbcd0d354f900173b4cad6b7d46a767a",
      licence: "LGPL-2.1-or-later + restriction unRAR",
    },
    {
      nom: "7zz-1.2.0.wasm",
      chemin: "packages/archives/vendor/7zz-1.2.0.wasm",
      cheminDepuisApps: "../../packages/archives/vendor/7zz-1.2.0.wasm",
      taille: 1651931,
      sha256: "e16c6997e2eaa89575c0dd1f305074be629c3f4d87246244d37fd19debc8a285",
      licence: "LGPL-2.1-or-later + restriction unRAR",
    },
    {
      nom: "7zz-License.txt",
      chemin: "packages/archives/vendor/7zz-License.txt",
      cheminDepuisApps: "../../packages/archives/vendor/7zz-License.txt",
      taille: 1932,
      sha256: "3d52f98857cb4b34e4ed4c637135884a65d0fa94aef7f992df4b149b6055e23a",
      licence: "LGPL-2.1-or-later + restriction unRAR",
    },
    {
      nom: "7zz-unRarLicense.txt",
      chemin: "packages/archives/vendor/7zz-unRarLicense.txt",
      cheminDepuisApps: "../../packages/archives/vendor/7zz-unRarLicense.txt",
      taille: 1961,
      sha256: "bf6343bbe251ec177a0e8a371516c58350daac298eba6883cf978f456fae3d89",
      licence: "Restriction unRAR (lecture RAR seulement)",
    },
  ],
  formatsLecture: ["zip", "7z", "rar", "tar", "tar.gz", "gz"],
  formatsEcriture: ["zip", "7z", "tar", "tar.gz", "gz"],
  motDePasseLecture: ["zip", "7z", "rar"],
  motDePasseEcriture: ["zip", "7z"],
};

// Limites par défaut, surchargeables par options.limites (partiel).
// ratioMax : rapport taille décompressée / taille de l'archive, appliqué
// seulement au-delà de 16 Mio décompressés pour ne pas refuser les
// petites archives très compressibles ; null le désactive.
export const LIMITES_DEFAUT = {
  entreesMax: 10000,
  tailleTotaleMax: 1024 * 1024 * 1024,
  tailleParEntreeMax: 512 * 1024 * 1024,
  ratioMax: 10000,
};

export class ErreurArchive extends Error {
  constructor(message, code = "ARCHIVE") {
    super(message);
    this.name = "ErreurArchive";
    this.code = code;
  }
}

// ---------- Utilitaires ----------

function limitesDe(options = {}) {
  const limites = { ...LIMITES_DEFAUT, ...(options.limites || {}) };
  for (const cle of ["entreesMax", "tailleTotaleMax", "tailleParEntreeMax"]) {
    if (!Number.isFinite(limites[cle]) || limites[cle] <= 0) {
      throw new ErreurArchive(`Limite invalide : ${cle}.`, "LIMITE");
    }
  }
  if (limites.ratioMax !== null &&
      (!Number.isFinite(limites.ratioMax) || limites.ratioMax <= 0)) {
    throw new ErreurArchive("Limite invalide : ratioMax.", "LIMITE");
  }
  return limites;
}

function versOctets(valeur) {
  if (valeur instanceof Uint8Array) return valeur;
  if (valeur instanceof ArrayBuffer) return new Uint8Array(valeur);
  if (ArrayBuffer.isView(valeur)) {
    return new Uint8Array(valeur.buffer, valeur.byteOffset, valeur.byteLength);
  }
  throw new ErreurArchive("Données d'archive attendues en Uint8Array ou ArrayBuffer.", "FORMAT");
}

async function donneesEntree(entree) {
  const source = entree.donnees ?? entree.contenu ?? entree.data ?? entree;
  if (typeof source === "string") return encodeur.encode(source);
  if (source instanceof Uint8Array || source instanceof ArrayBuffer ||
      ArrayBuffer.isView(source)) {
    return versOctets(source);
  }
  if (source && typeof source.arrayBuffer === "function") {
    return new Uint8Array(await source.arrayBuffer()); // Blob ou File
  }
  if (entree.dossier) return new Uint8Array(0);
  throw new ErreurArchive(
    `Contenu manquant pour l'entrée « ${entree.chemin || entree.nom || "?"} ».`,
    "FORMAT");
}

function nomDeBase(chemin) {
  const parties = chemin.split("/");
  return parties[parties.length - 1] || chemin;
}

// Retire toute trace du mot de passe d'un texte venant d'un moteur avant
// de l'inclure dans une erreur.
function nettoyer(texte, motDePasse) {
  let propre = String(texte || "");
  if (motDePasse) propre = propre.split(motDePasse).join("•••");
  return propre.trim();
}

// ---------- Validation des chemins et des entrées ----------

// Normalise et valide un chemin d'entrée d'archive. Renvoie le chemin
// relatif propre, sans barre finale ; "" pour la racine (« . », « ./ »),
// que les appelants ignorent. Refuse : chemin absolu, lecteur Windows
// (C:…), segment « .. », NUL et caractères de contrôle, segment vide,
// segment finissant par un point ou un espace (collision Windows),
// chemin démesuré. Les barres inverses sont traitées comme des
// séparateurs, comme le ferait une extraction sous Windows.
export function validerCheminArchive(chemin) {
  if (typeof chemin !== "string" || chemin.length === 0) {
    throw new ErreurArchive("Chemin d'entrée d'archive vide ou invalide.", "CHEMIN");
  }
  if (/[\0-\x1f\x7f]/.test(chemin)) {
    throw new ErreurArchive(
      "Chemin d'entrée refusé : caractère de contrôle (dont NUL).", "CHEMIN");
  }
  const brut = chemin.replace(/\\/g, "/");
  if (brut.startsWith("/") || /^[a-zA-Z]:/.test(brut)) {
    throw new ErreurArchive(
      `Chemin d'entrée refusé (absolu ou lecteur Windows) : ${chemin}`, "CHEMIN");
  }
  const segments = [];
  for (const segment of brut.split("/")) {
    if (segment === "" || segment === ".") {
      // Barre finale ou « ./ » : tolérés, sauf segment vide au milieu.
      if (segment === "" && segments.length > 0 &&
          !brut.endsWith("/") && brut.indexOf("//") !== -1) {
        throw new ErreurArchive(`Chemin d'entrée refusé : ${chemin}`, "CHEMIN");
      }
      continue;
    }
    if (segment === "..") {
      throw new ErreurArchive(
        `Chemin d'entrée refusé (sortie de l'archive) : ${chemin}`, "CHEMIN");
    }
    if (/[. ]$/.test(segment)) {
      throw new ErreurArchive(
        `Chemin d'entrée refusé (segment finissant par un point ou un espace) : ${chemin}`,
        "CHEMIN");
    }
    segments.push(segment);
  }
  const propre = segments.join("/");
  if (propre.length > 4096) {
    throw new ErreurArchive("Chemin d'entrée refusé : trop long.", "CHEMIN");
  }
  return propre;
}

// Valide une liste d'entrées normalisées {chemin, dossier, taille} :
// nombre, tailles, ratio, doublons exacts, conflit fichier/dossier sur
// le même chemin, fichier utilisé comme dossier parent.
function validerEntrees(entrees, limites, tailleArchive = 0) {
  if (entrees.length > limites.entreesMax) {
    throw new ErreurArchive(
      `Archive refusée : ${entrees.length} entrées, limite ${limites.entreesMax}.`,
      "LIMITE");
  }
  const vus = new Map();
  let total = 0;
  for (const entree of entrees) {
    if (vus.has(entree.chemin)) {
      throw new ErreurArchive(
        `Archive refusée : entrée en double « ${entree.chemin} ».`, "DOUBLON");
    }
    vus.set(entree.chemin, entree.dossier);
    if (!entree.dossier) {
      if (entree.taille > limites.tailleParEntreeMax) {
        throw new ErreurArchive(
          `Archive refusée : « ${entree.chemin} » dépasse la taille maximale par entrée ` +
          `(${limites.tailleParEntreeMax} octets).`, "LIMITE");
      }
      total += entree.taille;
      if (total > limites.tailleTotaleMax) {
        throw new ErreurArchive(
          `Archive refusée : taille décompressée totale au-delà de la limite ` +
          `(${limites.tailleTotaleMax} octets).`, "LIMITE");
      }
    }
  }
  for (const entree of entrees) {
    const parties = entree.chemin.split("/");
    for (let i = 1; i < parties.length; i++) {
      const parent = parties.slice(0, i).join("/");
      if (vus.has(parent) && !vus.get(parent)) {
        throw new ErreurArchive(
          `Archive refusée : « ${parent} » est à la fois un fichier et un dossier parent.`,
          "DOUBLON");
      }
    }
  }
  if (limites.ratioMax !== null && tailleArchive > 0 &&
      total > 16 * 1024 * 1024 && total > limites.ratioMax * tailleArchive) {
    throw new ErreurArchive(
      "Archive refusée : ratio de compression suspect (bombe d'archive possible).",
      "LIMITE");
  }
  return total;
}

function entreePublique(entree) {
  const publique = {
    chemin: entree.chemin,
    nom: nomDeBase(entree.chemin),
    dossier: Boolean(entree.dossier),
    taille: entree.taille || 0,
    chiffre: Boolean(entree.chiffre),
  };
  if (entree.compresse !== undefined && entree.compresse !== null) {
    publique.compresse = entree.compresse;
  }
  if (entree.modifieLe) publique.modifieLe = entree.modifieLe;
  if (entree.donnees) publique.donnees = entree.donnees;
  return publique;
}

// ---------- Détection du format ----------

function commencePar(octets, signature) {
  return signature.every((o, i) => octets[i] === o);
}

function estTar(octets) {
  if (octets.length < 512) return false;
  // Magie ustar à l'offset 257, ou somme de contrôle d'en-tête valide
  // (vieux TAR v7 sans magie).
  if (decodeur.decode(octets.subarray(257, 262)) === "ustar") return true;
  let somme = 0;
  for (let i = 0; i < 512; i++) somme += i >= 148 && i < 156 ? 32 : octets[i];
  const declaree = parseInt(
    decodeur.decode(octets.subarray(148, 156)).replace(/\0.*$/, "").trim(), 8);
  return Number.isFinite(declaree) && declaree === somme;
}

// Détecte le format d'après la signature, puis l'extension du nom.
// Renvoie "zip" | "7z" | "rar" | "tar" | "tar.gz" | "gz" ou null.
// Pour gzip, seul le nom distingue un TAR.GZ d'un GZIP simple.
export function detecterFormat(octetsBruts, nom = "") {
  const octets = versOctets(octetsBruts);
  const nomBas = String(nom).toLowerCase();
  if (commencePar(octets, [0x50, 0x4b, 0x03, 0x04]) ||
      commencePar(octets, [0x50, 0x4b, 0x05, 0x06]) ||
      commencePar(octets, [0x50, 0x4b, 0x07, 0x08])) return "zip";
  if (commencePar(octets, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return "7z";
  if (commencePar(octets, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return "rar";
  if (commencePar(octets, [0x1f, 0x8b])) {
    return /\.(tar\.gz|tgz)$/.test(nomBas) ? "tar.gz" : "gz";
  }
  if (estTar(octets)) return "tar";
  if (nomBas.endsWith(".tar.gz") || nomBas.endsWith(".tgz")) return "tar.gz";
  if (nomBas.endsWith(".zip")) return "zip";
  if (nomBas.endsWith(".7z")) return "7z";
  if (nomBas.endsWith(".rar")) return "rar";
  if (nomBas.endsWith(".tar")) return "tar";
  if (nomBas.endsWith(".gz")) return "gz";
  return null;
}

function normaliserFormatSortie(format) {
  const propre = String(format || "").toLowerCase().replace(/^\./, "");
  if (propre === "tgz") return "tar.gz";
  if (propre === "gzip") return "gz";
  if (["zip", "7z", "tar", "tar.gz", "gz"].includes(propre)) return propre;
  if (propre === "rar") {
    throw new ErreurArchive(
      "Création RAR impossible : format propriétaire, lecture seulement (restriction unRAR).",
      "NON_SUPPORTE");
  }
  throw new ErreurArchive(`Format d'archive de sortie non pris en charge : ${format}`, "FORMAT");
}

// ---------- Chargement des moteurs ----------

let moteurZipCache = null;
let moteur7zCache = null;

function urlVendor(fichier, base) {
  if (base) return new URL(`vendor/${fichier}`, new URL(base, globalThis.location?.href || import.meta.url));
  return new URL(`./vendor/${fichier}`, import.meta.url);
}

// Charge zip.js depuis le vendor local (jamais de CDN). base optionnelle :
// URL du dossier packages/archives/ depuis l'application, par exemple
// "../../packages/archives/". Sans base, le vendor voisin de ce fichier
// est utilisé, ce qui marche aussi en Node.
export async function chargerMoteurZip(options = {}) {
  const base = typeof options === "string" ? options : options.base;
  if (!base && moteurZipCache) return moteurZipCache;
  const module = await import(urlVendor("zip-2.31.0.js", base).href);
  // Pas de web workers : évite les blobs de worker (CSP, cache) pour un
  // gain inutile aux tailles visées, et rend le comportement identique
  // partout.
  module.configure?.({ useWebWorkers: false });
  if (!base) moteurZipCache = module;
  return module;
}

// Charge la fabrique 7-Zip WASM depuis le vendor local. Le fichier wasm
// renommé (7zz-1.2.0.wasm) est fourni au moteur par locateFile, ou par
// wasmBinary si l'appelant l'a déjà en mémoire (options.wasmBinary).
// La fabrique renvoyée s'utilise comme celle de 7z-wasm :
//   const septZip = await chargerMoteur7z();
//   const module = await septZip({ print, printErr });
export async function chargerMoteur7z(options = {}) {
  const base = typeof options === "string" ? options : options.base;
  const wasmBinary = typeof options === "object" ? options.wasmBinary : undefined;
  if (!base && !wasmBinary && moteur7zCache) return moteur7zCache;
  const module = await import(urlVendor("7zz-1.2.0.js", base).href);
  const fabrique = envelopperFabrique7z(module.default, base, wasmBinary);
  if (!base && !wasmBinary) moteur7zCache = fabrique;
  return fabrique;
}

function envelopperFabrique7z(fabrique, base, wasmBinary) {
  return (optionsMoteur = {}) => fabrique({
    ...optionsMoteur,
    ...(wasmBinary && !optionsMoteur.wasmBinary ? { wasmBinary } : {}),
    locateFile: optionsMoteur.locateFile || ((chemin) => {
      if (!String(chemin).endsWith(".wasm")) return chemin;
      const url = urlVendor("7zz-1.2.0.wasm", base);
      // En Node, Emscripten attend un chemin de fichier, pas une URL.
      return url.protocol === "file:" ? decodeURIComponent(url.pathname) : url.href;
    }),
  });
}

async function moteurZipDe(options) {
  const injecte = options.moteurs?.zip;
  if (injecte) {
    injecte.configure?.({ useWebWorkers: false });
    return injecte;
  }
  return chargerMoteurZip(options);
}

async function moteur7zDe(options) {
  const injecte = options.moteurs?.sevenZip || options.moteurs?.septZip;
  if (injecte) return envelopperFabrique7z(injecte, options.base, options.wasmBinary);
  return chargerMoteur7z(options);
}

// ---------- ZIP (zip.js) ----------

function erreurMotDePasseZip(erreur, motDePasse) {
  const message = String(erreur?.message || erreur);
  if (/invalid password/i.test(message)) {
    return new ErreurArchive("Mot de passe incorrect pour cette archive ZIP.", "MOT_DE_PASSE");
  }
  if (/encrypted entry/i.test(message) && !motDePasse) {
    return new ErreurArchive(
      "Cette archive ZIP est protégée par un mot de passe : fournissez-le pour l'extraire.",
      "MOT_DE_PASSE_REQUIS");
  }
  return null;
}

async function lireZip(octets, options, avecDonnees) {
  const zip = await moteurZipDe(options);
  const limites = limitesDe(options);
  const lecteur = new zip.ZipReader(new zip.Uint8ArrayReader(octets));
  try {
    let brutes;
    try {
      brutes = await lecteur.getEntries();
    } catch (erreur) {
      // zip.js refuse lui-même les noms dangereux et certains doublons :
      // traduire en codes de ce module plutôt qu'en « illisible ».
      if (/unsafe filename/i.test(erreur.message)) {
        throw new ErreurArchive(
          "Chemin d'entrée refusé dans l'archive ZIP (sortie de l'archive possible).",
          "CHEMIN");
      }
      if (/duplicate/i.test(erreur.message)) {
        throw new ErreurArchive(
          "Archive refusée : entrées en double.", "DOUBLON");
      }
      throw erreurMotDePasseZip(erreur, options.motDePasse) ||
        new ErreurArchive(`Archive ZIP illisible : ${nettoyer(erreur.message, options.motDePasse)}`, "ILLISIBLE");
    }
    const entrees = [];
    for (const brute of brutes) {
      const chemin = validerCheminArchive(brute.filename);
      if (!chemin) continue; // racine « ./ »
      entrees.push({
        chemin,
        dossier: Boolean(brute.directory),
        taille: brute.directory ? 0 : brute.uncompressedSize || 0,
        compresse: brute.compressedSize,
        chiffre: Boolean(brute.encrypted),
        modifieLe: brute.lastModDate,
        lien: Boolean(brute.symlink),
        brute,
      });
    }
    validerEntrees(entrees, limites, octets.length);
    const protege = entrees.some((e) => e.chiffre);
    if (!avecDonnees) {
      // Mot de passe fourni pour une archive protégée : le vérifier sur
      // la plus petite entrée chiffrée, pour que lister serve aussi de
      // validation avant ouverture.
      if (options.motDePasse && protege) {
        const temoin = entrees.filter((e) => e.chiffre && !e.dossier)
          .sort((a, b) => a.taille - b.taille)[0];
        if (temoin) {
          try {
            await temoin.brute.getData(new zip.Uint8ArrayWriter(),
              { password: options.motDePasse });
          } catch (erreur) {
            throw erreurMotDePasseZip(erreur, options.motDePasse) ||
              new ErreurArchive(
                `Archive ZIP illisible : ${nettoyer(erreur.message, options.motDePasse)}`,
                "ILLISIBLE");
          }
        }
      }
      return { format: "zip", protege, entrees };
    }
    let total = 0;
    for (const entree of entrees) {
      if (entree.dossier) {
        entree.donnees = new Uint8Array(0);
        continue;
      }
      if (entree.lien) {
        throw new ErreurArchive(
          `Extraction refusée : « ${entree.chemin} » est un lien symbolique.`, "CHEMIN");
      }
      try {
        entree.donnees = await entree.brute.getData(
          new zip.Uint8ArrayWriter(),
          options.motDePasse ? { password: options.motDePasse } : {});
      } catch (erreur) {
        throw erreurMotDePasseZip(erreur, options.motDePasse) ||
          new ErreurArchive(
            `Extraction ZIP impossible pour « ${entree.chemin} » : ${nettoyer(erreur.message, options.motDePasse)}`,
            "ILLISIBLE");
      }
      // La taille déclarée peut mentir : revérifier la taille réelle.
      if (entree.donnees.length > limites.tailleParEntreeMax) {
        throw new ErreurArchive(
          `Archive refusée : « ${entree.chemin} » dépasse la taille maximale par entrée.`,
          "LIMITE");
      }
      total += entree.donnees.length;
      if (total > limites.tailleTotaleMax) {
        throw new ErreurArchive(
          "Archive refusée : taille décompressée totale au-delà de la limite.", "LIMITE");
      }
      entree.taille = entree.donnees.length;
    }
    return { format: "zip", protege, entrees };
  } finally {
    await lecteur.close().catch(() => {});
  }
}

async function ecrireZip(entrees, options) {
  const zip = await moteurZipDe(options);
  const ecrivain = new zip.ZipWriter(new zip.Uint8ArrayWriter(), {
    ...(options.motDePasse
      ? { password: options.motDePasse, encryptionStrength: 3 } // AES-256
      : {}),
  });
  for (const entree of entrees) {
    const optionsEntree = entree.modifieLe ? { lastModDate: entree.modifieLe } : {};
    if (entree.dossier) {
      await ecrivain.add(`${entree.chemin}/`, undefined,
        { ...optionsEntree, directory: true });
    } else {
      await ecrivain.add(entree.chemin,
        new zip.Uint8ArrayReader(entree.donnees), optionsEntree);
    }
  }
  return ecrivain.close();
}

// ---------- 7z et RAR en lecture (7z-wasm) ----------

// Exécute 7-Zip dans un système de fichiers mémoire neuf. fichiers :
// Map chemin -> Uint8Array écrits avant l'appel. Ne journalise rien ;
// la sortie du moteur n'est renvoyée qu'à l'appelant interne, nettoyée
// avant toute inclusion dans une erreur.
async function executer7z(options, arguments7z, fichiers = new Map(),
    dossiers = [], dates = new Map()) {
  const fabrique = await moteur7zDe(options);
  const sortie = [];
  const erreurs = [];
  let module;
  try {
    module = await fabrique({
      print: (ligne) => sortie.push(ligne),
      printErr: (ligne) => erreurs.push(ligne),
    });
  } catch (erreur) {
    throw new ErreurArchive(
      `Moteur 7-Zip impossible à charger : ${nettoyer(erreur.message, options.motDePasse)}`,
      "MOTEUR");
  }
  const creerParents = (chemin) => {
    let courant = "";
    for (const partie of chemin.split("/").slice(0, -1)) {
      courant += `/${partie}`;
      try { module.FS.mkdir(courant); } catch { /* existe déjà */ }
    }
  };
  for (const dossier of dossiers) {
    creerParents(`${dossier}/x`);
    try { module.FS.mkdir(`/${dossier}`); } catch { /* existe déjà */ }
  }
  for (const [chemin, donnees] of fichiers) {
    creerParents(chemin);
    module.FS.writeFile(`/${chemin}`, donnees);
  }
  // Dates de modification à conserver dans l'archive créée, si le
  // système de fichiers mémoire le permet.
  for (const [chemin, date] of dates) {
    try { module.FS.utime(`/${chemin}`, date, date); } catch { /* ignoré */ }
  }
  // Emscripten pose process.exitCode en Node : le restaurer pour ne pas
  // contaminer l'hôte (par exemple le lanceur de tests).
  const processus = globalThis.process;
  const codeAvant = processus?.exitCode;
  let code = 0;
  try {
    code = module.callMain(arguments7z);
  } catch (erreur) {
    code = typeof erreur?.status === "number" ? erreur.status : 1;
  } finally {
    if (processus) processus.exitCode = codeAvant;
  }
  return {
    module,
    code: typeof code === "number" ? code : 0,
    sortie: sortie.join("\n"),
    erreurs: erreurs.join("\n"),
  };
}

function echec7z(resultat) {
  return resultat.code !== 0 ||
    /ERROR:|Errors: [1-9]|Sub items Errors: [1-9]/.test(
      `${resultat.sortie}\n${resultat.erreurs}`);
}

function erreur7z(resultat, options, contexte) {
  const texte = `${resultat.sortie}\n${resultat.erreurs}`;
  if (/wrong password/i.test(texte)) {
    return new ErreurArchive("Mot de passe incorrect pour cette archive.", "MOT_DE_PASSE");
  }
  if (/enter password/i.test(texte) && !options.motDePasse) {
    return new ErreurArchive(
      "Cette archive est protégée par un mot de passe (en-têtes chiffrés) : " +
      "fournissez-le pour la lire.", "MOT_DE_PASSE_REQUIS");
  }
  if (options.motDePasse && contexte === "lecture") {
    // En-têtes chiffrés + mauvais mot de passe : 7-Zip échoue sans
    // message exploitable. Ne pas affirmer plus que ce qu'on sait.
    return new ErreurArchive(
      "Mot de passe incorrect ou archive illisible.", "MOT_DE_PASSE");
  }
  const ligne = texte.split("\n").find((l) => l.includes("ERROR:"));
  const detail = ligne
    ? nettoyer(ligne.replace(/^.*ERROR:\s*/, "").replace(/^\/?archive\.bin\s*:\s*/, ""),
        options.motDePasse)
    : "";
  return new ErreurArchive(
    `Archive illisible${detail ? ` : ${detail}` : ""}.`, "ILLISIBLE");
}

function analyserListe7z(sortie) {
  const separateur = sortie.indexOf("\n----------\n");
  if (separateur === -1) return null;
  const blocs = sortie.slice(separateur + 12).split(/\n\s*\n/);
  const entrees = [];
  for (const bloc of blocs) {
    const champs = {};
    for (const ligne of bloc.split("\n")) {
      const egal = ligne.indexOf(" = ");
      if (egal > 0) champs[ligne.slice(0, egal).trim()] = ligne.slice(egal + 3).trim();
    }
    if (!champs.Path) continue;
    const attributs = champs.Attributes || "";
    const typeUnix = attributs.match(/([dl-])[rwx-]{9}/)?.[1];
    const dossier = champs.Folder === "+" || attributs.startsWith("D") ||
      typeUnix === "d" || champs.Path.endsWith("/");
    let modifieLe;
    const date = champs.Modified?.match(
      /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    if (date) {
      modifieLe = new Date(+date[1], +date[2] - 1, +date[3],
        +date[4], +date[5], +date[6]);
    }
    entrees.push({
      cheminBrut: champs.Path,
      dossier,
      taille: dossier ? 0 : Number(champs.Size) || 0,
      compresse: champs["Packed Size"] ? Number(champs["Packed Size"]) : undefined,
      chiffre: champs.Encrypted === "+",
      modifieLe,
      lien: typeUnix === "l",
    });
  }
  return entrees;
}

async function lister7z(octets, format, options, verifierMotDePasse = true) {
  const arguments7z = ["l", "-slt", "-sccUTF-8"];
  if (options.motDePasse) arguments7z.push(`-p${options.motDePasse}`);
  arguments7z.push("/archive.bin");
  const resultat = await executer7z(
    options, arguments7z, new Map([["archive.bin", octets]]));
  const brutes = analyserListe7z(resultat.sortie);
  if (!brutes || echec7z(resultat)) throw erreur7z(resultat, options, "lecture");
  const entrees = [];
  for (const brute of brutes) {
    const chemin = validerCheminArchive(brute.cheminBrut);
    if (!chemin) continue;
    entrees.push({ ...brute, chemin });
  }
  validerEntrees(entrees, limitesDe(options), octets.length);
  const protege = entrees.some((e) => e.chiffre);
  if (verifierMotDePasse && options.motDePasse && protege) {
    // Vérifier le mot de passe (commande « t » de 7-Zip) : sans cela,
    // lister une archive aux en-têtes non chiffrés accepterait n'importe
    // quel mot de passe.
    const test = await executer7z(options,
      ["t", "-y", "-sccUTF-8", `-p${options.motDePasse}`, "/archive.bin"],
      new Map([["archive.bin", octets]]));
    if (echec7z(test)) throw erreur7z(test, options, "lecture");
  }
  return { format, protege, entrees };
}

async function lire7z(octets, format, options, avecDonnees) {
  const liste = await lister7z(octets, format, options, !avecDonnees);
  if (!avecDonnees) return liste;
  for (const entree of liste.entrees) {
    if (entree.lien) {
      throw new ErreurArchive(
        `Extraction refusée : « ${entree.chemin} » est un lien symbolique.`, "CHEMIN");
    }
  }
  const arguments7z = ["x", "-y", "-sccUTF-8"];
  if (options.motDePasse) arguments7z.push(`-p${options.motDePasse}`);
  arguments7z.push("-o/sortie", "/archive.bin");
  const resultat = await executer7z(
    options, arguments7z, new Map([["archive.bin", octets]]));
  if (echec7z(resultat)) throw erreur7z(resultat, options, "lecture");
  const limites = limitesDe(options);
  let total = 0;
  for (const entree of liste.entrees) {
    if (entree.dossier) {
      entree.donnees = new Uint8Array(0);
      continue;
    }
    let donnees;
    try {
      donnees = resultat.module.FS.readFile(`/sortie/${entree.chemin}`);
    } catch {
      throw new ErreurArchive(
        `Extraction incomplète : « ${entree.chemin} » introuvable après décompression.`,
        "ILLISIBLE");
    }
    if (donnees.length > limites.tailleParEntreeMax) {
      throw new ErreurArchive(
        `Archive refusée : « ${entree.chemin} » dépasse la taille maximale par entrée.`,
        "LIMITE");
    }
    total += donnees.length;
    if (total > limites.tailleTotaleMax) {
      throw new ErreurArchive(
        "Archive refusée : taille décompressée totale au-delà de la limite.", "LIMITE");
    }
    entree.donnees = donnees;
    entree.taille = donnees.length;
  }
  return liste;
}

async function ecrire7z(entrees, options) {
  if (entrees.length === 0) {
    throw new ErreurArchive(
      "Création 7z impossible : aucune entrée (7-Zip ne crée pas d'archive vide ici).",
      "FORMAT");
  }
  const fichiers = new Map();
  const dossiers = [];
  const dates = new Map();
  for (const entree of entrees) {
    if (entree.dossier) dossiers.push(entree.chemin);
    else fichiers.set(entree.chemin, entree.donnees);
    if (entree.modifieLe) dates.set(entree.chemin, entree.modifieLe);
  }
  const arguments7z = ["a", "-t7z", "-y", "-sccUTF-8"];
  if (options.motDePasse) arguments7z.push(`-p${options.motDePasse}`);
  if (options.chiffrerEnTetes) arguments7z.push("-mhe=on");
  arguments7z.push("/archive.7z", "--", ...entrees.map((e) => e.chemin));
  const resultat = await executer7z(options, arguments7z, fichiers, dossiers, dates);
  if (echec7z(resultat)) throw erreur7z(resultat, options, "ecriture");
  try {
    return resultat.module.FS.readFile("/archive.7z");
  } catch {
    throw new ErreurArchive("Création 7z impossible : archive non produite.", "ILLISIBLE");
  }
}

// ---------- TAR (ustar, noms longs GNU, pax path) ----------

function lireChaineTar(octets, debut, longueur) {
  const tranche = octets.subarray(debut, debut + longueur);
  const fin = tranche.indexOf(0);
  return decodeur.decode(fin === -1 ? tranche : tranche.subarray(0, fin));
}

function lireNombreTar(octets, debut, longueur) {
  if (octets[debut] & 0x80) {
    // Base 256 (grands fichiers GNU).
    let valeur = octets[debut] & 0x7f;
    for (let i = debut + 1; i < debut + longueur; i++) {
      valeur = valeur * 256 + octets[i];
    }
    return valeur;
  }
  const texte = lireChaineTar(octets, debut, longueur).trim();
  return texte ? parseInt(texte, 8) || 0 : 0;
}

function analyserPax(donnees) {
  const champs = {};
  let position = 0;
  const texte = decodeur.decode(donnees);
  while (position < texte.length) {
    const espace = texte.indexOf(" ", position);
    if (espace === -1) break;
    const longueur = parseInt(texte.slice(position, espace), 10);
    if (!longueur || position + longueur > texte.length) break;
    const enregistrement = texte.slice(espace + 1, position + longueur - 1);
    const egal = enregistrement.indexOf("=");
    if (egal > 0) {
      champs[enregistrement.slice(0, egal)] = enregistrement.slice(egal + 1);
    }
    position += longueur;
  }
  return champs;
}

function lireTar(octets, options, avecDonnees) {
  const limites = limitesDe(options);
  const entrees = [];
  let position = 0;
  let nomLong = null;
  let pax = null;
  let total = 0;
  while (position + 512 <= octets.length) {
    const entete = octets.subarray(position, position + 512);
    if (entete.every((o) => o === 0)) break;
    // Somme de contrôle d'en-tête : refuse les TAR corrompus.
    let somme = 0;
    for (let i = 0; i < 512; i++) somme += i >= 148 && i < 156 ? 32 : entete[i];
    const declaree = lireNombreTar(entete, 148, 8);
    if (declaree !== somme) {
      throw new ErreurArchive("Archive TAR illisible : en-tête corrompu.", "ILLISIBLE");
    }
    const nom = lireChaineTar(entete, 0, 100);
    const prefixe = lireChaineTar(entete, 345, 155);
    let taille = lireNombreTar(entete, 124, 12);
    const modifie = lireNombreTar(entete, 136, 12);
    const type = String.fromCharCode(entete[156] || 48);
    // Taille pax : elle remplace celle de l'en-tête (très gros fichiers)
    // et doit donc être appliquée avant de découper les données.
    if (pax?.size && type !== "L" && type !== "K" && type !== "x" && type !== "g") {
      taille = Number(pax.size) || taille;
    }
    position += 512;
    if (position + taille > octets.length) {
      throw new ErreurArchive("Archive TAR illisible : entrée tronquée.", "ILLISIBLE");
    }
    const donnees = octets.subarray(position, position + taille);
    position += Math.ceil(taille / 512) * 512;
    if (type === "L") { nomLong = lireChaineTar(donnees, 0, donnees.length); continue; }
    if (type === "K") continue; // cible de lien longue, ignorée
    if (type === "x") { pax = analyserPax(donnees); continue; }
    if (type === "g") continue; // en-tête pax global
    const cheminBrut = pax?.path || nomLong ||
      (prefixe ? `${prefixe}/${nom}` : nom);
    nomLong = null;
    const modifieLe = pax?.mtime
      ? new Date(Number(pax.mtime) * 1000)
      : (modifie ? new Date(modifie * 1000) : undefined);
    pax = null;
    const chemin = validerCheminArchive(cheminBrut);
    if (!chemin) continue;
    const dossier = type === "5" || cheminBrut.endsWith("/");
    const lien = type === "1" || type === "2";
    if (!dossier && !lien && type !== "0" && type !== "\0" && type !== "7") {
      throw new ErreurArchive(
        `Entrée TAR non prise en charge (type « ${type} ») : ${chemin}`, "NON_SUPPORTE");
    }
    if (!dossier && !lien) {
      if (taille > limites.tailleParEntreeMax) {
        throw new ErreurArchive(
          `Archive refusée : « ${chemin} » dépasse la taille maximale par entrée.`,
          "LIMITE");
      }
      total += taille;
      if (total > limites.tailleTotaleMax) {
        throw new ErreurArchive(
          "Archive refusée : taille décompressée totale au-delà de la limite.", "LIMITE");
      }
    }
    if (entrees.length >= limites.entreesMax) {
      throw new ErreurArchive(
        `Archive refusée : plus de ${limites.entreesMax} entrées.`, "LIMITE");
    }
    entrees.push({
      chemin,
      dossier,
      taille: dossier || lien ? 0 : taille,
      chiffre: false,
      modifieLe,
      lien,
      ...(avecDonnees
        ? { donnees: dossier || lien ? new Uint8Array(0) : donnees.slice() }
        : {}),
    });
  }
  validerEntrees(entrees, limites, octets.length);
  if (avecDonnees) {
    for (const entree of entrees) {
      if (entree.lien) {
        throw new ErreurArchive(
          `Extraction refusée : « ${entree.chemin} » est un lien (symbolique ou dur).`,
          "CHEMIN");
      }
    }
  }
  return { format: "tar", protege: false, entrees };
}

function enteteTar(chemin, taille, type, modifieLe) {
  const entete = new Uint8Array(512);
  const ecrire = (texte, debut, longueur) =>
    entete.set(encodeur.encode(texte).subarray(0, longueur), debut);
  ecrire(chemin, 0, 100);
  ecrire(type === "5" ? "0000755\0" : "0000644\0", 100, 8);
  ecrire("0000000\0", 108, 8);
  ecrire("0000000\0", 116, 8);
  ecrire(`${taille.toString(8).padStart(11, "0")}\0`, 124, 12);
  const secondes = Math.floor((modifieLe?.getTime() || Date.now()) / 1000);
  ecrire(`${secondes.toString(8).padStart(11, "0")}\0`, 136, 12);
  entete.fill(32, 148, 156);
  entete[156] = type.charCodeAt(0);
  ecrire("ustar\0", 257, 6);
  ecrire("00", 263, 2);
  let somme = 0;
  for (const octet of entete) somme += octet;
  ecrire(`${somme.toString(8).padStart(6, "0")}\0 `, 148, 8);
  return entete;
}

function ecrireTar(entrees) {
  const blocs = [];
  const ajouter = (chemin, donnees, type, modifieLe) => {
    // Nom long GNU si le chemin dépasse le champ ustar de 100 octets et
    // ne tient pas dans le couple préfixe/nom.
    if (encodeur.encode(chemin).length > 100) {
      const nomLong = encodeur.encode(`${chemin}\0`);
      blocs.push(enteteTar("././@LongLink", nomLong.length, "L", modifieLe));
      blocs.push(nomLong);
      const reste = nomLong.length % 512;
      if (reste) blocs.push(new Uint8Array(512 - reste));
    }
    blocs.push(enteteTar(chemin, donnees.length, type, modifieLe));
    blocs.push(donnees);
    const reste = donnees.length % 512;
    if (reste) blocs.push(new Uint8Array(512 - reste));
  };
  for (const entree of entrees) {
    if (entree.dossier) {
      ajouter(`${entree.chemin}/`, new Uint8Array(0), "5", entree.modifieLe);
    } else {
      ajouter(entree.chemin, entree.donnees, "0", entree.modifieLe);
    }
  }
  blocs.push(new Uint8Array(1024));
  const total = blocs.reduce((somme, bloc) => somme + bloc.length, 0);
  const sortie = new Uint8Array(total);
  let position = 0;
  for (const bloc of blocs) {
    sortie.set(bloc, position);
    position += bloc.length;
  }
  return sortie;
}

// ---------- GZIP (flux natifs, aucun moteur) ----------

async function fluxVersOctets(flux, plafond) {
  const lecteur = flux.getReader();
  const blocs = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.length;
    if (total > plafond) {
      await lecteur.cancel().catch(() => {});
      throw new ErreurArchive(
        "Archive refusée : taille décompressée au-delà de la limite.", "LIMITE");
    }
    blocs.push(value);
  }
  const sortie = new Uint8Array(total);
  let position = 0;
  for (const bloc of blocs) {
    sortie.set(bloc, position);
    position += bloc.length;
  }
  return sortie;
}

async function gzipCompresser(donnees) {
  if (typeof CompressionStream === "undefined") {
    throw new ErreurArchive(
      "Compression GZIP non disponible dans ce navigateur.", "NON_SUPPORTE");
  }
  const flux = new Blob([donnees]).stream()
    .pipeThrough(new CompressionStream("gzip"));
  return fluxVersOctets(flux, Number.MAX_SAFE_INTEGER);
}

async function gzipDecompresser(octets, plafond) {
  if (typeof DecompressionStream === "undefined") {
    throw new ErreurArchive(
      "Décompression GZIP non disponible dans ce navigateur.", "NON_SUPPORTE");
  }
  try {
    const flux = new Blob([octets]).stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return await fluxVersOctets(flux, plafond);
  } catch (erreur) {
    if (erreur instanceof ErreurArchive) throw erreur;
    throw new ErreurArchive("Archive GZIP illisible ou corrompue.", "ILLISIBLE");
  }
}

// Nom interne éventuel (champ FNAME de l'en-tête gzip).
function nomInterneGzip(octets) {
  if (octets.length < 18 || octets[0] !== 0x1f || octets[1] !== 0x8b) return null;
  const drapeaux = octets[3];
  let position = 10;
  if (drapeaux & 0x04) { // FEXTRA
    if (position + 2 > octets.length) return null;
    position += 2 + (octets[position] | (octets[position + 1] << 8));
  }
  if (drapeaux & 0x08) { // FNAME
    const fin = octets.indexOf(0, position);
    if (fin === -1) return null;
    return decodeur.decode(octets.subarray(position, fin));
  }
  return null;
}

async function lireGzip(octets, nom, options, avecDonnees) {
  const limites = limitesDe(options);
  const plafond = Math.min(limites.tailleParEntreeMax, limites.tailleTotaleMax);
  // Lister un GZIP exige de le décompresser (la taille d'en-tête est
  // modulo 4 Gio) : le plafond de limite s'applique pendant l'opération.
  const donnees = await gzipDecompresser(octets, plafond);
  let cheminBrut = nomInterneGzip(octets);
  if (!cheminBrut) {
    cheminBrut = String(nom || "fichier").replace(/\.(gz|tgz)$/i, "") || "fichier";
    cheminBrut = nomDeBase(cheminBrut.replace(/\\/g, "/"));
  }
  const chemin = validerCheminArchive(cheminBrut);
  if (!chemin) {
    throw new ErreurArchive("Nom d'entrée GZIP invalide.", "CHEMIN");
  }
  const entrees = [{
    chemin,
    dossier: false,
    taille: donnees.length,
    compresse: octets.length,
    chiffre: false,
    ...(avecDonnees ? { donnees } : {}),
  }];
  validerEntrees(entrees, limites, octets.length);
  return { format: "gz", protege: false, entrees };
}

async function lireTarGz(octets, options, avecDonnees) {
  const limites = limitesDe(options);
  // Plafond de décompression : contenu maximal + en-têtes TAR.
  const plafond = limites.tailleTotaleMax +
    limites.entreesMax * 1024 + 1024 * 1024;
  const tar = await gzipDecompresser(octets, plafond);
  const resultat = lireTar(tar, options, avecDonnees);
  // Ratio mesuré contre l'archive compressée, pas le TAR intermédiaire.
  validerEntrees(resultat.entrees, limites, octets.length);
  return { ...resultat, format: "tar.gz" };
}

// ---------- API publique ----------

async function lireArchive(octetsBruts, nom, options, avecDonnees) {
  const octets = versOctets(octetsBruts);
  const format = detecterFormat(octets, nom);
  if (!format) {
    throw new ErreurArchive(
      "Format d'archive non reconnu (ZIP, 7z, RAR, TAR, TAR.GZ et GZIP pris en charge).",
      "FORMAT");
  }
  let resultat;
  if (format === "zip") resultat = await lireZip(octets, options, avecDonnees);
  else if (format === "7z" || format === "rar") {
    resultat = await lire7z(octets, format, options, avecDonnees);
  } else if (format === "tar") resultat = lireTar(octets, options, avecDonnees);
  else if (format === "tar.gz") resultat = await lireTarGz(octets, options, avecDonnees);
  else resultat = await lireGzip(octets, nom, options, avecDonnees);
  let entrees = resultat.entrees;
  if (avecDonnees && Array.isArray(options.chemins) && options.chemins.length) {
    // Extraction sélective : les chemins demandés et le contenu des
    // dossiers demandés. Les limites restent appliquées à l'archive
    // entière, avant sélection.
    const demandes = options.chemins.map((c) => validerCheminArchive(c));
    entrees = entrees.filter((entree) => demandes.some(
      (demande) => entree.chemin === demande ||
        entree.chemin.startsWith(`${demande}/`)));
  }
  return {
    format: resultat.format,
    protege: resultat.protege,
    entrees: entrees.map(entreePublique),
  };
}

// Liste une archive sans extraire son contenu.
// options : { motDePasse, moteurs: {zip, sevenZip}, limites, base }
// Renvoie { format, protege, entrees: [{chemin, nom, dossier, taille,
// compresse?, chiffre, modifieLe?}] }. protege = au moins une entrée
// chiffrée. Pour une archive 7z/RAR aux en-têtes chiffrés, le mot de
// passe est nécessaire même pour lister (erreur MOT_DE_PASSE_REQUIS).
// Si un mot de passe est fourni pour une archive protégée, il est
// vérifié (erreur MOT_DE_PASSE s'il est faux) : lister peut donc servir
// de validation avant ouverture.
export async function listerArchive(octets, nom = "", options = {}) {
  return lireArchive(octets, nom, options, false);
}

// Extrait une archive en mémoire, limites appliquées avant et pendant la
// décompression. Même retour que listerArchive, chaque entrée portant en
// plus donnees (Uint8Array, vide pour un dossier).
// options.chemins : extraction sélective, seuls ces chemins (et le
// contenu des dossiers nommés) sont renvoyés.
export async function extraireArchive(octets, nom = "", options = {}) {
  return lireArchive(octets, nom, options, true);
}

async function normaliserEntreesCreation(entrees, limites) {
  if (!Array.isArray(entrees)) {
    throw new ErreurArchive("Liste d'entrées attendue.", "FORMAT");
  }
  const normalisees = [];
  for (const entree of entrees) {
    const cheminBrut = entree.chemin || entree.nom || entree.name;
    const chemin = validerCheminArchive(cheminBrut);
    if (!chemin) {
      throw new ErreurArchive(
        `Chemin d'entrée invalide : ${cheminBrut}`, "CHEMIN");
    }
    const dossier = Boolean(entree.dossier) ||
      (typeof cheminBrut === "string" && /[/\\]$/.test(cheminBrut));
    const donnees = dossier ? new Uint8Array(0) : await donneesEntree(entree);
    normalisees.push({
      chemin,
      dossier,
      donnees,
      taille: dossier ? 0 : donnees.length,
      chiffre: false,
      modifieLe: entree.modifieLe ||
        (entree.lastModified ? new Date(entree.lastModified) : undefined),
    });
  }
  validerEntrees(normalisees, limites);
  return normalisees;
}

// Crée une archive. entrees : [{chemin, donnees|Blob|File, dossier?,
// modifieLe?}] (nom accepté à la place de chemin). format : "zip" |
// "7z" | "tar" | "tar.gz" | "gz". options : { motDePasse,
// chiffrerEnTetes (7z seulement), moteurs, limites, base }.
// ZIP + mot de passe = AES-256 ; 7z + mot de passe = AES-256, en-têtes
// chiffrés si chiffrerEnTetes. TAR, TAR.GZ et GZIP n'ont pas de mot de
// passe : en fournir un est une erreur explicite, jamais ignorée.
// GZIP contient exactement un fichier. Renvoie un Uint8Array.
export async function creerArchive(entrees, format, options = {}) {
  const formatPropre = normaliserFormatSortie(format);
  const limites = limitesDe(options);
  if (options.motDePasse && !["zip", "7z"].includes(formatPropre)) {
    throw new ErreurArchive(
      `Le format ${formatPropre.toUpperCase()} ne prend pas en charge le mot de passe : ` +
      "choisissez ZIP ou 7z pour une archive protégée.", "NON_SUPPORTE");
  }
  if (options.chiffrerEnTetes && formatPropre !== "7z") {
    throw new ErreurArchive(
      "Le chiffrement des en-têtes n'existe que pour le format 7z.", "NON_SUPPORTE");
  }
  if (options.chiffrerEnTetes && !options.motDePasse) {
    throw new ErreurArchive(
      "Chiffrer les en-têtes 7z exige un mot de passe.", "MOT_DE_PASSE_REQUIS");
  }
  const normalisees = await normaliserEntreesCreation(entrees, limites);
  if (formatPropre === "zip") return ecrireZip(normalisees, options);
  if (formatPropre === "7z") return ecrire7z(normalisees, options);
  if (formatPropre === "tar") return ecrireTar(normalisees);
  if (formatPropre === "tar.gz") return gzipCompresser(ecrireTar(normalisees));
  // gz : un seul fichier, son nom n'est pas stocké dans l'en-tête gzip
  // produit par CompressionStream ; il se déduit du nom de l'archive.
  const fichiers = normalisees.filter((e) => !e.dossier);
  if (normalisees.length !== 1 || fichiers.length !== 1) {
    throw new ErreurArchive(
      "GZIP ne contient qu'un seul fichier : choisissez TAR.GZ pour plusieurs entrées.",
      "FORMAT");
  }
  return gzipCompresser(fichiers[0].donnees);
}

// Ajoute des entrées à une archive existante, par relecture puis
// réécriture complète dans le même format (contenu, dossiers et dates
// conservés ; les métadonnées exotiques ne le sont pas). options :
// { motDePasse (archive existante), motDePasseSortie (défaut : même mot
// de passe), chiffrerEnTetes, remplacer, moteurs, limites, base }.
// Sans remplacer, une entrée déjà présente est une erreur. RAR et GZIP
// sont refusés (lecture seule / fichier unique). Une archive aux
// en-têtes chiffrés exige son mot de passe, même pour ajouter.
// Renvoie un Uint8Array.
export async function ajouterArchive(octets, nom, entrees, options = {}) {
  const format = detecterFormat(versOctets(octets), nom);
  if (!format) {
    throw new ErreurArchive("Format d'archive non reconnu.", "FORMAT");
  }
  if (format === "rar") {
    throw new ErreurArchive(
      "Ajout impossible : les archives RAR sont en lecture seulement.", "NON_SUPPORTE");
  }
  if (format === "gz") {
    throw new ErreurArchive(
      "Ajout impossible : GZIP ne contient qu'un seul fichier. Convertissez en TAR.GZ, ZIP ou 7z.",
      "NON_SUPPORTE");
  }
  const existante = await extraireArchive(octets, nom, options);
  const limites = limitesDe(options);
  const nouvelles = await normaliserEntreesCreation(entrees, limites);
  const parChemin = new Map(existante.entrees.map((e) => [e.chemin, e]));
  for (const nouvelle of nouvelles) {
    if (parChemin.has(nouvelle.chemin) && !options.remplacer) {
      throw new ErreurArchive(
        `Entrée déjà présente dans l'archive : « ${nouvelle.chemin} » ` +
        "(activez le remplacement pour l'écraser).", "DOUBLON");
    }
    parChemin.set(nouvelle.chemin, nouvelle);
  }
  const fusion = [...parChemin.values()];
  return creerArchive(fusion, format, {
    ...options,
    motDePasse: options.motDePasseSortie ?? options.motDePasse,
  });
}

// Convertit une archive d'un format à l'autre, mot de passe d'entrée et
// de sortie indépendants : ZIP chiffré → 7z chiffré, 7z en-têtes
// chiffrés → TAR.GZ, etc. options : { motDePasseEntree,
// motDePasseSortie, motDePasse (raccourci pour les deux),
// chiffrerEnTetes, moteurs, limites, base }. Mêmes limites et sécurité
// que l'extraction puis la création. Renvoie un Uint8Array.
export async function convertirArchive(octets, nomEntree, formatSortie, options = {}) {
  const formatPropre = normaliserFormatSortie(formatSortie);
  const extraite = await extraireArchive(octets, nomEntree, {
    ...options,
    motDePasse: options.motDePasseEntree ?? options.motDePasse,
  });
  return creerArchive(extraite.entrees, formatPropre, {
    ...options,
    motDePasse: options.motDePasseSortie ?? options.motDePasse,
  });
}
