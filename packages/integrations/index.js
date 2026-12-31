// Registre d'actions inter-applications Pwavron.
//
// Une application déclare ce qu'elle sait faire d'un fichier (ouvrir,
// éditer, convertir, parcourir, lire...), les extensions/catégories
// acceptées et son URL relative depuis apps/. Le Gestionnaire de fichiers
// et les autres applications interrogent le registre au lieu de coder des
// cas particuliers. La demande voyage en stockage local même origine :
// aucun handle ni contenu de fichier ne passe dans l'URL, l'application
// cible rouvre le dossier mémorisé ou l'espace interne et résout les
// segments. Le contexte de retour permet de revenir à l'application et
// au dossier d'origine.

import { categorieFichier, extensionFichier } from "../files/index.js";
import { EXTENSIONS_TEXTE } from "../editeur/types.js";
import { formatDe } from "../convertisseur/catalogue.js";

export const CLE_DEMANDE_INTER_APP = "pwavron-beta:demande-inter-app";
export const DUREE_DEMANDE_MS = 3_600_000;

const registre = new Map();

function normaliserExtensions(extensions = []) {
  return [...new Set(extensions.map((e) => String(e).toLowerCase().replace(/^\./, "")))];
}

export function enregistrerActionInterApp(action) {
  if (!action?.id || !action?.app || !action?.libelle || !action?.url) {
    throw new Error("Action inter-application incomplète : id, app, libelle et url sont requis.");
  }
  const propre = {
    priorite: 50,
    disponible: true,
    accepterPlusieurs: false,
    accepterDossiers: false,
    extensions: [],
    categories: [],
    famillesConvertisseur: [],
    ...action,
    extensions: normaliserExtensions(action.extensions),
    categories: [...(action.categories ?? [])],
    famillesConvertisseur: [...(action.famillesConvertisseur ?? [])],
  };
  registre.set(propre.id, propre);
  return propre;
}

export function actionsEnregistrees() {
  return [...registre.values()].sort((a, b) => a.priorite - b.priorite || a.libelle.localeCompare(b.libelle, "fr"));
}

function actionApplicable(action, entrees) {
  if (!entrees.length) return false;
  if (entrees.length > 1 && !action.accepterPlusieurs) return false;
  return entrees.every((entree) => {
    if (entree.kind === "directory") return action.accepterDossiers;
    const ext = extensionFichier(entree.nom);
    if (action.extensions.includes(ext)) return true;
    if (action.categories.includes(categorieFichier(entree.nom))) return true;
    if (action.famillesConvertisseur.length) {
      const format = formatDe(entree.nom);
      return Boolean(format && action.famillesConvertisseur.includes(format.famille));
    }
    return false;
  });
}

export function actionsPourEntrees(entrees, { inclureIndisponibles = false } = {}) {
  declarerActionsIntegres();
  return actionsEnregistrees().filter((action) =>
    (inclureIndisponibles || action.disponible) && actionApplicable(action, entrees));
}

export function actionParId(id) {
  declarerActionsIntegres();
  return registre.get(id) ?? null;
}

let integreesDeclarees = false;
export function declarerActionsIntegres() {
  if (integreesDeclarees) return actionsEnregistrees();
  integreesDeclarees = true;
  enregistrerActionInterApp({
    id: "editer", app: "editeur", libelle: "Ouvrir dans l’Éditeur de code",
    verbe: "éditer", url: "../editeur/", priorite: 10,
    extensions: EXTENSIONS_TEXTE,
  });
  enregistrerActionInterApp({
    id: "lire-document", app: "documents", libelle: "Ouvrir dans Documents",
    verbe: "lire", url: "../documents/", priorite: 9,
    accepterPlusieurs: true,
    extensions: ["pdf", "docx", "odt", "rtf", "xlsx", "ods", "csv", "tsv",
      "pptx", "odp", "epub"],
  });
  enregistrerActionInterApp({
    id: "convertir", app: "convertisseur", libelle: "Convertir",
    verbe: "convertir", url: "../convertisseur/", priorite: 20,
    accepterPlusieurs: true,
    famillesConvertisseur: ["Images", "Audio", "Vidéo", "Documents", "Données", "Archives", "Texte"],
  });
  enregistrerActionInterApp({
    id: "parcourir-archive", app: "gestionnaire-fichiers",
    libelle: "Parcourir l’archive", verbe: "parcourir",
    url: "../gestionnaire-fichiers/", priorite: 5, interne: true,
    extensions: ["zip", "7z", "tar", "tgz", "gz", "rar"],
  });
  enregistrerActionInterApp({
    id: "lire-site", app: "gestionnaire-fichiers", libelle: "Lire le site",
    verbe: "lire le site", url: "../gestionnaire-fichiers/site.html", priorite: 8,
    extensions: ["html", "htm"],
  });
  enregistrerActionInterApp({
    id: "editer-media", app: "editeur-media", libelle: "Retoucher",
    verbe: "retoucher", url: "../editeur-media/", priorite: 12,
    accepterPlusieurs: true, categories: ["image", "video"],
    extensions: ["gif", "apng", "pdf"],
  });
  enregistrerActionInterApp({
    id: "lire-media", app: "lecteur-multimedia", libelle: "Lire",
    verbe: "lire", url: "../lecteur-multimedia/", priorite: 15,
    accepterPlusieurs: true,
    categories: ["audio", "video"],
  });
  enregistrerActionInterApp({
    id: "voir-galerie", app: "lecteur-multimedia", libelle: "Voir",
    verbe: "voir", url: "../lecteur-multimedia/", priorite: 15,
    accepterPlusieurs: true,
    categories: ["image"],
  });
  return actionsEnregistrees();
}

export function preparerDemandeInterApp({
  action, entrees = [], source = "interne", racineNom = "", pile = [],
  retour = null, options = {},
} = {}) {
  const definition = typeof action === "string" ? actionParId(action) : action;
  if (!definition?.id) throw new Error("Action inter-application inconnue.");
  const demande = {
    action: definition.id,
    appCible: definition.app,
    entrees: entrees.map((entree) => ({
      nom: entree.nom,
      kind: entree.kind ?? "file",
      segments: [...(entree.segments ?? [entree.nom])],
    })),
    // Compatibilité avec l'ancien passage Gestionnaire -> Éditeur de code.
    nom: entrees[0]?.nom ?? "",
    segments: [...(entrees[0]?.segments ?? [])],
    source,
    racineNom,
    pile: [...pile],
    retour,
    options,
    horodatage: Date.now(),
  };
  try {
    localStorage.setItem(CLE_DEMANDE_INTER_APP, JSON.stringify(demande));
  } catch {
    return null;
  }
  return demande;
}

export function lireDemandeInterApp({ action = null, consommer = true } = {}) {
  try {
    const brut = localStorage.getItem(CLE_DEMANDE_INTER_APP);
    if (!brut) return null;
    const demande = JSON.parse(brut);
    if (!demande?.action || Date.now() - (demande.horodatage ?? 0) > DUREE_DEMANDE_MS) {
      localStorage.removeItem(CLE_DEMANDE_INTER_APP);
      return null;
    }
    if (action && demande.action !== action) return null;
    if (consommer) localStorage.removeItem(CLE_DEMANDE_INTER_APP);
    return demande;
  } catch {
    return null;
  }
}

export function lancerActionInterApp(action, entrees, contexte = {}, naviguer = null) {
  const definition = typeof action === "string" ? actionParId(action) : action;
  if (!definition) throw new Error("Action inter-application inconnue.");
  if (!definition.disponible) {
    throw new Error(definition.raisonIndisponible ?? "Application à venir.");
  }
  const demande = preparerDemandeInterApp({ action: definition, entrees, ...contexte });
  if (!demande) throw new Error("Impossible de préparer le passage entre applications.");
  const aller = naviguer ?? ((url) => { location.href = url; });
  aller(definition.url, demande);
  return demande;
}
