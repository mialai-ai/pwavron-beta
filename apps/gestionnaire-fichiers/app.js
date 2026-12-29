import { enregistrerServiceWorker } from "../../packages/core/service-worker.js";
import { EXTENSIONS_TEXTE } from "../../packages/editeur/types.js";
import { VERSION, libelleCanal } from "../../packages/core/index.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  NOM_CORBEILLE, capacitesFichiers, categorieFichier, choisirDossier,
  choisirFichiers, demanderAutorisation, exporterFichier, filtrerEntrees,
  formaterTaille, importerDans, memoriserDossier, mettreALaCorbeille,
  normaliserErreur, ouvreurPour, ouvrirEspaceInterne, partagerFichier,
  preparerOuverture, enregistrerOuvreurPourExtensions,
  relireDossierMemorise, resoudreDossier, resoudreEntree, trierEntrees,
  validerNom,
} from "../../packages/files/index.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("gestionnaire-fichiers");
const reglages = { vue: "liste", tri: "nom", caches: false, ...stockage.lire("reglages", {}) };
const sauver = () => stockage.ecrire("reglages", reglages);
const capacites = capacitesFichiers();

// L'Éditeur ouvre les fichiers texte et code : la demande est déposée en
// stockage local même origine, l'Éditeur rouvre le dossier ou l'espace
// interne et résout le chemin, enregistrement au même endroit ensuite.
enregistrerOuvreurPourExtensions(EXTENSIONS_TEXTE, (entree) => {
  preparerOuverture({
    nom: entree.nom, segments: entree.segments,
    source: racine?.type ?? "interne", racineNom: racine?.nom ?? "",
  });
  location.href = "../editeur/";
});

$("version").textContent = `Canal ${libelleCanal()} · version ${VERSION}`;
$("capacite").textContent = capacites.dossierDirect
  ? "Vrais dossiers de l'appareil disponibles dans ce navigateur : choisissez un dossier, Pwavron ne voit que celui-là. Chrome bloque certains dossiers sensibles ou système."
  : "Ce navigateur ne permet pas d'ouvrir un vrai dossier de l'appareil (fonction Chrome). L'espace interne Pwavron et l'import de fichiers restent disponibles, sans faux semblant.";
$("choisir-dossier").disabled = !capacites.dossierDirect;
$("espace-interne").disabled = !capacites.espaceInterne;

let racine = null;          // DossierPwavron racine ouverte
let pile = [];              // segments du dossier courant depuis la racine
let entrees = [];           // entrées du dossier courant
let selection = new Set();  // noms sélectionnés dans le dossier courant
let pressePapiers = null;   // { mode: "copier"|"couper", racine, segments: [[...]] }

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
  noms.forEach((nom, index) => {
    if (index > 0) {
      const sep = document.createElement("span");
      sep.className = "sep"; sep.textContent = "›"; ariane.append(sep);
    }
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = index > 0 && pile[index - 1] === NOM_CORBEILLE ? "Corbeille" : nom;
    bouton.addEventListener("click", () => { pile = pile.slice(0, index); rafraichir(); });
    ariane.append(bouton);
  });
  try {
    entrees = await (await dossierCourant()).lister();
  } catch (erreur) {
    entrees = [];
    signaler(erreur);
  }
  afficher();
  $("coller").disabled = !pressePapiers;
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
    ligne.className = "entree" + (entree.kind === "directory" ? " dossier" : "");
    ligne.innerHTML = `
      <input type="checkbox" aria-label="Sélectionner ${echapper(entree.nom)}">
      ${icone(entree)}
      <span class="infos"><span class="nom">${echapper(entree.nom)}</span>
      <span class="detail">${echapper(detail(entree))}</span></span>
      <button type="button" class="actions">Actions</button>`;
    const caseSel = ligne.querySelector("input");
    caseSel.checked = selection.has(entree.nom);
    caseSel.addEventListener("change", () => {
      caseSel.checked ? selection.add(entree.nom) : selection.delete(entree.nom);
      afficherSelection();
    });
    ligne.querySelector(".infos").addEventListener("click", () => ouvrirEntree(entree));
    ligne.querySelector(".icone").addEventListener("click", () => ouvrirEntree(entree));
    ligne.querySelector(".actions").addEventListener("click", () => actionsEntree(entree));
    liste.append(ligne);
  }
  $("vide").hidden = visibles.length > 0;
  if (!visibles.length) {
    $("vide").textContent = entrees.length
      ? "Rien ne correspond ici. Essayez une autre recherche, ou affichez les fichiers cachés."
      : "Ce dossier est vide.";
  }
}

function afficherSelection() {
  $("barre-selection").hidden = selection.size === 0;
  $("selection-info").textContent = selection.size
    ? `${selection.size} élément${selection.size > 1 ? "s" : ""} sélectionné${selection.size > 1 ? "s" : ""}`
    : "";
}

function ouvrirEntree(entree) {
  if (entree.kind === "directory") {
    pile = [...pile, entree.nom];
    rafraichir();
    return;
  }
  const ouvreur = ouvreurPour(entree.nom);
  if (ouvreur) { ouvreur(entree); return; }
  // Pas encore de lecteur pour ce type : informations et actions,
  // message honnête. Les fichiers texte s'ouvrent dans l'Éditeur.
  informations(entree, true);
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
      ? "<p>Ce type de fichier ne peut pas encore être ouvert dans la suite : les fichiers texte et code s'ouvrent dans l'Éditeur, les autres lecteurs arriveront avec Musique, Galerie et Documents. En attendant, vous pouvez l'exporter ou le partager.</p>"
      : "");
  await dialogue({ titre: "Informations", corps, ok: "Fermer", annuler: "Retour" });
}

async function actionsEntree(entree) {
  const choix = await dialogue({
    titre: entree.nom,
    corps: `<p>${echapper(detail(entree))}</p>
      <div class="dialogue-boutons">
        ${entree.kind === "file" && ouvreurPour(entree.nom) ? '<button type="button" data-action="ouvrir">Ouvrir dans l’Éditeur</button>' : ""}
        <button type="button" data-action="infos">Informations</button>
        <button type="button" data-action="renommer">Renommer</button>
        <button type="button" data-action="copier">Copier</button>
        <button type="button" data-action="couper">Couper</button>
        ${entree.kind === "file" ? '<button type="button" data-action="exporter">Exporter</button><button type="button" data-action="partager">Partager</button>' : ""}
        <button type="button" data-action="supprimer" class="danger">Supprimer</button>
      </div>`,
    ok: "Fermer",
    annuler: "Retour",
  });
  // Les boutons d'action ferment le dialogue avec leur action comme valeur,
  // résolue telle quelle par dialogue().
  if (typeof choix === "string") await executerAction(choix, [entree]);
}

async function executerAction(action, cibles) {
  try {
    if (action === "ouvrir") { const ouvreur = ouvreurPour(cibles[0].nom); if (ouvreur) ouvreur(cibles[0]); }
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
  pile = [];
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
  $("vue").textContent = reglages.vue === "grille" ? "Liste" : "Grille";
  $("vue").setAttribute("aria-pressed", String(reglages.vue === "grille"));
}
$("vue").addEventListener("click", () => {
  reglages.vue = reglages.vue === "grille" ? "liste" : "grille";
  sauver(); afficherVue(); afficher();
});
afficherVue();
const ciblesSelection = () => entrees.filter((entree) => selection.has(entree.nom));
$("sel-copier").addEventListener("click", () => executerAction("copier", ciblesSelection()));
$("sel-couper").addEventListener("click", () => executerAction("couper", ciblesSelection()));
$("sel-exporter").addEventListener("click", () => executerAction("exporter", ciblesSelection()));
$("sel-supprimer").addEventListener("click", () => executerAction("supprimer", ciblesSelection()));
$("sel-annuler").addEventListener("click", () => { selection.clear(); afficher(); afficherSelection(); });

// Dossier mémorisé proposé à la réouverture, autorisation sur geste.
(async () => {
  const nom = stockage.lire("dossier-memorise", null);
  if (nom && capacites.dossierDirect) {
    $("rouvrir-dossier").hidden = false;
    $("rouvrir-dossier").textContent = `Rouvrir « ${nom} »`;
  }
  await rafraichir();
})();

enregistrerServiceWorker();
