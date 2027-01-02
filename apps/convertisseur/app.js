// Convertisseur Pwavron bêta : conversion locale multiformats.
// Code original ; moteurs tiers épinglés, inclus par défaut sous 10 Mo.

import { VERSION, libelleCanal } from "../../packages/core/index.js";
import { afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "../../packages/core/menu.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  choisirDossier, choisirFichiers, demanderAutorisation, exporterFichier,
  formaterTaille, memoriserDossier, normaliserErreur, ouvrirEspaceInterne,
  relireDossierMemorise,
  resoudreDossier, resoudreEntree, validerNom,
} from "../../packages/files/index.js";
import { CLE_DEMANDE_INTER_APP, lancerActionInterApp, lireDemandeInterApp }
  from "../../packages/integrations/index.js";
import { brancherOuvertureSysteme } from "../../packages/integrations/ouverture-systeme.js";
import { FORMATS, MODULES, MIME, extensionDe, formatDe, moduleParDefaut, nomSortie, sortiesPour }
  from "../../packages/convertisseur/catalogue.js";
import * as C from "../../packages/convertisseur/conversions.js";
import { convertirMedia as convertirMediaPartage }
  from "../../packages/convertisseur/media-conversion.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("convertisseur");
const CACHE_MODULES = "pwavron-beta-convertisseur-modules-v1";
const CACHE_ARCHIVES = "pwavron-beta-archives-zip2.31.0-7z1.2.0";
const cachePourModule = (id) => id === "archives" ? CACHE_ARCHIVES : CACHE_MODULES;
const LIMITE_FICHIER = 512 * 1024 * 1024;

$("version").textContent = `Canal ${libelleCanal()} · version ${VERSION}`;
$("credits-texte").textContent =
  "Mediabunny et encodeurs MP3/FLAC/AAC (MPL-2.0), ImageMagick via magick-wasm "
  + "(Apache-2.0, délégués LGPL), pdf-lib (MIT), PDF.js (Apache-2.0), "
  + "fflate, PapaParse, js-yaml et nanotar (MIT), zip.js (BSD-3-Clause) "
  + "et 7z-wasm (LGPL-2.1-or-later, lecture RAR seulement). Versions épinglées, "
  + "hébergées localement, aucun CDN. Détail dans docs/CREDITS.md du dépôt."
 + " Intégration système : « Ouvrir avec » sur Chrome et Edge de bureau "
  + "seulement (Android l'ignore pour les PWA), menu Partager sur Android "
  + "après installation ; une réinstallation peut être nécessaire après "
  + "une mise à jour pour que le système écrive les nouvelles associations.";

const file = []; // { fichier, sortie, etat, resultat, element... }
let annulation = false;
let conversionMediaEnCours = null; // { annuler } de la conversion média en cours
let workerMedia = null;
let workerMediaIndisponible = false;
let compteurWorker = 0;
let verrouEcran = null;
let conversionEnCours = false;
const moteurs = {};
let contexteDemande = null;
let sourceChargee = null; // { racine, pile, source, entrees }
let enregistrementEnCours = null;

function statut(message) { $("statut").textContent = message; }
function formaterPoids(octets) {
  return octets >= 1048576 ? `${(octets / 1048576).toFixed(1)} Mo`
    : `${Math.max(1, Math.round(octets / 1024))} Ko`;
}

// ---------- Modules complémentaires ----------

async function moduleInstalle(id) {
  if (id === "base") return true;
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
      const reponse = await fetch(url, { cache: "no-cache", headers: { "x-pwavron-module": "telechargement" } });
      if (!reponse.ok) throw new Error(`Téléchargement impossible (${reponse.status}).`);
      await cache.put(url, reponse);
    }
    statut(`Module ${module.nom} installé, utilisable hors connexion.`);
  } catch (erreur) {
    statut(`Échec : ${erreur.message}`);
  } finally {
    if (bouton) bouton.disabled = false;
    afficherModules();
  }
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
  for (const module of Object.values(MODULES)) {
    if (module.id === "base") continue;
    const installe = await moduleInstalle(module.id);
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
    actions.className = "actions";
    if (!parDefaut) {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.textContent = installe ? "Supprimer" : "Télécharger";
      bouton.addEventListener("click", () =>
        installe ? supprimerModule(module.id) : telechargerModule(module.id, bouton));
      actions.append(bouton);
    }
    bloc.append(infos, actions);
    zone.append(bloc);
  }
}

async function moteur(id) {
  if (moteurs[id]) return moteurs[id];
  if (!(await moduleInstalle(id))) {
    if (moduleParDefaut(MODULES[id])) await telechargerModule(id, null);
    if (!(await moduleInstalle(id))) {
      ouvrirPanneau("modules");
      throw new Error(moduleParDefaut(MODULES[id])
        ? `Module inclus « ${MODULES[id].nom} » manquant. Rouvre l'application en ligne pour terminer son installation, puis relance.`
        : `Module optionnel « ${MODULES[id].nom} » requis (${formaterPoids(MODULES[id].poidsOctets)}). Télécharge-le dans Modules, puis relance.`);
    }
  }
  const url = new URL(MODULES[id].fichiers[0], location.href);
  moteurs[id] = await import(url.href);
  return moteurs[id];
}

// ---------- Panneaux ----------

function ouvrirPanneau(nom) {
  for (const autre of ["catalogue", "modules"]) {
    const ouvert = autre === nom && $(`panneau-${autre}`).hidden;
    $(`panneau-${autre}`).hidden = !ouvert;
    $(`${autre}-bouton`).setAttribute("aria-pressed", String(ouvert));
  }
  if (nom === "modules" && !$("panneau-modules").hidden) afficherModules();
}
function fermerMenuPlus() {
  $("panneau-menu").hidden = true;
  $("menu-plus-bouton").setAttribute("aria-expanded", "false");
}
// Menu trois points groupé partagé : réglages de conversion, Formats et
// Modules en feuille du bas mobile (packages/core/menu.js). Les champs
// de réglage ne referment pas le menu, seules les actions le font.
$("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Convertisseur", [
      {
        "titre": "Convertir un fichier",
        "etapes": [
          "Touche « Importer » et choisis ton fichier, par exemple une photo WebP ou un son Opus. Tu peux aussi le déposer sur la page.",
          "Choisis le format de sortie proposé pour ce fichier, par exemple PNG ou MP3.",
          "Touche « Convertir », puis enregistre le résultat où tu veux. L'original ne bouge pas."
        ]
      },
      {
        "titre": "Plusieurs fichiers, archives, réglages",
        "etapes": [
          "Ajoute autant de fichiers que tu veux : ils se convertissent à la file, et tu peux annuler en cours de route.",
          "Les archives ZIP, 7z, TAR et GZIP se convertissent entre elles, mot de passe compris quand le format le permet.",
          "Le menu trois points règle qualité, taille et débit, et « Formats pris en charge » dit exactement ce qui est possible."
        ]
      },
      {
        "titre": "Longues conversions, arrière-plan",
        "etapes": [
          "Touche « Convertir » : la conversion tourne dans un fil séparé, l'écran reste libre et la barre montre le temps écoulé et le temps restant estimé.",
          "Pendant la conversion, l'écran est gardé allumé si ton navigateur l'autorise. Laisse l'application ouverte, écran allumé, pour les longues conversions.",
          "Tu peux passer à une autre application : la conversion continue tant qu'Android ne gèle pas Pwavron. Si le système la gèle ou la tue, elle repartira de zéro au retour, aucun résultat partiel n'est gardé.",
          "Touche « Annuler » pour arrêter tout de suite. Si les notifications sont déjà autorisées, une notification prévient quand c'est terminé, application en arrière-plan."
        ]
      },
      {
        "titre": "Bon à savoir",
        "etapes": [],
        "note": "Aucun fichier n'est envoyé : tout se convertit sur ton appareil. La mise en page Office compliquée n'est pas reproduite à l'identique, et certains sons ou vidéos dépendent de ce que ton navigateur sait lire."
      }
  ]);
});
initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
$("catalogue-bouton").addEventListener("click", () => {
  fermerMenuPlus(); ouvrirPanneau("catalogue");
});
$("modules-bouton").addEventListener("click", () => {
  fermerMenuPlus(); ouvrirPanneau("modules");
});
$("catalogue-fermer").addEventListener("click", () => ouvrirPanneau("catalogue"));
$("modules-fermer").addEventListener("click", () => ouvrirPanneau("modules"));

(function remplirCatalogue() {
  const zone = $("catalogue");
  const familles = [...new Set(FORMATS.map((f) => f.famille))];
  for (const famille of familles) {
    const titre = document.createElement("h3");
    titre.textContent = famille;
    const liste = document.createElement("ul");
    const vus = new Set();
    for (const format of FORMATS.filter((f) => f.famille === famille)) {
      if (vus.has(format.nom)) continue;
      vus.add(format.nom);
      const item = document.createElement("li");
      const sorties = sortiesPour(`x.${format.ext}`).map((s) =>
        `${s.ext}${s.module !== "base" ? ` (${MODULES[s.module].nom}, ${formaterPoids(MODULES[s.module].poidsOctets)})` : ""}${s.note ? ` — ${s.note}` : ""}`);
      item.textContent = `${format.nom} → ${sorties.join(", ")}`;
      liste.append(item);
    }
    zone.append(titre, liste);
  }
  const note = document.createElement("p");
  note.className = "doux";
  note.textContent = "Bureautique : conversion légère du contenu (texte, tableaux) entre "
    + "LibreOffice, Microsoft et PDF ; la mise en page complexe n'est pas fidèlement "
    + "reproduite. Un moteur LibreOffice complet en WebAssembly reste à intégrer.";
  zone.append(note);
})();

// ---------- File de fichiers ----------

function ajouterFichiers(fichiers) {
  for (const fichier of fichiers) {
    const format = formatDe(fichier.name);
    const sorties = sortiesPour(fichier.name);
    const element = { fichier, format, sorties, sortie: sorties[0]?.ext ?? "",
      etat: format ? "Prêt" : "Format non pris en charge", resultat: null };
    file.push(element);
  }
  afficherFile();
  statut(file.length ? `${file.length} fichier(s) dans la file.` : "");
}

function afficherFile() {
  const zone = $("file");
  zone.replaceChildren();
  file.forEach((element, index) => {
    const li = document.createElement("li");
    li.className = "element";
    const gauche = document.createElement("div");
    const nom = document.createElement("div");
    nom.className = "nom"; nom.textContent = element.fichier.name;
    const infos = document.createElement("div");
    infos.className = "infos";
    infos.textContent = `${formaterTaille(element.fichier.size)}${element.format ? ` · ${element.format.nom}` : ""}`;
    const etat = document.createElement("div");
    etat.className = `etat${element.etat.startsWith("Terminé") ? " ok" : element.etat.startsWith("Erreur") ? " erreur" : ""}`;
    etat.textContent = element.etat;
    element._etatEl = etat;
    gauche.append(nom, infos, etat);
    const droite = document.createElement("div");
    droite.className = "actions";
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Format de sortie pour ${element.fichier.name}`);
    for (const sortie of element.sorties) {
      const option = document.createElement("option");
      option.value = sortie.ext;
      option.textContent = `→ ${sortie.ext}${sortie.module !== "base" ? " *" : ""}`;
      select.append(option);
    }
    select.value = element.sortie;
    select.disabled = !element.sorties.length;
    select.addEventListener("change", () => { element.sortie = select.value; });
    droite.append(select);
    if (element.resultat) {
      const enregistrer = document.createElement("button");
      enregistrer.type = "button";
      enregistrer.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 3v5h8V3M8 21v-7h8v7"/></svg><span>Enregistrer</span>';
      enregistrer.title = "Enregistrer dans la destination choisie";
      enregistrer.setAttribute("aria-label", `Enregistrer ${element.resultat.nom}`);
      enregistrer.addEventListener("click", () => preparerEnregistrement(element));
      const telecharger = document.createElement("button");
      telecharger.type = "button";
      telecharger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3"/></svg><span>Télécharger</span>';
      telecharger.title = "Télécharger le résultat";
      telecharger.setAttribute("aria-label", `Télécharger ${element.resultat.nom}`);
      telecharger.addEventListener("click", () => {
        exporterFichier(element.resultat.blob, element.resultat.nom);
        element.resultatEnregistre = true;
      });
      droite.append(enregistrer, telecharger);
    }
    if (["Images", "Vidéo"].includes(element.format?.famille)) {
      const editer = document.createElement("button");
      editer.type = "button"; editer.textContent = "Éditer média";
      editer.title = "Ouvrir dans l’Éditeur photo et vidéo";
      editer.addEventListener("click", async () => {
        try {
          const interne = await ouvrirEspaceInterne();
          const dossier = await interne.sousDossier("Media-edites", { creer: true });
          const source = element.resultat
            ? new File([element.resultat.blob], element.resultat.nom) : element.fichier;
          let nom = source.name, n = 2;
          while (await dossier.existe(nom)) nom = source.name.replace(/(\.[^.]+)?$/, ` (${n++})$1`);
          await dossier.ecrireFichier(nom, source);
          lancerActionInterApp("editer-media", [{ nom, kind: "file", segments: ["Media-edites", nom] }], {
            source: "interne", racineNom: "Pwavron", pile: ["Media-edites"],
            retour: { app: "convertisseur", url: "../convertisseur/", pile: [] },
          });
        } catch (erreur) { statut(normaliserErreur(erreur).message); }
      });
      droite.append(editer);
    }
    const retirer = document.createElement("button");
    retirer.type = "button";
    retirer.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg><span>Retirer</span>';
    retirer.title = "Retirer de la file";
    retirer.setAttribute("aria-label", `Retirer ${element.fichier.name}`);
    retirer.addEventListener("click", () => { file.splice(index, 1); afficherFile(); });
    droite.append(retirer);
    li.append(gauche, droite);
    element._barreEl = null;
    if (element.progression != null && element.progression < 1) {
      const barre = document.createElement("progress");
      barre.max = 1; barre.value = element.progression;
      barre.setAttribute("aria-label", `Progression de ${element.fichier.name}`);
      element._barreEl = barre;
      li.append(barre);
    }
    zone.append(li);
  });
  $("convertir").disabled = !file.some((e) => e.sorties.length);
  $("vider").disabled = !file.length;
}

$("choisir").addEventListener("click", () => $("entree-fichiers").click());
$("entree-fichiers").addEventListener("change", (evenement) => {
  ajouterFichiers([...evenement.target.files]);
  evenement.target.value = "";
});
const zoneDepot = $("zone-depot");
zoneDepot.addEventListener("click", () => $("entree-fichiers").click());
for (const type of ["dragover", "dragenter"]) {
  zoneDepot.addEventListener(type, (e) => { e.preventDefault(); zoneDepot.classList.add("survol"); });
}
for (const type of ["dragleave", "drop"]) {
  zoneDepot.addEventListener(type, (e) => { e.preventDefault(); zoneDepot.classList.remove("survol"); });
}
zoneDepot.addEventListener("drop", (e) => ajouterFichiers([...e.dataTransfer.files]));
$("vider").addEventListener("click", () => { file.length = 0; afficherFile(); statut("File vidée."); });
$("annuler").addEventListener("click", async () => {
  annulation = true;
  statut("Annulation demandée…");
  try { await conversionMediaEnCours?.annuler(); } catch { /* déjà finie */ }
});

const qualite = $("qualite");
function afficherQualite() { $("qualite-valeur").textContent = `${qualite.value} %`; }
qualite.value = stockage.lire("qualite", 85);
afficherQualite();
qualite.addEventListener("input", () => {
  afficherQualite();
  stockage.ecrire("qualite", Number(qualite.value));
});

// ---------- Conversions ----------

async function convertir(element) {
  const { fichier, sortie } = element;
  if (fichier.size > LIMITE_FICHIER) throw new Error("Fichier trop volumineux (512 Mo max).");
  const ext = extensionDe(fichier.name);
  const famille = element.format.famille;
  const definition = element.sorties.find((s) => s.ext === sortie);
  const debutConversion = Date.now();
  let dernierAffichage = 0;
  const progres = (p) => {
    element.progression = p;
    const maintenant = Date.now();
    if (p < 1 && maintenant - dernierAffichage < 200) return;
    dernierAffichage = maintenant;
    // Mise à jour en place, jamais de reconstruction de la liste :
    // la progression arrive à chaque paquet audio, reconstruire le
    // DOM à chaque fois était le vrai frein de la conversion.
    if (!element._barreEl && p < 1) afficherFile();
    if (element._barreEl) element._barreEl.value = p;
    if (element._etatEl) {
      const ecoule = (maintenant - debutConversion) / 1000;
      const restant = p > 0.02 ? ecoule * (1 - p) / p : null;
      element._etatEl.textContent = `Conversion en cours… ${Math.round(p * 100)} %`
        + ` · ${formaterSecondes(ecoule)} écoulées`
        + (restant != null && p < 1 ? ` · environ ${formaterSecondes(restant)} restantes` : "");
    }
  };

  if (famille === "Images" && definition.module === "base") {
    return convertirImageCanvas(fichier, sortie);
  }
  if (famille === "Images" && sortie === "pdf") {
    return imageVersPdf(fichier);
  }
  if (famille === "Images") return convertirImageMagick(fichier, sortie);
  if (famille === "Audio" || famille === "Vidéo") {
    return convertirMedia(fichier, sortie, progres);
  }
  const formatsArchives = ["zip", "7z", "tar", "tar.gz", "gz", "rar"];
  if (formatsArchives.includes(ext) && formatsArchives.includes(sortie)) {
    return convertirArchive(fichier, sortie);
  }
  if (ext === "pdf") return convertirPdf(fichier, sortie, progres);
  if (sortie === "pdf") return texteVersPdf(await texteDuFichier(fichier, ext), fichier.name);
  return convertirDonneesDocuments(fichier, ext, sortie);
}

async function texteDuFichier(fichier, ext) {
  if (["docx", "odt", "odp", "pptx", "epub"].includes(ext)) {
    const libs = await moteur("donnees");
    return C.extraireTexteBureautique(new Uint8Array(await fichier.arrayBuffer()), ext, libs.fflate);
  }
  if (ext === "rtf") return C.rtfVersTexte(await fichier.text());
  if (ext === "html" || ext === "htm") return C.htmlVersTexte(await fichier.text());
  return fichier.text();
}

async function convertirDonneesDocuments(fichier, ext, sortie) {
  const libs = await moteur("donnees");
  const { fflate } = libs;
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const texte = new TextDecoder().decode(octets);
  const blob = (donnees, type) => new Blob([donnees], { type });

  // Données
  if (["json", "ndjson", "csv", "tsv", "xml", "yaml", "yml"].includes(ext)
      && ["json", "ndjson", "csv", "tsv", "xml", "yaml"].includes(sortie)) {
    return blob(await C.convertirDonnees(texte, ext, sortie, libs), MIME[sortie]);
  }
  // Archives
  if (["zip", "tar", "gz"].includes(ext) || ["zip", "tar", "tar.gz", "gz"].includes(sortie)) {
    let entrees;
    if (ext === "zip") entrees = C.lireZip(octets, fflate);
    else if (ext === "tar") entrees = C.lireTar(octets);
    else if (ext === "gz") {
      const brut = fflate.gunzipSync(octets);
      entrees = sortie === "tar"
        ? [{ nom: fichier.name.replace(/\.gz$/i, ""), donnees: brut }]
        : C.lireTar(brut);
    } else entrees = [{ nom: fichier.name, donnees: octets }];
    if (sortie === "zip") return blob(C.ecrireZip(entrees, fflate), MIME.zip);
    if (sortie === "tar") return blob(C.ecrireTar(entrees), MIME.tar);
    if (sortie === "tar.gz") return blob(fflate.gzipSync(C.ecrireTar(entrees)), MIME.gz);
    if (sortie === "gz") return blob(fflate.gzipSync(entrees[0]?.donnees ?? octets), MIME.gz);
  }
  // Tableurs
  if (["xlsx", "ods"].includes(ext) || ["xlsx", "ods"].includes(sortie)) {
    let lignes;
    if (["xlsx", "ods"].includes(ext)) lignes = C.extraireTableur(octets, ext, fflate);
    else if (ext === "csv" || ext === "tsv") {
      lignes = libs.Papa.parse(texte, { delimiter: ext === "tsv" ? "\t" : "" }).data;
    } else {
      const valeur = ext === "json" ? JSON.parse(texte) : libs.yaml.load(texte);
      lignes = C.versLignes(valeur);
    }
    if (sortie === "xlsx") return blob(C.creerXlsx(lignes, fflate), MIME.xlsx);
    if (sortie === "ods") return blob(C.creerOds(lignes, fflate), MIME.ods);
    if (sortie === "csv" || sortie === "tsv") {
      return blob(libs.Papa.unparse(lignes, { delimiter: sortie === "tsv" ? "\t" : "," }), MIME[sortie]);
    }
    if (sortie === "json") return blob(JSON.stringify(C.lignesVersObjets(lignes), null, 2), MIME.json);
    if (sortie === "yaml") return blob(libs.yaml.dump(C.lignesVersObjets(lignes)), MIME.yaml);
    if (sortie === "xml") return blob(await C.convertirDonnees(
      JSON.stringify(C.lignesVersObjets(lignes)), "json", "xml", libs), MIME.xml);
    if (sortie === "html") {
      const corps = lignes.map((l) => `<tr>${l.map((c) => `<td>${C.echapperXml(c)}</td>`).join("")}</tr>`).join("");
      return blob(`<!doctype html><html lang="fr"><meta charset="utf-8"><table>${corps}</table></html>`, MIME.html);
    }
  }
  // Documents et texte
  const contenu = await texteDuFichier(fichier, ext);
  if (sortie === "txt") return blob(contenu, MIME.txt);
  if (sortie === "md") {
    return blob(ext === "html" || ext === "htm" ? C.htmlVersMarkdown(texte) : contenu, MIME.md);
  }
  if (sortie === "html") {
    const corps = ext === "md" || ext === "markdown"
      ? C.markdownVersHtmlSimple(contenu)
      : contenu.split(/\n{2,}/).map((p) => `<p>${C.echapperXml(p)}</p>`).join("\n");
    return blob(`<!doctype html><html lang="fr"><meta charset="utf-8"><title>${C.echapperXml(fichier.name)}</title><body>${corps}</body></html>`, MIME.html);
  }
  if (sortie === "docx") return blob(C.creerDocx(contenu, fflate), MIME.docx);
  if (sortie === "odt") return blob(C.creerOdt(contenu, fflate), MIME.odt);
  if (sortie === "rtf") return blob(C.texteVersRtf(contenu), MIME.rtf);
  if (sortie === "epub") return blob(C.creerEpub(contenu, fichier.name, fflate), MIME.epub);
  throw new Error(`Conversion ${ext} → ${sortie} non prise en charge.`);
}

// Images via canvas natif.
async function chargerImage(fichier) {
  const bitmap = await createImageBitmap(fichier).catch(async () => {
    const url = URL.createObjectURL(fichier);
    try {
      const img = new Image();
      await new Promise((resoudre, rejeter) => {
        img.onload = resoudre; img.onerror = rejeter; img.src = url;
      });
      return img;
    } finally { URL.revokeObjectURL(url); }
  });
  const largeurMax = Number($("largeur-max").value);
  const largeur0 = bitmap.width, hauteur0 = bitmap.height;
  const echelle = largeurMax && largeur0 > largeurMax ? largeurMax / largeur0 : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(largeur0 * echelle));
  canvas.height = Math.max(1, Math.round(hauteur0 * echelle));
  const contexte = canvas.getContext("2d");
  if (["jpg", "bmp"].includes(extensionDe(fichier.name)) === false) {
    contexte.fillStyle = "#ffffff";
    contexte.fillRect(0, 0, canvas.width, canvas.height);
  }
  contexte.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function convertirImageCanvas(fichier, sortie) {
  const canvas = await chargerImage(fichier);
  const qualiteValeur = Number(qualite.value) / 100;
  if (sortie === "bmp" || sortie === "ico") {
    const contexte = canvas.getContext("2d");
    const pixels = contexte.getImageData(0, 0, canvas.width, canvas.height);
    if (sortie === "bmp") return new Blob([encoderBmp(pixels)], { type: MIME.bmp });
    const png = await new Promise((r) => canvas.toBlob(r, "image/png"));
    return new Blob([encoderIco(new Uint8Array(await png.arrayBuffer()),
      canvas.width, canvas.height)], { type: MIME.ico });
  }
  const type = MIME[sortie];
  const blob = await new Promise((r) => canvas.toBlob(r, type, qualiteValeur));
  if (!blob || blob.type !== type) {
    throw new Error(`Ce navigateur ne sait pas encoder en ${sortie}. Essaie le module Images avancées.`);
  }
  return blob;
}

function encoderBmp(pixels) {
  const { width: largeur, height: hauteur, data } = pixels;
  const ligne = Math.ceil(largeur * 3 / 4) * 4;
  const taille = 54 + ligne * hauteur;
  const tampon = new ArrayBuffer(taille);
  const vue = new DataView(tampon);
  const octets = new Uint8Array(tampon);
  octets.set([0x42, 0x4d]);
  vue.setUint32(2, taille, true); vue.setUint32(10, 54, true);
  vue.setUint32(14, 40, true); vue.setInt32(18, largeur, true);
  vue.setInt32(22, -hauteur, true); vue.setUint16(26, 1, true);
  vue.setUint16(28, 24, true); vue.setUint32(34, ligne * hauteur, true);
  for (let y = 0; y < hauteur; y++) {
    for (let x = 0; x < largeur; x++) {
      const source = (y * largeur + x) * 4;
      const cible = 54 + y * ligne + x * 3;
      octets[cible] = data[source + 2];
      octets[cible + 1] = data[source + 1];
      octets[cible + 2] = data[source];
    }
  }
  return octets;
}

function encoderIco(png, largeur, hauteur) {
  const tampon = new ArrayBuffer(6 + 16 + png.length);
  const vue = new DataView(tampon);
  const octets = new Uint8Array(tampon);
  vue.setUint16(2, 1, true); vue.setUint16(4, 1, true);
  octets[6] = largeur >= 256 ? 0 : largeur;
  octets[7] = hauteur >= 256 ? 0 : hauteur;
  vue.setUint16(10, 1, true); vue.setUint16(12, 32, true);
  vue.setUint32(14, png.length, true); vue.setUint32(18, 22, true);
  octets.set(png, 22);
  return octets;
}

async function convertirImageMagick(fichier, sortie) {
  const magick = await moteur("images");
  if (!moteurs.imagesPret) {
    const wasm = await (await fetch(new URL(MODULES.images.fichiers[1], location.href))).arrayBuffer();
    await magick.initializeImageMagick(new Uint8Array(wasm));
    moteurs.imagesPret = true;
  }
  const formats = { avif: "Avif", gif: "Gif", tiff: "Tiff", heic: "Heic",
    png: "Png", jpg: "Jpeg", webp: "WebP", bmp: "Bmp", ico: "Ico" };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const resultat = magick.ImageMagick.read(octets, (image) => {
    image.quality = Number(qualite.value);
    const largeurMax = Number($("largeur-max").value);
    if (largeurMax && image.width > largeurMax) {
      image.resize(largeurMax, Math.round(image.height * largeurMax / image.width));
    }
    return image.write(magick.MagickFormat[formats[sortie]], (donnees) => donnees.slice());
  });
  return new Blob([resultat], { type: MIME[sortie] });
}

// Audio et vidéo via Mediabunny, dans un Web Worker quand c'est
// possible : l'interface reste libre, la conversion continue page
// masquée tant qu'Android ne gèle pas l'application. Repli fil
// principal, même code partagé, si le worker ne démarre pas.
function formaterSecondes(secondes) {
  const total = Math.max(0, Math.round(secondes));
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const reste = total % 60;
  if (minutes < 60) return reste ? `${minutes} min ${reste} s` : `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

async function convertirMedia(fichier, sortie, progres) {
  const bitrate = Number($("debit").value);
  if (sortie === "gif") {
    const media = await moteur("media");
    media.registerMp3Encoder();
    media.registerFlacEncoder();
    media.registerAacEncoder();
    return videoVersGif(media, fichier, progres);
  }
  if (!workerMediaIndisponible && typeof Worker !== "undefined") {
    try {
      return await convertirMediaWorker(fichier, sortie, bitrate, progres);
    } catch (erreur) {
      if (erreur.code !== "worker-indisponible") throw erreur;
      workerMediaIndisponible = true;
      statut("Fil séparé indisponible ici : conversion sur le fil principal, laisse l'écran allumé.");
    }
  }
  const media = await moteur("media");
  media.registerMp3Encoder();
  media.registerFlacEncoder();
  media.registerAacEncoder();
  const controle = {};
  conversionMediaEnCours = controle;
  try {
    const buffer = await convertirMediaPartage(media, fichier, sortie, {
      bitrate, controle, onProgress: progres,
    });
    return new Blob([buffer], { type: MIME[sortie] });
  } finally {
    if (conversionMediaEnCours === controle) conversionMediaEnCours = null;
  }
}

function convertirMediaWorker(fichier, sortie, bitrate, progres) {
  return new Promise((resoudre, rejeter) => {
    let worker;
    try {
      workerMedia ??= new Worker(
        new URL("../../packages/convertisseur/media-worker.js", import.meta.url),
        { type: "module" });
      worker = workerMedia;
    } catch (erreur) {
      const echec = new Error(`Worker indisponible : ${erreur.message}`);
      echec.code = "worker-indisponible";
      rejeter(echec);
      return;
    }
    const id = ++compteurWorker;
    let demarre = false;
    const controle = {
      annuler: async () => { worker.postMessage({ type: "annuler", id }); },
    };
    conversionMediaEnCours = controle;
    const nettoyer = () => {
      worker.removeEventListener("message", surMessage);
      worker.removeEventListener("error", surErreur);
      if (conversionMediaEnCours === controle) conversionMediaEnCours = null;
    };
    const surErreur = (evenement) => {
      nettoyer();
      const echec = new Error(evenement.message || "Le fil de conversion a échoué.");
      // Échec avant démarrage : repli possible. Après, on le dit.
      echec.code = demarre ? "conversion" : "worker-indisponible";
      if (!demarre) { try { worker.terminate(); } catch { /* rien */ } workerMedia = null; }
      rejeter(echec);
    };
    const surMessage = (evenement) => {
      const message = evenement.data ?? {};
      if (message.id !== id) return;
      if (message.type === "demarre") demarre = true;
      else if (message.type === "progression") progres(message.progression, message.secondes);
      else if (message.type === "termine") {
        nettoyer();
        resoudre(new Blob([message.buffer], { type: MIME[sortie] }));
      } else if (message.type === "erreur") {
        nettoyer();
        const echec = new Error(message.message);
        echec.code = message.code;
        rejeter(echec);
      }
    };
    worker.addEventListener("message", surMessage);
    worker.addEventListener("error", surErreur);
    // Le File est transmis par référence, sans copie de ses octets ;
    // le résultat revient en tampon transféré, sans copie non plus.
    worker.postMessage({ type: "convertir", id, fichier, sortie, bitrate });
  });
}

async function videoVersGif(media, fichier, progres) {
  const input = new media.Input({ source: new media.BlobSource(fichier), formats: media.ALL_FORMATS });
  const piste = await input.getPrimaryVideoTrack();
  if (!piste) throw new Error("Aucune piste vidéo dans ce fichier.");
  const duree = Math.min(await input.computeDuration(), 30);
  const largeur = Math.min(piste.displayWidth, 480);
  const hauteur = Math.round(piste.displayHeight * largeur / piste.displayWidth);
  const sink = new media.VideoSampleSink(piste);
  const frames = [];
  const pas = 0.1;
  for (let t = 0; t < duree; t += pas) {
    if (annulation) throw new Error("Annulé.");
    const echantillon = await sink.getSample(t);
    if (!echantillon) continue;
    const canvas = document.createElement("canvas");
    canvas.width = largeur; canvas.height = hauteur;
    echantillon.draw(canvas.getContext("2d"), 0, 0, largeur, hauteur);
    echantillon.close();
    frames.push(canvas.getContext("2d").getImageData(0, 0, largeur, hauteur).data);
    progres(t / duree);
  }
  if (!frames.length) throw new Error("Aucune image extraite de la vidéo.");
  return new Blob([C.encoderGif(frames, largeur, hauteur, 10)], { type: MIME.gif });
}

// PDF.
async function moteurPdf() {
  const pdf = await moteur("pdf");
  if (!moteurs.pdfjs) {
    moteurs.pdfjs = await import(new URL(MODULES.pdf.fichiers[1], location.href).href);
    moteurs.pdfjs.GlobalWorkerOptions.workerSrc =
      new URL(MODULES.pdf.fichiers[2], location.href).href;
  }
  return { pdfLib: pdf.PDFLib, pdfjs: moteurs.pdfjs };
}

async function texteVersPdf(texte, titre) {
  const { pdfLib } = await moteurPdf();
  const document_ = await pdfLib.PDFDocument.create();
  const police = await document_.embedFont(pdfLib.StandardFonts.Helvetica);
  const lignes = [];
  for (const paragraphe of String(texte).split(/\n/)) {
    let ligne = "";
    for (const mot of paragraphe.split(/\s+/)) {
      const essai = ligne ? `${ligne} ${mot}` : mot;
      const propre = essai.replace(/[^\x20-\x7eàâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœæŒÆ'’«»€]/g, "?");
      if (police.widthOfTextAtSize(propre, 11) > 500 && ligne) { lignes.push(ligne); ligne = mot; }
      else ligne = essai;
    }
    lignes.push(ligne);
  }
  let page = document_.addPage([595, 842]);
  let y = 800;
  for (const ligne of lignes) {
    if (y < 50) { page = document_.addPage([595, 842]); y = 800; }
    const propre = ligne.replace(/[^\x20-\x7eàâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœæŒÆ'’«»€]/g, "?");
    page.drawText(propre, { x: 48, y, size: 11, font: police });
    y -= 15;
  }
  document_.setTitle(titre);
  return new Blob([await document_.save()], { type: MIME.pdf });
}

async function imageVersPdf(fichier) {
  const { pdfLib } = await moteurPdf();
  const canvas = await chargerImage(fichier);
  const png = await new Promise((r) => canvas.toBlob(r, "image/png"));
  const document_ = await pdfLib.PDFDocument.create();
  const image = await document_.embedPng(await png.arrayBuffer());
  const page = document_.addPage([image.width, image.height]);
  page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  return new Blob([await document_.save()], { type: MIME.pdf });
}

async function convertirPdf(fichier, sortie, progres) {
  const { pdfjs } = await moteurPdf();
  const donnees = new Uint8Array(await fichier.arrayBuffer());
  const document_ = await pdfjs.getDocument({ data: donnees }).promise;
  if (sortie === "txt" || sortie === "md" || sortie === "docx" || sortie === "odt") {
    const pages = [];
    for (let n = 1; n <= document_.numPages; n++) {
      if (annulation) throw new Error("Annulé.");
      const page = await document_.getPage(n);
      const contenu = await page.getTextContent();
      pages.push(contenu.items.map((item) => item.str).join(" "));
      progres(n / document_.numPages);
    }
    const texte = pages.join("\n\n") + "\n";
    if (sortie === "txt" || sortie === "md") return new Blob([texte], { type: MIME[sortie] });
    const libs = await moteur("donnees");
    return new Blob([sortie === "docx" ? C.creerDocx(texte, libs.fflate)
      : C.creerOdt(texte, libs.fflate)], { type: MIME[sortie] });
  }
  // Images par page, livrées en ZIP.
  const entrees = [];
  for (let n = 1; n <= document_.numPages; n++) {
    if (annulation) throw new Error("Annulé.");
    const page = await document_.getPage(n);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    const blob = await new Promise((r) => canvas.toBlob(r, MIME[sortie], Number(qualite.value) / 100));
    entrees.push({ nom: `page-${String(n).padStart(3, "0")}.${sortie}`,
      donnees: new Uint8Array(await blob.arrayBuffer()) });
    progres(n / document_.numPages);
  }
  return new Blob([C.ecrireZipStocke(entrees)], { type: MIME.zip });
}


// ---------- Intégrations Gestionnaire de fichiers ----------

async function racinePourSource(source, { demander = false } = {}) {
  if (source === "interne") return ouvrirEspaceInterne();
  if (source === "autre") {
    const dossier = await choisirDossier({ id: "pwavron-fichiers" });
    if (!dossier) throw new Error("Choix du dossier annulé.");
    await memoriserDossier("gestionnaire-fichiers", dossier.handle);
    return dossier;
  }
  const racine = await relireDossierMemorise("gestionnaire-fichiers");
  if (!racine) throw new Error("Aucun dossier du Gestionnaire n'est mémorisé. Ouvre-le d'abord dans le Gestionnaire de fichiers.");
  if (!await demanderAutorisation(racine.handle)) {
    if (!demander) throw new Error("Autorisation du dossier à redonner : touche « Fichiers » puis « Dossier du Gestionnaire ».");
    throw new Error("Autorisation refusée pour le dossier du Gestionnaire.");
  }
  return racine;
}

async function chargerDemande(demande, { demander = false } = {}) {
  const racine = await racinePourSource(demande.source, { demander });
  const fichiers = [];
  for (const info of demande.entrees ?? []) {
    const { entree } = await resoudreEntree(racine, info.segments);
    if (entree.kind !== "file") continue;
    fichiers.push(await racine.lireFichier(entree));
  }
  if (!fichiers.length) throw new Error("Aucun fichier chargeable dans la demande du Gestionnaire.");
  ajouterFichiers(fichiers);
  contexteDemande = demande;
  sourceChargee = { racine, pile: demande.pile ?? [], source: demande.source };
  if (demande.source === "reel") $("destination").value = "gestionnaire";
  else if (demande.source === "interne") $("destination").value = "interne";
  $("barre-retour").hidden = false;
  $("retour-info").textContent = `${fichiers.length} fichier(s) chargé(s) depuis ${demande.racineNom || "le Gestionnaire"}.`;
  $("retour-gestionnaire").href = demande.retour?.url ?? "../gestionnaire-fichiers/";
  try { localStorage.removeItem(CLE_DEMANDE_INTER_APP); } catch { /* sans gravité */ }
  statut(`${fichiers.length} fichier(s) chargé(s) depuis le Gestionnaire. Choisis les formats de sortie puis Convertir.`);
}

const DOSSIERS_IGNORES = new Set([".git", "node_modules", "System Volume Information", "$RECYCLE.BIN", ".pwavron-corbeille"]);
async function listerRecursif(racine, pile = [], limite = 500, { surEntree = null, signal = null } = {}) {
  const resultat = [];
  let vus = 0, tronque = false;
  async function visiter(segments, profondeur) {
    if (signal?.aborted || resultat.length >= limite) return;
    if (profondeur > 12) { tronque = true; return; }
    const dossier = await resoudreDossier(racine, segments);
    const entrees = await dossier.lister({ metadonnees: false, signal });
    const ordonnees = [...entrees].sort((a, b) => (a.kind === "directory") - (b.kind === "directory"));
    const sousDossiers = [];
    for (const entree of ordonnees) {
      if (signal?.aborted || resultat.length >= limite) return;
      if (entree.nom.startsWith(".") || DOSSIERS_IGNORES.has(entree.nom)) continue;
      vus += 1;
      if (entree.kind === "directory") sousDossiers.push(entree);
      else if (formatDe(entree.nom)) { resultat.push(entree); surEntree?.(entree, resultat.length, vus); }
    }
    for (const entree of sousDossiers) await visiter(entree.segments, profondeur + 1);
  }
  await visiter(pile, 0);
  if (resultat.length >= limite) tronque = true;
  return { entrees: resultat, tronque, vus, annule: Boolean(signal?.aborted) };
}

let balayageSource = null;
$("source-annuler").addEventListener("click", () => balayageSource?.abort());
function ligneSource(entree) {
  const liste = $("source-liste");
  const ligne = document.createElement("label");
  ligne.className = "source-entree";
  const coche = document.createElement("input");
  coche.type = "checkbox";
  coche.dataset.segments = JSON.stringify(entree.segments);
  coche.addEventListener("change", () => {
    $("source-charger").disabled = ![...liste.querySelectorAll("input")]
      .some((input) => input.checked);
  });
  const nom = document.createElement("span");
  nom.textContent = entree.segments.join(" / ");
  nom.title = nom.textContent;
  const taille = document.createElement("small");
  taille.textContent = entree.taille === undefined ? "" : formaterTaille(entree.taille);
  ligne.append(coche, nom, taille);
  liste.append(ligne);
  return taille;
}
async function afficherSource(source) {
  balayageSource?.abort();
  const controleur = new AbortController();
  balayageSource = controleur;
  const liste = $("source-liste");
  liste.replaceChildren();
  $("source-charger").disabled = true;
  $("source-info").textContent = "Lecture…";
  $("source-annuler").hidden = false;
  try {
    const racine = await racinePourSource(source, { demander: true });
    const pile = source === "reel" && contexteDemande?.source === source ? (contexteDemande.pile ?? []) : [];
    const cleIndex = `${source === "autre" ? "reel" : source}:${racine.nom}:${pile.join("/")}`;
    const index = stockage.lire("index-source", {});
    const depuisIndex = index[cleIndex]?.segments ?? [];
    for (const segments of depuisIndex) {
      ligneSource({ nom: segments[segments.length - 1], segments });
    }
    if (depuisIndex.length) {
      $("source-info").textContent = `${depuisIndex.length} fichier(s) depuis l'index local, rafraîchissement…`;
    }
    const tailles = new Map();
    const { entrees, tronque, annule } = await listerRecursif(racine, pile, 500, {
      signal: controleur.signal,
      surEntree: (entree, nombre, vus) => {
        if (balayageSource !== controleur) return;
        if (!depuisIndex.length) tailles.set(entree.segments.join("/"), ligneSource(entree));
        if (nombre % 25 === 0) {
          $("source-info").textContent = `Balayage… ${nombre} fichier(s) convertible(s), ${vus} élément(s) vus.`;
        }
      },
    });
    if (balayageSource !== controleur) return;
    if (depuisIndex.length) {
      liste.replaceChildren();
      for (const entree of entrees) tailles.set(entree.segments.join("/"), ligneSource(entree));
    }
    sourceChargee = { racine, pile, source: source === "autre" ? "reel" : source, entrees };
    if (!annule) {
      try {
        index[cleIndex] = { date: Date.now(), segments: entrees.map((e) => e.segments) };
        stockage.ecrire("index-source", index);
      } catch { /* index optionnel */ }
    }
    $("source-info").textContent = annule
      ? `Balayage annulé : ${entrees.length} fichier(s) déjà trouvé(s) restent cochables.`
      : entrees.length
        ? `${entrees.length} fichier(s) convertible(s) dans ${racine.nom}${pile.length ? " / " + pile.join(" / ") : ""}. Coche ceux à charger.`
          + (tronque ? " Parcours borné à 500 fichiers." : "")
        : `Aucun fichier convertible trouvé dans ${racine.nom}.`;
    // Tailles en arrière-plan, jamais avant l'affichage.
    void racine.enrichirMetadonnees?.(entrees, { signal: controleur.signal }).then(() => {
      for (const entree of entrees) {
        const zone = tailles.get(entree.segments.join("/"));
        if (zone && entree.taille !== undefined) zone.textContent = formaterTaille(entree.taille);
      }
    });
  } catch (erreur) {
    $("source-info").textContent = normaliserErreur(erreur).message;
  } finally {
    if (balayageSource === controleur) {
      balayageSource = null;
      $("source-annuler").hidden = true;
    }
  }
}

$("charger-gestionnaire").addEventListener("click", () => {
  $("panneau-fichiers").hidden = false;
  $("source-info").textContent = "Choisis la source.";
});
$("source-fermer").addEventListener("click", () => { balayageSource?.abort(); $("panneau-fichiers").hidden = true; });
$("source-gestionnaire").addEventListener("click", () => afficherSource("reel"));
$("source-autre").addEventListener("click", () => afficherSource("autre"));
$("source-interne").addEventListener("click", () => afficherSource("interne"));
$("source-import").addEventListener("click", () => {
  $("panneau-fichiers").hidden = true;
  $("entree-fichiers").click();
});
$("source-charger").addEventListener("click", async () => {
  if (!sourceChargee?.racine) return;
  try {
    const coches = [...$("source-liste").querySelectorAll("input")]
      .filter((input) => input.checked);
    const fichiers = [];
    for (const coche of coches) {
      const segments = JSON.parse(coche.dataset.segments);
      const { entree } = await resoudreEntree(sourceChargee.racine, segments);
      fichiers.push(await sourceChargee.racine.lireFichier(entree));
    }
    ajouterFichiers(fichiers);
    $("panneau-fichiers").hidden = true;
    statut(`${fichiers.length} fichier(s) chargé(s).`);
  } catch (erreur) {
    statut(normaliserErreur(erreur).message, true);
  }
});

function preparerEnregistrement(element) {
  enregistrementEnCours = element;
  $("enregistrer-nom").value = element.resultat.nom;
  const destination = $("destination").value;
  $("enregistrer-info").textContent = destination === "gestionnaire"
    ? "Destination : dossier mémorisé du Gestionnaire de fichiers, dans le dossier d'origine si connu."
    : destination === "interne"
      ? "Destination : espace interne Pwavron."
      : "Destination : téléchargement du navigateur.";
  $("enregistrer-ecraser").hidden = true;
  $("panneau-enregistrer").hidden = false;
}

async function enregistrerResultat(ecraser = false) {
  const element = enregistrementEnCours;
  if (!element?.resultat) return;
  let nom;
  try { nom = validerNom($("enregistrer-nom").value); }
  catch (erreur) { $("enregistrer-info").textContent = normaliserErreur(erreur).message; return; }
  const destination = $("destination").value;
  try {
    if (destination === "telechargement") {
      exporterFichier(element.resultat.blob, nom);
      element.resultatEnregistre = true;
      $("panneau-enregistrer").hidden = true;
      statut(`« ${nom} » téléchargé.`);
      return;
    }
    const source = destination === "gestionnaire" ? "reel" : "interne";
    const racine = sourceChargee?.source === source && sourceChargee.racine
      ? sourceChargee.racine
      : await racinePourSource(source, { demander: true });
    const pile = contexteDemande?.source === source ? (contexteDemande.pile ?? []) : [];
    const dossier = await resoudreDossier(racine, pile);
    if (!ecraser && await dossier.existe(nom)) {
      $("enregistrer-info").textContent = `« ${nom} » existe déjà dans ${[racine.nom, ...pile].join(" / ")}. Change le nom ou écrase explicitement.`;
      $("enregistrer-ecraser").hidden = false;
      return;
    }
    await dossier.ecrireFichier(nom, element.resultat.blob, { ecraser: true });
    element.resultat.nom = nom;
    element.resultatEnregistre = true;
    $("panneau-enregistrer").hidden = true;
    afficherFile();
    statut(`« ${nom} » enregistré dans ${[racine.nom, ...pile].join(" / ")}.`);
  } catch (erreur) {
    $("enregistrer-info").textContent = normaliserErreur(erreur).message;
  }
}
$("enregistrer-confirmer").addEventListener("click", () => enregistrerResultat(false));
$("enregistrer-ecraser").addEventListener("click", () => enregistrerResultat(true));
$("enregistrer-fermer").addEventListener("click", () => { $("panneau-enregistrer").hidden = true; });

// ---------- Archives, même module partagé que le Gestionnaire ----------

async function moteurArchives() {
  if (!(await moduleInstalle("archives"))) await telechargerModule("archives", null);
  if (!(await moduleInstalle("archives"))) {
    ouvrirPanneau("modules");
    throw new Error("Module archives inclus manquant. Rouvre l'application en ligne pour terminer son installation, puis relance.");
  }
  moteurs.archives ??= await import("../../packages/archives/index.js");
  return moteurs.archives;
}

async function convertirArchive(fichier, sortie) {
  const archives = await moteurArchives();
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const resultat = await archives.convertirArchive(octets, fichier.name, sortie, {
    motDePasseEntree: $("mdp-entree").value || undefined,
    motDePasseSortie: $("mdp-sortie").value || undefined,
    chiffrerEnTetes: $("mdp-entetes").checked,
  });
  const donnees = resultat instanceof Blob ? resultat
    : new Blob([resultat.donnees ?? resultat], { type: MIME[sortie] });
  return donnees;
}

// ---------- Lancement ----------

async function demanderVerrouEcran() {
  try {
    if (navigator.wakeLock && !verrouEcran) {
      verrouEcran = await navigator.wakeLock.request("screen");
      verrouEcran.addEventListener?.("release", () => { verrouEcran = null; });
    }
  } catch { verrouEcran = null; /* refusé ou page masquée : on continue sans */ }
}
async function relacherVerrouEcran() {
  try { await verrouEcran?.release(); } catch { /* déjà relâché */ }
  verrouEcran = null;
}
document.addEventListener("visibilitychange", () => {
  if (!conversionEnCours) return;
  if (document.hidden) {
    statut("Conversion en arrière-plan : elle continue tant qu'Android ne gèle pas l'application. Écran allumé et application ouverte, c'est le plus sûr pour les longues conversions.");
  } else {
    void demanderVerrouEcran();
    statut("Conversion en cours…");
  }
});
async function notifierFin(reussis, echoues) {
  // Seulement si l'autorisation est déjà accordée, jamais demandée
  // en surprise, et seulement application en arrière-plan.
  try {
    if (!document.hidden || typeof Notification === "undefined"
        || Notification.permission !== "granted") return;
    const registration = await navigator.serviceWorker?.getRegistration();
    const corps = annulation ? "Conversion annulée."
      : `Terminé : ${reussis} réussi(s)${echoues ? `, ${echoues} échec(s)` : ""}.`;
    if (registration?.showNotification) {
      await registration.showNotification("Convertisseur Pwavron", { body: corps });
    }
  } catch { /* notification impossible : le statut suffit */ }
}

$("convertir").addEventListener("click", async () => {
  annulation = false;
  conversionEnCours = true;
  void demanderVerrouEcran();
  $("convertir").disabled = true;
  $("annuler").hidden = false;
  let reussis = 0, echoues = 0;
  for (const element of file) {
    if (annulation) { element.etat = "Annulé"; continue; }
    if (!element.sorties.length) continue;
    element.etat = "Conversion en cours…";
    element.progression = 0;
    afficherFile();
    try {
      const blob = await convertir(element);
      const extSortie = element.format.ext === "pdf" && ["png", "jpg"].includes(element.sortie)
        ? "zip" : element.sortie;
      element.resultat = { blob, nom: nomSortie(element.fichier.name, extSortie) };
      element.etat = `Terminé · ${formaterTaille(blob.size)}`;
      reussis++;
    } catch (erreur) {
      element.etat = `Erreur : ${erreur.message}`;
      echoues++;
    }
    element.progression = null;
    afficherFile();
  }
  $("annuler").hidden = true;
  $("convertir").disabled = false;
  conversionEnCours = false;
  void relacherVerrouEcran();
  void notifierFin(reussis, echoues);
  $("mdp-entree").value = "";
  $("mdp-sortie").value = "";
  statut(annulation ? "Conversion annulée."
    : `Terminé : ${reussis} réussi(s)${echoues ? `, ${echoues} échec(s)` : ""}.`);
});

(async () => {
  const demande = lireDemandeInterApp({ action: "convertir", consommer: false });
  if (!demande) return;
  contexteDemande = demande;
  $("barre-retour").hidden = false;
  $("retour-info").textContent = "Fichiers envoyés depuis le Gestionnaire de fichiers.";
  $("retour-gestionnaire").href = demande.retour?.url ?? "../gestionnaire-fichiers/";
  try {
    await chargerDemande(demande);
  } catch (erreur) {
    statut(`${normaliserErreur(erreur).message} Touche « Fichiers » pour charger la sélection.`);
  }
})();

// « Ouvrir avec » (bureau) et Partager (Android) : fichiers déjà dans
// la file, formats de sortie proposés selon le type. Un texte ou un lien
// partagé devient un fichier texte convertible.
brancherOuvertureSysteme("convertisseur", ({ fichiers, titre, texte, url, source }) => {
  const aConvertir = [...fichiers];
  if (texte || url) {
    const contenu = [titre, texte, url].filter(Boolean).join("\n\n") + "\n";
    aConvertir.push(new File([contenu], "partage.txt", { type: "text/plain" }));
  }
  ajouterFichiers(aConvertir);
  statut(`${aConvertir.length} fichier(s) chargé(s) depuis ${source === "partage" ? "le menu Partager" : "« Ouvrir avec »"}. Choisis les formats de sortie puis Convertir.`);
}, { signaler: (message) => statut(message) });

import("../../packages/core/service-worker.js")
    .then((m) => {
      m.declarerTravailNonEnregistre(() => {
        if (file.some((element) => element.progression != null)) {
          return { perdu: "conversion en cours" };
        }
        const resultats = file.filter(
          (element) => element.resultat && !element.resultatEnregistre);
        return resultats.length
          ? { perdu: `résultat(s) de conversion non enregistré(s) : ${resultats.map((e) => `« ${e.resultat.nom} »`).join(", ")}` }
          : null;
      });
      return m.enregistrerServiceWorker("service-worker.js");
    })
    .catch(() => {});
