import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "./packages/core/service-worker.js";
import { VERSION, libelleCanal } from "./packages/core/index.js";
import { capacitesFichiers } from "./packages/files/index.js";
import { initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "./packages/core/menu.js";

document.getElementById("version").textContent =
  `Canal ${libelleCanal()} · version ${VERSION}`;

const libellesCompatibilite = {
  "universelle": "Partout",
  "chrome-renforce": "Renforcée sous Chrome",
};

async function afficherCatalogue() {
  const liste = document.getElementById("applications");
  try {
    const reponse = await fetch("apps/catalogue.json");
    const { applications } = await reponse.json();
    for (const application of applications) {
      const disponible = application.statut === "disponible" && application.lien;
      const carte = document.createElement("li");
      carte.className = "carte";
      if (application.couleur) carte.style.setProperty("--carte-accent", application.couleur);
      const enteteCarte = document.createElement("div");
      enteteCarte.className = "carte-entete";
      if (application.icone) {
        const logo = document.createElement("img");
        logo.className = "carte-logo";
        logo.src = application.icone;
        logo.alt = `Logo ${application.nom}`;
        enteteCarte.append(logo);
      }
      const titre = document.createElement("h3");
      if (disponible) {
        const lien = document.createElement("a");
        lien.href = application.lien;
        lien.textContent = application.nom;
        titre.append(lien);
      } else {
        titre.textContent = application.nom;
      }
      const description = document.createElement("p");
      description.textContent = application.description;
      const etiquette = document.createElement("span");
      etiquette.className = "etiquette";
      etiquette.textContent =
        `${libellesCompatibilite[application.compatibilite] ?? application.compatibilite} · ${disponible ? "disponible" : "à venir"}`;
      enteteCarte.append(titre);
      carte.append(enteteCarte, description, etiquette);
      liste.append(carte);
    }
  } catch {
    liste.textContent = "Catalogue indisponible hors connexion pour le moment.";
  }
}

function afficherCapacites() {
  const capacites = capacitesFichiers();
  document.getElementById("capacites").textContent = capacites.dossierDirect
    ? "Accès direct aux dossiers disponible ici."
    : "Accès direct aux dossiers indisponible ici.";
  document.getElementById("aide-capacites").textContent =
    "Comment ça marche : touche une application pour l'ouvrir. "
    + "Chacune s'installe séparément depuis son menu trois points, "
    + "« Installer l'application », puis fonctionne hors connexion. "
    + "Tes fichiers restent sur ton appareil, rien n'est envoyé. "
    + (capacites.dossierDirect
      ? "Ici, les applications peuvent ouvrir un vrai dossier de ton appareil, celui que tu choisis. "
      : "Ici, pas d'accès direct aux dossiers : les applications te demanderont de choisir des fichiers. ")
    + "Sur Android, pour ouvrir un fichier dans Pwavron, passe par le menu "
    + "Partager ; sur ordinateur, « Ouvrir avec » marche sous Chrome et Edge. "
    + "Si les applications s'ouvrent encore dans le portail installé, "
    + "désinstalle puis réinstalle le portail.";
}

initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
afficherCatalogue();
afficherCapacites();

// Mise à jour franche et vérifiée à l'ouverture et au retour au
// premier plan : voir packages/core/service-worker.js.
// Garde anti-perte : portail catalogue en lecture seule, rien à perdre.
declarerTravailNonEnregistre(() => null);
enregistrerServiceWorker();
