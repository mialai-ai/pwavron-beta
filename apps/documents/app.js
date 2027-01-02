// Documents Pwavron bêta : PDF, Office et EPUB locaux.
// Code original ; moteurs partagés inclus par défaut sous 10 Mo
// (PDF.js + pdf-lib, fflate) déjà utilisés par le Convertisseur.
// BentoPDF, EmbedPDF, Univer, Tiptap, Lexical, FortuneSheet et
// ZetaOffice audités le 2026-12-31 puis écartés comme dépendances :
// voir les crédits dans l'application et docs/CREDITS.md.

import {
  VERSION, compterLignes, copierTextePressePapiers, libelleCanal,
} from "../../packages/core/index.js";
import {
  attacherMenuContextuel, initialiserInfobullesBoutons,
  afficherAide, initialiserInstallationPwa, initialiserMenusPlus,
} from "../../packages/core/menu.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  choisirDossier, demanderAutorisation, exporterFichier, formaterTaille,
  memoriserDossier, normaliserErreur, ouvrirEspaceInterne, partagerFichier,
  relireDossierMemorise, resoudreDossier, resoudreEntree,
} from "../../packages/files/index.js";
import {
  lancerActionInterApp, lireDemandeInterApp,
} from "../../packages/integrations/index.js";
import { brancherOuvertureSysteme } from "../../packages/integrations/ouverture-systeme.js";
import {
  cleVignette, creerFileVignettes, ecrireVignetteCache, lireVignetteCache,
  observerVignette, viderCacheVignettes,
} from "../../packages/vignettes/index.js";
import { MODULES, MIME, extensionDe, moduleParDefaut } from "../../packages/convertisseur/catalogue.js";
import {
  EXTENSIONS_DOCUMENTS, blocsVersHtml, ecrirePresentation, ecrireTableur,
  ecrireTexteRiche, htmlVersBlocs, lireEpub, lirePresentation, lireTableur,
  lireTexteRiche, outilsTexteRiche, pertesMiseEnForme, recalculer,
  texteBlocs, texteDepuisFragmentsPdf, texteDepuisItemsPdf, typeDocument,
} from "../../packages/documents/index.js";
import * as Pdf from "../../packages/documents/pdf.js";
import { extraireTitresMarkdown } from "../../packages/editeur/table-matieres.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("documents");
const CACHE_MODULES = "pwavron-beta-convertisseur-modules-v1";
const MODULES_DOCUMENTS = ["pdf", "donnees"];
const EXTENSIONS = new Set(Object.keys(EXTENSIONS_DOCUMENTS));
const LIBELLES_TYPE = {
  pdf: "PDF", "texte-riche": "Texte", tableur: "Tableur",
  presentation: "Présentation", epub: "Livre",
};

$("version").textContent = `Canal ${libelleCanal()} · version ${VERSION}`;
$("credits-texte").textContent =
  "Moteurs partagés inclus par défaut et précachés, aucun CDN : PDF.js 6.5.438 "
  + "(Apache-2.0, Mozilla) pour rendre les PDF, @cantoo/pdf-lib 2.11.1 (MIT) "
  + "pour annoter, organiser, fusionner et remplir les formulaires, fflate "
  + "0.8.4, PapaParse 5.7.2, js-yaml 5.6.2 et nanotar 0.3.0 (MIT) pour les "
  + "formats Office et EPUB lus et écrits comme des ZIP de XML. "
  + "Audit du 2026-12-31 : BentoPDF écarté comme dépendance (application "
  + "AGPL, moteurs CDN de dizaines de Mo, catalogue d'idées seulement) ; "
  + "EmbedPDF/PDFium WASM (~7,5 Mo) en module futur possible si annotations "
  + "et rédaction avancées deviennent un besoin ; Univer écarté (import/export "
  + "XLSX commercial, ~400 Mo d'onglet) ; Tiptap et Lexical sans conversion "
  + "Office gratuite, Tiptap gardé comme candidat futur ; FortuneSheet en "
  + "sommeil ; ZetaOffice/LibreOffice WASM impossible sur GitHub Pages "
  + "(COOP/COEP absents, fichiers de plus de 100 Mio, ~1,6 Go de RAM) : "
  + "la conversion Office vers PDF fidèle reste donc reportée, le contenu "
  + "texte et tableaux est converti sans mise en page complexe fidèle ; "
  + "Pandoc WASM (~56 Mo, GPL-2.0-or-later) en module très optionnel futur ; "
  + "foliate-js et mammoth candidats futurs légers. "
  + "Intégration système : « Ouvrir avec » sur Chrome et Edge de bureau "
  + "seulement (Android l'ignore pour les PWA), menu Partager sur Android "
  + "après installation ; une réinstallation peut être nécessaire après "
  + "une mise à jour pour que le système écrive les nouvelles associations.";

let racine = null;
let sourceBibliotheque = "aucune";
let documents = [];
let onglet = stockage.lire("onglet", "tous");
let tri = stockage.lire("tri", "date");
let vue = stockage.lire("vue", "grille");
let favoris = new Set(stockage.lire("favoris", []));
let recents = stockage.lire("recents", []);
let positions = stockage.lire("positions", {});
let tocMdActive = stockage.lire("toc-md", false);
let demandeRetour = null;
// État du service worker, donc du partage système et du hors-ligne :
// affiché dans l'aide, jamais en barre permanente (bug 405 du
// 2026-12-31, découvert sans explication sur une page blanche).
let etatPartageSysteme = "vérification en cours";
const moteurs = {};
const fileVignettes = creerFileVignettes({ concurrence: 2 });

function statut(message) {
  const zone = $("statut");
  zone.textContent = message;
  zone.title = message;
}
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
  stockage.ecrire("recents", recents.slice(0, 100));
  stockage.ecrire("positions", positions);
  stockage.ecrire("onglet", onglet);
  stockage.ecrire("tri", tri);
  stockage.ecrire("vue", vue);
}
function signaler(erreur) { statut(normaliserErreur(erreur).message); }
function cleDocument(item) {
  return `${item.source ?? sourceBibliotheque}:${(item.segments ?? [item.nom]).join("/")}`;
}

// ---------- Dialogue maison ----------

function dialogue({ titre, corps = "", boutons = [], champ = null, canvas = false }) {
  return new Promise((resoudre) => {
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
    const toile = $("dialogue-canvas");
    toile.hidden = !canvas;
    if (canvas) preparerToile(toile);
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
        const dessin = canvas ? [...pointsToile] : null;
        fermerDialogue();
        resoudre({ action: bouton.action, valeur, dessin });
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
  $("dialogue-canvas").hidden = true;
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
async function demanderTexte(titre, libelle, valeur = "", type = "text") {
  const choix = await dialogue({
    titre, champ: { libelle, valeur, type },
    boutons: [
      { action: "annuler", libelle: "Annuler" },
      { action: "ok", libelle: "Valider" },
    ],
  });
  return choix.action === "ok" ? choix.valeur : null;
}

// Dessin et signature dans le dialogue : points normalisés 0..1.
let pointsToile = [];
function preparerToile(toile) {
  pointsToile = [];
  const contexte = toile.getContext?.("2d");
  if (contexte) {
    contexte.fillStyle = "#ffffff";
    contexte.fillRect(0, 0, toile.width, toile.height);
    contexte.strokeStyle = "#191924";
    contexte.lineWidth = 3;
    contexte.lineCap = "round";
  }
  let enCours = false;
  const position = (e) => {
    const rect = toile.getBoundingClientRect?.() ?? { left: 0, top: 0, width: toile.width, height: toile.height };
    return [
      Math.min(1, Math.max(0, (e.clientX - rect.left) / (rect.width || 1))),
      Math.min(1, Math.max(0, (e.clientY - rect.top) / (rect.height || 1))),
    ];
  };
  toile.onpointerdown = (e) => {
    enCours = true;
    const p = position(e);
    pointsToile.push([p]);
    toile.setPointerCapture?.(e.pointerId);
  };
  toile.onpointermove = (e) => {
    if (!enCours || !pointsToile.length) return;
    const p = position(e);
    const trait = pointsToile[pointsToile.length - 1];
    const precedent = trait[trait.length - 1];
    trait.push(p);
    if (contexte && precedent) {
      contexte.beginPath();
      contexte.moveTo(precedent[0] * toile.width, precedent[1] * toile.height);
      contexte.lineTo(p[0] * toile.width, p[1] * toile.height);
      contexte.stroke();
    }
  };
  toile.onpointerup = () => { enCours = false; };
  toile.onpointercancel = () => { enCours = false; };
}

// ---------- Modules complémentaires partagés ----------

async function moduleInstalle(id) {
  try {
    const cache = await caches.open(CACHE_MODULES);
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
    const cache = await caches.open(CACHE_MODULES);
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
  const cache = await caches.open(CACHE_MODULES);
  for (const fichier of MODULES[id].fichiers) {
    await cache.delete(new URL(fichier, location.href));
  }
  delete moteurs[id];
  if (id === "pdf") { delete moteurs.pdfjs; delete moteurs.pdfLib; }
  statut(`Module ${MODULES[id].nom} supprimé.`);
  afficherModules();
}
async function afficherModules() {
  const zone = $("modules");
  zone.replaceChildren();
  for (const id of MODULES_DOCUMENTS) {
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
      : `Module optionnel « ${MODULES[id].nom} » requis (${formaterPoids(MODULES[id].poidsOctets)}, ${MODULES[id].licence}). Télécharge-le dans Modules, puis réessaie.`);
  }
  moteurs[id] = await import(new URL(MODULES[id].fichiers[0], location.href).href);
  return moteurs[id];
}
async function moteurPdf() {
  const pdf = await moteur("pdf");
  if (!moteurs.pdfjs) {
    moteurs.pdfjs = await import(new URL(MODULES.pdf.fichiers[1], location.href).href);
    moteurs.pdfjs.GlobalWorkerOptions.workerSrc =
      new URL(MODULES.pdf.fichiers[2], location.href).href;
  }
  moteurs.pdfLib = pdf.PDFLib;
  return { pdfLib: pdf.PDFLib, pdfjs: moteurs.pdfjs };
}
async function moteurDonnees() { return moteur("donnees"); }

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
$("vignettes-vider").addEventListener("click", async () => {
  await viderCacheVignettes();
  statut("Cache des vignettes vidé.");
});
$("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Documents", [
      {
        "titre": "Lire un document",
        "etapes": [
          "Touche le bouton dossier en haut et choisis où sont tes documents, ou importe un fichier.",
          "Touche un document pour l'ouvrir. Pour un PDF : pince pour zoomer, double touche aussi, et les flèches changent de page.",
          "La loupe cherche un mot dans le document, le sommaire saute directement au bon chapitre. Pour un fichier Markdown, active « Table des matières Markdown » dans le menu trois points : touche un titre pour y aller."
        ]
      },
      {
        "titre": "Copier tout le texte d'un long document",
        "etapes": [
          "PDF : touche « Tout copier » dans la barre PDF. Le texte de toutes les pages part dans le presse-papiers, de la première à la dernière, même les pages jamais affichées. Sur un gros PDF, la progression s'affiche et un second appui annule.",
          "Texte : « Tout sélectionner » ou « Copier tout » dans la barre de mise en forme prennent tout le document.",
          "Livre EPUB : « Copier tout » dans la barre de lecture prend tous les chapitres, pas seulement celui affiché.",
          "Présentation et tableur : menu trois points, « Copier tout le texte »."
        ],
        "note": "Le « Tout sélectionner » du menu système ne prend que ce qui est affiché à l'écran : sur un long PDF, il ne voit que les pages déjà montrées. C'est pour ça que ces boutons existent."
      },
      {
        "titre": "Annoter et signer un PDF",
        "etapes": [
          "Ouvre le PDF, puis les outils PDF : surligner, écrire une note, dessiner, signer au doigt.",
          "Un formulaire se remplit en touchant ses champs.",
          "Touche « Enregistrer » dans le menu trois points : on te demande où, et rien n'est écrasé sans ton accord."
        ]
      },
      {
        "titre": "Modifier un texte, un tableur, des diapositives",
        "etapes": [
          "DOCX, ODT, XLSX, ODS, PPTX, ODP et EPUB s'ouvrent et se modifient ici, puis s'enregistrent dans leur format.",
          "« Créer » en haut démarre un document neuf, texte, tableur, présentation ou PDF."
        ]
      },
      {
        "titre": "Limites, dites simplement",
        "etapes": [],
        "note": "La mise en page Office compliquée n'est pas reproduite à l'identique : le contenu est là, la présentation peut bouger. Convertir un document Office en PDF fidèle n'est pas possible ici pour le moment. Tout reste sur ton appareil, sans serveur. Partage système et hors-ligne : " + etatPartageSysteme + "."
      }
  ]);
});

// ---------- Bibliothèque : balayage progressif, index local ----------

const DOSSIERS_IGNORES = new Set([".pwavron-corbeille", "node_modules", ".git",
  "Android", "cache", "Cache", ".thumbnails"]);
async function balayerDocuments(dossier, { signal = null, surProgression = null } = {}) {
  const trouves = [];
  let vus = 0;
  let tronque = false;
  const pile = [{ dossier, profondeur: 0 }];
  while (pile.length) {
    if (signal?.aborted) break;
    const { dossier: courant, profondeur } = pile.pop();
    let entrees = [];
    try {
      entrees = await courant.lister({ metadonnees: false, signal });
    } catch { continue; }
    for (const entree of entrees) {
      if (signal?.aborted) break;
      vus += 1;
      if (vus > 5000) { tronque = true; break; }
      if (entree.kind === "directory") {
        if (profondeur < 12 && !DOSSIERS_IGNORES.has(entree.nom)
          && !entree.nom.startsWith(".")) {
          pile.push({
            dossier: {
              nom: entree.nom, handle: entree.handle, type: courant.type,
              segments: entree.segments,
              lister: (options) => listerHandle(entree, courant.type, options),
            },
            profondeur: profondeur + 1,
          });
        }
        continue;
      }
      if (!EXTENSIONS.has(extensionDe(entree.nom))) continue;
      trouves.push({
        nom: entree.nom, kind: "file", segments: entree.segments,
        dossier: entree.segments.slice(0, -1).join("/"),
        type: typeDocument(entree.nom),
        taille: entree.taille, modifieLe: entree.modifieLe,
      });
      if (trouves.length % 25 === 0) {
        surProgression?.({ documents: [...trouves], vus });
      }
    }
    if (tronque) break;
  }
  surProgression?.({ documents: [...trouves], vus });
  // Métadonnées après l'affichage, par lots bornés.
  if (racine && !signal?.aborted) {
    for (let i = 0; i < Math.min(trouves.length, 500); i += 32) {
      if (signal?.aborted) break;
      await Promise.all(trouves.slice(i, i + 32).map(async (item) => {
        if (item.taille !== undefined) return;
        try {
          const { entree } = await resoudreEntree(racine, item.segments);
          item.taille = entree.taille;
          item.modifieLe = entree.modifieLe;
        } catch { item.taille = 0; }
      }));
    }
  }
  return { documents: trouves, annule: Boolean(signal?.aborted), tronque, vus };
}
async function listerHandle(entree, type, options = {}) {
  const { DossierPwavron } = await import("../../packages/files/index.js");
  const dossier = new DossierPwavron(entree.handle, { type, segments: entree.segments });
  return dossier.lister(options);
}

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
        nom: i.nom, kind: "file", type: i.type, segments: i.segments,
        dossier: i.dossier, taille: i.taille, modifieLe: i.modifieLe, source,
      })),
    };
    const cles = Object.keys(index).sort((a, b) => (index[b].date ?? 0) - (index[a].date ?? 0));
    for (const cle of cles.slice(3)) delete index[cle];
    stockage.ecrire("index-bibliotheque", index);
  } catch { /* index optionnel */ }
}

let balayageEnCours = null;
$("balayage-annuler").addEventListener("click", () => balayageEnCours?.abort());
async function chargerRacine(nouvelleRacine, source, libelle) {
  balayageEnCours?.abort();
  const controleur = new AbortController();
  balayageEnCours = controleur;
  racine = nouvelleRacine;
  sourceBibliotheque = source;
  const index = lireIndex(source, libelle);
  if (index?.items.length) {
    documents = index.items.map((item) => ({ ...item, source }));
    afficherBibliotheque();
    statut(`${documents.length} document(s) depuis l'index local, rafraîchissement en arrière-plan…`);
  } else {
    documents = [];
    afficherBibliotheque();
    statut(`Balayage de ${libelle}…`);
  }
  $("balayage-annuler").hidden = false;
  let resultat;
  try {
    resultat = await balayerDocuments(racine, {
      signal: controleur.signal,
      surProgression: ({ documents: trouves, vus }) => {
        if (balayageEnCours !== controleur) return;
        documents = trouves.map((item) => ({ ...item, source }));
        afficherBibliotheque();
        statut(`Balayage de ${libelle}… ${documents.length} document(s) trouvé(s), ${vus} élément(s) vus.`);
      },
    });
  } finally {
    if (balayageEnCours === controleur) {
      balayageEnCours = null;
      $("balayage-annuler").hidden = true;
    }
  }
  if (racine !== nouvelleRacine) return;
  documents = resultat.documents.map((item) => ({ ...item, source }));
  afficherBibliotheque();
  if (!resultat.annule) ecrireIndex(source, libelle, documents);
  statut(resultat.annule
    ? `Balayage annulé : ${documents.length} document(s) déjà trouvé(s) restent affichés.`
    : `${documents.length} document(s) depuis ${libelle}.`
      + (resultat.tronque ? " Parcours borné : bibliothèque très grande, tout n'est pas listé." : ""));
}

async function fichierDe(item) {
  if (item.fichier) return item.fichier;
  if (item.donnees) {
    return new File([item.donnees], item.nom, { type: MIME[extensionDe(item.nom)] ?? "" });
  }
  if (item.handle?.getFile) return item.handle.getFile();
  if (racine && item.segments) {
    const { parent, entree } = await resoudreEntree(racine, item.segments);
    return parent.lireFichier(entree);
  }
  throw new Error(`« ${item.nom} » n'est plus accessible. Recharge la bibliothèque.`);
}

function documentsVisibles() {
  const recherche = $("recherche").value.trim().toLocaleLowerCase("fr");
  let liste = documents.filter((item) => {
    if (onglet === "favoris" && !favoris.has(cleDocument(item))) return false;
    if (onglet === "recents" && !recents.includes(cleDocument(item))) return false;
    if (!["tous", "recents", "favoris"].includes(onglet) && item.type !== onglet) return false;
    return !recherche || item.nom.toLocaleLowerCase("fr").includes(recherche);
  });
  const parNom = (a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true });
  if (onglet === "recents") {
    liste.sort((a, b) => recents.indexOf(cleDocument(a)) - recents.indexOf(cleDocument(b)));
  } else if (tri === "nom") liste.sort(parNom);
  else if (tri === "taille") liste.sort((a, b) => (b.taille ?? 0) - (a.taille ?? 0) || parNom(a, b));
  else if (tri === "type") liste.sort((a, b) => (a.type ?? "").localeCompare(b.type ?? "") || parNom(a, b));
  else liste.sort((a, b) => (b.modifieLe ?? 0) - (a.modifieLe ?? 0) || parNom(a, b));
  return liste;
}

function afficherBibliotheque() {
  const liste = documentsVisibles();
  $("vide").hidden = liste.length > 0;
  const grille = $("grille");
  grille.className = vue === "liste" ? "grille liste" : "grille";
  grille.replaceChildren();
  for (const item of liste.slice(0, 400)) {
    const carte = document.createElement("button");
    carte.type = "button";
    carte.className = "carte";
    carte.dataset.appuiLong = "personnalise";
    carte.setAttribute("aria-label", `Ouvrir ${item.nom}`);
    const visuel = document.createElement("span");
    visuel.className = "visuel";
    visuel.textContent = extensionDe(item.nom).toUpperCase();
    const nom = document.createElement("span");
    nom.className = "nom"; nom.textContent = item.nom;
    const infos = document.createElement("span");
    infos.className = "infos";
    infos.textContent = [LIBELLES_TYPE[item.type] ?? "Document",
      item.taille !== undefined ? formaterTaille(item.taille) : "",
      item.dossier ?? ""].filter(Boolean).join(" · ");
    carte.append(visuel, nom, infos);
    if (favoris.has(cleDocument(item))) {
      const marque = document.createElement("span");
      marque.className = "favori-marque";
      marque.textContent = "♥";
      carte.append(marque);
    }
    carte.addEventListener("click", () => ouvrirDocument(item).catch(signaler));
    attacherMenuContextuel(carte, () => actionsDocument(item));
    grille.append(carte);
    if (item.type === "pdf") observerVignettePdf(carte, visuel, item);
  }
  if (liste.length > 400) {
    statut(`${liste.length} documents, 400 affichés. Affine la recherche ou l'onglet.`);
  }
}

// Vignette première page PDF : paresseuse, réduite, en cache local borné.
function observerVignettePdf(carte, visuel, item) {
  const cle = cleVignette({ ...item, cle: cleDocument(item) }, 320);
  let annule = false;
  const charger = async () => {
    try {
      let blob = await lireVignetteCache(cle);
      if (!blob) {
        if (!(await moduleInstalle("pdf"))) return; // précaché par défaut, vignette seulement si déjà là
        blob = await fileVignettes.ajouter(async () => {
          const { pdfjs } = await moteurPdf();
          const fichier = await fichierDe(item);
          const donnees = new Uint8Array(await fichier.arrayBuffer());
          const doc = await pdfjs.getDocument({ data: donnees }).promise;
          const page = await doc.getPage(1);
          const viewport = page.getViewport({ scale: 0.5 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const contexte = canvas.getContext?.("2d");
          if (!contexte) return null;
          await page.render({ canvasContext: contexte, viewport }).promise;
          return new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.8));
        });
        if (blob) await ecrireVignetteCache(cle, blob);
      }
      if (!blob || annule) return;
      const image = document.createElement("img");
      image.alt = "";
      image.src = URL.createObjectURL(blob);
      visuel.replaceChildren(image);
    } catch { /* vignette optionnelle, l'étiquette PDF reste */ }
  };
  observerVignette(carte, charger, () => { annule = true; });
}

async function actionsDocument(item) {
  const estFavori = favoris.has(cleDocument(item));
  const choix = await dialogue({
    titre: item.nom,
    corps: `<p>${echapper(LIBELLES_TYPE[item.type] ?? "Document")}`
      + `${item.taille !== undefined ? ` · ${echapper(formaterTaille(item.taille))}` : ""}`
      + `${item.dossier ? `<br>${echapper(item.dossier)}` : ""}</p>`,
    boutons: [
      { action: "ouvrir", libelle: "Ouvrir" },
      { action: "favori", libelle: estFavori ? "Retirer des favoris" : "Ajouter aux favoris" },
      { action: "convertir", libelle: "Convertir…" },
      { action: "exporter", libelle: "Exporter" },
      { action: "partager", libelle: "Partager" },
      ...(item.type === "texte-riche"
        ? [{ action: "code", libelle: "Texte brut dans l’Éditeur de code" }] : []),
      { action: "annuler", libelle: "Annuler" },
    ],
  });
  try {
    if (choix.action === "ouvrir") await ouvrirDocument(item);
    else if (choix.action === "favori") {
      const cle = cleDocument(item);
      if (favoris.has(cle)) favoris.delete(cle); else favoris.add(cle);
      sauvegarder();
      afficherBibliotheque();
    } else if (choix.action === "convertir") lancerConversion(item);
    else if (choix.action === "exporter") exporterFichier(await fichierDe(item));
    else if (choix.action === "partager") await partagerFichier(await fichierDe(item));
    else if (choix.action === "code") lancerEditeurCode(item);
  } catch (erreur) { signaler(erreur); }
}

function contexteRetour() {
  return {
    source: sourceBibliotheque === "interne" ? "interne" : "reel",
    racineNom: racine?.nom ?? "",
    pile: [],
    retour: { app: "documents", url: "../documents/", pile: [] },
  };
}
function lancerConversion(item) {
  lancerActionInterApp("convertir",
    [{ nom: item.nom, kind: "file", segments: item.segments ?? [item.nom] }],
    contexteRetour());
}
function lancerEditeurCode(item) {
  lancerActionInterApp("editer",
    [{ nom: item.nom, kind: "file", segments: item.segments ?? [item.nom] }],
    contexteRetour());
}
function lancerRetouche(nom, segments) {
  lancerActionInterApp("editer-media",
    [{ nom, kind: "file", segments }], contexteRetour());
}

// ---------- Sources : jamais enfermé dans le dossier choisi ----------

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
$("source-dossier").addEventListener("click", async () => {
  try {
    const choix = await dialogue({
      titre: "Source des documents",
      corps: "<p>Change de dossier quand tu veux : favoris, récents et positions sont conservés.</p>",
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
    else if (choix.action === "interne") await chargerRacine(await ouvrirEspaceInterne(), "interne", "Espace interne");
    else if (choix.action === "importer") $("entree-fichiers").click();
    else if (choix.action === "importer-dossier") $("entree-dossier").click();
  } catch (erreur) { signaler(erreur); }
});
$("source-interne").addEventListener("click", async () => {
  try { await chargerRacine(await ouvrirEspaceInterne(), "interne", "Espace interne"); }
  catch (erreur) { signaler(erreur); }
});
$("importer").addEventListener("click", () => $("entree-fichiers").click());
async function importerFichiers(fichiers) {
  const acceptes = [...fichiers].filter((f) => EXTENSIONS.has(extensionDe(f.name)));
  if (!acceptes.length) {
    statut("Aucun document pris en charge dans la sélection.");
    return;
  }
  sourceBibliotheque = "import";
  documents = acceptes.map((fichier) => ({
    nom: fichier.name, kind: "file", fichier, segments: [fichier.name],
    dossier: "Import", type: typeDocument(fichier.name),
    taille: fichier.size, modifieLe: fichier.lastModified, source: "import",
  }));
  afficherBibliotheque();
  statut(`${documents.length} document(s) importé(s), en mémoire seulement.`);
  if (documents.length === 1) await ouvrirDocument(documents[0]);
}
$("entree-fichiers").addEventListener("change", (e) => {
  importerFichiers(e.target.files ?? []).catch(signaler);
  e.target.value = "";
});
$("entree-dossier").addEventListener("change", (e) => {
  importerFichiers(e.target.files ?? []).catch(signaler);
  e.target.value = "";
});
$("recherche").addEventListener("input", afficherBibliotheque);
$("tri").value = tri;
$("tri").addEventListener("change", () => { tri = $("tri").value; sauvegarder(); afficherBibliotheque(); });
$("vue").value = vue;
$("vue").addEventListener("change", () => { vue = $("vue").value; sauvegarder(); afficherBibliotheque(); });
for (const bouton of document.querySelectorAll("[data-onglet]")) {
  bouton.setAttribute("aria-pressed", String(bouton.dataset.onglet === onglet));
  bouton.addEventListener("click", () => {
    onglet = bouton.dataset.onglet;
    for (const autre of document.querySelectorAll("[data-onglet]")) {
      autre.setAttribute("aria-pressed", String(autre === bouton));
    }
    sauvegarder();
    afficherBibliotheque();
  });
}

// ---------- Document ouvert : état, enregistrement sans écrasement ----------

let doc = null;
// doc = { item, nom, ext, type, octets, modifie, motDePasse,
//         pdf:{docJs,page,mode,zoom,annotations}, riche:{blocs},
//         tableur:{modele,feuille,cellule,filtre}, presentation:{diapos,index},
//         epub:{livre,chapitre,zoom,theme} }
function marquerModifie() {
  if (!doc) return;
  doc.modifie = true;
  $("doc-etat").textContent = "modifié";
}
function marquerPropre() {
  if (!doc) return;
  doc.modifie = false;
  $("doc-etat").textContent = "";
}
async function confirmerFermeture() {
  if (!doc?.modifie) return true;
  return confirmer("Modifications non enregistrées",
    `« ${doc.nom} » a des modifications non enregistrées. Fermer quand même ?`,
    "Fermer sans enregistrer");
}
function montrerVue(type) {
  $("bibliotheque").hidden = true;
  $("barre-bibliotheque").hidden = true;
  $("onglets-bibliotheque").hidden = true;
  $("lecteur").hidden = false;
  $("retour-bibliotheque").hidden = false;
  for (const id of ["vue-pdf", "vue-riche", "vue-tableur", "vue-presentation", "vue-epub"]) {
    $(id).hidden = id !== `vue-${type === "texte-riche" ? "riche" : type}`;
  }
}
async function fermerDocument() {
  if (!await confirmerFermeture()) return;
  doc = null;
  $("toc-md").hidden = true;
  $("lecteur").hidden = true;
  $("bibliotheque").hidden = false;
  $("barre-bibliotheque").hidden = false;
  $("onglets-bibliotheque").hidden = false;
  $("retour-bibliotheque").hidden = true;
  afficherBibliotheque();
}
$("retour-bibliotheque").addEventListener("click", () => fermerDocument().catch(signaler));

async function octetsActuels() {
  if (!doc) throw new Error("Aucun document ouvert.");
  if (doc.type === "pdf") return doc.octets;
  const libs = await moteurDonnees();
  if (doc.type === "texte-riche") {
    const blocs = htmlVersBlocs($("riche-zone").innerHTML);
    doc.riche.blocs = blocs;
    return ecrireTexteRiche(blocs, doc.ext, libs.fflate, { titre: doc.nom });
  }
  if (doc.type === "tableur") return ecrireTableur(doc.tableur.modele, doc.ext, libs.fflate);
  if (doc.type === "presentation") return ecrirePresentation(doc.presentation.diapos, doc.ext, libs.fflate);
  if (doc.type === "epub") return doc.octets;
  return doc.octets;
}

// Filet honnête à l'enregistrement (bug .txt du 2026-12-31) : si le
// document contient de la mise en forme que le format de destination ne
// conserve pas (collée, importée, créée avant le correctif), avertir
// avant d'écrire et laisser choisir. Jamais de perte silencieuse.
function blocsRicheActuels() {
  const blocs = htmlVersBlocs($("riche-zone").innerHTML);
  if (doc?.riche) doc.riche.blocs = blocs;
  return blocs;
}
async function octetsPourExtension(ext) {
  const libs = await moteurDonnees();
  return ecrireTexteRiche(blocsRicheActuels(), ext, libs.fflate,
    { titre: doc.nom });
}
function nomAvecExtension(nom, ext) {
  const ancienne = extensionDe(nom);
  const base = ancienne ? nom.slice(0, -(ancienne.length + 1)) : nom;
  return `${base}.${ext}`;
}
// Renvoie l'extension retenue, ou null si l'utilisateur annule.
async function choisirFormatSansPerte(extCible) {
  const pertes = pertesMiseEnForme(blocsRicheActuels(), extCible);
  if (!pertes.length) return extCible;
  const choix = await dialogue({
    titre: `Mise en forme perdue en .${extCible}`,
    corps: `<p>Ce document contient : ${echapper(pertes.join(", "))}. `
      + `Le format .${extCible} ne les conserve pas à la réouverture. `
      + "Enregistrez en .md ou .docx pour les conserver.</p>",
    boutons: [
      { action: "md", libelle: "Enregistrer en .md" },
      { action: "docx", libelle: "Enregistrer en .docx" },
      { action: "brut", danger: true, libelle: extCible === "txt"
        ? "Enregistrer en texte brut quand même"
        : `Enregistrer en .${extCible} quand même` },
      { action: "annuler", libelle: "Annuler" },
    ],
  });
  return choix.action === "annuler" ? null
    : choix.action === "brut" ? extCible : choix.action;
}
function adopterFormat(nom, ext) {
  if (doc.ext === ext && doc.nom === nom) return;
  doc.nom = nom;
  doc.ext = ext;
  doc.item = null;
  $("doc-titre").textContent = nom;
  adapterBarreRiche();
}

async function enregistrer({ sous = false } = {}) {
  if (!doc) { statut("Aucun document ouvert."); return; }
  let nomCible = doc.nom;
  let extCible = doc.ext;
  if (doc.type === "texte-riche" && !sous) {
    const extChoisie = await choisirFormatSansPerte(extCible);
    if (extChoisie === null) return;
    if (extChoisie !== extCible) {
      extCible = extChoisie;
      nomCible = nomAvecExtension(doc.nom, extCible);
      sous = true; // nouveau format : choisir la destination
    }
  }
  let octets = doc.type === "texte-riche"
    ? await octetsPourExtension(extCible)
    : await octetsActuels();
  if (!sous && racine && doc.item?.segments && doc.item.source !== "import") {
    // Même emplacement, seulement après confirmation explicite si le
    // fichier d'origine serait écrasé par une version modifiée.
    if (doc.modifie && !await confirmer("Enregistrer",
      `Remplacer « ${doc.nom} » dans son dossier d'origine ?`, "Remplacer")) return;
    const parent = await resoudreDossier(racine, doc.item.segments.slice(0, -1));
    await parent.ecrireFichier(doc.nom,
      new File([octets], doc.nom, { type: MIME[doc.ext] ?? "" }),
      { ecraser: true });
    doc.octets = octets;
    marquerPropre();
    statut(`« ${doc.nom} » enregistré dans son dossier.`);
    return;
  }
  const choix = await dialogue({
    titre: "Enregistrer sous",
    corps: "<p>Destination : espace interne, dossier du Gestionnaire ou téléchargement. "
      + "Un conflit de nom sera annoncé, jamais écrasé en silence.</p>",
    champ: { libelle: "Nom du fichier", valeur: nomCible },
    boutons: [
      { action: "interne", libelle: "Espace interne" },
      { action: "dossier", libelle: "Dossier mémorisé" },
      { action: "telecharger", libelle: "Télécharger" },
      { action: "annuler", libelle: "Annuler" },
    ],
  });
  if (choix.action === "annuler") return;
  let nom = (choix.valeur || nomCible).trim();
  if (doc.type === "texte-riche") {
    // Le nom choisi décide du format réel des octets écrits : renommer
    // en .txt un document riche passe par le même avertissement, et une
    // extension étrangère au texte riche est refusée plutôt que de
    // produire un fichier au contenu mensonger.
    if (typeDocument(nom) !== "texte-riche") {
      statut(`« ${nom} » : extension non prise en charge pour ce document. `
        + "Choisissez .txt, .md, .html, .rtf, .docx ou .odt.");
      return;
    }
    const extNom = extensionDe(nom);
    if (extNom !== extCible) {
      const extChoisie = await choisirFormatSansPerte(extNom);
      if (extChoisie === null) return;
      nom = nomAvecExtension(nom, extChoisie);
      extCible = extChoisie;
      octets = await octetsPourExtension(extCible);
    }
  }
  if (choix.action === "telecharger") {
    exporterFichier(new File([octets], nom, { type: MIME[extCible] ?? "" }));
    adopterFormat(nom, extCible);
    marquerPropre();
    statut(`« ${nom} » téléchargé.`);
    return;
  }
  const destination = choix.action === "interne"
    ? await ouvrirEspaceInterne()
    : await relireDossierMemorise("gestionnaire-fichiers");
  if (!destination) {
    statut("Aucun dossier mémorisé. Choisis un dossier depuis la bibliothèque.");
    return;
  }
  if (choix.action === "dossier"
    && !await demanderAutorisation(destination.handle)) {
    statut("Autorisation refusée pour le dossier mémorisé.");
    return;
  }
  let ecraser = false;
  if (await destination.existe(nom)) {
    const conflit = await dialogue({
      titre: "Conflit de nom",
      corps: `<p>« ${echapper(nom)} » existe déjà à destination.</p>`,
      boutons: [
        { action: "suffixe", libelle: "Enregistrer avec un suffixe" },
        { action: "ecraser", libelle: "Écraser explicitement", danger: true },
        { action: "annuler", libelle: "Annuler" },
      ],
    });
    if (conflit.action === "annuler") return;
    ecraser = conflit.action === "ecraser";
    if (conflit.action === "suffixe") {
      const ext = extensionDe(nom);
      const base = ext ? nom.slice(0, -(ext.length + 1)) : nom;
      let n = 2;
      let candidat = `${base} (${n})${ext ? `.${ext}` : ""}`;
      while (await destination.existe(candidat)) {
        n += 1;
        candidat = `${base} (${n})${ext ? `.${ext}` : ""}`;
      }
      await destination.ecrireFichier(candidat,
        new File([octets], candidat, { type: MIME[ext] ?? "" }));
      adopterFormat(candidat, extCible);
      marquerPropre();
      statut(`« ${candidat} » enregistré sans écraser l'existant.`);
      return;
    }
  }
  await destination.ecrireFichier(nom,
    new File([octets], nom, { type: MIME[extCible] ?? "" }), { ecraser });
  adopterFormat(nom, extCible);
  marquerPropre();
  statut(`« ${nom} » enregistré.`);
}
$("doc-sauver").addEventListener("click", () => enregistrer().catch(signaler));
$("doc-enregistrer").addEventListener("click", () => enregistrer().catch(signaler));
$("doc-enregistrer-sous").addEventListener("click", () => enregistrer({ sous: true }).catch(signaler));
$("doc-exporter").addEventListener("click", async () => {
  try {
    if (!doc) { statut("Aucun document ouvert."); return; }
    let nom = doc.nom;
    let ext = doc.ext;
    if (doc.type === "texte-riche") {
      const extChoisie = await choisirFormatSansPerte(ext);
      if (extChoisie === null) return;
      ext = extChoisie;
      nom = nomAvecExtension(doc.nom, ext);
    }
    const octets = doc.type === "texte-riche"
      ? await octetsPourExtension(ext)
      : await octetsActuels();
    const fichier = new File([octets], nom, { type: MIME[ext] ?? "" });
    const choix = await dialogue({
      titre: "Exporter",
      boutons: [
        { action: "telecharger", libelle: "Télécharger" },
        { action: "partager", libelle: "Partager" },
        { action: "annuler", libelle: "Annuler" },
      ],
    });
    if (choix.action === "telecharger") exporterFichier(fichier);
    else if (choix.action === "partager") await partagerFichier(fichier);
  } catch (erreur) { signaler(erreur); }
});
$("doc-convertir").addEventListener("click", () => {
  if (!doc) { statut("Aucun document ouvert."); return; }
  lancerConversion(doc.item ?? { nom: doc.nom, segments: [doc.nom] });
});
$("doc-imprimer").addEventListener("click", () => {
  if (!doc) { statut("Aucun document ouvert."); return; }
  if (doc.type === "pdf" && doc.pdf.mode !== "continu") {
    doc.pdf.mode = "continu";
    afficherPdf().then(() => window.print?.()).catch(signaler);
  } else window.print?.();
});
$("doc-infos").addEventListener("click", () => infosDocument().catch(signaler));
async function infosDocument() {
  if (!doc) { statut("Aucun document ouvert."); return; }
  let lignes = `<dl><dt>Nom</dt><dd>${echapper(doc.nom)}</dd>`
    + `<dt>Type</dt><dd>${echapper(LIBELLES_TYPE[doc.type] ?? doc.type)}</dd>`
    + `<dt>Taille</dt><dd>${echapper(formaterTaille(doc.octets?.length ?? 0))}</dd></dl>`;
  let meta = null;
  if (doc.type === "pdf") {
    const { pdfLib } = await moteurPdf();
    meta = await Pdf.infosPdf(pdfLib, doc.octets, { motDePasse: doc.motDePasse });
    lignes += `<dl><dt>Pages</dt><dd>${meta.pages}</dd>`
      + `<dt>Titre</dt><dd>${echapper(meta.titre ?? "")}</dd>`
      + `<dt>Auteur</dt><dd>${echapper(meta.auteur ?? "")}</dd>`
      + `<dt>Sujet</dt><dd>${echapper(meta.sujet ?? "")}</dd>`
      + `<dt>Chiffré</dt><dd>${meta.chiffre ? "oui" : "non"}</dd></dl>`;
  }
  const boutons = [{ action: "fermer", libelle: "Fermer" }];
  if (doc.type === "pdf") boutons.unshift({ action: "meta", libelle: "Modifier titre et auteur" });
  const choix = await dialogue({ titre: "Informations", corps: lignes, boutons });
  if (choix.action === "meta") {
    const titre = await demanderTexte("Métadonnées PDF", "Titre", meta?.titre ?? "");
    if (titre === null) return;
    const auteur = await demanderTexte("Métadonnées PDF", "Auteur", meta?.auteur ?? "");
    if (auteur === null) return;
    const { pdfLib } = await moteurPdf();
    doc.octets = await Pdf.definirMetadonneesPdf(pdfLib, doc.octets,
      { titre, auteur, motDePasse: doc.motDePasse });
    marquerModifie();
    statut("Métadonnées modifiées, enregistre pour les conserver.");
  }
}

// ---------- Créer ----------

$("creer").addEventListener("click", async () => {
  try {
    const choix = await dialogue({
      titre: "Créer",
      corps: "<p>Modèles sobres, en local. Le document s'ouvre tout de suite, "
        + "à enregistrer où tu veux.</p>",
      boutons: [
        { action: "texte", libelle: "Document texte (DOCX)" },
        { action: "odt", libelle: "Document texte (ODT)" },
        { action: "tableur", libelle: "Tableur (XLSX)" },
        { action: "ods", libelle: "Tableur (ODS)" },
        { action: "presentation", libelle: "Présentation (PPTX)" },
        { action: "pdf-texte", libelle: "PDF depuis un texte" },
        { action: "pdf-images", libelle: "PDF depuis des images" },
        { action: "annuler", libelle: "Annuler" },
      ],
    });
    if (choix.action === "annuler") return;
    const libs = await moteurDonnees();
    if (choix.action === "texte" || choix.action === "odt") {
      const ext = choix.action === "texte" ? "docx" : "odt";
      const blocs = [
        { type: "h1", runs: [{ texte: "Sans titre" }] },
        { type: "p", runs: [{ texte: "Écris ici…" }] },
      ];
      const octets = ecrireTexteRiche(blocs, ext, libs.fflate, { titre: "Sans titre" });
      await ouvrirOctets(`Sans titre.${ext}`, octets, null);
    } else if (choix.action === "tableur" || choix.action === "ods") {
      const ext = choix.action === "tableur" ? "xlsx" : "ods";
      const modele = { feuilles: [{ nom: "Feuille1", cellules: {
        A1: { valeur: "Nom" }, B1: { valeur: "Valeur" },
        A2: { valeur: "Exemple" }, B2: { valeur: 42 },
      } }] };
      await ouvrirOctets(`Sans titre.${ext}`, ecrireTableur(modele, ext, libs.fflate), null);
    } else if (choix.action === "presentation") {
      const diapos = [{ titre: "Sans titre", paragraphes: ["Premier point"], images: [], notes: "" }];
      await ouvrirOctets("Sans titre.pptx", ecrirePresentation(diapos, "pptx", libs.fflate), null);
    } else if (choix.action === "pdf-texte") {
      const texte = await demanderTexte("PDF depuis un texte", "Texte", "Bonjour Pwavron");
      if (texte === null) return;
      const { pdfLib } = await moteurPdf();
      await ouvrirOctets("Document.pdf",
        await Pdf.creerPdfTexte(pdfLib, texte, { titre: "Document" }), null);
    } else if (choix.action === "pdf-images") {
      statut("Choisis des images PNG ou JPEG…");
      imagesPourPdf = true;
      $("entree-image").multiple = true;
      $("entree-image").click();
    }
  } catch (erreur) { signaler(erreur); }
});
let imagesPourPdf = false;
$("entree-image").addEventListener("change", async (e) => {
  const fichiers = [...(e.target.files ?? [])];
  e.target.value = "";
  try {
    if (!fichiers.length) return;
    if (imagesPourPdf) {
      imagesPourPdf = false;
      const { pdfLib } = await moteurPdf();
      const images = [];
      for (const fichier of fichiers) {
        images.push({
          octets: new Uint8Array(await fichier.arrayBuffer()),
          type: extensionDe(fichier.name) === "png" ? "png" : "jpg",
        });
      }
      await ouvrirOctets("Images.pdf", await Pdf.creerPdfImages(pdfLib, images), null);
      return;
    }
    if (signatureImageEnAttente && doc?.type === "pdf") {
      const { page, taille } = signatureImageEnAttente;
      signatureImageEnAttente = null;
      const fichier = fichiers[0];
      const octetsImage = new Uint8Array(await fichier.arrayBuffer());
      doc.pdf.annotations.push({
        page, type: "signature",
        x: taille.largeur * 0.55, y: taille.hauteur * 0.08,
        largeur: taille.largeur * 0.38, hauteur: taille.hauteur * 0.12,
        ...(extensionDe(fichier.name) === "png"
          ? { imagePng: octetsImage } : { imageJpeg: octetsImage }),
      });
      await appliquerAnnotationsPdf();
      statut("Signature image posée. Enregistre le document pour la conserver.");
      return;
    }
    if (doc?.type === "texte-riche") {
      const fichier = fichiers[0];
      const octets = new Uint8Array(await fichier.arrayBuffer());
      void octets;
      const lecteur = new FileReader();
      const dataUrl = await new Promise((resoudre, rejeter) => {
        lecteur.onload = () => resoudre(lecteur.result);
        lecteur.onerror = rejeter;
        lecteur.readAsDataURL(fichier);
      });
      insererHtmlRiche(`<p><img src="${dataUrl}" alt="${echapper(fichier.name)}"></p>`);
      marquerModifie();
    }
  } catch (erreur) { signaler(erreur); }
});

// ---------- Ouverture ----------

async function ouvrirDocument(item) {
  if (!await confirmerFermeture()) return;
  const fichier = await fichierDe(item);
  const octets = new Uint8Array(await fichier.arrayBuffer());
  await ouvrirOctets(item.nom, octets, item);
}
async function ouvrirOctets(nom, octets, item) {
  const ext = extensionDe(nom);
  const type = typeDocument(nom);
  if (!type) throw new Error(`Format non pris en charge par Documents : .${ext}`);
  doc = {
    item: item ?? { nom, segments: [nom], source: "import" },
    nom, ext, type, octets, modifie: false, motDePasse: undefined,
  };
  $("doc-titre").textContent = nom;
  marquerPropre();
  const cle = cleDocument(doc.item);
  recents = [cle, ...recents.filter((c) => c !== cle)].slice(0, 100);
  sauvegarder();
  montrerVue(type);
  if (type === "pdf") await ouvrirPdf();
  else if (type === "texte-riche") await ouvrirRiche();
  else if (type === "tableur") await ouvrirTableur();
  else if (type === "presentation") await ouvrirPresentation();
  else if (type === "epub") await ouvrirEpub();
  statut(`« ${nom} » ouvert.`);
}

// ---------- PDF ----------

async function ouvrirPdf(motDePasse = undefined) {
  const { pdfjs } = await moteurPdf();
  let docJs;
  try {
    docJs = await pdfjs.getDocument({
      data: doc.octets.slice(), password: motDePasse,
    }).promise;
  } catch (erreur) {
    if (erreur?.name === "PasswordException" || /password/i.test(erreur?.message ?? "")) {
      const saisie = await demanderTexte("PDF protégé",
        "Mot de passe du PDF (jamais stocké)", "", "password");
      if (saisie === null) throw new Error("Ouverture annulée : PDF protégé par mot de passe.");
      doc.motDePasse = saisie;
      return ouvrirPdf(saisie);
    }
    throw erreur;
  }
  const position = positions[cleDocument(doc.item)] ?? {};
  doc.pdf = {
    docJs, pdfjs,
    page: Math.min(Math.max(1, position.page ?? 1), docJs.numPages),
    mode: position.mode ?? "continu",
    zoom: bornerZoomPdf(position.zoom ?? 1),
    annotations: [],
    recherche: "",
    generation: 0, fileRendu: [], rendusActifs: 0,
    cacheRendus: new Map(), pagesJs: new Map(), ratioPage: null,
    observateur: null,
  };
  $("pdf-mode-libelle").textContent = doc.pdf.mode === "continu" ? "Continu" : "Page";
  await afficherPdf();
}
function sauverPositionPdf() {
  if (!doc?.pdf) return;
  positions[cleDocument(doc.item)] = {
    page: doc.pdf.page, mode: doc.pdf.mode, zoom: doc.pdf.zoom,
  };
  sauvegarder();
}
// Rendu PDF progressif (retour du 2027-01-01 : « document très long à
// s'afficher, zoom maximum, page blanche pendant le rechargement »).
// Causes prouvées dans l'ancien code : afficherPdf() vidait la zone
// (replaceChildren) avant de re-rendre, donc page blanche à chaque zoom ;
// le zoom était plafonné à 4 ; aucun cache, aucune annulation, les rendus
// dépassés continuaient ; la couche texte était attendue avant de rendre
// la main ; en continu, les pages voisines rendues en parallèle par
// l'observateur concurrençaient la page courante.
// Correctif : ancien rendu conservé et étiré pendant le re-rendu net en
// arrière-plan (échange du canvas seulement quand le nouveau est prêt),
// file de rendu priorisée (page courante d'abord, 2 rendus max), annulation
// des rendus dépassés, cache des pages rendues, couche texte après le
// canvas, zoom maximum 10 avec plafond mémoire de 16 Mpx par page.
const ZOOM_PDF_MIN = 0.25;
const ZOOM_PDF_MAX = 10;
const PLAFOND_PIXELS_PAGE = 16_000_000;

function bornerZoomPdf(zoom) {
  return Math.min(ZOOM_PDF_MAX, Math.max(ZOOM_PDF_MIN, zoom || 1));
}
function dimensionsPagePdf(pageJs, zoom) {
  const zone = $("pdf-pages-zone");
  const largeurCss = Math.min(zone.clientWidth || 390, 900) * zoom;
  const base = pageJs.getViewport({ scale: 1 });
  const echelle = Math.max(0.05, largeurCss / base.width);
  const viewport = pageJs.getViewport({ scale: echelle });
  const ratioEcran = Math.min(globalThis.devicePixelRatio || 1, 3);
  // Plafond mémoire honnête : au zoom maximum le facteur peut passer sous
  // 1 (l'ancien Math.max(1, ...) ignorait le plafond et allouait un canvas
  // géant), la page reste nette à l'écran sans exploser la mémoire.
  const plafond = Math.sqrt(PLAFOND_PIXELS_PAGE
    / Math.max(1, viewport.width * viewport.height));
  const facteur = Math.min(ratioEcran, plafond);
  const viewportRendu = pageJs.getViewport({ scale: echelle * facteur });
  return { viewport, viewportRendu, echelle, facteur };
}
function poserDimensionsPdf(conteneur, canvas, dims) {
  canvas.style.width = `${Math.round(dims.viewport.width)}px`;
  canvas.style.height = `${Math.round(dims.viewport.height)}px`;
  conteneur.style.width = `${Math.round(dims.viewport.width)}px`;
  conteneur.style.height = `${Math.round(dims.viewport.height)}px`;
  conteneur.dataset.echelleRendu = String(dims.echelle * dims.facteur);
  conteneur.dataset.largeurCss = String(Math.round(dims.viewport.width));
  conteneur.dataset.hauteurCss = String(Math.round(dims.viewport.height));
}
function echangerCanvasPdf(conteneur, nouveau) {
  const ancien = conteneur.children.find((e) => e.balise === "canvas"
    || e.tagName === "CANVAS");
  if (!ancien) { conteneur.prepend(nouveau); return; }
  if (typeof conteneur.replaceChild === "function") {
    conteneur.replaceChild(nouveau, ancien);
  } else {
    const index = conteneur.children.indexOf(ancien);
    nouveau.parent = conteneur;
    conteneur.children[index] = nouveau;
  }
  // L'ancien canvas part au cache des rendus (retour au zoom précédent
  // quasi immédiat), borné pour la mémoire.
  const cle = conteneur.dataset.cleRenduAncien;
  if (cle && ancien.width > 0) {
    doc.pdf.cacheRendus.set(cle, ancien);
    while (doc.pdf.cacheRendus.size > 6) {
      const [plusAncienne, toile] = doc.pdf.cacheRendus.entries().next().value;
      doc.pdf.cacheRendus.delete(plusAncienne);
      if (toile !== nouveau) { toile.width = 0; toile.height = 0; }
    }
  }
}
async function pageJsPdf(numero) {
  if (!doc.pdf.pagesJs.has(numero)) {
    doc.pdf.pagesJs.set(numero, await doc.pdf.docJs.getPage(numero));
  }
  return doc.pdf.pagesJs.get(numero);
}
// File de rendu : page courante prioritaire, deux rendus simultanés max,
// les demandes d'une génération dépassée sont abandonnées sans toucher
// au DOM (l'ancien rendu reste affiché, jamais de page blanche).
function demanderRenduPdf(conteneur, numero, { prioritaire = false } = {}) {
  const generation = doc.pdf.generation;
  const cle = `${numero}@${doc.pdf.zoom.toFixed(2)}`;
  if (conteneur.dataset.renduNet === cle) return Promise.resolve();
  const enCache = doc.pdf.cacheRendus.get(cle);
  if (enCache) {
    doc.pdf.cacheRendus.delete(cle);
    conteneur.dataset.cleRenduAncien = conteneur.dataset.renduNet ?? "";
    echangerCanvasPdf(conteneur, enCache);
    conteneur.dataset.renduNet = cle;
    const pageJs = doc.pdf.pagesJs.get(numero);
    if (pageJs) {
      const dims = dimensionsPagePdf(pageJs, doc.pdf.zoom);
      poserDimensionsPdf(conteneur, enCache, dims);
      void rendreTextePdf(conteneur, numero, pageJs, dims, generation);
    }
    return Promise.resolve();
  }
  return new Promise((resoudre) => {
    const tache = { conteneur, numero, generation, cle, resoudre };
    if (prioritaire) doc.pdf.fileRendu.unshift(tache);
    else doc.pdf.fileRendu.push(tache);
    pomperFileRenduPdf();
  });
}
function pomperFileRenduPdf() {
  while (doc?.pdf && doc.pdf.rendusActifs < 2 && doc.pdf.fileRendu.length) {
    const tache = doc.pdf.fileRendu.shift();
    if (tache.generation !== doc.pdf.generation) { tache.resoudre(); continue; }
    doc.pdf.rendusActifs++;
    rendrePagePdf(tache).catch(() => {}).finally(() => {
      if (doc?.pdf) doc.pdf.rendusActifs--;
      tache.resoudre();
      pomperFileRenduPdf();
    });
  }
}
async function rendrePagePdf({ conteneur, numero, generation, cle }) {
  const pageJs = await pageJsPdf(numero);
  if (generation !== doc.pdf.generation) return;
  const dims = dimensionsPagePdf(pageJs, doc.pdf.zoom);
  doc.pdf.ratioPage = dims.viewport.height / dims.viewport.width;
  const nouveau = document.createElement("canvas");
  nouveau.width = Math.round(dims.viewportRendu.width);
  nouveau.height = Math.round(dims.viewportRendu.height);
  const contexte = nouveau.getContext?.("2d");
  if (contexte) {
    const tacheRendu = pageJs.render(
      { canvasContext: contexte, viewport: dims.viewportRendu });
    conteneur._tacheRendu = tacheRendu;
    try {
      await tacheRendu.promise;
    } catch (erreur) {
      if (erreur?.name === "RenderingCancelledException") return;
      throw erreur;
    } finally {
      if (conteneur._tacheRendu === tacheRendu) conteneur._tacheRendu = null;
    }
  }
  if (generation !== doc.pdf.generation) return; // dépassé : on ne touche pas
  conteneur.dataset.cleRenduAncien = conteneur.dataset.renduNet ?? "";
  echangerCanvasPdf(conteneur, nouveau);
  poserDimensionsPdf(conteneur, nouveau, dims);
  conteneur.dataset.renduNet = cle;
  conteneur.dataset.rendu = "1";
  // Couche texte après le canvas, sans bloquer l'affichage de la page.
  void rendreTextePdf(conteneur, numero, pageJs, dims, generation);
}
async function rendreTextePdf(conteneur, numero, pageJs, dims, generation) {
  try {
    const couche = conteneur.children.find((e) =>
      e.classList?.contains("couche-texte"));
    const coucheRecherche = conteneur.children.find((e) =>
      e.classList?.contains("couche-recherche"));
    if (!couche) return;
    // Déjà rendue pour cette page : les positions sont en % de la page,
    // seul le facteur d'échelle change au zoom (voir zoomerPdf). On ne
    // reconstruit que pour la recherche ou la première fois.
    const deja = conteneur.dataset.texteRendu === String(numero);
    if (deja && !doc.pdf.recherche) {
      couche.style.setProperty("--total-scale-factor", String(dims.echelle));
      return;
    }
    const contenu = await pageJs.getTextContent();
    if (generation !== doc.pdf.generation) return;
    couche.replaceChildren();
    couche.style.setProperty("--total-scale-factor", String(dims.echelle));
    couche.style.setProperty("--scale-round-x", "1px");
    couche.style.setProperty("--scale-round-y", "1px");
    const coucheTexte = new doc.pdf.pdfjs.TextLayer({
      textContentSource: contenu, container: couche, viewport: dims.viewport,
    });
    await coucheTexte.render();
    if (generation !== doc.pdf.generation) return;
    const finContenu = document.createElement("div");
    finContenu.className = "endOfContent";
    couche.append(finContenu);
    conteneur.dataset.texteRendu = String(numero);
    if (!conteneur.dataset.texteBranche) {
      conteneur.dataset.texteBranche = "1";
      couche.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          couche.classList.add("selecting");
        }
      });
    }
    if (coucheRecherche) {
      coucheRecherche.replaceChildren();
      coucheRecherche.style.transform = "";
      if (doc.pdf.recherche) {
        const rectPage = conteneur.getBoundingClientRect?.();
        coucheTexte.textDivs.forEach((span, index) => {
          const texte = coucheTexte.textContentItemsStr[index] ?? "";
          const debut = texte.toLocaleLowerCase("fr")
            .indexOf(doc.pdf.recherche);
          if (debut < 0) return;
          const poser = (gauche, haut, largeur, hauteur) => {
            const marque = document.createElement("div");
            marque.className = "surlignage-recherche";
            marque.style.left = `${gauche}px`;
            marque.style.top = `${haut}px`;
            marque.style.width = `${Math.max(4, largeur)}px`;
            marque.style.height = `${hauteur}px`;
            coucheRecherche.append(marque);
          };
          const noeud = span.firstChild;
          if (noeud && rectPage && typeof document.createRange === "function") {
            const plage = document.createRange();
            plage.setStart(noeud, debut);
            plage.setEnd(noeud, debut + doc.pdf.recherche.length);
            for (const rect of plage.getClientRects()) {
              poser(rect.left - rectPage.left, rect.top - rectPage.top,
                rect.width, rect.height);
            }
          } else {
            const item = contenu.items.filter((i) => i.str !== undefined)[index];
            if (!item?.str) return;
            const [x, y] = dims.viewport.convertToViewportPoint(
              item.transform[4], item.transform[5]);
            const taille = Math.hypot(item.transform[2], item.transform[3])
              * dims.echelle;
            poser(x, y - taille * 0.85,
              Math.max(10, item.width * dims.echelle), taille);
          }
        });
      }
    }
  } catch { /* couche texte en échec : la page reste lisible */ }
}
function observerPagesPdf() {
  if (typeof IntersectionObserver === "undefined") return;
  doc.pdf.observateur?.disconnect();
  const zone = $("pdf-pages-zone");
  doc.pdf.observateur = new IntersectionObserver((entrees) => {
    for (const entree of entrees) {
      if (!entree.isIntersecting) continue;
      const conteneur = entree.target;
      const numero = Number(conteneur.dataset.page);
      const cle = `${numero}@${doc.pdf.zoom.toFixed(2)}`;
      if (conteneur.dataset.renduNet !== cle) {
        demanderRenduPdf(conteneur, numero).catch(signaler);
      }
    }
  }, { root: zone, rootMargin: "800px" });
  for (const conteneur of zone.children) doc.pdf.observateur.observe(conteneur);
}
async function afficherPdf() {
  const zone = $("pdf-pages-zone");
  const { docJs, page, mode, zoom } = doc.pdf;
  doc.pdf.generation++;
  doc.pdf.fileRendu = [];
  for (const conteneur of zone.children) conteneur._tacheRendu?.cancel?.();
  zone.replaceChildren();
  $ ("pdf-compteur").textContent = `${page} / ${docJs.numPages}`;
  const pages = mode === "continu"
    ? Array.from({ length: docJs.numPages }, (_, i) => i + 1)
    : [page];
  // Emplacements à la bonne taille dès le départ (ratio connu ou A4) :
  // pas de saut de mise en page, défilement stable pendant les rendus.
  const largeurCss = Math.min(zone.clientWidth || 390, 900) * zoom;
  const ratio = doc.pdf.ratioPage ?? Math.SQRT2;
  let conteneurCourant = null;
  for (const numero of pages) {
    const conteneur = document.createElement("div");
    conteneur.className = "pdf-page";
    conteneur.dataset.page = String(numero);
    conteneur.style.width = `${Math.round(largeurCss)}px`;
    conteneur.style.height = `${Math.round(largeurCss * ratio)}px`;
    conteneur.dataset.largeurCss = String(Math.round(largeurCss));
    const canvas = document.createElement("canvas");
    canvas.style.width = `${Math.round(largeurCss)}px`;
    canvas.style.height = `${Math.round(largeurCss * ratio)}px`;
    const coucheRecherche = document.createElement("div");
    coucheRecherche.className = "couche-recherche";
    coucheRecherche.setAttribute("aria-hidden", "true");
    const couche = document.createElement("div");
    couche.className = "couche-texte";
    conteneur.append(canvas, coucheRecherche, couche);
    zone.append(conteneur);
    if (numero === page) conteneurCourant = conteneur;
  }
  observerPagesPdf();
  // Première page d'abord, prioritaire ; les suivantes paresseuses à
  // l'approche. On n'attend que le canvas de la page courante.
  if (conteneurCourant) {
    await demanderRenduPdf(conteneurCourant, page, { prioritaire: true });
  }
  if (mode !== "continu" || typeof IntersectionObserver === "undefined") {
    for (const conteneur of zone.children) {
      const numero = Number(conteneur.dataset.page);
      if (numero !== page) demanderRenduPdf(conteneur, numero).catch(signaler);
    }
  }
  sauverPositionPdf();
}
$("pdf-precedente").addEventListener("click", async () => {
  if (!doc?.pdf) return;
  doc.pdf.page = Math.max(1, doc.pdf.page - 1);
  if (doc.pdf.mode !== "continu") await afficherPdf();
  else {
    $("pdf-compteur").textContent = `${doc.pdf.page} / ${doc.pdf.docJs.numPages}`;
    document.querySelector(`[data-page="${doc.pdf.page}"]`)?.scrollIntoView?.();
    sauverPositionPdf();
  }
});
$("pdf-suivante").addEventListener("click", async () => {
  if (!doc?.pdf) return;
  doc.pdf.page = Math.min(doc.pdf.docJs.numPages, doc.pdf.page + 1);
  if (doc.pdf.mode !== "continu") await afficherPdf();
  else {
    $("pdf-compteur").textContent = `${doc.pdf.page} / ${doc.pdf.docJs.numPages}`;
    document.querySelector(`[data-page="${doc.pdf.page}"]`)?.scrollIntoView?.();
    sauverPositionPdf();
  }
});
$("pdf-mode").addEventListener("click", async () => {
  if (!doc?.pdf) return;
  doc.pdf.mode = doc.pdf.mode === "continu" ? "page" : "continu";
  $("pdf-mode-libelle").textContent = doc.pdf.mode === "continu" ? "Continu" : "Page";
  await afficherPdf();
});
// Gestes PDF : pincé deux doigts, double toucher, déplacement au doigt.
// La zone déclare touch-action: pan-x pan-y (styles.css) : un doigt fait
// défiler nativement, le pincé n'est plus volé par le navigateur et arrive
// en événements pointeur. Cause du retour « pas de geste de zoom » :
// touch-action absent valait auto, le navigateur prenait le pincé et
// envoyait pointercancel avant tout ajustement.
async function zoomerPdf(nouveauZoom, centreX = null, centreY = null) {
  if (!doc?.pdf) return;
  const zone = $("pdf-pages-zone");
  const ancien = doc.pdf.zoom;
  doc.pdf.zoom = bornerZoomPdf(nouveauZoom);
  if (doc.pdf.zoom === ancien) return;
  const rapport = doc.pdf.zoom / ancien;
  const rect = zone.getBoundingClientRect?.() ?? { left: 0, top: 0 };
  const x = centreX === null ? (zone.clientWidth || 390) / 2 : centreX - rect.left;
  const y = centreY === null ? 200 : centreY - rect.top;
  const cibleX = (zone.scrollLeft + x) * rapport - x;
  const cibleY = (zone.scrollTop + y) * rapport - y;
  // Jamais de page blanche : l'ancien rendu reste affiché, étiré
  // proprement à la nouvelle taille, pendant que le rendu net se fait
  // en arrière-plan et échange le canvas quand il est prêt. Les rendus
  // de l'ancien zoom sont annulés.
  doc.pdf.generation++;
  doc.pdf.fileRendu = [];
  for (const conteneur of zone.children) {
    conteneur._tacheRendu?.cancel?.();
    const largeur = Number(conteneur.dataset.largeurCss || 0) * rapport;
    const hauteur = Number(conteneur.dataset.hauteurCss
      || (Number(conteneur.dataset.largeurCss || 0)
        * (doc.pdf.ratioPage ?? Math.SQRT2))) * rapport;
    if (largeur > 0) {
      conteneur.style.width = `${Math.round(largeur)}px`;
      conteneur.style.height = `${Math.round(hauteur)}px`;
      conteneur.dataset.largeurCss = String(Math.round(largeur));
      conteneur.dataset.hauteurCss = String(Math.round(hauteur));
      const canvas = conteneur.children.find((e) => e.balise === "canvas"
        || e.tagName === "CANVAS");
      if (canvas) {
        canvas.style.width = `${Math.round(largeur)}px`;
        canvas.style.height = `${Math.round(hauteur)}px`;
      }
      // Couche texte en % : elle suit l'étirement, seul le facteur change.
      const couche = conteneur.children.find((e) =>
        e.classList?.contains("couche-texte"));
      const facteurTexte = Number(
        couche?.style.getPropertyValue?.("--total-scale-factor"));
      if (couche && facteurTexte > 0) {
        couche.style.setProperty("--total-scale-factor",
          String(facteurTexte * rapport));
      }
      const coucheRecherche = conteneur.children.find((e) =>
        e.classList?.contains("couche-recherche"));
      if (coucheRecherche?.children.length) {
        coucheRecherche.style.transformOrigin = "0 0";
        coucheRecherche.style.transform = `scale(${rapport})`;
      }
    }
  }
  zone.scrollLeft = Math.max(0, cibleX);
  zone.scrollTop = Math.max(0, cibleY);
  sauverPositionPdf();
  // Re-rendu net : page courante d'abord, voisines ensuite, le reste
  // paresseux à l'approche via l'observateur.
  observerPagesPdf();
  const conteneurs = [...zone.children];
  const courant = conteneurs.find((c) =>
    Number(c.dataset.page) === doc.pdf.page) ?? conteneurs[0];
  const voisines = conteneurs.filter((c) => c !== courant
    && Math.abs(Number(c.dataset.page) - doc.pdf.page) <= 1);
  for (const conteneur of voisines) {
    demanderRenduPdf(conteneur, Number(conteneur.dataset.page))
      .catch(signaler);
  }
  if (courant) {
    await demanderRenduPdf(courant, Number(courant.dataset.page),
      { prioritaire: true });
  }
}
{
  const pointeurs = new Map();
  let distanceDepart = 0;
  let zoomDepart = 1;
  let centreDepart = null;
  let dernierToucher = null;
  const zone = $("pdf-pages-zone");
  zone.addEventListener("pointerdown", (e) => {
    pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      distanceDepart = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomDepart = doc?.pdf?.zoom ?? 1;
      centreDepart = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      dernierToucher = null;
    }
  });
  zone.addEventListener("pointermove", (e) => {
    if (!pointeurs.has(e.pointerId) || !doc?.pdf) return;
    pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointeurs.size === 2 && distanceDepart > 0) {
      const [a, b] = [...pointeurs.values()];
      const distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const apercu = bornerZoomPdf(zoomDepart * distance / distanceDepart);
      // Aperçu fluide pendant le pincé, re-rendu net au relâchement.
      zone.style.transformOrigin = centreDepart
        ? `${centreDepart[0]}px ${centreDepart[1]}px` : "50% 0";
      zone.style.transform = `scale(${apercu / zoomDepart})`;
      zone.dataset.zoomApercu = String(apercu);
    }
  });
  const relacher = (e) => {
    const pincement = pointeurs.size === 2;
    pointeurs.delete(e.pointerId);
    if (pincement && doc?.pdf) {
      const cible = Number(zone.dataset.zoomApercu) || doc.pdf.zoom;
      zone.style.transform = "";
      delete zone.dataset.zoomApercu;
      distanceDepart = 0;
      zoomerPdf(cible, centreDepart?.[0], centreDepart?.[1]).catch(signaler);
      return;
    }
    // Double toucher : zoom avant centré sur le doigt, puis retour.
    if (e.type === "pointerup" && doc?.pdf && pointeurs.size === 0) {
      const maintenant = Date.now();
      if (dernierToucher && maintenant - dernierToucher.temps < 350
        && Math.hypot(e.clientX - dernierToucher.x, e.clientY - dernierToucher.y) < 48) {
        dernierToucher = null;
        zoomerPdf(doc.pdf.zoom > 1.15 ? 1 : 2.5, e.clientX, e.clientY).catch(signaler);
      } else {
        dernierToucher = { temps: maintenant, x: e.clientX, y: e.clientY };
      }
    }
  };
  zone.addEventListener("pointerup", relacher);
  zone.addEventListener("pointercancel", relacher);
  // Fin de sélection souris : la couche repasse en mode normal.
  const finirSelection = () => {
    for (const couche of zone.querySelectorAll(".couche-texte.selecting")) {
      couche.classList.remove("selecting");
    }
  };
  zone.addEventListener("pointerup", finirSelection);
  zone.addEventListener("pointercancel", finirSelection);
  // Copie depuis la couche texte PDF : les items PDF d'une même ligne
  // (mot en gras, changement de police) sont des spans séparés sans
  // espace entre eux, et les fins de ligne sont des <br>. On reconstruit
  // le texte copié dans l'ordre du document, avec un espace quand deux
  // fragments d'une même ligne sont séparés visuellement et un retour de
  // ligne quand la sélection change de ligne. En cas de doute, la copie
  // native du navigateur reste intacte.
  zone.addEventListener("copy", (e) => {
    try {
      const selection = globalThis.getSelection?.();
      if (!selection || selection.isCollapsed || !e.clipboardData) return;
      const plage = selection.getRangeAt(0);
      const couches = [...zone.querySelectorAll(".couche-texte")];
      if (!couches.some((couche) => plage.intersectsNode(couche))) return;
      const fragments = [];
      const racine = plage.commonAncestorContainer;
      const noeuds = racine.nodeType === Node.TEXT_NODE ? [racine] : null;
      const marcheur = noeuds ? null : document.createTreeWalker(
        racine, NodeFilter.SHOW_TEXT);
      for (let noeud = noeuds ? noeuds[0] : marcheur.nextNode(); noeud;
        noeud = noeuds ? null : marcheur.nextNode()) {
        if (!plage.intersectsNode(noeud)) continue;
        const debut = noeud === plage.startContainer ? plage.startOffset : 0;
        const fin = noeud === plage.endContainer
          ? plage.endOffset : noeud.length;
        if (fin <= debut) continue;
        const sousPlage = document.createRange();
        sousPlage.setStart(noeud, debut);
        sousPlage.setEnd(noeud, fin);
        const rect = sousPlage.getBoundingClientRect();
        fragments.push({
          texte: noeud.data.slice(debut, fin),
          gauche: rect.left, droite: rect.right,
          haut: rect.top, hauteur: rect.height,
        });
      }
      const texte = texteDepuisFragmentsPdf(fragments);
      if (!texte) return;
      e.clipboardData.setData("text/plain", texte);
      e.preventDefault();
    } catch { /* copie native inchangée */ }
  });
}
// « Copier tout le texte » (retour de Miai du 2027-01-02 : le
// « tout sélectionner » système ne prenait que la partie visible).
// Le PDF ne rend que les pages affichées et l'EPUB qu'un chapitre à la
// fois : la sélection système ne peut pas dépasser ce qui est dans le
// DOM. L'extraction ci-dessous lit le texte de toutes les pages ou
// chapitres, dans l'ordre, sans rendre les pages en canvas. Un second
// appui pendant l'extraction PDF l'annule.
let extractionPdfEnCours = null;
async function texteToutPdf() {
  const total = doc.pdf.docJs.numPages;
  const extraction = { annulee: false };
  extractionPdfEnCours = extraction;
  const pages = [];
  try {
    for (let numero = 1; numero <= total; numero++) {
      if (extraction.annulee) return null;
      const pageJs = await doc.pdf.docJs.getPage(numero);
      const contenu = await pageJs.getTextContent();
      pages.push(texteDepuisItemsPdf(contenu.items));
      if (numero === total || numero % 10 === 0) {
        statut(`Extraction du texte : page ${numero} / ${total}… `
          + "Touche encore « Tout copier » pour annuler.");
      }
      // Respiration régulière : l'interface reste vivante sur un gros PDF.
      if (numero % 20 === 0) {
        await new Promise((resoudre) => setTimeout(resoudre, 0));
      }
    }
  } finally {
    if (extractionPdfEnCours === extraction) extractionPdfEnCours = null;
  }
  return pages.filter((page) => page).join("\n\n");
}
function texteToutDocument() {
  if (!doc) return "";
  if (doc.type === "texte-riche") {
    return texteBlocs(htmlVersBlocs($("riche-zone").innerHTML));
  }
  if (doc.type === "epub") {
    return doc.epub.livre.chapitres
      .map((chapitre) => (chapitre.texte ?? "").trim())
      .filter(Boolean).join("\n\n");
  }
  if (doc.type === "presentation") {
    return doc.presentation.diapos.map((diapo) => [
      diapo.titre, ...(diapo.paragraphes ?? []),
      diapo.notes ? `Notes : ${diapo.notes}` : "",
    ].filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
  }
  if (doc.type === "tableur") {
    return doc.tableur.modele.feuilles.map((feuille) => {
      const refs = Object.keys(feuille.cellules ?? {});
      let maxLigne = 0; let maxColonne = 0;
      const colonneDe = (lettres) => [...lettres]
        .reduce((n, lettre) => n * 26 + (lettre.charCodeAt(0) - 64), 0);
      const nomColonne = (n) => {
        let nom = "";
        while (n > 0) {
          n -= 1;
          nom = String.fromCharCode(65 + (n % 26)) + nom;
          n = Math.floor(n / 26);
        }
        return nom;
      };
      for (const ref of refs) {
        const m = ref.match(/^([A-Z]+)(\d+)$/);
        if (!m) continue;
        maxLigne = Math.max(maxLigne, Number(m[2]));
        maxColonne = Math.max(maxColonne, colonneDe(m[1]));
      }
      const lignes = [];
      for (let ligne = 1; ligne <= maxLigne; ligne++) {
        const valeurs = [];
        for (let c = 1; c <= maxColonne; c++) {
          valeurs.push(String(
            feuille.cellules[`${nomColonne(c)}${ligne}`]?.valeur ?? ""));
        }
        lignes.push(valeurs.join("\t").replace(/\t+$/, ""));
      }
      return [feuille.nom, ...lignes].join("\n");
    }).join("\n\n");
  }
  return "";
}
async function copierToutDocument() {
  if (!doc) { statut("Aucun document ouvert."); return; }
  if (doc.type === "pdf" && extractionPdfEnCours) {
    extractionPdfEnCours.annulee = true;
    statut("Extraction du texte annulée, rien n'a été copié.");
    return;
  }
  try {
    const texte = doc.type === "pdf"
      ? await texteToutPdf() : texteToutDocument();
    if (texte === null) return; // annulée, déjà dit
    if (!texte.trim()) {
      statut(doc.type === "pdf"
        ? "Aucun texte extractible dans ce PDF (pages scannées ?). "
          + "La reconnaissance de texte n'est pas encore là."
        : "Aucun texte à copier dans ce document.");
      return;
    }
    const ok = await copierTextePressePapiers(texte);
    const lignes = compterLignes(texte);
    statut(ok
      ? `Tout le texte copié : ${lignes} ligne(s)`
        + (doc.type === "pdf"
          ? `, ${doc.pdf.docJs.numPages} page(s), de la première à la dernière.`
          : doc.type === "epub"
            ? `, ${doc.epub.livre.chapitres.length} chapitre(s).`
            : ".")
      : "Copie refusée par le navigateur : sélectionne le texte à la main puis Copier.");
  } catch (erreur) { signaler(erreur); }
}
$("pdf-copier-tout").addEventListener("click", copierToutDocument);
$("doc-copier-tout").addEventListener("click", copierToutDocument);
$("riche-copier-tout").addEventListener("click", copierToutDocument);
$("epub-copier-tout").addEventListener("click", copierToutDocument);
$("riche-tout-selectionner").addEventListener("click", () => {
  const zone = $("riche-zone");
  zone.focus?.();
  const selection = globalThis.getSelection?.();
  if (selection && typeof document.createRange === "function") {
    const plage = document.createRange();
    plage.selectNodeContents(zone);
    selection.removeAllRanges();
    selection.addRange(plage);
  }
  const lignes = compterLignes(texteToutDocument());
  statut(`Tout le document sélectionné : ${lignes} ligne(s).`);
});
// Pincé texte pour EPUB, présentation, tableur et texte riche : même
// principe, la taille de texte suit les doigts, bornée et lisible.
function attacherPinceTexte(idZone, lire, ecrire, min, max) {
  const zone = $(idZone);
  const pointeurs = new Map();
  let distanceDepart = 0;
  let valeurDepart = 1;
  zone.addEventListener("pointerdown", (e) => {
    pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      distanceDepart = Math.hypot(a[0] - b[0], a[1] - b[1]);
      valeurDepart = lire() ?? 1;
    }
  });
  zone.addEventListener("pointermove", (e) => {
    if (!pointeurs.has(e.pointerId)) return;
    pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointeurs.size === 2 && distanceDepart > 0) {
      const [a, b] = [...pointeurs.values()];
      const distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
      ecrire(Math.min(max, Math.max(min, valeurDepart * distance / distanceDepart)));
    }
  });
  const relacher = (e) => { pointeurs.delete(e.pointerId); };
  zone.addEventListener("pointerup", relacher);
  zone.addEventListener("pointercancel", relacher);
}
attacherPinceTexte("epub-zone",
  () => doc?.epub?.zoom,
  (v) => { if (doc?.epub) { doc.epub.zoom = v; afficherChapitre(true); } },
  0.8, 1.8);
attacherPinceTexte("pres-zone",
  () => doc?.presentation?.zoom ?? 1,
  (v) => { if (doc?.presentation) { doc.presentation.zoom = v; $("pres-zone").style.fontSize = `${v}rem`; } },
  0.7, 2);
attacherPinceTexte("vue-tableur",
  () => doc?.tableur?.zoom ?? 1,
  (v) => { if (doc?.tableur) { doc.tableur.zoom = v; $("tableur-table").style.fontSize = `${v}rem`; } },
  0.7, 2);
attacherPinceTexte("riche-zone",
  () => doc?.riche?.zoom ?? 1,
  (v) => { if (doc?.riche) { doc.riche.zoom = v; $("riche-zone").style.fontSize = `${v}rem`; } },
  0.8, 2);

async function appliquerAnnotationsPdf() {
  if (!doc?.pdf?.annotations.length) return;
  const { pdfLib } = await moteurPdf();
  doc.octets = await Pdf.annoterPdf(pdfLib, doc.octets, doc.pdf.annotations,
    { motDePasse: doc.motDePasse });
  doc.pdf.annotations = [];
  marquerModifie();
  await ouvrirPdf(doc.motDePasse);
}
$("pdf-annoter").addEventListener("click", async () => {
  try {
    if (!doc?.pdf) return;
    const page = doc.pdf.page - 1;
    const choix = await dialogue({
      titre: `Annoter la page ${doc.pdf.page}`,
      corps: "<p>Les annotations sont dessinées dans le PDF à l'enregistrement "
        + "de l'annotation, puis le document modifié reste à enregistrer.</p>",
      boutons: [
        { action: "surlignage", libelle: "Surligner une zone" },
        { action: "note", libelle: "Note" },
        { action: "texte", libelle: "Texte" },
        { action: "dessin", libelle: "Dessiner" },
        { action: "signature", libelle: "Signature dessinée" },
        { action: "signature-image", libelle: "Signature depuis une image" },
        { action: "annuler", libelle: "Annuler" },
      ],
    });
    if (choix.action === "annuler") return;
    const { pdfLib } = await moteurPdf();
    const infos = await Pdf.infosPdf(pdfLib, doc.octets, { motDePasse: doc.motDePasse });
    const taille = infos.taillesPages[page] ?? { largeur: 595, hauteur: 842 };
    if (choix.action === "surlignage") {
      doc.pdf.annotations.push({
        page, type: "surlignage",
        x: taille.largeur * 0.1, y: taille.hauteur * 0.55,
        largeur: taille.largeur * 0.8, hauteur: taille.hauteur * 0.06,
        couleur: [1, 0.85, 0.25], opacite: 0.45,
      });
    } else if (choix.action === "note" || choix.action === "texte") {
      const texte = await demanderTexte(
        choix.action === "note" ? "Note" : "Texte sur la page", "Texte", "");
      if (texte === null || !texte.trim()) return;
      doc.pdf.annotations.push({
        page, type: choix.action, texte,
        x: taille.largeur * 0.1, y: taille.hauteur * 0.82,
        largeur: taille.largeur * 0.8, hauteur: 40, couleur: [0.12, 0.1, 0.35],
      });
    } else if (choix.action === "dessin" || choix.action === "signature") {
      const resultat = await dialogue({
        titre: choix.action === "signature" ? "Signature" : "Dessin",
        corps: "<p>Dessine au doigt ou à la souris dans le cadre.</p>",
        canvas: true,
        boutons: [
          { action: "annuler", libelle: "Annuler" },
          { action: "ok", libelle: "Poser sur la page" },
        ],
      });
      if (resultat.action !== "ok" || !resultat.dessin?.length) return;
      const zone = choix.action === "signature"
        ? { x: taille.largeur * 0.55, y: taille.hauteur * 0.08, largeur: taille.largeur * 0.38, hauteur: taille.hauteur * 0.12 }
        : { x: taille.largeur * 0.08, y: taille.hauteur * 0.25, largeur: taille.largeur * 0.84, hauteur: taille.hauteur * 0.5 };
      for (const trait of resultat.dessin) {
        if (trait.length < 2) continue;
        const points = trait.map(([px, py]) => [
          zone.x + px * zone.largeur,
          zone.y + (1 - py) * zone.hauteur,
        ]);
        doc.pdf.annotations.push({
          page, type: choix.action, points, couleur: [0.1, 0.1, 0.4],
          ...zone,
        });
      }
    } else if (choix.action === "signature-image") {
      statut("Choisis une image de signature PNG ou JPEG…");
      signatureImageEnAttente = { page, taille };
      $("entree-image").multiple = false;
      $("entree-image").click();
      return;
    }
    await appliquerAnnotationsPdf();
    statut("Annotation posée. Enregistre le document pour la conserver dans le fichier.");
  } catch (erreur) { signaler(erreur); }
});
let signatureImageEnAttente = null;

$("pdf-pages").addEventListener("click", async () => {
  try {
    if (!doc?.pdf) return;
    const page = doc.pdf.page;
    const total = doc.pdf.docJs.numPages;
    const choix = await dialogue({
      titre: `Pages (${total})`,
      corps: `<p>Page courante : ${page}.</p>`,
      boutons: [
        { action: "rotation", libelle: "Pivoter la page de 90°" },
        { action: "monter", libelle: "Monter la page" },
        { action: "descendre", libelle: "Descendre la page" },
        { action: "extraire", libelle: "Extraire la page en PDF" },
        { action: "supprimer", libelle: "Supprimer la page", danger: true },
        { action: "annuler", libelle: "Annuler" },
      ],
    });
    if (choix.action === "annuler") return;
    const { pdfLib } = await moteurPdf();
    const index = page - 1;
    if (choix.action === "extraire") {
      const extrait = await Pdf.extrairePagesPdf(pdfLib, doc.octets, [index],
        { motDePasse: doc.motDePasse });
      exporterFichier(new File([extrait],
        `${doc.nom.replace(/\.pdf$/i, "")}-page-${page}.pdf`, { type: MIME.pdf }));
      statut(`Page ${page} extraite et téléchargée.`);
      return;
    }
    if (choix.action === "supprimer") {
      if (total <= 1) { statut("Impossible de supprimer l'unique page."); return; }
      if (!await confirmer("Supprimer la page",
        `Supprimer la page ${page} du document ?`, "Supprimer")) return;
      doc.octets = await Pdf.organiserPdf(pdfLib, doc.octets,
        { supprimer: [index] }, { motDePasse: doc.motDePasse });
    } else if (choix.action === "rotation") {
      doc.octets = await Pdf.organiserPdf(pdfLib, doc.octets,
        { rotations: { [index]: 90 } }, { motDePasse: doc.motDePasse });
    } else {
      const ordre = Array.from({ length: total }, (_, i) => i);
      const cible = choix.action === "monter" ? index - 1 : index + 1;
      if (cible < 0 || cible >= total) { statut("La page est déjà au bord."); return; }
      [ordre[index], ordre[cible]] = [ordre[cible], ordre[index]];
      doc.octets = await Pdf.organiserPdf(pdfLib, doc.octets,
        { ordre }, { motDePasse: doc.motDePasse });
      doc.pdf.page = cible + 1;
    }
    marquerModifie();
    await ouvrirPdf(doc.motDePasse);
    statut("Pages réorganisées. Enregistre pour conserver.");
  } catch (erreur) { signaler(erreur); }
});

$("pdf-formulaire").addEventListener("click", async () => {
  try {
    if (!doc?.pdf) return;
    const { pdfLib } = await moteurPdf();
    const champs = await Pdf.formulairesPdf(pdfLib, doc.octets,
      { motDePasse: doc.motDePasse });
    if (!champs.length) {
      statut("Aucun champ de formulaire exposé dans ce PDF.");
      return;
    }
    const corps = champs.map((champ, i) => {
      if (champ.type === "case") {
        return `<label class="champ-formulaire"><span>${echapper(champ.nom)}</span>`
          + `<input type="checkbox" data-champ="${i}" ${champ.valeur ? "checked" : ""}></label>`;
      }
      if (champ.type === "choix" || champ.type === "radio") {
        const options = (champ.options ?? []).map((option) =>
          `<option ${option === champ.valeur ? "selected" : ""}>${echapper(option)}</option>`).join("");
        return `<label class="champ-formulaire"><span>${echapper(champ.nom)}</span>`
          + `<select data-champ="${i}">${options}</select></label>`;
      }
      return `<label class="champ-formulaire"><span>${echapper(champ.nom)}</span>`
        + `<input type="text" data-champ="${i}" value="${echapper(champ.valeur ?? "")}"></label>`;
    }).join("");
    const choix = await dialogue({
      titre: "Formulaire",
      corps,
      boutons: [
        { action: "annuler", libelle: "Annuler" },
        { action: "remplir", libelle: "Remplir" },
        { action: "aplatir", libelle: "Remplir et aplatir" },
      ],
    });
    if (choix.action === "annuler") return;
    const valeurs = {};
    for (const element of document.querySelectorAll("[data-champ]")) {
      const champ = champs[Number(element.dataset.champ)];
      if (!champ) continue;
      valeurs[champ.nom] = element.type === "checkbox"
        ? Boolean(element.checked) : element.value;
    }
    doc.octets = await Pdf.remplirFormulairePdf(pdfLib, doc.octets, valeurs,
      { aplatir: choix.action === "aplatir", motDePasse: doc.motDePasse });
    marquerModifie();
    await ouvrirPdf(doc.motDePasse);
    statut(choix.action === "aplatir"
      ? "Formulaire rempli et aplati. Enregistre pour conserver."
      : "Formulaire rempli. Enregistre pour conserver.");
  } catch (erreur) { signaler(erreur); }
});

$("pdf-outils").addEventListener("click", async () => {
  try {
    if (!doc?.pdf) return;
    const choix = await dialogue({
      titre: "Outils PDF",
      boutons: [
        { action: "fusionner", libelle: "Fusionner avec d'autres PDF de la bibliothèque" },
        { action: "diviser", libelle: "Diviser en pages séparées (ZIP)" },
        { action: "compresser", libelle: "Compresser" },
        { action: "proteger", libelle: "Protéger par mot de passe" },
        { action: "images", libelle: "Extraire les pages en images" },
        { action: "retouche", libelle: "Ouvrir dans Retouche" },
        { action: "annuler", libelle: "Annuler" },
      ],
    });
    if (choix.action === "annuler") return;
    const { pdfLib } = await moteurPdf();
    if (choix.action === "compresser") {
      const resultat = await Pdf.compresserPdf(pdfLib, doc.octets,
        { motDePasse: doc.motDePasse });
      doc.octets = resultat.octets;
      marquerModifie();
      await ouvrirPdf(doc.motDePasse);
      statut(`Compression : ${formaterTaille(resultat.avant)} vers ${formaterTaille(resultat.apres)}.`);
    } else if (choix.action === "proteger") {
      const motDePasse = await demanderTexte("Protéger le PDF",
        "Mot de passe d'ouverture (jamais stocké)", "", "password");
      if (!motDePasse) return;
      doc.octets = await Pdf.protegerPdf(pdfLib, doc.octets,
        { motDePasseUtilisateur: motDePasse, motDePasseProprietaire: motDePasse });
      doc.motDePasse = motDePasse;
      marquerModifie();
      await ouvrirPdf(motDePasse);
      statut("PDF protégé. Enregistre pour conserver, le mot de passe n'est pas stocké.");
    } else if (choix.action === "diviser" || choix.action === "images") {
      const { ecrireZipStocke } = await import("../../packages/convertisseur/conversions.js");
      if (choix.action === "diviser") {
        const parties = await Pdf.diviserPdf(pdfLib, doc.octets,
          { parPage: true }, { motDePasse: doc.motDePasse });
        const entrees = parties.map((octets, i) => ({
          nom: `page-${String(i + 1).padStart(3, "0")}.pdf`, donnees: octets,
        }));
        exporterFichier(new File([ecrireZipStocke(entrees)],
          `${doc.nom.replace(/\.pdf$/i, "")}-pages.zip`, { type: MIME.zip }));
        statut(`${parties.length} page(s) divisée(s) en ZIP téléchargé.`);
      } else {
        const entrees = [];
        for (let numero = 1; numero <= doc.pdf.docJs.numPages; numero++) {
          const pageJs = await doc.pdf.docJs.getPage(numero);
          const viewport = pageJs.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const contexte = canvas.getContext?.("2d");
          if (!contexte) throw new Error("Canvas indisponible pour extraire les images.");
          await pageJs.render({ canvasContext: contexte, viewport }).promise;
          const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
          entrees.push({
            nom: `page-${String(numero).padStart(3, "0")}.png`,
            donnees: new Uint8Array(await blob.arrayBuffer()),
          });
        }
        exporterFichier(new File([ecrireZipStocke(entrees)],
          `${doc.nom.replace(/\.pdf$/i, "")}-images.zip`, { type: MIME.zip }));
        statut("Pages extraites en images PNG, ZIP téléchargé. Retouche peut ensuite les éditer.");
      }
    } else if (choix.action === "fusionner") {
      const autres = documents.filter((item) =>
        item.type === "pdf" && cleDocument(item) !== cleDocument(doc.item));
      if (!autres.length) {
        statut("Aucun autre PDF dans la bibliothèque à fusionner.");
        return;
      }
      const liste = autres.slice(0, 12);
      const selection = await dialogue({
        titre: "Fusionner avec",
        corps: "<p>Le PDF choisi sera ajouté après le document ouvert.</p>",
        boutons: [
          ...liste.map((item, i) => ({ action: `pdf-${i}`, libelle: item.nom })),
          { action: "annuler", libelle: "Annuler" },
        ],
      });
      if (selection.action === "annuler") return;
      const autre = liste[Number(selection.action.slice(4))];
      const fichier = await fichierDe(autre);
      const octetsAutre = new Uint8Array(await fichier.arrayBuffer());
      doc.octets = await Pdf.fusionnerPdf(pdfLib, [doc.octets, octetsAutre],
        { motDePasse: doc.motDePasse });
      marquerModifie();
      await ouvrirPdf(doc.motDePasse);
      statut(`« ${autre.nom} » fusionné. Enregistre pour conserver.`);
    } else if (choix.action === "retouche") {
      lancerRetouche(doc.nom, doc.item.segments ?? [doc.nom]);
    }
  } catch (erreur) { signaler(erreur); }
});

// ---------- Texte riche ----------

// ---------- Table des matières Markdown (option) ----------
function estMarkdown() { return ["md", "markdown", "mdown"].includes(doc?.ext ?? ""); }
function majTableMatieres() {
  const panneau = $("toc-md");
  if (!tocMdActive || !estMarkdown() || doc?.type !== "texte-riche") {
    panneau.hidden = true; panneau.replaceChildren(); return;
  }
  // Titres depuis le texte Markdown source quand on l'a, sinon depuis
  // les titres rendus dans la zone riche, mis à jour en direct.
  const zone = $("riche-zone");
  const rendus = [...zone.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  // Niveaux et libellés depuis le Markdown source (module partagé),
  // correspondance par ordre avec les titres rendus cliquables.
  let titres = [];
  try { titres = extraireTitresMarkdown(new TextDecoder().decode(doc.octets)); }
  catch { titres = []; }
  if (titres.length !== rendus.length) {
    titres = rendus.map((t) => ({
      niveau: Number(t.tagName?.slice(1) ?? 1), texte: t.textContent.trim(),
    }));
  }
  panneau.replaceChildren();
  if (!titres.length) {
    const vide = document.createElement("p");
    vide.className = "toc-vide";
    vide.textContent = "Aucun titre dans ce fichier Markdown.";
    panneau.append(vide);
  }
  titres.forEach((entree, index) => {
    const titre = rendus[index];
    if (!titre) return;
    if (!titre.id) titre.id = `titre-md-${index}`;
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = `toc-niveau-${entree.niveau}`;
    bouton.textContent = entree.texte;
    bouton.dataset.titreMd = titre.id;
    bouton.addEventListener("click", () => {
      titre.scrollIntoView?.({ behavior: "smooth", block: "start" });
      titre.setAttribute?.("tabindex", "-1");
      titre.focus?.({ preventScroll: true });
      statut(`Titre : ${titre.textContent.trim()}`);
    });
    panneau.append(bouton);
  });
  panneau.hidden = false;
}
$("toc-md-option").checked = tocMdActive;
$("toc-md-option").addEventListener("change", () => {
  tocMdActive = $("toc-md-option").checked;
  stockage.ecrire("toc-md", tocMdActive);
  majTableMatieres();
  statut(tocMdActive ? "Table des matières Markdown affichée."
    : "Table des matières Markdown masquée.");
});

async function ouvrirRiche() {
  const libs = await moteurDonnees();
  const blocs = lireTexteRiche(doc.octets, doc.ext, libs.fflate);
  doc.riche = { blocs };
  $("riche-zone").innerHTML = blocsVersHtml(blocs);
  adapterBarreRiche();
  majTableMatieres();
}
// Ne proposer que les outils dont la mise en forme survit à
// l'enregistrement puis à la réouverture dans ce format (bug du
// 2026-12-31 : titres et listes « vendus » dans un .txt, jamais
// enregistrés). Le bouton Code reste : il ouvre l'Éditeur de code.
function adapterBarreRiche() {
  const outils = outilsTexteRiche(doc?.ext ?? "");
  for (const [id, cle] of [
    ["riche-gras", "gras"], ["riche-italique", "italique"],
    ["riche-titre", "titre"], ["riche-liste", "liste"],
    ["riche-lien", "lien"], ["riche-tableau", "tableau"],
    ["riche-image", "image"],
  ]) $(id).hidden = !outils[cle];
  const note = $("riche-note-format");
  note.textContent = outils.note;
  note.hidden = !outils.note;
}
function insererHtmlRiche(html) {
  const zone = $("riche-zone");
  zone.focus?.();
  if (document.execCommand?.("insertHTML", false, html)) return;
  zone.innerHTML += html;
}
function commandeRiche(commande, valeur = null) {
  $("riche-zone").focus?.();
  document.execCommand?.(commande, false, valeur);
  marquerModifie();
}
$("riche-zone").addEventListener("input", () => { marquerModifie(); majTableMatieres(); });
// Dans un .txt, coller en texte brut : la mise en forme collée ne
// survivrait pas à l'enregistrement, autant ne pas la promettre.
$("riche-zone").addEventListener("paste", (evenement) => {
  if (doc?.ext !== "txt") return;
  const texte = evenement.clipboardData?.getData("text/plain");
  if (texte == null) return;
  evenement.preventDefault();
  if (!document.execCommand?.("insertText", false, texte)) {
    $("riche-zone").textContent += texte;
  }
  marquerModifie();
});
$("riche-gras").addEventListener("click", () => commandeRiche("bold"));
$("riche-italique").addEventListener("click", () => commandeRiche("italic"));
$("riche-titre").addEventListener("click", () => commandeRiche("formatBlock", "h2"));
$("riche-liste").addEventListener("click", () => commandeRiche("insertUnorderedList"));
$("riche-lien").addEventListener("click", async () => {
  const url = await demanderTexte("Lien", "Adresse https://…", "https://");
  if (url && /^https?:\/\//i.test(url)) commandeRiche("createLink", url);
  else if (url) statut("Seuls les liens http et https sont acceptés.");
});
$("riche-tableau").addEventListener("click", () => {
  insererHtmlRiche("<table><tbody>"
    + "<tr><td>Cellule</td><td>Cellule</td></tr>"
    + "<tr><td>Cellule</td><td>Cellule</td></tr></tbody></table><p></p>");
  marquerModifie();
});
$("riche-image").addEventListener("click", () => {
  imagesPourPdf = false;
  $("entree-image").multiple = false;
  $("entree-image").click();
});
$("riche-code").addEventListener("click", () => {
  if (doc) lancerEditeurCode(doc.item ?? { nom: doc.nom, segments: [doc.nom] });
});

// ---------- Tableur ----------

async function ouvrirTableur() {
  const libs = await moteurDonnees();
  const modele = lireTableur(doc.octets, doc.ext, libs.fflate, libs.Papa);
  doc.tableur = { modele, feuille: 0, cellule: "A1", filtre: "" };
  afficherTableur();
}
function feuilleCourante() {
  return doc.tableur.modele.feuilles[doc.tableur.feuille];
}
function afficherTableur() {
  const { modele, feuille, filtre } = doc.tableur;
  const zoneFeuilles = $("feuilles");
  zoneFeuilles.replaceChildren();
  modele.feuilles.forEach((f, i) => {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = f.nom;
    bouton.setAttribute("aria-pressed", String(i === feuille));
    bouton.addEventListener("click", () => {
      doc.tableur.feuille = i;
      afficherTableur();
    });
    zoneFeuilles.append(bouton);
  });
  const courante = feuilleCourante();
  recalculer(courante);
  const refs = Object.keys(courante.cellules ?? {});
  let maxLigne = 20;
  let maxColonne = 8;
  for (const ref of refs) {
    const m = ref.match(/^([A-Z]+)(\d+)$/);
    if (!m) continue;
    maxLigne = Math.max(maxLigne, Number(m[2]));
    let colonne = 0;
    for (const lettre of m[1]) colonne = colonne * 26 + (lettre.charCodeAt(0) - 64);
    maxColonne = Math.max(maxColonne, colonne);
  }
  maxLigne = Math.min(maxLigne + 5, 500);
  maxColonne = Math.min(maxColonne + 2, 52);
  const nomColonne = (n) => {
    let nom = "";
    while (n > 0) { n -= 1; nom = String.fromCharCode(65 + (n % 26)) + nom; n = Math.floor(n / 26); }
    return nom;
  };
  const table = $("tableur-table");
  table.replaceChildren();
  const entete = document.createElement("tr");
  entete.append(document.createElement("th"));
  for (let c = 1; c <= maxColonne; c++) {
    const th = document.createElement("th");
    th.textContent = nomColonne(c);
    entete.append(th);
  }
  table.append(entete);
  for (let ligne = 1; ligne <= maxLigne; ligne++) {
    const valeursLigne = [];
    for (let c = 1; c <= maxColonne; c++) {
      valeursLigne.push(String(courante.cellules[`${nomColonne(c)}${ligne}`]?.valeur ?? ""));
    }
    if (filtre && ligne > 1
      && !valeursLigne.join(" ").toLocaleLowerCase("fr").includes(filtre)) continue;
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.textContent = String(ligne);
    tr.append(th);
    for (let c = 1; c <= maxColonne; c++) {
      const ref = `${nomColonne(c)}${ligne}`;
      const td = document.createElement("td");
      const input = document.createElement("input");
      input.type = "text";
      input.value = String(courante.cellules[ref]?.valeur ?? "");
      input.setAttribute("aria-label", `Cellule ${ref}`);
      input.addEventListener("focus", () => {
        doc.tableur.cellule = ref;
        $("cellule-ref").textContent = ref;
        const cellule = courante.cellules[ref];
        $("cellule-formule").value = cellule?.formule
          ? `=${cellule.formule}` : String(cellule?.valeur ?? "");
      });
      input.addEventListener("change", () => {
        definirCellule(ref, input.value);
      });
      td.append(input);
      tr.append(td);
    }
    table.append(tr);
  }
}
function definirCellule(ref, saisie) {
  const courante = feuilleCourante();
  const texte = String(saisie ?? "").trim();
  if (!texte) delete courante.cellules[ref];
  else if (texte.startsWith("=")) {
    courante.cellules[ref] = { valeur: "", formule: texte.slice(1) };
  } else {
    const nombre = Number(texte.replace(",", "."));
    courante.cellules[ref] = {
      valeur: texte !== "" && !Number.isNaN(nombre) && /^-?[\d.,\s]+$/.test(texte)
        ? nombre : texte,
    };
  }
  recalculer(courante);
  marquerModifie();
  afficherTableur();
}
$("cellule-formule").addEventListener("change", () => {
  if (doc?.tableur) definirCellule(doc.tableur.cellule, $("cellule-formule").value);
});
$("tableur-feuille").addEventListener("click", async () => {
  if (!doc?.tableur) return;
  const nom = await demanderTexte("Nouvelle feuille", "Nom",
    `Feuille${doc.tableur.modele.feuilles.length + 1}`);
  if (!nom) return;
  doc.tableur.modele.feuilles.push({ nom, cellules: {} });
  doc.tableur.feuille = doc.tableur.modele.feuilles.length - 1;
  marquerModifie();
  afficherTableur();
});
$("tableur-trier").addEventListener("click", async () => {
  if (!doc?.tableur) return;
  const colonne = await demanderTexte("Trier", "Colonne (A, B, C…)", "A");
  if (!colonne) return;
  const courante = feuilleCourante();
  const refs = Object.keys(courante.cellules);
  const maxLigne = Math.max(1, ...refs.map((r) => Number(r.match(/\d+$/)?.[0] ?? 1)));
  const lignes = [];
  for (let ligne = 2; ligne <= maxLigne; ligne++) {
    const valeurs = {};
    for (const ref of refs) {
      if (Number(ref.match(/\d+$/)?.[0]) === ligne) valeurs[ref.replace(/\d+$/, "")] = courante.cellules[ref];
    }
    if (Object.keys(valeurs).length) lignes.push(valeurs);
  }
  const lettre = colonne.trim().toUpperCase();
  lignes.sort((a, b) => String(a[lettre]?.valeur ?? "")
    .localeCompare(String(b[lettre]?.valeur ?? ""), "fr", { numeric: true }));
  for (const ref of refs) {
    if (Number(ref.match(/\d+$/)?.[0]) > 1) delete courante.cellules[ref];
  }
  lignes.forEach((valeurs, i) => {
    for (const [col, cellule] of Object.entries(valeurs)) {
      courante.cellules[`${col}${i + 2}`] = cellule;
    }
  });
  marquerModifie();
  afficherTableur();
  statut(`Lignes triées par la colonne ${lettre}, en-tête conservée.`);
});
$("tableur-filtrer").addEventListener("click", async () => {
  if (!doc?.tableur) return;
  const filtre = await demanderTexte("Filtrer", "Texte à chercher (vide : tout afficher)",
    doc.tableur.filtre);
  if (filtre === null) return;
  doc.tableur.filtre = filtre.trim().toLocaleLowerCase("fr");
  afficherTableur();
});

// ---------- Présentation ----------

async function ouvrirPresentation() {
  const libs = await moteurDonnees();
  const { diapos } = lirePresentation(doc.octets, doc.ext, libs.fflate);
  doc.presentation = { diapos: diapos.length ? diapos : [{ titre: "", paragraphes: [], images: [], notes: "" }], index: 0 };
  afficherDiapo();
}
function afficherDiapo() {
  const { diapos, index } = doc.presentation;
  const diapo = diapos[index];
  $("pres-compteur").textContent = `${index + 1} / ${diapos.length}`;
  const zone = $("pres-zone");
  zone.replaceChildren();
  const titre = document.createElement("h2");
  titre.textContent = diapo.titre || `Diapositive ${index + 1}`;
  zone.append(titre);
  for (const paragraphe of diapo.paragraphes ?? []) {
    const p = document.createElement("p");
    p.textContent = paragraphe;
    zone.append(p);
  }
  for (const image of diapo.images ?? []) {
    const img = document.createElement("img");
    img.src = image.src;
    img.alt = image.alt ?? "";
    zone.append(img);
  }
  $("pres-notes").textContent = diapo.notes ? `Notes : ${diapo.notes}` : "";
}
$("pres-precedente").addEventListener("click", () => {
  if (!doc?.presentation) return;
  doc.presentation.index = Math.max(0, doc.presentation.index - 1);
  afficherDiapo();
});
$("pres-suivante").addEventListener("click", () => {
  if (!doc?.presentation) return;
  doc.presentation.index = Math.min(
    doc.presentation.diapos.length - 1, doc.presentation.index + 1);
  afficherDiapo();
});
$("pres-plein-ecran").addEventListener("click", () => {
  $("pres-zone").requestFullscreen?.().catch?.(() => {});
});
$("pres-editer").addEventListener("click", async () => {
  if (!doc?.presentation) return;
  const diapo = doc.presentation.diapos[doc.presentation.index];
  const titre = await demanderTexte("Diapositive", "Titre", diapo.titre ?? "");
  if (titre === null) return;
  const texte = await demanderTexte("Diapositive",
    "Paragraphes séparés par « | »", (diapo.paragraphes ?? []).join(" | "));
  if (texte === null) return;
  diapo.titre = titre;
  diapo.paragraphes = texte.split("|").map((p) => p.trim()).filter(Boolean);
  marquerModifie();
  afficherDiapo();
  statut("Texte de la diapositive modifié. Enregistre pour conserver ; "
    + "la mise en forme d'origine complexe n'est pas reproduite.");
});
$("pres-ajouter").addEventListener("click", () => {
  if (!doc?.presentation) return;
  doc.presentation.diapos.splice(doc.presentation.index + 1, 0,
    { titre: "Nouvelle diapositive", paragraphes: [], images: [], notes: "" });
  doc.presentation.index += 1;
  marquerModifie();
  afficherDiapo();
});

// ---------- EPUB ----------

async function ouvrirEpub() {
  const libs = await moteurDonnees();
  const livre = lireEpub(doc.octets, libs.fflate);
  const position = positions[cleDocument(doc.item)] ?? {};
  doc.epub = {
    livre,
    chapitre: Math.min(Math.max(0, position.chapitre ?? 0),
      Math.max(0, livre.chapitres.length - 1)),
    zoom: bornerZoomPdf(position.zoom ?? 1),
    theme: position.theme ?? "clair",
  };
  afficherChapitre();
}
function afficherChapitre(conserverDefilement = false) {
  const { livre, chapitre, zoom, theme } = doc.epub;
  const courant = livre.chapitres[chapitre];
  $("epub-compteur").textContent = `${chapitre + 1} / ${livre.chapitres.length}`;
  const zone = $("epub-zone");
  zone.className = `page-epub${theme === "sombre" ? " theme-sombre" : theme === "sepia" ? " theme-sepia" : ""}`;
  zone.style.fontSize = `${zoom}rem`;
  const defilement = zone.scrollTop;
  zone.innerHTML = courant?.html ?? "<p>Chapitre vide.</p>";
  zone.scrollTop = conserverDefilement ? defilement : 0;
  positions[cleDocument(doc.item)] = { chapitre, zoom, theme };
  sauvegarder();
}
$("epub-precedent").addEventListener("click", () => {
  if (!doc?.epub) return;
  doc.epub.chapitre = Math.max(0, doc.epub.chapitre - 1);
  afficherChapitre();
});
$("epub-suivant").addEventListener("click", () => {
  if (!doc?.epub) return;
  doc.epub.chapitre = Math.min(doc.epub.livre.chapitres.length - 1, doc.epub.chapitre + 1);
  afficherChapitre();
});
$("epub-texte-moins").addEventListener("click", () => {
  if (!doc?.epub) return;
  doc.epub.zoom = Math.max(0.8, doc.epub.zoom - 0.1);
  afficherChapitre();
});
$("epub-texte-plus").addEventListener("click", () => {
  if (!doc?.epub) return;
  doc.epub.zoom = Math.min(1.8, doc.epub.zoom + 0.1);
  afficherChapitre();
});
$("epub-theme").addEventListener("click", () => {
  if (!doc?.epub) return;
  const themes = ["clair", "sepia", "sombre"];
  doc.epub.theme = themes[(themes.indexOf(doc.epub.theme) + 1) % themes.length];
  afficherChapitre();
});

// ---------- Sommaire, recherche, zoom ----------

$("doc-sommaire").addEventListener("click", async () => {
  try {
    if (!doc) { statut("Aucun document ouvert."); return; }
    if (doc.type === "pdf") {
      let sommaire = [];
      try { sommaire = await doc.pdf.docJs.getOutline() ?? []; } catch { sommaire = []; }
      if (!sommaire.length) {
        const page = await demanderTexte("Aller à la page",
          `Page (1 à ${doc.pdf.docJs.numPages})`, String(doc.pdf.page));
        const numero = Number(page);
        if (numero >= 1 && numero <= doc.pdf.docJs.numPages) {
          doc.pdf.page = numero;
          await afficherPdf();
        }
        return;
      }
      const choix = await dialogue({
        titre: "Sommaire",
        boutons: [
          ...sommaire.slice(0, 20).map((entree, i) => ({
            action: `sommaire-${i}`, libelle: entree.title ?? `Section ${i + 1}`,
          })),
          { action: "annuler", libelle: "Annuler" },
        ],
      });
      if (choix.action === "annuler") return;
      const entree = sommaire[Number(choix.action.slice(9))];
      const destination = typeof entree.dest === "string"
        ? await doc.pdf.docJs.getDestination(entree.dest) : entree.dest;
      if (destination?.[0]) {
        doc.pdf.page = (await doc.pdf.docJs.getPageIndex(destination[0])) + 1;
        await afficherPdf();
      }
    } else if (doc.type === "epub") {
      const choix = await dialogue({
        titre: doc.epub.livre.titre || "Sommaire",
        boutons: [
          ...doc.epub.livre.chapitres.slice(0, 30).map((chapitre, i) => ({
            action: `chapitre-${i}`,
            libelle: chapitre.titre || `Chapitre ${i + 1}`,
          })),
          { action: "annuler", libelle: "Annuler" },
        ],
      });
      if (choix.action === "annuler") return;
      doc.epub.chapitre = Number(choix.action.slice(9));
      afficherChapitre();
    } else if (doc.type === "presentation") {
      const choix = await dialogue({
        titre: "Diapositives",
        boutons: [
          ...doc.presentation.diapos.slice(0, 30).map((diapo, i) => ({
            action: `diapo-${i}`, libelle: diapo.titre || `Diapositive ${i + 1}`,
          })),
          { action: "annuler", libelle: "Annuler" },
        ],
      });
      if (choix.action === "annuler") return;
      doc.presentation.index = Number(choix.action.slice(6));
      afficherDiapo();
    } else {
      statut("Pas de sommaire pour ce format.");
    }
  } catch (erreur) { signaler(erreur); }
});
$("doc-rechercher").addEventListener("click", async () => {
  try {
    if (!doc) { statut("Aucun document ouvert."); return; }
    const terme = await demanderTexte("Rechercher", "Texte à chercher", "");
    if (!terme?.trim()) return;
    const aiguille = terme.trim().toLocaleLowerCase("fr");
    if (doc.type === "pdf") {
      doc.pdf.recherche = aiguille;
      for (let numero = 1; numero <= doc.pdf.docJs.numPages; numero++) {
        const pageJs = await doc.pdf.docJs.getPage(numero);
        const contenu = await pageJs.getTextContent();
        if (contenu.items.some((item) =>
          item.str.toLocaleLowerCase("fr").includes(aiguille))) {
          doc.pdf.page = numero;
          await afficherPdf();
          statut(`« ${terme} » trouvé page ${numero}, surligné.`);
          return;
        }
      }
      statut(`« ${terme} » introuvable dans le texte du PDF.`);
    } else if (doc.type === "epub") {
      const index = doc.epub.livre.chapitres.findIndex((chapitre) =>
        (chapitre.texte ?? "").toLocaleLowerCase("fr").includes(aiguille));
      if (index >= 0) {
        doc.epub.chapitre = index;
        afficherChapitre();
        statut(`« ${terme} » trouvé au chapitre ${index + 1}.`);
      } else statut(`« ${terme} » introuvable dans le livre.`);
    } else if (doc.type === "texte-riche") {
      const zone = $("riche-zone");
      const trouve = zone.textContent.toLocaleLowerCase("fr").includes(aiguille);
      statut(trouve ? `« ${terme} » présent dans le document.` : `« ${terme} » introuvable.`);
      window.find?.(terme);
    } else if (doc.type === "tableur") {
      doc.tableur.filtre = aiguille;
      afficherTableur();
      statut(`Lignes filtrées sur « ${terme} ».`);
    } else if (doc.type === "presentation") {
      const index = doc.presentation.diapos.findIndex((diapo) =>
        [diapo.titre, ...(diapo.paragraphes ?? [])].join(" ")
          .toLocaleLowerCase("fr").includes(aiguille));
      if (index >= 0) {
        doc.presentation.index = index;
        afficherDiapo();
        statut(`« ${terme} » trouvé diapositive ${index + 1}.`);
      } else statut(`« ${terme} » introuvable.`);
    }
  } catch (erreur) { signaler(erreur); }
});
$("doc-zoom-plus").addEventListener("click", async () => {
  if (doc?.type === "pdf") await zoomerPdf(doc.pdf.zoom * 1.25);
  else if (doc?.type === "epub") $("epub-texte-plus").click();
});
$("doc-zoom-moins").addEventListener("click", async () => {
  if (doc?.type === "pdf") await zoomerPdf(doc.pdf.zoom / 1.25);
  else if (doc?.type === "epub") $("epub-texte-moins").click();
});

// ---------- Demande inter-applications et démarrage ----------

async function traiterDemande() {
  const demande = lireDemandeInterApp({ action: "lire-document" });
  if (!demande?.entrees?.length) return;
  demandeRetour = demande.retour ?? null;
  if (demandeRetour) $("retour-gestionnaire").hidden = false;
  try {
    const dossier = demande.source === "interne"
      ? await ouvrirEspaceInterne()
      : await relireDossierMemorise("gestionnaire-fichiers");
    if (!dossier) {
      statut("Dossier d'origine introuvable. Choisis un dossier pour retrouver le document.");
      return;
    }
    if (demande.source !== "interne"
      && !await demanderAutorisation(dossier.handle)) {
      statut("Autorisation refusée pour le dossier d'origine. Rouvre-le depuis la source.");
      return;
    }
    racine = dossier;
    sourceBibliotheque = demande.source === "interne" ? "interne" : "reel";
    // Cible résolue et affichée d'abord, balayage complet en arrière-plan.
    const cibles = [];
    for (const entree of demande.entrees) {
      const { entree: resolue } = await resoudreEntree(dossier, entree.segments);
      cibles.push({
        nom: resolue.nom, kind: "file", segments: resolue.segments,
        dossier: resolue.segments.slice(0, -1).join("/"),
        type: typeDocument(resolue.nom),
        taille: resolue.taille, modifieLe: resolue.modifieLe,
        source: sourceBibliotheque,
      });
    }
    documents = cibles;
    afficherBibliotheque();
    await ouvrirDocument(cibles[0]);
    void chargerRacine(dossier, sourceBibliotheque, demande.racineNom || dossier.nom)
      .then(() => { if (doc) statut(`« ${doc.nom} » ouvert, bibliothèque à jour.`); })
      .catch(() => {});
  } catch (erreur) { signaler(erreur); }
}

initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
afficherBibliotheque();
traiterDemande();

// « Ouvrir avec » (bureau) et Partager (Android) : documents importés en
// mémoire, premier document ouvert. Texte et lien partagés deviennent un
// document texte éditable.
brancherOuvertureSysteme("documents", async ({ fichiers, titre, texte, url, source }) => {
  if (fichiers.length) {
    await importerFichiers(fichiers);
  } else if (texte || url) {
    const libs = await moteurDonnees();
    const blocs = [
      { type: "h1", runs: [{ texte: titre || "Texte partagé" }] },
      { type: "p", runs: [{ texte: texte || "" }] },
      ...(url ? [{ type: "p", runs: [{ texte: url, lien: url }] }] : []),
    ];
    await ouvrirOctets("Texte partagé.docx",
      ecrireTexteRiche(blocs, "docx", libs.fflate, { titre: titre || "Texte partagé" }), null);
  }
  statut(`Document ouvert depuis ${source === "partage" ? "le menu Partager" : "« Ouvrir avec »"}, en mémoire seulement. Rien n'a été envoyé.`);
}, { signaler: (message) => statut(message) });

// Garde anti-perte et état du partage : déclarés même sans
// service worker, enregistrerServiceWorker signale "indisponible".
{
  const libellesEtat = {
    pret: "prêt",
    activation: "en cours d'activation, rouvrez l'application en ligne "
      + "puis réessayez le partage",
    echec: "pas encore actif, rouvrez l'application en ligne ; si ça "
      + "persiste, réinstallez Documents",
    indisponible: "non pris en charge par ce navigateur",
  };
  let echecSignale = false;
  import("../../packages/core/service-worker.js")
    .then(({ enregistrerServiceWorker, declarerTravailNonEnregistre }) => {
      declarerTravailNonEnregistre(() => doc?.modifie
        ? { perdu: `modifications non enregistrées de « ${doc.nom} »`,
            enregistrer: () => enregistrer() }
        : null);
      return enregistrerServiceWorker(
      "service-worker.js", {
        onEtat: (etat) => {
          etatPartageSysteme = libellesEtat[etat] ?? etatPartageSysteme;
          if (etat === "echec" && !echecSignale) {
            echecSignale = true;
            statut("Partage système pas encore prêt : rouvrez Documents "
              + "en ligne, puis réessayez. Détail dans Aide et limites.");
          }
        },
      });
    })
    .catch(() => {});
}
