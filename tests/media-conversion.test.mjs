import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  briderProgression, cheminDirectPossible, convertirMedia,
} from "../packages/convertisseur/media-conversion.js";

// Faux Mediabunny fidèle aux surfaces utilisées : piste audio,
// AudioSampleSink par paquets de 20 ms comme un Opus, source qui
// compte les échantillons reçus, Conversion générale marquée.
function fauxMedia({ sampleRate = 48000, canaux = 2, duree = 60 } = {}) {
  const journal = { conversionGenerale: 0, echantillons: 0, tags: null };
  class BlobSource { constructor(fichier) { this.fichier = fichier; } }
  class BufferTarget { constructor() { this.buffer = null; } }
  class Format {}
  class Input {
    async getPrimaryAudioTrack() {
      return {
        sampleRate, numberOfChannels: canaux,
        canDecode: async () => true,
      };
    }
    async computeDuration() { return duree; }
    async getMetadataTags() { return { title: "Essai" }; }
    dispose() {}
  }
  class Output {
    constructor({ target }) { this.target = target; }
    setMetadataTags(tags) { journal.tags = tags; }
    addAudioTrack() {}
    async start() {}
    async finalize() { this.target.buffer = new ArrayBuffer(960000); }
    async cancel() {}
  }
  class AudioSampleSink {
    async *samples() {
      for (let t = 0; t < duree; t += 0.02) {
        yield {
          timestamp: t, duration: 0.02, close() {},
        };
      }
    }
  }
  class AudioSampleSource {
    constructor(options) { journal.optionsSource = options; }
    async add() {
      journal.echantillons++;
      // Laisse respirer la boucle d'événements comme un vrai
      // encodeur, pour que l'annulation arrive en cours de route.
      if (journal.echantillons % 100 === 0) {
        await new Promise((r) => setTimeout(r, 1));
      }
    }
  }
  const Conversion = {
    async init() {
      journal.conversionGenerale++;
      return {
        isValid: true,
        onProgress: null,
        async execute() { this.onProgress?.(1, duree); },
        async cancel() {},
      };
    },
  };
  return {
    journal,
    media: {
      BlobSource, BufferTarget, Input, Output, AudioSampleSink,
      AudioSampleSource, Conversion, ALL_FORMATS: [],
      Mp3OutputFormat: Format, OggOutputFormat: Format,
      WavOutputFormat: Format, FlacOutputFormat: Format,
      Mp4OutputFormat: Format, WebMOutputFormat: Format,
      MkvOutputFormat: Format, MovOutputFormat: Format,
    },
  };
}

test("média : chemin direct seulement quand il est exact", () => {
  const piste = (sampleRate, numberOfChannels) => ({ sampleRate, numberOfChannels });
  assert.equal(cheminDirectPossible("mp3", piste(48000, 2)), true);
  assert.equal(cheminDirectPossible("mp3", piste(44100, 1)), true);
  assert.equal(cheminDirectPossible("mp3", piste(96000, 2)), false);
  assert.equal(cheminDirectPossible("mp3", piste(48000, 6)), false);
  assert.equal(cheminDirectPossible("opus", piste(48000, 2)), true);
  assert.equal(cheminDirectPossible("opus", piste(44100, 2)), false);
  assert.equal(cheminDirectPossible("m4a", piste(48000, 2)), false);
  assert.equal(cheminDirectPossible("mp4", piste(48000, 2)), false);
  assert.equal(cheminDirectPossible("mp3", null), false);
});

test("média : progression bridée, 23 appels par seconde d'audio réduits", async () => {
  const { media, journal } = fauxMedia();
  let appels = 0;
  let dernier = 0;
  let monotone = true;
  const buffer = await convertirMedia(media, new Blob(["x"]), "mp3", {
    bitrate: 128000,
    onProgress: (p) => {
      appels++;
      if (p < dernier) monotone = false;
      dernier = p;
    },
  });
  assert.equal(buffer.byteLength, 960000);
  assert.equal(journal.conversionGenerale, 0, "chemin direct, pas le pipeline général");
  assert.equal(journal.echantillons, 3000, "tous les paquets transmis");
  assert.equal(journal.tags.title, "Essai", "métadonnées reprises");
  assert.ok(appels < 50, `progression bridée : ${appels} appels pour 3000 paquets`);
  assert.equal(monotone, true);
  assert.equal(dernier, 1);
});

test("média : fréquence exotique retombe sur le pipeline général", async () => {
  const { media, journal } = fauxMedia({ sampleRate: 96000 });
  // Le pipeline général du faux module ne remplit pas la cible :
  // l'erreur honnête prouve qu'il a bien été choisi.
  await assert.rejects(
    convertirMedia(media, new Blob(["x"]), "mp3", {}),
    /sans résultat/);
  assert.equal(journal.conversionGenerale, 1);
});

test("média : annulation du chemin direct répond tout de suite", async () => {
  const { media } = fauxMedia({ duree: 900 });
  const controle = {};
  const promesse = convertirMedia(media, new Blob(["x"]), "mp3", { controle });
  await new Promise((r) => setTimeout(r, 10));
  await controle.annuler();
  await assert.rejects(promesse, (erreur) => erreur.code === "annule");
});

test("média : briderProgression garde premier et dernier appels", () => {
  const vus = [];
  const bride = briderProgression((p) => vus.push(p), 60000);
  bride(0.1); bride(0.2); bride(0.3); bride(1);
  assert.deepEqual(vus, [0.1, 1]);
});

test("convertisseur : worker, repli, verrou d'écran et aide honnête", async () => {
  const app = await readFile(
    new URL("../apps/convertisseur/app.js", import.meta.url), "utf8");
  const worker = await readFile(
    new URL("../packages/convertisseur/media-worker.js", import.meta.url), "utf8");
  const sw = await readFile(
    new URL("../apps/convertisseur/service-worker.js", import.meta.url), "utf8");
  assert.match(app, /new Worker\(/);
  assert.match(app, /media-worker\.js/);
  assert.match(app, /worker-indisponible/);
  assert.match(app, /wakeLock\.request\("screen"\)/);
  assert.match(app, /Notification\.permission !== "granted"/);
  assert.match(app, /environ .* restantes/);
  assert.match(app, /Android ne gèle pas Pwavron/);
  assert.doesNotMatch(app, /const progres = \(p\) => \{ element\.progression = p; afficherFile\(\); \}/);
  assert.match(worker, /convertirMedia/);
  assert.match(worker, /\[buffer\]/, "résultat transféré sans copie");
  assert.match(sw, /media-worker\.js/, "worker précaché hors connexion");
  assert.match(sw, /media-conversion\.js/);
});
