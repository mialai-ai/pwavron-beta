// Éditeur photo et vidéo Pwavron bêta : image, vidéo légère, GIF et animation.
// Code original ; moteurs tiers épinglés, inclus par défaut sous 10 Mo.
// Inspiration fonctionnelle Image Toolbox (Apache-2.0), aucun code repris.

import { VERSION, libelleCanal } from "../../packages/core/index.js";
import { afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "../../packages/core/menu.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  choisirDossier, choisirFichiers, demanderAutorisation, exporterFichier,
  extensionFichier, formaterTaille, memoriserDossier, normaliserErreur,
  ouvrirEspaceInterne, relireDossierMemorise,
  resoudreDossier, resoudreEntree, validerNom,
} from "../../packages/files/index.js";
import { lancerActionInterApp, lireDemandeInterApp }
  from "../../packages/integrations/index.js";
import { brancherOuvertureSysteme }
  from "../../packages/integrations/ouverture-systeme.js";
import { MODULES, MIME, moduleParDefaut } from "../../packages/convertisseur/catalogue.js";
import { ecrireZipStocke, encoderGif } from "../../packages/convertisseur/conversions.js";
import { analyserExif, decrireExif } from "../../packages/media/index.js";
import * as M from "../../packages/editeur-media/index.js";
import {
  PREREGLAGES_COMPRESSION, debitPourPoidsCible, dimensionsCompression,
  estimerTailleVideo,
} from "../../packages/editeur-media/compression-video.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("editeur-media");
const CACHE_MODULES = "pwavron-beta-convertisseur-modules-v1";
const CACHE_ARCHIVES = "pwavron-beta-archives-zip2.31.0-7z1.2.0";
const cachePourModule = (id) => id === "archives" ? CACHE_ARCHIVES : CACHE_MODULES;
const EXT_IMAGE = ["png","jpg","jpeg","webp","avif","gif","bmp","ico","svg","heic","heif","tiff","tif","apng"];
const EXT_VIDEO = ["mp4","m4v","webm","mkv","mov"];
let items = [], actifId = null, familleActive = "Tout", outilActif = null;
let historique = [], indexHistorique = -1, demandeRetour = null, contexteSource = null;
let annulation = false, conversionEnCours = null, dessin = null, avantCanvas = null;
let apercuBase = null, apercuActif = false, pipetteArmee = false, resultatTailleEl = null, estimationCompresseurEl = null;
let cadreRecadrage = { x: .08, y: .08, w: .84, h: .84 };
let elementTexte = { x: .5, y: .5, taille: 64, rotation: 0 };
let couleurActuelle = stockage.lire("couleur", "#ff2d78");
let cibleCouleur = "couleur";
let couleursRecentes = stockage.lire("couleurs-recentes", []);
let couleursFavorites = stockage.lire("couleurs-favorites", []);
const moteurs = {};
let compteurId = 1;

$("version").textContent = `Canal ${libelleCanal()} · version ${VERSION}`;
$("credits-texte").textContent =
  "Inspiration fonctionnelle : Image Toolbox (Apache-2.0), aucun code ni asset repris. "
  + "Moteurs partagés : Mediabunny, PDF et données inclus par défaut, ImageMagick optionnel ; Mediabunny (MPL-2.0), ImageMagick via magick-wasm "
  + "(Apache-2.0, délégués LGPL), pdf-lib (MIT), PDF.js (Apache-2.0). Versions épinglées, "
  + "hébergées localement, aucun CDN. IA fond/upscale/débruitage/colorisation et OCR : "
  + "aucun modèle libre audité intégré, donc reportés et dits, pas de faux semblant. "
  + "Intégration système : « Ouvrir avec » sur Chrome et Edge de bureau seulement "
  + "(Android l'ignore pour les PWA), menu Partager sur Android après installation ; "
  + "une réinstallation peut être nécessaire après une mise à jour pour que le système "
  + "écrive les nouvelles associations.";

function statut(message) { const zone = $("statut"); zone.textContent = message; zone.title = message; }
function formaterPoids(o) { return o >= 1048576 ? `${(o/1048576).toFixed(1)} Mo` : `${Math.max(1,Math.round(o/1024))} Ko`; }
function actif() { return items.find((i) => i.id === actifId) ?? items[0] ?? null; }
function selectionnes() { const s = items.filter((i) => i.selected); return s.length ? s : (actif() ? [actif()] : []); }
function typeDe(nom) {
  const ext = extensionFichier(nom);
  if (["gif","apng"].includes(ext)) return "animation";
  if (EXT_IMAGE.includes(ext)) return "image";
  if (EXT_VIDEO.includes(ext)) return "video";
  if (ext === "pdf") return "pdf";
  return "autre";
}
function baseNom(nom) { return nom.replace(/\.[^.]+$/, "") || "media"; }
function nouveauNom(nom, suffixe, ext) { return `${baseNom(nom)}-${suffixe}.${ext}`; }
function blobVersFichier(blob, nom) { return new File([blob], nom, { type: blob.type, lastModified: Date.now() }); }

// ---------- Modules complémentaires partagés ----------
async function moduleInstalle(id) {
  try {
    const cache = await caches.open(cachePourModule(id));
    for (const f of MODULES[id].fichiers) if (!(await cache.match(new URL(f, location.href)))) return false;
    return true;
  } catch { return false; }
}
async function telechargerModule(id, bouton) {
  if (bouton) bouton.disabled = true;
  statut(`Téléchargement ${MODULES[id].nom} (${formaterPoids(MODULES[id].poidsOctets)})…`);
  try {
    const cache = await caches.open(cachePourModule(id));
    for (const f of MODULES[id].fichiers) {
      const url = new URL(f, location.href);
      const reponse = await fetch(url, { cache: "no-cache", headers: { "x-pwavron-module": "telechargement" } });
      if (!reponse.ok) throw new Error(`Téléchargement impossible (${reponse.status}).`);
      await cache.put(url, reponse);
    }
    statut(`Module ${MODULES[id].nom} installé, hors connexion ensuite.`);
  } catch (e) { statut(`Échec : ${e.message}`); }
  finally { if (bouton) bouton.disabled = false; afficherModules(); }
}
async function supprimerModule(id) {
  const cache = await caches.open(cachePourModule(id));
  for (const f of MODULES[id].fichiers) await cache.delete(new URL(f, location.href));
  delete moteurs[id]; statut(`Module ${MODULES[id].nom} supprimé.`); afficherModules();
}
async function afficherModules() {
  const zone = $("modules"); zone.replaceChildren();
  for (const id of ["media","images","pdf","donnees"]) {
    const mod = MODULES[id], installe = await moduleInstalle(id);
    const bloc = document.createElement("div"); bloc.className = "module";
    const infos = document.createElement("div");
    const nom = document.createElement("div"); nom.className = "nom"; nom.textContent = mod.nom;
    const detail = document.createElement("div"); detail.className = "infos";
    const parDefaut = moduleParDefaut(mod);
    detail.textContent = `${formaterPoids(mod.poidsOctets)} · ${mod.licence} · ${parDefaut
      ? (installe ? "inclus par défaut, installé avec l'application" : "inclus par défaut, installation à terminer en ligne")
      : (installe ? "optionnel, installé" : "optionnel, non installé")}`;
    infos.append(nom, detail);
    bloc.append(infos);
    if (!parDefaut) {
      const bouton = document.createElement("button"); bouton.type = "button";
      bouton.textContent = installe ? "Supprimer" : "Télécharger";
      bouton.addEventListener("click", () => installe ? supprimerModule(id) : telechargerModule(id, bouton));
      bloc.append(bouton);
    }
    zone.append(bloc);
  }
}
async function moteur(id) {
  if (moteurs[id]) return moteurs[id];
  if (!(await moduleInstalle(id)) && moduleParDefaut(MODULES[id])) {
    await telechargerModule(id, null);
  }
  if (!(await moduleInstalle(id))) {
    $("panneau-modules").hidden = false; afficherModules();
    throw new Error(moduleParDefaut(MODULES[id])
      ? `Module inclus « ${MODULES[id].nom} » manquant. Rouvre l'application en ligne pour terminer son installation, puis relance.`
      : `Module optionnel « ${MODULES[id].nom} » requis (${formaterPoids(MODULES[id].poidsOctets)}). Télécharge-le dans Modules, puis relance.`);
  }
  moteurs[id] = await import(new URL(MODULES[id].fichiers[0], location.href).href);
  return moteurs[id];
}
async function moteurMagick() {
  const magick = await moteur("images");
  if (!moteurs.imagesPret) {
    const wasm = await (await fetch(new URL(MODULES.images.fichiers[1], location.href))).arrayBuffer();
    await magick.initializeImageMagick(new Uint8Array(wasm)); moteurs.imagesPret = true;
  }
  return magick;
}
async function moteurPdf() {
  const pdf = await moteur("pdf");
  if (!moteurs.pdfjs) {
    moteurs.pdfjs = await import(new URL(MODULES.pdf.fichiers[1], location.href).href);
    moteurs.pdfjs.GlobalWorkerOptions.workerSrc = new URL(MODULES.pdf.fichiers[2], location.href).href;
  }
  return { pdfLib: pdf.PDFLib, pdfjs: moteurs.pdfjs };
}
$("modules-bouton").addEventListener("click", () => {
  $("panneau-modules").hidden = !$("panneau-modules").hidden;
  $("modules-bouton").setAttribute("aria-pressed", String(!$("panneau-modules").hidden));
  if (!$("panneau-modules").hidden) afficherModules();
});
$("modules-fermer").addEventListener("click", () => { $("panneau-modules").hidden = true; });
$("credits-bouton").addEventListener("click", () => { $("panneau-modules").hidden = false; $("modules-bouton").setAttribute("aria-pressed", "true"); $("credits-details").open = true; afficherModules(); });
$("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Éditeur photo et vidéo", [
      {
        "titre": "Retoucher une photo, du début à la fin",
        "etapes": [
          "Touche « Ouvrir » en haut, puis choisis ta photo. Elle s'affiche en grand.",
          "Touche « Recadrer » en bas, glisse les poignées sur la photo pour garder la partie que tu veux, puis « Appliquer ».",
          "Touche « Réglages » et bouge les curseurs : luminosité, contraste, couleurs. Tu vois le résultat tout de suite sur la photo.",
          "Touche « Filtres » pour essayer un effet, puis glisse le doigt de haut en bas sur la photo pour le rendre plus fort ou plus doux.",
          "Garde le doigt appuyé sur la photo pour comparer avec l'original, relâche pour revenir.",
          "Quand ça te plaît, touche « Enregistrer » en haut et choisis où mettre le résultat. L'original n'est jamais écrasé sans te le demander."
        ]
      },
      {
        "titre": "Dessiner et écrire",
        "etapes": [
          "Touche « Couleur » en bas et choisis une couleur dans la palette, ou touche la pipette puis la photo pour prendre sa couleur.",
          "Touche « Dessin », puis dessine directement au doigt sur la photo. Taille et opacité du trait se règlent avec les curseurs.",
          "Touche « Texte » pour écrire : le texte se déplace, grandit et pivote au doigt sur la photo.",
          "Tu t'es trompé ? Les flèches en haut annulent et refont, étape par étape."
        ]
      },
      {
        "titre": "Changer la taille, faire un GIF, couper une vidéo",
        "etapes": [
          "« Taille » en bas : choisis 50 % pour une photo deux fois plus légère, sans taper de pixels.",
          "« Outils » en bas : tout le reste est là, collage, filigrane, flou sur un visage, GIF à partir de plusieurs images, et la recherche pour trouver un outil par son nom.",
          "Pour une vidéo, ouvre-la puis passe par « Outils » : découper avec les curseurs de début et de fin, vitesse, son, GIF.",
          "Pour alléger une vidéo, « Outils » puis « Compresseur vidéo » : choisis un préréglage ou un poids cible au curseur, regarde l'estimation, puis « Appliquer ». L'original n'est jamais écrasé."
        ]
      },
      {
        "titre": "Bon à savoir",
        "etapes": [],
        "note": "Tout se fait sur ton appareil, rien n'est envoyé. Pas de suppression de fond automatique ni de lecture de texte (OCR) pour le moment : ce sont des outils manuels, et l'application le dit plutôt que de faire semblant."
      }
  ]);
});

// ---------- Dialogue ----------
function dialogue(titre, corps, boutons, champ = null) {
  return new Promise((resoudre) => {
    $("dialogue-titre").textContent = titre;
    const zone = $("dialogue-corps"); zone.replaceChildren();
    const p = document.createElement("p"); p.textContent = corps; zone.append(p);
    $("dialogue-champ-zone").hidden = !champ;
    if (champ) { $("dialogue-champ-libelle").textContent = champ.libelle; $("dialogue-champ").value = champ.valeur ?? ""; }
    const zoneBoutons = $("dialogue-boutons"); zoneBoutons.replaceChildren();
    const fermer = (valeur) => { $("dialogue").hidden = true; resoudre(valeur); };
    for (const b of boutons) {
      const bouton = document.createElement("button"); bouton.type = "button"; bouton.textContent = b.libelle;
      if (b.principal) bouton.className = "principal";
      bouton.addEventListener("click", () => fermer(b.valeur === "__champ__" ? $("dialogue-champ").value : b.valeur));
      zoneBoutons.append(bouton);
    }
    $("dialogue").hidden = false;
  });
}

// ---------- Canvas ----------
function creerCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1,Math.round(w)); c.height = Math.max(1,Math.round(h)); return c; }
function clonerCanvas(source) { const c = creerCanvas(source.width, source.height); c.getContext("2d").drawImage(source,0,0); return c; }
async function chargerCanvas(fichier) {
  const ext = extensionFichier(fichier.name);
  if (["heic","heif","tiff","tif","avif"].includes(ext)) {
    try { return await canvasNatif(fichier); }
    catch {
      const magick = await moteurMagick();
      const octets = new Uint8Array(await fichier.arrayBuffer());
      const png = magick.ImageMagick.read(octets, (image) =>
        image.write(magick.MagickFormat.Png, (d) => d.slice()));
      return canvasNatif(new Blob([png], { type: "image/png" }));
    }
  }
  return canvasNatif(fichier);
}
async function canvasNatif(fichier) {
  let source;
  if (typeof createImageBitmap === "function") {
    try { source = await createImageBitmap(fichier); } catch { source = null; }
  }
  if (!source) {
    const url = URL.createObjectURL(fichier);
    try {
      source = new Image();
      await new Promise((ok, ko) => { source.onload = ok; source.onerror = ko; source.src = url; });
    } finally { URL.revokeObjectURL(url); }
  }
  const w = source.width || source.naturalWidth, h = source.height || source.naturalHeight;
  if (!w || !h) throw new Error("Image illisible dans ce navigateur.");
  if (w * h > 80_000_000) throw new Error("Image trop grande pour la mémoire du téléphone (80 mégapixels maximum).");
  const canvas = creerCanvas(w, h);
  canvas.getContext("2d").drawImage(source, 0, 0);
  source.close?.();
  return canvas;
}
function canvasBlob(canvas, type = "image/png", qualite = 0.92) {
  return new Promise((resoudre, rejeter) => canvas.toBlob(
    (b) => b && b.type === type ? resoudre(b) : rejeter(new Error(`Ce navigateur ne sait pas encoder en ${type}.`)),
    type, qualite));
}
function pousserHistorique() {
  const item = actif(); if (!item?.canvas) return;
  historique = historique.slice(0, indexHistorique + 1);
  historique.push({ id: item.id, canvas: clonerCanvas(item.canvas) });
  if (historique.length > 30) historique.shift();
  indexHistorique = historique.length - 1; majHistorique();
}
function majHistorique() {
  $("annuler").disabled = indexHistorique <= 0;
  $("retablir").disabled = indexHistorique >= historique.length - 1;
}
function restaurerHistorique(index) {
  const entree = historique[index]; if (!entree) return;
  const item = items.find((i) => i.id === entree.id); if (!item) return;
  actifId = item.id; item.canvas = clonerCanvas(entree.canvas); item.modifie = true;
  indexHistorique = index; afficherScene(); majHistorique();
}
$("annuler").addEventListener("click", () => restaurerHistorique(indexHistorique - 1));
$("retablir").addEventListener("click", () => restaurerHistorique(indexHistorique + 1));

// ---------- Fichiers ----------
async function ajouterFichiers(fichiers, contexte = {}) {
  const ajoutes = [];
  for (const fichier of fichiers) {
    const item = { id: compteurId++, fichier, nom: fichier.name, kind: typeDe(fichier.name),
      selected: false, modifie: false, resultat: null, url: URL.createObjectURL(fichier),
      segments: contexte.segments ?? null, parent: contexte.parent ?? null,
      racine: contexte.racine ?? null, source: contexte.source ?? "import" };
    if (item.kind === "image" || item.kind === "animation") {
      try { item.canvas = await chargerCanvas(fichier); item.original = clonerCanvas(item.canvas); }
      catch (e) { item.erreur = e.message; }
    }
    items.push(item); ajoutes.push(item);
  }
  if (ajoutes.length) actifId = ajoutes[0].id;
  historique = []; indexHistorique = -1;
  if (actif()?.canvas) pousserHistorique();
  afficherFichiers(); afficherScene();
  statut(ajoutes.length ? `${ajoutes.length} fichier(s) ouvert(s), en local.` : "Aucun fichier chargé.");
  return ajoutes;
}
function afficherFichiers() {
  const zone = $("liste-fichiers"); zone.replaceChildren();
  $("fichiers-info").textContent = items.length
    ? `${items.length} fichier(s) · ${items.filter(i=>i.selected).length} sélectionné(s)` : "Aucun fichier";
  for (const item of items) {
    const bouton = document.createElement("button"); bouton.type = "button";
    bouton.className = "fichier" + (item.id === actifId ? " selectionne" : "");
    bouton.dataset.appuiLong = "personnalise";
    bouton.title = item.nom; bouton.setAttribute("aria-label", `Ouvrir ${item.nom}`);
    if (item.kind === "image" || item.kind === "animation") {
      const img = document.createElement("img"); img.src = item.url; img.alt = ""; bouton.append(img);
    } else {
      const mini = document.createElement("span"); mini.className = "mini";
      mini.textContent = item.kind === "video" ? "▶" : item.kind === "pdf" ? "PDF" : "?"; bouton.append(mini);
    }
    const nom = document.createElement("span"); nom.className = "nom"; nom.textContent = item.nom;
    const infos = document.createElement("span"); infos.className = "infos";
    infos.textContent = `${item.kind} · ${formaterTaille(item.fichier.size)}${item.selected ? " · ✓" : ""}`;
    bouton.append(nom, infos);
    let minuteur = null, long = false;
    bouton.addEventListener("pointerdown", () => { long = false;
      minuteur = setTimeout(() => { long = true; item.selected = !item.selected; navigator.vibrate?.(15); afficherFichiers(); menuFichier(item); }, 550); });
    bouton.addEventListener("pointerup", () => clearTimeout(minuteur));
    bouton.addEventListener("pointercancel", () => clearTimeout(minuteur));
    bouton.addEventListener("click", () => { if (!long) { actifId = item.id; afficherFichiers(); afficherScene(); } });
    bouton.addEventListener("contextmenu", (e) => { e.preventDefault(); actifId = item.id; afficherFichiers(); afficherScene(); menuFichier(item); });
    zone.append(bouton);
  }
}
async function menuFichier(item) {
  const choix = await dialogue(item.nom, "Action sur ce fichier.", [
    { libelle: item.selected ? "Désélectionner" : "Sélectionner", valeur: "selection" },
    { libelle: "Convertir", valeur: "convertir" },
    { libelle: "Enregistrer le résultat", valeur: "enregistrer" },
    { libelle: "Retirer de la liste", valeur: "retirer" },
    { libelle: "Fermer", valeur: null },
  ]);
  if (choix === "selection") { item.selected = !item.selected; afficherFichiers(); }
  if (choix === "convertir") convertirSelection();
  if (choix === "enregistrer") enregistrer();
  if (choix === "retirer") { items = items.filter(i=>i.id!==item.id); actifId = items[0]?.id ?? null; afficherFichiers(); afficherScene(); }
}
function afficherScene() {
  const item = actif();
  $("vide").hidden = Boolean(item);
  $("toile").hidden = !(item?.canvas && item.kind !== "video");
  $("video").hidden = item?.kind !== "video";
  $("animation").hidden = !(item?.kind === "animation" && outilActif?.id === "lire-animation");
  if (item?.canvas && item.kind !== "video") {
    const toile = $("toile");
    const source = $("avant-apres").getAttribute("aria-pressed") === "true" && avantCanvas ? avantCanvas : item.canvas;
    toile.width = source.width; toile.height = source.height;
    toile.getContext("2d").drawImage(source, 0, 0);
    $("comparaison").hidden = $("avant-apres").getAttribute("aria-pressed") !== "true";
  }
  if (item?.kind === "video" && $("video").src !== item.url) $("video").src = item.url;
  if (item?.kind === "animation") $("animation").src = item.url;
  if (item) statut(`${item.nom} · ${item.kind}${item.canvas ? ` · ${item.canvas.width}×${item.canvas.height}` : ""}${item.erreur ? ` · ${item.erreur}` : ""}`);
  const outilCouleur = ["dessin","formes","texte-sticker","degrade","filigrane","collage","video-texte"].includes(outilActif?.id);
  $("pastille-couleur-scene").hidden = !outilCouleur;
  $("pastille-couleur-scene").style.background = couleurActuelle;
  alignerSurcouches();
  globalThis.requestAnimationFrame?.(() => alignerSurcouches());
}
function alignerSurcouches() {
  const scene = $("scene"), media = !$("toile").hidden ? $("toile")
    : !$("video").hidden ? $("video") : $("animation");
  if (!scene?.getBoundingClientRect || !media?.getBoundingClientRect) return;
  const rs = scene.getBoundingClientRect(), rm = media.getBoundingClientRect();
  for (const id of ["surcouche-recadrage","surcouche-texte"]) {
    const el = $(id); if (!el) continue;
    el.style.left = `${Math.max(0, rm.left - rs.left)}px`;
    el.style.top = `${Math.max(0, rm.top - rs.top)}px`;
    el.style.width = `${Math.max(1, rm.width)}px`;
    el.style.height = `${Math.max(1, rm.height)}px`;
  }
  dessinerCadreRecadrage(); placerElementTexte();
}
function dessinerCadreRecadrage() {
  const cadre = $("cadre-recadrage"); if (!cadre) return;
  cadre.style.left = `${cadreRecadrage.x * 100}%`;
  cadre.style.top = `${cadreRecadrage.y * 100}%`;
  cadre.style.width = `${cadreRecadrage.w * 100}%`;
  cadre.style.height = `${cadreRecadrage.h * 100}%`;
}
function placerElementTexte() {
  const el = $("element-texte"); if (!el) return;
  const p = outilActif?.id === "texte-sticker" ? lireParams() : {};
  el.style.left = `${elementTexte.x * 100}%`;
  el.style.top = `${elementTexte.y * 100}%`;
  el.style.transform = `translate(-50%,-50%) rotate(${elementTexte.rotation}deg)`;
  const toile = $("toile"), rect = toile?.getBoundingClientRect?.();
  const echelle = rect && toile.width ? rect.width / toile.width : 1;
  el.style.fontSize = `${Math.max(12, elementTexte.taille * echelle)}px`;
  el.style.color = p.couleur ?? couleurActuelle;
  $("element-texte-contenu").textContent = p.texte ?? "Pwavron";
}
$("avant-apres").addEventListener("click", () => {
  const actifBouton = $("avant-apres").getAttribute("aria-pressed") !== "true";
  $("avant-apres").setAttribute("aria-pressed", String(actifBouton));
  avantCanvas = actif()?.original ? clonerCanvas(actif().original) : null;
  afficherScene();
});
$("comparaison-curseur").addEventListener("input", () => {
  const item = actif(); if (!item?.canvas || !avantCanvas) return;
  const toile = $("toile"), ctx = toile.getContext("2d");
  toile.width = item.canvas.width; toile.height = item.canvas.height;
  ctx.drawImage(item.canvas,0,0);
  const w = Math.round(toile.width * Number($("comparaison-curseur").value) / 100);
  ctx.save(); ctx.beginPath(); ctx.rect(0,0,w,toile.height); ctx.clip();
  ctx.drawImage(avantCanvas,0,0,toile.width,toile.height); ctx.restore();
});
$("tout-selectionner").addEventListener("click", () => { items.forEach(i=>i.selected=true); afficherFichiers(); });
$("vider").addEventListener("click", () => { items=[]; actifId=null; historique=[]; indexHistorique=-1; afficherFichiers(); afficherScene(); majHistorique(); });
$("ouvrir").addEventListener("click", async () => {
  const choix = await dialogue("Ouvrir", "Source des fichiers.", [
    { libelle: "Importer", valeur: "import", principal: true },
    { libelle: "Rouvrir le dossier mémorisé", valeur: "gestionnaire" },
    { libelle: "Choisir un autre dossier", valeur: "autre" },
    { libelle: "Espace interne", valeur: "interne" },
    { libelle: "Annuler", valeur: null },
  ]);
  try {
    if (choix === "import") $("entree-fichiers").click();
    else if (choix) await ouvrirDepuisSource(choix);
  } catch (e) { statut(normaliserErreur(e).message); }
});
$("entree-fichiers").addEventListener("change", async () => {
  await ajouterFichiers([...$("entree-fichiers").files]); $("entree-fichiers").value = "";
});
async function racineSource(source) {
  if (source === "interne") return ouvrirEspaceInterne();
  if (source === "autre") {
    const dossier = await choisirDossier({ id: "pwavron-fichiers" });
    if (!dossier) throw new Error("Choix du dossier annulé.");
    await memoriserDossier("gestionnaire-fichiers", dossier.handle);
    return dossier;
  }
  const racine = await relireDossierMemorise("gestionnaire-fichiers");
  if (!racine) throw new Error("Aucun dossier du Gestionnaire mémorisé. Ouvre-le d'abord dans le Gestionnaire.");
  if (!await demanderAutorisation(racine.handle)) throw new Error("Autorisation du dossier refusée.");
  return racine;
}
async function ouvrirDepuisSource(source) {
  const racine = await racineSource(source);
  const trouves = [];
  async function balayer(dossier, profondeur = 0) {
    if (profondeur > 6 || trouves.length >= 300) return;
    for (const entree of await dossier.lister()) {
      if (entree.kind === "directory" && !entree.nom.startsWith(".")) {
        await balayer(await dossier.sousDossier(entree.nom), profondeur + 1);
      } else if (entree.kind === "file" && ["image","video","animation","pdf"].includes(typeDe(entree.nom))) {
        trouves.push({ entree, parent: dossier });
      }
    }
  }
  await balayer(racine);
  if (!trouves.length) { statut("Aucun média trouvé dans cette source."); return; }
  const noms = trouves.slice(0, 30).map((t,i)=>`${i+1}. ${t.entree.segments.join("/")}`).join("\n");
  const choix = await dialogue("Choisir un média", noms, [
    { libelle: "Ouvrir le numéro", valeur: "__champ__", principal: true },
    { libelle: "Tout ouvrir (30 max)", valeur: "tout" },
    { libelle: "Annuler", valeur: null },
  ], { libelle: "Numéro", valeur: "1" });
  const cibles = choix === "tout" ? trouves.slice(0,30)
    : [trouves[Math.max(0, Number(choix) - 1)]].filter(Boolean);
  for (const cible of cibles) {
    const fichier = await racine.lireFichier(cible.entree);
    await ajouterFichiers([fichier], { segments: cible.entree.segments, parent: cible.parent, racine, source });
  }
  contexteSource = { racine, source: source === "autre" ? "reel" : source };
}
$("nouveau").addEventListener("click", async () => {
  const choix = await dialogue("Nouvelle image", "Toile vierge ou générée.", [
    { libelle: "Toile blanche 1024×1024", valeur: "blanche", principal: true },
    { libelle: "Dégradé", valeur: "degrade" }, { libelle: "Bruit Perlin", valeur: "perlin" },
    { libelle: "Fractale", valeur: "fractale" }, { libelle: "Annuler", valeur: null },
  ]);
  if (!choix) return;
  const canvas = creerCanvas(1024,1024), ctx = canvas.getContext("2d");
  if (choix === "blanche") { ctx.fillStyle="#fff"; ctx.fillRect(0,0,1024,1024); }
  if (choix === "degrade") { const g=ctx.createLinearGradient(0,0,1024,1024); g.addColorStop(0,"#0891b2"); g.addColorStop(1,"#c2187a"); ctx.fillStyle=g; ctx.fillRect(0,0,1024,1024); }
  if (choix === "perlin" || choix === "fractale") appliquerPixels(canvas, choix === "perlin" ? "perlin" : "fractale", {});
  const blob = await canvasBlob(canvas);
  const ajoutes = await ajouterFichiers([blobVersFichier(blob, `nouvelle-${choix}.png`)]);
  ajoutes[0].canvas = canvas; ajoutes[0].original = clonerCanvas(canvas); afficherScene();
});

// ---------- Catalogue des outils ----------
const P = {
  intensite: { id:"intensite", libelle:"Intensité", type:"range", min:0, max:100, valeur:60 },
  rayon: { id:"rayon", libelle:"Rayon / taille", type:"range", min:1, max:60, valeur:12 },
  couleur: { id:"couleur", libelle:"Couleur", type:"color", valeur:"#ff2d78" },
  couleur2: { id:"couleur2", libelle:"Couleur 2", type:"color", valeur:"#0891b2" },
  texte: { id:"texte", libelle:"Texte", type:"text", valeur:"Pwavron" },
  largeur: { id:"largeur", libelle:"Largeur", type:"number", min:1, max:12000, valeur:1024 },
  hauteur: { id:"hauteur", libelle:"Hauteur", type:"number", min:1, max:12000, valeur:1024 },
  qualite: { id:"qualite", libelle:"Qualité", type:"range", min:10, max:100, valeur:88 },
  format: { id:"format", libelle:"Format", type:"select", valeur:"png", options:["png","jpg","webp","avif","gif","tiff","bmp","ico","pdf"] },
  debut: { id:"debut", libelle:"Début", type:"range", min:0, max:600, step:0.1, valeur:0, unite:" s" },
  fin: { id:"fin", libelle:"Fin (0 = fin)", type:"range", min:0, max:600, step:0.1, valeur:0, unite:" s" },
  pourcentage: { id:"pourcentage", libelle:"Taille", type:"range", min:5, max:200, valeur:100, unite:" %" },
  opacitePinceau: { id:"opacite", libelle:"Opacité du pinceau", type:"range", min:5, max:100, valeur:100, unite:" %" },
  vitesse: { id:"vitesse", libelle:"Vitesse", type:"select", valeur:"1", options:["0.25","0.5","0.75","1","1.25","1.5","2","4"] },
  angle: { id:"angle", libelle:"Angle", type:"range", min:-180, max:180, valeur:90 },
  colonnes: { id:"colonnes", libelle:"Colonnes", type:"range", min:1, max:20, valeur:3 },
  lignes: { id:"lignes", libelle:"Lignes", type:"range", min:1, max:20, valeur:3 },
  duree: { id:"duree", libelle:"Durée par image", type:"range", min:20, max:2000, step:10, valeur:120, unite:" ms" },
  boucle: { id:"boucle", libelle:"Boucle infinie", type:"checkbox", valeur:true },
  fichier: { id:"fichier", libelle:"Fichier joint", type:"file" },
  motdepasse: { id:"motdepasse", libelle:"Mot de passe (jamais stocké)", type:"text", valeur:"" },
};
const O = (famille,id,libelle,description,params=[],etat="pret") =>
  ({ famille,id,libelle,description,params,etat });
const OUTILS = [
  O("Filtres","filtres","Filtres et préréglages","Bibliothèque large, combinable en chaîne, avant/après.",[P.intensite,{id:"filtre",libelle:"Filtre",type:"select",valeur:"sepia",options:["sepia","noir-blanc","inversion","posterisation","seuil","dithering","pixelisation","flou","nettete","contours","emboss","solarisation","vignette","grain","chaud","froid","vintage","dramatique","pastel","neon","cyberpunk","aquarelle","huile","crayon","halftone","glitch","miroir","kaleidoscope","tourbillon","spherisation","vagues","perlin","fractale"]}]),
  O("Filtres","reglages","Réglages fins","Luminosité, contraste, saturation, teinte, température, gamma, netteté.",[
    {id:"luminosite",libelle:"Luminosité",type:"range",min:-100,max:100,valeur:0},
    {id:"contraste",libelle:"Contraste",type:"range",min:-100,max:100,valeur:0},
    {id:"saturation",libelle:"Saturation",type:"range",min:-100,max:200,valeur:0},
    {id:"teinte",libelle:"Teinte",type:"range",min:-180,max:180,valeur:0},
    {id:"temperature",libelle:"Température",type:"range",min:-100,max:100,valeur:0},
    {id:"gamma",libelle:"Gamma",type:"range",min:20,max:300,valeur:100}]),
  O("Filtres","courbes","Courbes et histogramme","Courbe de tonalité par points et histogramme RVB.",[P.intensite,{id:"points",libelle:"Points x,y séparés par ;",type:"text",valeur:"0,0;128,150;255,255"}]),
  O("Filtres","lut","LUT .cube","Appliquer un fichier LUT .cube joint.",[P.fichier,P.intensite]),
  O("Filtres","chaine","Chaîne de filtres partageable","Exporter, importer ou appliquer une chaîne JSON.",[P.texte]),
  O("Dessin","dessin","Dessin et annotation","Stylo, spray, néon, surligneur, gomme, remplissage, flou et pixelisation peints : dessine sur l'image.",[
    {id:"mode",libelle:"Outil",type:"select",valeur:"stylo",options:["stylo","spray","neon","surligneur","gomme","remplissage","flou-peint","pixelisation-peinte","deformation"]},
    P.couleur,P.rayon,P.opacitePinceau]),
  O("Dessin","formes","Formes, flèches et lignes","Glisse sur l'image : rectangle, ellipse, ligne, flèche, plein ou contour, styles.",[
    {id:"forme",libelle:"Forme",type:"select",valeur:"rectangle",options:["rectangle","ellipse","ligne","fleche","triangle","etoile","coeur"]},
    {id:"style",libelle:"Style",type:"select",valeur:"contour",options:["contour","plein","pointilles","double"]},
    P.couleur,P.rayon]),
  O("Dessin","texte-sticker","Texte, stickers et calques","Déplace, redimensionne et pivote le texte ou le sticker directement au doigt sur l'image.",[P.texte,P.couleur,{id:"taille",libelle:"Taille",type:"range",min:12,max:240,valeur:64},P.fichier]),
  O("Dessin","lasso","Lasso et masque","Sélection libre peinte puis flou, pixelisation, noir ou transparence.",[
    {id:"action",libelle:"Action du masque",type:"select",valeur:"flou",options:["flou","pixelisation","noir","transparence","fond-transparent"]},P.rayon]),
  O("Dessin","fond-manuel","Suppression de fond manuelle","Peins le fond au lasso, puis transparence. Automatique IA reportée : aucun modèle libre audité.",[P.rayon],"manuel"),
  O("Dessin","visages","Masquer les visages","Manuel au lasso/flou. Détection automatique reportée sans modèle libre audité.",[P.rayon],"manuel"),
  O("Transformer","recadrage","Recadrage","Poignées déplaçables sur l'image, ratios en pastilles, rotation au curseur, grille des tiers.",[
    {id:"ratio",libelle:"Ratio",type:"select",valeur:"libre",options:["libre","1:1","4:3","3:2","16:9","9:16","3:4","2:3"]},
    {id:"rotation",libelle:"Rotation",type:"range",min:-45,max:45,valeur:0,unite:"°"},
    {id:"forme",libelle:"Forme",type:"select",valeur:"rectangle",options:["rectangle","cercle","arrondi","perspective"]}]),
  O("Transformer","redimensionner","Redimensionner","Pourcentage, préréglages et tailles courantes, ratio verrouillable ; pixels en option avancée seulement.",[P.pourcentage,
    {id:"taille-courante",libelle:"Taille courante",type:"select",valeur:"pourcentage",options:["pourcentage","3840","1920","1280","1080","800","512"]},
    {id:"ratio-verrouille",libelle:"Ratio verrouillé",type:"checkbox",valeur:true},
    {id:"algo",libelle:"Algorithme",type:"select",valeur:"lissage",options:["lissage","pixel-art","plus-proche"]},
    {...P.largeur,avance:true},{...P.hauteur,avance:true}]),
  O("Transformer","compression","Compression et export","Format, qualité, poids cible, profils d'export.",[P.format,P.qualite,{id:"poids",libelle:"Poids cible (0 = aucun)",type:"range",min:0,max:5000,step:50,valeur:0,unite:" Ko"},
    {id:"profil",libelle:"Profil",type:"select",valeur:"personnalise",options:["personnalise","web-1600","miniature-512","photo-qualite","icone-256"]}]),
  O("Transformer","rotation","Rotation et retournement","Angle libre, 90°, miroirs horizontal et vertical.",[P.angle,{id:"miroir",libelle:"Miroir",type:"select",valeur:"aucun",options:["aucun","horizontal","vertical","les-deux"]}]),
  O("Assembler","assemblage","Assemblage et superposition","Côte à côte, vertical, superposition avec opacité des fichiers sélectionnés.",[
    {id:"mode",libelle:"Mode",type:"select",valeur:"horizontal",options:["horizontal","vertical","superposition","grille"]},
    {id:"opacite",libelle:"Opacité %",type:"range",min:5,max:100,valeur:70}]),
  O("Assembler","decoupage","Découpage en grille","Tuiles ZIP, lignes et colonnes.",[P.colonnes,P.lignes,P.format]),
  O("Assembler","collage","Collage","Grille de collage avec marges, fond et coins arrondis.",[P.colonnes,P.lignes,P.couleur,{id:"marge",libelle:"Marge px",type:"range",min:0,max:80,valeur:16}]),
  O("Assembler","mosaique","Photomosaïque","Image reconstruite avec les autres fichiers ouverts comme tuiles.",[{id:"tuiles",libelle:"Tuiles par côté",type:"range",min:4,max:80,valeur:24}]),
  O("Assembler","comparaison","Comparaison pixel à pixel","Différence, pourcentage de pixels différents, carte de différence.",[]),
  O("Couleurs","palette","Palette et pipette","Couleurs dominantes, harmonies, pipette au toucher sur l'image.",[{id:"nombre",libelle:"Couleurs",type:"range",min:2,max:24,valeur:8}]),
  O("Couleurs","degrade","Dégradés","Linéaire, radial, conique, deux couleurs, sur image ou nouvelle toile.",[
    {id:"mode",libelle:"Mode",type:"select",valeur:"lineaire",options:["lineaire","radial","conique","remplacer"]},P.couleur,P.couleur2,P.intensite]),
  O("Marquer","filigrane","Filigranes","Texte répété, image jointe, tampon, horodatage.",[P.texte,P.couleur,P.intensite,P.fichier,
    {id:"mode",libelle:"Mode",type:"select",valeur:"repete",options:["repete","centre","tampon","horodatage","image"]}]),
  O("Marquer","steganographie","Stéganographie LSB","Cacher ou relire un texte dans les pixels PNG.",[P.texte,{id:"mode",libelle:"Mode",type:"select",valeur:"cacher",options:["cacher","relire"]}]),
  O("Infos","exif","EXIF","Lire, supprimer, ou écrire description et artiste en commentaire JPEG.",[
    {id:"mode",libelle:"Mode",type:"select",valeur:"lire",options:["lire","supprimer","ecrire"]},P.texte]),
  O("Infos","ocr","OCR","Reporté : aucun moteur OCR libre léger audité intégré ; le Convertisseur garde l'extraction documentaire.",[],"reporte"),
  O("Infos","codes","Codes-barres et QR","Créer Code 39, EAN-13 et QR si disponible ; lire avec BarcodeDetector du navigateur.",[P.texte,
    {id:"mode",libelle:"Mode",type:"select",valeur:"code39",options:["code39","ean13","qr","lire"]}]),
  O("Infos","base64-ascii","Base64 et ASCII art","Encoder le fichier, ou dessiner l'image en caractères.",[
    {id:"mode",libelle:"Mode",type:"select",valeur:"ascii",options:["ascii","base64","base64-image"]},
    {id:"largeur",libelle:"Largeur ASCII",type:"range",min:20,max:240,valeur:100}]),
  O("Infos","generer","Textures et générateurs","Perlin, fractale, bruit, damier, dégradé, mire de test.",[
    {id:"mode",libelle:"Générateur",type:"select",valeur:"perlin",options:["perlin","fractale","bruit","damier","degrade","mire"]},
    {id:"largeur",libelle:"Largeur",type:"range",min:128,max:2048,step:64,valeur:1024,unite:" px"},
    {id:"hauteur",libelle:"Hauteur",type:"range",min:128,max:2048,step:64,valeur:1024,unite:" px"},P.couleur,P.couleur2]),
  O("Infos","chiffrement","Chiffrement de fichier","AES-GCM local avec mot de passe, fichier .pwavron-chiffre ; déchiffrement inverse.",[P.motdepasse,
    {id:"mode",libelle:"Mode",type:"select",valeur:"chiffrer",options:["chiffrer","dechiffrer"]}]),
  O("Animation","images-animation","Images vers GIF, WebP animé, APNG","Fichiers sélectionnés dans l'ordre, durée et taille en curseurs, boucle.",[
    {id:"format",libelle:"Format",type:"select",valeur:"gif",options:["gif","webp","apng"]},P.duree,P.boucle,
    {id:"largeur",libelle:"Largeur",type:"range",min:64,max:1920,step:16,valeur:480,unite:" px"}]),
  O("Animation","animation-images","Animation vers images","GIF, WebP animé ou APNG décomposé en ZIP de PNG.",[P.format]),
  O("Animation","fusion-animation","Fusion et conversion d'animations","Fusionner les animations sélectionnées ou convertir GIF/WebP/APNG.",[
    {id:"format",libelle:"Format",type:"select",valeur:"gif",options:["gif","webp","apng"]},P.duree,P.boucle]),
  O("Animation","lire-animation","Lire l'animation","Aperçu animé plein cadre, pause par le navigateur.",[]),
  O("PDF","images-pdf","Images vers PDF","Une page par image sélectionnée, module PDF partagé.",[]),
  O("PDF","pdf-images","PDF vers images","Pages rendues en PNG ou JPEG, ZIP si plusieurs.",[P.format]),
  O("IA","ia","IA fond, upscale, débruitage, colorisation","Reporté honnêtement : aucun modèle libre audité, poids et licence à afficher avant tout ajout.",[],"reporte"),
  O("Vidéo","video-compresseur","Compresseur vidéo","Alléger une vidéo : préréglage ou poids cible au curseur, résolution et débit réglables, estimation avant, aperçu avant/après, original jamais écrasé.",[
    {id:"prereglage",libelle:"Préréglage",type:"select",valeur:"equilibre",options:["personnalise","leger","equilibre","qualite","cible-8","cible-25"]},
    {id:"poids-cible",libelle:"Poids cible",type:"range",min:1,max:200,step:1,valeur:25,unite:" Mo"},
    {id:"resolution",libelle:"Résolution max",type:"select",valeur:"720",options:["originale","2160","1440","1080","720","480","360"]},
    {id:"debit",libelle:"Débit vidéo",type:"range",min:100,max:20000,step:100,valeur:2500,unite:" kb/s"},
    {id:"debit-audio",libelle:"Débit audio",type:"select",valeur:"96",options:["0","64","96","128","192"]},
    {id:"format",libelle:"Format",type:"select",valeur:"mp4",options:["mp4","webm"]}]),
  O("Vidéo","video-decouper","Découper, diviser, vitesse","Trim début/fin, division en deux, vitesse, inversion et boucle.",[P.debut,P.fin,P.vitesse,
    {id:"mode",libelle:"Mode",type:"select",valeur:"decouper",options:["decouper","diviser","vitesse","inverser","boucler","figee"]},
    {id:"format",libelle:"Format",type:"select",valeur:"mp4",options:["mp4","webm","mkv","mov"]}]),
  O("Vidéo","video-transformer","Recadrer, redimensionner, compresser","Taille en pourcentage, rotation et débit en curseurs, format, filtres vidéo.",[P.pourcentage,P.angle,
    {id:"debit",libelle:"Débit vidéo",type:"range",min:200,max:20000,step:100,valeur:2500,unite:" kb/s"},
    {...P.largeur,avance:true},{...P.hauteur,avance:true},
    {id:"filtre",libelle:"Filtre",type:"select",valeur:"aucun",options:["aucun","sepia","noir-blanc","inversion","vintage","dramatique"]},
    {id:"format",libelle:"Format",type:"select",valeur:"mp4",options:["mp4","webm","mkv","mov"]}]),
  O("Vidéo","video-audio","Audio vidéo","Couper le son, extraire, remplacer par un fichier joint, retirer les silences simples.",[
    {id:"mode",libelle:"Mode",type:"select",valeur:"extraire",options:["extraire","couper-son","remplacer","silences"]},P.fichier,
    {id:"format",libelle:"Format",type:"select",valeur:"mp4",options:["mp4","webm","mkv","mov","mp3","opus","wav"]}]),
  O("Vidéo","video-texte","Filigrane et sous-titres","Texte incrusté ou sous-titres .srt/.vtt joints incrustés en bas.",[P.texte,P.couleur,P.fichier,
    {id:"mode",libelle:"Mode",type:"select",valeur:"filigrane",options:["filigrane","sous-titres"]}]),
  O("Vidéo","video-images","Vidéo vers images et planche contact","Images extraites ZIP ou planche contact unique.",[
    {id:"mode",libelle:"Mode",type:"select",valeur:"planche",options:["planche","images","gif"]},
    {id:"nombre",libelle:"Images",type:"range",min:2,max:60,valeur:12},P.debut,P.fin]),
  O("Vidéo","video-assembler","Assembler, collage, fondu, superposition","Vidéos sélectionnées bout à bout, collage grille, fondu simple, superposition image.",[
    {id:"mode",libelle:"Mode",type:"select",valeur:"bout-a-bout",options:["bout-a-bout","collage","fondu","superposition"]},P.fichier]),
  O("Vidéo","animation-video","Animation vers vidéo","GIF, WebP animé ou APNG converti en MP4/WebM.",[
    {id:"format",libelle:"Format",type:"select",valeur:"mp4",options:["mp4","webm"]},P.duree]),
  O("Lot","lot","Traitement par lots","Applique le dernier filtre ou export aux fichiers sélectionnés, ZIP de résultats.",[P.format,P.qualite]),
];
OUTILS.find(o=>o.id==="filtres").params[1].options=(M.FILTRES??[]).map(f=>f.id);
const FAMILLES = ["Tout", ...new Set(OUTILS.map(o=>o.famille))];
function afficherFamilles() {
  const zone = $("familles"); zone.replaceChildren();
  for (const famille of FAMILLES) {
    const bouton = document.createElement("button"); bouton.type="button"; bouton.textContent=famille;
    bouton.setAttribute("aria-pressed", String(famille===familleActive));
    bouton.addEventListener("click",()=>{familleActive=famille;afficherFamilles();afficherOutils();});
    zone.append(bouton);
  }
}
function afficherOutils() {
  const recherche = $("recherche-outil").value.trim().toLocaleLowerCase("fr");
  const zone = $("outils"); zone.replaceChildren();
  for (const outil of OUTILS.filter(o =>
    (familleActive==="Tout" || o.famille===familleActive)
    && (!recherche || `${o.famille} ${o.libelle} ${o.description}`.toLocaleLowerCase("fr").includes(recherche)))) {
    const bouton=document.createElement("button"); bouton.type="button";
    bouton.className="outil"+(outil.etat==="reporte"?" indisponible":"");
    bouton.dataset.outil=outil.id; bouton.title=outil.description;
    const titre=document.createElement("strong"); titre.textContent=outil.libelle;
    const detail=document.createElement("span");
    detail.textContent=`${outil.famille}${outil.etat==="reporte"?" · reporté":outil.etat==="manuel"?" · manuel":""}`;
    bouton.append(titre,detail);
    bouton.addEventListener("click",()=>ouvrirOutil(outil));
    zone.append(bouton);
  }
  if (!zone.children.length) zone.textContent="Aucun outil trouvé.";
}
$("recherche-outil").addEventListener("input", afficherOutils);

// ---------- Outils image ----------
function pixelsCanvas(canvas) { return canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height); }
function poserPixels(canvas, imageData) { canvas.getContext("2d").putImageData(imageData,0,0); }
function appliquerPixels(canvas, filtre, params={}) {
  const image = pixelsCanvas(canvas);
  if (typeof M.appliquerFiltrePixels === "function") {
    const sortie = M.appliquerFiltrePixels(image.data, canvas.width, canvas.height, filtre, params);
    image.data.set(sortie?.data ?? sortie);
  } else {
    const d=image.data, k=(params.intensite??60)/100;
    for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2],gris=.299*r+.587*g+.114*b;
      let nr=r,ng=g,nb=b;
      if(filtre==="noir-blanc") nr=ng=nb=gris;
      if(filtre==="sepia"){nr=gris*1.07+30;ng=gris*.85+15;nb=gris*.6;}
      if(filtre==="inversion"){nr=255-r;ng=255-g;nb=255-b;}
      d[i]=r+(nr-r)*k;d[i+1]=g+(ng-g)*k;d[i+2]=b+(nb-b)*k;}
  }
  poserPixels(canvas,image);
}
function appliquerReglages(canvas,p) {
  const image=pixelsCanvas(canvas),d=image.data;
  const lum=p.luminosite*2.55, contraste=(259*(p.contraste*2.55+255))/(255*(259-p.contraste*2.55));
  const sat=1+p.saturation/100, gamma=100/Math.max(20,p.gamma), angle=p.teinte*Math.PI/180;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  for(let i=0;i<d.length;i+=4){
    let r=d[i],g=d[i+1],b=d[i+2];
    r=contraste*(r-128)+128+lum;g=contraste*(g-128)+128+lum;b=contraste*(b-128)+128+lum;
    const gris=.299*r+.587*g+.114*b;r=gris+(r-gris)*sat;g=gris+(g-gris)*sat;b=gris+(b-gris)*sat;
    const nr=(.299+.701*cos+.168*sin)*r+(.587-.587*cos+.330*sin)*g+(.114-.114*cos-.5*sin)*b;
    const ng=(.299-.299*cos-.328*sin)*r+(.587+.413*cos+.035*sin)*g+(.114-.114*cos+.292*sin)*b;
    const nb=(.299-.3*cos+1.25*sin)*r+(.587-.588*cos-1.05*sin)*g+(.114+.886*cos-.203*sin)*b;
    d[i]=255*Math.pow(Math.max(0,Math.min(255,nr+p.temperature))/255,gamma);
    d[i+1]=255*Math.pow(Math.max(0,Math.min(255,ng))/255,gamma);
    d[i+2]=255*Math.pow(Math.max(0,Math.min(255,nb-p.temperature))/255,gamma);
  }
  poserPixels(canvas,image);
}
function exigerImage(item=actif()) {
  if(!item) throw new Error("Ouvre d'abord un fichier.");
  if(!item.canvas) throw new Error("Cet outil demande une image ouverte et décodable.");
  return item;
}
function exigerVideo(item=actif()) {
  if(!item || item.kind!=="video") throw new Error("Ouvre d'abord une vidéo.");
  return item;
}
function resultatBlob(item,blob,nom,texte="") {
  item.resultat={blob,nom}; item.modifie=true;
  afficherResultat(`${nom} · ${formaterTaille(blob.size)}${texte?`\n${texte}`:""}\nTouche Enregistrer pour choisir la destination.`);
  statut(`Résultat prêt : ${nom}.`);
  return item.resultat;
}
function afficherResultat(texte) { $("outil-resultat").hidden=false; $("outil-resultat").textContent=texte; }
async function exporterCanvas(item,format,qualite=88,poidsKo=0) {
  format=format==="jpg"?"jpg":format;
  if(format==="pdf") return imagesVersPdf([item]);
  if(["avif","gif","tiff"].includes(format)) {
    const magick=await moteurMagick();
    const png=await canvasBlob(item.canvas);
    const formats={avif:"Avif",gif:"Gif",tiff:"Tiff"};
    const octets=magick.ImageMagick.read(new Uint8Array(await png.arrayBuffer()),image=>{
      image.quality=qualite; return image.write(magick.MagickFormat[formats[format]],d=>d.slice());});
    return new Blob([octets],{type:MIME[format]});
  }
  if(format==="bmp"||format==="ico") {
    const png=await canvasBlob(item.canvas);
    if(format==="ico") {
      const data=new Uint8Array(await png.arrayBuffer()),out=new Uint8Array(22+data.length),v=new DataView(out.buffer);
      v.setUint16(2,1,true);v.setUint16(4,1,true);out[6]=item.canvas.width>=256?0:item.canvas.width;
      out[7]=item.canvas.height>=256?0:item.canvas.height;v.setUint16(10,1,true);v.setUint16(12,32,true);
      v.setUint32(14,data.length,true);v.setUint32(18,22,true);out.set(data,22);
      return new Blob([out],{type:MIME.ico});
    }
    const image=pixelsCanvas(item.canvas),ligne=Math.ceil(item.canvas.width*3/4)*4,taille=54+ligne*item.canvas.height;
    const out=new Uint8Array(taille),v=new DataView(out.buffer);out.set([66,77]);
    v.setUint32(2,taille,true);v.setUint32(10,54,true);v.setUint32(14,40,true);
    v.setInt32(18,item.canvas.width,true);v.setInt32(22,-item.canvas.height,true);
    v.setUint16(26,1,true);v.setUint16(28,24,true);v.setUint32(34,ligne*item.canvas.height,true);
    for(let y=0;y<item.canvas.height;y++)for(let x=0;x<item.canvas.width;x++){
      const s=(y*item.canvas.width+x)*4,c=54+y*ligne+x*3;
      out[c]=image.data[s+2];out[c+1]=image.data[s+1];out[c+2]=image.data[s];}
    return new Blob([out],{type:MIME.bmp});
  }
  let q=qualite/100, blob=await canvasBlob(item.canvas,MIME[format]??"image/png",q);
  while(poidsKo && blob.size>poidsKo*1024 && q>.12 && ["jpg","webp"].includes(format)) {
    q-=.08; blob=await canvasBlob(item.canvas,MIME[format],q);
  }
  return blob;
}
function champParam(id) { return $("outil-reglages").querySelectorAll("[data-param]").find(c => c.dataset.param === id) ?? null; }
function majSorties() {
  for (const champ of $("outil-reglages").querySelectorAll("[data-param]")) {
    const sortie = champ._sortie; if (sortie) sortie.textContent = `${champ.value}${champ.dataset.unite ?? ""}`;
  }
}
function definirCouleur(hex, { memoriser = true } = {}) {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? "")) return;
  couleurActuelle = hex.toLowerCase();
  stockage.ecrire("couleur", couleurActuelle);
  if (memoriser) {
    couleursRecentes = [couleurActuelle, ...couleursRecentes.filter(c => c !== couleurActuelle)].slice(0, 12);
    stockage.ecrire("couleurs-recentes", couleursRecentes);
  }
  const champCible = champParam(cibleCouleur); if (champCible) champCible.value = couleurActuelle;
  for (const pastille of $("outil-reglages").querySelectorAll("[data-pastille-couleur]"))
    if (pastille.dataset.pastilleCouleur === cibleCouleur) pastille.style.background = couleurActuelle;
  $("pastille-couleur-scene").style.background = couleurActuelle;
  $("barre-couleur-pastille").style.background = couleurActuelle;
  $("couleur-actuelle").style.background = couleurActuelle;
  $("couleur-hex").value = couleurActuelle;
  $("couleur-native").value = couleurActuelle;
  const [h, sat, lum] = hexVersHsl(couleurActuelle);
  $("couleur-teinte").value = h; $("couleur-saturation").value = sat; $("couleur-luminosite").value = lum;
  $("sortie-teinte").textContent = `${h}°`; $("sortie-saturation").textContent = `${sat} %`;
  $("sortie-luminosite").textContent = `${lum} %`;
  $("couleur-favori").setAttribute("aria-pressed", String(couleursFavorites.includes(couleurActuelle)));
  afficherPalettesCouleur(); placerElementTexte(); majApercuPinceau();
}
function hexVersHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b), l = (max + min) / 2;
  if (max === min) return [0, 0, Math.round(l * 100)];
  const d = max - min, sat = l > .5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(sat * 100), Math.round(l * 100)];
}
function hslVersHex(h, sat, lum) {
  sat /= 100; lum /= 100;
  const c = (1 - Math.abs(2 * lum - 1)) * sat, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = lum - c / 2;
  const [r,g,b] = h < 60 ? [c,x,0] : h < 120 ? [x,c,0] : h < 180 ? [0,c,x]
    : h < 240 ? [0,x,c] : h < 300 ? [x,0,c] : [c,0,x];
  return "#" + [r,g,b].map(v => Math.round((v + m) * 255).toString(16).padStart(2,"0")).join("");
}
function afficherPalettesCouleur() {
  const base = ["#000000","#ffffff","#808080","#c0c0c0","#ff2d78","#e11d48","#f97316","#f59e0b",
    "#facc15","#84cc16","#22c55e","#14b8a6","#06b6d4","#0891b2","#2563eb","#4f46e5",
    "#7c3aed","#c026d3","#92400e","#fef3c7","#dcfce7","#dbeafe","#fae8ff","#111827"];
  const remplir = (id, couleurs) => {
    const zone = $(id); zone.replaceChildren();
    for (const hex of couleurs) {
      const b = document.createElement("button"); b.type = "button";
      b.style.background = hex; b.dataset.couleur = hex;
      b.title = hex; b.setAttribute("aria-label", `Couleur ${hex}`);
      b.setAttribute("aria-pressed", String(hex === couleurActuelle));
      b.addEventListener("click", () => definirCouleur(hex));
      zone.append(b);
    }
    if (!couleurs.length) zone.textContent = "Aucune pour l'instant.";
  };
  remplir("palette-couleurs", base);
  remplir("palette-recentes", couleursRecentes);
  remplir("palette-favorites", couleursFavorites);
}
function majApercuPinceau() {
  const p = outilActif?.id === "dessin" ? lireParams() : {};
  const apercu = $("apercu-pinceau");
  const taille = Math.max(6, Math.min(90, (p.rayon ?? 12) * 2));
  apercu.style.width = `${taille}px`; apercu.style.height = `${taille}px`;
  apercu.style.background = couleurActuelle;
  apercu.style.opacity = String((p.opacite ?? 100) / 100);
}
function restaurerApercu() {
  const item = actif();
  if (apercuBase && item?.canvas) { item.canvas = clonerCanvas(apercuBase); }
  apercuBase = null; apercuActif = false;
  $("toile").style.transform = "";
}
function apercuEnDirect() {
  const item = actif(); if (!item?.canvas || !outilActif) return;
  if (!["filtres","reglages"].includes(outilActif.id)) return;
  if (!apercuBase) apercuBase = clonerCanvas(item.canvas);
  const copie = clonerCanvas(apercuBase), p = lireParams();
  if (outilActif.id === "filtres") appliquerPixels(copie, p.filtre, p);
  else appliquerReglages(copie, p);
  item.canvas = copie; apercuActif = true; afficherScene();
}
function fermerOutil({ restaurer = true } = {}) {
  if (restaurer) restaurerApercu();
  $("panneau-outil").hidden = true;
  $("surcouche-recadrage").hidden = true;
  $("surcouche-texte").hidden = true;
  $("pastille-couleur-scene").hidden = true;
  $("apercu-pinceau").hidden = true;
  $("toile").style.transform = "";
  for (const b of $("barre-basse").querySelectorAll("[data-rapide]")) b.setAttribute("aria-pressed","false");
  outilActif = null;
}
function ouvrirOutil(outil) {
  if (outilActif && outilActif.id !== outil.id) restaurerApercu();
  outilActif = outil; $("panneau-outil").hidden = false;
  $("panneau-catalogue").hidden = true;
  $("outil-titre").textContent = outil.libelle;
  $("outil-description").textContent = outil.description;
  $("outil-resultat").hidden = true;
  const zone = $("outil-reglages"); zone.replaceChildren();
  const avances = document.createElement("details"); avances.className = "avance";
  const resume = document.createElement("summary"); resume.textContent = "Options avancées (pixels, valeurs exactes)";
  avances.append(resume);
  let aAvance = false;
  for (const param of outil.params) {
    const label = document.createElement("label");
    const titre = document.createElement("span"); titre.textContent = param.libelle; label.append(titre);
    let champ;
    if (param.type === "select") {
      champ = document.createElement("select");
      for (const option of param.options) { const o = document.createElement("option"); o.value = option; o.textContent = option; champ.append(o); }
      champ.value = param.valeur;
      if (param.options.length <= 9) {
        champ.hidden = true;
        const pastilles = document.createElement("div"); pastilles.className = "pastilles";
        for (const option of param.options) {
          const b = document.createElement("button"); b.type = "button"; b.textContent = option;
          b.dataset.valeur = option; b.title = `${param.libelle} : ${option}`;
          b.setAttribute("aria-label", `${param.libelle} : ${option}`);
          b.setAttribute("aria-pressed", String(option === param.valeur));
          b.addEventListener("click", () => {
            champ.value = option;
            for (const autre of pastilles.children) autre.setAttribute("aria-pressed", String(autre === b));
            surChangementParam(param.id);
          });
          pastilles.append(b);
        }
        label.append(pastilles);
      }
    } else if (param.type === "color") {
      champ = document.createElement("input"); champ.type = "color";
      champ.value = param.id === "couleur" ? couleurActuelle : param.valeur; champ.hidden = true;
      const pastille = document.createElement("button"); pastille.type = "button";
      pastille.className = "pastille-couleur-scene"; pastille.style.position = "static";
      pastille.style.background = champ.value; pastille.dataset.pastilleCouleur = param.id;
      pastille.title = "Couleur"; pastille.setAttribute("aria-label", "Couleur");
      pastille.setAttribute("data-description", "Ouvre la palette, le nuancier, les récentes, les favorites et la pipette.");
      pastille.addEventListener("click", () => { cibleCouleur = param.id;
        if (param.id === "couleur2") definirCouleur(champ.value, { memoriser:false });
        $("panneau-couleur").hidden = false; afficherPalettesCouleur(); });
      label.append(pastille);
    } else {
      champ = document.createElement("input"); champ.type = param.type;
      if (param.min !== undefined) champ.min = param.min;
      if (param.max !== undefined) champ.max = param.max;
      if (param.step !== undefined) champ.step = param.step;
      if (param.type === "checkbox") champ.checked = Boolean(param.valeur);
      else if (param.type !== "file") champ.value = param.valeur ?? "";
      if (param.type === "range") {
        const sortie = document.createElement("output"); champ._sortie = sortie;
        champ.dataset.unite = param.unite ?? ""; titre.append(sortie);
      }
    }
    champ.id = `param-${param.id}`; champ.dataset.param = param.id;
    champ.addEventListener("input", () => { majSorties(); surChangementParam(param.id); });
    champ.addEventListener("change", () => { majSorties(); surChangementParam(param.id); });
    label.append(champ);
    if (param.avance) { avances.append(label); aAvance = true; } else zone.append(label);
  }
  if (aAvance) zone.append(avances);
  // Préréglages de taille sans pixels.
  if (outil.id === "redimensionner" || outil.id === "video-transformer") {
    const ligne = document.createElement("div"); ligne.className = "pastilles";
    ligne.setAttribute("aria-label", "Préréglages de taille");
    for (const pct of [25, 50, 75, 100, 150, 200]) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = `${pct} %`;
      b.dataset.prereglageTaille = String(pct);
      b.title = `Taille ${pct} %`; b.setAttribute("aria-label", `Taille ${pct} %`);
      b.addEventListener("click", () => {
        const champ = champParam("pourcentage"); if (champ) champ.value = pct;
        const courante = champParam("taille-courante"); if (courante) courante.value = "pourcentage";
        majSorties(); surChangementParam("pourcentage");
      });
      ligne.append(b);
    }
    const resultat = document.createElement("p"); resultat.className = "resultat-taille";
    resultat.id = "resultat-taille"; resultatTailleEl = resultat; zone.append(ligne, resultat);
  }
  if (outil.id === "video-compresseur") {
    const estimation = document.createElement("p");
    estimation.className = "resultat-taille"; estimation.id = "estimation-compression";
    estimation.setAttribute("aria-live", "polite");
    estimationCompresseurEl = estimation;
    zone.append(estimation);
  }
  preparerOutil();
  majSorties();
  if (outil.id === "video-compresseur") majEstimationCompression();
  for (const b of $("barre-basse").querySelectorAll("[data-rapide]"))
    b.setAttribute("aria-pressed", String(b.dataset.rapide === outil.id));
  if (["dessin","formes","lasso","fond-manuel","visages"].includes(outil.id))
    statut("Dessine directement sur l'image, deux doigts pour annuler.");
  if (outil.id === "recadrage") statut("Glisse le cadre ou ses poignées sur l'image.");
  if (outil.id === "texte-sticker") statut("Glisse le texte sur l'image, poignées pour taille et rotation.");
  if (outil.id === "lire-animation") afficherScene();
}
function preparerOutil() {
  const item = actif();
  if (outilActif?.id !== "video-compresseur") $("compresseur-apercu").hidden = true;
  $("surcouche-recadrage").hidden = outilActif?.id !== "recadrage";
  $("surcouche-texte").hidden = outilActif?.id !== "texte-sticker";
  if (outilActif?.id === "recadrage") { cadreRecadrage = { x:.08, y:.08, w:.84, h:.84 }; }
  if (outilActif?.id === "texte-sticker") {
    elementTexte = { x:.5, y:.5, taille:Number(champParam("taille")?.value ?? 64), rotation:0 };
    $("element-texte-image").hidden = true; $("element-texte-contenu").hidden = false;
  }
  if (["redimensionner","video-transformer"].includes(outilActif?.id)) majTailleDepuisPourcentage();
  if (outilActif?.id?.startsWith("video-") && $("video").duration) {
    for (const id of ["debut","fin"]) { const c = champParam(id); if (c) c.max = Math.ceil($("video").duration); }
  }
  if (["filtres","reglages"].includes(outilActif?.id) && item?.canvas) apercuEnDirect();
  afficherScene();
}
function dimensionsSource() {
  const item = actif();
  if (item?.kind === "video") return { w: $("video").videoWidth || 1280, h: $("video").videoHeight || 720 };
  return { w: item?.canvas?.width ?? 1024, h: item?.canvas?.height ?? 1024 };
}
function majTailleDepuisPourcentage() {
  const pct = Number(champParam("pourcentage")?.value ?? 100);
  const courante = champParam("taille-courante")?.value ?? "pourcentage";
  const { w, h } = dimensionsSource();
  let nw, nh;
  if (courante !== "pourcentage") { nw = Number(courante); nh = Math.round(h * nw / w); }
  else { nw = Math.max(1, Math.round(w * pct / 100)); nh = Math.max(1, Math.round(h * pct / 100)); }
  const verrou = champParam("ratio-verrouille");
  if (!verrou || verrou.checked || courante !== "pourcentage") {
    const cl = champParam("largeur"), ch = champParam("hauteur");
    if (cl) cl.value = nw; if (ch) ch.value = nh;
  } else {
    const cl = champParam("largeur"); if (cl) cl.value = nw;
    nh = Number(champParam("hauteur")?.value ?? nh);
  }
  const resultat = resultatTailleEl;
  if (resultat) resultat.textContent = `${w}×${h} → ${nw}×${nh} px`;
  $("toile").style.transform = outilActif?.id === "redimensionner"
    ? `scale(${Math.max(.15, Math.min(1.4, nw / w))})` : "";
  return { nw, nh };
}
function surChangementParam(id) {
  if (!outilActif) return;
  if (["filtres","reglages"].includes(outilActif.id)) apercuEnDirect();
  if (outilActif.id === "redimensionner" || outilActif.id === "video-transformer") {
    if (id === "largeur" || id === "hauteur") {
      const { w } = dimensionsSource();
      const pct = champParam("pourcentage");
      if (pct && id === "largeur") pct.value = Math.round(Number(champParam("largeur").value) / w * 100);
      const resultat = resultatTailleEl;
      if (resultat) resultat.textContent = `${dimensionsSource().w}×${dimensionsSource().h} → ${champParam("largeur")?.value}×${champParam("hauteur")?.value} px`;
    } else majTailleDepuisPourcentage();
  }
  if (outilActif.id === "recadrage" && id === "ratio") appliquerRatioRecadrage();
  if (outilActif.id === "recadrage" && id === "rotation")
    $("toile").style.transform = `rotate(${Number(champParam("rotation")?.value ?? 0)}deg)`;
  if (outilActif.id === "rotation")
    $("toile").style.transform = `rotate(${Number(champParam("angle")?.value ?? 0)}deg)`;
  if (outilActif.id === "texte-sticker") {
    if (id === "taille") elementTexte.taille = Number(champParam("taille").value);
    if (id === "fichier") {
      const fichier = champParam("fichier")?.files?.[0];
      if (fichier && typeDe(fichier.name) === "image") {
        $("element-texte-image").src = URL.createObjectURL(fichier);
        $("element-texte-image").hidden = false; $("element-texte-contenu").hidden = true;
      }
    }
    placerElementTexte();
  }
  if (outilActif.id === "dessin") majApercuPinceau();
  if (outilActif.id === "video-compresseur") surChangementCompresseur(id);
  if (outilActif.id?.startsWith("video-") && (id === "debut" || id === "fin")) {
    const v = Number(champParam(id)?.value ?? 0);
    if ($("video").duration) $("video").currentTime = Math.min(v, $("video").duration);
    statut(`${id === "debut" ? "Début" : "Fin"} : ${v.toFixed(1)} s`);
  }
}
// ---------- Compresseur vidéo ----------
function reglagesCompresseur() {
  const p = lireParams();
  const duree = $("video").duration || 0;
  const { w, h } = dimensionsSource();
  const hauteurMax = p.resolution === "originale" ? 0 : Number(p.resolution);
  const dims = dimensionsCompression({ largeur: w, hauteur: h, hauteurMax });
  return { ...p, duree, dims,
    estimation: estimerTailleVideo({ dureeSecondes: duree,
      debitVideo: p.debit, debitAudio: Number(p["debit-audio"]) }) };
}
function majEstimationCompression() {
  const zone = estimationCompresseurEl;
  if (!zone) return;
  const item = actif();
  const r = reglagesCompresseur();
  if (!item || item.kind !== "video") {
    zone.textContent = "Ouvre d'abord une vidéo pour estimer la taille compressée.";
    return;
  }
  zone.textContent = r.duree
    ? `Avant : ${formaterTaille(item.fichier.size)} · estimation après : ≈ ${formaterTaille(r.estimation)}`
      + ` · ${r.dims.largeur}×${r.dims.hauteur} · ${r.debit} kb/s vidéo`
    : `Avant : ${formaterTaille(item.fichier.size)} · lance la lecture une seconde pour connaître la durée et estimer.`;
}
function appliquerPrereglageCompresseur(nom) {
  const duree = $("video").duration || 0;
  const poser = (id, valeur) => { const c = champParam(id); if (c) c.value = valeur; };
  const preset = PREREGLAGES_COMPRESSION[nom];
  if (preset) {
    poser("resolution", String(preset.hauteurMax));
    poser("debit", preset.debitVideo);
    poser("debit-audio", String(preset.debitAudio));
  } else if (nom === "cible-8" || nom === "cible-25") {
    const cible = nom === "cible-8" ? 8 : 25;
    poser("poids-cible", cible);
    const debit = debitPourPoidsCible({ dureeSecondes: duree, poidsCibleMo: cible,
      debitAudio: Number(champParam("debit-audio")?.value ?? 96) });
    if (debit) poser("debit", Math.min(20000, debit));
  }
  majSorties(); majEstimationCompression();
}
function surChangementCompresseur(id) {
  if (id === "prereglage") {
    appliquerPrereglageCompresseur(champParam("prereglage")?.value);
    return;
  }
  if (id === "poids-cible") {
    const duree = $("video").duration || 0;
    const debit = debitPourPoidsCible({ dureeSecondes: duree,
      poidsCibleMo: Number(champParam("poids-cible")?.value ?? 0),
      debitAudio: Number(champParam("debit-audio")?.value ?? 96) });
    if (debit) { const c = champParam("debit"); if (c) c.value = Math.min(20000, debit); }
    const pre = champParam("prereglage"); if (pre) pre.value = "personnalise";
    majSorties();
  }
  majEstimationCompression();
}
async function compresserVideo(p) {
  const item = exigerVideo();
  const duree = $("video").duration || 0;
  const { w, h } = dimensionsSource();
  const hauteurMax = p.resolution === "originale" ? 0 : Number(p.resolution);
  const dims = dimensionsCompression({ largeur: w, hauteur: h, hauteurMax });
  statut("Compression en cours, annulable…");
  const blob = await convertirVideo(item, { format: p.format,
    largeur: dims.largeur, hauteur: dims.hauteur, debit: p.debit,
    debitAudio: Number(p["debit-audio"]), forcerTranscodage: true });
  if (annulation) throw new Error("Compression annulée.");
  const avant = item.fichier.size, apres = blob.size;
  const gain = avant ? Math.round((1 - apres / avant) * 100) : 0;
  const resultat = resultatBlob(item, blob, nouveauNom(item.nom, "compressee", p.format),
    `Avant : ${formaterTaille(avant)} → après : ${formaterTaille(apres)}`
    + (gain > 0 ? ` (−${gain} %)` : " (pas plus léger : baisse le débit ou la résolution)")
    + `. Estimation annoncée : ≈ ${formaterTaille(estimerTailleVideo(
      { dureeSecondes: duree, debitVideo: p.debit, debitAudio: Number(p["debit-audio"]) }))}.`);
  // Aperçu après, à côté de l'original resté dans la scène.
  const apercu = $("compresseur-apercu"), videoApres = $("video-apres");
  videoApres.src = URL.createObjectURL(blob);
  $("compresseur-comparaison").textContent =
    `Avant ${formaterTaille(avant)} · après ${formaterTaille(apres)}`
    + (gain > 0 ? ` · −${gain} %` : "");
  apercu.hidden = false;
  return resultat;
}
function appliquerRatioRecadrage() {
  const ratio = champParam("ratio")?.value ?? "libre";
  if (ratio === "libre") return;
  const [a,b] = ratio.split(":").map(Number), { w, h } = dimensionsSource();
  const cible = (a / b) * (h / w); // h/w en fractions de l'image affichée
  cadreRecadrage.h = Math.min(.96, cadreRecadrage.w / cible);
  if (cadreRecadrage.y + cadreRecadrage.h > 1) cadreRecadrage.y = Math.max(0, 1 - cadreRecadrage.h);
  dessinerCadreRecadrage();
}
$("outil-fermer").addEventListener("click",()=>fermerOutil());
$("outil-annuler").addEventListener("click",()=>fermerOutil());
function lireParams() {
  const params={};
  for(const champ of $("outil-reglages").querySelectorAll("[data-param]")) {
    const id=champ.dataset.param;
    if(champ.type==="checkbox")params[id]=champ.checked;
    else if(champ.type==="file")params[id]=champ.files?.[0]??null;
    else if(champ.type==="range"||champ.type==="number")params[id]=Number(champ.value);
    else params[id]=champ.value;
  }
  return params;
}
$("outil-appliquer").addEventListener("click",async()=>{
  if(!outilActif)return;
  annulation=false;$("progression-zone").hidden=false;$("progression").value=10;
  try{const id=outilActif.id;await appliquerOutil(outilActif,lireParams(),false);$("progression").value=100;
    if(["recadrage","redimensionner","texte-sticker","rotation"].includes(id))fermerOutil({restaurer:false});}
  catch(e){statut(normaliserErreur(e).message);afficherResultat(normaliserErreur(e).message);}
  finally{setTimeout(()=>{$("progression-zone").hidden=true;},500);}
});
$("outil-lot").addEventListener("click",async()=>{
  if(!outilActif)return;annulation=false;$("progression-zone").hidden=false;
  try{await appliquerOutil(outilActif,lireParams(),true);$("progression").value=100;}
  catch(e){statut(normaliserErreur(e).message);}
  finally{setTimeout(()=>{$("progression-zone").hidden=true;},500);}
});
$("annuler-tache").addEventListener("click",()=>{annulation=true;conversionEnCours?.cancel?.();statut("Annulation demandée.");});

async function appliquerOutil(outil,p,lot=false) {
  if(outil.etat==="reporte") { afficherResultat(outil.description); statut("Outil reporté, raison affichée."); return; }
  if(lot && !["filtres","reglages","compression","redimensionner","rotation","lot"].includes(outil.id))
    throw new Error("Le lot concerne filtres, réglages, taille, rotation et export.");
  if(lot) return appliquerLot(outil,p);
  const item=actif();
  switch(outil.id) {
    case "filtres": { const it=exigerImage();
      if (!apercuActif) appliquerPixels(it.canvas,p.filtre,p);
      apercuBase=null; apercuActif=false; it.modifie=true; pousserHistorique(); afficherScene();
      statut(`Filtre ${p.filtre} appliqué.`); return; }
    case "reglages": { const it=exigerImage();
      if (!apercuActif) appliquerReglages(it.canvas,p);
      apercuBase=null; apercuActif=false; it.modifie=true; pousserHistorique(); afficherScene();
      statut("Réglages appliqués."); return; }
    case "courbes": { const it=exigerImage(); appliquerCourbe(it.canvas,p.points); pousserHistorique(); afficherScene();
      afficherResultat(histogrammeTexte(it.canvas)); return; }
    case "lut": { const it=exigerImage(); if(!p.fichier)throw new Error("Joins un fichier .cube.");
      const lut=M.analyserCube ? M.analyserCube(await p.fichier.text()) : analyserCube(await p.fichier.text());
      appliquerLut(it.canvas,lut,p.intensite); pousserHistorique(); afficherScene(); return; }
    case "chaine": return chaineFiltres(p);
    case "dessin": case "formes": statut("Dessine directement sur l'image, le trait est appliqué au relâchement."); return;
    case "texte-sticker": return texteSticker(p);
    case "lasso": case "fond-manuel": case "visages": return appliquerMasque(p,outil.id);
    case "recadrage": return recadrer(p);
    case "redimensionner": return redimensionner(p);
    case "compression": { const it=exigerImage(); let format=p.format, qualite=p.qualite;
      if(p.profil==="web-1600"){redimensionnerCanvas(it,Math.min(1600,it.canvas.width),Math.round(it.canvas.height*Math.min(1600,it.canvas.width)/it.canvas.width));format="webp";}
      if(p.profil==="miniature-512"){redimensionnerCanvas(it,512,Math.round(it.canvas.height*512/it.canvas.width));format="webp";}
      if(p.profil==="photo-qualite"){format="jpg";qualite=95;}
      if(p.profil==="icone-256"){redimensionnerCanvas(it,256,256);format="ico";}
      const blob=await exporterCanvas(it,format,qualite,p.poids);
      return resultatBlob(it,blob,nouveauNom(it.nom,"export",format)); }
    case "rotation": return pivoter(p);
    case "assemblage": return assembler(p);
    case "decoupage": return decouper(p);
    case "collage": return collage(p);
    case "mosaique": return mosaique(p);
    case "comparaison": return comparaisonPixels();
    case "palette": return palette(p);
    case "degrade": return degrade(p);
    case "filigrane": return filigrane(p);
    case "steganographie": return steganographie(p);
    case "exif": return exifOutil(p);
    case "codes": return codesOutil(p);
    case "base64-ascii": return base64Ascii(p);
    case "generer": return generer(p);
    case "chiffrement": return chiffrement(p);
    case "images-animation": return imagesAnimation(p);
    case "animation-images": return animationImages(p);
    case "fusion-animation": return fusionAnimation(p);
    case "lire-animation": afficherScene(); statut("Animation en lecture dans l'aperçu."); return;
    case "images-pdf": { const cibles=selectionnes().filter(i=>i.canvas); if(!cibles.length)throw new Error("Sélectionne des images.");
      return resultatBlob(cibles[0],await imagesVersPdf(cibles),"images-pwavron.pdf"); }
    case "pdf-images": return pdfImages(p);
    case "video-compresseur": case "video-decouper": case "video-transformer": case "video-audio":
    case "video-texte": case "video-images": case "video-assembler":
      return outilVideo(outil.id,p);
    case "animation-video": return animationVideo(p);
    case "lot": return appliquerLot({id:"compression"},p);
    default: throw new Error("Outil non relié.");
  }
}
async function appliquerLot(outil,p) {
  const cibles=selectionnes().filter(i=>i.canvas);
  if(!cibles.length)throw new Error("Sélectionne au moins une image.");
  const entrees=[];
  for(let i=0;i<cibles.length;i++){
    if(annulation)throw new Error("Lot annulé.");
    const copie={...cibles[i],canvas:clonerCanvas(cibles[i].canvas)};
    if(outil.id==="filtres")appliquerPixels(copie.canvas,p.filtre,p);
    if(outil.id==="reglages")appliquerReglages(copie.canvas,p);
    if(outil.id==="redimensionner"){
      const pct=p.pourcentage??100;
      const w=p["taille-courante"] && p["taille-courante"]!=="pourcentage" ? Number(p["taille-courante"])
        : Math.max(1,Math.round(copie.canvas.width*pct/100));
      const h=p["ratio-verrouille"]===false && p.hauteur ? p.hauteur
        : Math.max(1,Math.round(copie.canvas.height*w/copie.canvas.width));
      redimensionnerCanvas(copie,w,h,p.algo);}
    if(outil.id==="rotation")pivoterCanvas(copie,p);
    const format=p.format??"png";
    const blob=await exporterCanvas(copie,format,p.qualite??88,p.poids??0);
    entrees.push({nom:nouveauNom(copie.nom,"lot",format),donnees:new Uint8Array(await blob.arrayBuffer())});
    $("progression").value=Math.round((i+1)/cibles.length*100);
  }
  const blob=new Blob([ecrireZipStocke(entrees)],{type:"application/zip"});
  return resultatBlob(cibles[0],blob,"lot-pwavron.zip",`${entrees.length} image(s) traitée(s).`);
}
function appliquerCourbe(canvas,pointsTexte) {
  const points=pointsTexte.split(";").map(s=>s.split(",").map(Number)).filter(a=>a.length===2&&a.every(Number.isFinite))
    .sort((a,b)=>a[0]-b[0]);
  if(points.length<2)throw new Error("Points de courbe invalides.");
  const table=new Uint8ClampedArray(256);
  for(let x=0;x<256;x++){let a=points[0],b=points.at(-1);
    for(let i=0;i<points.length-1;i++)if(x>=points[i][0]&&x<=points[i+1][0]){a=points[i];b=points[i+1];break;}
    table[x]=a[1]+(b[1]-a[1])*(x-a[0])/Math.max(1,b[0]-a[0]);}
  const image=pixelsCanvas(canvas);
  for(let i=0;i<image.data.length;i+=4){image.data[i]=table[image.data[i]];image.data[i+1]=table[image.data[i+1]];image.data[i+2]=table[image.data[i+2]];}
  poserPixels(canvas,image);
}
function histogrammeTexte(canvas) {
  const image=pixelsCanvas(canvas),bins=Array.from({length:16},()=>[0,0,0]);
  for(let i=0;i<image.data.length;i+=4)for(let c=0;c<3;c++)bins[image.data[i+c]>>4][c]++;
  const max=Math.max(...bins.flat(),1);
  return "Histogramme RVB (16 cases)\n"+bins.map((b,i)=>`${i*16}-${i*16+15}: ${b.map(v=>"█".repeat(Math.max(0,Math.round(v/max*18)))).join(" | ")}`).join("\n");
}
function analyserCube(texte) {
  let taille=0;const valeurs=[];
  for(const ligne of texte.split(/\r?\n/)){const t=ligne.trim();
    if(/^LUT_3D_SIZE/i.test(t))taille=Number(t.split(/\s+/)[1]);
    else if(/^[\d.+-]/.test(t)){const n=t.split(/\s+/).map(Number);if(n.length>=3)valeurs.push(n.slice(0,3));}}
  if(!taille||valeurs.length<taille**3)throw new Error("LUT .cube 3D invalide ou incomplète.");
  return {taille,valeurs};
}
function appliquerLut(canvas,lut,intensite=100) {
  if(M.appliquerLUT3D){const image=pixelsCanvas(canvas);
    image.data.set(M.appliquerLUT3D(image.data,canvas.width,canvas.height,lut,{intensite:intensite/100}));
    poserPixels(canvas,image);return;}
  const image=pixelsCanvas(canvas),d=image.data,n=lut.taille,vals=lut.valeurs??lut.data??lut;
  const k=intensite/100;
  for(let i=0;i<d.length;i+=4){
    const x=Math.round(d[i]/255*(n-1)),y=Math.round(d[i+1]/255*(n-1)),z=Math.round(d[i+2]/255*(n-1));
    const c=vals[x+y*n+z*n*n];if(!c)continue;
    d[i]+=(c[0]*255-d[i])*k;d[i+1]+=(c[1]*255-d[i+1])*k;d[i+2]+=(c[2]*255-d[i+2])*k;}
  poserPixels(canvas,image);
}
async function chaineFiltres(p) {
  const it=exigerImage();
  const texte=p.texte.trim();
  if(!texte||texte==="Pwavron"){
    const chaine=JSON.stringify({pwavron:"chaine-filtres",version:1,filtres:[{id:"sepia",intensite:50},{id:"vignette",intensite:35}]});
    afficherResultat(`Chaîne partageable :\n${chaine}`);return;
  }
  let chaine;try{chaine=JSON.parse(texte);}catch{throw new Error("Chaîne JSON invalide.");}
  for(const f of chaine.filtres??[])appliquerPixels(it.canvas,f.id,f);
  pousserHistorique();afficherScene();statut("Chaîne de filtres appliquée.");
}
async function texteSticker(p) {
  const it=exigerImage(),ctx=it.canvas.getContext("2d");
  const cx=elementTexte.x*it.canvas.width, cy=elementTexte.y*it.canvas.height;
  ctx.save();ctx.translate(cx,cy);ctx.rotate(elementTexte.rotation*Math.PI/180);
  if(p.fichier && typeDe(p.fichier.name)==="image"){
    const calque=await chargerCanvas(p.fichier);
    const w=Math.min(it.canvas.width*.6,Math.max(40,elementTexte.taille*4)),h=calque.height*w/calque.width;
    ctx.globalAlpha=.95;ctx.drawImage(calque,-w/2,-h/2,w,h);ctx.globalAlpha=1;
  } else {
    ctx.fillStyle=p.couleur;ctx.strokeStyle="rgba(0,0,0,.65)";ctx.lineWidth=Math.max(2,p.taille/18);
    ctx.font=`800 ${p.taille}px system-ui,sans-serif`;ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.strokeText(p.texte,0,0);ctx.fillText(p.texte,0,0);
  }
  ctx.restore();
  it.modifie=true;pousserHistorique();afficherScene();statut("Texte posé sur l'image.");
}
let masqueCanvas=null;
function appliquerMasque(p,outilId) {
  const it=exigerImage();
  if(!masqueCanvas){statut("Peins d'abord le masque sur l'image, puis Appliquer.");return;}
  const image=pixelsCanvas(it.canvas),masque=pixelsCanvas(masqueCanvas),action=p.action??"transparence";
  const copie=clonerCanvas(it.canvas);appliquerPixels(copie,action==="pixelisation"?"pixelisation":"flou-boite",{intensite:90,rayon:p.rayon??18});
  const effet=pixelsCanvas(copie);
  for(let i=0;i<image.data.length;i+=4)if(masque.data[i+3]>20){
    if(action==="noir"){image.data[i]=image.data[i+1]=image.data[i+2]=0;}
    else if(action==="transparence"||action==="fond-transparent"||outilId!=="lasso")image.data[i+3]=0;
    else{image.data[i]=effet.data[i];image.data[i+1]=effet.data[i+1];image.data[i+2]=effet.data[i+2];}
  }
  poserPixels(it.canvas,image);masqueCanvas=null;pousserHistorique();afficherScene();statut("Masque appliqué.");
}
function recadrer(p) {
  const it=exigerImage();let src=it.canvas;
  const angle=(p.rotation??0)*Math.PI/180;
  if(angle){
    const cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
    const out=creerCanvas(src.width*cos+src.height*sin,src.width*sin+src.height*cos);
    const c=out.getContext("2d");c.translate(out.width/2,out.height/2);c.rotate(angle);
    c.drawImage(src,-src.width/2,-src.height/2);src=out;
  }
  const x=Math.round(cadreRecadrage.x*src.width),y=Math.round(cadreRecadrage.y*src.height);
  const w=Math.max(1,Math.round(cadreRecadrage.w*src.width)),h=Math.max(1,Math.round(cadreRecadrage.h*src.height));
  const out=creerCanvas(w,h),ctx=out.getContext("2d");
  if(p.forme==="perspective"){
    ctx.transform(1,0,-.08,1,w*.04,0);ctx.drawImage(src,x,y,w,h,-w*.04,0,w*1.08,h);
  } else {
    if(p.forme!=="rectangle"){ctx.beginPath();
      if(p.forme==="cercle")ctx.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2);
      else ctx.roundRect?.(0,0,w,h,Math.min(w,h)*.12);
      ctx.clip();}
    ctx.drawImage(src,x,y,w,h,0,0,w,h);
  }
  it.canvas=out;it.modifie=true;$("toile").style.transform="";
  pousserHistorique();afficherScene();statut(`Recadré : ${w}×${h} px.`);
}
function redimensionnerCanvas(it,w,h,algo="lissage") {
  const out=creerCanvas(w,h),ctx=out.getContext("2d");
  ctx.imageSmoothingEnabled=algo==="lissage";ctx.imageSmoothingQuality="high";
  ctx.drawImage(it.canvas,0,0,out.width,out.height);it.canvas=out;return out;
}
function redimensionner(p){const it=exigerImage();
  const {nw,nh}=majTailleDepuisPourcentage();
  const w=p["ratio-verrouille"]===false&&p.largeur?p.largeur:nw;
  const h=p["ratio-verrouille"]===false&&p.hauteur?p.hauteur:nh;
  redimensionnerCanvas(it,w,h,p.algo);it.modifie=true;$("toile").style.transform="";
  pousserHistorique();afficherScene();statut(`Redimensionné : ${w}×${h} px.`);}
function pivoterCanvas(it,p) {
  const src=it.canvas,angle=(p.angle??0)*Math.PI/180;
  const quart=Math.abs(Math.round(p.angle/90))%2===1;
  const out=creerCanvas(quart?src.height:src.width,quart?src.width:src.height),ctx=out.getContext("2d");
  ctx.translate(out.width/2,out.height/2);ctx.rotate(angle);
  ctx.scale(p.miroir==="horizontal"||p.miroir==="les-deux"?-1:1,p.miroir==="vertical"||p.miroir==="les-deux"?-1:1);
  ctx.drawImage(src,-src.width/2,-src.height/2);it.canvas=out;
}
function pivoter(p){const it=exigerImage();pivoterCanvas(it,p);pousserHistorique();afficherScene();}

async function assembler(p) {
  const cibles=selectionnes().filter(i=>i.canvas);
  if(cibles.length<2)throw new Error("Sélectionne au moins deux images (appui long ou Tout).");
  let out;
  if(p.mode==="superposition"){out=clonerCanvas(cibles[0].canvas);const ctx=out.getContext("2d");
    for(const c of cibles.slice(1)){ctx.globalAlpha=p.opacite/100;ctx.drawImage(c.canvas,0,0,out.width,out.height);}ctx.globalAlpha=1;}
  else if(p.mode==="grille"){const cols=Math.ceil(Math.sqrt(cibles.length)),rows=Math.ceil(cibles.length/cols);
    const w=Math.max(...cibles.map(c=>c.canvas.width)),h=Math.max(...cibles.map(c=>c.canvas.height));
    out=creerCanvas(cols*w,rows*h);const ctx=out.getContext("2d");
    cibles.forEach((c,i)=>ctx.drawImage(c.canvas,(i%cols)*w,Math.floor(i/cols)*h,w,h));}
  else if(p.mode==="vertical"){const w=Math.max(...cibles.map(c=>c.canvas.width));
    const hs=cibles.map(c=>Math.round(c.canvas.height*w/c.canvas.width));
    out=creerCanvas(w,hs.reduce((a,b)=>a+b,0));const ctx=out.getContext("2d");let y=0;
    cibles.forEach((c,i)=>{ctx.drawImage(c.canvas,0,y,w,hs[i]);y+=hs[i];});}
  else{const h=Math.max(...cibles.map(c=>c.canvas.height));
    const ws=cibles.map(c=>Math.round(c.canvas.width*h/c.canvas.height));
    out=creerCanvas(ws.reduce((a,b)=>a+b,0),h);const ctx=out.getContext("2d");let x=0;
    cibles.forEach((c,i)=>{ctx.drawImage(c.canvas,x,0,ws[i],h);x+=ws[i];});}
  const blob=await canvasBlob(out);
  const ajoutes=await ajouterFichiers([blobVersFichier(blob,"assemblage.png")]);
  ajoutes[0].canvas=out;ajoutes[0].original=clonerCanvas(out);afficherScene();
}
async function decouper(p) {
  const it=exigerImage(),entrees=[],w=Math.floor(it.canvas.width/p.colonnes),h=Math.floor(it.canvas.height/p.lignes);
  for(let y=0;y<p.lignes;y++)for(let x=0;x<p.colonnes;x++){
    const tuile=creerCanvas(w,h);tuile.getContext("2d").drawImage(it.canvas,x*w,y*h,w,h,0,0,w,h);
    const blob=await exporterCanvas({...it,canvas:tuile},p.format,90);
    entrees.push({nom:`${baseNom(it.nom)}-${y+1}-${x+1}.${p.format}`,donnees:new Uint8Array(await blob.arrayBuffer())});}
  return resultatBlob(it,new Blob([ecrireZipStocke(entrees)],{type:"application/zip"}),nouveauNom(it.nom,"tuiles","zip"));
}
async function collage(p) {
  const cibles=selectionnes().filter(i=>i.canvas);
  if(!cibles.length)throw new Error("Sélectionne des images.");
  const cols=p.colonnes,rows=Math.ceil(cibles.length/cols),cell=512,m=p.marge;
  const out=creerCanvas(cols*cell+(cols+1)*m,rows*cell+(rows+1)*m),ctx=out.getContext("2d");
  ctx.fillStyle=p.couleur;ctx.fillRect(0,0,out.width,out.height);
  cibles.forEach((c,i)=>{const x=m+(i%cols)*(cell+m),y=m+Math.floor(i/cols)*(cell+m);
    ctx.save();ctx.beginPath();ctx.roundRect?.(x,y,cell,cell,28);ctx.clip();
    const e=Math.max(cell/c.canvas.width,cell/c.canvas.height),w=c.canvas.width*e,h=c.canvas.height*e;
    ctx.drawImage(c.canvas,x+(cell-w)/2,y+(cell-h)/2,w,h);ctx.restore();});
  const blob=await canvasBlob(out);const ajoutes=await ajouterFichiers([blobVersFichier(blob,"collage.png")]);
  ajoutes[0].canvas=out;ajoutes[0].original=clonerCanvas(out);afficherScene();
}
async function mosaique(p) {
  const it=exigerImage(),tuiles=items.filter(i=>i.canvas&&i.id!==it.id);
  if(tuiles.length<2)throw new Error("Ouvre d'autres images comme tuiles.");
  const n=p.tuiles,cell=32,out=creerCanvas(n*cell,n*cell),ctx=out.getContext("2d");
  const moyennes=tuiles.map(t=>({t,c:couleurMoyenne(t.canvas)}));
  const petit=creerCanvas(n,n);petit.getContext("2d").drawImage(it.canvas,0,0,n,n);
  const data=pixelsCanvas(petit).data;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(y*n+x)*4;
    let meilleur=moyennes[0],score=1e18;
    for(const m of moyennes){const s=(m.c[0]-data[i])**2+(m.c[1]-data[i+1])**2+(m.c[2]-data[i+2])**2;
      if(s<score){score=s;meilleur=m;}}
    ctx.drawImage(meilleur.t.canvas,x*cell,y*cell,cell,cell);}
  const blob=await canvasBlob(out);const ajoutes=await ajouterFichiers([blobVersFichier(blob,"photomosaïque.png")]);
  ajoutes[0].canvas=out;ajoutes[0].original=clonerCanvas(out);afficherScene();
}
function couleurMoyenne(canvas){const p=creerCanvas(1,1);p.getContext("2d").drawImage(canvas,0,0,1,1);
  const d=pixelsCanvas(p).data;return [d[0],d[1],d[2]];}
async function comparaisonPixels() {
  const cibles=selectionnes().filter(i=>i.canvas);
  if(cibles.length<2)throw new Error("Sélectionne deux images.");
  const [a,b]=cibles,w=Math.min(a.canvas.width,b.canvas.width),h=Math.min(a.canvas.height,b.canvas.height);
  const ca=creerCanvas(w,h),cb=creerCanvas(w,h);
  ca.getContext("2d").drawImage(a.canvas,0,0,w,h);cb.getContext("2d").drawImage(b.canvas,0,0,w,h);
  const da=pixelsCanvas(ca),db=pixelsCanvas(cb);let differents=0,somme=0;
  for(let i=0;i<da.data.length;i+=4){const d=Math.abs(da.data[i]-db.data[i])+Math.abs(da.data[i+1]-db.data[i+1])+Math.abs(da.data[i+2]-db.data[i+2]);
    somme+=d;if(d>12)differents++;da.data[i]=Math.min(255,d*2);da.data[i+1]=0;da.data[i+2]=0;da.data[i+3]=255;}
  poserPixels(ca,da);
  const blob=await canvasBlob(ca);
  return resultatBlob(a,blob,"difference.png",`${(differents/(w*h)*100).toFixed(2)} % de pixels différents · écart moyen ${(somme/(w*h*3)).toFixed(2)}`);
}
function palette(p) {
  const it=exigerImage();
  let couleurs;
  if(typeof M.paletteCouleurs==="function")couleurs=M.paletteCouleurs(pixelsCanvas(it.canvas).data,it.canvas.width,it.canvas.height,{nombre:p.nombre}).map(c=>c.hex??c);
  else{const compte=new Map(),d=pixelsCanvas(it.canvas).data;
    for(let i=0;i<d.length;i+=16){const cle=[d[i]>>4,d[i+1]>>4,d[i+2]>>4].join(",");
      compte.set(cle,(compte.get(cle)??0)+1);}
    couleurs=[...compte.entries()].sort((a,b)=>b[1]-a[1]).slice(0,p.nombre)
      .map(([cle])=>"#"+cle.split(",").map(v=>(Number(v)*16+8).toString(16).padStart(2,"0")).join(""));}
  const harmonies=couleurs.slice(0,3).map(c=>`${c} → complémentaire ${complementaire(c)}`).join("\n");
  afficherResultat(`Palette :\n${couleurs.join("\n")}\n\nHarmonies :\n${harmonies}\n\nPipette : touche l'image avec cet outil ouvert.`);
  statut("Palette calculée localement.");
}
function complementaire(hex){const n=parseInt(hex.slice(1),16);return "#"+(0xffffff^n).toString(16).padStart(6,"0");}
function degrade(p) {
  const it=actif()?.canvas?actif():null;
  const canvas=it?.canvas??creerCanvas(1024,1024),ctx=canvas.getContext("2d");
  let g;
  if(p.mode==="radial")g=ctx.createRadialGradient(canvas.width/2,canvas.height/2,10,canvas.width/2,canvas.height/2,Math.max(canvas.width,canvas.height)/1.4);
  else if(p.mode==="conique"&&ctx.createConicGradient)g=ctx.createConicGradient(0,canvas.width/2,canvas.height/2);
  else g=ctx.createLinearGradient(0,0,canvas.width,canvas.height);
  g.addColorStop(0,p.couleur);g.addColorStop(1,p.couleur2);
  ctx.save();ctx.globalAlpha=p.mode==="remplacer"?1:p.intensite/100;ctx.fillStyle=g;
  ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();
  if(it){pousserHistorique();afficherScene();}
  else canvasBlob(canvas).then(async blob=>{const a=await ajouterFichiers([blobVersFichier(blob,"degrade.png")]);a[0].canvas=canvas;afficherScene();});
}
async function filigrane(p) {
  const it=exigerImage(),ctx=it.canvas.getContext("2d");
  ctx.save();ctx.globalAlpha=Math.max(.08,p.intensite/100);
  if(p.mode==="image"&&p.fichier){const logo=await chargerCanvas(p.fichier);
    const w=it.canvas.width*.3,h=logo.height*w/logo.width;
    ctx.drawImage(logo,it.canvas.width-w-20,it.canvas.height-h-20,w,h);}
  else{const texte=p.mode==="horodatage"?new Date().toLocaleString("fr-FR"):p.texte;
    ctx.fillStyle=p.couleur;ctx.font=`800 ${Math.max(18,it.canvas.width/18)}px system-ui`;
    if(p.mode==="repete"){ctx.rotate(-.35);for(let y=-it.canvas.height;y<it.canvas.height*1.5;y+=it.canvas.height/5)
      for(let x=-it.canvas.width;x<it.canvas.width*1.5;x+=it.canvas.width/2.2)ctx.fillText(texte,x,y);}
    else if(p.mode==="tampon"){ctx.strokeStyle=p.couleur;ctx.lineWidth=5;
      ctx.strokeRect(it.canvas.width*.55,it.canvas.height*.72,it.canvas.width*.4,it.canvas.height*.18);
      ctx.fillText(texte,it.canvas.width*.58,it.canvas.height*.84);}
    else{ctx.textAlign="center";ctx.fillText(texte,it.canvas.width/2,it.canvas.height/2);}}
  ctx.restore();pousserHistorique();afficherScene();
}
async function steganographie(p) {
  const it=exigerImage();
  if(p.mode==="relire"){
    const texte=M.extraireTexteLSB?M.extraireTexteLSB(pixelsCanvas(it.canvas).data,it.canvas.width,it.canvas.height):lireLsb(it.canvas);
    afficherResultat(`Texte caché :\n${texte||"(aucun)"}`);return;
  }
  if(M.cacherTexteLSB){const image=pixelsCanvas(it.canvas);
    image.data.set(M.cacherTexteLSB(image.data,it.canvas.width,it.canvas.height,p.texte));poserPixels(it.canvas,image);}
  else ecrireLsb(it.canvas,p.texte);
  const blob=await canvasBlob(it.canvas);
  return resultatBlob(it,blob,nouveauNom(it.nom,"stegano","png"),"Texte caché en LSB, PNG seulement.");
}
function ecrireLsb(canvas,texte){const octets=new TextEncoder().encode(texte),image=pixelsCanvas(canvas);
  if((octets.length+4)*8>image.data.length/4)throw new Error("Texte trop long pour cette image.");
  const total=new Uint8Array(4+octets.length);new DataView(total.buffer).setUint32(0,octets.length);total.set(octets,4);
  let bit=0;for(let i=0;i<image.data.length&&bit<total.length*8;i+=4)
    image.data[i]=(image.data[i]&254)|((total[bit>>3]>>(7-(bit&7)))&1),bit++;
  poserPixels(canvas,image);}
function lireLsb(canvas){const d=pixelsCanvas(canvas).data,octets=[];
  for(let i=0;i<d.length;i+=4){const idx=octets.length;if(idx>=4&&octets.length>=4+new DataView(new Uint8Array(octets.slice(0,4)).buffer).getUint32(0))break;
    if((i/4)%8===0)octets.push(0);octets[octets.length-1]=(octets[octets.length-1]<<1)|(d[i]&1);}
  const longueur=new DataView(new Uint8Array(octets.slice(0,4)).buffer).getUint32(0);
  return new TextDecoder().decode(new Uint8Array(octets.slice(4,4+longueur)));}
async function exifOutil(p) {
  const it=actif();if(!it)throw new Error("Ouvre une image.");
  if(p.mode==="lire"){
    const octets=new Uint8Array(await it.fichier.arrayBuffer());
    let texte="";
    try{texte=decrireExif(analyserExif(octets));}catch{texte="";}
    afficherResultat(texte||"Aucun EXIF lisible dans ce fichier.");return;
  }
  if(p.mode==="supprimer"){
    const octets=new Uint8Array(await it.fichier.arrayBuffer());
    const propre=M.supprimerExif?M.supprimerExif(octets,it.nom):supprimerSegmentsJpeg(octets);
    return resultatBlob(it,new Blob([propre],{type:it.fichier.type}),nouveauNom(it.nom,"sans-exif",extensionFichier(it.nom)));
  }
  const canvas=exigerImage().canvas,blob=await canvasBlob(canvas,"image/jpeg",.92);
  const octets=ajouterCommentaireJpeg(new Uint8Array(await blob.arrayBuffer()),p.texte);
  return resultatBlob(it,new Blob([octets],{type:"image/jpeg"}),nouveauNom(it.nom,"exif","jpg"),"Description écrite en commentaire JPEG, EXIF d'origine non recopié.");
}
function supprimerSegmentsJpeg(octets){
  if(octets[0]!==255||octets[1]!==216)return octets;
  const morceaux=[octets.slice(0,2)];let i=2;
  while(i<octets.length-3){if(octets[i]!==255)break;const marqueur=octets[i+1];
    if(marqueur===218){morceaux.push(octets.slice(i));break;}
    const longueur=(octets[i+2]<<8)|octets[i+3];
    if(![225,226,237,254].includes(marqueur))morceaux.push(octets.slice(i,i+2+longueur));
    i+=2+longueur;}
  const total=morceaux.reduce((a,m)=>a+m.length,0),out=new Uint8Array(total);let pos=0;
  for(const m of morceaux){out.set(m,pos);pos+=m.length;}return out;
}
function ajouterCommentaireJpeg(octets,texte){
  const data=new TextEncoder().encode(texte),segment=new Uint8Array(4+data.length);
  segment.set([255,254]);new DataView(segment.buffer).setUint16(2,data.length+2);segment.set(data,4);
  const out=new Uint8Array(octets.length+segment.length);out.set(octets.slice(0,2));out.set(segment,2);out.set(octets.slice(2),2+segment.length);return out;
}

async function codesOutil(p) {
  if(p.mode==="lire"){
    const it=exigerImage();
    if(!("BarcodeDetector" in window))throw new Error("Lecture de codes non disponible dans ce navigateur (BarcodeDetector absent).");
    const detecteur=new BarcodeDetector();
    const codes=await detecteur.detect(it.canvas);
    afficherResultat(codes.length?codes.map(c=>`${c.format} : ${c.rawValue}`).join("\n"):"Aucun code lu.");
    return;
  }
  let matrice;
  if(p.mode==="qr"){
    if(M.matriceQr)matrice=M.matriceQr(p.texte);
    else throw new Error("Génération QR non incluse dans cette version ; Code 39 et EAN-13 sont disponibles, lecture QR selon navigateur.");
  } else if(p.mode==="ean13")matrice=M.matriceEAN13?M.matriceEAN13(p.texte):matriceEan13(p.texte);
  else matrice=M.matriceCode39?M.matriceCode39(p.texte):matriceCode39(p.texte);
  const lignes=matrice.length,colonnes=matrice[0].length,cell=p.mode==="qr"?12:4;
  const canvas=creerCanvas(colonnes*cell+40,lignes*cell+70),ctx=canvas.getContext("2d");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#000";
  matrice.forEach((ligne,y)=>[...ligne].forEach((v,x)=>{if(v==="1"||v===1||v===true)ctx.fillRect(20+x*cell,20+y*cell,cell,cell);}));
  ctx.font="700 22px system-ui";ctx.textAlign="center";ctx.fillText(p.texte,canvas.width/2,canvas.height-18);
  const blob=await canvasBlob(canvas);
  const ajoutes=await ajouterFichiers([blobVersFichier(blob,`code-${p.mode}.png`)]);
  ajoutes[0].canvas=canvas;ajoutes[0].original=clonerCanvas(canvas);afficherScene();
}
function matriceCode39(texte){
  const motifs={"0":"101001101101","1":"110100101011","2":"101100101011","3":"110110010101","4":"101001101011","5":"110100110101","6":"101100110101","7":"101001011011","8":"110100101101","9":"101100101101","A":"110101001011","B":"101101001011","C":"110110100101","D":"101011001011","E":"110101100101","F":"101101100101","G":"101010011011","H":"110101001101","I":"101101001101","J":"101011001101","K":"110101010011","L":"101101010011","M":"110110101001","N":"101011010011","O":"110101101001","P":"101101101001","Q":"101010110011","R":"110101011001","S":"101101011001","T":"101011011001","U":"110010101011","V":"100110101011","W":"110011010101","X":"100101101011","Y":"110010110101","Z":"100110110101","-":"100101011011",".":"110010101101"," ":"100110101101","*":"100101101101"};
  const propre="*"+texte.toUpperCase().replace(/[^0-9A-Z .\-]/g,"")+"*";
  const ligne=[...propre].map(c=>motifs[c]??motifs[" "]).join("0");
  return Array.from({length:40},()=>ligne);
}
function matriceEan13(texte){
  const chiffres=texte.replace(/\D/g,"").padEnd(12,"0").slice(0,12);
  let somme=0;[...chiffres].forEach((c,i)=>somme+=Number(c)*(i%2?3:1));
  const complet=chiffres+String((10-somme%10)%10);
  const L=["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
  const G=["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
  const R=["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"];
  const parites=["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
  let ligne="101";const parite=parites[Number(complet[0])];
  for(let i=1;i<=6;i++)ligne+=(parite[i-1]==="L"?L:G)[Number(complet[i])];
  ligne+="01010";for(let i=7;i<=12;i++)ligne+=R[Number(complet[i])];ligne+="101";
  return Array.from({length:50},()=>ligne);
}
async function base64Ascii(p) {
  const it=actif();if(!it)throw new Error("Ouvre un fichier.");
  if(p.mode==="ascii"){
    const image=exigerImage(),w=p.largeur,h=Math.max(1,Math.round(w*image.canvas.height/image.canvas.width/2));
    const petit=creerCanvas(w,h);petit.getContext("2d").drawImage(image.canvas,0,0,w,h);
    const d=pixelsCanvas(petit).data,chars=" .:-=+*#%@";let texte="";
    for(let y=0;y<h;y++){for(let x=0;x<w;x++){const i=(y*w+x)*4,gris=(d[i]+d[i+1]+d[i+2])/3;
      texte+=chars[Math.min(9,Math.floor((255-gris)/25.6))];}texte+="\n";}
    afficherResultat(texte);
    return resultatBlob(it,new Blob([texte],{type:"text/plain"}),nouveauNom(it.nom,"ascii","txt"));
  }
  const octets=new Uint8Array(await it.fichier.arrayBuffer());let binaire="";
  for(let i=0;i<octets.length;i+=32768)binaire+=String.fromCharCode(...octets.subarray(i,i+32768));
  const texte=p.mode==="base64-image"?`data:${it.fichier.type};base64,${btoa(binaire)}`:btoa(binaire);
  afficherResultat(texte.slice(0,4000)+(texte.length>4000?"\n… fichier complet en résultat.":""));
  return resultatBlob(it,new Blob([texte],{type:"text/plain"}),nouveauNom(it.nom,"base64","txt"));
}
async function generer(p) {
  const canvas=creerCanvas(p.largeur,p.hauteur),ctx=canvas.getContext("2d");
  if(p.mode==="damier"){const n=32;for(let y=0;y<canvas.height/n;y++)for(let x=0;x<canvas.width/n;x++){
    ctx.fillStyle=(x+y)%2?p.couleur:p.couleur2;ctx.fillRect(x*n,y*n,n,n);}}
  else if(p.mode==="degrade"){const g=ctx.createLinearGradient(0,0,canvas.width,canvas.height);
    g.addColorStop(0,p.couleur);g.addColorStop(1,p.couleur2);ctx.fillStyle=g;ctx.fillRect(0,0,canvas.width,canvas.height);}
  else if(p.mode==="mire"){const couleurs=["#fff","#ff0","#0ff","#0f0","#f0f","#f00","#00f","#000"];
    couleurs.forEach((c,i)=>{ctx.fillStyle=c;ctx.fillRect(i*canvas.width/8,0,canvas.width/8,canvas.height*.7);});
    ctx.fillStyle="#111";ctx.fillRect(0,canvas.height*.7,canvas.width,canvas.height*.3);}
  else if(p.mode==="perlin"&&M.genererTexture){
    const image=ctx.createImageData(canvas.width,canvas.height);
    image.data.set(M.genererTexture({largeur:canvas.width,hauteur:canvas.height,type:"perlin"}).data??M.genererTexture({largeur:canvas.width,hauteur:canvas.height,type:"perlin"}));
    ctx.putImageData(image,0,0);}
  else if(p.mode==="fractale"&&M.genererFractaleMandelbrot){
    const image=ctx.createImageData(canvas.width,canvas.height);
    const sortie=M.genererFractaleMandelbrot({largeur:canvas.width,hauteur:canvas.height});
    image.data.set(sortie.data??sortie);ctx.putImageData(image,0,0);}
  else appliquerPixels(canvas,"grain",{intensite:100});
  const blob=await canvasBlob(canvas);
  const ajoutes=await ajouterFichiers([blobVersFichier(blob,`${p.mode}.png`)]);
  ajoutes[0].canvas=canvas;ajoutes[0].original=clonerCanvas(canvas);afficherScene();
}
async function chiffrement(p) {
  const it=actif();if(!it)throw new Error("Ouvre un fichier.");
  if(!p.motdepasse)throw new Error("Mot de passe requis, il n'est jamais stocké.");
  const enc=new TextEncoder(),sel=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const cleBase=await crypto.subtle.importKey("raw",enc.encode(p.motdepasse),"PBKDF2",false,["deriveKey"]);
  if(p.mode==="chiffrer"){
    const cle=await crypto.subtle.deriveKey({name:"PBKDF2",salt:sel,iterations:210000,hash:"SHA-256"},cleBase,{name:"AES-GCM",length:256},false,["encrypt"]);
    const clair=new Uint8Array(await it.fichier.arrayBuffer());
    const chiffre=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},cle,clair));
    const entete=enc.encode("PWAVRON1"),nom=enc.encode(it.nom);
    const out=new Uint8Array(entete.length+2+nom.length+sel.length+iv.length+chiffre.length);
    let pos=0;out.set(entete,pos);pos+=entete.length;
    new DataView(out.buffer).setUint16(pos,nom.length);pos+=2;out.set(nom,pos);pos+=nom.length;
    out.set(sel,pos);pos+=sel.length;out.set(iv,pos);pos+=iv.length;out.set(chiffre,pos);
    return resultatBlob(it,new Blob([out],{type:"application/octet-stream"}),`${it.nom}.pwavron-chiffre`);
  }
  const data=new Uint8Array(await it.fichier.arrayBuffer());
  if(new TextDecoder().decode(data.slice(0,8))!=="PWAVRON1")throw new Error("Fichier chiffré Pwavron non reconnu.");
  const nomLongueur=new DataView(data.buffer,data.byteOffset).getUint16(8);
  const nom=new TextDecoder().decode(data.slice(10,10+nomLongueur));
  const selLu=data.slice(10+nomLongueur,26+nomLongueur),ivLu=data.slice(26+nomLongueur,38+nomLongueur);
  const cle=await crypto.subtle.deriveKey({name:"PBKDF2",salt:selLu,iterations:210000,hash:"SHA-256"},cleBase,{name:"AES-GCM",length:256},false,["decrypt"]);
  const clair=await crypto.subtle.decrypt({name:"AES-GCM",iv:ivLu},cle,data.slice(38+nomLongueur));
  return resultatBlob(it,new Blob([clair]),nom);
}

// ---------- Animation ----------
async function framesAnimation(item) {
  if(typeof ImageDecoder!=="undefined"){
    const decodeur=new ImageDecoder({data:await item.fichier.arrayBuffer(),type:item.fichier.type||MIME[extensionFichier(item.nom)]});
    await decodeur.tracks.ready;
    const nombre=decodeur.tracks.selectedTrack?.frameCount??1,frames=[];
    for(let i=0;i<nombre;i++){
      const {image}=await decodeur.decode({frameIndex:i});
      const canvas=creerCanvas(image.displayWidth,image.displayHeight);
      canvas.getContext("2d").drawImage(image,0,0);image.close?.();
      frames.push({canvas,duree:100});
    }
    if(frames.length)return frames;
  }
  if(M.analyserGif && extensionFichier(item.nom)==="gif"){
    const infos=M.analyserGif(new Uint8Array(await item.fichier.arrayBuffer()));
    afficherResultat(`GIF : ${infos.largeur??infos.width}×${infos.hauteur??infos.height}, ${infos.frames?.length??infos.nombreFrames??"?"} image(s). Décomposition complète demande ImageDecoder ou ImageMagick.`);
  }
  const magick=await moteurMagick();
  const octets=new Uint8Array(await item.fichier.arrayBuffer());
  const pngs=[];
  magick.ImageMagick.readCollection(octets,(collection)=>{
    for(const image of collection)pngs.push(image.write(magick.MagickFormat.Png,d=>d.slice()));
  });
  const frames=[];
  for(const png of pngs)frames.push({canvas:await canvasNatif(new Blob([png],{type:"image/png"})),duree:100});
  if(!frames.length)throw new Error("Aucune image d'animation extraite.");
  return frames;
}
async function encoderAnimation(frames,format,duree,boucle,largeur=0) {
  const echelle=largeur&&frames[0].canvas.width>largeur?largeur/frames[0].canvas.width:1;
  const w=Math.round(frames[0].canvas.width*echelle),h=Math.round(frames[0].canvas.height*echelle);
  const canvases=frames.map(f=>{const c=creerCanvas(w,h);c.getContext("2d").drawImage(f.canvas,0,0,w,h);return c;});
  if(format==="gif"){
    const pixels=canvases.map(c=>pixelsCanvas(c).data);
    return new Blob([encoderGif(pixels,w,h,Math.max(2,Math.round(duree/10)))],{type:"image/gif"});
  }
  if(format==="apng"&&M.encoderAPNG){
    const images=canvases.map(c=>pixelsCanvas(c).data);
    return new Blob([M.encoderAPNG(images,w,h,{delaisMs:duree,repetitions:boucle?0:1})],{type:"image/apng"});
  }
  const magick=await moteurMagick(),pngs=[];
  for(const c of canvases)pngs.push(new Uint8Array(await (await canvasBlob(c)).arrayBuffer()));
  const resultat=magick.ImageMagick.readCollection(pngs[0],(collection)=>{
    for(const png of pngs.slice(1))collection.push(magick.MagickImage.create(png));
    collection.forEach(image=>{image.animationDelay=Math.max(1,Math.round(duree/10));image.animationIterations=boucle?0:1;});
    return collection.write(magick.MagickFormat[format==="webp"?"WebP":"Apng"],d=>d.slice());
  });
  return new Blob([resultat],{type:format==="webp"?"image/webp":"image/apng"});
}
async function imagesAnimation(p) {
  const cibles=selectionnes().filter(i=>i.canvas);
  if(cibles.length<2)throw new Error("Sélectionne au moins deux images.");
  const blob=await encoderAnimation(cibles.map(i=>({canvas:i.canvas})),p.format,p.duree,p.boucle,p.largeur);
  return resultatBlob(cibles[0],blob,`animation.${p.format}`);
}
async function animationImages(p) {
  const it=actif();if(!it)throw new Error("Ouvre une animation.");
  const frames=await framesAnimation(it),entrees=[];
  for(let i=0;i<frames.length;i++){
    const blob=await exporterCanvas({...it,canvas:frames[i].canvas},p.format==="pdf"?"png":p.format,92);
    entrees.push({nom:`image-${String(i+1).padStart(3,"0")}.${p.format==="pdf"?"png":p.format}`,donnees:new Uint8Array(await blob.arrayBuffer())});
  }
  return resultatBlob(it,new Blob([ecrireZipStocke(entrees)],{type:"application/zip"}),nouveauNom(it.nom,"images","zip"),`${frames.length} image(s).`);
}
async function fusionAnimation(p) {
  const cibles=selectionnes().filter(i=>["animation","image"].includes(i.kind));
  if(!cibles.length)throw new Error("Sélectionne des animations.");
  const frames=[];
  for(const cible of cibles){
    if(cible.kind==="animation")frames.push(...await framesAnimation(cible));
    else frames.push({canvas:cible.canvas,duree:p.duree});
  }
  const blob=await encoderAnimation(frames,p.format,p.duree,p.boucle,0);
  return resultatBlob(cibles[0],blob,`animation-fusionnee.${p.format}`,`${frames.length} image(s).`);
}

// ---------- PDF ----------
async function imagesVersPdf(cibles) {
  const {pdfLib}=await moteurPdf(),doc=await pdfLib.PDFDocument.create();
  for(const cible of cibles){
    const png=await canvasBlob(cible.canvas),image=await doc.embedPng(await png.arrayBuffer());
    const page=doc.addPage([image.width,image.height]);
    page.drawImage(image,{x:0,y:0,width:image.width,height:image.height});
  }
  return new Blob([await doc.save()],{type:"application/pdf"});
}
async function pdfImages(p) {
  const it=actif();if(!it||extensionFichier(it.nom)!=="pdf")throw new Error("Ouvre un PDF.");
  const {pdfjs}=await moteurPdf();
  const doc=await pdfjs.getDocument({data:new Uint8Array(await it.fichier.arrayBuffer())}).promise;
  const entrees=[];
  for(let n=1;n<=doc.numPages;n++){
    if(annulation)throw new Error("Annulé.");
    const page=await doc.getPage(n),viewport=page.getViewport({scale:2});
    const canvas=creerCanvas(viewport.width,viewport.height);
    await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;
    const format=p.format==="pdf"?"png":p.format;
    const blob=await exporterCanvas({...it,canvas},format,92);
    entrees.push({nom:`page-${String(n).padStart(3,"0")}.${format}`,donnees:new Uint8Array(await blob.arrayBuffer())});
    $("progression").value=Math.round(n/doc.numPages*100);
  }
  if(entrees.length===1)return resultatBlob(it,new Blob([entrees[0].donnees],{type:MIME[p.format]}),entrees[0].nom);
  return resultatBlob(it,new Blob([ecrireZipStocke(entrees)],{type:"application/zip"}),nouveauNom(it.nom,"pages","zip"));
}

// ---------- Vidéo légère (Mediabunny partagé) ----------
async function mediaPret() {
  const media=await moteur("media");
  media.registerMp3Encoder();media.registerFlacEncoder();media.registerAacEncoder();
  return media;
}
function formatSortieMedia(media,format) {
  return {mp4:()=>new media.Mp4OutputFormat(),webm:()=>new media.WebMOutputFormat(),
    mkv:()=>new media.MkvOutputFormat(),mov:()=>new media.MovOutputFormat(),
    mp3:()=>new media.Mp3OutputFormat(),opus:()=>new media.OggOutputFormat(),
    wav:()=>new media.WavOutputFormat()}[format]();
}
async function convertirVideo(item,{format="mp4",debut=0,fin=0,largeur=0,hauteur=0,angle=0,
  debit=0,debitAudio=192,audio="garder",vitesse=1,processVideo=null,sousTitres=null,audioRemplacement=null,forcerTranscodage=false}={}) {
  const media=await mediaPret();
  const input=new media.Input({source:new media.BlobSource(item.fichier),formats:media.ALL_FORMATS});
  const target=new media.BufferTarget();
  const output=new media.Output({format:formatSortieMedia(media,format),target});
  const audioSeul=["mp3","opus","wav"].includes(format);
  const video={};
  if(audioSeul)video.discard=true;
  else {
    if(largeur&&hauteur){video.width=largeur-(largeur%2);video.height=hauteur-(hauteur%2);video.fit="cover";}
    else if(largeur)video.width=largeur-(largeur%2);
    else if(hauteur)video.height=hauteur-(hauteur%2);
    if(angle)video.rotate=((Math.round(angle/90)*90)%360+360)%360;
    if(debit)video.bitrate=debit*1000;
    if(forcerTranscodage){video.forceTranscode=true;
      video.codec=format==="webm"?"vp9":"avc";}
    if(processVideo||vitesse!==1){
      video.forceTranscode=true;
      video.process=async(sample)=>{
        let resultat=processVideo?await processVideo(sample):sample;
        if(vitesse!==1&&resultat){
          const clone=resultat.clone?resultat.clone():resultat;
          clone.setTimestamp?.((sample.timestamp-debut)/vitesse);
          clone.setDuration?.(sample.duration/vitesse);
          resultat=clone;
        }
        return resultat;
      };
    }
  }
  const codecs={mp4:"aac",webm:"opus",mkv:"opus",mov:"aac",mp3:"mp3",opus:"opus",wav:"pcm-s16"};
  const audioOptions=audio==="couper"||audioRemplacement||debitAudio===0?{discard:true}
    :{codec:codecs[format],bitrate:debitAudio*1000,...(forcerTranscodage?{forceTranscode:true}:{})};
  if(vitesse!==1&&audio!=="couper"&&!audioRemplacement){
    audioOptions.forceTranscode=true;audioOptions.sampleFormat="f32";
    audioOptions.process=(sample)=>{
      const clone=sample.clone();
      clone.setTimestamp?.((sample.timestamp-debut)/vitesse);
      return clone;
    };
  }
  const options={input,output,video,audio:audioOptions};
  if(debut||fin)options.trim={start:debut||0,...(fin?{end:fin}:{})};
  let sourceSousTitres=null,sourceAudio=null,tacheAudio=null;
  if(sousTitres||audioRemplacement){
    options.composable=true;
    if(sousTitres){
      sourceSousTitres=new media.TextSubtitleSource("webvtt");
      output.addSubtitleTrack(sourceSousTitres,{languageCode:"fra",name:"Sous-titres"});
    }
    if(audioRemplacement){
      sourceAudio=new media.AudioSampleSource({codec:codecs[format]??"aac",bitrate:192000});
      output.addAudioTrack(sourceAudio);
    }
    await output.start();
    if(sourceSousTitres)await sourceSousTitres.add(sousTitres);
    if(sourceAudio){
      tacheAudio=(async()=>{
        const entreeAudio=new media.Input({source:new media.BlobSource(audioRemplacement),formats:media.ALL_FORMATS});
        const piste=await entreeAudio.getPrimaryAudioTrack();
        if(!piste)throw new Error("Aucune piste audio dans le fichier joint.");
        const sink=new media.AudioSampleSink(piste);
        for await(const sample of sink.samples()){await sourceAudio.add(sample);sample.close?.();}
      })();
    }
  }
  const conversion=await media.Conversion.init(options);
  if(!conversion.isValid){
    const raisons=(conversion.discardedTracks??[]).map(t=>t.reason).filter(Boolean).join(", ");
    throw new Error(`Conversion vidéo impossible dans ce navigateur${raisons?` (${raisons})`:""} : codec source ou sortie non pris en charge.`);
  }
  conversion.onProgress=(p)=>{$("progression").value=Math.round(p*100);};
  conversionEnCours=conversion;
  try{await conversion.execute();if(tacheAudio)await tacheAudio;
    if(options.composable)await output.finalize();}
  finally{conversionEnCours=null;}
  if(!target.buffer?.byteLength)throw new Error("Sortie vidéo vide : codec incompatible sur cet appareil.");
  return new Blob([target.buffer],{type:MIME[format]??"video/mp4"});
}
function processCanvasVideo(fonction) {
  let canvas=null;
  return async(sample)=>{
    const w=sample.displayWidth??sample.codedWidth,h=sample.displayHeight??sample.codedHeight;
    if(!canvas||canvas.width!==w||canvas.height!==h)canvas=creerCanvas(w,h);
    const ctx=canvas.getContext("2d");sample.draw(ctx,0,0,w,h);
    await fonction(ctx,w,h,sample.timestamp);
    return canvas;
  };
}
async function framesVideo(item,{debut=0,fin=0,nombre=12,largeurMax=640}={}) {
  const media=await mediaPret();
  const input=new media.Input({source:new media.BlobSource(item.fichier),formats:media.ALL_FORMATS});
  const piste=await input.getPrimaryVideoTrack();
  if(!piste)throw new Error("Aucune piste vidéo.");
  const duree=await input.computeDuration(),finReelle=fin||duree;
  const largeur=Math.min(piste.displayWidth,largeurMax),hauteur=Math.round(piste.displayHeight*largeur/piste.displayWidth);
  const sink=new media.VideoSampleSink(piste),frames=[];
  for(let i=0;i<nombre;i++){
    if(annulation)throw new Error("Annulé.");
    const t=debut+(finReelle-debut)*(nombre===1?0:i/(nombre-1));
    const sample=await sink.getSample(Math.min(t,Math.max(0,duree-.05)));
    if(!sample)continue;
    const canvas=creerCanvas(largeur,hauteur);
    sample.draw(canvas.getContext("2d"),0,0,largeur,hauteur);sample.close?.();
    frames.push({canvas,temps:t});
    $("progression").value=Math.round((i+1)/nombre*100);
  }
  if(!frames.length)throw new Error("Aucune image extraite.");
  return frames;
}
async function encoderFramesVideo(canvases,format="mp4",fps=12) {
  const media=await mediaPret(),target=new media.BufferTarget();
  const output=new media.Output({format:formatSortieMedia(media,format),target});
  const source=new media.CanvasSource(canvases[0],{codec:format==="webm"?"vp9":"avc",bitrate:2500000});
  output.addVideoTrack(source);await output.start();
  for(let i=0;i<canvases.length;i++){
    const ctx=canvases[0].getContext("2d");
    if(canvases[i]!==canvases[0])ctx.drawImage(canvases[i],0,0,canvases[0].width,canvases[0].height);
    await source.add(i/fps,1/fps);
    $("progression").value=Math.round((i+1)/canvases.length*100);
  }
  await output.finalize();
  return new Blob([target.buffer],{type:MIME[format]});
}
function analyserSousTitres(texte) {
  const cues=[],blocs=texte.replace(/\r/g,"").split(/\n\n+/);
  for(const bloc of blocs){
    const m=bloc.match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)\n([\s\S]+)/);
    if(!m)continue;
    const debut=+m[1]*3600+ +m[2]*60+ +m[3]+ +m[4]/1000;
    const fin=+m[5]*3600+ +m[6]*60+ +m[7]+ +m[8]/1000;
    cues.push({debut,fin,texte:m[9].replace(/<[^>]+>/g,"").trim()});
  }
  return cues;
}
function srtVersVttLocal(texte){return texte.trimStart().startsWith("WEBVTT")?texte:
  "WEBVTT\n\n"+texte.replace(/(\d+:\d+:\d+),(\d+)/g,"$1.$2");}
async function outilVideo(id,p) {
  if(id==="video-compresseur")return compresserVideo(p);
  const item=exigerVideo();
  if(id==="video-decouper"){
    if(p.mode==="diviser"){
      const milieu=p.fin||10;
      const a=await convertirVideo(item,{format:p.format,debut:p.debut,fin:milieu});
      const b=await convertirVideo(item,{format:p.format,debut:milieu});
      const zip=new Blob([ecrireZipStocke([
        {nom:nouveauNom(item.nom,"partie1",p.format),donnees:new Uint8Array(await a.arrayBuffer())},
        {nom:nouveauNom(item.nom,"partie2",p.format),donnees:new Uint8Array(await b.arrayBuffer())}])],{type:"application/zip"});
      return resultatBlob(item,zip,nouveauNom(item.nom,"divise","zip"));
    }
    if(p.mode==="inverser"||p.mode==="boucler"||p.mode==="figee"){
      const frames=await framesVideo(item,{debut:p.debut,fin:p.fin,nombre:p.mode==="figee"?1:72,largeurMax:640});
      let canvases=frames.map(f=>f.canvas);
      if(p.mode==="inverser")canvases=canvases.reverse();
      if(p.mode==="boucler")canvases=[...canvases,...[...canvases].reverse()];
      if(p.mode==="figee")canvases=Array.from({length:36},()=>canvases[0]);
      const blob=await encoderFramesVideo(canvases,p.format,12);
      return resultatBlob(item,blob,nouveauNom(item.nom,p.mode,p.format),"Version courte sans audio, images réencodées localement.");
    }
    const blob=await convertirVideo(item,{format:p.format,debut:p.debut,fin:p.fin,
      vitesse:p.mode==="vitesse"?Number(p.vitesse):1});
    return resultatBlob(item,blob,nouveauNom(item.nom,p.mode,p.format),
      p.mode==="vitesse"?"Vitesse appliquée ; hauteur audio modifiée selon navigateur.":"");
  }
  if(id==="video-transformer"){
    const process=p.filtre==="aucun"?null:processCanvasVideo(async(ctx,w,h)=>{
      const image=ctx.getImageData(0,0,w,h);
      if(typeof M.appliquerFiltrePixels==="function")
        image.data.set(M.appliquerFiltrePixels(image.data,w,h,p.filtre,{intensite:80})?.data??M.appliquerFiltrePixels(image.data,w,h,p.filtre,{intensite:80}));
      ctx.putImageData(image,0,0);});
    const {nw,nh}=majTailleDepuisPourcentage();
    const blob=await convertirVideo(item,{format:p.format,
      largeur:p.largeur&&p.pourcentage===100?p.largeur:nw,
      hauteur:p.hauteur&&p.pourcentage===100?p.hauteur:nh,
      angle:p.angle,debit:p.debit,processVideo:process});
    return resultatBlob(item,blob,nouveauNom(item.nom,"transformee",p.format));
  }
  if(id==="video-audio"){
    if(p.mode==="extraire"){
      const format=["mp3","opus","wav"].includes(p.format)?p.format:"mp3";
      return resultatBlob(item,await convertirVideo(item,{format}),nouveauNom(item.nom,"audio",format));
    }
    if(p.mode==="couper-son")
      return resultatBlob(item,await convertirVideo(item,{format:p.format,audio:"couper"}),nouveauNom(item.nom,"sans-son",p.format));
    if(p.mode==="remplacer"){
      if(!p.fichier)throw new Error("Joins un fichier audio.");
      return resultatBlob(item,await convertirVideo(item,{format:p.format,audioRemplacement:p.fichier}),nouveauNom(item.nom,"nouvel-audio",p.format));
    }
    const bornes=await bornesAudio(item);
    return resultatBlob(item,await convertirVideo(item,{format:p.format,debut:bornes.debut,fin:bornes.fin}),
      nouveauNom(item.nom,"sans-silences",p.format),`Silences de début/fin retirés : ${bornes.debut.toFixed(2)}–${bornes.fin.toFixed(2)} s.`);
  }
  if(id==="video-texte"){
    if(p.mode==="sous-titres"){
      if(!p.fichier)throw new Error("Joins un fichier .srt ou .vtt.");
      const texte=await p.fichier.text(),cues=analyserSousTitres(texte);
      const process=processCanvasVideo(async(ctx,w,h,t)=>{
        const cue=cues.find(c=>t>=c.debut&&t<=c.fin);if(!cue)return;
        ctx.font=`800 ${Math.max(18,w/24)}px system-ui`;ctx.textAlign="center";
        ctx.fillStyle="rgba(0,0,0,.65)";ctx.fillRect(w*.08,h*.82,w*.84,h*.13);
        ctx.fillStyle="#fff";ctx.fillText(cue.texte.split("\n")[0],w/2,h*.9,w*.8);});
      const blob=await convertirVideo(item,{format:"mp4",processVideo:process,sousTitres:srtVersVttLocal(texte)});
      return resultatBlob(item,blob,nouveauNom(item.nom,"sous-titres","mp4"),"Sous-titres incrustés et piste WebVTT ajoutée.");
    }
    const process=processCanvasVideo(async(ctx,w,h)=>{
      ctx.save();ctx.globalAlpha=.75;ctx.fillStyle=p.couleur;
      ctx.font=`800 ${Math.max(18,w/22)}px system-ui`;ctx.textAlign="right";
      ctx.fillText(p.texte,w-18,h-18);ctx.restore();});
    return resultatBlob(item,await convertirVideo(item,{format:"mp4",processVideo:process}),nouveauNom(item.nom,"filigrane","mp4"));
  }
  if(id==="video-images"){
    const frames=await framesVideo(item,{debut:p.debut,fin:p.fin,nombre:p.nombre});
    if(p.mode==="gif"){
      const blob=await encoderAnimation(frames.map(f=>({canvas:f.canvas})),"gif",120,true,480);
      return resultatBlob(item,blob,nouveauNom(item.nom,"anime","gif"));
    }
    if(p.mode==="images"){
      const entrees=[];
      for(let i=0;i<frames.length;i++){const blob=await canvasBlob(frames[i].canvas);
        entrees.push({nom:`image-${String(i+1).padStart(3,"0")}.png`,donnees:new Uint8Array(await blob.arrayBuffer())});}
      return resultatBlob(item,new Blob([ecrireZipStocke(entrees)],{type:"application/zip"}),nouveauNom(item.nom,"images","zip"));
    }
    const cols=Math.ceil(Math.sqrt(frames.length)),rows=Math.ceil(frames.length/cols);
    const w=frames[0].canvas.width,h=frames[0].canvas.height,out=creerCanvas(cols*w,rows*(h+24)),ctx=out.getContext("2d");
    ctx.fillStyle="#111";ctx.fillRect(0,0,out.width,out.height);ctx.fillStyle="#fff";ctx.font="700 16px system-ui";
    frames.forEach((f,i)=>{const x=(i%cols)*w,y=Math.floor(i/cols)*(h+24);
      ctx.drawImage(f.canvas,x,y);ctx.fillText(`${f.temps.toFixed(1)} s`,x+8,y+h+18);});
    return resultatBlob(item,await canvasBlob(out,"image/jpeg",.9),nouveauNom(item.nom,"planche-contact","jpg"));
  }
  if(id==="video-assembler"){
    const cibles=selectionnes().filter(i=>i.kind==="video");
    if(p.mode==="superposition"){
      if(!p.fichier)throw new Error("Joins une image de superposition.");
      const logo=await chargerCanvas(p.fichier);
      const process=processCanvasVideo(async(ctx,w,h)=>{
        const lw=w*.28,lh=logo.height*lw/logo.width;ctx.globalAlpha=.9;
        ctx.drawImage(logo,w-lw-16,16,lw,lh);ctx.globalAlpha=1;});
      return resultatBlob(item,await convertirVideo(item,{format:"mp4",processVideo:process}),nouveauNom(item.nom,"superposition","mp4"));
    }
    if(cibles.length<2)throw new Error("Sélectionne au moins deux vidéos.");
    if(p.mode==="collage"){
      const listes=[];
      for(const cible of cibles.slice(0,4))listes.push(await framesVideo(cible,{nombre:36,largeurMax:480}));
      const nombre=Math.min(...listes.map(l=>l.length)),canvases=[];
      for(let i=0;i<nombre;i++){
        const out=creerCanvas(960,540),ctx=out.getContext("2d");
        listes.forEach((liste,j)=>ctx.drawImage(liste[i].canvas,(j%2)*480,Math.floor(j/2)*270,480,270));
        canvases.push(out);
      }
      return resultatBlob(item,await encoderFramesVideo(canvases,"mp4",12),nouveauNom(item.nom,"collage","mp4"),"Collage court sans audio.");
    }
    const canvases=[];
    for(const cible of cibles){
      const frames=await framesVideo(cible,{nombre:72,largeurMax:640});
      frames.forEach((f,i)=>{
        const canvas=creerCanvas(640,360),ctx=canvas.getContext("2d");
        ctx.fillStyle="#000";ctx.fillRect(0,0,640,360);ctx.drawImage(f.canvas,0,0,640,360);
        if(p.mode==="fondu"&&(i<8||i>frames.length-9)){
          ctx.fillStyle=`rgba(0,0,0,${i<8?1-i/8:(i-(frames.length-9))/8})`;ctx.fillRect(0,0,640,360);}
        canvases.push(canvas);
      });
    }
    return resultatBlob(item,await encoderFramesVideo(canvases,"mp4",12),
      nouveauNom(item.nom,p.mode,"mp4"),"Assemblage court réencodé sans audio ; conversion complète via Convertisseur pour les longs fichiers.");
  }
}
async function bornesAudio(item) {
  const media=await mediaPret();
  const input=new media.Input({source:new media.BlobSource(item.fichier),formats:media.ALL_FORMATS});
  const piste=await input.getPrimaryAudioTrack(),duree=await input.computeDuration();
  if(!piste)return {debut:0,fin:duree};
  const sink=new media.AudioBufferSink(piste);let debut=null,fin=duree;
  for await(const {buffer,timestamp} of sink.buffers()){
    const data=buffer.getChannelData(0);let max=0;
    for(let i=0;i<data.length;i+=64)max=Math.max(max,Math.abs(data[i]));
    if(max>.02){if(debut===null)debut=timestamp;fin=timestamp+buffer.duration;}
  }
  return {debut:debut??0,fin};
}
async function animationVideo(p) {
  const item=actif();if(!item)throw new Error("Ouvre une animation.");
  const frames=await framesAnimation(item);
  const blob=await encoderFramesVideo(frames.map(f=>f.canvas),p.format,Math.max(1,Math.round(1000/p.duree)));
  return resultatBlob(item,blob,nouveauNom(item.nom,"video",p.format),"Sans audio.");
}

// ---------- Dessin direct ----------
function pointToile(e) {
  const toile=$("toile"),rect=toile.getBoundingClientRect();
  return {x:(e.clientX-rect.left)*toile.width/Math.max(1,rect.width),
    y:(e.clientY-rect.top)*toile.height/Math.max(1,rect.height)};
}
let gesteScene = null, minuteurOriginal = null, pointeursScene = new Set();
function pipetteAuPoint(e) {
  const item = actif(); if (!item?.canvas) return;
  const point = pointToile(e), d = pixelsCanvas(item.canvas).data;
  const x = Math.max(0, Math.min(item.canvas.width - 1, Math.floor(point.x)));
  const y = Math.max(0, Math.min(item.canvas.height - 1, Math.floor(point.y)));
  const i = (y * item.canvas.width + x) * 4;
  const hex = "#" + [d[i],d[i+1],d[i+2]].map(v => v.toString(16).padStart(2,"0")).join("");
  definirCouleur(hex); pipetteArmee = false;
  afficherResultat(`Pipette : ${hex} · RVB ${d[i]}, ${d[i+1]}, ${d[i+2]}`);
  statut(`Couleur prélevée : ${hex}`);
}
$("toile").addEventListener("pointerdown",(e)=>{
  const item=actif();if(!item?.canvas)return;
  pointeursScene.add(e.pointerId ?? 1);
  if (pointeursScene.size === 2 && dessin) {
    // Deux doigts : annuler le trait en cours puis l'historique.
    item.canvas = clonerCanvas(dessin.avant); dessin = null;
    afficherScene(); restaurerHistorique(indexHistorique - 1);
    statut("Annulé au geste deux doigts."); return;
  }
  const p=outilActif?lireParams():{};
  if(pipetteArmee || outilActif?.id==="palette"){ pipetteAuPoint(e); return; }
  if(["filtres","reglages"].includes(outilActif?.id)){
    e.preventDefault();$("toile").setPointerCapture?.(e.pointerId);
    const champ = champParam(outilActif.id==="filtres" ? "intensite" : "luminosite");
    gesteScene = { type:"intensite", y:e.clientY, valeur:Number(champ?.value ?? 0), champ };
    minuteurOriginal = setTimeout(() => {
      if (gesteScene?.type === "intensite" && !gesteScene.bouge && item.original) {
        avantCanvas = clonerCanvas(item.original);
        const toile=$("toile"); toile.width=avantCanvas.width; toile.height=avantCanvas.height;
        toile.getContext("2d").drawImage(avantCanvas,0,0);
        gesteScene.original = true; statut("Original, relâche pour revenir.");
      }
    }, 450);
    return;
  }
  if(!["dessin","formes","lasso","fond-manuel","visages"].includes(outilActif?.id)){
    // Maintien du doigt : original, sans outil de dessin.
    minuteurOriginal = setTimeout(() => {
      if (item.original) {
        avantCanvas = clonerCanvas(item.original);
        const toile=$("toile"); toile.width=avantCanvas.width; toile.height=avantCanvas.height;
        toile.getContext("2d").drawImage(avantCanvas,0,0);
        gesteScene = { type:"original" }; statut("Original, relâche pour revenir.");
      }
    }, 450);
    return;
  }
  e.preventDefault();$("toile").setPointerCapture?.(e.pointerId);
  dessin={debut:pointToile(e),dernier:pointToile(e),params:p,avant:clonerCanvas(item.canvas)};
  if(["lasso","fond-manuel","visages"].includes(outilActif.id)){
    if(!masqueCanvas||masqueCanvas.width!==item.canvas.width)masqueCanvas=creerCanvas(item.canvas.width,item.canvas.height);
  }
  tracer(e);
});
$("toile").addEventListener("pointermove",(e)=>{
  const rect=$("scene").getBoundingClientRect();
  if (outilActif?.id === "dessin") {
    const apercu=$("apercu-pinceau"); apercu.hidden=false;
    apercu.style.left=`${e.clientX-rect.left}px`; apercu.style.top=`${e.clientY-rect.top}px`;
    majApercuPinceau();
  }
  if (gesteScene?.type === "intensite" && gesteScene.champ) {
    const dy = gesteScene.y - e.clientY;
    if (Math.abs(dy) > 6) { gesteScene.bouge = true; clearTimeout(minuteurOriginal); }
    if (gesteScene.bouge) {
      const champ=gesteScene.champ;
      const min=Number(champ.min||0), max=Number(champ.max||100);
      champ.value = Math.max(min, Math.min(max, Math.round(gesteScene.valeur + dy / 2)));
      majSorties(); apercuEnDirect();
      statut(`${outilActif.id==="filtres"?"Intensité":"Luminosité"} : ${champ.value}`);
    }
    return;
  }
  if(dessin)tracer(e);
});
function finGesteScene(e){
  pointeursScene.delete(e.pointerId ?? 1);
  clearTimeout(minuteurOriginal);
  if (gesteScene?.original || gesteScene?.type === "original") afficherScene();
  gesteScene = null;
  if(!dessin)return;
  if(outilActif?.id==="formes")dessinerForme(dessin.debut,pointToile(e),dessin.params);
  dessin=null;actif().modifie=true;pousserHistorique();afficherScene();
}
$("toile").addEventListener("pointerup",finGesteScene);
$("toile").addEventListener("pointercancel",finGesteScene);

// Recadrage au doigt : déplacer le cadre et ses huit poignées.
let gesteCadre = null;
function fractionSurcouche(e, id) {
  const rect = $(id).getBoundingClientRect();
  return { x:(e.clientX-rect.left)/Math.max(1,rect.width),
           y:(e.clientY-rect.top)/Math.max(1,rect.height) };
}
$("cadre-recadrage").addEventListener("pointerdown",(e)=>{
  e.preventDefault(); e.stopPropagation();
  $("cadre-recadrage").setPointerCapture?.(e.pointerId);
  gesteCadre = { poignee:e.target?.dataset?.poignee ?? "centre",
    depart:fractionSurcouche(e,"surcouche-recadrage"), cadre:{...cadreRecadrage} };
});
$("cadre-recadrage").addEventListener("pointermove",(e)=>{
  if(!gesteCadre)return;
  const f=fractionSurcouche(e,"surcouche-recadrage");
  const dx=f.x-gesteCadre.depart.x, dy=f.y-gesteCadre.depart.y, c={...gesteCadre.cadre};
  const poignee=gesteCadre.poignee, min=.08;
  if(poignee==="centre"){ c.x+=dx; c.y+=dy; }
  if(poignee.includes("e")) c.w+=dx;
  if(poignee.includes("o")){ c.x+=dx; c.w-=dx; }
  if(poignee.includes("s")) c.h+=dy;
  if(poignee.includes("n")){ c.y+=dy; c.h-=dy; }
  if(c.w<min){ if(poignee.includes("o"))c.x-=min-c.w; c.w=min; }
  if(c.h<min){ if(poignee.includes("n"))c.y-=min-c.h; c.h=min; }
  c.x=Math.max(0,Math.min(1-c.w,c.x)); c.y=Math.max(0,Math.min(1-c.h,c.y));
  c.w=Math.min(1-c.x,c.w); c.h=Math.min(1-c.y,c.h);
  cadreRecadrage=c; dessinerCadreRecadrage();
  const {w,h}=dimensionsSource();
  statut(`Cadre : ${Math.round(c.w*w)}×${Math.round(c.h*h)} px`);
});
$("cadre-recadrage").addEventListener("pointerup",()=>{ gesteCadre=null; });
$("cadre-recadrage").addEventListener("pointercancel",()=>{ gesteCadre=null; });

// Texte et sticker au doigt : déplacer, taille, rotation.
let gesteTexte = null;
$("element-texte").addEventListener("pointerdown",(e)=>{
  e.preventDefault(); e.stopPropagation();
  $("element-texte").setPointerCapture?.(e.pointerId);
  const mode = e.target?.id === "texte-poignee-taille" ? "taille"
    : e.target?.id === "texte-poignee-rotation" ? "rotation" : "deplacer";
  gesteTexte = { mode, depart:fractionSurcouche(e,"surcouche-texte"),
    element:{...elementTexte}, y:e.clientY };
});
$("element-texte").addEventListener("pointermove",(e)=>{
  if(!gesteTexte)return;
  const f=fractionSurcouche(e,"surcouche-texte");
  if(gesteTexte.mode==="deplacer"){
    elementTexte.x=Math.max(0,Math.min(1,gesteTexte.element.x+f.x-gesteTexte.depart.x));
    elementTexte.y=Math.max(0,Math.min(1,gesteTexte.element.y+f.y-gesteTexte.depart.y));
  } else if(gesteTexte.mode==="taille"){
    elementTexte.taille=Math.max(12,Math.min(240,
      Math.round(gesteTexte.element.taille+(f.x-gesteTexte.depart.x)*300)));
    const champ=champParam("taille"); if(champ)champ.value=elementTexte.taille; majSorties();
  } else {
    elementTexte.rotation=Math.max(-180,Math.min(180,
      Math.round(gesteTexte.element.rotation+(f.x-gesteTexte.depart.x)*240)));
  }
  placerElementTexte();
});
$("element-texte").addEventListener("pointerup",()=>{ gesteTexte=null; });
$("element-texte").addEventListener("pointercancel",()=>{ gesteTexte=null; });
function tracer(e) {
  const item=actif(),point=pointToile(e),p=dessin.params;
  const cible=["lasso","fond-manuel","visages"].includes(outilActif.id)?masqueCanvas:item.canvas;
  const ctx=cible.getContext("2d");
  ctx.save();ctx.lineCap="round";ctx.lineJoin="round";ctx.lineWidth=p.rayon??12;
  ctx.globalAlpha=(p.opacite??100)/100;
  ctx.strokeStyle=p.couleur??"#ff2d78";ctx.fillStyle=p.couleur??"#ff2d78";
  if(outilActif.id!=="formes"){
    if(p.mode==="remplissage"){remplir(item.canvas,point,p.couleur);}
    else if(p.mode==="spray"){for(let i=0;i<80;i++){const a=Math.random()*Math.PI*2,r=Math.random()*(p.rayon??12)*2;
      ctx.fillRect(point.x+Math.cos(a)*r,point.y+Math.sin(a)*r,2,2);}}
    else if(p.mode==="gomme"){ctx.globalCompositeOperation="destination-out";
      ctx.beginPath();ctx.moveTo(dessin.dernier.x,dessin.dernier.y);ctx.lineTo(point.x,point.y);ctx.stroke();}
    else if(["flou-peint","pixelisation-peinte","deformation"].includes(p.mode)){
      const r=(p.rayon??12)*2,zone=creerCanvas(r,r);
      zone.getContext("2d").drawImage(dessin.avant,point.x-r/2,point.y-r/2,r,r,0,0,r,r);
      appliquerPixels(zone,p.mode==="pixelisation-peinte"?"pixelisation":p.mode==="deformation"?"onde":"flou-boite",{intensite:90,rayon:p.rayon});
      ctx.save();ctx.beginPath();ctx.arc(point.x,point.y,r/2,0,Math.PI*2);ctx.clip();
      ctx.drawImage(zone,point.x-r/2,point.y-r/2);ctx.restore();
    } else {
      if(p.mode==="neon"){ctx.shadowColor=p.couleur;ctx.shadowBlur=18;}
      if(p.mode==="surligneur"){ctx.globalAlpha=.35*((p.opacite??100)/100);ctx.lineWidth=(p.rayon??12)*2.4;}
      ctx.beginPath();ctx.moveTo(dessin.dernier.x,dessin.dernier.y);ctx.lineTo(point.x,point.y);ctx.stroke();
    }
  }
  ctx.restore();dessin.dernier=point;
  if(cible===masqueCanvas){
    const toile=$("toile"),tctx=toile.getContext("2d");
    tctx.drawImage(item.canvas,0,0);tctx.save();tctx.globalAlpha=.45;tctx.drawImage(masqueCanvas,0,0);tctx.restore();
  } else afficherScene();
}
function remplir(canvas,point,couleurHex) {
  const image=pixelsCanvas(canvas),d=image.data,x=Math.floor(point.x),y=Math.floor(point.y);
  const cible=[d[(y*canvas.width+x)*4],d[(y*canvas.width+x)*4+1],d[(y*canvas.width+x)*4+2],d[(y*canvas.width+x)*4+3]];
  const n=parseInt(couleurHex.slice(1),16),remplace=[n>>16&255,n>>8&255,n&255,255];
  const pile=[[x,y]],vus=new Uint8Array(canvas.width*canvas.height);
  while(pile.length){const [cx,cy]=pile.pop();if(cx<0||cy<0||cx>=canvas.width||cy>=canvas.height)continue;
    const idx=cy*canvas.width+cx;if(vus[idx])continue;vus[idx]=1;const i=idx*4;
    if(Math.abs(d[i]-cible[0])+Math.abs(d[i+1]-cible[1])+Math.abs(d[i+2]-cible[2])>42)continue;
    d[i]=remplace[0];d[i+1]=remplace[1];d[i+2]=remplace[2];d[i+3]=255;
    pile.push([cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]);}
  poserPixels(canvas,image);
}
function dessinerForme(a,b,p) {
  const item=actif(),ctx=item.canvas.getContext("2d");
  ctx.save();ctx.strokeStyle=p.couleur;ctx.fillStyle=p.couleur;ctx.lineWidth=p.rayon;
  if(p.style==="pointilles")ctx.setLineDash([p.rayon*1.4,p.rayon]);
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y);
  ctx.beginPath();
  if(p.forme==="ellipse")ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);
  else if(p.forme==="triangle"){ctx.moveTo(x+w/2,y);ctx.lineTo(x+w,y+h);ctx.lineTo(x,y+h);ctx.closePath();}
  else if(p.forme==="etoile"){for(let i=0;i<10;i++){const angle=-Math.PI/2+i*Math.PI/5,r=i%2?Math.min(w,h)/4:Math.min(w,h)/2;
    const px=x+w/2+Math.cos(angle)*r,py=y+h/2+Math.sin(angle)*r;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.closePath();}
  else if(p.forme==="coeur"){ctx.moveTo(x+w/2,y+h);ctx.bezierCurveTo(x,y+h*.55,x+w*.15,y,x+w/2,y+h*.3);
    ctx.bezierCurveTo(x+w*.85,y,x+w,y+h*.55,x+w/2,y+h);}
  else if(p.forme==="ligne"||p.forme==="fleche"){ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}
  else ctx.rect(x,y,w,h);
  if(p.style==="plein"&&!["ligne","fleche"].includes(p.forme))ctx.fill();else ctx.stroke();
  if(p.style==="double"){ctx.lineWidth=Math.max(1,p.rayon/3);ctx.stroke();}
  if(p.forme==="fleche"){const angle=Math.atan2(b.y-a.y,b.x-a.x),r=p.rayon*2.4;
    ctx.beginPath();ctx.moveTo(b.x,b.y);
    ctx.lineTo(b.x-r*Math.cos(angle-.45),b.y-r*Math.sin(angle-.45));
    ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-r*Math.cos(angle+.45),b.y-r*Math.sin(angle+.45));ctx.stroke();}
  ctx.restore();
}

// ---------- Enregistrer et convertir ----------
async function resultatActuel(item) {
  if(item.resultat)return item.resultat;
  if(item.canvas){
    const ext=["jpg","jpeg","webp","png"].includes(extensionFichier(item.nom))?extensionFichier(item.nom):"png";
    return {blob:await exporterCanvas(item,ext,92),nom:nouveauNom(item.nom,"edite",ext)};
  }
  return {blob:item.fichier,nom:item.nom};
}
async function enregistrer() {
  const item=actif();if(!item){statut("Ouvre d'abord un fichier.");return;}
  try{
    const resultat=await resultatActuel(item);
    const destination=await dialogue("Enregistrer",resultat.nom,[
      ...(item.parent?[{libelle:"Dossier d'origine",valeur:"origine",principal:true}]:[]),
      {libelle:"Espace interne",valeur:"interne"},
      {libelle:"Rouvrir le dossier mémorisé",valeur:"gestionnaire"},
      {libelle:"Choisir un autre dossier",valeur:"autre"},
      {libelle:"Télécharger",valeur:"telechargement"},
      {libelle:"Annuler",valeur:null},
    ],{libelle:"Nom du fichier",valeur:resultat.nom});
    if(!destination||typeof destination!=="string")return;
    // Le champ nom voyage dans le dialogue ; destination choisie par bouton,
    // nom relu depuis le champ encore présent dans le DOM.
    const nom=validerNom($("dialogue-champ").value||resultat.nom);
    if(destination==="telechargement"){exporterFichier(resultat.blob,nom);item.modifie=false;statut(`Téléchargement lancé : ${nom}.`);return;}
    let dossier;
    if(destination==="origine")dossier=item.parent;
    else if(destination==="interne")dossier=await ouvrirEspaceInterne();
    else dossier=await racineSource(destination);
    if(await dossier.existe(nom)){
      const choix=await dialogue("Conflit",`« ${nom} » existe déjà. Aucun écrasement silencieux.`,[
        {libelle:"Écraser explicitement",valeur:"ecraser"},
        {libelle:"Nom suffixé",valeur:"suffixe",principal:true},
        {libelle:"Annuler",valeur:null}]);
      if(!choix)return;
      if(choix==="suffixe"){
        let candidat=nom,n=2;
        while(await dossier.existe(candidat))candidat=nom.replace(/(\.[^.]+)?$/,` (${n++})$1`);
        await dossier.ecrireFichier(candidat,resultat.blob);
        item.modifie=false;statut(`Enregistré : ${candidat}.`);return;
      }
    }
    await dossier.ecrireFichier(nom,resultat.blob,{ecraser:true});
    item.modifie=false;statut(`Enregistré : ${nom}.`);
  }catch(e){statut(normaliserErreur(e).message);}
}
$("enregistrer").addEventListener("click",enregistrer);
async function convertirSelection() {
  const cibles=selectionnes();if(!cibles.length){statut("Ouvre d'abord un fichier.");return;}
  try{
    const racine=await ouvrirEspaceInterne();
    let dossier;try{dossier=await racine.sousDossier("Media-edites");}catch{dossier=await racine.sousDossier("Media-edites",{creer:true});}
    const entrees=[];
    for(const item of cibles){
      const resultat=await resultatActuel(item);
      let nom=resultat.nom,n=2;
      while(await dossier.existe(nom))nom=resultat.nom.replace(/(\.[^.]+)?$/,` (${n++})$1`);
      await dossier.ecrireFichier(nom,resultat.blob);
      entrees.push({nom,kind:"file",segments:["Media-edites",nom]});
    }
    lancerActionInterApp("convertir",entrees,{source:"interne",racineNom:"Pwavron",pile:["Media-edites"],
      retour:{app:"editeur-media",url:"../editeur-media/",pile:[]}});
  }catch(e){statut(normaliserErreur(e).message);}
}
$("convertir").addEventListener("click",convertirSelection);

// ---------- Barre basse, catalogue et couleur ----------
for (const bouton of $("barre-basse").querySelectorAll("[data-rapide]")) {
  bouton.addEventListener("click", () => {
    const outil = OUTILS.find(o => o.id === bouton.dataset.rapide);
    if (outil) ouvrirOutil(outil);
  });
}
$("catalogue-bouton").addEventListener("click", () => {
  $("panneau-catalogue").hidden = !$("panneau-catalogue").hidden;
  if (!$("panneau-catalogue").hidden) { afficherFichiers(); afficherOutils(); }
});
$("catalogue-fermer").addEventListener("click", () => { $("panneau-catalogue").hidden = true; });
const ouvrirCouleur = () => { cibleCouleur = "couleur"; $("panneau-couleur").hidden = false; afficherPalettesCouleur(); };
$("barre-couleur").addEventListener("click", ouvrirCouleur);
$("pastille-couleur-scene").addEventListener("click", ouvrirCouleur);
$("couleur-fermer").addEventListener("click", () => { $("panneau-couleur").hidden = true; });
$("couleur-favori").addEventListener("click", () => {
  couleursFavorites = couleursFavorites.includes(couleurActuelle)
    ? couleursFavorites.filter(c => c !== couleurActuelle)
    : [couleurActuelle, ...couleursFavorites].slice(0, 24);
  stockage.ecrire("couleurs-favorites", couleursFavorites);
  definirCouleur(couleurActuelle, { memoriser:false });
});
for (const id of ["couleur-teinte","couleur-saturation","couleur-luminosite"]) {
  $(id).addEventListener("input", () => definirCouleur(hslVersHex(
    Number($("couleur-teinte").value), Number($("couleur-saturation").value),
    Number($("couleur-luminosite").value)), { memoriser:false }));
  $(id).addEventListener("change", () => definirCouleur(couleurActuelle));
}
$("couleur-hex").addEventListener("change", () => definirCouleur($("couleur-hex").value.trim()));
$("couleur-native").addEventListener("input", () => definirCouleur($("couleur-native").value, { memoriser:false }));
$("couleur-pipette").addEventListener("click", () => {
  pipetteArmee = true; $("panneau-couleur").hidden = true;
  statut("Pipette armée : touche l'image pour prélever sa couleur.");
});
globalThis.addEventListener?.("resize", alignerSurcouches);

// ---------- Intégrations entrantes ----------
async function traiterDemande() {
  const demande=lireDemandeInterApp();
  if(!demande||demande.action!=="editer-media")return;
  demandeRetour=demande.retour??null;
  if(demandeRetour){$("retour-source").hidden=false;$("retour-source").href=demandeRetour.url??"../gestionnaire-fichiers/";}
  try{
    const racine=await racineSource(demande.source);
    contexteSource={racine,source:demande.source};
    for(const info of demande.entrees??[]){
      const {parent,entree}=await resoudreEntree(racine,info.segments);
      if(entree.kind!=="file")continue;
      const fichier=await racine.lireFichier(entree);
      await ajouterFichiers([fichier],{segments:info.segments,parent,racine,source:demande.source});
    }
  }catch(e){statut(`${normaliserErreur(e).message} Ouvre le fichier avec Ouvrir.`);}
}
initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
afficherFamilles();afficherOutils();afficherFichiers();majHistorique();
definirCouleur(couleurActuelle, { memoriser:false });
traiterDemande();
brancherOuvertureSysteme("editeur-media",async({fichiers,source})=>{
  await ajouterFichiers(fichiers);
  statut(`${fichiers.length} média(s) ouvert(s) depuis ${source==="partage"?"le menu Partager":"« Ouvrir avec »"}, en mémoire seulement.`);
},{signaler:(message)=>statut(message)});
import("../../packages/core/service-worker.js")
    .then(({enregistrerServiceWorker,declarerTravailNonEnregistre})=>{
      declarerTravailNonEnregistre(()=>{
        if(conversionEnCours)return{perdu:"conversion en cours"};
        const modifies=items.filter((item)=>item.modifie);
        return modifies.length
          ?{perdu:`modifications non enregistrées de ${modifies.map((i)=>`« ${i.nom} »`).join(", ")}`,
            enregistrer:()=>enregistrer()}
          :null;
      });
      return enregistrerServiceWorker("service-worker.js");
    })
    .catch(()=>{});
