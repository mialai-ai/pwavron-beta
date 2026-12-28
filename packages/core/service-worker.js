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

export function enregistrerServiceWorker(chemin = "service-worker.js") {
  if (!("serviceWorker" in navigator)) return;
  const avaitControleur = Boolean(navigator.serviceWorker.controller);
  let recharge = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (avaitControleur && !recharge) { recharge = true; location.reload(); }
  });
  navigator.serviceWorker
    .register(chemin, { updateViaCache: "none" })
    .then((enregistrement) => {
      const verifier = () => enregistrement.update().catch(() => {});
      verifier();
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) verifier();
      });
    })
    .catch(() => {});
}
