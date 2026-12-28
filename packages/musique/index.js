// Logique musicale partagée : notes, fréquences, cents, presets, tap tempo.
// Code original Pwavron. La détection de hauteur vient de Pitchy, voir vendor/.

export const NOTES = ["Do", "Do♯", "Ré", "Ré♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];

export function frequenceDepuisMidi(midi, referenceA4 = 440) {
  return referenceA4 * 2 ** ((midi - 69) / 12);
}

export function midiDepuisFrequence(frequence, referenceA4 = 440) {
  return 69 + 12 * Math.log2(frequence / referenceA4);
}

export function noteDepuisFrequence(frequence, referenceA4 = 440) {
  if (!Number.isFinite(frequence) || frequence <= 0) return null;
  const midiExact = midiDepuisFrequence(frequence, referenceA4);
  const midi = Math.round(midiExact);
  const cents = Math.round((midiExact - midi) * 100);
  return {
    midi,
    nom: NOTES[((midi % 12) + 12) % 12],
    octave: Math.floor(midi / 12) - 1,
    cents,
    frequenceCible: frequenceDepuisMidi(midi, referenceA4),
  };
}

export function centsEntre(frequence, cible) {
  return Math.round(1200 * Math.log2(frequence / cible));
}

export const PRESETS = {
  chromatique: { nom: "Chromatique", cordes: [] },
  guitare: { nom: "Guitare", cordes: [40, 45, 50, 55, 59, 64] },
  basse: { nom: "Basse", cordes: [28, 33, 38, 43] },
  violon: { nom: "Violon", cordes: [55, 62, 69, 76] },
  ukulele: { nom: "Ukulélé", cordes: [67, 60, 64, 69] },
};

export function nomNoteMidi(midi) {
  return `${NOTES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

// Tap tempo : moyenne des derniers intervalles, réinitialisé après 2 s.
export function creerTapTempo() {
  let frappes = [];
  return {
    frapper(maintenantMs) {
      if (frappes.length && maintenantMs - frappes[frappes.length - 1] > 2000) frappes = [];
      frappes.push(maintenantMs);
      if (frappes.length > 6) frappes.shift();
      if (frappes.length < 2) return null;
      const intervalles = [];
      for (let i = 1; i < frappes.length; i++) intervalles.push(frappes[i] - frappes[i - 1]);
      const moyen = intervalles.reduce((a, b) => a + b, 0) / intervalles.length;
      return Math.round(60000 / moyen);
    },
    reinitialiser() { frappes = []; },
  };
}

// Plan d'une mesure : pour chaque subdivision, temps fort ou non.
export function planMesure(tempsParMesure, subdivisions) {
  const plan = [];
  for (let temps = 0; temps < tempsParMesure; temps++) {
    for (let sub = 0; sub < subdivisions; sub++) {
      plan.push({ temps, subdivision: sub, accent: temps === 0 && sub === 0, principal: sub === 0 });
    }
  }
  return plan;
}

export function dureeTemps(bpm) {
  return 60 / bpm;
}

export function bornerBpm(bpm) {
  return Math.min(240, Math.max(30, Math.round(bpm) || 80));
}
