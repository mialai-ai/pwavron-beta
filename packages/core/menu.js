// Menu trois points partagé Pwavron : feuille du bas sur mobile, déroulant
// sur bureau. Le panneau et ses boutons vivent dans le HTML de chaque
// application, avec leurs identifiants et gestionnaires habituels ; ce
// module ne fait qu'ouvrir, fermer et garder l'état aria cohérent.
// Code original, aucune dépendance.

import { LIEN_GITHUB } from "./index.js";

export function initialiserMenusPlus(racine = globalThis.document) {
  if (!racine || typeof racine.querySelectorAll !== "function") return 0;
  let boutons;
  try {
    boutons = [...racine.querySelectorAll("[data-menu-plus]")];
  } catch {
    return 0;
  }
  const panneaux = new Map();
  for (const bouton of boutons) {
    const id = bouton.dataset?.menuPlus ?? bouton.getAttribute?.("data-menu-plus");
    const panneau = id ? racine.getElementById?.(id) : null;
    if (!panneau) continue;
    panneaux.set(bouton, panneau);
    bouton.setAttribute?.("aria-haspopup", "menu");
    bouton.setAttribute?.("aria-expanded", panneau.hidden ? "false" : "true");
    bouton.addEventListener?.("click", () => {
      const ouvrir = panneau.hidden;
      fermerTous();
      if (ouvrir) {
        panneau.hidden = false;
        bouton.setAttribute?.("aria-expanded", "true");
        panneau.querySelector?.("button, a, select, input")?.focus?.();
      }
    });
    // Choisir une action referme le menu, sauf réglage à garder ouvert.
    panneau.addEventListener?.("click", (evenement) => {
      const cible = evenement?.target;
      const action = cible?.closest?.("button, a");
      if (action && !action.dataset?.garderOuvert) fermerTous();
    });
  }
  function fermerTous() {
    for (const [bouton, panneau] of panneaux) {
      panneau.hidden = true;
      bouton.setAttribute?.("aria-expanded", "false");
    }
  }
  racine.addEventListener?.("click", (evenement) => {
    const cible = evenement?.target;
    if (!cible?.closest) return;
    if (cible.closest("[data-menu-plus]")) return;
    for (const panneau of panneaux.values()) {
      if (panneau.contains?.(cible)) return;
    }
    fermerTous();
  });
  racine.addEventListener?.("keydown", (evenement) => {
    if (evenement?.key === "Escape") fermerTous();
  });
  ajouterLiensGithub(racine);
  return panneaux.size;
}

// Appui long tactile et clic droit ouvrent le même menu contextuel que le
// bouton d'actions visible. Le rappel reçoit l'élément visé.
export function attacherMenuContextuel(element, rappel, delaiMs = 450) {
  if (!element?.addEventListener || typeof rappel !== "function") return;
  // Marqueur explicite : l'infobulle d'appui long ne doit jamais doubler
  // un menu contextuel déjà prévu sur cet élément.
  try {
    if (element.dataset) element.dataset.appuiLong = "personnalise";
    element.setAttribute?.("data-appui-long", "personnalise");
  } catch { /* élément simulé ou figé : le menu reste branché. */ }
  let minuteur = null;
  let declenche = false;
  element.addEventListener("contextmenu", (evenement) => {
    evenement.preventDefault?.();
    rappel(element, evenement);
  });
  element.addEventListener("pointerdown", (evenement) => {
    if (evenement.pointerType && evenement.pointerType !== "touch") return;
    declenche = false;
    minuteur = setTimeout(() => {
      declenche = true;
      rappel(element, evenement);
    }, delaiMs);
  });
  const annuler = () => { if (minuteur) clearTimeout(minuteur); minuteur = null; };
  element.addEventListener("pointerup", annuler);
  element.addEventListener("pointercancel", annuler);
  element.addEventListener("pointermove", annuler);
  element.addEventListener("click", (evenement) => {
    if (declenche) { evenement.preventDefault?.(); evenement.stopPropagation?.(); declenche = false; }
  }, true);
}

// Infobulle tactile partagée : appui long sur un bouton affiche son nom et
// une courte description, sauf si l'élément porte déjà un autre appui long
// (data-appui-long="personnalise", posé par attacherMenuContextuel et par
// les entrées de fichiers, cartes média et touches de piano). Le survol
// bureau garde l'infobulle native title, alignée sur la même description ;
// le focus clavier affiche la bulle. Code original, aucune dépendance.

const DESCRIPTIONS_BOUTONS = {
  "plus d'actions": "Ouvre les actions secondaires et les réglages de cette application.",
  "plus d’actions": "Ouvre les actions secondaires et les réglages de cette application.",
  "plus d'options": "Ouvre les options secondaires de cette application.",
  "plus d’options": "Ouvre les options secondaires de cette application.",
  "plus d'actions et réglages": "Ouvre les formats, les modules et les réglages de conversion.",
  "retour au portail": "Revient au catalogue des applications Pwavron.",
  "retour au gestionnaire de fichiers": "Revient au dossier ouvert dans le Gestionnaire de fichiers.",
  "fermer": "Ferme ce panneau et revient à l'écran principal.",
  "historique": "Affiche les calculs récents, réutilisables ou effaçables.",
  "réglages": "Ouvre les réglages de cette application.",
  "crédits et licences": "Affiche les crédits, les licences et les modules utilisés.",
  "crédits, inspirations et licences": "Affiche les crédits, les inspirations et les licences.",
  "aide": "Affiche l'aide pas à pas de cette application.",
  "aide et limites": "Affiche l'aide pas à pas et les limites de cette application.",
  "code source sur github": "Ouvre le dépôt GitHub de Pwavron dans un nouvel onglet.",
  "modules": "Affiche les modules inclus par défaut et les gros modules optionnels, avec leur poids et leur licence.",
  "formats pris en charge": "Affiche la matrice des formats convertibles et leurs limites.",
  "convertir": "Lance la conversion des fichiers de la file.",
  "vider la file": "Retire tous les fichiers en attente de conversion.",
  "nouveau": "Crée un nouveau document vide.",
  "ouvrir": "Ouvre un fichier depuis un dossier, l'espace interne ou un import.",
  "enregistrer": "Enregistre dans le fichier d'origine quand c'est autorisé.",
  "enregistrer sous": "Enregistre une copie à un autre endroit, sans écrasement silencieux.",
  "exporter": "Exporte le document par téléchargement ou partage.",
  "rechercher": "Recherche et remplace dans le document.",
  "exécuter": "Exécute le code dans un cadre isolé, sans accès aux données Pwavron.",
  "arrêter": "Arrête immédiatement l'exécution en cours.",
  "présenter": "Affiche la présentation en plein écran.",
  "annuler": "Revient à l'état précédent.",
  "rétablir": "Refait l'action annulée.",
  "comparer avant et après": "Compare l'image d'origine et le résultat.",
  "effacer le dernier caractère": "Supprime le dernier caractère saisi.",
  "diminuer le tempo": "Diminue le tempo d'un battement par minute.",
  "augmenter le tempo": "Augmente le tempo d'un battement par minute.",
  "lecture aléatoire": "Lit la file dans un ordre aléatoire.",
  "précédent": "Revient à l'élément précédent.",
  "suivant": "Passe à l'élément suivant.",
  "lire ou pause": "Lance la lecture ou met en pause.",
  "répétition": "Change le mode de répétition de la lecture.",
  "file, paroles et réglages audio": "Affiche la file d'attente, les paroles et les réglages audio.",
  "favori": "Ajoute ou retire cet élément des favoris.",
  "actions photo": "Ouvre les actions pour cette photo.",
  "actions vidéo": "Ouvre les actions pour cette vidéo.",
  "photo précédente": "Affiche la photo précédente.",
  "photo suivante": "Affiche la photo suivante.",
  "vidéo précédente": "Affiche la vidéo précédente.",
  "vidéo suivante": "Affiche la vidéo suivante.",
  "zoom arrière": "Réduit l'affichage.",
  "zoom avant": "Agrandit l'affichage.",
  "diaporama": "Lance le diaporama des photos.",
  "pivoter l’affichage": "Pivote l'affichage sans modifier le fichier.",
  "sous-titres": "Affiche ou masque les sous-titres disponibles.",
  "picture-in-picture": "Affiche la vidéo en fenêtre flottante si le navigateur le permet.",
  "plein écran": "Affiche la vidéo en plein écran.",
  "diapositive précédente": "Affiche la diapositive précédente.",
  "diapositive suivante": "Affiche la diapositive suivante.",
};

function textePropre(valeur) {
  return String(valeur ?? "").replace(/\s+/g, " ").trim();
}

function nomBouton(bouton) {
  return textePropre(
    bouton?.dataset?.nom
    ?? bouton?.getAttribute?.("aria-label")
    ?? bouton?.getAttribute?.("title")
    ?? bouton?.textContent,
  );
}

function descriptionBouton(bouton, nom) {
  const explicite = textePropre(
    bouton?.dataset?.description
    ?? bouton?.getAttribute?.("data-description")
    ?? bouton?.getAttribute?.("aria-description"),
  );
  if (explicite) return explicite;
  const titre = textePropre(bouton?.getAttribute?.("title"));
  if (titre && titre !== nom && !titre.startsWith(`${nom} — `)) return titre;
  const connue = DESCRIPTIONS_BOUTONS[nom.toLocaleLowerCase("fr-FR")];
  if (connue) return connue;
  if (/^actions pour /i.test(nom)) {
    return "Ouvre le menu d'actions pour cet élément : ouvrir, convertir, renommer, supprimer et plus.";
  }
  if (/^[0-9]$/.test(nom)) return `Insère le chiffre ${nom} dans le calcul.`;
  if (nom.length === 1) return `Insère « ${nom} » dans le calcul ou le document.`;
  return `Active « ${nom} ».`;
}

// Aligne nom accessible et infobulle native sur la description, pour qu'aucun
// bouton icône ne reste muet, y compris ceux créés après le chargement.
export function annoterBoutonInfobulle(bouton) {
  if (!bouton || bouton.dataset?.appuiLong || bouton.getAttribute?.("data-appui-long")) {
    return null;
  }
  try {
    const nom = nomBouton(bouton);
    if (!nom) return null;
    const description = descriptionBouton(bouton, nom);
    if (!bouton.getAttribute?.("aria-label")) bouton.setAttribute?.("aria-label", nom);
    bouton.setAttribute?.("title", `${nom} — ${description}`);
    if (bouton.dataset && !bouton.dataset.description) {
      bouton.dataset.description = description;
    }
    return { nom, description };
  } catch {
    return null;
  }
}

function boutonVise(cible) {
  const bouton = cible?.closest?.("button, a.retour, [role='button']");
  if (!bouton || bouton.disabled || bouton.getAttribute?.("aria-disabled") === "true") {
    return null;
  }
  // Exception explicite : autre appui long déjà prévu sur le bouton lui-même.
  if (bouton.dataset?.appuiLong || bouton.getAttribute?.("data-appui-long")
      || bouton.dataset?.sansInfobulle || bouton.getAttribute?.("data-sans-infobulle")) {
    return null;
  }
  return bouton;
}

export function initialiserInfobullesBoutons(racine = globalThis.document, options = {}) {
  if (!racine?.addEventListener) return 0;
  const delaiMs = options.delaiMs ?? 450;
  const delaiMasquageMs = options.delaiMasquageMs ?? 1400;
  let compte = 0;
  const annoterTous = (portee) => {
    try {
      for (const bouton of portee?.querySelectorAll?.("button, a.retour, [role='button']") ?? []) {
        if (annoterBoutonInfobulle(bouton)) compte += 1;
      }
    } catch { /* portée simulée incomplète : la délégation reste active. */ }
  };
  annoterTous(racine);

  // Boutons créés plus tard : annotés dès leur insertion, sans rescan.
  let observateur = null;
  try {
    const MutationObserverGlobal = globalThis.MutationObserver;
    const cibleObservation = racine.body ?? racine;
    if (MutationObserverGlobal && cibleObservation) {
      observateur = new MutationObserverGlobal((mutations) => {
        for (const mutation of mutations) {
          for (const noeud of mutation.addedNodes ?? []) {
            if (noeud?.matches?.("button, a.retour, [role='button']")) {
              annoterBoutonInfobulle(noeud);
            }
            annoterTous(noeud);
          }
        }
      });
      observateur.observe(cibleObservation, { childList: true, subtree: true });
    }
  } catch { observateur = null; }

  let bulle = null;
  let minuteur = null;
  let minuteurMasquage = null;
  let boutonActif = null;
  let depart = null;
  let appuiLongDeclenche = false;
  let clicASupprimer = null;

  const assurerBulle = () => {
    if (bulle) return bulle;
    try {
      bulle = racine.createElement?.("div");
      if (!bulle) return null;
      bulle.className = "infobulle-bouton";
      bulle.id = "infobulle-bouton";
      bulle.setAttribute?.("role", "tooltip");
      bulle.hidden = true;
      const titre = racine.createElement?.("strong");
      const texte = racine.createElement?.("span");
      if (titre && texte && bulle.append) bulle.append(titre, texte);
      (racine.body ?? racine).append?.(bulle);
    } catch { bulle = null; }
    return bulle;
  };

  const masquer = () => {
    if (minuteurMasquage) clearTimeout(minuteurMasquage);
    minuteurMasquage = null;
    if (bulle) bulle.hidden = true;
    boutonActif?.removeAttribute?.("aria-describedby");
    boutonActif = null;
  };

  const montrer = (bouton) => {
    const infos = annoterBoutonInfobulle(bouton);
    const element = assurerBulle();
    if (!infos || !element) return false;
    if (minuteurMasquage) clearTimeout(minuteurMasquage);
    minuteurMasquage = null;
    boutonActif = bouton;
    const [titre, texte] = element.children ?? [];
    if (titre && texte) {
      titre.textContent = infos.nom;
      texte.textContent = infos.description;
    } else {
      element.textContent = `${infos.nom} — ${infos.description}`;
    }
    element.hidden = false;
    bouton.setAttribute?.("aria-describedby", "infobulle-bouton");
    // Position près du bouton, bornée à l'écran : au-dessus si la place le
    // permet, sinon en dessous. Sans mesures (DOM simulé), la CSS centre.
    try {
      const rect = bouton.getBoundingClientRect?.();
      const fenetre = racine.defaultView ?? globalThis;
      if (rect && fenetre.innerWidth) {
        const largeur = Math.min(300, fenetre.innerWidth - 24);
        element.style.maxWidth = `${largeur}px`;
        const hauteur = element.offsetHeight || 72;
        const gauche = Math.max(12, Math.min(
          rect.left + rect.width / 2 - largeur / 2,
          fenetre.innerWidth - largeur - 12,
        ));
        const dessus = rect.top - hauteur - 10;
        element.style.left = `${gauche}px`;
        element.style.top = `${dessus >= 12 ? dessus : rect.bottom + 10}px`;
      }
    } catch { /* position CSS par défaut. */ }
    return true;
  };

  const annulerMinuteur = () => {
    if (minuteur) clearTimeout(minuteur);
    minuteur = null;
  };

  racine.addEventListener("pointerdown", (evenement) => {
    if (evenement.pointerType === "mouse") return;
    const bouton = boutonVise(evenement.target);
    annulerMinuteur();
    appuiLongDeclenche = false;
    if (!bouton) return;
    depart = { x: evenement.clientX ?? 0, y: evenement.clientY ?? 0, bouton };
    minuteur = setTimeout(() => {
      minuteur = null;
      if (montrer(bouton)) {
        appuiLongDeclenche = true;
        clicASupprimer = bouton;
        try { globalThis.navigator?.vibrate?.(10); } catch { /* vibration optionnelle. */ }
      }
    }, delaiMs);
  });

  racine.addEventListener("pointermove", (evenement) => {
    if (!depart) return;
    const dx = (evenement.clientX ?? 0) - depart.x;
    const dy = (evenement.clientY ?? 0) - depart.y;
    if (dx * dx + dy * dy > 100) {
      annulerMinuteur();
      depart = null;
    }
  });

  const relacher = () => {
    annulerMinuteur();
    depart = null;
    if (appuiLongDeclenche) {
      // Laisser la bulle lisible un court instant après le relâchement.
      minuteurMasquage = setTimeout(masquer, delaiMasquageMs);
      appuiLongDeclenche = false;
    }
  };
  racine.addEventListener("pointerup", relacher);
  racine.addEventListener("pointercancel", relacher);

  // Le relâchement après appui long ne doit pas déclencher l'action.
  racine.addEventListener("click", (evenement) => {
    if (!clicASupprimer) return;
    const bouton = boutonVise(evenement.target);
    if (bouton === clicASupprimer) {
      evenement.preventDefault?.();
      evenement.stopPropagation?.();
      evenement.stopImmediatePropagation?.();
    }
    clicASupprimer = null;
  }, true);

  // Pas de menu système par-dessus la bulle sur tactile ; le clic droit
  // bureau garde son comportement habituel.
  racine.addEventListener("contextmenu", (evenement) => {
    if (appuiLongDeclenche && boutonVise(evenement.target)) {
      evenement.preventDefault?.();
    }
  }, true);

  // Focus clavier : même bulle, sans gêner le toucher (focus-visible).
  racine.addEventListener("focusin", (evenement) => {
    const bouton = boutonVise(evenement.target);
    if (!bouton) return;
    let clavier = true;
    try { clavier = bouton.matches?.(":focus-visible") ?? true; } catch { clavier = true; }
    if (clavier) montrer(bouton);
  });
  racine.addEventListener("focusout", (evenement) => {
    if (boutonVise(evenement.target) === boutonActif) masquer();
  });
  racine.addEventListener("keydown", (evenement) => {
    if (evenement.key === "Escape") masquer();
  });

  return compte;
}

// Installation PWA depuis le menu trois points seulement, aucune bannière.
// L'événement beforeinstallprompt est capturé tôt par un petit script en
// tête de page (window.__pwavronInviteInstallation) puis ici ; sans invite
// native, le bouton affiche des instructions courtes et honnêtes.
export function initialiserInstallationPwa(racine = globalThis.document, fenetre = globalThis) {
  if (!racine?.querySelectorAll || !fenetre?.addEventListener) return 0;
  let invite = fenetre.__pwavronInviteInstallation ?? null;
  let installee = false;
  try {
    installee = Boolean(
      fenetre.matchMedia?.("(display-mode: standalone)")?.matches
      || fenetre.navigator?.standalone,
    );
  } catch { installee = false; }

  const boutons = [];
  const maj = () => {
    for (const { bouton, instructions } of boutons) {
      if (installee) {
        bouton.textContent = "Application installée";
        bouton.disabled = true;
        bouton.setAttribute?.("aria-label", "Application installée");
        bouton.setAttribute?.("title", "Application installée — déjà sur cet appareil.");
        if (instructions) instructions.hidden = true;
      } else {
        bouton.textContent = "Installer l'application";
        bouton.disabled = false;
        bouton.setAttribute?.("aria-label", "Installer l'application");
        bouton.setAttribute?.("title",
          "Installer l'application — l'ajoute à l'écran d'accueil, hors connexion.");
      }
    }
  };

  const instructionsTexte = () => {
    const agent = fenetre.navigator?.userAgent ?? "";
    if (/iphone|ipad|ipod/i.test(agent)) {
      return "Sur iPhone ou iPad : touchez Partager dans Safari, puis « Sur l'écran d'accueil ».";
    }
    return "Ce navigateur ne propose pas l'installation directe ici : ouvrez son menu, puis « Installer l'application » ou « Ajouter à l'écran d'accueil ».";
  };

  let panneaux = [];
  try { panneaux = [...racine.querySelectorAll(".menu-plus")]; } catch { panneaux = []; }
  for (const panneau of panneaux) {
    if (!panneau || panneau.querySelector?.("[data-installer-pwa]")) continue;
    let bouton = null;
    let instructions = null;
    try {
      bouton = racine.createElement?.("button");
      instructions = racine.createElement?.("p");
    } catch { bouton = null; }
    if (!bouton) continue;
    bouton.type = "button";
    bouton.className = "installer-pwa";
    bouton.dataset.installerPwa = "1";
    bouton.dataset.garderOuvert = "1"; // repli instructions visible dans le menu
    bouton.dataset.description =
      "Ajoute cette application à l'écran d'accueil, utilisable hors connexion.";
    bouton.setAttribute?.("data-installer-pwa", "1");
    if (instructions) {
      instructions.className = "menu-texte installer-instructions";
      instructions.hidden = true;
      instructions.textContent = instructionsTexte();
    }
    bouton.addEventListener?.("click", async () => {
      if (installee) return;
      if (!invite) {
        if (instructions) {
          instructions.textContent = instructionsTexte();
          instructions.hidden = false;
        }
        return;
      }
      const inviteCourante = invite;
      invite = null;
      fenetre.__pwavronInviteInstallation = null;
      try {
        await inviteCourante.prompt();
        const choix = await inviteCourante.userChoice;
        if (choix?.outcome === "accepted") {
          installee = true;
          maj();
        } else if (instructions) {
          instructions.textContent = instructionsTexte();
          instructions.hidden = false;
        }
      } catch {
        if (instructions) {
          instructions.textContent = instructionsTexte();
          instructions.hidden = false;
        }
      }
    });
    try {
      if (panneau.prepend) panneau.prepend(bouton, instructions);
      else { panneau.append?.(bouton); if (instructions) panneau.append?.(instructions); }
    } catch { continue; }
    boutons.push({ bouton, instructions });
  }

  fenetre.addEventListener("beforeinstallprompt", (evenement) => {
    evenement.preventDefault?.();
    invite = evenement;
    fenetre.__pwavronInviteInstallation = evenement;
    maj();
  });
  fenetre.addEventListener("appinstalled", () => {
    installee = true;
    invite = null;
    fenetre.__pwavronInviteInstallation = null;
    maj();
  });
  maj();
  return boutons.length;
}

// Lien GitHub dans chaque menu trois points, portail et applications :
// dépôt du canal courant, ouverture externe propre, libellé clair.
export function ajouterLiensGithub(racine = globalThis.document) {
  if (!racine?.querySelectorAll) return 0;
  let panneaux = [];
  try { panneaux = [...racine.querySelectorAll(".menu-plus")]; } catch { return 0; }
  let compte = 0;
  for (const panneau of panneaux) {
    if (!panneau || panneau.querySelector?.("[data-lien-github]")) continue;
    let lien = null;
    try { lien = racine.createElement?.("a"); } catch { lien = null; }
    if (!lien) continue;
    lien.className = "lien-github";
    lien.href = LIEN_GITHUB;
    lien.target = "_blank";
    lien.rel = "noopener noreferrer";
    lien.dataset.lienGithub = "1";
    lien.dataset.description =
      "Ouvre le dépôt GitHub de Pwavron dans un nouvel onglet.";
    lien.setAttribute?.("data-lien-github", "1");
    lien.setAttribute?.("aria-label", "Code source sur GitHub");
    lien.setAttribute?.("title",
      "Code source sur GitHub — ouvre le dépôt Pwavron dans un nouvel onglet.");
    const icone = racine.createElement?.("span");
    if (icone) { icone.className = "lien-github-icone"; icone.setAttribute?.("aria-hidden", "true"); icone.textContent = "</>"; }
    const libelle = racine.createElement?.("span");
    if (libelle) libelle.textContent = "Code source sur GitHub";
    if (icone && libelle && lien.append) lien.append(icone, libelle);
    else lien.textContent = "Code source sur GitHub";
    panneau.append?.(lien);
    compte += 1;
  }
  return compte;
}

// Aide pas à pas partagée : des gestes concrets, numérotés, dans un
// panneau en sous-menu. sections = [{ titre, etapes: [..], note? }].
// Aucun pavé : chaque étape dit quoi toucher et ce qui se passe.
export function afficherAide(titre, sections, racine = globalThis.document) {
  if (!racine?.createElement || !racine.body) return false;
  racine.querySelector?.(".aide-voile")?.remove?.();
  const declencheur = racine.activeElement ?? null;
  const voile = racine.createElement("div");
  voile.className = "aide-voile";
  const panneau = racine.createElement("section");
  panneau.className = "aide-panneau";
  panneau.setAttribute?.("role", "dialog");
  panneau.setAttribute?.("aria-modal", "true");
  panneau.setAttribute?.("aria-label", titre);
  const entete = racine.createElement("h2");
  entete.textContent = titre;
  panneau.append(entete);
  for (const section of sections ?? []) {
    if (section.titre) {
      const h = racine.createElement("h3");
      h.textContent = section.titre;
      panneau.append(h);
    }
    if (section.etapes?.length) {
      const liste = racine.createElement("ol");
      for (const etape of section.etapes) {
        const li = racine.createElement("li");
        li.textContent = etape;
        liste.append(li);
      }
      panneau.append(liste);
    }
    if (section.note) {
      const p = racine.createElement("p");
      p.className = "aide-note";
      p.textContent = section.note;
      panneau.append(p);
    }
  }
  const fermer = racine.createElement("button");
  fermer.type = "button";
  fermer.className = "aide-fermer";
  fermer.textContent = "Fermer";
  const clore = () => {
    voile.remove?.();
    racine.removeEventListener?.("keydown", surTouche);
    declencheur?.focus?.();
  };
  const surTouche = (evenement) => { if (evenement.key === "Escape") clore(); };
  fermer.addEventListener?.("click", clore);
  voile.addEventListener?.("click", (evenement) => {
    if (evenement.target === voile) clore();
  });
  racine.addEventListener?.("keydown", surTouche);
  panneau.append(fermer);
  voile.append(panneau);
  racine.body.append(voile);
  fermer.focus?.();
  return true;
}
