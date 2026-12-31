// Enregistrement du service worker, partagé par le portail et les
// applications. Code original, aucune dépendance.
//
// Cause du retour « ça affiche toujours la 3.1 » du 2026-12-28 : GitHub
// Pages sert Cache-Control: max-age=600, et un fetch() par défaut peut être
// servi par le cache HTTP sans revalidation. Les service workers forcent
// donc la revalidation (cache: "no-cache") pour tout ce qui n'est pas
// immuable, et cet enregistrement demande explicitement une vérification
// de mise à jour à l'ouverture et à chaque retour au premier plan, pour
// qu'une application restée ouverte ou rouverte suive la version en ligne
// sans action de l'utilisateur. Rechargement unique quand un nouveau
// service worker prend la main, jamais de mélange ancien/nouveau code.
//
// État et auto-réparation, bug « 405 Not Allowed » du 2026-12-31 : un
// service worker absent ou jamais activé casse le hors-ligne et le
// partage système en silence. L'enregistrement signale donc son état à
// l'application (onEtat : "pret", "activation", "echec",
// "indisponible"), réveille un service worker resté en attente, et
// retente proprement après un échec d'enregistrement ou une installation
// devenue redondante, au lieu d'abandonner sans un mot.


// Garde anti-perte à l'actualisation, retour de Miai du 2026-12-31 :
// « sur toutes les apps, on peut actualiser (voir même actualisation de
// update automatique) sans confirmation avant save ». Chaque application
// déclare une fonction d'état interrogée au moment venu (jamais un
// booléen figé) : elle renvoie null quand rien n'est à perdre, sinon
// { perdu: "modifications de « lettre.docx »", enregistrer: fonction }
// où enregistrer est facultatif. Effets :
// - actualisation/fermeture manuelle : beforeunload n'est armé que
//   quand il y a réellement quelque chose à perdre, aucune confirmation
//   parasite sur une fermeture propre. Limite honnête : sur Android,
//   beforeunload n'est pas garanti (balayage de l'application, onglet
//   tué par le système) ; c'est un filet, pas une promesse.
// - mise à jour automatique : quand un nouveau service worker prend la
//   main et qu'un travail non enregistré existe, la page ne recharge
//   plus toute seule. Proposition discrète : enregistrer puis
//   recharger, recharger en perdant les modifications, ou plus tard ;
//   si l'état redevient propre, la mise à jour en attente s'applique
//   d'elle-même, une seule fois, sans mélange ancien/nouveau code.
//   Quand rien n'est en cours, rechargement unique automatique comme
//   avant.
let gardeTravail = null;
let miseAJourEnAttente = false;
let rechargeFaite = false;
let bandeauMiseAJour = null;
let surveillanceMiseAJour = null;
const fenetresArmees = new WeakSet();

export function declarerTravailNonEnregistre(fonction,
  { fenetre = globalThis } = {}) {
  gardeTravail = { fonction, fenetre };
  if (fenetre?.addEventListener && !fenetresArmees.has(fenetre)) {
    fenetresArmees.add(fenetre);
    fenetre.addEventListener("beforeunload", (evenement) => {
      if (gardeTravail?.fenetre !== fenetre) return;
      const travail = travailNonEnregistre();
      if (!travail) return;
      evenement.preventDefault();
      evenement.returnValue = travail.perdu;
    });
  }
  return () => { if (gardeTravail?.fonction === fonction) gardeTravail = null; };
}

export function travailNonEnregistre() {
  if (!gardeTravail) return null;
  let resultat;
  try { resultat = gardeTravail.fonction(); } catch { return null; }
  if (!resultat) return null;
  return typeof resultat === "string" ? { perdu: resultat } : resultat;
}

function rechargerUneFois() {
  if (rechargeFaite) return;
  rechargeFaite = true;
  if (surveillanceMiseAJour) {
    clearInterval(surveillanceMiseAJour);
    surveillanceMiseAJour = null;
  }
  const fenetre = gardeTravail?.fenetre ?? globalThis;
  (fenetre.location ?? globalThis.location)?.reload?.();
}

function surveillerMiseAJour() {
  if (surveillanceMiseAJour) return;
  surveillanceMiseAJour = setInterval(() => {
    if (miseAJourEnAttente && !travailNonEnregistre()) rechargerUneFois();
  }, 1000);
}

function proposerMiseAJour(travail) {
  miseAJourEnAttente = true;
  surveillerMiseAJour();
  const fenetre = gardeTravail?.fenetre ?? globalThis;
  const doc = fenetre.document ?? globalThis.document;
  if (!doc?.createElement || !doc.body || bandeauMiseAJour) return;
  const bandeau = doc.createElement("div");
  bandeau.setAttribute?.("role", "alertdialog");
  bandeau.setAttribute?.("aria-label", "Mise à jour prête");
  bandeau.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;"
    + "z-index:9999;background:#171722;color:#f4f2ea;border:1px solid #34344a;"
    + "border-radius:16px;padding:12px 14px;font:inherit;"
    + "box-shadow:0 8px 32px rgb(0 0 0 / 45%)";
  const texte = doc.createElement("p");
  texte.style.cssText = "margin:0 0 10px";
  texte.textContent = `Mise à jour prête. Recharger maintenant perdrait : `
    + `${travail.perdu}.`;
  bandeau.append(texte);
  const rangee = doc.createElement("div");
  rangee.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
  const bouton = (libelle, action) => {
    const element = doc.createElement("button");
    element.type = "button";
    element.textContent = libelle;
    element.style.cssText = "min-height:40px;border-radius:999px;"
      + "border:1px solid #34344a;background:#222233;color:#f4f2ea;"
      + "padding:6px 14px;font:inherit;font-weight:650;cursor:pointer";
    element.addEventListener("click", action);
    rangee.append(element);
    return element;
  };
  if (typeof travail.enregistrer === "function") {
    bouton("Enregistrer puis recharger", async () => {
      try { await travail.enregistrer(); } catch { /* état revérifié */ }
      if (!travailNonEnregistre()) rechargerUneFois();
      else texte.textContent = "Toujours des modifications non "
        + `enregistrées : ${travailNonEnregistre().perdu}. `
        + "La mise à jour s'appliquera dès l'enregistrement terminé.";
    });
  }
  bouton("Recharger en perdant les modifications", () => rechargerUneFois());
  bouton("Plus tard", () => {
    bandeau.remove?.();
    bandeauMiseAJour = null;
    // La surveillance continue : dès l'état propre, rechargement unique.
  });
  bandeau.append(rangee);
  doc.body.append(bandeau);
  bandeauMiseAJour = bandeau;
}

export function enregistrerServiceWorker(chemin = "service-worker.js",
  { onEtat = () => {} } = {}) {
  const signaler = (etat) => {
    try { onEtat(etat); } catch { /* l'état ne doit rien casser */ }
  };
  if (!("serviceWorker" in navigator)) {
    signaler("indisponible");
    return Promise.resolve("indisponible");
  }
  const avaitControleur = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    signaler("pret");
    if (!avaitControleur || rechargeFaite) return;
    const travail = travailNonEnregistre();
    if (travail) proposerMiseAJour(travail);
    else rechargerUneFois();
  });

  let tentatives = 0;
  const reessayer = () => {
    if (tentatives >= 2) { signaler("echec"); return; }
    tentatives += 1;
    signaler("activation");
    setTimeout(() => { demarrer(); }, 2000 * tentatives);
  };

  const suivre = (enregistrement) => {
    let reveille = false;
    const verifierEtat = () => {
      if (enregistrement.waiting) {
        // Resté en attente malgré skipWaiting à l'installation : le
        // réveiller explicitement plutôt que d'attendre une fermeture.
        signaler("activation");
        if (!reveille) {
          reveille = true;
          enregistrement.waiting.postMessage({ type: "pwavron-skip-waiting" });
        }
      } else if (enregistrement.installing) {
        signaler("activation");
      } else if (enregistrement.active) {
        signaler(navigator.serviceWorker.controller ? "pret" : "activation");
      }
    };
    enregistrement.addEventListener?.("updatefound", () => {
      const nouveau = enregistrement.installing;
      signaler("activation");
      nouveau?.addEventListener?.("statechange", () => {
        if (nouveau.state === "activated") verifierEtat();
        else if (nouveau.state === "redundant") reessayer();
      });
    });
    verifierEtat();
    navigator.serviceWorker.ready
      ?.then(() => signaler(
        navigator.serviceWorker.controller ? "pret" : "activation"))
      .catch(() => {});
    const verifier = () => enregistrement.update()
      .then(verifierEtat).catch(() => {});
    verifier();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) verifier();
    });
    return enregistrement.active && navigator.serviceWorker.controller
      ? "pret" : "activation";
  };

  const demarrer = () => navigator.serviceWorker
    .register(chemin, { updateViaCache: "none" })
    .then(suivre)
    .catch(() => { reessayer(); return "echec"; });
  return demarrer();
}
