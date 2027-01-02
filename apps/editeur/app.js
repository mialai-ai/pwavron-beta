import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "../../packages/core/service-worker.js";
import { afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "../../packages/core/menu.js";
import {
  VERSION, compterLignes, copierTextePressePapiers,
  doitEtendreSelectionSysteme,
  libelleCanal,
} from "../../packages/core/index.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  capacitesFichiers, choisirDossier, choisirFichiers, demanderAutorisation,
  exporterFichier, formaterTaille, lireOuvertureEnAttente, memoriserDossier,
  normaliserErreur, ouvrirEspaceInterne, relireDossierMemorise, resoudreEntree,
  validerNom,
} from "../../packages/files/index.js";
import { TYPES, estTexte, exemplePour, nomParDefaut, typeDeFichier } from "../../packages/editeur/types.js";
import { MODES } from "../../packages/editeur/langages.js";
import {
  documentErreur, documentLatex, documentMarkdown, documentMarp,
  echapperHtml, preparerSvgInline,
} from "../../packages/editeur/apercu.js";
import { lireDemandeInterApp } from "../../packages/integrations/index.js";
import { brancherOuvertureSysteme } from "../../packages/integrations/ouverture-systeme.js";
import {
  SANDBOX_SITE_LOCAL, construireSiteLocal, lireRessourceDepuisDossier,
} from "../../packages/site-local/index.js";
import { LIMITE_JS_MS, LIMITE_PYTHON_MS, codeWorkerJavascript } from "../../packages/editeur/execution.js";
import { extraireTitresMarkdown } from "../../packages/editeur/table-matieres.js";
import {
  TAILLE_PYTHON, modulePythonTelecharge, supprimerModulePython, telechargerModulePython,
} from "../../packages/python/index.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("editeur");
const reglages = {
  police: 15, retour: true, numeros: true, themeSombre: true, apercuAuto: true, tocMd: false,
  modeMarp: "une",
  ...stockage.lire("reglages", {}),
};
if (!["une", "toutes"].includes(reglages.modeMarp)) reglages.modeMarp = "une";
const sauverReglages = () => stockage.ecrire("reglages", reglages);
const capacites = capacitesFichiers();
const BASE_PYTHON = "../../packages/python/";

$("version").textContent = `Canal ${libelleCanal()} · version ${VERSION}`;
$("credits-texte").textContent =
  "CodeMirror 6.0.2 et langages associés (MIT), marked 18.4.5 (MIT), "
  + "DOMPurify 3.5.2 (MPL-2.0 ou Apache-2.0), Marp Core 4.4.0 allégé (MIT, "
  + "KaTeX 0.17.0 MIT, highlight.js langages courants BSD-3-Clause, MathJax retiré), "
  + "LaTeX.js 0.13.2 (MIT, polices CMU non embarquées), "
  + "Pyodide 314.0.8 (MPL-2.0, CPython 3.14.2) et matplotlib 3.10.8 "
  + "en module optionnel. Détail, poids et empreintes : docs/CREDITS.md du dépôt bêta. "
  + "Code d'intégration Pwavron : AGPL-3.0-or-later."
 + " Intégration système : « Ouvrir avec » sur Chrome et Edge de bureau "
  + "seulement (Android l'ignore pour les PWA), menu Partager sur Android "
  + "après installation ; une réinstallation peut être nécessaire après "
  + "une mise à jour pour que le système écrive les nouvelles associations.";

// --- Dialogue maison, même contrat que le Gestionnaire de fichiers ---
function dialogue({ titre, corps = "", champ = null, ok = "Valider", annuler = "Annuler" }) {
  return new Promise((resoudre) => {
    const boite = $("dialogue");
    $("dialogue-titre").textContent = titre;
    $("dialogue-corps").innerHTML = corps;
    for (const bouton of $("dialogue-corps").querySelectorAll("[data-action]")) {
      bouton.addEventListener("click", () => {
        boite.returnValue = bouton.dataset.action;
        boite.close();
      });
    }
    $("dialogue-champ-label").hidden = champ === null;
    if (champ !== null) {
      $("dialogue-champ-nom").textContent = champ.nom;
      $("dialogue-champ").value = champ.valeur ?? "";
    }
    $("dialogue-ok").textContent = ok;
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
const confirmer = (titre, corps, ok = "Valider") =>
  dialogue({ titre, corps, ok }).then((r) => r === true);
const demanderNom = (titre, valeur = "") =>
  dialogue({ titre, champ: { nom: "Nom du fichier", valeur }, ok: "Valider" });

function statut(texte = "", erreur = false) {
  $("statut").textContent = texte;
  $("statut").title = texte;
  $("statut").classList.toggle("erreur", erreur);
}
function signaler(erreur) { statut(normaliserErreur(erreur).message, true); }
function fermerMenuActions() {
  $("panneau-actions").hidden = true;
  $("menu-actions").setAttribute("aria-expanded", "false");
}

// --- Documents et onglets ---
let compteur = 0;
let documents = [];
let actif = 0;
let vue = "edition";
const docActif = () => documents[actif] ?? null;

function nouveauDocument({ nom, type, contenu = "", source = { kind: "nouveau" }, modifie = false }) {
  const doc = {
    id: ++compteur, nom, type: type ?? typeDeFichier(nom, contenu) ?? "texte",
    contenu, modifie, source,
  };
  documents.push(doc);
  actif = documents.length - 1;
  afficherOnglets();
  chargerDansEditeur(doc);
  majBarres();
  return doc;
}

function afficherOnglets() {
  const barre = $("onglets");
  barre.replaceChildren();
  documents.forEach((doc, index) => {
    const onglet = document.createElement("span");
    onglet.className = "onglet" + (index === actif ? " actif" : "");
    const nom = document.createElement("button");
    nom.type = "button";
    nom.className = "onglet-nom";
    nom.textContent = (doc.modifie ? "● " : "") + doc.nom;
    nom.addEventListener("click", () => activer(index));
    const fermer = document.createElement("button");
    fermer.type = "button";
    fermer.className = "onglet-fermer";
    fermer.textContent = "×";
    fermer.setAttribute("aria-label", `Fermer ${doc.nom}`);
    fermer.addEventListener("click", () => fermerDocument(index));
    onglet.append(nom, fermer);
    barre.append(onglet);
  });
}

function activer(index) {
  synchroniserDepuisEditeur();
  actif = index;
  afficherOnglets();
  chargerDansEditeur(docActif());
  majBarres();
  if (vue === "apercu") rendreApercu();
}

async function fermerDocument(index) {
  const doc = documents[index];
  if (doc.modifie
      && !await confirmer("Fermer sans enregistrer ?",
        `<p>« ${echapperHtml(doc.nom)} » a des modifications non enregistrées.</p>`, "Fermer quand même")) {
    return;
  }
  documents.splice(index, 1);
  if (!documents.length) {
    nouveauDocument({ nom: "sans-titre.txt", type: "texte", contenu: "" });
    return;
  }
  actif = Math.max(0, Math.min(actif, documents.length - 1));
  afficherOnglets();
  chargerDansEditeur(docActif());
  majBarres();
  sauverBrouillons();
}

// ---------- Table des matières Markdown (option) ----------
function allerAuTitreMarkdown(ligne) {
  const doc = docActif(); if (!doc) return;
  if (vue !== "edition") changerVue("edition");
  if (cm?.view) {
    const ligneCm = cm.view.state.doc.line(Math.min(ligne + 1, cm.view.state.doc.lines));
    cm.view.dispatch({ selection: { anchor: ligneCm.from },
      effects: cm.module.EditorView.scrollIntoView(ligneCm.from, { y: "start" }) });
    cm.view.focus();
  } else {
    const zone = $("editeur-texte");
    const avant = doc.contenu.split("\n").slice(0, ligne).join("\n");
    const position = avant.length + (ligne ? 1 : 0);
    zone.focus();
    zone.setSelectionRange?.(position, position);
    const hauteurLigne = reglages.police * 1.5;
    zone.scrollTop = Math.max(0, ligne * hauteurLigne - 40);
  }
  statut(`Titre ligne ${ligne + 1}.`);
}
function majTableMatieres() {
  const panneau = $("toc-md");
  const doc = docActif();
  if (!reglages.tocMd || doc?.type !== "markdown") {
    panneau.hidden = true; panneau.replaceChildren(); return;
  }
  const titres = extraireTitresMarkdown(doc.contenu);
  panneau.replaceChildren();
  if (!titres.length) {
    const vide = document.createElement("p");
    vide.className = "toc-vide";
    vide.textContent = "Aucun titre dans ce fichier Markdown.";
    panneau.append(vide);
  }
  for (const titre of titres) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = `toc-niveau-${titre.niveau}`;
    bouton.textContent = titre.texte;
    bouton.dataset.ligneMd = String(titre.ligne);
    bouton.addEventListener("click", () => allerAuTitreMarkdown(titre.ligne));
    panneau.append(bouton);
  }
  panneau.hidden = false;
}

function majBarres() {
  const doc = docActif();
  const type = doc ? TYPES[doc.type] : null;
  $("executer").hidden = !type?.execution;
  $("executer-libelle").textContent = type?.execution === "python" ? "Python" : "JS";
  $("executer").title = type?.execution === "python" ? "Exécuter Python" : "Exécuter JavaScript";
  $("executer").setAttribute("aria-label", $("executer").title);
  $("vue-apercu").disabled = !type?.apercu;
  for (const [id, nom] of [["vue-edition", "edition"], ["vue-apercu", "apercu"], ["vue-console", "console"]]) {
    $(id).setAttribute("aria-pressed", String(vue === nom));
  }
  $("zone-edition").hidden = vue !== "edition";
  $("zone-apercu").hidden = vue !== "apercu";
  $("zone-console").hidden = vue !== "console";
  const marp = doc?.type === "marp";
  // Barre aperçu compacte : navigation diapositives seulement, en
  // aperçu Marp. Présenter, exports et mode vivent dans le menu ⋯.
  $("barre-apercu").hidden = vue !== "apercu" || !marp;
  const toutes = reglages.modeMarp === "toutes";
  $("choix-mode-marp").hidden = !marp;
  $("mode-marp-une").setAttribute("aria-pressed", String(!toutes));
  $("mode-marp-toutes").setAttribute("aria-pressed", String(toutes));
  $("diapo-precedente").hidden = !marp || toutes;
  $("diapo-suivante").hidden = !marp || toutes;
  $("presenter").hidden = vue !== "apercu" || !marp;
  $("recharger-apercu").hidden = vue !== "apercu" || doc?.type !== "html";
  $("exporter-html").hidden = vue !== "apercu" || !type?.apercu;
  $("imprimer").hidden = vue !== "apercu" || !type?.apercu;
  $("diapo-info").hidden = !marp;
  $("groupe-apercu").hidden = !marp && $("recharger-apercu").hidden
    && $("exporter-html").hidden && $("imprimer").hidden;
  if (marp && toutes && diapoTotal) {
    $("diapo-info").textContent = `${diapoTotal} diapositives`;
  }
  majTableMatieres();
  if (doc) {
    statut(`${doc.nom} · ${type.libelle}${doc.modifie ? " · modifications non enregistrées" : " · enregistré"}`);
  }
}

function changerVue(nouvelle) {
  synchroniserDepuisEditeur();
  vue = nouvelle;
  majBarres();
  if (vue === "apercu") rendreApercu();
}

// --- Éditeur de code CodeMirror, repli textarea si le moteur ne démarre pas ---
let cm = null; // { module, view, compartiments }
let minuteurBrouillon = null;
let minuteurApercu = null;

function surChangement() {
  const doc = docActif();
  if (!doc) return;
  doc.modifie = true;
  doc.type = typeDeFichier(doc.nom, doc.contenu) ?? doc.type;
  afficherOnglets();
  majBarres();
  majTableMatieres();
  clearTimeout(minuteurBrouillon);
  minuteurBrouillon = setTimeout(sauverBrouillons, 600);
  if (vue === "apercu" && reglages.apercuAuto) {
    clearTimeout(minuteurApercu);
    minuteurApercu = setTimeout(rendreApercu, 700);
  }
}

function synchroniserDepuisEditeur() {
  const doc = docActif();
  if (!doc) return;
  if (cm) doc.contenu = cm.view.state.doc.toString();
  else doc.contenu = $("editeur-texte").value;
}

// « Tout sélectionner » sur un fichier de beaucoup de lignes (retour de
// Miai du 2027-01-02) : CodeMirror ne met que les lignes rendues dans le
// DOM, le geste système ne prenait donc que la partie visible. Quand la
// sélection couvre d'un seul saut exactement la zone rendue alors que le
// document continue, on l'étend à tout le fichier ; le critère strict
// (packages/core) épargne les sélections partielles volontaires. Les
// actions explicites du menu ⋯ font la même chose sans ambiguïté.
let extensionSelectionEnCours = false;
function toutSelectionner() {
  const doc = docActif();
  if (!doc) return;
  changerVue("edition");
  if (cm) {
    cm.view.dispatch({
      selection: { anchor: 0, head: cm.view.state.doc.length },
    });
    cm.view.focus();
  } else {
    const zone = $("editeur-texte");
    zone.focus();
    zone.select?.();
    zone.setSelectionRange?.(0, zone.value.length);
  }
  synchroniserDepuisEditeur();
  statut(`Tout le fichier sélectionné : ${compterLignes(doc.contenu)} ligne(s).`);
}
async function copierTout() {
  synchroniserDepuisEditeur();
  const doc = docActif();
  if (!doc) return;
  const lignes = compterLignes(doc.contenu);
  const ok = await copierTextePressePapiers(doc.contenu);
  statut(ok
    ? `Tout le fichier copié : ${lignes} ligne(s), de la première à la dernière.`
    : "Copie refusée par le navigateur : utilise « Tout sélectionner » puis Copier.",
  !ok);
}
function surveillerSelectionSysteme(maj) {
  if (!maj.selectionSet || maj.docChanged || extensionSelectionEnCours) return;
  const precedente = maj.startState.selection.main;
  const actuelle = maj.state.selection.main;
  const rendu = maj.view.viewport;
  if (!doitEtendreSelectionSysteme({
    precedente: { debut: precedente.from, fin: precedente.to },
    actuelle: { debut: actuelle.from, fin: actuelle.to },
    rendu: { debut: rendu.from, fin: rendu.to },
    longueur: maj.state.doc.length,
  })) return;
  extensionSelectionEnCours = true;
  // Hors du cycle de mise à jour CodeMirror, qui interdit de dispatcher
  // pendant un updateListener.
  setTimeout(() => {
    extensionSelectionEnCours = false;
    if (!cm) return;
    cm.view.dispatch({
      selection: { anchor: 0, head: cm.view.state.doc.length },
    });
    const docCm = cm.view.state.doc;
    const lignes = docCm.lines
      - (docCm.length && docCm.line(docCm.lines).length === 0 ? 1 : 0);
    statut(`Tout le fichier sélectionné : ${lignes} ligne(s).`);
  }, 0);
}

// Recherche et remplacement maison (loupe demandée le 2027-01-02) :
// barre française au doigt, même comportement en CodeMirror et en
// repli textarea, occurrences comptées dans tout le fichier.
let occurrencesRecherche = [];
let occurrenceCourante = -1;

function selectionActuelle() {
  if (cm) {
    const sel = cm.view.state.selection.main;
    return { debut: sel.from, fin: sel.to };
  }
  const zone = $("editeur-texte");
  return { debut: zone.selectionStart ?? 0, fin: zone.selectionEnd ?? 0 };
}

function selectionnerPlage(debut, fin) {
  if (cm) {
    cm.view.dispatch({
      selection: { anchor: debut, head: fin },
      effects: cm.module.EditorView.scrollIntoView(debut, { y: "center" }),
    });
  } else {
    const zone = $("editeur-texte");
    zone.setSelectionRange?.(debut, fin);
  }
}

function calculerOccurrences() {
  synchroniserDepuisEditeur();
  const terme = $("recherche-champ").value;
  occurrencesRecherche = [];
  occurrenceCourante = -1;
  if (terme) {
    const contenu = (docActif()?.contenu ?? "").toLocaleLowerCase("fr");
    const aiguille = terme.toLocaleLowerCase("fr");
    let index = contenu.indexOf(aiguille);
    while (index !== -1) {
      occurrencesRecherche.push(index);
      index = contenu.indexOf(aiguille, index + Math.max(1, aiguille.length));
    }
  }
  majCompteurRecherche();
  return terme;
}

function majCompteurRecherche() {
  const compteur = $("recherche-compteur");
  if (!$("recherche-champ").value) compteur.textContent = "";
  else if (!occurrencesRecherche.length) compteur.textContent = "Aucune";
  else compteur.textContent = occurrenceCourante >= 0
    ? `${occurrenceCourante + 1} / ${occurrencesRecherche.length}`
    : `${occurrencesRecherche.length} trouvée(s)`;
}

function allerOccurrence(sens) {
  const terme = calculerOccurrences();
  if (!terme || !occurrencesRecherche.length) {
    if (terme) statut(`« ${terme} » introuvable.`);
    return;
  }
  const { debut, fin } = selectionActuelle();
  let cible;
  if (sens > 0) {
    cible = occurrencesRecherche.findIndex((index) => index >= fin);
    if (cible === -1) cible = 0;
  } else {
    cible = occurrencesRecherche.findLastIndex((index) => index < debut);
    if (cible === -1) cible = occurrencesRecherche.length - 1;
  }
  occurrenceCourante = cible;
  const index = occurrencesRecherche[cible];
  selectionnerPlage(index, index + terme.length);
  majCompteurRecherche();
  const ligne = (docActif()?.contenu ?? "").slice(0, index).split("\n").length;
  statut(`« ${terme} » : occurrence ${cible + 1} sur `
    + `${occurrencesRecherche.length}, ligne ${ligne}.`);
}

function appliquerRemplacement(debut, fin, texte) {
  if (cm) {
    cm.view.dispatch({
      changes: { from: debut, to: fin, insert: texte },
      selection: { anchor: debut + texte.length },
    });
  } else {
    const zone = $("editeur-texte");
    zone.value = zone.value.slice(0, debut) + texte + zone.value.slice(fin);
    zone.setSelectionRange?.(debut + texte.length, debut + texte.length);
    zone.dispatchEvent(new Event("input", { bubbles: true }));
  }
  synchroniserDepuisEditeur();
}

function remplacerOccurrence() {
  const terme = calculerOccurrences();
  if (!terme || !occurrencesRecherche.length) {
    if (terme) statut(`« ${terme} » introuvable.`);
    return;
  }
  const { debut, fin } = selectionActuelle();
  const contenu = docActif()?.contenu ?? "";
  const surOccurrence = fin - debut === terme.length
    && contenu.slice(debut, fin).toLocaleLowerCase("fr")
      === terme.toLocaleLowerCase("fr");
  if (!surOccurrence) { allerOccurrence(1); return; }
  appliquerRemplacement(debut, fin, $("remplacement-champ").value);
  statut("Occurrence remplacée.");
  allerOccurrence(1);
}

function toutRemplacer() {
  const terme = calculerOccurrences();
  if (!terme || !occurrencesRecherche.length) {
    if (terme) statut(`« ${terme} » introuvable.`);
    return;
  }
  const remplacement = $("remplacement-champ").value;
  const nombre = occurrencesRecherche.length;
  if (cm) {
    cm.view.dispatch({
      changes: occurrencesRecherche.map((index) => ({
        from: index, to: index + terme.length, insert: remplacement,
      })),
    });
  } else {
    const zone = $("editeur-texte");
    let valeur = zone.value;
    for (const index of [...occurrencesRecherche].reverse()) {
      valeur = valeur.slice(0, index) + remplacement
        + valeur.slice(index + terme.length);
    }
    zone.value = valeur;
    zone.dispatchEvent(new Event("input", { bubbles: true }));
  }
  synchroniserDepuisEditeur();
  calculerOccurrences();
  statut(`${nombre} occurrence(s) remplacée(s).`);
}

function ouvrirRecherche() {
  changerVue("edition");
  synchroniserDepuisEditeur();
  const { debut, fin } = selectionActuelle();
  const selection = (docActif()?.contenu ?? "").slice(debut, fin);
  if (selection && !selection.includes("\n") && selection.length <= 100) {
    $("recherche-champ").value = selection;
  }
  $("barre-recherche").hidden = false;
  calculerOccurrences();
  $("recherche-champ").focus();
  $("recherche-champ").select?.();
}

function fermerRecherche() {
  $("barre-recherche").hidden = true;
  if (cm) cm.view.focus();
  else $("editeur-texte").focus();
}

const langagesLegers = new Map();
function langagePour(module, type) {
  switch (type) {
    case "markdown": case "marp": return module.markdown();
    case "python": return module.python();
    case "javascript": return module.javascript();
    case "html": return module.html();
    case "css": return module.css();
    case "json": return module.json();
    case "latex": return module.StreamLanguage.define(module.stex);
    case "svg": type = "xml"; break;
    case "ini": type = "toml"; break;
    default: break;
  }
  // Langages sans analyseur dans le bundle : modes légers originaux
  // (packages/editeur/langages.js), coloration mots-clés, chaînes,
  // nombres et commentaires, en clair comme en sombre.
  const fabrique = MODES[type];
  if (!fabrique) return [];
  if (!langagesLegers.has(type)) {
    langagesLegers.set(type, module.StreamLanguage.define(fabrique()));
  }
  return langagesLegers.get(type);
}

function extensionsEditeur(module) {
  const c = cm.compartiments;
  return [
    module.basicSetup,
    module.EditorState.phrases.of({
      Find: "Rechercher", Replace: "Remplacer par", next: "suivant",
      previous: "précédent", all: "tout", "match case": "respecter la casse",
      regexp: "expression régulière", "by word": "mot entier",
      replace: "remplacer", "replace all": "tout remplacer",
      close: "fermer", "current match": "occurrence courante",
      "replaced $ matches": "$ occurrences remplacées",
      "replaced match on line $": "occurrence remplacée ligne $",
      "on line": "ligne", "Go to line": "Aller à la ligne", go: "aller",
    }),
    c.langage.of(langagePour(module, docActif()?.type ?? "texte")),
    c.theme.of(reglages.themeSombre ? module.oneDark : []),
    c.retour.of(reglages.retour ? module.EditorView.lineWrapping : []),
    c.police.of(module.EditorView.theme({
      "&": { fontSize: `${reglages.police}px` },
      ".cm-gutters": reglages.numeros ? {} : { display: "none" },
    })),
    module.EditorView.updateListener.of((maj) => {
      surveillerSelectionSysteme(maj);
      if (maj.docChanged) {
        const doc = docActif();
        if (doc) doc.contenu = maj.state.doc.toString();
        surChangement();
      }
    }),
  ];
}

async function demarrerEditeur() {
  try {
    const module = await import("../../packages/editeur/vendor/codemirror-6.0.2.js");
    cm = {
      module,
      compartiments: {
        langage: new module.Compartment(), theme: new module.Compartment(),
        retour: new module.Compartment(), police: new module.Compartment(),
      },
      view: null,
    };
    cm.view = new module.EditorView({
      state: module.EditorState.create({ doc: "", extensions: extensionsEditeur(module) }),
      parent: $("editeur"),
    });
    $("editeur").hidden = false;
    $("editeur-texte").hidden = true;
  } catch {
    // Repli honnête : édition texte simple, toutes les autres fonctions
    // (aperçu, exécution, fichiers) restent disponibles.
    cm = null;
    $("editeur").hidden = true;
    $("editeur-texte").hidden = false;
  }
  $("editeur-texte").addEventListener("input", () => {
    const doc = docActif();
    if (doc) doc.contenu = $("editeur-texte").value;
    surChangement();
  });
  $("editeur-texte").style.fontSize = `${reglages.police}px`;
}

function chargerDansEditeur(doc) {
  if (!doc) return;
  if (cm) {
    const { module, view, compartiments } = cm;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: doc.contenu },
      effects: compartiments.langage.reconfigure(langagePour(module, doc.type)),
    });
  } else {
    $("editeur-texte").value = doc.contenu;
  }
}

function appliquerReglagesEditeur() {
  $("editeur-texte").style.fontSize = `${reglages.police}px`;
  $("police-valeur").textContent = `${reglages.police} px`;
  if (!cm) return;
  const { module, view, compartiments } = cm;
  view.dispatch({
    effects: [
      compartiments.theme.reconfigure(reglages.themeSombre ? module.oneDark : []),
      compartiments.retour.reconfigure(reglages.retour ? module.EditorView.lineWrapping : []),
      compartiments.police.reconfigure(module.EditorView.theme({
        "&": { fontSize: `${reglages.police}px` },
        ".cm-gutters": reglages.numeros ? {} : { display: "none" },
      })),
    ],
  });
}

// Brouillons locaux : aucun texte perdu si l'application se ferme.
function sauverBrouillons() {
  synchroniserDepuisEditeur();
  try {
    stockage.ecrire("brouillons", documents.map((doc) => ({
      nom: doc.nom, type: doc.type, contenu: doc.contenu, modifie: doc.modifie,
    })));
  } catch { /* stockage plein : l'enregistrement explicite reste possible */ }
}

// --- Ouverture et enregistrement via le module fichiers partagé ---
async function choisirDansDossier(racine, { dossiersSeulement = false } = {}) {
  let segments = [];
  for (;;) {
    let dossier = racine;
    for (const segment of segments) dossier = await dossier.sousDossier(segment);
    const entrees = (await dossier.lister())
      .filter((e) => !e.nom.startsWith("."))
      .filter((e) => !dossiersSeulement || e.kind === "directory")
      .filter((e) => e.kind === "directory" || estTexte(e.nom))
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    const boutons = entrees.map((entree, i) =>
      `<button type="button" data-action="entree-${i}">${entree.kind === "directory" ? "Dossier : " : ""}${echapperHtml(entree.nom)}</button>`).join("");
    const choix = await dialogue({
      titre: [racine.nom, ...segments].join(" / "),
      corps: `<div class="dialogue-boutons">${segments.length ? '<button type="button" data-action="parent">← Dossier parent</button>' : ""}${boutons || "<p>Aucun fichier texte ici.</p>"}</div>`,
      ok: dossiersSeulement ? "Choisir ce dossier" : "Fermer",
    });
    if (choix === true && dossiersSeulement) return { dossier, segments };
    if (choix === null || choix === true) return null;
    if (choix === "parent") { segments.pop(); continue; }
    const entree = entrees[Number(String(choix).split("-")[1])];
    if (!entree) return null;
    if (entree.kind === "directory") { segments = [...segments, entree.nom]; continue; }
    return { parent: dossier, entree, segments: [...segments, entree.nom] };
  }
}

async function ouvrirDepuis(racine, sourceKind) {
  const trouve = await choisirDansDossier(racine);
  if (!trouve) return;
  const fichier = await racine.lireFichier(trouve.entree);
  const contenu = await fichier.text();
  nouveauDocument({
    nom: trouve.entree.nom, contenu,
    source: {
      kind: sourceKind, parent: trouve.parent, segments: trouve.segments,
      racineNom: racine.nom, modifieLe: fichier.lastModified,
    },
  });
  statut(`« ${trouve.entree.nom} » ouvert depuis ${racine.nom}.`);
}

async function ouvrir() {
  const choix = await dialogue({
    titre: "Ouvrir un fichier texte",
    corps: `<div class="dialogue-boutons">
      <button type="button" data-action="importer">Importer un fichier</button>
      <button type="button" data-action="interne">Espace interne Pwavron</button>
      <button type="button" data-action="rouvrir" ${capacites.dossierDirect ? "" : "disabled"}>Rouvrir le dossier mémorisé</button>
      <button type="button" data-action="dossier" ${capacites.dossierDirect ? "" : "disabled"}>Choisir un autre dossier (Chrome)</button>
    </div>${capacites.dossierDirect ? "" : "<p>Ce navigateur ne permet pas d'ouvrir un vrai dossier : import et espace interne restent disponibles.</p>"}`,
    ok: "Fermer",
  });
  try {
    if (choix === "importer") {
      const fichiers = await choisirFichiers({ multiple: true });
      for (const fichier of fichiers) {
        nouveauDocument({
          nom: fichier.name, contenu: await fichier.text(),
          source: { kind: "importe" }, modifie: false,
        });
      }
      if (fichiers.length) statut(`${fichiers.length} fichier(s) importé(s). Enregistrer écrira dans l'espace interne ou un dossier choisi.`);
    } else if (choix === "interne") {
      await ouvrirDepuis(await ouvrirEspaceInterne(), "interne");
    } else if (choix === "rouvrir" || choix === "dossier") {
      const racine = choix === "rouvrir"
        ? await relireDossierMemorise("editeur-dossier")
          ?? await relireDossierMemorise("gestionnaire-fichiers")
        : await choisirDossier({ id: "pwavron-editeur" });
      if (!racine) {
        if (choix === "rouvrir") statut("Aucun dossier mémorisé. Choisis un autre dossier.");
        return;
      }
      if (choix === "rouvrir" && !await demanderAutorisation(racine.handle)) {
        statut("Autorisation refusée pour le dossier mémorisé. Choisis-le à nouveau.");
        return;
      }
      if (choix === "dossier") await memoriserDossier("editeur-dossier", racine.handle);
      await ouvrirDepuis(racine, "reel");
    }
  } catch (erreur) { signaler(erreur); }
}

async function ecrireDansSource(doc) {
  const { parent, segments } = doc.source;
  // Aucun écrasement silencieux : si le fichier a changé sur le disque
  // depuis l'ouverture, on demande avant d'écraser.
  const actuel = (await parent.lister()).find((e) => e.nom === doc.nom);
  if (actuel && doc.source.modifieLe && actuel.modifieLe
      && actuel.modifieLe > doc.source.modifieLe + 1000) {
    if (!await confirmer("Le fichier a changé ailleurs",
      `<p>« ${echapperHtml(doc.nom)} » a été modifié hors de l'Éditeur de code depuis son ouverture. Écraser quand même ?</p>`,
      "Écraser")) return false;
  }
  const entree = await parent.ecrireFichier(doc.nom, new Blob([doc.contenu], { type: "text/plain" }), { ecraser: true });
  try { doc.source.modifieLe = (await entree.handle.getFile()).lastModified; } catch { /* sans gravité */ }
  doc.source.segments = segments;
  return true;
}

async function enregistrer() {
  synchroniserDepuisEditeur();
  const doc = docActif();
  if (!doc) return;
  try {
    if (doc.source.parent) {
      if (await ecrireDansSource(doc)) {
        doc.modifie = false;
        afficherOnglets(); majBarres(); sauverBrouillons();
        statut(`« ${doc.nom} » enregistré dans ${doc.source.racineNom ?? "le dossier d'origine"}.`);
        if (vue === "apercu" && doc.type === "html") rendreApercu();
      }
    } else {
      await enregistrerSous();
    }
  } catch (erreur) { signaler(erreur); }
}

async function enregistrerSous() {
  synchroniserDepuisEditeur();
  const doc = docActif();
  if (!doc) return;
  const nom = await demanderNom("Enregistrer sous", doc.nom);
  if (nom === null) return;
  let nomValide;
  try { nomValide = validerNom(nom); } catch (erreur) { signaler(erreur); return; }
  const choix = await dialogue({
    titre: `Enregistrer « ${nomValide} »`,
    corps: `<div class="dialogue-boutons">
      <button type="button" data-action="interne">Espace interne Pwavron</button>
      <button type="button" data-action="rouvrir" ${capacites.dossierDirect ? "" : "disabled"}>Rouvrir le dossier mémorisé</button>
      <button type="button" data-action="dossier" ${capacites.dossierDirect ? "" : "disabled"}>Choisir un autre dossier (Chrome)</button>
      <button type="button" data-action="exporter">Exporter par téléchargement</button>
    </div>`,
    ok: "Fermer",
  });
  try {
    if (choix === "exporter") {
      exporterFichier(new Blob([doc.contenu], { type: "text/plain" }), nomValide);
      statut(`« ${nomValide} » exporté. Le document reste marqué non enregistré tant qu'il n'est pas écrit dans un dossier.`);
      return;
    }
    let racine = null; let kind = null;
    if (choix === "interne") { racine = await ouvrirEspaceInterne(); kind = "interne"; }
    else if (choix === "rouvrir" || choix === "dossier") {
      racine = choix === "rouvrir"
        ? await relireDossierMemorise("editeur-dossier")
          ?? await relireDossierMemorise("gestionnaire-fichiers")
        : await choisirDossier({ id: "pwavron-editeur" });
      if (!racine) {
        if (choix === "rouvrir") statut("Aucun dossier mémorisé. Choisis un autre dossier.");
        return;
      }
      if (choix === "rouvrir" && !await demanderAutorisation(racine.handle)) {
        statut("Autorisation refusée pour le dossier mémorisé. Choisis-le à nouveau.");
        return;
      }
      if (choix === "dossier") await memoriserDossier("editeur-dossier", racine.handle);
      kind = "reel";
    } else return;
    const cible = await choisirDansDossier(racine, { dossiersSeulement: true });
    if (!cible) return;
    if (await cible.dossier.existe(nomValide)
        && !await confirmer("Écraser le fichier existant ?",
          `<p>« ${echapperHtml(nomValide)} » existe déjà dans ce dossier.</p>`, "Écraser")) return;
    const entree = await cible.dossier.ecrireFichier(
      nomValide, new Blob([doc.contenu], { type: "text/plain" }), { ecraser: true });
    doc.nom = nomValide;
    doc.type = typeDeFichier(nomValide, doc.contenu) ?? doc.type;
    doc.source = {
      kind, parent: cible.dossier, segments: [...cible.segments, nomValide],
      racineNom: racine.nom, modifieLe: null,
    };
    try { doc.source.modifieLe = (await entree.handle.getFile()).lastModified; } catch { /* sans gravité */ }
    doc.modifie = false;
    afficherOnglets(); majBarres(); sauverBrouillons();
    statut(`« ${nomValide} » enregistré dans ${racine.nom}.`);
  } catch (erreur) { signaler(erreur); }
}

function exporter() {
  synchroniserDepuisEditeur();
  const doc = docActif();
  if (!doc) return;
  exporterFichier(new Blob([doc.contenu], { type: "text/plain" }), doc.nom);
  statut(`« ${doc.nom} » exporté par téléchargement.`);
}

// --- Aperçu ---
const modulesApercu = {};
let dernierApercuHtml = "";
let pagesSiteApercu = {};
let diapoCourante = 0; let diapoTotal = 0;

async function rendreApercu() {
  synchroniserDepuisEditeur();
  const doc = docActif();
  if (!doc || !TYPES[doc.type].apercu) return;
  const cadre = $("apercu");
  try {
    if (doc.type === "markdown") {
      modulesApercu.md ??= await import("../../packages/editeur/vendor/markdown-outils-18.4.5.js");
      const { marked, DOMPurify } = modulesApercu.md;
      // HTML brut échappé par marked, puis assainissement DOMPurify :
      // aucun script de l'aperçu ne doit s'exécuter.
      marked.use({ renderer: { html: (jeton) => echapperHtml(jeton.text ?? jeton.raw ?? "") } });
      // Icônes SVG en ligne : extraites et assainies par liste blanche
      // avant le rendu, réinjectées après DOMPurify. Le reste du HTML
      // brut du document reste échappé.
      const svg = preparerSvgInline(doc.contenu);
      const brut = await marked.parse(svg.contenu);
      const assaini = typeof DOMPurify?.sanitize === "function" ? DOMPurify.sanitize(brut) : brut;
      dernierApercuHtml = documentMarkdown(svg.restaurer(assaini), doc.nom);
      cadre.setAttribute("sandbox", "");
    } else if (doc.type === "marp") {
      modulesApercu.marp ??= await import("../../packages/editeur/vendor/marp-core-4.4.0.js");
      const polices = new URL("../../packages/editeur/vendor/katex-fonts-0.17.0/", location.href).href;
      const marp = new modulesApercu.marp.Marp({
        html: false,
        emoji: { shortcode: true, unicode: true },
        math: { lib: "katex", katexFontPath: polices },
        script: { source: "inline" },
      });
      // html:false échappe le HTML brut, donc les icônes SVG en ligne
      // sont extraites/assainies avant, puis réinjectées dessinées.
      const svg = preparerSvgInline(doc.contenu);
      const rendu = marp.render(svg.contenu);
      dernierApercuHtml = documentMarp(
        { html: svg.restaurer(rendu.html), css: rendu.css },
        doc.nom, reglages.modeMarp);
      cadre.setAttribute("sandbox", "allow-scripts");
    } else if (doc.type === "latex") {
      modulesApercu.latex ??= await import("../../packages/editeur/vendor/latex-0.13.2.js");
      const latexjs = modulesApercu.latex.latexjs ?? modulesApercu.latex;
      const generateur = new latexjs.HtmlGenerator({ hyphenate: false });
      latexjs.parse(doc.contenu, { generator: generateur });
      const fragment = generateur.domFragment();
      const boite = document.createElement("div");
      boite.append(fragment);
      const baseCss = new URL("../../packages/editeur/vendor/latex-0.13.2/", location.href).href;
      dernierApercuHtml = documentLatex(boite.innerHTML, baseCss, doc.nom);
      cadre.setAttribute("sandbox", "");
    } else if (doc.type === "html") {
      // Aperçu site : même moteur partagé que « Lire le site » du
      // Gestionnaire. Le contenu en cours d'édition fait foi pour la
      // page, les CSS/JS/images/polices voisins sont relus dans le
      // dossier d'origine ; réseau bloqué, cadre isolé.
      const resultat = await construireSiteLocal({
        nom: doc.nom,
        html: doc.contenu,
        baseSegments: [],
        lireRessource: doc.source.parent
          ? lireRessourceDepuisDossier(doc.source.parent) : null,
      });
      dernierApercuHtml = resultat.html;
      pagesSiteApercu = resultat.pages;
      cadre.setAttribute("sandbox", SANDBOX_SITE_LOCAL);
      const problemes = [...resultat.manquantes.map((m) => `manquant : ${m}`),
        ...resultat.bloquees];
      statut(`Aperçu site local : ${resultat.ressources.length} ressource(s) du dossier intégrée(s), réseau bloqué, cadre isolé.`
        + (doc.source.parent ? "" : " Fichier sans dossier d'origine : les ressources voisines sont introuvables.")
        + (problemes.length ? ` Problèmes : ${problemes.join(" ; ")}` : ""));
    }
    cadre.srcdoc = dernierApercuHtml;
    if (doc.type === "latex") {
      statut("Aperçu LaTeX léger : documents simples et formules. TikZ, BibTeX complet et packages arbitraires ne sont pas pris en charge.");
    }
  } catch (erreur) {
    cadre.setAttribute("sandbox", "");
    cadre.srcdoc = documentErreur("Aperçu impossible", erreur?.message ?? String(erreur));
    statut(`Aperçu impossible : ${erreur?.message ?? erreur}`, true);
  }
}

globalThis.addEventListener?.("message", (evenement) => {
  if (evenement.data?.type === "pwavron-site-page"
      && evenement.source === $("apercu").contentWindow) {
    const page = pagesSiteApercu[evenement.data.page];
    if (page) $("apercu").srcdoc = page;
    return;
  }
  if (evenement.data?.type === "pwavron-marp") {
    diapoCourante = evenement.data.courante;
    diapoTotal = evenement.data.total;
    $("diapo-info").textContent = evenement.data.toutes
      ? `${diapoTotal} diapositives`
      : `Diapositive ${diapoCourante + 1} / ${diapoTotal}`;
  }
});
const versDiapo = (type) => $("apercu").contentWindow?.postMessage({ type }, "*");

// --- Exécution ---
let travailleur = null;
let minuteurExecution = null;

function consoleEcrire(texte, erreur = false) {
  const sortie = $("console-sortie");
  sortie.textContent += (sortie.textContent ? "\n" : "") + texte;
  sortie.scrollTop = sortie.scrollHeight;
  if (erreur) statut("Erreur pendant l'exécution, voir la console.", true);
}
function finExecution(message) {
  clearTimeout(minuteurExecution);
  travailleur?.terminate();
  travailleur = null;
  $("arreter").hidden = true;
  $("executer").hidden = !TYPES[docActif()?.type]?.execution;
  if (message) statut(message);
}

async function executer() {
  synchroniserDepuisEditeur();
  const doc = docActif();
  if (!doc) return;
  const execution = TYPES[doc.type].execution;
  if (!execution) return;
  changerVue("console");
  if (execution === "python" && !await modulePythonTelecharge(BASE_PYTHON)) {
    const ok = await confirmer("Télécharger le module Python ?",
      `<p>Python (Pyodide 314.0.8, MPL-2.0) avec matplotlib pèse ${formaterTaille(TAILLE_PYTHON)}. `
      + "Il est téléchargé une fois depuis la bêta Pwavron, aucun CDN, puis utilisable hors connexion. "
      + "Supprimable dans les Réglages.</p>", "Télécharger");
    if (!ok) { statut("Module Python non téléchargé : exécution annulée."); return; }
    try {
      statut("Téléchargement du module Python…");
      await telechargerModulePython(BASE_PYTHON, (fait, total, nom) => {
        statut(`Téléchargement Python : ${formaterTaille(fait)} / ${formaterTaille(total)} (${nom})`);
      });
      majInfoPython();
    } catch (erreur) { signaler(erreur); return; }
  }
  finExecution();
  $("arreter").hidden = false;
  $("executer").hidden = true;
  const entrees = $("console-entrees").value.split("\n").filter((l, i, t) => l !== "" || i < t.length - 1);
  if (execution === "javascript") {
    const url = URL.createObjectURL(new Blob([codeWorkerJavascript()], { type: "text/javascript" }));
    travailleur = new Worker(url);
    minuteurExecution = setTimeout(() => {
      consoleEcrire(`Limite de ${LIMITE_JS_MS / 1000} s dépassée : exécution arrêtée.`, true);
      finExecution("Exécution JavaScript arrêtée (limite de temps).");
    }, LIMITE_JS_MS);
    travailleur.onmessage = (evenement) => {
      const { type, texte } = evenement.data;
      if (type === "termine") finExecution("Exécution JavaScript terminée.");
      else consoleEcrire(texte, type === "erreur");
    };
    travailleur.onerror = (evenement) => {
      consoleEcrire(evenement.message ?? "Erreur du worker.", true);
      finExecution("Exécution JavaScript terminée avec erreur.");
    };
    statut("JavaScript en cours, worker isolé sans réseau…");
    travailleur.postMessage({ code: doc.contenu });
  } else {
    travailleur = new Worker(`python-worker.js?v=${VERSION}`, { type: "module" });
    minuteurExecution = setTimeout(() => {
      consoleEcrire(`Limite de ${LIMITE_PYTHON_MS / 1000} s dépassée : exécution arrêtée.`, true);
      finExecution("Exécution Python arrêtée (limite de temps).");
    }, LIMITE_PYTHON_MS);
    travailleur.onmessage = (evenement) => {
      const { type, texte, image } = evenement.data;
      if (type === "termine") finExecution("Exécution Python terminée.");
      else if (type === "figure") afficherFigure(image);
      else consoleEcrire(texte, type === "erreur");
    };
    travailleur.onerror = (evenement) => {
      consoleEcrire(evenement.message ?? "Erreur du worker Python.", true);
      finExecution("Exécution Python terminée avec erreur.");
    };
    statut("Python en cours, matplotlib inclus, aucun accès aux fichiers réels…");
    travailleur.postMessage({ code: doc.contenu, entrees });
  }
}

function afficherFigure(base64) {
  const figure = document.createElement("figure");
  const img = document.createElement("img");
  img.src = `data:image/png;base64,${base64}`;
  img.alt = "Figure matplotlib";
  const lien = document.createElement("a");
  lien.href = img.src;
  lien.download = "figure-matplotlib.png";
  lien.textContent = "Exporter la figure en PNG";
  figure.append(img, lien);
  $("console-figures").append(figure);
}

// --- Réglages et module Python ---
async function majInfoPython() {
  let telecharge = false;
  try { telecharge = await modulePythonTelecharge(BASE_PYTHON); } catch { /* caches indisponible */ }
  $("python-info").textContent =
    `Pyodide 314.0.8 (CPython 3.14.2, MPL-2.0) + matplotlib 3.10.8 et dépendances : `
    + `${formaterTaille(TAILLE_PYTHON)}, hébergé dans la bêta, aucun CDN, jamais précaché. `
    + (telecharge ? "Module téléchargé, utilisable hors connexion." : "Module non téléchargé.");
  $("python-telecharger").disabled = telecharge;
  $("python-supprimer").disabled = !telecharge;
}

function brancherReglages() {
  $("reglage-police").value = reglages.police;
  $("reglage-retour").checked = reglages.retour;
  $("reglage-numeros").checked = reglages.numeros;
  $("reglage-theme-sombre").checked = reglages.themeSombre;
  $("reglage-apercu-auto").checked = reglages.apercuAuto;
  $("reglage-toc-md").checked = Boolean(reglages.tocMd);
  $("police-valeur").textContent = `${reglages.police} px`;
  $("reglages-bouton").addEventListener("click", () => {
    fermerMenuActions();
    const panneau = $("panneau-reglages");
    panneau.hidden = !panneau.hidden;
    $("reglages-bouton").setAttribute("aria-pressed", String(!panneau.hidden));
    if (!panneau.hidden) { majInfoPython(); $("reglages-fermer").focus(); }
  });
  $("reglages-fermer").addEventListener("click", () => {
    $("panneau-reglages").hidden = true;
    $("reglages-bouton").setAttribute("aria-pressed", "false");
    $("menu-actions").focus();
  });
  $("reglage-police").addEventListener("input", () => {
    reglages.police = Number($("reglage-police").value);
    sauverReglages(); appliquerReglagesEditeur();
  });
  for (const [id, cle] of [["reglage-retour", "retour"], ["reglage-numeros", "numeros"],
    ["reglage-theme-sombre", "themeSombre"], ["reglage-apercu-auto", "apercuAuto"],
    ["reglage-toc-md", "tocMd"]]) {
    $(id).addEventListener("change", () => {
      reglages[cle] = $(id).checked;
      sauverReglages(); appliquerReglagesEditeur(); majTableMatieres();
    });
  }
  $("python-telecharger").addEventListener("click", async () => {
    try {
      statut("Téléchargement du module Python…");
      await telechargerModulePython(BASE_PYTHON, (fait, total, nom) => {
        statut(`Téléchargement Python : ${formaterTaille(fait)} / ${formaterTaille(total)} (${nom})`);
      });
      statut("Module Python téléchargé, utilisable hors connexion.");
      majInfoPython();
    } catch (erreur) { signaler(erreur); }
  });
  $("python-supprimer").addEventListener("click", async () => {
    await supprimerModulePython();
    statut("Module Python supprimé du cache. Il pourra être retéléchargé sur demande.");
    majInfoPython();
  });
}

// --- Boutons principaux ---
function brancherBoutons() {
  $("nouveau").addEventListener("click", async () => {
    const choix = await dialogue({
      titre: "Nouveau fichier",
      corps: `<div class="dialogue-boutons">
        <button type="button" data-action="texte">Texte</button>
        <button type="button" data-action="markdown">Markdown</button>
        <button type="button" data-action="marp">Présentation Marp</button>
        <button type="button" data-action="latex">LaTeX</button>
        <button type="button" data-action="python">Python</button>
        <button type="button" data-action="javascript">JavaScript</button>
        <button type="button" data-action="html">HTML</button>
      </div>`,
      ok: "Fermer",
    });
    if (typeof choix === "string" && TYPES[choix]) {
      nouveauDocument({ nom: nomParDefaut(choix), type: choix, contenu: exemplePour(choix), modifie: true });
      changerVue("edition");
    }
  });
  $("ouvrir").addEventListener("click", ouvrir);
  $("enregistrer").addEventListener("click", enregistrer);
  // Menu trois points groupé partagé : feuille du bas mobile,
  // déroulant bureau, Échap et clic extérieur (packages/core/menu.js).
$("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Éditeur de code", [
      {
        "titre": "Écrire et ouvrir un fichier",
        "etapes": [
          "« Nouveau » en haut crée un fichier, « Ouvrir » en choisit un dans un dossier ou en import.",
          "Chaque fichier ouvert a son onglet. Un point sur l'onglet veut dire : pas encore enregistré.",
          "« Enregistrer » écrit dans le fichier d'origine quand c'est autorisé ; sinon on te propose un autre endroit, jamais d'écrasement en silence."
        ]
      },
      {
        "titre": "Coloration syntaxique",
        "etapes": [
          "Les fichiers reconnus sont colorés : JSON, Python, JavaScript, TypeScript, HTML, CSS, Markdown, LaTeX, Java, C, C++, C#, Rust, Go, Kotlin, Swift, PHP, shell, XML, SVG, YAML, TOML, INI, SQL, Ruby, Lua, Perl et R, en thème clair comme en thème sombre (Réglages).",
          "Un fichier sans extension dont le contenu est du JSON valide est reconnu et coloré comme du JSON.",
          "Le texte brut (.txt, .csv) reste sans coloration, c'est voulu."
        ]
      },
      {
        "titre": "Rechercher et remplacer",
        "etapes": [
          "Touche le bouton loupe dans la seconde barre d'outils, sous Nouveau / Ouvrir / Enregistrer : la barre de recherche s'ouvre, curseur dans le champ.",
          "Écris le texte cherché : le compteur dit combien d'occurrences dans tout le fichier. Les flèches bas et haut vont à l'occurrence suivante ou précédente, même très loin dans un long fichier.",
          "Écris le remplacement dans « Remplacer par », puis « Remplacer » pour l'occurrence courante ou « Tout remplacer » pour toutes. La croix referme la recherche et revient à l'édition."
        ]
      },
      {
        "titre": "Copier tout un long fichier",
        "etapes": [
          "Dans la seconde barre d'outils, à côté de la loupe : le bouton rectangle pointillé sélectionne tout le fichier, le bouton deux pages le copie entier dans le presse-papiers, de la première à la dernière ligne, même les lignes jamais affichées.",
          "Les mêmes actions sont dans le menu trois points, groupe « Édition » : « Tout sélectionner » puis Copier dans le menu système, ou « Copier tout » directement.",
          "L'appui long puis « Tout sélectionner » du menu système marche aussi : si la sélection ne prend que la partie affichée, elle est étendue à tout le fichier."
        ]
      },
      {
        "titre": "Voir le résultat",
        "etapes": [
          "« Aperçu » montre le rendu : Markdown, diapositives Marp, LaTeX, page HTML avec ses fichiers voisins. Pour un fichier Markdown, active « Table des matières » dans les Réglages : touche un titre pour y aller.",
          "« Exécuter » lance le JavaScript ou le Python ici même, résultat dans « Console ». « Arrêter » coupe un programme qui boucle."
        ]
      },
      {
        "titre": "Bon à savoir",
        "etapes": [],
        "note": "Python est un gros module optionnel, environ 27 Mo : il se télécharge seulement si tu le demandes dans les Réglages, puis marche hors connexion. Tout reste sur ton appareil."
      }
  ]);
});
  initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
  $("enregistrer-sous").addEventListener("click", () => {
    fermerMenuActions(); enregistrerSous();
  });
  $("exporter").addEventListener("click", () => {
    fermerMenuActions(); exporter();
  });
  $("vue-edition").addEventListener("click", () => changerVue("edition"));
  $("vue-apercu").addEventListener("click", () => changerVue("apercu"));
  $("vue-console").addEventListener("click", () => changerVue("console"));
  $("executer").addEventListener("click", executer);
  $("arreter").addEventListener("click", () => {
    consoleEcrire("Exécution arrêtée par l'utilisateur.", true);
    finExecution("Exécution arrêtée.");
  });
  $("tout-selectionner").addEventListener("click", () => {
    fermerMenuActions(); toutSelectionner();
  });
  $("copier-tout").addEventListener("click", () => {
    fermerMenuActions(); copierTout();
  });
  $("rechercher-barre").addEventListener("click", ouvrirRecherche);
  $("tout-selectionner-barre").addEventListener("click", toutSelectionner);
  $("copier-tout-barre").addEventListener("click", copierTout);
  $("rechercher").addEventListener("click", () => {
    fermerMenuActions(); ouvrirRecherche();
  });
  $("recherche-champ").addEventListener("input", calculerOccurrences);
  $("recherche-champ").addEventListener("keydown", (evenement) => {
    if (evenement.key === "Enter") {
      evenement.preventDefault();
      allerOccurrence(evenement.shiftKey ? -1 : 1);
    } else if (evenement.key === "Escape") fermerRecherche();
  });
  $("remplacement-champ").addEventListener("keydown", (evenement) => {
    if (evenement.key === "Enter") {
      evenement.preventDefault(); remplacerOccurrence();
    } else if (evenement.key === "Escape") fermerRecherche();
  });
  $("recherche-suivante").addEventListener("click", () => allerOccurrence(1));
  $("recherche-precedente").addEventListener("click", () => allerOccurrence(-1));
  $("remplacer").addEventListener("click", remplacerOccurrence);
  $("tout-remplacer").addEventListener("click", toutRemplacer);
  $("recherche-fermer").addEventListener("click", fermerRecherche);
  for (const [id, mode] of [["mode-marp-une", "une"], ["mode-marp-toutes", "toutes"]]) {
    $(id).addEventListener("click", () => {
      fermerMenuActions();
      reglages.modeMarp = mode;
      sauverReglages();
      majBarres();
      if (vue === "apercu") rendreApercu();
    });
  }
  $("diapo-precedente").addEventListener("click", () => versDiapo("pwavron-marp-precedent"));
  $("diapo-suivante").addEventListener("click", () => versDiapo("pwavron-marp-suivant"));
  $("recharger-apercu").addEventListener("click", () => {
    fermerMenuActions(); rendreApercu();
  });
  $("presenter").addEventListener("click", async () => {
    fermerMenuActions();
    try { await $("zone-apercu").requestFullscreen(); }
    catch { statut("Plein écran refusé par le navigateur ; les boutons Diapositive restent utilisables.", true); }
  });
  $("exporter-html").addEventListener("click", async () => {
    fermerMenuActions();
    await rendreApercu();
    const doc = docActif();
    exporterFichier(new Blob([dernierApercuHtml], { type: "text/html" }),
      doc.nom.replace(/\.[^.]*$/, "") + ".html");
    statut("Aperçu exporté en HTML autonome.");
  });
  $("imprimer").addEventListener("click", async () => {
    fermerMenuActions();
    await rendreApercu();
    try { $("apercu").contentWindow.print(); }
    catch { statut("Impression refusée ici ; exportez en HTML puis imprimez depuis le navigateur.", true); }
  });
  $("console-effacer").addEventListener("click", () => {
    $("console-sortie").textContent = "";
    $("console-figures").replaceChildren();
  });
}

// --- Démarrage : ouverture depuis le Gestionnaire, sinon brouillons ---
async function demarrer() {
  brancherBoutons();
  brancherReglages();
  await demarrerEditeur();
  appliquerReglagesEditeur();
  const demande = lireDemandeInterApp({ action: "editer" });
  const enAttente = demande
    ? { nom: demande.nom, segments: demande.segments, source: demande.source,
        racineNom: demande.racineNom, retour: demande.retour }
    : lireOuvertureEnAttente();
  if (enAttente) {
    try {
      let racine = null;
      if (enAttente.source === "interne") {
        racine = await ouvrirEspaceInterne();
      } else {
        racine = await relireDossierMemorise("gestionnaire-fichiers");
        if (racine && !await demanderAutorisation(racine.handle)) {
          const ok = await confirmer("Autoriser l'accès au dossier ?",
            `<p>Pour ouvrir « ${echapperHtml(enAttente.nom)} » et pouvoir l'enregistrer au même endroit, `
            + "le navigateur demande de redonner l'accès au dossier choisi dans le Gestionnaire de fichiers.</p>",
            "Autoriser");
          if (!ok || !await demanderAutorisation(racine.handle)) racine = null;
        }
      }
      if (racine) {
        const { parent, entree } = await resoudreEntree(racine, enAttente.segments);
        const fichier = await racine.lireFichier(entree);
        nouveauDocument({
          nom: entree.nom, contenu: await fichier.text(),
          source: {
            kind: enAttente.source, parent, segments: enAttente.segments,
            racineNom: racine.nom, modifieLe: fichier.lastModified,
          },
        });
        if (enAttente.retour?.url) {
          $("retour-fichiers").hidden = false;
          $("retour-fichiers").dataset.url = enAttente.retour.url;
        }
        statut(`« ${entree.nom} » ouvert depuis le Gestionnaire de fichiers. Retour dans le menu ⋯.`);
        return;
      }
      statut("Accès au dossier non redonné : fichier non ouvert, rien n'a été modifié.", true);
    } catch (erreur) { signaler(erreur); }
  }
  const brouillons = stockage.lire("brouillons", []);
  if (Array.isArray(brouillons) && brouillons.length) {
    for (const brouillon of brouillons) {
      nouveauDocument({
        nom: brouillon.nom, type: brouillon.type, contenu: brouillon.contenu,
        modifie: Boolean(brouillon.modifie),
      });
    }
    actif = 0;
    afficherOnglets();
    chargerDansEditeur(docActif());
    majBarres();
    statut("Brouillons locaux restaurés. Enregistrer écrira dans l'espace interne ou un dossier choisi.");
    return;
  }
  nouveauDocument({ nom: "bienvenue.md", type: "markdown", contenu: exemplePour("markdown") });
}

$("retour-fichiers").addEventListener("click", async () => {
  fermerMenuActions();
  if (documents.some((doc) => doc.modifie)) {
    const ok = await confirmer("Retourner aux Fichiers ?",
      "<p>Des modifications ne sont pas enregistrées dans le fichier d'origine. Elles restent en brouillon local, mais retourner maintenant peut les faire oublier.</p>",
      "Retourner quand même");
    if (!ok) return;
  }
  location.href = $("retour-fichiers").dataset.url || "../gestionnaire-fichiers/";
});

// « Ouvrir avec » (bureau) et Partager (Android) : consommateur
// launchQueue enregistré dès le démarrage, fichiers livrés après la fin
// du démarrage pour ne pas écraser les brouillons restaurés. Un HTML
// reçu seul s'ouvre en document ; son aperçu reste dans le cadre isolé
// existant, sans réseau ni accès aux données de la suite.
let resoudrePret;
const pretDemarrage = new Promise((resoudre) => { resoudrePret = resoudre; });
brancherOuvertureSysteme("editeur", async ({ fichiers, titre, texte, url, source }) => {
  await pretDemarrage;
  for (const fichier of fichiers) {
    nouveauDocument({
      nom: fichier.name, contenu: await fichier.text(),
      source: { kind: "importe" }, modifie: false,
    });
  }
  if (texte || url) {
    const contenu = [titre && `# ${titre}`, texte, url].filter(Boolean).join("\n\n") + "\n";
    nouveauDocument({ nom: "partage.md", contenu, source: { kind: "importe" }, modifie: true });
  }
  statut(fichiers.length
    ? `${fichiers.length} fichier(s) ouvert(s) depuis ${source === "partage" ? "le menu Partager" : "« Ouvrir avec »"}. Enregistrer écrira dans l'espace interne ou un dossier choisi, sans écrasement silencieux.`
    : "Texte partagé ouvert en nouveau document.");
}, { signaler: (message) => statut(message, true) });

demarrer().finally(() => resoudrePret());
// Garde anti-perte à l'actualisation (retour du 2026-12-31) : état
// interrogé au moment venu, voir packages/core/service-worker.js.
declarerTravailNonEnregistre(() => {
  const modifies = documents.filter((doc) => doc.modifie);
  return modifies.length
    ? { perdu: `modifications non enregistrées de ${modifies.map((d) => `« ${d.nom} »`).join(", ")}`,
        enregistrer: () => enregistrer() }
    : null;
});
enregistrerServiceWorker();
