import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "./packages/core/service-worker.js";
import { VERSION, libelleCanal } from "./packages/core/index.js";
import { capacitesFichiers } from "./packages/files/index.js";
import {
  contexteOuverture, detecterInstallees, estMarqueeInstallee,
  initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus,
  urlIntentionChrome,
} from "./packages/core/menu.js";

document.getElementById("version").textContent =
  `Canal ${libelleCanal()} · version ${VERSION}`;

const libellesCompatibilite = {
  "universelle": "Partout",
  "chrome-renforce": "Renforcée sous Chrome",
};

const contexte = contexteOuverture();

// Note visible seulement quand elle sert : portail installé, où les
// liens sœurs partent dans un onglet Chrome rattaché au portail.
function afficherNoteContexte() {
  const note = document.getElementById("note-contexte");
  if (!note) return;
  if (contexte.installee && contexte.android) {
    note.textContent =
      "Portail installé : « Ouvrir » passe par un onglet Chrome rattaché au portail, "
      + "où l'on ne peut ni installer l'application ni autoriser ses notifications. "
      + "Pour cela, touche « Chrome » sur sa carte, puis dans Chrome le menu "
      + "trois points, « Installer l'application ».";
    note.hidden = false;
  } else if (contexte.installee && contexte.ios) {
    note.textContent =
      "Portail installé : pour installer une application, touche « Copier » "
      + "sur sa carte, colle le lien dans Safari, puis Partager, "
      + "« Sur l'écran d'accueil ».";
    note.hidden = false;
  }
}

function actionCarte(libelle, description, href) {
  const lien = document.createElement("a");
  lien.className = "carte-action";
  lien.href = href;
  lien.textContent = libelle;
  lien.dataset.description = description;
  lien.setAttribute("aria-label", description);
  lien.title = `${libelle} — ${description}`;
  return lien;
}

async function afficherCatalogue() {
  const liste = document.getElementById("applications");
  try {
    const reponse = await fetch("apps/catalogue.json");
    const { applications } = await reponse.json();
    const detectees = await detecterInstallees();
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
      const urlAbsolue = disponible
        ? new URL(application.lien, window.location.href).href : null;
      const installeeDetectee = disponible && (
        estMarqueeInstallee(new URL(application.lien, window.location.href).pathname)
        || detectees.has(urlAbsolue)
        || detectees.has(`${urlAbsolue}manifest.webmanifest`));
      etiquette.textContent =
        `${libellesCompatibilite[application.compatibilite] ?? application.compatibilite}`
        + ` · ${disponible ? (installeeDetectee ? "installée ✓" : "disponible") : "à venir"}`;
      enteteCarte.append(titre);
      carte.append(enteteCarte, description, etiquette);
      if (disponible) {
        const actions = document.createElement("div");
        actions.className = "carte-actions";
        actions.append(actionCarte(
          "Ouvrir", `Ouvrir ${application.nom}`, application.lien));
        if (contexte.installee && contexte.android && urlIntentionChrome(urlAbsolue)) {
          actions.append(actionCarte(
            "Chrome",
            `Ouvrir ${application.nom} dans Chrome complet, pour l'installer ou autoriser ses notifications`,
            urlIntentionChrome(urlAbsolue)));
        } else if (contexte.installee && contexte.ios) {
          const copier = document.createElement("button");
          copier.type = "button";
          copier.className = "carte-action";
          copier.textContent = "Copier";
          copier.dataset.description =
            `Copier le lien de ${application.nom} pour l'ouvrir dans Safari et l'installer`;
          copier.setAttribute("aria-label", copier.dataset.description);
          copier.title = `Copier — ${copier.dataset.description}`;
          copier.addEventListener("click", async () => {
            const statut = document.getElementById("note-contexte");
            try {
              await navigator.clipboard.writeText(urlAbsolue);
              if (statut) {
                statut.textContent =
                  `Lien de ${application.nom} copié : colle-le dans Safari, `
                  + "puis Partager, « Sur l'écran d'accueil ».";
                statut.hidden = false;
              }
            } catch {
              if (statut) {
                statut.textContent =
                  `Copie impossible ici. Lien à recopier : ${urlAbsolue}`;
                statut.hidden = false;
              }
            }
          });
          actions.append(copier);
        } else if (!contexte.installee) {
          actions.append(actionCarte(
            "Ajouter",
            `Ouvrir ${application.nom} pour l'installer sur cet appareil`,
            `${application.lien}?installer=1`));
        }
        carte.append(actions);
      }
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
    "Comment ça marche, en étapes : "
    + "1. Touche « Ouvrir » sur une carte pour utiliser l'application. "
    + "2. Pour l'installer depuis le portail installé sur Android, touche "
    + "« Chrome » sur sa carte : elle s'ouvre dans Chrome complet. "
    + "3. Dans Chrome, menu trois points, puis « Installer l'application ». "
    + "Chaque application s'installe séparément, avec sa propre icône, "
    + "puis fonctionne hors connexion. "
    + "Dans l'onglet rattaché au portail, Android ne propose ni "
    + "l'installation ni l'autorisation des notifications : c'est le "
    + "comportement du système, pas un réglage Pwavron. "
    + "Tes fichiers restent sur ton appareil, rien n'est envoyé. "
    + (capacites.dossierDirect
      ? "Ici, les applications peuvent ouvrir un vrai dossier de ton appareil, celui que tu choisis. "
      : "Ici, pas d'accès direct aux dossiers : les applications te demanderont de choisir des fichiers. ")
    + "Sur Android, pour ouvrir un fichier dans Pwavron, passe par le menu "
    + "Partager ; sur ordinateur, « Ouvrir avec » marche sous Chrome et Edge.";
}

initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
afficherNoteContexte();
afficherCatalogue();
afficherCapacites();

// Mise à jour franche et vérifiée à l'ouverture et au retour au
// premier plan : voir packages/core/service-worker.js.
// Garde anti-perte : portail catalogue en lecture seule, rien à perdre.
declarerTravailNonEnregistre(() => null);
enregistrerServiceWorker();
