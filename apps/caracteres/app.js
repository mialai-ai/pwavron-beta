// Caractères et texte stylisé Pwavron : recherche locale d'emojis et de
// symboles en français et en anglais, copie en un toucher, récents et
// favoris sur l'appareil, styles Unicode copiables. Aucun réseau.
import { CANAL, VERSION, libelleCanal } from "../../packages/core/index.js";
import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "../../packages/core/service-worker.js";
import {
  afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa,
  initialiserMenusPlus,
} from "../../packages/core/menu.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  CATEGORIES, codesUnicode, parCaractere, rechercherCaracteres, tousLesStyles,
} from "../../packages/caracteres/index.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("caracteres");
$("version").textContent = `${libelleCanal()} · v${VERSION}`;
const statut = (texte) => { $("statut").textContent = texte; };

let recents = stockage.lire("recents", []) ?? [];
let favoris = stockage.lire("favoris", []) ?? [];
const reglages = { theme: "systeme", police: "couverture", ...(stockage.lire("reglages", {}) ?? {}) };
let categorie = "Tous";
let choisi = parCaractere("🫑");

const sauver = () => {
  stockage.ecrire("recents", recents.slice(0, 48));
  stockage.ecrire("favoris", favoris);
  stockage.ecrire("reglages", reglages);
};

async function copier(texte, message) {
  try {
    await navigator.clipboard.writeText(texte);
  } catch {
    const zone = document.createElement("textarea");
    zone.value = texte;
    document.body.append(zone);
    zone.select?.();
    document.execCommand?.("copy");
    zone.remove();
  }
  statut(message);
}

function memoriserRecent(caractere) {
  recents = [caractere, ...recents.filter((c) => c !== caractere)].slice(0, 48);
  sauver();
}

function majDetail() {
  if (!choisi) return;
  $("detail-caractere").textContent = choisi.caractere;
  $("detail-nom").textContent = choisi.nom;
  $("detail-sous").textContent =
    `${choisi.nomEn} · ${codesUnicode(choisi.caractere)} · ${choisi.categorie}`;
  const estFavori = favoris.includes(choisi.caractere);
  $("detail-favori").textContent = estFavori ? "★ Favori" : "☆ Favori";
  $("detail-favori").setAttribute("aria-pressed", String(estFavori));
}

function entreesAffichees() {
  const requete = $("recherche").value;
  if (categorie === "Récents" || categorie === "Favoris") {
    const liste = categorie === "Récents" ? recents : favoris;
    const entrees = liste.map(parCaractere).filter(Boolean);
    if (!requete.trim()) return entrees;
    const trouves = new Set(rechercherCaracteres(requete).map((e) => e.caractere));
    return entrees.filter((e) => trouves.has(e.caractere));
  }
  return rechercherCaracteres(requete, categorie);
}

function majGrille() {
  const grille = $("grille");
  const entrees = entreesAffichees();
  grille.replaceChildren();
  $("compte").textContent = entrees.length
    ? `${entrees.length} caractère${entrees.length > 1 ? "s" : ""} · touche pour copier`
    : "";
  if (!entrees.length) {
    const vide = document.createElement("p");
    vide.className = "vide";
    vide.textContent = categorie === "Récents"
      ? "Aucun récent pour le moment : copie un caractère, il apparaîtra ici."
      : categorie === "Favoris"
        ? "Aucun favori pour le moment : touche ☆ Favori sur un caractère."
        : "Rien trouvé. Essaie un autre mot, en français ou en anglais.";
    grille.append(vide);
    return;
  }
  for (const entree of entrees) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = entree.caractere;
    bouton.title = entree.nom;
    bouton.setAttribute("aria-label", `Copier ${entree.nom}`);
    bouton.setAttribute("aria-pressed", String(choisi?.caractere === entree.caractere));
    bouton.dataset.description =
      `${entree.nom} (${entree.nomEn}), ${codesUnicode(entree.caractere)}. Touche pour copier.`;
    bouton.addEventListener("click", async () => {
      choisi = entree;
      memoriserRecent(entree.caractere);
      majDetail();
      majGrille();
      await copier(entree.caractere, `Copié : ${entree.caractere} ${entree.nom}`);
    });
    grille.append(bouton);
  }
}

function majCategories() {
  const zone = $("categories");
  zone.replaceChildren();
  for (const nom of ["Tous", "Récents", "Favoris", ...CATEGORIES]) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = nom;
    bouton.setAttribute("aria-pressed", String(categorie === nom));
    bouton.dataset.description = nom === "Récents"
      ? "Montre les caractères copiés récemment sur cet appareil."
      : nom === "Favoris"
        ? "Montre tes caractères favoris, gardés sur cet appareil."
        : `Montre seulement la catégorie ${nom}.`;
    bouton.addEventListener("click", () => {
      categorie = nom;
      majCategories();
      majGrille();
      statut(`Catégorie : ${nom}.`);
    });
    zone.append(bouton);
  }
}

$("recherche").addEventListener("input", () => majGrille());
$("recherche-effacer").addEventListener("click", () => {
  $("recherche").value = "";
  majGrille();
  statut("Recherche effacée.");
});
$("detail-copier").addEventListener("click", async () => {
  if (!choisi) return;
  memoriserRecent(choisi.caractere);
  if (categorie === "Récents") majGrille();
  await copier(choisi.caractere, `Copié : ${choisi.caractere} ${choisi.nom}`);
});
$("detail-code").addEventListener("click", async () => {
  if (!choisi) return;
  const code = codesUnicode(choisi.caractere);
  await copier(code, `Code copié : ${code}`);
});
$("detail-favori").addEventListener("click", () => {
  if (!choisi) return;
  if (favoris.includes(choisi.caractere)) {
    favoris = favoris.filter((c) => c !== choisi.caractere);
    statut(`Retiré des favoris : ${choisi.caractere} ${choisi.nom}`);
  } else {
    favoris = [choisi.caractere, ...favoris];
    statut(`Ajouté aux favoris : ${choisi.caractere} ${choisi.nom}`);
  }
  sauver();
  majDetail();
  if (categorie === "Favoris") majGrille();
});
$("effacer-recents").addEventListener("click", () => {
  recents = [];
  sauver();
  if (categorie === "Récents") majGrille();
  statut("Récents effacés.");
});

// Onglets.
for (const nom of ["caracteres", "styles"]) {
  $(`onglet-${nom}`).addEventListener("click", () => {
    for (const autre of ["caracteres", "styles"]) {
      $(`onglet-${autre}`).setAttribute("aria-selected", String(autre === nom));
      $(`panneau-${autre}`).hidden = autre !== nom;
    }
  });
}

// Texte stylisé : aperçu en direct, copie en un toucher.
function majStyles() {
  const texte = $("texte-stylise").value;
  const zone = $("styles");
  zone.replaceChildren();
  for (const style of tousLesStyles(texte || "Poivron")) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.setAttribute("aria-label", `Copier en style ${style.nom} : ${style.resultat}`);
    bouton.dataset.description = `Copie ton texte en style ${style.nom}.`;
    const nom = document.createElement("span");
    nom.className = "style-nom";
    nom.textContent = style.nom;
    const resultat = document.createElement("span");
    resultat.className = "style-resultat";
    resultat.textContent = style.resultat;
    bouton.append(nom, resultat);
    bouton.addEventListener("click", async () => {
      await copier(style.resultat, `Copié en ${style.nom} : ${style.resultat}`);
    });
    zone.append(bouton);
  }
}
$("texte-stylise").addEventListener("input", () => majStyles());

// Thème.
function appliquerTheme() {
  $("reglage-theme").value = reglages.theme;
  if (reglages.theme === "systeme") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = reglages.theme;
}
// Police de prévisualisation : choix conservé localement, appliqué à
// la grille, à la fiche et à l'aperçu des styles, pas à l'interface.
function appliquerPolice() {
  const choix = ["couverture", "systeme", "lecture", "chasse-fixe"].includes(reglages.police)
    ? reglages.police : "couverture";
  reglages.police = choix;
  $("reglage-police").value = choix;
  document.documentElement.dataset.police = choix;
}
$("reglage-police").addEventListener("change", (evenement) => {
  reglages.police = evenement.target.value;
  sauver();
  appliquerPolice();
  statut(`Police d'aperçu : ${evenement.target.selectedOptions[0].textContent}.`);
});
$("reglage-theme").addEventListener("change", (evenement) => {
  reglages.theme = evenement.target.value;
  sauver();
  appliquerTheme();
  statut(`Thème : ${evenement.target.selectedOptions[0].textContent}.`);
});

$("aide-bouton").addEventListener("click", () => afficherAide("Aide — Caractères", [
  { "titre": "Trouver et copier un caractère", "etapes": [
    "Touche la barre de recherche et écris un mot, en français ou en anglais : chat, cœur, heart, flèche…",
    "Ou touche une catégorie : Visages, Animaux, Nourriture, Symboles…",
    "Touche un caractère dans la grille : il est copié, prêt à coller dans ton message.",
    "Le grand aperçu en haut montre son nom français, son nom anglais et son code U+.",
    "Touche Code U+ pour copier le code Unicode au lieu du caractère."] },
  { "titre": "Récents et favoris", "etapes": [
    "Chaque caractère copié part dans Récents, gardés sur cet appareil seulement.",
    "Touche ☆ Favori dans le grand aperçu pour garder un caractère sous la main.",
    "Les catégories Récents et Favoris filtrent la grille.",
    "Menu trois points, Effacer les récents, pour repartir à zéro."] },
  { "titre": "Texte stylisé", "etapes": [
    "Touche l'onglet Texte stylisé et écris ton texte en haut.",
    "Chaque style se met à jour pendant que tu écris : gras, script, gothique, bulles, retourné…",
    "Touche un style pour copier le résultat, puis colle-le où tu veux.",
    "Le sélecteur Police d'aperçu, sous les onglets, change la police de la grille, de la fiche et des styles : Couverture maximale évite les rectangles vides, Police du système montre le rendu de ton téléphone."],
    "note": "Limites honnêtes : certains styles n'existent qu'en alphabet latin simple, les accents sont alors ramenés à la lettre de base (é devient e stylisé). L'aperçu utilise la police choisie ici, mais le texte collé dans une autre application dépendra de la police de l'appareil qui le reçoit : Entouré d'un cercle, Indice et Retourné peuvent y devenir des rectangles. Pleine largeur dépend de la police asiatique du système." },
]));
$("credits-bouton").addEventListener("click", () => {
  $("credits-texte").textContent =
    "Caractères et texte stylisé Pwavron, code et catalogue originaux sous "
    + "licence AGPL-3.0-or-later. Aperçu en polices embarquées en "
    + "sous-ensembles locaux : Noto Sans, Noto Sans Math, Noto Sans "
    + "Symbols et Noto Serif sous licence SIL OFL 1.1, DejaVu Sans et "
    + "DejaVu Sans Mono sous licence DejaVu libre, environ 280 Ko au "
    + "total, chargées à la demande puis gardées hors connexion. "
    + "Emojis affichés par les polices de ton appareil. Aucun "
    + `serveur, aucune donnée envoyée. Canal ${CANAL}, version ${VERSION}. `
    + "Attention : Code généré par IA.";
  $("panneau-credits").hidden = false;
});
$("credits-fermer").addEventListener("click", () => { $("panneau-credits").hidden = true; });

appliquerTheme();
appliquerPolice();
majCategories();
majDetail();
majGrille();
majStyles();
initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
declarerTravailNonEnregistre(() => null);
enregistrerServiceWorker();
