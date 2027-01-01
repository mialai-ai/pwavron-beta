// Lecteur multimédia Pwavron bêta : photos, audio, vidéo et archives.
// Code original ; moteurs partagés, inclus par défaut sous 10 Mo.
// Inspirations fonctionnelles : Fossify Galerie, Booming Music, VLC.
// Aucun code ni asset de ces projets n'est repris.

import { VERSION, libelleCanal } from "../../packages/core/index.js";
import { afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "../../packages/core/menu.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  choisirDossier, demanderAutorisation, exporterFichier, formaterTaille,
  mettreALaCorbeille, normaliserErreur, ouvrirEspaceInterne,
  memoriserDossier, partagerFichier, relireDossierMemorise, resoudreEntree,
} from "../../packages/files/index.js";
import {
  lancerActionInterApp, lireDemandeInterApp,
} from "../../packages/integrations/index.js";
import { brancherOuvertureSysteme } from "../../packages/integrations/ouverture-systeme.js";
import {
  cleVignette, creerFileVignettes, ecrireVignetteCache, genererVignette,
  lireVignetteCache, observerVignette, viderCacheVignettes,
} from "../../packages/vignettes/index.js";
import { MODULES, moduleParDefaut } from "../../packages/convertisseur/catalogue.js";
import {
  analyserExif, analyserLrc, analyserMetadonneesAudio, balayerBibliotheque,
  cleMedia, decrireExif, extensionMedia, filtrerMedias, formaterDuree,
  grouperMedias, indexPrecedent, indexSuivant, ligneParolesA, melangerFile,
  mimeMedia, srtVersVtt, titreDepuisNom, trierMedias, typeMedia,
} from "../../packages/media/index.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("lecteur-multimedia");
const CACHE_MODULES = "pwavron-beta-convertisseur-modules-v1";
const CACHE_ARCHIVES = "pwavron-beta-archives-zip2.31.0-7z1.2.0";
const MODULES_LECTEUR = ["images", "media", "archives"];
const cachePourModule = (id) => id === "archives" ? CACHE_ARCHIVES : CACHE_MODULES;

$("version").textContent = `Canal ${libelleCanal()} · version ${VERSION}`;
$("credits-texte").textContent =
  "Inspirations fonctionnelles : Fossify Galerie pour les photos, Booming Music pour l'audio, "
  + "VLC pour la vidéo. Projet indépendant non affilié, aucun code ni asset de ces projets repris. "
  + "Snae Player (MIT) audité puis écarté comme base : application SvelteKit complète, compteur "
  + "GoatCounter et copie IndexedDB incompatibles avec le socle partagé Pwavron. "
  + "Moteurs partagés : média et archives inclus par défaut, ImageMagick optionnel via magick-wasm (Apache-2.0, délégués LGPL) pour "
  + "HEIC/TIFF, Mediabunny (MPL-2.0) pour MKV et codecs selon l'appareil, zip.js (BSD-3-Clause) "
  + "et 7z-wasm (LGPL-2.1-or-later, RAR en lecture seulement) pour les archives. "
  + "Limites : pas d'accès à la photothèque système, codecs du navigateur seulement hors module "
  + "média, pas d'équivalent VLC complet. Versions épinglées, hébergées localement, aucun CDN."
 + " Intégration système : « Ouvrir avec » sur Chrome et Edge de bureau "
  + "seulement (Android l'ignore pour les PWA), menu Partager sur Android "
  + "après installation ; une réinstallation peut être nécessaire après "
  + "une mise à jour pour que le système écrive les nouvelles associations.";

let racine = null;
let sourceBibliotheque = "aucune";
let medias = [];
let onglet = stockage.lire("onglet", "photo");
let selection = new Set();
let modeSelection = false;
let favoris = new Set(stockage.lire("favoris", []));
let historique = stockage.lire("historique", []);
let playlists = stockage.lire("playlists", {});
let positions = stockage.lire("positions", {});
let urlsObjet = new Map();
const fileVignettes = creerFileVignettes({ concurrence: 3 });
$("vignettes-vider").addEventListener("click", async () => {
  await viderCacheVignettes();
  statut("Cache des vignettes vidé.");
});
let demandeRetour = null;
const moteurs = {};

function statut(message) { const zone = $("statut"); zone.textContent = message; zone.title = message; }
function formaterPoids(octets) {
  return octets >= 1048576 ? `${(octets / 1048576).toFixed(1)} Mo`
    : `${Math.max(1, Math.round(octets / 1024))} Ko`;
}
function echapper(texte = "") {
  return String(texte).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}
function sauvegarder() {
  stockage.ecrire("favoris", [...favoris]);
  stockage.ecrire("historique", historique.slice(0, 200));
  stockage.ecrire("playlists", playlists);
  stockage.ecrire("positions", positions);
  stockage.ecrire("onglet", onglet);
}
function signaler(erreur) {
  statut(normaliserErreur(erreur).message);
}

// ---------- Dialogue maison ----------

let dialogueEnCours = null;
function dialogue({ titre, corps = "", boutons = [], champ = null }) {
  return new Promise((resoudre) => {
    dialogueEnCours = resoudre;
    $("dialogue-titre").textContent = titre;
    $("dialogue-corps").innerHTML = corps;
    const zone = $("dialogue-champ-zone");
    zone.hidden = !champ;
    if (champ) {
      $("dialogue-champ-libelle").textContent = champ.libelle;
      const entree = $("dialogue-champ");
      entree.type = champ.type ?? "text";
      entree.value = champ.valeur ?? "";
      entree.placeholder = champ.placeholder ?? "";
    }
    const zoneBoutons = $("dialogue-boutons");
    zoneBoutons.replaceChildren();
    for (const bouton of boutons) {
      const element = document.createElement("button");
      element.type = "button";
      element.textContent = bouton.libelle;
      if (bouton.danger) element.className = "danger";
      element.dataset.action = bouton.action;
      element.addEventListener("click", () => {
        const valeur = champ ? $("dialogue-champ").value : null;
        fermerDialogue();
        resoudre({ action: bouton.action, valeur });
      });
      zoneBoutons.append(element);
    }
    $("dialogue").hidden = false;
    if (champ) $("dialogue-champ").focus?.();
  });
}
function fermerDialogue() {
  $("dialogue").hidden = true;
  if ($("dialogue-champ")) $("dialogue-champ").value = "";
  dialogueEnCours = null;
}
async function confirmer(titre, corps, libelle = "Confirmer") {
  const choix = await dialogue({
    titre, corps: `<p>${echapper(corps)}</p>`,
    boutons: [
      { action: "annuler", libelle: "Annuler" },
      { action: "ok", libelle, danger: true },
    ],
  });
  return choix.action === "ok";
}

// ---------- Modules complémentaires partagés ----------

async function moduleInstalle(id) {
  try {
    const cache = await caches.open(cachePourModule(id));
    for (const fichier of MODULES[id].fichiers) {
      if (!(await cache.match(new URL(fichier, location.href)))) return false;
    }
    return true;
  } catch { return false; }
}
async function telechargerModule(id, bouton) {
  const module = MODULES[id];
  if (bouton) bouton.disabled = true;
  statut(`Téléchargement du module ${module.nom} (${formaterPoids(module.poidsOctets)})…`);
  try {
    const cache = await caches.open(cachePourModule(id));
    for (const fichier of module.fichiers) {
      const url = new URL(fichier, location.href);
      const reponse = await fetch(url, {
        cache: "no-cache", headers: { "x-pwavron-module": "telechargement" },
      });
      if (!reponse.ok) throw new Error(`Téléchargement impossible (${reponse.status}).`);
      await cache.put(url, reponse);
    }
    statut(`Module ${module.nom} installé, utilisable hors connexion.`);
  } catch (erreur) { signaler(erreur); }
  finally { if (bouton) bouton.disabled = false; afficherModules(); }
}
async function supprimerModule(id) {
  const cache = await caches.open(cachePourModule(id));
  for (const fichier of MODULES[id].fichiers) {
    await cache.delete(new URL(fichier, location.href));
  }
  delete moteurs[id];
  statut(`Module ${MODULES[id].nom} supprimé.`);
  afficherModules();
}
async function afficherModules() {
  const zone = $("modules");
  zone.replaceChildren();
  for (const id of MODULES_LECTEUR) {
    const module = MODULES[id];
    const installe = await moduleInstalle(id);
    const bloc = document.createElement("div");
    bloc.className = "module";
    const infos = document.createElement("div");
    const nom = document.createElement("div");
    nom.className = "nom"; nom.textContent = module.nom;
    const detail = document.createElement("div");
    detail.className = "infos";
    const parDefaut = moduleParDefaut(module);
    detail.textContent = `${formaterPoids(module.poidsOctets)} · ${module.licence} · ${parDefaut
      ? (installe ? "inclus par défaut, installé avec l'application" : "inclus par défaut, installation à terminer en ligne")
      : (installe ? "optionnel, installé" : "optionnel, non installé")}`;
    infos.append(nom, detail);
    const actions = document.createElement("div");
    if (!parDefaut) {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.textContent = installe ? "Supprimer" : "Télécharger";
      bouton.addEventListener("click", () =>
        installe ? supprimerModule(id) : telechargerModule(id, bouton));
      actions.append(bouton);
    }
    bloc.append(infos, actions);
    zone.append(bloc);
  }
}
async function moteur(id) {
  if (moteurs[id]) return moteurs[id];
  if (!(await moduleInstalle(id)) && moduleParDefaut(MODULES[id])) {
    await telechargerModule(id, null);
  }
  if (!(await moduleInstalle(id))) {
    $("panneau-modules").hidden = false;
    $("modules-bouton").setAttribute("aria-pressed", "true");
    afficherModules();
    throw new Error(moduleParDefaut(MODULES[id])
      ? `Module inclus « ${MODULES[id].nom} » manquant. Rouvre l'application en ligne pour terminer son installation, puis réessaie.`
      : `Module optionnel « ${MODULES[id].nom} » requis (${formaterPoids(MODULES[id].poidsOctets)}). Télécharge-le dans Modules, puis réessaie.`);
  }
  moteurs[id] = await import(new URL(MODULES[id].fichiers[0], location.href).href);
  return moteurs[id];
}
$("modules-bouton").addEventListener("click", () => {
  const ouvrir = $("panneau-modules").hidden;
  $("panneau-modules").hidden = !ouvrir;
  $("modules-bouton").setAttribute("aria-pressed", String(ouvrir));
  if (ouvrir) afficherModules();
});
$("credits-bouton").addEventListener("click", () => {
  $("panneau-modules").hidden = false;
  $("modules-bouton").setAttribute("aria-pressed", "true");
  $("credits-details").open = true;
  afficherModules();
});
$("modules-fermer").addEventListener("click", () => {
  $("panneau-modules").hidden = true;
  $("modules-bouton").setAttribute("aria-pressed", "false");
});
$("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Lecteur multimédia", [
      {
        "titre": "Voir tes photos, écouter ta musique",
        "etapes": [
          "Touche le bouton dossier en haut et choisis le dossier de tes photos ou de ta musique. Les résultats arrivent au fur et à mesure, tu peux annuler le balayage.",
          "Change d'onglet en haut : Photos, Audio, Vidéos ou Tous. La recherche est à côté des sources.",
          "Touche une photo pour la voir en plein écran : pince pour zoomer, balaye pour la suivante, double touche pour zoomer d'un coup.",
          "Touche un titre pour l'écouter. La file d'attente, les paroles et l'égaliseur sont dans le lecteur, en bas."
        ]
      },
      {
        "titre": "Retrouver et organiser",
        "etapes": [
          "Appui long sur un média, ou clic droit : favori, playlist, file d'attente, convertir, partager, corbeille.",
          "Le menu trois points change la vue et le tri, par date, nom, artiste ou album.",
          "Tu peux changer de dossier quand tu veux par le bouton dossier, rien ne t'enferme dans le premier choix."
        ]
      },
      {
        "titre": "Bon à savoir",
        "etapes": [],
        "note": "Tout reste sur ton appareil. Certains formats vidéo ou audio dépendent de ce que ton navigateur sait lire ; si un fichier ne passe pas, le Convertisseur peut le transformer."
      }
  ]);
});

// ---------- Bibliothèque ----------

async function fichierDe(item) {
  if (item.fichier) return item.fichier;
  if (item.donnees) return new File([item.donnees], item.nom, { type: mimeMedia(item.nom) });
  if (item.handle?.getFile) return item.handle.getFile();
  if (racine && item.segments) {
    const { parent, entree } = await resoudreEntree(racine, item.segments);
    return parent.lireFichier(entree);
  }
  throw new Error(`« ${item.nom} » n'est plus accessible. Recharge la bibliothèque.`);
}
async function urlDe(item, suffixe = "") {
  const cle = cleMedia(item) + suffixe;
  if (urlsObjet.has(cle)) return urlsObjet.get(cle);
  const fichier = await fichierDe(item);
  const blob = fichier.type ? fichier : new Blob([fichier], { type: mimeMedia(item.nom) });
  const url = URL.createObjectURL(blob);
  urlsObjet.set(cle, url);
  return url;
}
function libererUrls() {
  for (const url of urlsObjet.values()) URL.revokeObjectURL(url);
  urlsObjet.clear();
}

let balayageEnCours = null;
$("balayage-annuler").addEventListener("click", () => balayageEnCours?.abort());
function cleIndex(source, libelle) { return `${source}:${libelle}`; }
function lireIndex(source, libelle) {
  const index = stockage.lire("index-bibliotheque", {});
  const entree = index[cleIndex(source, libelle)];
  return Array.isArray(entree?.items) ? entree : null;
}
function ecrireIndex(source, libelle, items) {
  try {
    const index = stockage.lire("index-bibliotheque", {});
    index[cleIndex(source, libelle)] = {
      date: Date.now(),
      items: items.slice(0, 5000).map((i) => ({
        nom: i.nom, kind: "file", type: i.type, titre: i.titre,
        segments: i.segments, dossier: i.dossier, cle: i.cle,
        taille: i.taille, modifieLe: i.modifieLe, source,
      })),
    };
    // Index borné : trois dossiers récents au plus.
    const cles = Object.keys(index).sort((a, b) => (index[b].date ?? 0) - (index[a].date ?? 0));
    for (const cle of cles.slice(3)) delete index[cle];
    stockage.ecrire("index-bibliotheque", index);
  } catch { /* index optionnel, le balayage reste la source de vérité */ }
}
async function chargerRacine(nouvelleRacine, source, libelle) {
  balayageEnCours?.abort();
  const controleur = new AbortController();
  balayageEnCours = controleur;
  racine = nouvelleRacine;
  sourceBibliotheque = source;
  selection.clear(); modeSelection = false;
  libererUrls();
  const index = lireIndex(source, libelle);
  if (index?.items.length) {
    medias = index.items.map((item) => ({ ...item, source }));
    afficher();
    statut(`${medias.length} média(s) depuis l'index local, rafraîchissement en arrière-plan…`);
  } else {
    medias = [];
    afficher();
    statut(`Balayage de ${libelle}…`);
  }
  $("balayage-annuler").hidden = false;
  let resultat;
  try {
    resultat = await balayerBibliotheque(racine, {
      signal: controleur.signal,
      surProgression: ({ medias: trouves, vus }) => {
        if (balayageEnCours !== controleur) return;
        medias = trouves.map((item) => ({ ...item, source }));
        afficher();
        statut(`Balayage de ${libelle}… ${medias.length} média(s) trouvé(s), ${vus} élément(s) vus.`);
      },
    });
  } finally {
    if (balayageEnCours === controleur) {
      balayageEnCours = null;
      $("balayage-annuler").hidden = true;
    }
  }
  if (racine !== nouvelleRacine) return;
  medias = resultat.medias.map((item) => ({ ...item, source }));
  afficher();
  if (!resultat.annule) ecrireIndex(source, libelle, medias);
  // Métadonnées audio après l'affichage, jamais avant.
  void enrichirAudio().then(() => afficher());
  const compte = (type) => medias.filter((m) => m.type === type).length;
  statut(resultat.annule
    ? `Balayage annulé : ${medias.length} média(s) déjà trouvé(s) restent affichés.`
    : `${compte("photo")} photo(s), ${compte("audio")} audio(s), ${compte("video")} vidéo(s), `
      + `${compte("archive")} archive(s) depuis ${libelle}.`
      + (resultat.tronque ? " Parcours borné : bibliothèque très grande, tout n'est pas listé." : ""));
}

async function enrichirAudio() {
  const audios = medias.filter((m) => m.type === "audio").slice(0, 300);
  for (const item of audios) {
    if (item.metaChargee) continue;
    try {
      const fichier = await fichierDe(item);
      const debut = new Uint8Array(await fichier.slice(0, 8 * 1024 * 1024).arrayBuffer());
      const meta = analyserMetadonneesAudio(debut, item.nom);
      Object.assign(item, meta);
      if (meta.titre) item.titre = meta.titre;
      item.metaChargee = true;
    } catch { item.metaChargee = true; }
  }
}

async function rouvrirDossierMemorise() {
  const dossier = await relireDossierMemorise("gestionnaire-fichiers");
  if (!dossier) {
    statut("Aucun dossier mémorisé. Choisis un autre dossier pour commencer.");
    return;
  }
  if (!await demanderAutorisation(dossier.handle)) {
    statut("Autorisation refusée pour le dossier mémorisé. Choisis-le à nouveau ou choisis un autre dossier.");
    return;
  }
  await chargerRacine(dossier, "reel", dossier.nom);
}
async function choisirAutreDossier() {
  const dossier = await choisirDossier({ id: "pwavron-fichiers" });
  if (!dossier) return;
  await memoriserDossier("gestionnaire-fichiers", dossier.handle);
  await chargerRacine(dossier, "reel", dossier.nom);
}
$("source-gestionnaire").addEventListener("click", async () => {
  try {
    const choix = await dialogue({
      titre: "Source des médias",
      corps: "<p>Change de dossier quand tu veux : favoris et historique sont conservés.</p>",
      boutons: [
        { action: "autre", libelle: "Choisir un autre dossier" },
        { action: "rouvrir", libelle: "Rouvrir le dossier mémorisé" },
        { action: "gestionnaire", libelle: "Ouvrir dans le Gestionnaire de fichiers" },
        { action: "interne", libelle: "Espace interne" },
        { action: "importer", libelle: "Importer des fichiers" },
        { action: "importer-dossier", libelle: "Importer un dossier" },
        { action: "annuler", libelle: "Annuler" },
      ],
    });
    if (choix.action === "autre") await choisirAutreDossier();
    else if (choix.action === "rouvrir") await rouvrirDossierMemorise();
    else if (choix.action === "gestionnaire") location.href = "../gestionnaire-fichiers/";
    else if (choix.action === "interne") {
      await chargerRacine(await ouvrirEspaceInterne(), "interne", "l'espace interne");
    } else if (choix.action === "importer") $("entree-fichiers").click();
    else if (choix.action === "importer-dossier") $("entree-dossier").click();
  } catch (erreur) { signaler(erreur); }
});
$("source-interne").addEventListener("click", async () => {
  try { await chargerRacine(await ouvrirEspaceInterne(), "interne", "l'espace interne"); }
  catch (erreur) { signaler(erreur); }
});
$("importer").addEventListener("click", () => $("entree-fichiers").click());
$("importer-dossier").addEventListener("click", () => $("entree-dossier").click());

async function importerFichiers(fichiers) {
  const items = [];
  const compagnons = new Map();
  for (const fichier of fichiers) {
    const chemin = fichier.webkitRelativePath || fichier.name;
    const type = typeMedia(fichier.name);
    if (!type) continue;
    const item = {
      nom: fichier.name, kind: "file", type, fichier,
      titre: titreDepuisNom(fichier.name), taille: fichier.size,
      modifieLe: fichier.lastModified, segments: chemin.split("/"),
      dossier: chemin.split("/").slice(0, -1).join("/") || "Importés",
      cle: `import:${chemin}:${fichier.size}:${fichier.lastModified}`,
      source: "import",
    };
    if (type === "paroles" || type === "sous-titres") {
      const base = chemin.slice(0, -(extensionMedia(fichier.name).length + 1)).toLowerCase();
      if (!compagnons.has(base)) compagnons.set(base, {});
      compagnons.get(base)[type === "paroles" ? "parolesCompagnon" : "sousTitres"] = item;
    } else items.push(item);
  }
  for (const item of items) {
    const chemin = item.segments.join("/");
    const base = chemin.slice(0, -(extensionMedia(item.nom).length + 1)).toLowerCase();
    Object.assign(item, compagnons.get(base) ?? {});
  }
  racine = null; sourceBibliotheque = "import";
  medias = items;
  selection.clear(); modeSelection = false;
  libererUrls();
  afficher();
  void enrichirAudio().then(() => afficher());
  statut(`${items.length} média(s) importé(s), en mémoire seulement. Rien n'a été envoyé.`);
}
$("entree-fichiers").addEventListener("change", (e) => importerFichiers([...e.target.files]));
$("entree-dossier").addEventListener("change", (e) => importerFichiers([...e.target.files]));

// ---------- Affichage bibliothèque ----------

const VUES = {
  photo: [["albums", "Albums"], ["toutes", "Toutes"], ["favoris", "Favoris"]],
  audio: [["titres", "Titres"], ["albums", "Albums"], ["artistes", "Artistes"],
    ["dossiers", "Dossiers"], ["playlists", "Playlists"], ["favoris", "Favoris"],
    ["historique", "Historique"]],
  video: [["toutes", "Toutes"], ["dossiers", "Dossiers"], ["favoris", "Favoris"], ["historique", "Historique"]],
  tous: [["toutes", "Tout"], ["dossiers", "Dossiers"], ["favoris", "Favoris"], ["historique", "Historique"]],
};
function remplirVues() {
  const vue = $("vue");
  const actuelle = vue.value;
  vue.replaceChildren();
  for (const [valeur, libelle] of VUES[onglet]) {
    const option = document.createElement("option");
    option.value = valeur; option.textContent = libelle;
    vue.append(option);
  }
  vue.value = VUES[onglet].some(([v]) => v === actuelle) ? actuelle : VUES[onglet][0][0];
}
function definirOnglet(nouveau) {
  onglet = nouveau;
  for (const nom of ["photo", "audio", "video", "tous"]) {
    $(`onglet-${nom}`).setAttribute("aria-pressed", String(nom === onglet));
  }
  remplirVues();
  sauvegarder();
  afficher();
}
for (const nom of ["photo", "audio", "video", "tous"]) {
  $(`onglet-${nom}`).addEventListener("click", () => definirOnglet(nom));
}
$("recherche").addEventListener("input", afficher);
$("vue").addEventListener("change", afficher);
$("tri").addEventListener("change", afficher);

function itemsAffiches() {
  const vue = $("vue").value;
  let liste = filtrerMedias(medias, {
    type: onglet === "tous" ? "tous" : onglet,
    recherche: $("recherche").value,
    favoris: vue === "favoris" ? favoris : null,
  });
  if (vue === "historique") {
    const rang = new Map(historique.map((cle, i) => [cle, i]));
    liste = liste.filter((item) => rang.has(cleMedia(item)))
      .sort((a, b) => rang.get(cleMedia(a)) - rang.get(cleMedia(b)));
    return liste;
  }
  if (vue === "playlists") return liste.filter((item) => item.type === "audio");
  return trierMedias(liste, $("tri").value);
}

function symboleType(item) {
  return { photo: "▦", audio: "♪", video: "▶", archive: "▤" }[item.type] ?? "•";
}

function afficher() {
  const zone = $("groupes");
  zone.replaceChildren();
  const liste = itemsAffiches();
  $("vide").hidden = medias.length > 0;
  if (!liste.length && medias.length) {
    const p = document.createElement("p");
    p.className = "doux";
    p.textContent = "Rien ne correspond ici. Essaie une autre recherche ou une autre vue.";
    zone.append(p);
  }
  const vue = $("vue").value;
  let groupes;
  if (vue === "albums" && onglet === "photo") groupes = grouperMedias(liste, "dossier");
  else if (vue === "albums") groupes = grouperMedias(liste, "album");
  else if (vue === "artistes") groupes = grouperMedias(liste, "artiste");
  else if (vue === "dossiers") groupes = grouperMedias(liste, "dossier");
  else if (vue === "playlists") {
    groupes = Object.entries(playlists).map(([nom, cles]) => ({
      nom: `Playlist · ${nom}`,
      items: cles.map((cle) => liste.find((item) => cleMedia(item) === cle)).filter(Boolean),
    })).filter((g) => g.items.length);
    if (!groupes.length) {
      const p = document.createElement("p");
      p.className = "doux";
      p.textContent = "Aucune playlist pour le moment. Appui long ou clic droit sur un titre, puis « Ajouter à une playlist ».";
      zone.append(p);
    }
  } else groupes = [{ nom: "", items: liste }];

  let affichees = 0;
  for (const groupe of groupes) {
    const section = document.createElement("section");
    section.className = "groupe";
    if (groupe.nom) {
      const titre = document.createElement("h2");
      titre.textContent = `${groupe.nom} · ${groupe.items.length}`;
      section.append(titre);
    }
    const grille = document.createElement("div");
    grille.className = `grille${onglet === "photo" ? " photos" : ""}`;
    for (const item of groupe.items) {
      if (affichees >= 600) break;
      grille.append(carteMedia(item));
      affichees += 1;
    }
    section.append(grille);
    zone.append(section);
  }
  if (liste.length > affichees) {
    const p = document.createElement("p");
    p.className = "doux";
    p.textContent = `${affichees} éléments affichés sur ${liste.length} : affine la recherche pour protéger la mémoire.`;
    zone.append(p);
  }
  afficherSelection();
}

function carteMedia(item) {
  const carte = document.createElement("button");
  carte.type = "button";
  carte.className = `carte${selection.has(cleMedia(item)) ? " selectionnee" : ""}`;
  carte.dataset.appuiLong = "personnalise";
  carte.setAttribute("aria-label", `${item.titre || item.nom}, ${item.type}`);
  carte.title = item.nom;
  const visuel = document.createElement("span");
  visuel.className = "visuel";
  visuel.textContent = symboleType(item);
  if (item.type === "photo" && !["heic", "heif", "tiff", "tif"].includes(extensionMedia(item.nom))) {
    // Vignette réduite, visible seulement, cache local : jamais
    // l'image pleine résolution pour une carte.
    const cle = cleVignette(item, 320);
    observerVignette(visuel, () => {
      fileVignettes.demander(cle, async () => {
        let blob = await lireVignetteCache(cle);
        if (!blob) {
          blob = await genererVignette(await fichierDe(item), { taillePx: 320 });
          void ecrireVignetteCache(cle, blob);
        }
        if (!blob || !visuel.isConnected) return;
        const image = document.createElement("img");
        image.alt = "";
        image.loading = "lazy";
        image.decoding = "async";
        image.src = URL.createObjectURL(blob);
        visuel.replaceChildren(image);
      }).catch(() => {});
    }, () => fileVignettes.annuler(cle));
  } else if (item.type === "audio" && item.pochette) {
    const image = document.createElement("img");
    image.alt = "";
    image.src = URL.createObjectURL(new Blob([item.pochette.donnees], { type: item.pochette.mime }));
    visuel.replaceChildren(image);
  }
  const nom = document.createElement("span");
  nom.className = "nom";
  nom.textContent = item.titre || item.nom;
  const infos = document.createElement("span");
  infos.className = "infos";
  infos.textContent = item.type === "audio"
    ? [item.artiste, item.album].filter(Boolean).join(" · ") || item.dossier
    : `${item.dossier} · ${formaterTaille(item.taille)}`;
  carte.append(visuel, nom, infos);
  if (favoris.has(cleMedia(item))) {
    const marque = document.createElement("span");
    marque.className = "favori-marque"; marque.textContent = "♥";
    carte.append(marque);
  }
  if (modeSelection) {
    const coche = document.createElement("input");
    coche.type = "checkbox"; coche.className = "coche";
    coche.checked = selection.has(cleMedia(item));
    coche.setAttribute("aria-label", `Sélectionner ${item.nom}`);
    carte.append(coche);
  }
  let minuteur = null, appuiLong = false;
  carte.addEventListener("pointerdown", () => {
    appuiLong = false;
    minuteur = setTimeout(() => {
      appuiLong = true;
      navigator.vibrate?.(15);
      menuMedia(item);
    }, 550);
  });
  for (const evenement of ["pointerup", "pointercancel", "pointerleave"]) {
    carte.addEventListener(evenement, () => clearTimeout(minuteur));
  }
  carte.addEventListener("contextmenu", (evenement) => {
    evenement.preventDefault();
    menuMedia(item);
  });
  carte.addEventListener("click", () => {
    if (appuiLong) { appuiLong = false; return; }
    if (modeSelection) {
      const cle = cleMedia(item);
      selection.has(cle) ? selection.delete(cle) : selection.add(cle);
      afficher();
      return;
    }
    ouvrirMedia(item);
  });
  return carte;
}

function afficherSelection() {
  $("barre-selection").hidden = selection.size === 0;
  $("selection-info").textContent = selection.size
    ? `${selection.size} élément${selection.size > 1 ? "s" : ""} sélectionné${selection.size > 1 ? "s" : ""}` : "";
}
function itemsSelectionnes() {
  return medias.filter((item) => selection.has(cleMedia(item)));
}
$("sel-annuler").addEventListener("click", () => {
  selection.clear(); modeSelection = false; afficher();
});
$("sel-favori").addEventListener("click", () => {
  for (const item of itemsSelectionnes()) favoris.add(cleMedia(item));
  sauvegarder(); afficher(); statut("Sélection ajoutée aux favoris.");
});
$("sel-file").addEventListener("click", () => {
  const audios = itemsSelectionnes().filter((i) => i.type === "audio");
  if (!audios.length) { statut("La file d'attente ne prend que de l'audio."); return; }
  ajouterAFile(audios);
});
$("sel-playlist").addEventListener("click", () => ajouterAPlaylist(itemsSelectionnes()));
$("sel-convertir").addEventListener("click", () => convertirItems(itemsSelectionnes()));
$("sel-partager").addEventListener("click", async () => {
  for (const item of itemsSelectionnes()) await partagerItem(item);
});
$("sel-supprimer").addEventListener("click", () => supprimerItems(itemsSelectionnes()));

// ---------- Actions communes ----------

function noterHistorique(item) {
  const cle = cleMedia(item);
  historique = [cle, ...historique.filter((c) => c !== cle)].slice(0, 200);
  sauvegarder();
}
function basculerFavori(item) {
  const cle = cleMedia(item);
  favoris.has(cle) ? favoris.delete(cle) : favoris.add(cle);
  sauvegarder(); afficher();
  statut(favoris.has(cle) ? "Ajouté aux favoris." : "Retiré des favoris.");
  return favoris.has(cle);
}
async function partagerItem(item) {
  try {
    const fichier = await fichierDe(item);
    const propre = fichier.name === item.nom ? fichier
      : new File([fichier], item.nom, { type: mimeMedia(item.nom) });
    if (!await partagerFichier(propre, item.nom)) {
      exporterFichier(propre, item.nom);
      statut("Partage indisponible ici : export lancé à la place.");
    }
  } catch (erreur) { signaler(erreur); }
}
async function exporterItem(item) {
  try { exporterFichier(await fichierDe(item), item.nom); statut("Export lancé."); }
  catch (erreur) { signaler(erreur); }
}
async function supprimerItems(items) {
  if (!items.length) return;
  const avecRacine = items.filter((i) => racine && i.segments && i.source !== "import" && i.source !== "archive");
  const ok = await confirmer("Mettre à la corbeille ?",
    avecRacine.length
      ? `${items.length} élément(s) iront dans la corbeille du dossier ouvert. Rien n'est détruit définitivement.`
      : `${items.length} élément(s) importés seront retirés de la bibliothèque en mémoire.`,
    "Mettre à la corbeille");
  if (!ok) return;
  try {
    for (const item of avecRacine) await mettreALaCorbeille(racine, item.segments);
    const cles = new Set(items.map(cleMedia));
    medias = medias.filter((item) => !cles.has(cleMedia(item)));
    selection.clear(); modeSelection = false;
    await retirerDesVues(cles);
    afficher();
    statut("Déplacé vers la corbeille du Gestionnaire.");
  } catch (erreur) { signaler(erreur); }
}
// Après une mise à la corbeille, les vues ouvertes tenaient encore des
// instantanés (photosCourantes, videosCourantes, fileAudio) et le DOM
// de la visionneuse : l'image supprimée restait affichée. On purge
// tout l'état dérivé et on navigue vers l'élément suivant, ou on
// ferme la vue s'il n'en reste aucun.
async function retirerDesVues(cles) {
  for (const cle of cles) { favoris.delete(cle); delete positions[cle]; }
  historique = historique.filter((cle) => !cles.has(cle));
  for (const nom of Object.keys(playlists)) {
    playlists[nom] = playlists[nom].filter((cle) => !cles.has(cle));
  }
  sauvegarder();

  const photoAffichee = photosCourantes[photoIndex];
  photosCourantes = photosCourantes.filter((item) => !cles.has(cleMedia(item)));
  if (photoAffichee && cles.has(cleMedia(photoAffichee))) {
    if (!photosCourantes.length) {
      arreterDiaporama();
      $("photo-image").src = "";
      $("photo-titre").textContent = "";
      $("photo-compteur").textContent = "";
      $("visionneuse-photo").hidden = true;
    } else {
      photoIndex = Math.min(photoIndex, photosCourantes.length - 1);
      await afficherPhoto();
    }
  } else if (photosCourantes.length) {
    photoIndex = Math.min(photoIndex, photosCourantes.length - 1);
    $("photo-compteur").textContent = `${photoIndex + 1} / ${photosCourantes.length}`;
  }

  const videoAffichee = videosCourantes[videoIndex];
  videosCourantes = videosCourantes.filter((item) => !cles.has(cleMedia(item)));
  if (videoAffichee && cles.has(cleMedia(videoAffichee))) {
    $("video").pause();
    if (!videosCourantes.length) {
      $("video").src = "";
      $("video-titre").textContent = "";
      $("video-compteur").textContent = "";
      $("visionneuse-video").hidden = true;
    } else {
      videoIndex = Math.min(videoIndex, videosCourantes.length - 1);
      await afficherVideo();
    }
  } else if (videosCourantes.length) {
    videoIndex = Math.min(videoIndex, videosCourantes.length - 1);
    $("video-compteur").textContent = `${videoIndex + 1} / ${videosCourantes.length}`;
  }

  const audioEnCours = fileAudio[indexAudio];
  fileAudio = fileAudio.filter((item) => !cles.has(cleMedia(item)));
  if (audioEnCours && cles.has(cleMedia(audioEnCours))) {
    const audio = $("audio");
    audio.pause();
    audio.src = "";
    if (!fileAudio.length) {
      indexAudio = -1;
      $("lecteur-audio").hidden = true;
      $("audio-titre").textContent = "Aucun titre";
      $("audio-artiste").textContent = "";
    } else {
      indexAudio = Math.min(indexAudio, fileAudio.length - 1);
      const suivant = fileAudio[indexAudio];
      $("audio-titre").textContent = suivant.titre || suivant.nom;
      $("audio-artiste").textContent =
        [suivant.artiste, suivant.album].filter(Boolean).join(" · ") || suivant.dossier;
      $("panneau-audio-titre").textContent = suivant.titre || suivant.nom;
      audio.src = await urlDe(suivant);
    }
  } else if (fileAudio.length) {
    indexAudio = Math.min(indexAudio, fileAudio.length - 1);
  }
  ordreAleatoire = aleatoire && fileAudio.length
    ? melangerFile(fileAudio, Math.max(0, indexAudio)) : null;
  afficherFile();
}
async function ajouterAPlaylist(items) {
  const audios = items.filter((i) => i.type === "audio");
  if (!audios.length) { statut("Les playlists ne prennent que de l'audio."); return; }
  const noms = Object.keys(playlists);
  const choix = await dialogue({
    titre: "Ajouter à une playlist",
    corps: noms.length
      ? `<p>Playlists existantes : ${echapper(noms.join(", "))}. Écris un nom existant ou nouveau.</p>`
      : "<p>Écris le nom de la nouvelle playlist.</p>",
    champ: { libelle: "Nom de la playlist", valeur: noms[0] ?? "Ma playlist" },
    boutons: [{ action: "annuler", libelle: "Annuler" }, { action: "ok", libelle: "Ajouter" }],
  });
  if (choix.action !== "ok") return;
  const nom = choix.valeur.trim();
  if (!nom) { statut("Nom de playlist vide."); return; }
  playlists[nom] = [...new Set([...(playlists[nom] ?? []), ...audios.map(cleMedia)])];
  sauvegarder(); afficher();
  statut(`${audios.length} titre(s) ajouté(s) à « ${nom} ».`);
}
async function convertirItems(items, action = "convertir") {
  const fichiers = items.filter((i) => i.type !== "archive");
  if (!fichiers.length) { statut("Rien à convertir dans la sélection."); return; }
  try {
    const entrees = [];
    let source = sourceBibliotheque;
    for (const item of fichiers) {
      if (item.segments && source !== "import" && source !== "archive") {
        entrees.push({ nom: item.nom, kind: "file", segments: item.segments });
      } else {
        // Import ou archive : copie explicite dans l'espace interne pour
        // que le Convertisseur puisse rouvrir le fichier par segments.
        const interne = await ouvrirEspaceInterne();
        const dossier = await interne.sousDossier("Media-imports", { creer: true });
        let nom = item.nom, suffixe = 2;
        while (await dossier.existe(nom)) {
          const point = item.nom.lastIndexOf(".");
          nom = point > 0 ? `${item.nom.slice(0, point)} (${suffixe++})${item.nom.slice(point)}`
            : `${item.nom} (${suffixe++})`;
        }
        await dossier.ecrireFichier(nom, await fichierDe(item));
        entrees.push({ nom, kind: "file", segments: ["Media-imports", nom] });
        source = "interne";
      }
    }
    lancerActionInterApp(action, entrees, {
      source, racineNom: racine?.nom ?? "Espace interne", pile: [],
      retour: { app: "lecteur-multimedia", url: "../lecteur-multimedia/", pile: [] },
    });
  } catch (erreur) { signaler(erreur); }
}

async function informationsItem(item) {
  const lignes = [
    ["Nom", item.nom], ["Type", item.type], ["Dossier", item.dossier],
    ["Taille", formaterTaille(item.taille)],
  ];
  if (item.modifieLe) lignes.push(["Modifié le", new Date(item.modifieLe).toLocaleString("fr-FR")]);
  if (item.artiste) lignes.push(["Artiste", item.artiste]);
  if (item.album) lignes.push(["Album", item.album]);
  if (item.piste) lignes.push(["Piste", String(item.piste)]);
  if (item.annee) lignes.push(["Année", String(item.annee)]);
  if (item.genre) lignes.push(["Genre", item.genre]);
  if (item.type === "photo") {
    try {
      const fichier = await fichierDe(item);
      const octets = new Uint8Array(await fichier.slice(0, 2 * 1024 * 1024).arrayBuffer());
      lignes.push(...decrireExif(analyserExif(octets)));
    } catch { /* EXIF optionnel */ }
  }
  if (item.type === "video") {
    const video = $("video");
    if (video.textTracks?.length) {
      lignes.push(["Pistes de sous-titres intégrées",
        [...video.textTracks].map((p) => p.label || p.language || p.kind).join(", ")]);
    }
    lignes.push(["Codecs", "Selon le navigateur ; MKV via le module média si le natif échoue. Pas d'équivalent VLC complet."]);
  }
  await dialogue({
    titre: "Informations",
    corps: `<dl>${lignes.map(([k, v]) => `<dt>${echapper(k)}</dt><dd>${echapper(v)}</dd>`).join("")}</dl>`,
    boutons: [{ action: "fermer", libelle: "Fermer" }],
  });
}

async function menuMedia(item) {
  const boutons = [];
  const ajouter = (action, libelle, danger = false) => boutons.push({ action, libelle, danger });
  if (item.type === "archive") ajouter("archive", "Ouvrir l’archive");
  else ajouter("ouvrir", item.type === "photo" ? "Voir" : "Lire");
  ajouter("favori", favoris.has(cleMedia(item)) ? "Retirer des favoris" : "Ajouter aux favoris");
  if (item.type === "audio") {
    ajouter("file", "Ajouter à la file");
    ajouter("playlist", "Ajouter à une playlist");
  }
  ajouter("selectionner", "Sélectionner");
  ajouter("infos", "Informations");
  ajouter("partager", "Partager");
  ajouter("exporter", "Exporter");
  if (["photo", "video"].includes(item.type)) ajouter("editer-media", "Retoucher");
  if (item.type !== "archive") ajouter("convertir", "Convertir");
  ajouter("supprimer", "Mettre à la corbeille", true);
  ajouter("fermer", "Fermer");
  const choix = await dialogue({
    titre: item.titre || item.nom,
    corps: `<p>${echapper(item.nom)} · ${echapper(item.dossier)} · ${echapper(formaterTaille(item.taille))}</p>`,
    boutons,
  });
  try {
    if (choix.action === "ouvrir") ouvrirMedia(item);
    else if (choix.action === "archive") await ouvrirArchive(item);
    else if (choix.action === "favori") basculerFavori(item);
    else if (choix.action === "file") ajouterAFile([item]);
    else if (choix.action === "playlist") await ajouterAPlaylist([item]);
    else if (choix.action === "selectionner") {
      modeSelection = true; selection.add(cleMedia(item)); afficher();
    } else if (choix.action === "infos") await informationsItem(item);
    else if (choix.action === "partager") await partagerItem(item);
    else if (choix.action === "exporter") await exporterItem(item);
    else if (choix.action === "editer-media") await convertirItems([item], "editer-media");
    else if (choix.action === "convertir") await convertirItems([item]);
    else if (choix.action === "supprimer") await supprimerItems([item]);
  } catch (erreur) { signaler(erreur); }
}

function ouvrirMedia(item) {
  noterHistorique(item);
  if (item.type === "photo") ouvrirPhoto(item);
  else if (item.type === "audio") lireAudio(item, { nouvelleFile: true });
  else if (item.type === "video") ouvrirVideo(item);
  else if (item.type === "archive") ouvrirArchive(item);
}

// ---------- Archives ----------

async function ouvrirArchive(item, motDePasse = "") {
  try {
    const archives = await import("../../packages/archives/index.js");
    if (!(await moduleInstalle("archives"))) await telechargerModule("archives", null);
    if (!(await moduleInstalle("archives"))) {
      $("panneau-modules").hidden = false;
      afficherModules();
      statut("Module archives inclus manquant. Rouvre l'application en ligne pour terminer son installation, puis rouvre l'archive.");
      return;
    }
    const fichier = await fichierDe(item);
    const octets = new Uint8Array(await fichier.arrayBuffer());
    let resultat;
    try {
      resultat = await archives.extraireArchive(octets, item.nom,
        motDePasse ? { motDePasse } : {});
    } catch (erreur) {
      if (/mot de passe/i.test(erreur.message) && !motDePasse) {
        const choix = await dialogue({
          titre: "Archive protégée",
          corps: "<p>Cette archive demande un mot de passe. Il ne sera ni stocké ni journalisé.</p>",
          champ: { libelle: "Mot de passe", type: "password" },
          boutons: [{ action: "annuler", libelle: "Annuler" }, { action: "ok", libelle: "Ouvrir" }],
        });
        if (choix.action === "ok") return ouvrirArchive(item, choix.valeur);
        return;
      }
      throw erreur;
    }
    const items = [];
    const compagnons = new Map();
    for (const entree of resultat.entrees) {
      if (entree.dossier) continue;
      const type = typeMedia(entree.nom);
      if (!type || type === "archive") continue;
      const media = {
        nom: entree.nom, kind: "file", type, donnees: entree.donnees,
        titre: titreDepuisNom(entree.nom), taille: entree.taille,
        modifieLe: entree.modifieLe ? new Date(entree.modifieLe).getTime() : 0,
        segments: entree.chemin.split("/"),
        dossier: entree.chemin.split("/").slice(0, -1).join("/") || item.nom,
        cle: `archive:${item.nom}:${entree.chemin}`, source: "archive",
      };
      if (type === "paroles" || type === "sous-titres") {
        const base = entree.chemin.slice(0, -(extensionMedia(entree.nom).length + 1)).toLowerCase();
        if (!compagnons.has(base)) compagnons.set(base, {});
        compagnons.get(base)[type === "paroles" ? "parolesCompagnon" : "sousTitres"] = media;
      } else items.push(media);
    }
    for (const media of items) {
      const chemin = media.segments.join("/");
      const base = chemin.slice(0, -(extensionMedia(media.nom).length + 1)).toLowerCase();
      Object.assign(media, compagnons.get(base) ?? {});
    }
    racine = null; sourceBibliotheque = "archive";
    medias = items;
    selection.clear(); modeSelection = false;
    libererUrls();
    await enrichirAudio();
    afficher();
    statut(`${items.length} média(s) lu(s) dans ${item.nom}, sans extraction sur le disque.`);
  } catch (erreur) { signaler(erreur); }
}

// ---------- Photo ----------

let photosCourantes = [], photoIndex = 0, photoZoom = 1, photoRotation = 0;
let diaporamaMinuteur = null;

async function urlPhoto(item) {
  const ext = extensionMedia(item.nom);
  if (!["heic", "heif", "tiff", "tif"].includes(ext)) return urlDe(item);
  const magick = await moteur("images");
  if (!moteurs.imagesPret) {
    const wasm = await (await fetch(new URL(MODULES.images.fichiers[1], location.href))).arrayBuffer();
    await magick.initializeImageMagick(new Uint8Array(wasm));
    moteurs.imagesPret = true;
  }
  const fichier = await fichierDe(item);
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const png = magick.ImageMagick.read(octets, (image) =>
    image.write(magick.MagickFormat.Png, (donnees) => donnees.slice()));
  const url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
  urlsObjet.set(cleMedia(item) + ":png", url);
  return url;
}

async function afficherPhoto() {
  const item = photosCourantes[photoIndex];
  if (!item) return;
  $("photo-titre").textContent = item.titre || item.nom;
  $("photo-compteur").textContent = `${photoIndex + 1} / ${photosCourantes.length}`;
  $("photo-favori").setAttribute("aria-pressed", String(favoris.has(cleMedia(item))));
  $("photo-erreur").hidden = true;
  photoZoom = 1; photoRotation = 0;
  appliquerPhotoTransform();
  try {
    $("photo-image").src = await urlPhoto(item);
    $("photo-image").alt = item.nom;
  } catch (erreur) {
    $("photo-erreur").textContent = normaliserErreur(erreur).message;
    $("photo-erreur").hidden = false;
  }
  noterHistorique(item);
}
function appliquerPhotoTransform() {
  $("photo-image").style.transform = `scale(${photoZoom}) rotate(${photoRotation}deg)`;
}
function ouvrirPhoto(item) {
  photosCourantes = itemsAffiches().filter((m) => m.type === "photo");
  if (!photosCourantes.some((m) => cleMedia(m) === cleMedia(item))) {
    photosCourantes = medias.filter((m) => m.type === "photo");
  }
  photoIndex = Math.max(0, photosCourantes.findIndex((m) => cleMedia(m) === cleMedia(item)));
  $("visionneuse-photo").hidden = false;
  afficherPhoto();
}
function fermerPhoto() {
  arreterDiaporama();
  $("visionneuse-photo").hidden = true;
}
function photoVoisine(pas) {
  if (!photosCourantes.length) return;
  photoIndex = (photoIndex + pas + photosCourantes.length) % photosCourantes.length;
  afficherPhoto();
}
function arreterDiaporama() {
  clearInterval(diaporamaMinuteur);
  diaporamaMinuteur = null;
  $("photo-diaporama").setAttribute("aria-pressed", "false");
}
$("photo-fermer").addEventListener("click", fermerPhoto);
$("photo-precedente").addEventListener("click", () => photoVoisine(-1));
$("photo-suivante").addEventListener("click", () => photoVoisine(1));
$("photo-zoom-plus").addEventListener("click", () => {
  photoZoom = Math.min(6, photoZoom * 1.35); appliquerPhotoTransform();
});
$("photo-zoom-moins").addEventListener("click", () => {
  photoZoom = Math.max(1, photoZoom / 1.35); appliquerPhotoTransform();
});
$("photo-rotation").addEventListener("click", () => {
  photoRotation = (photoRotation + 90) % 360; appliquerPhotoTransform();
});
$("photo-favori").addEventListener("click", () => {
  const item = photosCourantes[photoIndex];
  if (item) $("photo-favori").setAttribute("aria-pressed", String(basculerFavori(item)));
});
$("photo-menu").addEventListener("click", () => {
  const item = photosCourantes[photoIndex];
  if (item) menuMedia(item);
});
$("photo-diaporama").addEventListener("click", () => {
  if (diaporamaMinuteur) { arreterDiaporama(); return; }
  $("photo-diaporama").setAttribute("aria-pressed", "true");
  diaporamaMinuteur = setInterval(() => photoVoisine(1), 3500);
});

// Gestes photo : pincé, double toucher, balayage.
{
  const scene = $("photo-scene");
  const pointeurs = new Map();
  let distanceDepart = 0, zoomDepart = 1, xDepart = null, dernierToucher = 0;
  scene.addEventListener("pointerdown", (e) => {
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      distanceDepart = Math.hypot(a.x - b.x, a.y - b.y);
      zoomDepart = photoZoom;
    }
    xDepart = e.clientX;
  });
  scene.addEventListener("pointermove", (e) => {
    if (!pointeurs.has(e.pointerId)) return;
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointeurs.size === 2 && distanceDepart) {
      const [a, b] = [...pointeurs.values()];
      photoZoom = Math.max(1, Math.min(6, zoomDepart * Math.hypot(a.x - b.x, a.y - b.y) / distanceDepart));
      appliquerPhotoTransform();
    }
  });
  const relacher = (e) => {
    const etaitSeul = pointeurs.size === 1;
    pointeurs.delete(e.pointerId);
    if (!etaitSeul) return;
    const maintenant = Date.now();
    if (maintenant - dernierToucher < 320) {
      photoZoom = photoZoom > 1 ? 1 : 2.5;
      appliquerPhotoTransform();
      dernierToucher = 0;
      return;
    }
    dernierToucher = maintenant;
    if (xDepart !== null && Math.abs(e.clientX - xDepart) > 55 && photoZoom === 1) {
      photoVoisine(e.clientX < xDepart ? 1 : -1);
    }
    xDepart = null;
  };
  scene.addEventListener("pointerup", relacher);
  scene.addEventListener("pointercancel", relacher);
  scene.addEventListener("dblclick", () => {
    photoZoom = photoZoom > 1 ? 1 : 2.5;
    appliquerPhotoTransform();
  });
}

// ---------- Audio ----------

let fileAudio = [], indexAudio = -1, ordreAleatoire = null;
let aleatoire = false, repetition = "aucune";
let parolesLignes = [], parolesBrutes = "";
let contexteAudio = null, filtresEq = null, minuteurSommeil = null;

function ajouterAFile(items, { lire = false } = {}) {
  const audios = items.filter((i) => i.type === "audio");
  if (!audios.length) { statut("La file d'attente ne prend que de l'audio."); return; }
  const debut = fileAudio.length;
  fileAudio.push(...audios);
  ordreAleatoire = aleatoire ? melangerFile(fileAudio, Math.max(0, indexAudio)) : null;
  afficherFile();
  statut(`${audios.length} titre(s) ajouté(s) à la file.`);
  if (lire || indexAudio < 0) lireAudioIndex(debut);
}
function afficherFile() {
  const zone = $("file-attente");
  zone.replaceChildren();
  fileAudio.forEach((item, index) => {
    const li = document.createElement("li");
    li.className = index === indexAudio ? "active" : "";
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = `${item.titre || item.nom}${item.artiste ? ` · ${item.artiste}` : ""}`;
    bouton.addEventListener("click", () => lireAudioIndex(index));
    li.append(bouton);
    zone.append(li);
  });
  if (!fileAudio.length) {
    const li = document.createElement("li");
    li.textContent = "File vide.";
    zone.append(li);
  }
}
async function chargerParoles(item) {
  // Le .lrc voisin (synchronisé) prime ; sinon paroles intégrées aux tags.
  parolesLignes = []; parolesBrutes = "";
  if (item.parolesCompagnon) {
    try {
      const fichier = await fichierDe(item.parolesCompagnon);
      parolesBrutes = await fichier.text();
      parolesLignes = analyserLrc(parolesBrutes);
    } catch { /* repli sur les paroles intégrées ci-dessous */ }
  }
  if (!parolesBrutes && typeof item.paroles === "string") {
    parolesBrutes = item.paroles;
    if (/\[\d+:\d+/.test(item.paroles)) parolesLignes = analyserLrc(item.paroles);
  }
  afficherParoles(0);
}
function afficherParoles(secondes) {
  const zone = $("paroles");
  zone.replaceChildren();
  if (parolesLignes.length) {
    const active = ligneParolesA(parolesLignes, secondes);
    parolesLignes.forEach((ligne, index) => {
      const div = document.createElement("div");
      div.className = index === active ? "active" : "";
      div.textContent = ligne.texte || "♪";
      zone.append(div);
    });
  } else {
    zone.textContent = parolesBrutes
      || "Aucune parole intégrée ni fichier .lrc à côté du titre.";
  }
}
function preparerEgaliseur() {
  if (contexteAudio || typeof AudioContext === "undefined") return;
  try {
    contexteAudio = new AudioContext();
    const source = contexteAudio.createMediaElementSource($("audio"));
    const graves = contexteAudio.createBiquadFilter();
    graves.type = "lowshelf"; graves.frequency.value = 200;
    const mediums = contexteAudio.createBiquadFilter();
    mediums.type = "peaking"; mediums.frequency.value = 1000;
    const aigus = contexteAudio.createBiquadFilter();
    aigus.type = "highshelf"; aigus.frequency.value = 4000;
    source.connect(graves).connect(mediums).connect(aigus).connect(contexteAudio.destination);
    filtresEq = { graves, mediums, aigus };
    appliquerEgaliseur();
  } catch { contexteAudio = null; }
}
function appliquerEgaliseur() {
  if (!filtresEq) return;
  filtresEq.graves.gain.value = Number($("eq-graves").value);
  filtresEq.mediums.gain.value = Number($("eq-mediums").value);
  filtresEq.aigus.gain.value = Number($("eq-aigus").value);
}
for (const id of ["eq-graves", "eq-mediums", "eq-aigus"]) {
  $(id).addEventListener("input", appliquerEgaliseur);
}
$("eq-reinitialiser").addEventListener("click", () => {
  for (const id of ["eq-graves", "eq-mediums", "eq-aigus"]) $(id).value = "0";
  appliquerEgaliseur();
  statut("Égaliseur réinitialisé.");
});

async function lireAudio(item, { nouvelleFile = false } = {}) {
  if (nouvelleFile) {
    const visibles = itemsAffiches().filter((m) => m.type === "audio");
    fileAudio = visibles.some((m) => cleMedia(m) === cleMedia(item)) ? visibles : [item];
    indexAudio = fileAudio.findIndex((m) => cleMedia(m) === cleMedia(item));
    ordreAleatoire = aleatoire ? melangerFile(fileAudio, indexAudio) : null;
  }
  await lireAudioIndex(indexAudio >= 0 ? indexAudio : 0, item);
}
async function lireAudioIndex(index, itemForce = null) {
  const item = itemForce ?? fileAudio[index];
  if (!item) return;
  indexAudio = index;
  $("lecteur-audio").hidden = false;
  $("audio-titre").textContent = item.titre || item.nom;
  $("audio-artiste").textContent = [item.artiste, item.album].filter(Boolean).join(" · ") || item.dossier;
  $("panneau-audio-titre").textContent = item.titre || item.nom;
  const pochette = $("audio-pochette");
  if (item.pochette) {
    pochette.src = URL.createObjectURL(new Blob([item.pochette.donnees], { type: item.pochette.mime }));
    pochette.hidden = false;
  } else pochette.hidden = true;
  afficherFile();
  await chargerParoles(item);
  try {
    const audio = $("audio");
    audio.src = await urlDe(item);
    audio.playbackRate = Number($("audio-vitesse").value);
    audio.volume = Number($("audio-volume").value) / 100;
    const reprise = positions[cleMedia(item)];
    if (reprise > 5) {
      audio.addEventListener("loadedmetadata", () => {
        if (reprise < audio.duration - 5) audio.currentTime = reprise;
      }, { once: true });
    }
    preparerEgaliseur();
    await contexteAudio?.resume?.();
    await audio.play();
    noterHistorique(item);
    majMediaSession(item);
  } catch (erreur) {
    statut(`Lecture impossible pour ${item.nom} : codec non décodable par ce navigateur. Convertir reste disponible.`);
  }
}
function majMediaSession(item) {
  if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.titre || item.nom, artist: item.artiste ?? "", album: item.album ?? "",
    });
    navigator.mediaSession.setActionHandler("play", () => $("audio").play());
    navigator.mediaSession.setActionHandler("pause", () => $("audio").pause());
    navigator.mediaSession.setActionHandler("previoustrack", () => audioVoisin(-1));
    navigator.mediaSession.setActionHandler("nexttrack", () => audioVoisin(1));
    navigator.mediaSession.setActionHandler("seekbackward", () => { $("audio").currentTime -= 10; });
    navigator.mediaSession.setActionHandler("seekforward", () => { $("audio").currentTime += 10; });
  } catch { /* Media Session partielle */ }
}
function audioVoisin(pas) {
  const suivant = pas > 0
    ? indexSuivant(fileAudio, indexAudio, { repetition, aleatoire, ordre: ordreAleatoire })
    : indexPrecedent(fileAudio, indexAudio, { repetition, aleatoire, ordre: ordreAleatoire });
  if (suivant >= 0) lireAudioIndex(suivant);
}
$("audio-lecture").addEventListener("click", async () => {
  const audio = $("audio");
  if (audio.paused) { preparerEgaliseur(); await contexteAudio?.resume?.(); await audio.play().catch(() => {}); }
  else audio.pause();
});
$("audio-precedent").addEventListener("click", () => {
  if ($("audio").currentTime > 4) $("audio").currentTime = 0;
  else audioVoisin(-1);
});
$("audio-suivant").addEventListener("click", () => audioVoisin(1));
$("audio-aleatoire").addEventListener("click", () => {
  aleatoire = !aleatoire;
  $("audio-aleatoire").setAttribute("aria-pressed", String(aleatoire));
  ordreAleatoire = aleatoire ? melangerFile(fileAudio, Math.max(0, indexAudio)) : null;
  statut(aleatoire ? "Lecture aléatoire activée." : "Lecture aléatoire désactivée.");
});
$("audio-repetition").addEventListener("click", () => {
  repetition = repetition === "aucune" ? "toutes" : repetition === "toutes" ? "une" : "aucune";
  $("audio-repetition").setAttribute("aria-pressed", String(repetition !== "aucune"));
  $("audio-repetition-badge").textContent = repetition === "une" ? "1" : "";
  statut(repetition === "aucune" ? "Répétition désactivée."
    : repetition === "toutes" ? "Répéter la file." : "Répéter ce titre.");
});
$("audio-seek").addEventListener("input", () => {
  const audio = $("audio");
  if (Number.isFinite(audio.duration) && audio.duration > 0) {
    audio.currentTime = Number($("audio-seek").value) / 1000 * audio.duration;
  }
});
$("audio-vitesse").addEventListener("change", () => {
  $("audio").playbackRate = Number($("audio-vitesse").value);
});
$("audio-volume").addEventListener("input", () => {
  $("audio").volume = Number($("audio-volume").value) / 100;
});
$("audio-sommeil").addEventListener("change", () => {
  clearTimeout(minuteurSommeil);
  const minutes = Number($("audio-sommeil").value);
  if (minutes) {
    minuteurSommeil = setTimeout(() => {
      $("audio").pause();
      statut("Minuteur de sommeil : lecture mise en pause.");
    }, minutes * 60 * 1000);
    statut(`Minuteur de sommeil : pause dans ${minutes} min.`);
  } else statut("Minuteur de sommeil désactivé.");
});
$("audio-details-bouton").addEventListener("click", () => {
  const ouvrir = $("panneau-audio").hidden;
  $("panneau-audio").hidden = !ouvrir;
  $("audio-details-bouton").setAttribute("aria-pressed", String(ouvrir));
  afficherFile();
});
$("panneau-audio-fermer").addEventListener("click", () => {
  $("panneau-audio").hidden = true;
  $("audio-details-bouton").setAttribute("aria-pressed", "false");
});
$("file-vider").addEventListener("click", () => {
  fileAudio = []; indexAudio = -1; ordreAleatoire = null;
  afficherFile(); statut("File d'attente vidée.");
});
{
  const audio = $("audio");
  audio.addEventListener("play", () => { $("audio-lecture-icone").setAttribute("d", "M7 4h4v16H7zM13 4h4v16h-4z"); });
  audio.addEventListener("pause", () => { $("audio-lecture-icone").setAttribute("d", "M7 4l13 8-13 8Z"); });
  audio.addEventListener("loadedmetadata", () => {
    $("audio-duree").textContent = formaterDuree(audio.duration);
  });
  audio.addEventListener("timeupdate", () => {
    $("audio-temps").textContent = formaterDuree(audio.currentTime);
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      $("audio-seek").value = String(Math.round(audio.currentTime / audio.duration * 1000));
    }
    const item = fileAudio[indexAudio];
    if (item && Math.floor(audio.currentTime) % 5 === 0) {
      positions[cleMedia(item)] = audio.currentTime;
      sauvegarder();
    }
    if (parolesLignes.length && !$("panneau-audio").hidden) afficherParoles(audio.currentTime);
  });
  audio.addEventListener("ended", () => {
    const item = fileAudio[indexAudio];
    if (item) { delete positions[cleMedia(item)]; sauvegarder(); }
    if (repetition === "une") { audio.currentTime = 0; audio.play().catch(() => {}); }
    else audioVoisin(1);
  });
  audio.addEventListener("error", () => {
    if (indexAudio >= 0) statut("Codec audio non décodable par ce navigateur. Convertir reste disponible.");
  });
}

// ---------- Vidéo ----------

let videosCourantes = [], videoIndex = 0, luminositeVideo = 1;

async function urlVideo(item) {
  return urlDe(item);
}
async function convertirVideoLecture(item) {
  const media = await moteur("media");
  media.registerAacEncoder?.();
  const fichier = await fichierDe(item);
  const input = new media.Input({ source: new media.BlobSource(fichier), formats: media.ALL_FORMATS });
  const target = new media.BufferTarget();
  const output = new media.Output({ format: new media.Mp4OutputFormat(), target });
  const conversion = await media.Conversion.init({
    input, output, video: {}, audio: { codec: "aac" },
  });
  if (!conversion.isValid) {
    throw new Error("Codecs de cette vidéo non décodables sur cet appareil, même avec le module média. Convertir peut essayer un autre format.");
  }
  statut("Conversion temporaire de la vidéo pour la lecture…");
  conversion.onProgress = (p) => statut(`Conversion temporaire : ${Math.round(p * 100)} %`);
  await conversion.execute();
  const url = URL.createObjectURL(new Blob([target.buffer], { type: "video/mp4" }));
  urlsObjet.set(cleMedia(item) + ":mp4", url);
  return url;
}
async function chargerSousTitres(item) {
  const video = $("video");
  for (const piste of [...video.querySelectorAll("track")]) piste.remove();
  if (!item.sousTitres) return false;
  try {
    const fichier = await fichierDe(item.sousTitres);
    let texte = await fichier.text();
    if (extensionMedia(item.sousTitres.nom) === "srt") texte = srtVersVtt(texte);
    const piste = document.createElement("track");
    piste.kind = "subtitles";
    piste.label = item.sousTitres.nom;
    piste.srclang = "fr";
    piste.src = URL.createObjectURL(new Blob([texte], { type: "text/vtt" }));
    piste.default = true;
    video.append(piste);
    return true;
  } catch { return false; }
}
async function afficherVideo() {
  const item = videosCourantes[videoIndex];
  if (!item) return;
  $("video-titre").textContent = item.titre || item.nom;
  $("video-compteur").textContent = `${videoIndex + 1} / ${videosCourantes.length}`;
  $("video-favori").setAttribute("aria-pressed", String(favoris.has(cleMedia(item))));
  $("video-erreur").hidden = true;
  const video = $("video");
  video.style.filter = `brightness(${luminositeVideo})`;
  await chargerSousTitres(item);
  video.src = await urlVideo(item);
  video.playbackRate = Number($("video-vitesse").value);
  const reprise = positions[cleMedia(item)];
  if (reprise > 5) {
    video.addEventListener("loadedmetadata", () => {
      if (reprise < video.duration - 5) video.currentTime = reprise;
    }, { once: true });
  }
  noterHistorique(item);
  await video.play().catch(() => {});
}
function ouvrirVideo(item) {
  videosCourantes = itemsAffiches().filter((m) => m.type === "video");
  if (!videosCourantes.some((m) => cleMedia(m) === cleMedia(item))) {
    videosCourantes = medias.filter((m) => m.type === "video");
  }
  videoIndex = Math.max(0, videosCourantes.findIndex((m) => cleMedia(m) === cleMedia(item)));
  $("visionneuse-video").hidden = false;
  afficherVideo();
}
function fermerVideo() {
  const video = $("video");
  const item = videosCourantes[videoIndex];
  if (item && video.currentTime > 5) {
    positions[cleMedia(item)] = video.currentTime;
    sauvegarder();
  }
  video.pause();
  $("visionneuse-video").hidden = true;
}
function videoVoisine(pas) {
  if (!videosCourantes.length) return;
  videoIndex = (videoIndex + pas + videosCourantes.length) % videosCourantes.length;
  afficherVideo();
}
$("video-fermer").addEventListener("click", fermerVideo);
$("video-precedente").addEventListener("click", () => videoVoisine(-1));
$("video-suivante").addEventListener("click", () => videoVoisine(1));
$("video-retour").addEventListener("click", () => { $("video").currentTime -= 10; });
$("video-avance").addEventListener("click", () => { $("video").currentTime += 10; });
$("video-lecture").addEventListener("click", () => {
  const video = $("video");
  video.paused ? video.play().catch(() => {}) : video.pause();
});
$("video-vitesse").addEventListener("change", () => {
  $("video").playbackRate = Number($("video-vitesse").value);
});
$("video-favori").addEventListener("click", () => {
  const item = videosCourantes[videoIndex];
  if (item) $("video-favori").setAttribute("aria-pressed", String(basculerFavori(item)));
});
$("video-menu").addEventListener("click", () => {
  const item = videosCourantes[videoIndex];
  if (item) menuMedia(item);
});
$("video-sous-titres").addEventListener("click", () => {
  const video = $("video");
  const pistes = [...(video.textTracks ?? [])];
  if (!pistes.length) {
    statut("Aucun sous-titre .srt/.vtt à côté du fichier, ni piste intégrée lisible.");
    return;
  }
  const actif = pistes.some((p) => p.mode === "showing");
  for (const piste of pistes) piste.mode = actif ? "disabled" : "showing";
  $("video-sous-titres").setAttribute("aria-pressed", String(!actif));
  statut(actif ? "Sous-titres masqués." : "Sous-titres affichés.");
});
$("video-pip").addEventListener("click", async () => {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else if ($("video").requestPictureInPicture) await $("video").requestPictureInPicture();
    else statut("Picture-in-picture indisponible dans ce navigateur.");
  } catch { statut("Picture-in-picture refusé par le navigateur."); }
});
$("video-plein-ecran").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $("visionneuse-video").requestFullscreen();
  } catch { statut("Plein écran refusé par le navigateur."); }
});
{
  const video = $("video");
  video.addEventListener("play", () => { $("video-lecture-icone").setAttribute("d", "M7 4h4v16H7zM13 4h4v16h-4z"); });
  video.addEventListener("pause", () => { $("video-lecture-icone").setAttribute("d", "M7 4l13 8-13 8Z"); });
  video.addEventListener("timeupdate", () => {
    const item = videosCourantes[videoIndex];
    if (item && Math.floor(video.currentTime) % 5 === 0 && video.currentTime > 5) {
      positions[cleMedia(item)] = video.currentTime;
      sauvegarder();
    }
  });
  video.addEventListener("ended", () => {
    const item = videosCourantes[videoIndex];
    if (item) { delete positions[cleMedia(item)]; sauvegarder(); }
    if (videoIndex < videosCourantes.length - 1) videoVoisine(1);
  });
  video.addEventListener("error", async () => {
    const item = videosCourantes[videoIndex];
    if (!item || item.conversionLectureTentee) {
      $("video-erreur").textContent = "Vidéo non décodable par ce navigateur. Codecs limités, pas d'équivalent VLC complet : Convertir peut essayer un autre format.";
      $("video-erreur").hidden = false;
      return;
    }
    item.conversionLectureTentee = true;
    try {
      video.src = await convertirVideoLecture(item);
      await video.play().catch(() => {});
      statut("Vidéo lue après conversion temporaire locale.");
    } catch (erreur) {
      $("video-erreur").textContent = normaliserErreur(erreur).message;
      $("video-erreur").hidden = false;
    }
  });
  // Gestes : double toucher côtés = ±10 s, glisser vertical gauche =
  // luminosité d'affichage, droite = volume.
  const scene = $("video-scene");
  let dernierToucher = 0, yDepart = null, xDepart = null;
  scene.addEventListener("pointerdown", (e) => { yDepart = e.clientY; xDepart = e.clientX; });
  scene.addEventListener("pointerup", (e) => {
    const maintenant = Date.now();
    const largeur = scene.clientWidth || 1;
    if (maintenant - dernierToucher < 320) {
      const pas = e.clientX < largeur / 2 ? -10 : 10;
      video.currentTime += pas;
      $("video-geste").textContent = pas > 0 ? "+10 s" : "−10 s";
      dernierToucher = 0;
      return;
    }
    dernierToucher = maintenant;
    if (yDepart !== null && Math.abs(e.clientY - yDepart) > 45) {
      const delta = (yDepart - e.clientY) / 300;
      if (xDepart < largeur / 2) {
        luminositeVideo = Math.max(0.35, Math.min(1.6, luminositeVideo + delta));
        video.style.filter = `brightness(${luminositeVideo})`;
        $("video-geste").textContent = `Luminosité ${Math.round(luminositeVideo * 100)} %`;
      } else {
        video.volume = Math.max(0, Math.min(1, video.volume + delta));
        $("video-geste").textContent = `Volume ${Math.round(video.volume * 100)} %`;
      }
    }
    yDepart = null; xDepart = null;
  });
}

// ---------- Intégration entrante et démarrage ----------

async function traiterDemande() {
  const demande = lireDemandeInterApp();
  if (!demande || !["lire-media", "voir-galerie"].includes(demande.action)) return;
  demandeRetour = demande.retour ?? null;
  if (demandeRetour) $("retour-gestionnaire").hidden = false;
  try {
    let dossier;
    if (demande.source === "interne") dossier = await ouvrirEspaceInterne();
    else {
      dossier = await relireDossierMemorise("gestionnaire-fichiers");
      if (!dossier) throw new Error("Dossier du Gestionnaire introuvable. Ouvre-le avec le bouton Fichiers.");
      if (!await demanderAutorisation(dossier.handle)) {
        statut("Autorisation requise : touche Fichiers pour rouvrir le dossier du Gestionnaire.");
        return;
      }
    }
    // Ouverture directe : la cible est résolue par ses segments et
    // affichée immédiatement, sans balayer toute la bibliothèque ni
    // lire les métadonnées. Le scan complet suit en arrière-plan et
    // complète albums, navigation et file quand il aboutit.
    racine = dossier;
    sourceBibliotheque = demande.source;
    const cibles = [];
    for (const entreeDemande of demande.entrees) {
      try {
        const { entree } = await resoudreEntree(dossier, entreeDemande.segments);
        const type = typeMedia(entree.nom);
        if (!type || type === "paroles" || type === "sous-titres") continue;
        cibles.push({
          ...entree, type, titre: titreDepuisNom(entree.nom),
          dossier: entree.segments.slice(0, -1).join("/") || "Racine",
          cle: entree.segments.join("/"), source: demande.source,
        });
      } catch { /* cible disparue, les autres restent ouvrables */ }
    }
    if (!cibles.length) {
      statut("Média demandé introuvable dans le dossier rouvert.");
      void chargerRacine(dossier, demande.source, demande.racineNom || dossier.nom);
      return;
    }
    medias = cibles;
    selection.clear(); modeSelection = false;
    const premier = cibles[0];
    definirOnglet(premier.type === "archive" ? "tous" : premier.type);
    if (premier.type === "audio" && cibles.length > 1) {
      fileAudio = cibles.filter((i) => i.type === "audio");
      indexAudio = 0;
      lireAudioIndex(0);
    } else ouvrirMedia(premier);
    void completerBibliotheque(dossier, demande.source, demande.racineNom || dossier.nom);
  } catch (erreur) { signaler(erreur); }
}

// Scan complet en arrière-plan après une ouverture directe : fusionne
// la bibliothèque sans fermer la vue ouverte ni perdre la position.
async function completerBibliotheque(dossier, source, libelle) {
  try {
    const resultat = await balayerBibliotheque(dossier, {
      surProgression: ({ medias: trouves, vus }) => {
        if (racine !== dossier) return;
        statut(`Balayage en arrière-plan… ${trouves.length} média(s) trouvé(s), ${vus} élément(s) vus.`);
      },
    });
    if (racine !== dossier) return; // autre source ouverte entre-temps
    const photoOuverte = photosCourantes[photoIndex];
    const videoOuverte = videosCourantes[videoIndex];
    const audioEnCours = fileAudio[indexAudio];
    medias = resultat.medias.map((item) => ({ ...item, source }));
    if (photoOuverte && !$("visionneuse-photo").hidden) {
      photosCourantes = medias.filter((m) => m.type === "photo");
      const index = photosCourantes.findIndex((m) => cleMedia(m) === cleMedia(photoOuverte));
      if (index >= 0) {
        photoIndex = index;
        $("photo-compteur").textContent = `${photoIndex + 1} / ${photosCourantes.length}`;
      }
    }
    if (videoOuverte && !$("visionneuse-video").hidden) {
      videosCourantes = medias.filter((m) => m.type === "video");
      const index = videosCourantes.findIndex((m) => cleMedia(m) === cleMedia(videoOuverte));
      if (index >= 0) {
        videoIndex = index;
        $("video-compteur").textContent = `${videoIndex + 1} / ${videosCourantes.length}`;
      }
    }
    if (audioEnCours && fileAudio.length <= 1) {
      const audios = medias.filter((m) => m.type === "audio");
      const index = audios.findIndex((m) => cleMedia(m) === cleMedia(audioEnCours));
      if (index >= 0) { fileAudio = audios; indexAudio = index; afficherFile(); }
    }
    afficher();
    void enrichirAudio().then(() => afficher());
    const compte = (type) => medias.filter((m) => m.type === type).length;
    statut(`${compte("photo")} photo(s), ${compte("audio")} audio(s), ${compte("video")} vidéo(s) depuis ${libelle}.`);
  } catch { /* la vue directe reste utilisable sans bibliothèque */ }
}

initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
definirOnglet(["photo", "audio", "video", "tous"].includes(onglet) ? onglet : "photo");
afficherFile();
traiterDemande();

// « Ouvrir avec » (bureau) et Partager (Android) : médias importés en
// mémoire, premier média ouvert dans sa vue (photo, audio ou vidéo).
brancherOuvertureSysteme("lecteur-multimedia", async ({ fichiers, source }) => {
  await importerFichiers(fichiers);
  const premier = medias[0];
  if (premier) {
    definirOnglet(premier.type === "archive" ? "tous" : premier.type);
    ouvrirMedia(premier);
  }
  statut(`${fichiers.length} média(s) ouvert(s) depuis ${source === "partage" ? "le menu Partager" : "« Ouvrir avec »"}, en mémoire seulement. Rien n'a été envoyé.`);
}, { signaler: (message) => statut(message) });

import("../../packages/core/service-worker.js")
    .then(({ enregistrerServiceWorker, declarerTravailNonEnregistre }) => {
      // Rien à protéger : favoris, playlists, historique et positions de
      // reprise sont persistés au fil de l'eau ; un balayage interrompu
      // se relance sans perte.
      declarerTravailNonEnregistre(() => null);
      return enregistrerServiceWorker("service-worker.js");
    })
    .catch(() => {});
