import {
  declarerTravailNonEnregistre, enregistrerServiceWorker,
} from "../../packages/core/service-worker.js";
import { afficherAide, initialiserInfobullesBoutons, initialiserInstallationPwa, initialiserMenusPlus } from "../../packages/core/menu.js";
import { VERSION, libelleCanal } from "../../packages/core/index.js";
import { creerStockage } from "../../packages/storage/index.js";
import {
  PRESETS, bornerBpm, centsEntre, creerTapTempo, dureeTemps,
  frequenceDepuisMidi, nomNoteMidi, noteDepuisFrequence, planMesure,
} from "../../packages/musique/index.js";

const $ = (id) => document.getElementById(id);
const stockage = creerStockage("compagnon-musique");
const reglages = {
  bpm: 80, mesure: 4, subdivision: 1, son: "clic", flash: true, vibration: false,
  preset: "chromatique", reference: 440, octave: 4, onglet: "metronome",
  ...stockage.lire("reglages", {}),
};
function sauver() { stockage.ecrire("reglages", reglages); }

$("version").textContent = `${libelleCanal()} · ${VERSION}`;

// --- Onglets ---
const onglets = ["metronome", "accordeur", "diapason"];
function montrerOnglet(nom) {
  reglages.onglet = nom; sauver();
  for (const autre of onglets) {
    $(`onglet-${autre}`).setAttribute("aria-selected", String(autre === nom));
    $(`panneau-${autre}`).hidden = autre !== nom;
  }
  if (nom !== "accordeur") arreterMicro();
  if (nom !== "diapason") arreterPiano();
}
for (const nom of onglets) $(`onglet-${nom}`).addEventListener("click", () => montrerOnglet(nom));

// --- Audio partagé ---
let contexteAudio = null;
function audio() {
  contexteAudio ??= new (window.AudioContext || window.webkitAudioContext)();
  if (contexteAudio.state === "suspended") contexteAudio.resume();
  return contexteAudio;
}

// --- Métronome : ordonnancement Web Audio avec anticipation ---
let metro = null;
const tapTempo = creerTapTempo();

function afficherBpm() {
  $("bpm").textContent = reglages.bpm;
  $("bpm-curseur").value = reglages.bpm;
}
function afficherPoints(tempsActif = -1) {
  const points = $("points");
  points.replaceChildren();
  for (let i = 0; i < reglages.mesure; i++) {
    const point = document.createElement("span");
    point.className = "point" + (i === 0 ? " accent" : "") + (i === tempsActif ? " actif" : "");
    points.append(point);
  }
}
function jouerClic(quand, accent, principal) {
  const ctx = audio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const frequences = { clic: accent ? 1560 : principal ? 1040 : 780, bois: accent ? 880 : 620, cloche: accent ? 2093 : 1568 };
  osc.type = reglages.son === "bois" ? "triangle" : "sine";
  osc.frequency.value = frequences[reglages.son] ?? frequences.clic;
  const volume = accent ? 0.5 : principal ? 0.35 : 0.18;
  gain.gain.setValueAtTime(volume, quand);
  gain.gain.exponentialRampToValueAtTime(0.001, quand + (reglages.son === "cloche" ? 0.35 : 0.07));
  osc.connect(gain).connect(ctx.destination);
  osc.start(quand); osc.stop(quand + 0.4);
}
function demarrerMetronome() {
  const ctx = audio();
  const plan = () => planMesure(reglages.mesure, reglages.subdivision);
  metro = { index: 0, prochain: ctx.currentTime + 0.06, fileVisuelle: [], minuteur: null, raf: null };
  const ordonnancer = () => {
    while (metro.prochain < ctx.currentTime + 0.12) {
      const etape = plan()[metro.index % plan().length];
      jouerClic(metro.prochain, etape.accent, etape.principal);
      if (etape.principal) metro.fileVisuelle.push({ quand: metro.prochain, temps: etape.temps, accent: etape.accent });
      metro.prochain += dureeTemps(reglages.bpm) / reglages.subdivision;
      metro.index++;
    }
  };
  const dessiner = () => {
    if (!metro) return;
    while (metro.fileVisuelle.length && metro.fileVisuelle[0].quand <= ctx.currentTime) {
      const { temps, accent } = metro.fileVisuelle.shift();
      afficherPoints(temps);
      if (reglages.flash) {
        $("affichage-tempo").classList.add("flash");
        setTimeout(() => $("affichage-tempo").classList.remove("flash"), 90);
      }
      if (reglages.vibration && accent && navigator.vibrate) navigator.vibrate(30);
    }
    metro.raf = requestAnimationFrame(dessiner);
  };
  ordonnancer(); dessiner();
  metro.minuteur = setInterval(ordonnancer, 25);
  $("metronome-bouton").textContent = "Arrêter";
  $("metronome-bouton").classList.add("actif");
}
function arreterMetronome() {
  if (!metro) return;
  clearInterval(metro.minuteur);
  cancelAnimationFrame(metro.raf);
  metro = null;
  afficherPoints();
  $("metronome-bouton").textContent = "Démarrer";
  $("metronome-bouton").classList.remove("actif");
}
$("metronome-bouton").addEventListener("click", () => metro ? arreterMetronome() : demarrerMetronome());
function reglerBpm(valeur) { reglages.bpm = bornerBpm(valeur); afficherBpm(); sauver(); }
$("bpm-curseur").addEventListener("input", (e) => reglerBpm(Number(e.target.value)));
$("bpm-moins").addEventListener("click", () => reglerBpm(reglages.bpm - 1));
$("bpm-plus").addEventListener("click", () => reglerBpm(reglages.bpm + 1));
$("tap").addEventListener("click", () => {
  const bpm = tapTempo.frapper(performance.now());
  if (bpm) reglerBpm(bpm);
});
$("mesure").addEventListener("change", (e) => { reglages.mesure = Number(e.target.value); afficherPoints(); sauver(); });
$("subdivision").addEventListener("change", (e) => { reglages.subdivision = Number(e.target.value); sauver(); });
$("son").addEventListener("change", (e) => { reglages.son = e.target.value; sauver(); });
$("flash").addEventListener("change", (e) => { reglages.flash = e.target.checked; sauver(); });
$("vibration").addEventListener("change", (e) => { reglages.vibration = e.target.checked; sauver(); });

// --- Accordeur : micro explicite, Pitchy chargé à la demande ---
let micro = null;
function afficherCordes(noteMidi = null) {
  const zone = $("cordes");
  zone.replaceChildren();
  for (const midi of PRESETS[reglages.preset]?.cordes ?? []) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "corde" + (midi === noteMidi ? " proche" : "");
    bouton.textContent = nomNoteMidi(midi);
    bouton.addEventListener("click", () => jouerNoteReference(midi));
    zone.append(bouton);
  }
}
async function demarrerMicro() {
  try {
    const flux = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const { PitchDetector } = await import("../../packages/musique/vendor/pitchy-4.1.0.js");
    const ctx = audio();
    const source = ctx.createMediaStreamSource(flux);
    const analyseur = ctx.createAnalyser();
    analyseur.fftSize = 4096;
    source.connect(analyseur);
    const detecteur = PitchDetector.forFloat32Array(analyseur.fftSize);
    detecteur.minVolumeDecibels = -45;
    const tampon = new Float32Array(analyseur.fftSize);
    micro = { flux, source, raf: null };
    const boucle = () => {
      if (!micro) return;
      analyseur.getFloatTimeDomainData(tampon);
      const [frequence, clarte] = detecteur.findPitch(tampon, ctx.sampleRate);
      if (frequence > 25 && frequence < 5000 && clarte > 0.85) {
        const note = noteDepuisFrequence(frequence, reglages.reference);
        $("note").textContent = `${note.nom}${note.octave}`;
        $("frequence").textContent = `${frequence.toFixed(1).replace(".", ",")} Hz · cible ${note.frequenceCible.toFixed(1).replace(".", ",")} Hz`;
        $("cents").textContent = note.cents === 0 ? "Juste" : `${note.cents > 0 ? "+" : ""}${note.cents} cents`;
        const position = Math.min(50, Math.max(-50, note.cents));
        $("aiguille").style.left = `calc(${50 + position}% - 6px)`;
        $("aiguille").classList.toggle("juste", Math.abs(note.cents) <= 5);
        afficherCordes(note.midi);
      }
      micro.raf = requestAnimationFrame(boucle);
    };
    boucle();
    $("micro-bouton").textContent = "Arrêter le micro";
    $("micro-bouton").classList.add("actif");
    $("frequence").textContent = "Jouez une note…";
  } catch {
    $("frequence").textContent = "Micro refusé ou indisponible";
    $("cents").textContent = "Autorisez le micro dans le navigateur, puis réessayez.";
  }
}
function arreterMicro() {
  if (!micro) return;
  cancelAnimationFrame(micro.raf);
  micro.source.disconnect();
  for (const piste of micro.flux.getTracks()) piste.stop();
  micro = null;
  $("micro-bouton").textContent = "Démarrer le micro";
  $("micro-bouton").classList.remove("actif");
  $("note").textContent = "—";
  $("frequence").textContent = "Micro arrêté";
  $("cents").textContent = "Appuyez sur Démarrer le micro";
}
$("micro-bouton").addEventListener("click", () => micro ? arreterMicro() : demarrerMicro());
$("preset").addEventListener("change", (e) => { reglages.preset = e.target.value; afficherCordes(); sauver(); });
$("reference").addEventListener("change", (e) => {
  reglages.reference = Math.min(466, Math.max(410, Number(e.target.value) || 440));
  e.target.value = reglages.reference;
  afficherReferencePiano(); sauver();
});

// --- Diapason piano et notes de référence : synthèse Web Audio locale ---
const notesPiano = new Map();
function jouerNoteReference(midi) {
  const ctx = audio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequenceDepuisMidi(midi, reglages.reference);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.6);
  osc.connect(gain).connect(ctx.destination);
  osc.start(); osc.stop(ctx.currentTime + 1.7);
}
function demarrerNotePiano(midi, touche) {
  if (notesPiano.has(midi)) return;
  const ctx = audio();
  const osc = ctx.createOscillator();
  const harmonique = ctx.createOscillator();
  const gain = ctx.createGain();
  const gainH = ctx.createGain();
  const frequence = frequenceDepuisMidi(midi, reglages.reference);
  osc.type = "triangle"; osc.frequency.value = frequence;
  harmonique.type = "sine"; harmonique.frequency.value = frequence * 2;
  gainH.gain.value = 0.25;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + 0.015);
  osc.connect(gain); harmonique.connect(gainH).connect(gain);
  gain.connect(ctx.destination);
  osc.start(); harmonique.start();
  notesPiano.set(midi, { osc, harmonique, gain, touche });
  touche.classList.add("actif");
  $("note-piano").textContent = nomNoteMidi(midi);
  $("frequence-piano").textContent = `${frequence.toFixed(1).replace(".", ",")} Hz · La4 = ${String(reglages.reference).replace(".", ",")} Hz`;
}
function arreterNotePiano(midi) {
  const note = notesPiano.get(midi);
  if (!note) return;
  const ctx = audio();
  note.gain.gain.cancelScheduledValues(ctx.currentTime);
  note.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
  note.osc.stop(ctx.currentTime + 0.3);
  note.harmonique.stop(ctx.currentTime + 0.3);
  note.touche.classList.remove("actif");
  notesPiano.delete(midi);
}
function arreterPiano() { for (const midi of [...notesPiano.keys()]) arreterNotePiano(midi); }
function afficherReferencePiano() {
  $("frequence-piano").textContent = `Diapason accordé sur La4 = ${String(reglages.reference).replace(".", ",")} Hz`;
}
function construirePiano() {
  const piano = $("piano");
  piano.replaceChildren();
  const base = 12 * (reglages.octave + 1); // Do de l'octave choisie
  const blanches = [0, 2, 4, 5, 7, 9, 11, 12];
  const noires = [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5]]; // demi-ton, blanche précédente
  blanches.forEach((demiTon) => {
    const midi = base + demiTon;
    const touche = document.createElement("button");
    touche.type = "button";
    touche.className = "touche-blanche";
    touche.textContent = nomNoteMidi(midi);
    touche.setAttribute("aria-label", `Jouer ${nomNoteMidi(midi)}`);
    brancherTouche(touche, midi);
    piano.append(touche);
  });
  noires.forEach(([demiTon, blancheAvant]) => {
    const midi = base + demiTon;
    const touche = document.createElement("button");
    touche.type = "button";
    touche.className = "touche-noire";
    touche.textContent = nomNoteMidi(midi);
    touche.setAttribute("aria-label", `Jouer ${nomNoteMidi(midi)}`);
    touche.style.left = `calc(${(blancheAvant + 1) * 12.5}% - 4.25%)`;
    brancherTouche(touche, midi);
    piano.append(touche);
  });
  $("octave").textContent = `Octave ${reglages.octave}`;
}
function brancherTouche(touche, midi) {
  touche.dataset.appuiLong = "personnalise";
  touche.addEventListener("pointerdown", (e) => { e.preventDefault(); touche.setPointerCapture(e.pointerId); demarrerNotePiano(midi, touche); });
  for (const evenement of ["pointerup", "pointercancel", "lostpointercapture"]) {
    touche.addEventListener(evenement, () => arreterNotePiano(midi));
  }
}
$("octave-moins").addEventListener("click", () => { arreterPiano(); reglages.octave = Math.max(1, reglages.octave - 1); construirePiano(); sauver(); });
$("octave-plus").addEventListener("click", () => { arreterPiano(); reglages.octave = Math.min(7, reglages.octave + 1); construirePiano(); sauver(); });

// --- Batterie et vie privée : tout s'arrête quand l'onglet est caché ---
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { arreterMetronome(); arreterMicro(); arreterPiano(); }
});

// --- Initialisation depuis les réglages persistés ---
afficherBpm(); afficherPoints(); afficherCordes(); construirePiano(); afficherReferencePiano();
$("mesure").value = String(reglages.mesure);
$("subdivision").value = String(reglages.subdivision);
$("son").value = reglages.son;
$("flash").checked = reglages.flash;
$("vibration").checked = reglages.vibration;
$("preset").value = reglages.preset;
$("reference").value = reglages.reference;
montrerOnglet(onglets.includes(reglages.onglet) ? reglages.onglet : "metronome");

// Menu trois points : crédits secondaires hors de l'écran principal,
// panneau par-dessus, refermable par son bouton Fermer.
$("menu-credits").addEventListener("click", () => {
  const panneau = $("panneau-credits");
  panneau.hidden = !panneau.hidden;
  $("menu-credits").setAttribute("aria-expanded", String(!panneau.hidden));
});
$("credits-fermer").addEventListener("click", () => {
  $("panneau-credits").hidden = true;
  $("menu-credits").setAttribute("aria-expanded", "false");
});
$("aide-bouton").addEventListener("click", () => {
  afficherAide("Aide — Accordeur et métronome", [
      {
        "titre": "Accorder un instrument",
        "etapes": [
          "Onglet « Accordeur », touche « Démarrer le micro » et autorise le micro si le navigateur le demande.",
          "Joue une corde : la note la plus proche s'affiche, avec l'écart en cents. Vise zéro, au centre.",
          "Choisis ton instrument, guitare, basse, violon, ukulélé, ou chromatique pour tout le reste. Toucher une corde joue sa note de référence."
        ]
      },
      {
        "titre": "Métronome et diapason",
        "etapes": [
          "Onglet « Métronome » : règle le tempo avec le curseur ou en touchant « Tap » en rythme, puis « Démarrer ».",
          "Onglet « Diapason » : un piano tactile pour entendre la note juste, octave par octave."
        ]
      },
      {
        "titre": "Bon à savoir",
        "etapes": [],
        "note": "Le micro ne sert qu'à mesurer la hauteur, ici même : aucun son n'est envoyé ni enregistré. Dans un endroit bruyant, rapproche l'instrument du téléphone."
      }
  ]);
});
initialiserMenusPlus();
initialiserInstallationPwa();
initialiserInfobullesBoutons();

// Mise à jour franche et vérifiée à l'ouverture et au retour au
// premier plan : voir packages/core/service-worker.js.
// Garde anti-perte : rien à protéger ici, réglages sauvegardés à chaque changement, session métronome/accordeur non perdable.
declarerTravailNonEnregistre(() => null);
enregistrerServiceWorker();
