// Compresseur vidéo Pwavron : calculs purs (préréglages, débit cible,
// estimation de taille, résolution), partagés et testables. Le moteur
// d'encodage reste Mediabunny, module inclus par défaut déjà partagé.
// Inspiration fonctionnelle d'un compresseur vidéo simple, aucun code
// repris.

export const PREREGLAGES_COMPRESSION = {
  leger: { libelle: "Léger", hauteurMax: 480, debitVideo: 800, debitAudio: 64 },
  equilibre: { libelle: "Équilibré", hauteurMax: 720, debitVideo: 2500, debitAudio: 96 },
  qualite: { libelle: "Qualité", hauteurMax: 1080, debitVideo: 6000, debitAudio: 128 },
};

// Débit vidéo (kb/s) pour viser un poids cible, audio déduit,
// borné pour rester encodable et honnête.
export function debitPourPoidsCible({ dureeSecondes, poidsCibleMo, debitAudio = 96 }) {
  if (!dureeSecondes || dureeSecondes <= 0 || !poidsCibleMo) return 0;
  const totalKbps = (poidsCibleMo * 1024 * 1024 * 8) / dureeSecondes / 1000;
  // 2 % de marge pour le conteneur.
  const video = Math.round(totalKbps * 0.98 - debitAudio);
  return Math.max(100, Math.min(50000, video));
}

// Estimation de taille en octets depuis débits et durée.
export function estimerTailleVideo({ dureeSecondes, debitVideo, debitAudio = 96 }) {
  if (!dureeSecondes || dureeSecondes <= 0) return 0;
  return Math.round(((debitVideo + debitAudio) * 1000 / 8) * dureeSecondes * 1.02);
}

// Dimensions de sortie : hauteur plafonnée, ratio conservé, côtés pairs
// (exigence des codecs), jamais d'agrandissement.
export function dimensionsCompression({ largeur, hauteur, hauteurMax }) {
  const w = Math.max(2, Math.round(largeur || 0));
  const h = Math.max(2, Math.round(hauteur || 0));
  if (!hauteurMax || h <= hauteurMax) {
    return { largeur: w - (w % 2), hauteur: h - (h % 2) };
  }
  const nh = Math.max(2, Math.round(hauteurMax));
  const nw = Math.max(2, Math.round(w * nh / h));
  return { largeur: nw - (nw % 2), hauteur: nh - (nh % 2) };
}
