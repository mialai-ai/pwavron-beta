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
  document.getElementById("aide-capacites").textContent = (capacites.dossierDirect
    ? "Accès direct aux dossiers disponible dans ce navigateur."
    : "Accès direct aux dossiers indisponible ici : les applications utiliseront la sélection de fichiers.")
    + " Applications installées : « Ouvrir avec » sur Chrome et Edge de bureau seulement"
    + " (Android l'ignore pour les PWA), menu Partager sur Android après installation ;"
    + " une réinstallation peut être nécessaire après une mise à jour pour que le"
    + " système écrive les nouvelles associations. Le portail installé ne capture"
    + " plus les liens des applications : si les applications s'ouvrent encore dans"
    + " le portail, désinstalle puis réinstalle le portail pour appliquer son"
    + " nouveau périmètre.";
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
