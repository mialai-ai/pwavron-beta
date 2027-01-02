// Conversion média Pwavron : chemin direct audio vers audio, et
// pipeline général Mediabunny pour la vidéo. Partagé entre le fil
// principal (repli) et le Web Worker (voie normale), pour que les
// deux produisent exactement le même résultat.
//
// Mesure du 2027-01-02 (Opus stéréo 48 kHz vers MP3 128 kbit/s) :
// l'encodeur MP3 seul tourne à plus de 50 fois le temps réel sur la
// machine de mesure, le pipeline général Conversion au même niveau,
// et le chemin direct aussi. Le goulot réel était l'interface :
// onProgress est appelé à chaque paquet audio (environ 23 fois par
// seconde d'audio) et chaque appel reconstruisait toute la liste des
// fichiers dans le DOM. Ici la progression est bridée à l'émission,
// et l'appelant ne met à jour que la barre et le texte d'état.

export const FORMATS_SORTIE_MEDIA = {
  mp3: "Mp3OutputFormat",
  opus: "OggOutputFormat",
  ogg: "OggOutputFormat",
  wav: "WavOutputFormat",
  flac: "FlacOutputFormat",
  m4a: "Mp4OutputFormat",
  webm: "WebMOutputFormat",
  mp4: "Mp4OutputFormat",
  mkv: "MkvOutputFormat",
  mov: "MovOutputFormat",
};

export const CODECS_AUDIO = {
  mp3: "mp3", opus: "opus", ogg: "vorbis", wav: "pcm-s16",
  flac: "flac", m4a: "aac", webm: "opus", mp4: "aac", mkv: "opus",
  mov: "aac",
};

export const SORTIES_AUDIO_SEULES = ["mp3", "opus", "ogg", "wav", "flac", "m4a"];

// Fréquences que le MP3 sait porter telles quelles. Hors de cette
// liste, ou canaux exotiques, le pipeline général rééchantillonne :
// le chemin direct ne dégrade jamais en silence.
export const FREQUENCES_MP3 = [
  8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000,
];

// Le chemin direct ne sert que là où il est exact : sortie audio
// seule, piste audio décodable, fréquence et canaux portés tels
// quels par le codec de sortie. Sinon, pipeline général.
export function cheminDirectPossible(sortie, piste) {
  if (!SORTIES_AUDIO_SEULES.includes(sortie) || !piste) return false;
  const canaux = piste.numberOfChannels;
  if (![1, 2].includes(canaux)) return false;
  if (sortie === "mp3") return FREQUENCES_MP3.includes(piste.sampleRate);
  if (sortie === "opus") return piste.sampleRate === 48000;
  if (sortie === "wav" || sortie === "flac") return piste.sampleRate > 0;
  return false; // ogg/vorbis et m4a/aac : pipeline général, encodage natif
}

// Bride les appels de progression : au plus un toutes les 200 ms,
// plus le premier et le dernier. 23 appels par seconde d'audio
// deviennent au plus 5 par seconde réelle, sans perdre la fin.
export function briderProgression(rappel, intervalleMs = 200) {
  if (!rappel) return () => {};
  let dernierEnvoi = 0;
  let derniereValeur = -1;
  return (progression, secondes) => {
    const maintenant = Date.now();
    const finale = progression >= 1;
    if (!finale && maintenant - dernierEnvoi < intervalleMs) return;
    if (!finale && progression === derniereValeur) return;
    dernierEnvoi = maintenant;
    derniereValeur = progression;
    rappel(progression, secondes);
  };
}

export class AnnulationConversion extends Error {
  constructor() {
    super("Annulé.");
    this.name = "AnnulationConversion";
    this.code = "annule";
  }
}

// Convertit un fichier média. `media` est le module Mediabunny déjà
// chargé, encodeurs enregistrés par l'appelant. `controle` reçoit
// une fonction d'annulation dès qu'elle existe, pour que le bouton
// Annuler réponde tout de suite, worker ou fil principal.
export async function convertirMedia(media, fichier, sortie, {
  bitrate = 128000,
  onProgress = null,
  controle = null,
} = {}) {
  const progres = briderProgression(onProgress);
  const input = new media.Input({
    source: new media.BlobSource(fichier),
    formats: media.ALL_FORMATS,
  });
  const target = new media.BufferTarget();
  const output = new media.Output({
    format: new media[FORMATS_SORTIE_MEDIA[sortie]](),
    target,
  });
  const audioSeul = SORTIES_AUDIO_SEULES.includes(sortie);
  let annule = false;
  let conversionGenerale = null;

  if (controle) {
    controle.annuler = async () => {
      annule = true;
      try { await conversionGenerale?.cancel(); } catch { /* déjà finie */ }
    };
  }

  try {
    const pisteAudio = audioSeul ? await input.getPrimaryAudioTrack() : null;
    if (pisteAudio && cheminDirectPossible(sortie, pisteAudio)
        && await pisteAudio.canDecode()) {
      await convertirAudioDirect(media, input, output, pisteAudio, sortie, {
        bitrate, progres, estAnnule: () => annule,
      });
    } else {
      conversionGenerale = await media.Conversion.init({
        input, output,
        video: audioSeul ? { discard: true } : {},
        audio: { codec: CODECS_AUDIO[sortie], bitrate },
      });
      if (!conversionGenerale.isValid) {
        throw new Error("Conversion impossible pour ce fichier dans ce navigateur (codec source non décodable ou sortie incompatible).");
      }
      conversionGenerale.onProgress = progres;
      if (annule) await conversionGenerale.cancel();
      await conversionGenerale.execute();
    }
  } catch (erreur) {
    if (annule || erreur?.name === "ConversionCanceledError") {
      throw new AnnulationConversion();
    }
    throw erreur;
  } finally {
    try { input.dispose(); } catch { /* déjà libéré */ }
  }
  if (!target.buffer?.byteLength) {
    throw new Error("Conversion terminée sans résultat : piste audio absente ou non décodable dans ce navigateur.");
  }
  return target.buffer;
}

// Chemin direct : décodage de la piste audio par WebCodecs, lots
// d'échantillons transmis tels quels à l'encodeur, écriture
// progressive dans la cible. Aucun rééchantillonnage, aucun
// remélange, métadonnées reprises quand le conteneur les porte.
async function convertirAudioDirect(media, input, output, piste, sortie, {
  bitrate, progres, estAnnule,
}) {
  const duree = await input.computeDuration().catch(() => 0);
  try {
    const tags = await input.getMetadataTags();
    if (tags && Object.keys(tags).length) output.setMetadataTags(tags);
  } catch { /* métadonnées illisibles : la conversion continue sans */ }
  const source = new media.AudioSampleSource({
    codec: CODECS_AUDIO[sortie],
    bitrate,
  });
  output.addAudioTrack(source);
  await output.start();
  const sink = new media.AudioSampleSink(piste);
  let secondes = 0;
  try {
    for await (const echantillon of sink.samples()) {
      if (estAnnule()) {
        echantillon.close();
        throw new AnnulationConversion();
      }
      secondes = echantillon.timestamp + echantillon.duration;
      await source.add(echantillon);
      echantillon.close();
      if (duree > 0) progres(Math.min(1, secondes / duree), secondes);
    }
    await output.finalize();
  } catch (erreur) {
    try { await output.cancel(); } catch { /* déjà fermée */ }
    throw erreur;
  }
  progres(1, secondes);
}
