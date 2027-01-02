// Worker de conversion média Pwavron : la conversion tourne hors du
// fil principal, l'interface reste libre et la conversion continue
// page masquée tant qu'Android ne gèle pas l'application. Android
// peut geler ou tuer une PWA en arrière-plan : aucun worker ne
// survit à ça, l'aide le dit et le verrou d'écran aide au premier
// plan. Repli fil principal si ce worker ne démarre pas.

import { convertirMedia } from "./media-conversion.js";

let media = null;
let controleEnCours = null;
let idEnCours = null;

async function chargerMedia() {
  if (media) return media;
  media = await import("./vendor/media-1.66.8.js");
  media.registerMp3Encoder();
  media.registerFlacEncoder();
  media.registerAacEncoder();
  return media;
}

self.addEventListener("message", async (evenement) => {
  const message = evenement.data ?? {};
  if (message.type === "annuler") {
    if (message.id === idEnCours) {
      try { await controleEnCours?.annuler(); } catch { /* déjà finie */ }
    }
    return;
  }
  if (message.type !== "convertir") return;
  const { id, fichier, sortie, bitrate } = message;
  idEnCours = id;
  const controle = {};
  controleEnCours = controle;
  try {
    let moteur;
    try {
      moteur = await chargerMedia();
    } catch (erreur) {
      // Échec avant tout travail : l'appelant peut retomber sur le
      // fil principal sans rien perdre.
      self.postMessage({
        type: "erreur", id, code: "worker-indisponible",
        message: `Moteur média indisponible dans le worker : ${erreur.message}`,
      });
      return;
    }
    self.postMessage({ type: "demarre", id });
    const buffer = await convertirMedia(moteur, fichier, sortie, {
      bitrate,
      controle,
      onProgress: (progression, secondes) =>
        self.postMessage({ type: "progression", id, progression, secondes }),
    });
    self.postMessage({ type: "termine", id, buffer }, [buffer]);
  } catch (erreur) {
    self.postMessage({
      type: "erreur", id,
      code: erreur.code ?? "conversion",
      message: erreur.message ?? String(erreur),
    });
  } finally {
    if (idEnCours === id) {
      idEnCours = null;
      controleEnCours = null;
    }
  }
});
