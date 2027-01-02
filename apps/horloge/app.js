// Horloge Pwavron : mondiale, alarmes locales, chronomètre, minuteur,
// compte à rebours. Tout est local, aucun serveur. Limite honnête des
// alarmes application fermée dite dans l'aide et dans l'onglet Alarmes.
import { CANAL, VERSION, libelleCanal } from "../../packages/core/index.js";
import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "../../packages/core/service-worker.js";
import {
  afficherAide, contexteOuverture, initialiserInfobullesBoutons,
  initialiserInstallationPwa, initialiserMenusPlus, urlIntentionChrome,
} from "../../packages/core/menu.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  formaterDate, formaterDuree, formaterHeure, listeFuseaux,
  prochainDeclenchement, resteAvant,
} from "../../packages/horloge/index.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("horloge");
$("version").textContent = `${libelleCanal()} · v${VERSION}`;
const statut = (texte) => { $("statut").textContent = texte; };

const reglages = { format12: false, secondes: true, theme: "systeme",
  ...(stockage.lire("reglages", {}) ?? {}) };
let fuseaux = stockage.lire("fuseaux", ["Europe/Paris", "America/Montreal", "Asia/Tokyo"]) ?? [];
let alarmes = stockage.lire("alarmes", []) ?? [];
let rebours = stockage.lire("rebours", null);
const sauver = () => {
  stockage.ecrire("reglages", reglages);
  stockage.ecrire("fuseaux", fuseaux);
  stockage.ecrire("alarmes", alarmes);
  stockage.ecrire("rebours", rebours);
};

// Graduations du cadran.
{
  const groupe = $("graduations");
  for (let i = 0; i < 60; i++) {
    const angle = i * Math.PI / 30;
    const fort = i % 5 === 0;
    const r1 = fort ? 78 : 84;
    const ligne = document.createElementNS("http://www.w3.org/2000/svg", "line");
    ligne.setAttribute("x1", String(100 + r1 * Math.sin(angle)));
    ligne.setAttribute("y1", String(100 - r1 * Math.cos(angle)));
    ligne.setAttribute("x2", String(100 + 90 * Math.sin(angle)));
    ligne.setAttribute("y2", String(100 - 90 * Math.cos(angle)));
    ligne.setAttribute("class", fort ? "graduation forte" : "graduation");
    groupe.append(ligne);
  }
}

// Onglets.
const ONGLETS = ["horloge", "alarmes", "chrono", "minuteur", "rebours"];
for (const nom of ONGLETS) {
  $(`onglet-${nom}`).addEventListener("click", () => {
    for (const autre of ONGLETS) {
      $(`onglet-${autre}`).setAttribute("aria-selected", String(autre === nom));
      $(`panneau-${autre}`).hidden = autre !== nom;
    }
  });
}

// Réglages affichage et thème.
function appliquerReglages() {
  $("reglage-format").value = reglages.format12 ? "12" : "24";
  $("reglage-secondes").checked = reglages.secondes;
  $("reglage-theme").value = reglages.theme;
  if (reglages.theme === "systeme") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = reglages.theme;
  $("aiguille-secondes").style.display = reglages.secondes ? "" : "none";
}
$("reglage-format").addEventListener("change", (e) => {
  reglages.format12 = e.target.value === "12"; sauver(); tic();
  statut(reglages.format12 ? "Format 12 heures." : "Format 24 heures.");
});
$("reglage-secondes").addEventListener("change", (e) => {
  reglages.secondes = e.target.checked; sauver(); appliquerReglages(); tic();
});
$("reglage-theme").addEventListener("change", (e) => {
  reglages.theme = e.target.value; sauver(); appliquerReglages();
  statut(`Thème : ${e.target.selectedOptions[0].textContent}.`);
});
$("plein-ecran").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { statut("Plein écran refusé par ce navigateur."); }
});

// Horloge mondiale.
{
  const select = $("fuseau-select");
  for (const fuseau of listeFuseaux()) {
    const option = document.createElement("option");
    option.value = fuseau;
    option.textContent = fuseau.replaceAll("_", " ");
    select.append(option);
  }
  select.value = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "Europe/Paris";
}
$("fuseau-ajouter").addEventListener("click", () => {
  const fuseau = $("fuseau-select").value;
  if (!fuseaux.includes(fuseau)) { fuseaux.push(fuseau); sauver(); }
  majMondiale();
  statut(`Fuseau ajouté : ${fuseau.replaceAll("_", " ")}.`);
});
function majMondiale() {
  const liste = $("liste-mondiale");
  liste.replaceChildren();
  const maintenant = new Date();
  for (const fuseau of fuseaux) {
    const li = document.createElement("li");
    const nom = document.createElement("span");
    nom.className = "grandit";
    nom.textContent = fuseau.split("/").pop().replaceAll("_", " ");
    const petit = document.createElement("span");
    petit.className = "petit";
    petit.textContent = formaterDate(maintenant, { fuseau });
    nom.append(document.createElement("br"), petit);
    const heure = document.createElement("span");
    heure.className = "heure-ville";
    heure.textContent = formaterHeure(maintenant,
      { format12: reglages.format12, secondes: reglages.secondes, fuseau });
    const retirer = document.createElement("button");
    retirer.type = "button";
    retirer.textContent = "Retirer";
    retirer.setAttribute("aria-label", `Retirer ${fuseau}`);
    retirer.addEventListener("click", () => {
      fuseaux = fuseaux.filter((f) => f !== fuseau); sauver(); majMondiale();
    });
    li.append(nom, heure, retirer);
    liste.append(li);
  }
}

// Son local (WebAudio) et vibration, aucun fichier externe.
let contexteAudio = null;
function sonner(dureeMs = 2400) {
  try {
    contexteAudio ??= new (window.AudioContext || window.webkitAudioContext)();
    const debut = contexteAudio.currentTime;
    for (let i = 0; i < Math.floor(dureeMs / 600); i++) {
      const oscillateur = contexteAudio.createOscillator();
      const gain = contexteAudio.createGain();
      oscillateur.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, debut + i * 0.6);
      gain.gain.exponentialRampToValueAtTime(0.25, debut + i * 0.6 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, debut + i * 0.6 + 0.45);
      oscillateur.connect(gain).connect(contexteAudio.destination);
      oscillateur.start(debut + i * 0.6);
      oscillateur.stop(debut + i * 0.6 + 0.5);
    }
  } catch { /* son refusé : le statut reste visible */ }
  navigator.vibrate?.([300, 150, 300, 150, 300]);
}
function notifier(titre, corps) {
  // Sur Android, le constructeur Notification lève une erreur : passer
  // par le service worker, seule voie qui affiche vraiment.
  if (window.Notification?.permission !== "granted") return;
  navigator.serviceWorker?.ready
    .then((enregistrement) => enregistrement.showNotification(titre, { body: corps }))
    .catch(() => { /* notification refusée : le son et le statut restent */ });
}

// Lien d'échappement vers Chrome complet, créé au premier besoin :
// dans l'onglet rattaché au portail, l'autorisation peut ne jamais
// être proposée, et un simple « refusées » serait mensonger.
function montrerEchappementChrome() {
  const contexte = contexteOuverture();
  if (!contexte.android || contexte.installee) return;
  let lien = document.getElementById("notifications-chrome");
  if (!lien) {
    lien = document.createElement("a");
    lien.id = "notifications-chrome";
    lien.className = "bouton-lien";
    lien.textContent = "Ouvrir dans Chrome pour autoriser";
    lien.href = urlIntentionChrome(window.location.href) ?? window.location.href;
    lien.dataset.description =
      "Ouvre Horloge dans Chrome complet, où les notifications peuvent être autorisées.";
    lien.title = "Ouvrir dans Chrome — pour autoriser les notifications.";
    $("notifications-bouton").after(lien);
  }
  lien.hidden = false;
}

$("notifications-bouton").addEventListener("click", async () => {
  const contexte = contexteOuverture();
  if (!window.Notification) {
    statut(contexte.ios && !contexte.installee
      ? "Notifications impossibles dans Safari : installe d'abord Horloge "
        + "(Partager, « Sur l'écran d'accueil »), puis ouvre l'application installée."
      : "Notifications non prises en charge ici.");
    return;
  }
  if (Notification.permission === "granted") {
    statut("Notifications déjà autorisées pour les alarmes.");
    return;
  }
  const reponse = await Notification.requestPermission().catch(() => "denied");
  if (reponse === "granted") {
    statut("Notifications autorisées pour les alarmes.");
    const lien = document.getElementById("notifications-chrome");
    if (lien) lien.hidden = true;
  } else if (contexte.android && !contexte.installee) {
    statut("Autorisation non proposée ou refusée dans cet onglet : "
      + "si Horloge est ouverte depuis le portail installé, Android rattache "
      + "cet onglet au portail. Ouvre Horloge dans Chrome complet avec le "
      + "bouton ci-dessous, ou installe-la, puis autorise les notifications.");
    montrerEchappementChrome();
  } else {
    statut("Notifications refusées : les alarmes sonneront seulement application ouverte. "
      + "Pour changer d'avis, autorise les notifications dans les réglages "
      + "du navigateur ou de l'application installée.");
  }
});

// Alarmes locales persistées.
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
function majAlarmes() {
  const liste = $("liste-alarmes");
  liste.replaceChildren();
  for (const alarme of alarmes) {
    const li = document.createElement("li");
    const infos = document.createElement("span");
    infos.className = "grandit";
    const prochain = alarme.actif ? prochainDeclenchement(alarme) : null;
    infos.textContent = `${alarme.heure} · ${alarme.nom || "Alarme"}`;
    const petit = document.createElement("span");
    petit.className = "petit";
    petit.textContent = (alarme.jours?.length
      ? alarme.jours.map((j) => JOURS[j]).join(" ") : "une fois")
      + (prochain ? ` · prochain : ${formaterDate(prochain)}` : " · désactivée");
    infos.append(document.createElement("br"), petit);
    const bascule = document.createElement("input");
    bascule.type = "checkbox";
    bascule.checked = alarme.actif;
    bascule.setAttribute("aria-label", `Activer l'alarme ${alarme.heure}`);
    bascule.addEventListener("change", () => {
      alarme.actif = bascule.checked; sauver(); majAlarmes();
    });
    const supprimer = document.createElement("button");
    supprimer.type = "button";
    supprimer.textContent = "Supprimer";
    supprimer.addEventListener("click", () => {
      alarmes = alarmes.filter((a) => a !== alarme); sauver(); majAlarmes();
    });
    li.append(infos, bascule, supprimer);
    liste.append(li);
  }
}
$("alarme-form").addEventListener("submit", (evenement) => {
  evenement.preventDefault();
  const jours = [...document.querySelectorAll("[data-jour]:checked")]
    .map((c) => Number(c.dataset.jour)).sort();
  alarmes.push({
    id: Date.now(), heure: $("alarme-heure").value || "07:30",
    nom: $("alarme-nom").value.trim(), jours, actif: true, dernier: "",
  });
  sauver(); majAlarmes();
  statut(`Alarme ajoutée à ${$("alarme-heure").value}.`);
});
function verifierAlarmes(maintenant) {
  const cle = `${maintenant.getFullYear()}-${maintenant.getMonth()}-${maintenant.getDate()} ${String(maintenant.getHours()).padStart(2, "0")}:${String(maintenant.getMinutes()).padStart(2, "0")}`;
  for (const alarme of alarmes) {
    if (!alarme.actif || alarme.dernier === cle) continue;
    const [h, m] = alarme.heure.split(":").map(Number);
    if (maintenant.getHours() !== h || maintenant.getMinutes() !== m) continue;
    if (alarme.jours?.length && !alarme.jours.includes(maintenant.getDay())) continue;
    alarme.dernier = cle;
    if (!alarme.jours?.length) alarme.actif = false;
    sauver(); majAlarmes();
    sonner(6000);
    notifier("Alarme Pwavron", alarme.nom || alarme.heure);
    statut(`Alarme : ${alarme.nom || alarme.heure} !`);
  }
}

// Chronomètre.
let chronoDebut = null, chronoEcoule = 0, tours = [];
const chronoMs = () => chronoEcoule + (chronoDebut ? performance.now() - chronoDebut : 0);
$("chrono-demarrer").addEventListener("click", () => {
  if (chronoDebut) {
    chronoEcoule = chronoMs(); chronoDebut = null;
    $("chrono-demarrer").textContent = "Reprendre";
  } else {
    chronoDebut = performance.now();
    $("chrono-demarrer").textContent = "Pause";
  }
});
$("chrono-tour").addEventListener("click", () => {
  tours.unshift(chronoMs());
  const liste = $("liste-tours");
  liste.replaceChildren(...tours.map((tour, index) => {
    const li = document.createElement("li");
    li.textContent = `Tour ${tours.length - index} · ${formaterDuree(tour, { centiemes: true })}`;
    return li;
  }));
  statut(`Tour enregistré : ${formaterDuree(tours[0], { centiemes: true })}.`);
});
$("chrono-reinitialiser").addEventListener("click", () => {
  chronoDebut = null; chronoEcoule = 0; tours = [];
  $("liste-tours").replaceChildren();
  $("chrono-demarrer").textContent = "Démarrer";
  $("chrono-affichage").textContent = "00:00.00";
});

// Minuteur.
let minuteurFin = null, minuteurReste = 300000, minuteurTotal = 300000;
function reglerMinuteur(secondes) {
  minuteurTotal = minuteurReste = secondes * 1000;
  minuteurFin = null;
  $("minuteur-demarrer").textContent = "Démarrer";
  $("minuteur-affichage").textContent = formaterDuree(minuteurReste);
}
for (const pastille of document.querySelectorAll("[data-minuteur]")) {
  pastille.addEventListener("click", () => {
    const secondes = Number(pastille.dataset.minuteur);
    $("minuteur-h").value = String(Math.floor(secondes / 3600));
    $("minuteur-m").value = String(Math.floor(secondes % 3600 / 60));
    $("minuteur-s").value = String(secondes % 60);
    reglerMinuteur(secondes);
    statut(`Minuteur réglé sur ${formaterDuree(secondes * 1000)}.`);
  });
}
const lireMinuteur = () => (Number($("minuteur-h").value) || 0) * 3600
  + (Number($("minuteur-m").value) || 0) * 60 + (Number($("minuteur-s").value) || 0);
$("minuteur-demarrer").addEventListener("click", () => {
  if (minuteurFin) {
    minuteurReste = Math.max(0, minuteurFin - Date.now());
    minuteurFin = null;
    $("minuteur-demarrer").textContent = "Reprendre";
    return;
  }
  if (minuteurReste <= 0 || minuteurReste === minuteurTotal) {
    reglerMinuteur(Math.max(1, lireMinuteur()));
  }
  minuteurFin = Date.now() + minuteurReste;
  $("minuteur-demarrer").textContent = "Pause";
});
$("minuteur-reinitialiser").addEventListener("click", () => {
  reglerMinuteur(Math.max(1, lireMinuteur()));
});

// Compte à rebours persisté.
function majRebours() {
  if (!rebours?.cible) {
    $("rebours-affichage").textContent = "--:--:--";
    $("rebours-cible").textContent = "";
    return;
  }
  const reste = resteAvant(rebours.cible);
  $("rebours-affichage").textContent = formaterDuree(reste);
  $("rebours-cible").textContent = `${rebours.nom || "Événement"} · ${formaterDate(new Date(rebours.cible))} ${formaterHeure(new Date(rebours.cible), { secondes: false })}`;
  if (reste === 0 && !rebours.sonne) {
    rebours.sonne = true; sauver();
    sonner(4000);
    notifier("Compte à rebours Pwavron", rebours.nom || "C'est l'heure !");
    statut(`Compte à rebours terminé : ${rebours.nom || "événement"}.`);
  }
}
$("rebours-form").addEventListener("submit", (evenement) => {
  evenement.preventDefault();
  if (!$("rebours-date").value) { statut("Choisis d'abord une date et une heure."); return; }
  rebours = { nom: $("rebours-nom").value.trim(),
    cible: new Date($("rebours-date").value).toISOString(), sonne: false };
  sauver(); majRebours();
  statut("Compte à rebours lancé.");
});
$("rebours-effacer").addEventListener("click", () => {
  rebours = null; sauver(); majRebours();
  statut("Compte à rebours effacé.");
});

// Boucle d'affichage, arrêtée onglet caché (batterie), reprise visible.
let minuteurId = null;
function tic() {
  const maintenant = new Date();
  $("heure-locale").textContent = formaterHeure(maintenant,
    { format12: reglages.format12, secondes: reglages.secondes });
  $("date-locale").textContent = formaterDate(maintenant);
  const s = maintenant.getSeconds() + maintenant.getMilliseconds() / 1000;
  const m = maintenant.getMinutes() + s / 60;
  const h = maintenant.getHours() % 12 + m / 60;
  $("aiguille-secondes").setAttribute("transform", `rotate(${s * 6} 100 100)`);
  $("aiguille-minutes").setAttribute("transform", `rotate(${m * 6} 100 100)`);
  $("aiguille-heures").setAttribute("transform", `rotate(${h * 30} 100 100)`);
  if (!$("panneau-horloge").hidden) majMondiale();
  verifierAlarmes(maintenant);
  if (chronoDebut) {
    $("chrono-affichage").textContent = formaterDuree(chronoMs(), { centiemes: true });
  }
  if (minuteurFin) {
    const reste = minuteurFin - Date.now();
    if (reste <= 0) {
      minuteurFin = null; minuteurReste = 0;
      $("minuteur-affichage").textContent = "00:00";
      $("minuteur-demarrer").textContent = "Démarrer";
      sonner(4000);
      notifier("Minuteur Pwavron", "Temps écoulé.");
      statut("Minuteur terminé !");
    } else {
      $("minuteur-affichage").textContent = formaterDuree(reste);
    }
  }
  majRebours();
}
function demarrerBoucle() {
  if (minuteurId) return;
  tic();
  minuteurId = setInterval(tic, reglages.secondes || chronoDebut ? 100 : 250);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clearInterval(minuteurId); minuteurId = null; }
  else demarrerBoucle();
});

$("aide-bouton").addEventListener("click", () => afficherAide("Aide — Horloge", [
  { titre: "Horloge mondiale", etapes: [
    "L'onglet Horloge montre l'heure locale en cadran et en chiffres.",
    "Choisis une ville dans la liste, puis touche Ajouter : son heure apparaît en dessous.",
    "Touche Retirer à côté d'une ville pour l'enlever.",
    "Menu trois points : format 12 h ou 24 h, secondes, thème clair ou sombre.",
    "Le bouton plein écran en haut affiche l'horloge en grand."] },
  { titre: "Alarmes", etapes: [
    "Onglet Alarmes : choisis l'heure, un nom si tu veux, puis les jours.",
    "Aucun jour coché = alarme une seule fois, au prochain passage de l'heure.",
    "Touche Ajouter l'alarme, puis Autoriser les notifications si tu veux être prévenu.",
    "Si l'autorisation n'est pas proposée, Horloge est sans doute ouverte depuis le portail installé : touche « Ouvrir dans Chrome pour autoriser », ou installe Horloge, puis autorise les notifications.",
    "La case à côté d'une alarme l'active ou la coupe, Supprimer l'efface."],
    note: "Limite honnête : application fermée, le navigateur ne garantit pas le réveil. Garde l'alarme du téléphone pour l'important." },
  { titre: "Chronomètre, minuteur, compte à rebours", etapes: [
    "Chrono : Démarrer, Tour à chaque passage, Pause, Réinitialiser.",
    "Minuteur : touche une durée rapide ou règle heures, minutes, secondes, puis Démarrer.",
    "Rebours : nomme l'événement, choisis date et heure, puis Lancer le compte à rebours.",
    "Le compte à rebours et les alarmes restent après fermeture de l'application."] },
]));
$("credits-bouton").addEventListener("click", () => {
  $("credits-texte").textContent =
    "Horloge Pwavron, code original sous licence AGPL-3.0-or-later. "
    + "Fuseaux horaires et formats par Intl, intégré au navigateur. "
    + "Aucune dépendance tierce, aucun serveur, aucune donnée envoyée. "
    + `Canal ${CANAL}, version ${VERSION}. Attention : Code généré par IA.`;
  $("panneau-credits").hidden = false;
});
$("credits-fermer").addEventListener("click", () => { $("panneau-credits").hidden = true; });

appliquerReglages();
majMondiale();
majAlarmes();
majRebours();
initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();
declarerTravailNonEnregistre(() => null);
enregistrerServiceWorker();
demarrerBoucle();
