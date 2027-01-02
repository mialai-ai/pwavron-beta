import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "../../packages/core/service-worker.js";
import { afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "../../packages/core/menu.js";
import {
  VERSION, compterLignes, copierTextePressePapiers, libelleCanal,
} from "../../packages/core/index.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  NOM_CORBEILLE, capacitesFichiers, categorieFichier, choisirDossier,
  choisirFichiers, demanderAutorisation, exporterFichier, filtrerEntrees,
  formaterTaille, importerDans, memoriserDossier, mettreALaCorbeille,
  normaliserErreur, ouvrirEspaceInterne, partagerFichier,
  relireDossierMemorise, resoudreDossier, resoudreEntree, trierEntrees,
  validerNom,
} from "../../packages/files/index.js";
import {
  actionsPourEntrees, declarerActionsIntegres, lancerActionInterApp,
} from "../../packages/integrations/index.js";
import { brancherOuvertureSysteme } from "../../packages/integrations/ouverture-systeme.js";
import {
  cleVignette, creerFileVignettes, ecrireVignetteCache, genererVignette,
  lireVignetteCache, observerVignette, viderCacheVignettes,
} from "../../packages/vignettes/index.js";
const fileVignettes = creerFileVignettes({ concurrence: 3 });

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("gestionnaire-fichiers");
const reglages = { vue: "liste", tri: "nom", caches: false, ...stockage.lire("reglages", {}) };
const sauver = () => stockage.ecrire("reglages", reglages);
const capacites = capacitesFichiers();

// Registre partagé d'actions inter-applications : Éditeur de code, Convertisseur,
// archives, futurs lecteur multimédia et galerie déclarés indisponibles.
declarerActionsIntegres();

$("version").textContent = `${libelleCanal()} · ${VERSION}`;
// Capacité courte dans le bloc titre, détails honnêtes dans Aide du
// menu trois points : aucune rangée permanente dédiée.
$("capacite").textContent = capacites.dossierDirect
  ? "Vrais dossiers disponibles"
  : "Vrais dossiers : Chrome";
$("choisir-dossier").disabled = !capacites.dossierDirect;
$("espace-interne").disabled = !capacites.espaceInterne;
$("vignettes-vider").addEventListener("click", async () => { await viderCacheVignettes(); message("Cache des vignettes vidé."); });
$("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Gestionnaire de fichiers", [
      {
        "titre": "Ouvrir tes fichiers",
        "etapes": [
          "Touche le bouton dossier en haut et choisis un dossier de ton appareil. Pwavron ne voit que celui-là.",
          "Touche un dossier pour entrer dedans, le chemin en haut pour revenir en arrière.",
          "Touche une photo, une musique ou une vidéo : elle s'affiche tout de suite, sans changer d'application. Balaye pour passer à la suivante.",
          "Un fichier texte s'affiche en aperçu : le bouton copier en haut de l'aperçu copie tout le fichier, même les lignes jamais affichées. L'aperçu seul est tronqué sur les très gros fichiers, c'est écrit en bas de l'aperçu.",
          "Pas de vrai dossier dans ton navigateur ? Utilise « Espace interne » ou « Importer » : tes fichiers vivent alors dans Pwavron."
        ]
      },
      {
        "titre": "Agir sur un fichier",
        "etapes": [
          "Appui long sur un fichier, ou clic droit à la souris : le menu complet s'ouvre, ouvrir, convertir, renommer, copier, partager, supprimer.",
          "Pour plusieurs fichiers à la fois, sélectionne-les puis utilise la barre qui apparaît en bas.",
          "Une archive ZIP ou 7z s'ouvre comme un dossier : tu peux regarder dedans, extraire, ou créer une archive depuis ta sélection, avec mot de passe si tu veux."
        ]
      },
      {
        "titre": "Supprimer sans peur",
        "etapes": [
          "Supprimer déplace dans la corbeille du dossier, rien n'est détruit tout de suite.",
          "Ouvre la corbeille pour restaurer, ou vider définitivement après confirmation."
        ]
      },
      {
        "titre": "Bon à savoir",
        "etapes": [],
        "note": "Chrome bloque certains dossiers sensibles du système, c'est normal. Sur Android, « Ouvrir avec » ne propose pas les applications web : passe par le menu Partager, ou par Pwavron Passerelle si tu l'as installée. Après une mise à jour, une réinstallation peut être nécessaire pour que le système propose Pwavron dans Partager."
      }
  ]);
});
$("credits-bouton").addEventListener("click", () => {
  dialogue({
    titre: "Crédits et licences",
    corps: "<p>Module fichiers et interface Pwavron, code original, AGPL-3.0-or-later. Archives : zip.js 2.31.0 (BSD-3-Clause, ZIP AES) et 7z-wasm 1.2.0 (LGPL-2.1-or-later, restriction unRAR : lecture RAR seulement, aucune création), environ 1,96 Mo, inclus par défaut et partagé avec le Convertisseur.</p>",
    ok: "Fermer", annuler: "Retour",
  });
});

let racine = null;          // DossierPwavron racine ouverte
let pile = [];              // segments du dossier courant depuis la racine
let entrees = [];           // entrées du dossier courant
let selection = new Set();  // noms sélectionnés dans le dossier courant
let pressePapiers = null;
let operationFichierEnCours = null;   // { mode: "copier"|"couper", racine, segments: [[...]] }
let vueArchive = null;      // { entree, octets, format, entrees, pile, motDePasse }
let contexteRetour = null;  // pile à restaurer après retour d'une autre app
const CACHE_ARCHIVES = "pwavron-beta-archives-zip2.31.0-7z1.2.0";
const FICHIERS_MODULE_ARCHIVES = [
  "../../packages/archives/vendor/zip-2.31.0.js",
  "../../packages/archives/vendor/zip-LICENSE.txt",
  "../../packages/archives/vendor/7zz-1.2.0.js",
  "../../packages/archives/vendor/7zz-1.2.0.wasm",
  "../../packages/archives/vendor/7zz-License.txt",
  "../../packages/archives/vendor/7zz-unRarLicense.txt",
];
const POIDS_MODULE_ARCHIVES = 1956202;
const EXTENSIONS_ARCHIVES = ["zip", "7z", "tar", "tar.gz", "tgz", "gz", "rar"];
const extensionArchive = (nom = "") => {
  const bas = nom.toLowerCase();
  return EXTENSIONS_ARCHIVES.find((ext) => bas.endsWith(`.${ext}`)) ?? null;
};
const formaterPoids = (octets) => `${(octets / 1048576).toFixed(2)} Mo`;

function message(texte = "", erreur = false) {
  $("message").textContent = texte;
  $("message").classList.toggle("erreur", erreur);
}
function signaler(erreur) { message(normaliserErreur(erreur).message, true); }

// --- Dialogue maison : confirmation, saisie, informations, menu d'actions ---
// Résolution : true pour Valider sans champ, la valeur du champ pour une
// saisie validée, null pour Annuler/Retour, et le nom de l'action pour un
// bouton data-action du corps (menu d'actions). Retour de Miai le
// 2026-12-29, « Les boutons du menu action ne fonctionnent pas » : avant,
// seule la valeur "ok" était résolue et l'action choisie était jetée.
function dialogue({ titre, corps = "", champ = null, ok = "Valider", danger = false, annuler = "Annuler" }) {
  return new Promise((resoudre) => {
    const boite = $("dialogue");
    $("dialogue-titre").textContent = titre;
    $("dialogue-corps").innerHTML = corps;
    // Boutons d'action branchés dès la création, avant l'affichage :
    // aucun bouton visible ne doit dépendre d'un observateur différé.
    for (const bouton of $("dialogue-corps").querySelectorAll("[data-action]")) {
      bouton.addEventListener("click", () => {
        boite.returnValue = bouton.dataset.action;
        boite.close();
      });
    }
    $("dialogue-champ-label").hidden = champ === null;
    if (champ !== null) {
      $("dialogue-champ-nom").textContent = champ.nom;
      $("dialogue-champ").type = champ.type ?? "text";
      $("dialogue-champ").autocomplete = champ.type === "password" ? "off" : "";
      $("dialogue-champ").value = champ.valeur ?? "";
    }
    $("dialogue-ok").textContent = ok;
    $("dialogue-ok").classList.toggle("danger", danger);
    $("dialogue-annuler").textContent = annuler;
    boite.returnValue = "annuler";
    boite.addEventListener("close", () => {
      const valeur = boite.returnValue;
      if (champ !== null) resoudre(valeur === "ok" ? $("dialogue-champ").value : null);
      else if (valeur === "ok") resoudre(true);
      else if (!valeur || valeur === "annuler") resoudre(null);
      else resoudre(valeur);
    }, { once: true });
    boite.showModal();
    if (champ !== null) $("dialogue-champ").select();
  });
}
const confirmer = (titre, corps, ok, danger = false) =>
  dialogue({ titre, corps, ok, danger }).then((r) => r === true);
const demanderNom = (titre, valeur = "") =>
  dialogue({ titre, champ: { nom: "Nom", valeur }, ok: "Valider" });
const demanderMotDePasse = (titre, corps = "") => dialogue({
  titre,
  corps: corps || "<p>Mot de passe utilisé seulement pour cette opération, jamais stocké ni journalisé. Laisser vide si l'archive n'est pas protégée.</p>",
  champ: { nom: "Mot de passe", valeur: "", type: "password" },
  ok: "Continuer",
});

// --- Icônes vectorielles par catégorie ---
const ICONES = {
  dossier: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" opacity=".9"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="10" r="1.8" fill="currentColor"/><path d="M4 18l5-5 3 3 3-3 5 5" fill="none" stroke="currentColor" stroke-width="2"/>',
  audio: '<path d="M9 18V6l10-2v11" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="16.5" cy="15" r="2.5" fill="currentColor"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 10l5-3v10l-5-3" fill="currentColor"/>',
  document: '<path d="M6 2h8l4 4v16H6z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 2v4h4" fill="none" stroke="currentColor" stroke-width="2"/>',
  code: '<path d="M8 6l-5 6 5 6M16 6l5 6-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  archive: '<rect x="4" y="3" width="16" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" fill="none" stroke="currentColor" stroke-width="2"/>',
  fichier: '<path d="M6 2h8l4 4v16H6z" fill="none" stroke="currentColor" stroke-width="2"/>',
};
function icone(entree) {
  const cle = entree.kind === "directory" ? "dossier" : categorieFichier(entree.nom);
  return `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true">${ICONES[cle] ?? ICONES.fichier}</svg>`;
}
function detail(entree) {
  if (entree.kind === "directory") return "Dossier";
  const morceaux = [formaterTaille(entree.taille)];
  if (entree.modifieLe) morceaux.push(new Date(entree.modifieLe).toLocaleDateString("fr-FR"));
  return morceaux.join(" · ");
}
const echapper = (texte) => String(texte).replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// --- Affichage ---
async function dossierCourant() { return resoudreDossier(racine, pile); }

async function rafraichir() {
  selection.clear();
  afficherSelection();
  const ariane = $("ariane");
  ariane.replaceChildren();
  if (!racine) {
    entrees = [];
    $("liste").replaceChildren();
    $("vide").hidden = false;
    $("vide").textContent = capacites.dossierDirect
      ? "Choisissez un dossier de l'appareil, ou ouvrez l'espace interne Pwavron."
      : "Ouvrez l'espace interne Pwavron, puis importez vos fichiers.";
    $("coller").disabled = true;
    return;
  }
  const noms = [racine.nom, ...pile];
  if (vueArchive) noms.push(vueArchive.entree.nom, ...vueArchive.pile);
  noms.forEach((nom, index) => {
    if (index > 0) {
      const sep = document.createElement("span");
      sep.className = "sep"; sep.textContent = "›"; ariane.append(sep);
    }
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = index > 0 && pile[index - 1] === NOM_CORBEILLE ? "Corbeille" : nom;
    bouton.title = nom;
    bouton.addEventListener("click", () => {
      if (!vueArchive || index <= pile.length) {
        vueArchive = null;
        pile = pile.slice(0, index);
      } else {
        vueArchive.pile = vueArchive.pile.slice(0, index - pile.length - 1);
      }
      rafraichir();
    });
    ariane.append(bouton);
  });
  const generation = (rafraichir.generation = (rafraichir.generation ?? 0) + 1);
  try {
    if (vueArchive) {
      entrees = entreesArchiveCourantes();
    } else {
      const dossier = await dossierCourant();
      entrees = await dossier.lister({ metadonnees: false });
      afficher();
      void dossier.enrichirMetadonnees(entrees).then(() => {
        if (rafraichir.generation === generation) afficher();
      });
    }
  } catch (erreur) {
    entrees = [];
    signaler(erreur);
  }
  afficher();
  $("coller").disabled = !pressePapiers || Boolean(vueArchive);
}

function afficher() {
  const visibles = trierEntrees(
    filtrerEntrees(entrees, { recherche: $("recherche").value, afficherCaches: reglages.caches }),
    reglages.tri,
  );
  const liste = $("liste");
  liste.className = "liste" + (reglages.vue === "grille" ? " grille" : "");
  liste.replaceChildren();
  for (const entree of visibles) {
    const ligne = document.createElement("div");
    ligne.className = "entree" + (entree.kind === "directory" ? " dossier" : "")
      + (selection.has(entree.nom) ? " selectionnee" : "");
    ligne.dataset.appuiLong = "personnalise";
    ligne.innerHTML = `
      <input type="checkbox" aria-label="Sélectionner ${echapper(entree.nom)}">
      ${icone(entree)}
      <span class="infos"><span class="nom">${echapper(entree.nom)}</span>
      <span class="detail">${echapper(detail(entree))}</span></span>
      <button type="button" class="actions" title="Actions pour ${echapper(entree.nom)}" aria-label="Actions pour ${echapper(entree.nom)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="19" r="1.8" fill="currentColor"/></svg></button>`;
    const caseSel = ligne.querySelector("input");
    caseSel.checked = selection.has(entree.nom);
    caseSel.addEventListener("change", () => {
      caseSel.checked ? selection.add(entree.nom) : selection.delete(entree.nom);
      afficherSelection();
    });
    if (entree.kind === "file" && /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(entree.nom) && !vueArchive && entree.handle?.getFile) {
      const zone = ligne.querySelector(".icone");
      const taillePx = reglages.vue === "grille" ? 320 : 160;
      const cle = cleVignette(entree, taillePx);
      observerVignette(zone, () => {
        fileVignettes.demander(cle, async () => {
          let blob = await lireVignetteCache(cle);
          if (!blob) {
            blob = await genererVignette(await entree.handle.getFile(), { taillePx });
            void ecrireVignetteCache(cle, blob);
          }
          if (!blob || !zone.isConnected) return;
          const image = document.createElement("img");
          image.alt = ""; image.loading = "lazy"; image.decoding = "async";
          image.className = "icone vignette";
          image.src = URL.createObjectURL(blob);
          image.addEventListener("click", () => ouvrirEntree(entree));
          zone.replaceWith(image);
        }).catch(() => {});
      }, () => fileVignettes.annuler(cle));
    }
    ligne.querySelector(".infos").addEventListener("click", () => ouvrirEntree(entree));
    ligne.querySelector(".icone").addEventListener("click", () => ouvrirEntree(entree));
    ligne.querySelector(".actions").addEventListener("click", () => actionsEntree(entree));
    // Appui long tactile et clic droit souris : même menu contextuel.
    let minuteurLong = null;
    let appuiLongDeclenche = false;
    const annulerLong = () => { if (minuteurLong) clearTimeout(minuteurLong); minuteurLong = null; };
    ligne.addEventListener("pointerdown", (evenement) => {
      if (evenement.target?.closest?.("button, input")) return;
      if (evenement.pointerType === "mouse" && evenement.button !== 0) return;
      appuiLongDeclenche = false;
      annulerLong();
      minuteurLong = setTimeout(() => {
        appuiLongDeclenche = true;
        if (!selection.has(entree.nom)) {
          selection.add(entree.nom);
          caseSel.checked = true;
          ligne.classList.add("selectionnee");
          afficherSelection();
        }
        if (navigator.vibrate) navigator.vibrate(12);
        actionsEntree(entree);
      }, 550);
    });
    for (const type of ["pointerup", "pointercancel", "pointermove", "pointerleave"]) {
      ligne.addEventListener(type, annulerLong);
    }
    ligne.addEventListener("click", (evenement) => {
      if (!appuiLongDeclenche) return;
      evenement.preventDefault();
      evenement.stopPropagation();
      appuiLongDeclenche = false;
    }, true);
    ligne.addEventListener("contextmenu", (evenement) => {
      evenement.preventDefault();
      if (!selection.has(entree.nom)) {
        selection.add(entree.nom);
        caseSel.checked = true;
        ligne.classList.add("selectionnee");
        afficherSelection();
      }
      actionsEntree(entree);
    });
    liste.append(ligne);
  }
  $("vide").hidden = visibles.length > 0;
  if (!visibles.length) {
    $("vide").textContent = entrees.length
      ? "Rien ne correspond ici. Essayez une autre recherche, ou affichez les fichiers cachés."
      : vueArchive ? "Cette archive ou ce dossier d'archive est vide." : "Ce dossier est vide.";
  }
}

function afficherSelection() {
  $("barre-selection").hidden = selection.size === 0;
  $("sel-extraire").hidden = !vueArchive;
  $("sel-convertir").hidden = Boolean(vueArchive);
  $("sel-archiver").hidden = Boolean(vueArchive);
  $("sel-editer-media").hidden = Boolean(vueArchive);
  $("selection-info").textContent = selection.size
    ? `${selection.size} élément${selection.size > 1 ? "s" : ""} sélectionné${selection.size > 1 ? "s" : ""}`
    : "";
}

function lancerAction(actionId, cibles) {
  stockage.ecrire("contexte-retour", {
    source: racine?.type ?? "interne", racineNom: racine?.nom ?? "",
    pile: [...pile], horodatage: Date.now(),
  });
  lancerActionInterApp(actionId, cibles, {
    source: racine?.type ?? "interne",
    racineNom: racine?.nom ?? "",
    pile: [...pile],
    retour: { app: "gestionnaire-fichiers", url: "../gestionnaire-fichiers/", pile: [...pile] },
  });
}

function ouvrirEntree(entree) {
  if (vueArchive) {
    if (entree.kind === "directory") {
      vueArchive.pile = [...vueArchive.pile, entree.nom];
      rafraichir();
    } else {
      actionsEntree(entree);
    }
    return;
  }
  if (entree.kind === "directory") {
    pile = [...pile, entree.nom];
    rafraichir();
    return;
  }
  if (extensionArchive(entree.nom)) { parcourirArchive(entree); return; }
  // Aperçu rapide intégré : regarder un fichier ne change pas
  // d'application, c'était le plus lent. L'application complète reste
  // à un toucher dans l'aperçu et dans le menu contextuel.
  if (typeApercu(entree)) { ouvrirApercu(entree); return; }
  const actions = actionsPourEntrees([entree]);
  const actionOuverture = ["lire-site", "lire-document", "editer", "lire-media", "voir-galerie"]
    .find((id) => actions.some((action) => action.id === id));
  if (actionOuverture) {
    lancerAction(actionOuverture, [entree]);
    return;
  }
  informations(entree, true);
}


// --- Aperçu rapide intégré au Gestionnaire ---
const EXTENSIONS_TEXTE_APERCU = new Set(["txt", "md", "js", "mjs", "ts", "css", "json",
  "py", "java", "kt", "c", "h", "cpp", "rs", "go", "sh", "xml", "yml", "yaml", "toml",
  "log", "ini", "cfg"]);
function typeApercu(entree) {
  if (entree.kind !== "file") return null;
  const categorie = categorieFichier(entree.nom);
  if (["image", "audio", "video"].includes(categorie)) return categorie;
  const extension = entree.nom.split(".").pop()?.toLowerCase() ?? "";
  if (EXTENSIONS_TEXTE_APERCU.has(extension)) return "texte";
  return null;
}
let apercuListe = [], apercuIndex = 0, apercuZoom = 1, apercuUrl = null;
async function ouvrirApercu(entree) {
  const type = typeApercu(entree);
  apercuListe = entrees.filter((candidate) => typeApercu(candidate) === type);
  if (!apercuListe.some((candidate) => candidate.nom === entree.nom)) apercuListe = [entree];
  apercuIndex = Math.max(0, apercuListe.findIndex((candidate) => candidate.nom === entree.nom));
  $("apercu").hidden = false;
  await afficherApercu();
}
async function afficherApercu() {
  const entree = apercuListe[apercuIndex];
  if (!entree) return;
  const type = typeApercu(entree);
  apercuZoom = 1;
  $("apercu-titre").textContent = entree.nom;
  $("apercu-compteur").textContent = `${apercuIndex + 1} / ${apercuListe.length}`;
  $("apercu-ouvrir-app").textContent = type === "texte" ? "Éditer" : "Ouvrir dans le Lecteur";
  $("apercu-zoom").hidden = type !== "image";
  $("apercu-copier-tout").hidden = type !== "texte";
  for (const id of ["apercu-image", "apercu-video", "apercu-audio", "apercu-texte", "apercu-erreur"]) {
    $(id).hidden = true;
  }
  $("apercu-video").pause?.();
  $("apercu-audio").pause?.();
  if (apercuUrl) { URL.revokeObjectURL(apercuUrl); apercuUrl = null; }
  try {
    const fichier = await (await dossierCourant()).lireFichier(entree);
    if (type === "texte") {
      const texte = await fichier.slice(0, 512 * 1024).text();
      $("apercu-texte").textContent = texte
        + (fichier.size > 512 * 1024 ? "\n… (aperçu tronqué, Éditer pour tout voir)" : "");
      $("apercu-texte").hidden = false;
      return;
    }
    apercuUrl = URL.createObjectURL(fichier);
    const element = $(`apercu-${type === "image" ? "image" : type}`);
    element.src = apercuUrl;
    if (type === "image") {
      element.alt = entree.nom;
      element.style.transform = "";
      element.onerror = () => {
        element.hidden = true;
        $("apercu-erreur").textContent =
          "Format non affichable ici (HEIC/TIFF par exemple) : « Ouvrir dans le Lecteur » sait le lire.";
        $("apercu-erreur").hidden = false;
      };
    }
    element.hidden = false;
    if (type === "audio" || type === "video") element.play?.().catch(() => {});
  } catch (erreur) {
    $("apercu-erreur").textContent = normaliserErreur(erreur).message;
    $("apercu-erreur").hidden = false;
  }
}
function apercuVoisin(pas) {
  if (!apercuListe.length) return;
  apercuIndex = (apercuIndex + pas + apercuListe.length) % apercuListe.length;
  afficherApercu();
}
function fermerApercu() {
  $("apercu-video").pause?.();
  $("apercu-audio").pause?.();
  if (apercuUrl) { URL.revokeObjectURL(apercuUrl); apercuUrl = null; }
  $("apercu").hidden = true;
}
$("apercu-fermer").addEventListener("click", fermerApercu);
$("apercu-precedent").addEventListener("click", () => apercuVoisin(-1));
$("apercu-suivant").addEventListener("click", () => apercuVoisin(1));
$("apercu-zoom").addEventListener("click", () => {
  apercuZoom = apercuZoom > 1 ? 1 : 2.5;
  $("apercu-image").style.transform = `scale(${apercuZoom})`;
});
// « Copier tout » de l'aperçu texte (retour du 2027-01-02) : l'aperçu
// est tronqué à 512 Ko et le « tout sélectionner » système ne prend que
// l'affiché ; ce bouton copie le fichier entier, lignes jamais montrées
// comprises.
$("apercu-copier-tout").addEventListener("click", async () => {
  const entree = apercuListe[apercuIndex];
  if (!entree) return;
  try {
    const fichier = await (await dossierCourant()).lireFichier(entree);
    const texte = await fichier.text();
    const ok = await copierTextePressePapiers(texte);
    const lignes = compterLignes(texte);
    // Retour visible dans l'aperçu même, le message de la liste est
    // derrière l'aperçu plein écran.
    $("apercu-compteur").textContent = ok
      ? `${lignes} ligne(s) copiées` : "Copie refusée";
    message(ok
      ? `Tout le fichier copié : ${lignes} ligne(s), de la première à la dernière.`
      : "Copie refusée par le navigateur : ouvre le fichier dans l'Éditeur de code puis « Copier tout ».",
    !ok);
  } catch (erreur) { message(normaliserErreur(erreur).message, true); }
});
$("apercu-ouvrir-app").addEventListener("click", () => {
  const entree = apercuListe[apercuIndex];
  if (!entree) return;
  const type = typeApercu(entree);
  fermerApercu();
  lancerAction(type === "texte" ? "editer"
    : type === "image" ? "voir-galerie" : "lire-media", [entree]);
});
{
  let xDepart = null, dernierToucher = 0;
  const scene = $("apercu-scene");
  scene.addEventListener("pointerdown", (e) => { xDepart = e.clientX; });
  scene.addEventListener("pointerup", (e) => {
    const maintenant = Date.now();
    if (xDepart !== null && Math.abs(e.clientX - xDepart) > 55 && apercuZoom === 1) {
      apercuVoisin(e.clientX < xDepart ? 1 : -1);
    } else if (maintenant - dernierToucher < 300
      && typeApercu(apercuListe[apercuIndex]) === "image") {
      $("apercu-zoom").click();
    }
    dernierToucher = maintenant;
    xDepart = null;
  });
}

async function informations(entree, sansLecteur = false) {
  const lignes = [
    ["Nom", entree.nom],
    ["Type", entree.kind === "directory" ? "Dossier" : `Fichier ${categorieFichier(entree.nom)}`],
  ];
  if (entree.kind === "file") {
    lignes.push(["Taille", formaterTaille(entree.taille)]);
    if (entree.typeMime) lignes.push(["Type MIME", entree.typeMime]);
    if (entree.modifieLe) lignes.push(["Modifié le", new Date(entree.modifieLe).toLocaleString("fr-FR")]);
  }
  lignes.push(["Emplacement", [racine.nom, ...entree.segments].join(" / ")]);
  const corps = `<dl>${lignes.map(([k, v]) => `<dt>${echapper(k)}</dt><dd>${echapper(v)}</dd>`).join("")}</dl>`
    + (sansLecteur
      ? "<p>Ce type de fichier ne peut pas encore être lu directement : texte et code s'ouvrent dans l'Éditeur de code, photos, audio et vidéo dans le Lecteur multimédia, un HTML se lit comme site local, les archives se parcourent ici, et Convertir reste disponible dans le menu.</p>"
      : "");
  await dialogue({ titre: "Informations", corps, ok: "Fermer", annuler: "Retour" });
}

async function actionsEntree(entree) {
  const cibles = selection.size > 1 && selection.has(entree.nom)
    ? entrees.filter((candidate) => selection.has(candidate.nom))
    : [entree];
  const titre = cibles.length > 1 ? `${cibles.length} éléments sélectionnés` : entree.nom;
  const boutons = [];
  const bouton = (action, libelle, danger = false) =>
    boutons.push(`<button type="button" data-action="${action}"${danger ? ' class="danger"' : ""}>${libelle}</button>`);
  if (vueArchive) {
    bouton("extraire", "Extraire ici");
    bouton("extraire-vers", "Extraire vers…");
    bouton("infos", "Informations");
  } else {
    const actions = actionsPourEntrees(cibles);
    if (cibles.length === 1 && actions.some((a) => a.id === "editer")) {
      bouton("ouvrir", "Ouvrir dans l’Éditeur de code");
    }
    if (cibles.length === 1 && actions.some((a) => a.id === "lire-site")) bouton("lire-site", "Lire le site");
    if (actions.some((a) => a.id === "lire-media")) bouton("lire-media", "Lire");
    if (actions.some((a) => a.id === "voir-galerie")) bouton("voir-galerie", "Voir");
    if (actions.some((a) => a.id === "editer-media")) bouton("editer-media", "Retoucher");
    if (actions.some((a) => a.id === "convertir")) bouton("convertir", "Convertir");
    if (cibles.length === 1 && extensionArchive(entree.nom)) {
      bouton("parcourir-archive", "Parcourir l’archive");
      bouton("extraire", "Extraire ici");
      bouton("extraire-vers", "Extraire vers…");
    }
    bouton("creer-archive", "Créer une archive");
    if (cibles.some((cible) => cible.kind === "file")) {
      bouton("ajouter-archive", "Ajouter à une archive…");
    }
    bouton("infos", "Informations");
    if (cibles.length === 1) bouton("renommer", "Renommer");
    bouton("copier", "Copier");
    bouton("couper", "Couper");
    if (cibles.every((cible) => cible.kind === "file")) {
      bouton("exporter", "Exporter");
      bouton("partager", "Partager");
    }
    bouton("supprimer", "Supprimer", true);
  }
  const choix = await dialogue({
    titre,
    corps: `<p>${echapper(cibles.length > 1 ? "Actions sur la sélection" : detail(entree))}</p>
      <div class="dialogue-boutons">${boutons.join("")}</div>`,
    ok: "Fermer",
    annuler: "Retour",
  });
  if (typeof choix === "string") await executerAction(choix, cibles);
}

async function executerAction(action, cibles) {
  const operations = ["extraire", "extraire-vers", "creer-archive",
    "ajouter-archive", "renommer", "supprimer", "exporter", "partager"];
  if (operations.includes(action)) operationFichierEnCours = action;
  try {
    if (action === "ouvrir") lancerAction("editer", cibles);
    else if (action === "lire-site") lancerAction("lire-site", cibles);
    else if (action === "lire-media") lancerAction("lire-media", cibles.filter((c) => c.kind === "file"));
    else if (action === "voir-galerie") lancerAction("voir-galerie", cibles.filter((c) => c.kind === "file"));
    else if (action === "editer-media") lancerAction("editer-media", cibles.filter((c) => c.kind === "file"));
    else if (action === "convertir") lancerAction("convertir", cibles.filter((c) => c.kind === "file"));
    else if (action === "parcourir-archive") await parcourirArchive(cibles[0]);
    else if (action === "extraire") await extraireCibles(cibles, "courant");
    else if (action === "extraire-vers") await extraireCibles(cibles, "choisi");
    else if (action === "creer-archive") await creerArchiveDepuis(cibles);
    else if (action === "ajouter-archive") await ajouterAArchive(cibles);
    else if (action === "infos") await informations(cibles[0]);
    else if (action === "renommer") {
      const nouveau = await demanderNom("Renommer", cibles[0].nom);
      if (nouveau === null) return;
      await (await dossierCourant()).renommer(cibles[0], validerNom(nouveau));
      message(`Renommé en « ${nouveau} ».`);
      await rafraichir();
    } else if (action === "copier" || action === "couper") {
      pressePapiers = {
        mode: action === "copier" ? "copier" : "couper",
        racine,
        segments: cibles.map((entree) => entree.segments),
      };
      $("coller").disabled = false;
      message(action === "copier"
        ? "Copié. Ouvrez le dossier de destination puis touchez Coller."
        : "Coupé. Ouvrez le dossier de destination puis touchez Coller. Rien ne bouge avant le collage.");
    } else if (action === "exporter" || action === "partager") {
      for (const entree of cibles) {
        if (entree.kind !== "file") { message("Un dossier ne s'exporte pas directement : ouvrez-le et exportez ses fichiers.", true); continue; }
        const fichier = await (await dossierCourant()).lireFichier(entree);
        if (action === "exporter") exporterFichier(fichier, entree.nom);
        else if (!await partagerFichier(fichier, entree.nom)) exporterFichier(fichier, entree.nom);
      }
      message("Export lancé.");
    } else if (action === "supprimer") {
      await supprimer(cibles);
    }
  } catch (erreur) { signaler(erreur); }
  finally { operationFichierEnCours = null; }
}


// --- Archives : module inclus par défaut, partagé avec le Convertisseur ---

let moteurArchivesCache = null;

async function moduleArchivesInstalle() {
  try {
    const cache = await caches.open(CACHE_ARCHIVES);
    for (const fichier of FICHIERS_MODULE_ARCHIVES) {
      if (!(await cache.match(new URL(fichier, location.href)))) return false;
    }
    return true;
  } catch { return false; }
}

async function assurerModuleArchives() {
  if (await moduleArchivesInstalle()) return true;
  // Module de moins de 10 Mo : précaché par défaut par le service
  // worker. S'il manque (ancien cache, éviction), on le réinstalle
  // sans demande, comme une partie de l'application.
  const cache = await caches.open(CACHE_ARCHIVES);
  for (const fichier of FICHIERS_MODULE_ARCHIVES) {
    const url = new URL(fichier, location.href);
    const reponse = await fetch(url, { cache: "no-cache", headers: { "x-pwavron-module": "telechargement" } });
    if (!reponse.ok) throw new Error(`Installation du module archives impossible (${reponse.status}). Rouvre l'application en ligne.`);
    await cache.put(url, reponse);
  }
  return moduleArchivesInstalle();
}

async function moteurArchives() {
  if (!await assurerModuleArchives()) throw new Error("Module archives inclus manquant. Rouvre l'application en ligne pour terminer son installation.");
  moteurArchivesCache ??= await import("../../packages/archives/index.js");
  return moteurArchivesCache;
}

async function gererModuleArchives() {
  const installe = await moduleArchivesInstalle();
  await dialogue({
    titre: "Module archives",
    corps: `<p>ZIP, 7z, TAR, TAR.GZ, GZIP et RAR en lecture. Mots de passe ZIP AES et 7z, en-têtes 7z chiffrés compris.</p>
      <p>${formaterPoids(POIDS_MODULE_ARCHIVES)} · zip.js 2.31.0 BSD-3-Clause · 7z-wasm 1.2.0 LGPL-2.1-or-later, restriction unRAR. Inclus par défaut car inférieur à 10 Mo, précaché avec l'application et non supprimable séparément. État : ${installe ? "installé" : "installation à terminer en ligne"}.</p>`,
    ok: "Fermer",
    annuler: "Retour",
  });
}

function normaliserEntreesArchive(resultat) {
  const brutes = Array.isArray(resultat) ? resultat : (resultat?.entrees ?? []);
  const parChemin = new Map();
  for (const brute of brutes) {
    const chemin = String(brute.chemin ?? brute.nom ?? "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!chemin) continue;
    const segments = chemin.split("/").filter(Boolean);
    const dossier = Boolean(brute.dossier ?? brute.estDossier
      ?? brute.kind === "directory" ?? chemin.endsWith("/"));
    for (let i = 1; i < segments.length; i++) {
      const parent = segments.slice(0, i).join("/");
      if (!parChemin.has(parent)) {
        parChemin.set(parent, { chemin: parent, segments: segments.slice(0, i),
          nom: segments[i - 1], kind: "directory", taille: 0, archive: true });
      }
    }
    parChemin.set(segments.join("/"), {
      chemin: segments.join("/"), segments, nom: segments[segments.length - 1],
      kind: dossier ? "directory" : "file", taille: brute.taille ?? brute.tailleDecompressee ?? 0,
      modifieLe: brute.modifieLe ?? null, archive: true,
      chiffre: Boolean(brute.chiffre),
    });
  }
  return [...parChemin.values()];
}

function entreesArchiveCourantes() {
  const prefixe = vueArchive.pile;
  return vueArchive.entrees.filter((entree) =>
    entree.segments.length === prefixe.length + 1
    && prefixe.every((segment, index) => entree.segments[index] === segment));
}

async function lireOctetsEntree(entree) {
  const fichier = await (await dossierCourant()).lireFichier(entree);
  return new Uint8Array(await fichier.arrayBuffer());
}

async function parcourirArchive(entree) {
  const archives = await moteurArchives();
  const octets = await lireOctetsEntree(entree);
  let motDePasse = "";
  for (let essai = 0; essai < 3; essai++) {
    try {
      const resultat = await archives.listerArchive(octets, entree.nom,
        { motDePasse: motDePasse || undefined });
      if (resultat?.protege && !motDePasse) {
        const saisi = await demanderMotDePasse("Archive protégée",
          `<p>« ${echapper(entree.nom)} » contient des fichiers chiffrés. Mot de passe en mémoire pour cette archive seulement, jamais stocké ni journalisé.</p>`);
        if (saisi === null) { message("Ouverture de l'archive annulée."); return; }
        motDePasse = saisi;
        // Relire pour valider le mot de passe avant d'ouvrir la vue.
        await archives.listerArchive(octets, entree.nom, { motDePasse });
      }
      vueArchive = {
        entree, octets, format: resultat?.format ?? extensionArchive(entree.nom),
        entrees: normaliserEntreesArchive(resultat), pile: [],
        motDePasse: motDePasse || undefined,
      };
      message(`Archive « ${entree.nom} » ouverte : ${vueArchive.entrees.filter((e) => e.kind === "file").length} fichier(s).`);
      await rafraichir();
      return;
    } catch (erreur) {
      const texte = normaliserErreur(erreur).message;
      if (!/mot de passe|password|chiffr/i.test(texte) || essai === 2) throw erreur;
      const saisi = await demanderMotDePasse("Archive protégée",
        `<p>« ${echapper(entree.nom)} » demande un mot de passe. Il reste en mémoire pour cette archive seulement, jamais stocké ni journalisé.</p>`);
      if (saisi === null) { message("Ouverture de l'archive annulée."); return; }
      motDePasse = saisi;
    }
  }
}

async function collecterFichiers(cibles) {
  const fichiers = [];
  async function visiter(entree, prefixe) {
    if (entree.kind === "file") {
      const fichier = await racine.lireFichier(entree);
      fichiers.push({ chemin: [...prefixe, entree.nom].join("/"),
        donnees: new Uint8Array(await fichier.arrayBuffer()) });
      return;
    }
    const dossier = await resoudreDossier(racine, entree.segments);
    for (const enfant of await dossier.lister()) {
      await visiter(enfant, [...prefixe, entree.nom]);
    }
  }
  for (const cible of cibles) await visiter(cible, []);
  return fichiers;
}

function nomArchivePropose(cibles, format) {
  const base = cibles.length === 1
    ? cibles[0].nom.replace(/\.[^.]+$/, "")
    : "archive";
  return `${base || "archive"}.${format}`;
}

async function creerArchiveDepuis(cibles) {
  const archives = await moteurArchives();
  const format = await dialogue({
    titre: "Créer une archive",
    corps: `<p>Format de l'archive. Mot de passe possible pour ZIP (AES) et 7z, en-têtes chiffrés compris pour 7z. TAR, TAR.GZ et GZIP n'ont pas de mot de passe.</p>
      <div class="dialogue-boutons">
        <button type="button" data-action="zip">ZIP</button>
        <button type="button" data-action="7z">7z</button>
        <button type="button" data-action="tar">TAR</button>
        <button type="button" data-action="tar.gz">TAR.GZ</button>
        <button type="button" data-action="gz">GZIP</button>
      </div>`,
    ok: "Annuler",
    annuler: "Retour",
  });
  if (!["zip", "7z", "tar", "tar.gz", "gz"].includes(format)) return;
  const nom = await demanderNom("Nom de l'archive", nomArchivePropose(cibles, format));
  if (nom === null) return;
  validerNom(nom);
  let motDePasse;
  let chiffrerEnTetes = false;
  if (format === "zip" || format === "7z") {
    const saisi = await demanderMotDePasse("Mot de passe de l'archive",
      "<p>Laisser vide pour une archive sans mot de passe. Jamais stocké ni journalisé.</p>");
    if (saisi === null) return;
    motDePasse = saisi || undefined;
    if (format === "7z" && motDePasse) {
      chiffrerEnTetes = await confirmer("Chiffrer aussi les noms ?",
        "<p>Avec les en-têtes chiffrés, même la liste des fichiers demande le mot de passe.</p>",
        "Chiffrer les noms");
    }
  }
  const dossier = await dossierCourant();
  if (await dossier.existe(nom)) {
    const ecraser = await confirmer("Écraser l'archive existante ?",
      `<p>« ${echapper(nom)} » existe déjà ici.</p>`, "Écraser", true);
    if (!ecraser) { message("Création annulée, rien n'a été écrasé."); return; }
  }
  const fichiers = await collecterFichiers(cibles);
  const resultat = await archives.creerArchive(fichiers, format,
    { motDePasse, chiffrerEnTetes });
  const donnees = resultat instanceof Blob ? resultat
    : new Blob([resultat.donnees ?? resultat]);
  await dossier.ecrireFichier(nom, donnees, { ecraser: true });
  message(`Archive « ${nom} » créée${motDePasse ? " avec mot de passe" : ""}.`);
  await rafraichir();
}

async function ajouterAArchive(cibles) {
  const archives = await moteurArchives();
  const candidates = entrees.filter((entree) => entree.kind === "file"
    && ["zip", "7z", "tar", "tar.gz", "tgz"].includes(extensionArchive(entree.nom))
    && !cibles.some((cible) => cible.nom === entree.nom));
  if (!candidates.length) {
    message("Aucune archive modifiable dans ce dossier. Crée d'abord une archive ZIP, 7z, TAR ou TAR.GZ.", true);
    return;
  }
  const choix = await dialogue({
    titre: "Ajouter à une archive",
    corps: `<p>Archive de destination. GZIP et RAR ne sont pas modifiables ici.</p>
      <div class="dialogue-boutons">${candidates.map((entree) =>
        `<button type="button" data-action="archive:${echapper(entree.nom)}">${echapper(entree.nom)}</button>`).join("")}</div>`,
    ok: "Annuler",
    annuler: "Retour",
  });
  if (typeof choix !== "string" || !choix.startsWith("archive:")) return;
  const cible = candidates.find((entree) => entree.nom === choix.slice(8));
  if (!cible) return;
  const format = extensionArchive(cible.nom);
  let motDePasse;
  if (format === "zip" || format === "7z") {
    const saisi = await demanderMotDePasse("Mot de passe de l'archive",
      "<p>Laisser vide si elle n'est pas protégée. Jamais stocké ni journalisé.</p>");
    if (saisi === null) return;
    motDePasse = saisi || undefined;
  }
  const octets = await lireOctetsEntree(cible);
  const fichiers = await collecterFichiers(cibles.filter((c) => c.nom !== cible.nom));
  const resultat = await archives.ajouterArchive(octets, cible.nom, fichiers,
    { motDePasse });
  const donnees = resultat instanceof Blob ? resultat
    : new Blob([resultat.donnees ?? resultat]);
  await (await dossierCourant()).ecrireFichier(cible.nom, donnees, { ecraser: true });
  message(`${fichiers.length} fichier(s) ajouté(s) à « ${cible.nom} ».`);
  await rafraichir();
}

async function destinationExtraction(mode) {
  if (mode === "courant") return dossierCourant();
  const choix = await dialogue({
    titre: "Extraire vers…",
    corps: `<p>Destination de l'extraction.</p>
      <div class="dialogue-boutons">
        <button type="button" data-action="courant">Dossier de l'archive</button>
        <button type="button" data-action="interne">Espace interne</button>
      </div>`,
    ok: "Annuler",
    annuler: "Retour",
  });
  if (choix === "courant") return dossierCourant();
  if (choix === "interne") return ouvrirEspaceInterne();
  return null;
}

async function extraireCibles(cibles, mode) {
  const archives = await moteurArchives();
  let octets;
  let nomArchive;
  let motDePasse;
  let chemins;
  if (vueArchive) {
    octets = vueArchive.octets;
    nomArchive = vueArchive.entree.nom;
    motDePasse = vueArchive.motDePasse;
    chemins = cibles.flatMap((cible) => cible.kind === "directory"
      ? vueArchive.entrees.filter((e) => e.kind === "file"
          && e.chemin.startsWith(`${cible.chemin}/`)).map((e) => e.chemin)
      : [cible.chemin]);
  } else {
    const cible = cibles[0];
    octets = await lireOctetsEntree(cible);
    nomArchive = cible.nom;
    chemins = undefined;
    const format = extensionArchive(cible.nom);
    if (["zip", "7z", "rar"].includes(format)) {
      const saisi = await demanderMotDePasse("Mot de passe de l'archive",
        "<p>Laisser vide si elle n'est pas protégée. Jamais stocké ni journalisé.</p>");
      if (saisi === null) return;
      motDePasse = saisi || undefined;
    }
  }
  const destination = await destinationExtraction(mode);
  if (!destination) return;
  const resultat = await archives.extraireArchive(octets, nomArchive,
    { motDePasse, chemins });
  const fichiers = (Array.isArray(resultat) ? resultat : (resultat?.entrees ?? resultat?.fichiers ?? [])).filter((f) => !f.dossier);
  if (!fichiers.length) { message("Rien à extraire.", true); return; }
  // Conflits annoncés avant toute écriture.
  const conflits = [];
  for (const fichier of fichiers) {
    const segments = String(fichier.chemin).split("/").filter(Boolean);
    let dossier = destination;
    let existe = false;
    for (const segment of segments.slice(0, -1)) {
      if (!await dossier.existe(segment)) break;
      dossier = await dossier.sousDossier(segment);
      if (segment === segments[segments.length - 2]) {
        existe = await dossier.existe(segments[segments.length - 1]);
      }
    }
    if (segments.length === 1) existe = await destination.existe(segments[0]);
    if (existe) conflits.push(fichier.chemin);
  }
  let ecraser = false;
  if (conflits.length) {
    ecraser = await confirmer("Écraser les fichiers existants ?",
      `<p>Ces fichiers existent déjà à destination : ${conflits.map((n) => `« ${echapper(n)} »`).join(", ")}.</p>`,
      "Écraser", true);
    if (!ecraser) { message("Extraction annulée, rien n'a été écrasé."); return; }
  }
  for (const fichier of fichiers) {
    const segments = String(fichier.chemin).split("/").filter(Boolean);
    let dossier = destination;
    for (const segment of segments.slice(0, -1)) {
      dossier = await dossier.sousDossier(segment, { creer: true });
    }
    const donnees = fichier.donnees instanceof Blob ? fichier.donnees
      : new Blob([fichier.donnees]);
    await dossier.ecrireFichier(segments[segments.length - 1], donnees,
      { ecraser: true });
  }
  message(`${fichiers.length} fichier(s) extrait(s) de « ${nomArchive} ».`);
  if (!vueArchive) await rafraichir();
}

async function supprimer(cibles) {
  const dansCorbeille = pile[0] === NOM_CORBEILLE;
  const noms = cibles.map((entree) => `« ${entree.nom} »`).join(", ");
  if (dansCorbeille) {
    const ok = await confirmer(
      "Supprimer définitivement ?",
      `<p>${echapper(noms)} ${cibles.length > 1 ? "seront supprimés" : "sera supprimé"} pour de bon. Cette action est irréversible, il n'y a pas de corbeille de la corbeille.</p>`,
      "Supprimer définitivement", true,
    );
    if (!ok) return;
    const courant = await dossierCourant();
    for (const entree of cibles) await courant.supprimer(entree, { recursif: true });
    message("Suppression définitive terminée.");
  } else {
    const ok = await confirmer(
      "Mettre à la corbeille ?",
      `<p>${echapper(noms)} ${cibles.length > 1 ? "seront déplacés" : "sera déplacé"} dans la corbeille Pwavron du dossier ouvert (« ${NOM_CORBEILLE} »). Rien n'est détruit : vous pourrez restaurer par couper-coller depuis la corbeille, ou supprimer définitivement là-bas.</p>`,
      "Mettre à la corbeille",
    );
    if (!ok) return;
    for (const entree of cibles) await mettreALaCorbeille(racine, entree.segments);
    message("Mis à la corbeille.");
  }
  await rafraichir();
}

async function coller() {
  if (!pressePapiers) return;
  operationFichierEnCours = "coller";
  try { await collerInterne(); }
  finally { operationFichierEnCours = null; }
}
async function collerInterne() {
  try {
    const destination = await dossierCourant();
    // Conflits annoncés avant tout écrasement.
    const conflits = [];
    for (const segments of pressePapiers.segments) {
      const nom = segments[segments.length - 1];
      if (await destination.existe(nom)) conflits.push(nom);
    }
    let ecraser = false;
    if (conflits.length) {
      ecraser = await confirmer(
        "Écraser les éléments existants ?",
        `<p>Ces éléments existent déjà ici : ${conflits.map((n) => `« ${echapper(n)} »`).join(", ")}. Les écraser les remplacera définitivement.</p>`,
        "Écraser", true,
      );
      if (!ecraser) { message("Collage annulé, rien n'a été écrasé."); return; }
    }
    for (const segments of pressePapiers.segments) {
      const { parent, entree } = await resoudreEntree(pressePapiers.racine, segments);
      if (pressePapiers.mode === "copier") await parent.copierVers(entree, destination, { ecraser });
      else await parent.deplacerVers(entree, destination, { ecraser });
    }
    message(pressePapiers.mode === "copier" ? "Copie terminée." : "Déplacement terminé.");
    if (pressePapiers.mode === "couper") pressePapiers = null;
    await rafraichir();
  } catch (erreur) { signaler(erreur); }
}

// --- Sources ---
async function ouvrirRacine(dossier, annonce) {
  racine = dossier;
  vueArchive = null;
  pile = contexteRetour?.source === dossier.type ? [...(contexteRetour.pile ?? [])] : [];
  if (pile.length) annonce += ` Retour au dossier ${pile.join(" / ")}.`;
  contexteRetour = null;
  stockage.ecrire("contexte-retour", null);
  message(annonce);
  await rafraichir();
}
$("choisir-dossier").addEventListener("click", async () => {
  try {
    const dossier = await choisirDossier({ id: "pwavron-fichiers" });
    if (!dossier) return;
    await memoriserDossier("gestionnaire-fichiers", dossier.handle);
    stockage.ecrire("dossier-memorise", dossier.nom);
    await ouvrirRacine(dossier, `Dossier « ${dossier.nom} » ouvert. Il sera proposé à la réouverture.`);
  } catch (erreur) { signaler(erreur); }
});
$("rouvrir-dossier").addEventListener("click", async () => {
  try {
    const dossier = await relireDossierMemorise("gestionnaire-fichiers");
    if (!dossier) { message("Aucun dossier mémorisé.", true); return; }
    if (!await demanderAutorisation(dossier.handle)) {
      message("Autorisation refusée. Choisissez le dossier à nouveau pour redonner l'accès.", true);
      return;
    }
    await ouvrirRacine(dossier, `Dossier « ${dossier.nom} » rouvert.`);
  } catch (erreur) { signaler(erreur); }
});
$("espace-interne").addEventListener("click", async () => {
  try {
    await ouvrirRacine(await ouvrirEspaceInterne(),
      "Espace interne Pwavron ouvert : privé, hors connexion, propre à ce navigateur.");
  } catch (erreur) { signaler(erreur); }
});
$("corbeille").addEventListener("click", async () => {
  if (!racine) { message("Ouvrez d'abord un dossier ou l'espace interne.", true); return; }
  try {
    await racine.sousDossier(NOM_CORBEILLE, { creer: true });
    pile = [NOM_CORBEILLE];
    await rafraichir();
    message("Corbeille du dossier ouvert. Supprimer ici est définitif, après confirmation.");
  } catch (erreur) { signaler(erreur); }
});

// --- Outils ---
async function exigerRacine() {
  if (racine) return true;
  message("Ouvrez d'abord un dossier ou l'espace interne.", true);
  return false;
}
$("nouveau-dossier").addEventListener("click", async () => {
  if (!await exigerRacine()) return;
  const nom = await demanderNom("Nouveau dossier");
  if (nom === null) return;
  try {
    await (await dossierCourant()).creerDossier(validerNom(nom));
    message(`Dossier « ${nom} » créé.`);
    await rafraichir();
  } catch (erreur) { signaler(erreur); }
});
$("nouveau-fichier").addEventListener("click", async () => {
  if (!await exigerRacine()) return;
  const nom = await demanderNom("Nouveau fichier vide");
  if (nom === null) return;
  try {
    await (await dossierCourant()).creerFichierVide(validerNom(nom));
    message(`Fichier « ${nom} » créé.`);
    await rafraichir();
  } catch (erreur) { signaler(erreur); }
});
async function importer(dossier) {
  if (!await exigerRacine()) return;
  try {
    const fichiers = await choisirFichiers({ dossier });
    if (!fichiers.length) return;
    const nombre = await importerDans(await dossierCourant(), fichiers);
    message(`${nombre} fichier${nombre > 1 ? "s" : ""} importé${nombre > 1 ? "s" : ""} ici. Les originaux ne sont pas modifiés.`);
    await rafraichir();
  } catch (erreur) { signaler(erreur); }
}
$("importer").addEventListener("click", () => importer(false));
$("importer-dossier").addEventListener("click", () => importer(true));
$("coller").addEventListener("click", coller);

// --- Affichage et sélection ---
$("recherche").addEventListener("input", afficher);
$("tri").value = reglages.tri;
$("tri").addEventListener("change", () => { reglages.tri = $("tri").value; sauver(); afficher(); });
$("caches").checked = reglages.caches;
$("caches").addEventListener("change", () => { reglages.caches = $("caches").checked; sauver(); afficher(); });
function afficherVue() {
  // Icône conservée : seul le libellé change, jamais textContent du bouton.
  const libelle = reglages.vue === "grille" ? "Liste" : "Grille";
  $("vue-libelle").textContent = libelle;
  $("vue").setAttribute("aria-pressed", String(reglages.vue === "grille"));
  $("vue").setAttribute("aria-label", `Afficher en ${libelle.toLowerCase()}`);
  $("vue").title = `Afficher en ${libelle.toLowerCase()}`;
}
$("vue").addEventListener("click", () => {
  reglages.vue = reglages.vue === "grille" ? "liste" : "grille";
  sauver(); afficherVue(); afficher();
});
afficherVue();
const ciblesSelection = () => entrees.filter((entree) => selection.has(entree.nom));
$("sel-convertir").addEventListener("click", () => executerAction("convertir", ciblesSelection()));
$("sel-editer-media").addEventListener("click", () => executerAction("editer-media", ciblesSelection()));
$("sel-archiver").addEventListener("click", () => executerAction("creer-archive", ciblesSelection()));
$("sel-extraire").addEventListener("click", () => executerAction("extraire", ciblesSelection()));
$("module-archives").addEventListener("click", () => gererModuleArchives().catch(signaler));
$("sel-copier").addEventListener("click", () => executerAction("copier", ciblesSelection()));
$("sel-couper").addEventListener("click", () => executerAction("couper", ciblesSelection()));
$("sel-exporter").addEventListener("click", () => executerAction("exporter", ciblesSelection()));
$("sel-supprimer").addEventListener("click", () => executerAction("supprimer", ciblesSelection()));
$("sel-annuler").addEventListener("click", () => { selection.clear(); afficher(); afficherSelection(); });

// Dossier mémorisé proposé à la réouverture, autorisation sur geste.
(async () => {
  const retour = stockage.lire("contexte-retour", null);
  if (retour && Date.now() - (retour.horodatage ?? 0) < 3600000) {
    contexteRetour = retour;
    if (retour.source === "interne") {
      try {
        await ouvrirRacine(await ouvrirEspaceInterne(),
          "Retour au Gestionnaire de fichiers.");
        return;
      } catch { contexteRetour = null; }
    } else {
      message("Retour au Gestionnaire : rouvre le dossier mémorisé pour retrouver le dossier d'origine.");
    }
  }
  const nom = stockage.lire("dossier-memorise", null);
  if (nom && capacites.dossierDirect) {
    $("rouvrir-dossier").hidden = false;
    $("rouvrir-libelle").textContent = `Rouvrir « ${nom} »`;
    $("rouvrir-dossier").setAttribute("aria-label", `Rouvrir le dossier mémorisé « ${nom} »`);
    $("rouvrir-dossier").title = `Rouvrir le dossier mémorisé « ${nom} »`;
  }
  await rafraichir();
})();

// « Ouvrir avec » (bureau) et Partager (Android) : l'archive reçue est
// importée dans l'espace interne sans écrasement (nom suffixé si
// conflit, original intact), sélectionnée, puis parcourue. Le module
// archives est inclus par défaut et précaché avec l'application.
brancherOuvertureSysteme("gestionnaire-fichiers", async ({ fichiers, source }) => {
  const interne = await ouvrirEspaceInterne();
  const avant = new Set((await interne.lister()).map((entree) => entree.nom));
  await importerDans(interne, fichiers);
  racine = interne;
  pile = [];
  vueArchive = null;
  await rafraichir();
  const importees = entrees.filter((entree) => !avant.has(entree.nom));
  selection = new Set(importees.map((entree) => entree.nom));
  afficher();
  afficherSelection();
  message(`${fichiers.length} archive(s) importée(s) dans l'espace interne depuis ${source === "partage" ? "le menu Partager" : "« Ouvrir avec »"}, sans écrasement.`);
  if (importees.length) {
    try { await parcourirArchive(importees[0]); }
    catch (erreur) { signaler(erreur); }
  }
}, { signaler: (messageTexte) => message(messageTexte, true) });

// Menu trois points partagé : affichage, module archives et aide.
initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();

// Garde anti-perte à l'actualisation (retour du 2026-12-31) : état
// interrogé au moment venu, voir packages/core/service-worker.js.
declarerTravailNonEnregistre(() => operationFichierEnCours
  ? { perdu: `opération fichier en cours (${operationFichierEnCours})` }
  : null);
enregistrerServiceWorker();
