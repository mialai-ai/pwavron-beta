import test from "node:test";
import assert from "node:assert/strict";
import { balayerBibliotheque } from "../packages/media/index.js";
import {
  cleVignette, creerFileVignettes, extraireVignetteExif,
} from "../packages/vignettes/index.js";

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

function fausseBibliotheque(dossiers = 20, parDossier = 110) {
  const faireDossier = (nom, segments, enfants) => ({
    nom, segments, kind: "directory",
    async lister() { await attendre(2); return enfants; },
    async sousDossier(n) { return enfants.find((e) => e.nom === n); },
    async enrichirMetadonnees(entrees, { signal = null, surLot = null } = {}) {
      const aFaire = entrees.filter((e) => e.taille === undefined);
      for (let i = 0; i < aFaire.length; i += 32) {
        if (signal?.aborted) break;
        await Promise.all(aFaire.slice(i, i + 32).map(async (e) => {
          await attendre(1);
          e.taille = 1000; e.modifieLe = 1;
        }));
        surLot?.();
      }
    },
  });
  const enfantsRacine = [];
  for (let d = 0; d < dossiers; d += 1) {
    const fichiers = Array.from({ length: parDossier }, (_, i) => ({
      nom: `photo-${i}.jpg`, kind: "file",
      segments: [`Album${d}`, `photo-${i}.jpg`],
    }));
    enfantsRacine.push(faireDossier(`Album${d}`, [`Album${d}`], fichiers));
  }
  return faireDossier("Racine", [], enfantsRacine);
}

test("balayage : premier affichage progressif, annulation, bornes", async () => {
  const racine = fausseBibliotheque();
  let premier = null;
  const debut = performance.now();
  const resultat = await balayerBibliotheque(racine, {
    surProgression: ({ medias }) => {
      if (premier === null && medias.length) premier = performance.now() - debut;
    },
  });
  const total = performance.now() - debut;
  console.log(`balayage 2200 fichiers : premier affichage ${premier.toFixed(1)} ms, total ${total.toFixed(1)} ms`);
  assert.equal(resultat.medias.length, 2200);
  assert.ok(premier < total / 2, "premier affichage bien avant la fin");
  assert.equal(resultat.medias[0].taille, 1000);

  const controleur = new AbortController();
  const promesse = balayerBibliotheque(fausseBibliotheque(), {
    signal: controleur.signal,
    surProgression: ({ medias }) => { if (medias.length >= 25) controleur.abort(); },
  });
  const annule = await promesse;
  assert.equal(annule.annule, true);
  assert.ok(annule.medias.length < 2200);

  const borne = await balayerBibliotheque(fausseBibliotheque(2, 50), { maxEntrees: 30 });
  assert.equal(borne.tronque, true);
});

test("vignettes : clé par date et taille, file limitée, annulation, EXIF", async () => {
  const item = { nom: "a.jpg", segments: ["a.jpg"], taille: 10, modifieLe: 1 };
  assert.notEqual(cleVignette(item), cleVignette({ ...item, modifieLe: 2 }));
  assert.notEqual(cleVignette(item), cleVignette({ ...item, taille: 11 }));

  const file = creerFileVignettes({ concurrence: 3 });
  let actives = 0, maxActives = 0;
  const taches = Array.from({ length: 24 }, (_, i) => file.demander(`v${i}`, async () => {
    actives += 1; maxActives = Math.max(maxActives, actives);
    await attendre(5);
    actives -= 1;
    return i;
  }));
  const annulee = file.demander("hors-ecran", async () => "jamais");
  assert.equal(file.annuler("hors-ecran"), true);
  assert.equal(await annulee, null);
  assert.equal((await Promise.all(taches)).length, 24);
  assert.ok(maxActives <= 3);

  // JPEG EXIF minimal avec vignette IFD1.
  const vignette = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const octets = new Uint8Array(200);
  const vue = new DataView(octets.buffer);
  vue.setUint16(0, 0xffd8); vue.setUint16(2, 0xffe1);
  const longueurApp1 = 8 + 8 + 2 + 2 + 4 + 2 + 24 + 4 + vignette.length;
  vue.setUint16(4, longueurApp1);
  octets.set(new TextEncoder().encode("Exif\0\0"), 6);
  const tiff = 12;
  octets.set(new TextEncoder().encode("II"), tiff);
  vue.setUint16(tiff + 2, 42, true);
  vue.setUint32(tiff + 4, 8, true); // IFD0 à 8
  vue.setUint16(tiff + 8, 0, true); // 0 entrée IFD0
  vue.setUint32(tiff + 10, 14, true); // IFD1 à 14
  vue.setUint16(tiff + 14, 2, true);
  const offsetVignette = 14 + 2 + 24 + 4;
  vue.setUint16(tiff + 16, 0x0201, true);
  vue.setUint16(tiff + 18, 4, true);
  vue.setUint32(tiff + 20, 1, true);
  vue.setUint32(tiff + 24, offsetVignette, true);
  vue.setUint16(tiff + 28, 0x0202, true);
  vue.setUint16(tiff + 30, 4, true);
  vue.setUint32(tiff + 32, 1, true);
  vue.setUint32(tiff + 36, vignette.length, true);
  vue.setUint32(tiff + 40, 0, true);
  octets.set(vignette, tiff + offsetVignette);
  const extraite = extraireVignetteExif(octets);
  assert.ok(extraite);
  assert.equal(extraite.size, vignette.length);
});
