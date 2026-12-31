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
  let recharge = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    signaler("pret");
    if (avaitControleur && !recharge) { recharge = true; location.reload(); }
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
