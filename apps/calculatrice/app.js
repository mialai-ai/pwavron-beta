// Calculatrice Pwavron bêta : interface et options, code original.
// Moteurs tiers épinglés et hébergés localement, voir packages/calcul/.

import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "../../packages/core/service-worker.js";
import { afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "../../packages/core/menu.js";
import { VERSION, libelleCanal } from "../../packages/core/index.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  chargerMoteur, deriver, developper, evaluer, resoudre, simplifier,
} from "../../packages/calcul/index.js";

const stockage = creerStockage("calculatrice");
const reglages = {
  scientifique: false,
  formel: false,
  historique: true,
  angle: "deg",
  ...stockage.lire("reglages", {}),
};
let historique = stockage.lire("historique", []);

const champ = document.getElementById("expression");
const resultat = document.getElementById("resultat");
document.getElementById("version").textContent =
  `${libelleCanal()} · ${VERSION}`;

const TOUCHES = [
  ["C", "effacer", "operateur"], ["(", "("], [")", ")"], ["÷", "÷", "operateur"],
  ["7", "7"], ["8", "8"], ["9", "9"], ["×", "×", "operateur"],
  ["4", "4"], ["5", "5"], ["6", "6"], ["−", "-", "operateur"],
  ["1", "1"], ["2", "2"], ["3", "3"], ["+", "+", "operateur"],
  ["±", "negatif"], ["0", "0"], [",", ","], ["=", "egal", "egal"],
];

// Grille de 9 colonnes sur 2 rangées : tout est visible d'emblée,
// cos en deuxième position, aucun défilement horizontal.
const TOUCHES_SCIENTIFIQUES = [
  ["sin", "sin("], ["cos", "cos("], ["tan", "tan("],
  ["asin", "asin("], ["acos", "acos("], ["atan", "atan("],
  ["ln", "ln("], ["log", "log("], ["√", "sqrt("],
  ["π", "π"], ["e", "e"], ["x²", "^2"], ["xʸ", "^"],
  ["x!", "!"], ["%", "%"], ["exp", "exp("], ["|x|", "abs("],
];

const ACTIONS_FORMELLES = [
  ["x", () => inserer("x")],
  ["=", () => inserer("=")],
  ["Simplifier", () => calculerFormel("Simplifier", simplifier)],
  ["Développer", () => calculerFormel("Développer", developper)],
  ["Dériver", () => calculerFormel("Dériver", (n, e) => deriver(n, e, { angle: reglages.angle }))],
  ["Résoudre", () => calculerFormel("Résoudre", resoudre)],
];

function creerPave(element, touches) {
  for (const [libelle, action, classe] of touches) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = libelle;
    if (classe) bouton.className = classe;
    bouton.addEventListener("click", () => {
      if (typeof action === "function") action();
      else if (action === "effacer") { champ.value = ""; afficher(""); }
      else if (action === "egal") calculer();
      else if (action === "retour") retour();
      else if (action === "negatif") champ.value = champ.value.startsWith("-") ? champ.value.slice(1) : `-${champ.value}`;
      else inserer(action);
      champ.focus();
    });
    element.append(bouton);
  }
}

function inserer(texte) {
  const debut = champ.selectionStart ?? champ.value.length;
  const fin = champ.selectionEnd ?? champ.value.length;
  champ.setRangeText(texte, debut, fin, "end");
}

function retour() {
  const debut = champ.selectionStart ?? champ.value.length;
  if (debut > 0) champ.setRangeText("", debut - 1, champ.selectionEnd ?? debut, "end");
}

function afficher(texte, erreur = false) {
  resultat.textContent = texte;
  resultat.classList.toggle("erreur", erreur);
}

function ajouterHistorique(entree) {
  if (!reglages.historique) return;
  historique = [entree, ...historique].slice(0, 50);
  stockage.ecrire("historique", historique);
  afficherHistorique();
}

function afficherHistorique() {
  const liste = document.getElementById("historique");
  document.getElementById("bouton-historique").hidden = !reglages.historique;
  if (!reglages.historique) fermerPanneau("historique-bloc");
  liste.replaceChildren();
  for (const entree of historique) {
    const item = document.createElement("li");
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = entree;
    bouton.addEventListener("click", () => {
      champ.value = entree.split(" = ")[0].replace(/^(Simplifier|Développer|Dériver|Résoudre) /, "");
      fermerPanneau("historique-bloc");
      champ.focus();
    });
    item.append(bouton);
    liste.append(item);
  }
}

async function calculer() {
  const expression = champ.value.trim();
  if (!expression) return;
  afficher("…");
  try {
    const math = await chargerMoteur("mathjs", "../../packages/calcul/vendor/mathjs-15.3.0.js");
    const { texte } = evaluer(math, expression, { angle: reglages.angle });
    afficher(`= ${texte}`);
    ajouterHistorique(`${expression} = ${texte}`);
  } catch (erreur) {
    afficher(erreur.message, true);
  }
}

async function calculerFormel(libelle, operation) {
  const expression = champ.value.trim();
  if (!expression) return;
  afficher("…");
  try {
    const nerdamer = await chargerMoteur("nerdamer", "../../packages/calcul/vendor/nerdamer-2.1.0.js");
    const texte = operation(nerdamer, expression);
    afficher(texte);
    ajouterHistorique(`${libelle} ${expression} = ${texte}`);
  } catch (erreur) {
    afficher(erreur.message, true);
  }
}

function appliquerReglages() {
  document.getElementById("pave-scientifique").hidden = !reglages.scientifique;
  document.getElementById("pave-formel").hidden = !reglages.formel;
  document.getElementById("reglage-angle").hidden = !(reglages.scientifique || reglages.formel);
  document.getElementById("angle-rapide").hidden = !(reglages.scientifique || reglages.formel);
  // Pastilles visibles et cases du panneau restent synchronisées.
  document.getElementById("pastille-scientifique").setAttribute("aria-pressed", String(reglages.scientifique));
  document.getElementById("pastille-formel").setAttribute("aria-pressed", String(reglages.formel));
  document.getElementById("opt-scientifique").checked = reglages.scientifique;
  document.getElementById("opt-formel").checked = reglages.formel;
  document.getElementById("opt-historique").checked = reglages.historique;
  document.getElementById("opt-angle").value = reglages.angle;
  document.getElementById("opt-angle-rapide").value = reglages.angle;
  afficherHistorique();
  stockage.ecrire("reglages", reglages);
}

function ouvrirPanneau(id, boutonId) {
  for (const autre of ["panneau-reglages", "historique-bloc"]) {
    if (autre !== id) fermerPanneau(autre);
  }
  document.getElementById(id).hidden = false;
  document.getElementById(boutonId).setAttribute("aria-expanded", "true");
}

function fermerPanneau(id) {
  document.getElementById(id).hidden = true;
  const boutonId = id === "panneau-reglages" ? "bouton-reglages" : "bouton-historique";
  document.getElementById(boutonId).setAttribute("aria-expanded", "false");
}

document.getElementById("bouton-reglages").addEventListener("click", () => {
  const panneau = document.getElementById("panneau-reglages");
  if (panneau.hidden) ouvrirPanneau("panneau-reglages", "bouton-reglages");
  else fermerPanneau("panneau-reglages");
});
document.getElementById("bouton-historique").addEventListener("click", () => {
  const panneau = document.getElementById("historique-bloc");
  if (panneau.hidden) ouvrirPanneau("historique-bloc", "bouton-historique");
  else fermerPanneau("historique-bloc");
});
for (const bouton of document.querySelectorAll("[data-fermer]")) {
  bouton.addEventListener("click", () => fermerPanneau(bouton.dataset.fermer));
}
document.getElementById("retour-arriere").addEventListener("click", () => { retour(); champ.focus(); });

creerPave(document.getElementById("pave"), TOUCHES);
creerPave(document.getElementById("pave-scientifique"), TOUCHES_SCIENTIFIQUES);
creerPave(document.getElementById("pave-formel"), ACTIONS_FORMELLES);

for (const [id, cle] of [["opt-scientifique", "scientifique"], ["opt-formel", "formel"], ["opt-historique", "historique"]]) {
  const case_ = document.getElementById(id);
  case_.checked = reglages[cle];
  case_.addEventListener("change", () => { reglages[cle] = case_.checked; appliquerReglages(); });
}
for (const [id, cle] of [["pastille-scientifique", "scientifique"], ["pastille-formel", "formel"]]) {
  document.getElementById(id).addEventListener("click", () => {
    reglages[cle] = !reglages[cle];
    appliquerReglages();
    champ.focus();
  });
}
for (const id of ["opt-angle", "opt-angle-rapide"]) {
  const selectAngle = document.getElementById(id);
  selectAngle.addEventListener("change", () => { reglages.angle = selectAngle.value; appliquerReglages(); });
}

document.getElementById("effacer-historique").addEventListener("click", () => {
  historique = [];
  stockage.ecrire("historique", historique);
  afficherHistorique();
});

champ.addEventListener("keydown", (evenement) => {
  if (evenement.key === "Enter") calculer();
});

appliquerReglages();

// Menu trois points partagé : Historique et Réglages groupés,
// pastilles Scientifique/Formel toujours visibles au-dessus du pavé.
document.getElementById("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Calculatrice", [
      {
        "titre": "Faire un calcul",
        "etapes": [
          "Touche les chiffres et les opérations, puis « = ». La virgule marche comme le point.",
          "« ⌫ » efface le dernier caractère, « C » repart de zéro.",
          "Le menu trois points ouvre l'historique : touche un ancien calcul pour le réutiliser."
        ]
      },
      {
        "titre": "Aller plus loin, seulement si tu veux",
        "etapes": [
          "« Scientifique » au-dessus du pavé ajoute sin, cos, log, racines et π. Les angles se règlent en degrés ou radians dans les Réglages.",
          "« Formel (x) » ajoute la lettre x : écris par exemple 2x+3x, puis Simplifier, Développer, Dériver ou Résoudre."
        ]
      },
      {
        "titre": "Bon à savoir",
        "etapes": [],
        "note": "Le calcul formel couvre les cas courants, pas tout ce qu'un logiciel de maths spécialisé sait faire : si une simplification résiste, l'application le dit au lieu d'inventer un résultat."
      }
  ]);
});
initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();

// Mise à jour franche et vérifiée à l'ouverture et au retour au
// premier plan : voir packages/core/service-worker.js.
// Garde anti-perte : rien à protéger ici, historique et réglages écrits dans le stockage à chaque changement.
declarerTravailNonEnregistre(() => null);
enregistrerServiceWorker();
