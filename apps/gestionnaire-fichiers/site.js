// Lecture de site local depuis le Gestionnaire de fichiers.
// Le moteur partagé (packages/site-local) intègre les ressources locales
// et bloque le réseau ; le cadre sandboxé sans allow-same-origin empêche
// le site lu d'accéder au parent, au stockage ou aux données Pwavron.

import { enregistrerServiceWorker } from "../../packages/core/service-worker.js";
import { initialiserInfobullesBoutons } from "../../packages/core/menu.js";
import { VERSION, libelleCanal } from "../../packages/core/index.js";
import {
  demanderAutorisation, etatAutorisation, normaliserErreur,
  ouvrirEspaceInterne, relireDossierMemorise, resoudreEntree,
} from "../../packages/files/index.js";
import { lireDemandeInterApp } from "../../packages/integrations/index.js";
import {
  SANDBOX_SITE_LOCAL, construireSiteLocal, lireRessourceDepuisDossier,
} from "../../packages/site-local/index.js";

const $ = (id) => document.getElementById(id);
$("version").textContent = `Canal ${libelleCanal()} · version ${VERSION}`;
$("cadre").setAttribute("sandbox", SANDBOX_SITE_LOCAL);

let demande = null;
let racine = null;
let pages = {};

function statut(texte = "", erreur = false) {
  $("statut").textContent = texte;
  $("statut").classList.toggle("erreur", erreur);
}

function afficherProblemes(resultat) {
  const zone = $("problemes");
  zone.replaceChildren();
  const sections = [
    ["Ressources manquantes", resultat.manquantes],
    ["Ressources bloquées", resultat.bloquees],
  ].filter(([, liste]) => liste.length);
  const bouton = $("problemes-bouton");
  bouton.hidden = !sections.length;
  bouton.textContent = `Problèmes (${sections.reduce((n, [, l]) => n + l.length, 0)})`;
  for (const [titre, liste] of sections) {
    const h = document.createElement("h2");
    h.textContent = titre;
    const ul = document.createElement("ul");
    for (const element of liste) {
      const li = document.createElement("li");
      li.textContent = element;
      ul.append(li);
    }
    zone.append(h, ul);
  }
  if (sections.length) {
    zone.hidden = false;
    bouton.setAttribute("aria-expanded", "true");
  } else {
    zone.hidden = true;
    bouton.setAttribute("aria-expanded", "false");
  }
}

async function charger() {
  if (!demande?.entrees?.length) {
    statut("Aucun site à lire : touchez un fichier HTML dans le Gestionnaire de fichiers.", true);
    return;
  }
  const entree = demande.entrees[0];
  $("titre").textContent = entree.nom;
  try {
    if (!racine) {
      if (demande.source === "interne") {
        racine = await ouvrirEspaceInterne();
      } else {
        racine = await relireDossierMemorise("gestionnaire-fichiers");
        if (!racine) throw new Error("Dossier d'origine introuvable : rouvrez-le dans le Gestionnaire.");
        if (await etatAutorisation(racine.handle) !== "granted") {
          $("autoriser").hidden = false;
          statut("Chrome demande une autorisation pour relire le dossier du site.");
          return;
        }
      }
    }
    $("autoriser").hidden = true;
    const { parent, entree: fichier } = await resoudreEntree(racine, entree.segments);
    const html = await (await parent.lireFichier(fichier)).text();
    const resultat = await construireSiteLocal({
      nom: entree.nom,
      html,
      baseSegments: entree.segments.slice(0, -1),
      lireRessource: lireRessourceDepuisDossier(racine),
    });
    pages = resultat.pages;
    $("cadre").srcdoc = resultat.html;
    afficherProblemes(resultat);
    const problemes = resultat.manquantes.length + resultat.bloquees.length;
    statut(`${entree.nom} lu en local : ${resultat.ressources.length} ressource(s) locale(s) intégrée(s)`
      + (problemes ? `, ${problemes} problème(s) ci-dessus.` : ", aucun problème.")
      + " Réseau bloqué, cadre isolé.");
  } catch (erreur) {
    statut(normaliserErreur(erreur).message, true);
  }
}

$("retour").addEventListener("click", () => {
  location.href = demande?.retour?.url ?? "../gestionnaire-fichiers/";
});
$("recharger").addEventListener("click", () => { charger(); });
$("autoriser").addEventListener("click", async () => {
  if (racine && await demanderAutorisation(racine.handle)) charger();
  else statut("Autorisation refusée : le site ne peut pas être relu.", true);
});
$("problemes-bouton").addEventListener("click", () => {
  const zone = $("problemes");
  zone.hidden = !zone.hidden;
  $("problemes-bouton").setAttribute("aria-expanded", String(!zone.hidden));
});

// Navigation entre pages locales : le site demande, le parent décide et
// ne sert que les pages déjà construites par le moteur.
globalThis.addEventListener?.("message", (evenement) => {
  if (evenement.source !== $("cadre").contentWindow) return;
  if (evenement.data?.type !== "pwavron-site-page") return;
  const page = pages[evenement.data.page];
  if (page) $("cadre").srcdoc = page;
});

demande = lireDemandeInterApp({ action: "lire-site" });
charger();
initialiserInfobullesBoutons();
enregistrerServiceWorker();
