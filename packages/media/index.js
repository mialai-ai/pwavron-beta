// Logique média partagée Pwavron : classification, bibliothèque,
// métadonnées lues localement, paroles, sous-titres et files de lecture.
// Code original, aucune dépendance. Snae Player (MIT) a été audité le
// 2026-12-30 puis écarté comme base : application SvelteKit/Tailwind
// complète, compteur GoatCounter à retirer, copie IndexedDB hors Chrome
// et aucun socle fichiers/intégrations/photo/vidéo Pwavron. Aucun code
// ni asset de Snae Player, Fossify Galerie, Booming Music ou VLC n'est
// repris ; ce sont des inspirations fonctionnelles seulement.

export const EXTENSIONS_PHOTO = ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "bmp", "ico", "heic", "heif", "tiff", "tif"];
export const EXTENSIONS_AUDIO = ["mp3", "ogg", "opus", "wav", "flac", "m4a", "aac", "weba", "mid", "midi"];
export const EXTENSIONS_VIDEO = ["mp4", "webm", "mkv", "mov", "m4v", "avi"];
export const EXTENSIONS_ARCHIVE_MEDIA = ["zip", "7z", "rar", "tar", "tgz", "gz"];
export const EXTENSIONS_SOUS_TITRES = ["srt", "vtt", "ass", "ssa"];
export const EXTENSIONS_PAROLES = ["lrc"];

export function extensionMedia(nom = "") {
  const base = String(nom).toLowerCase();
  if (base.endsWith(".tar.gz")) return "tar.gz";
  const point = base.lastIndexOf(".");
  return point > 0 ? base.slice(point + 1) : "";
}

export function typeMedia(nom = "") {
  const ext = extensionMedia(nom);
  if (EXTENSIONS_PHOTO.includes(ext)) return "photo";
  if (EXTENSIONS_AUDIO.includes(ext)) return "audio";
  if (EXTENSIONS_VIDEO.includes(ext)) return "video";
  if (EXTENSIONS_ARCHIVE_MEDIA.includes(ext) || ext === "tar.gz") return "archive";
  if (EXTENSIONS_SOUS_TITRES.includes(ext)) return "sous-titres";
  if (EXTENSIONS_PAROLES.includes(ext)) return "paroles";
  return null;
}

export const MIME_MEDIA = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", bmp: "image/bmp",
  ico: "image/x-icon", heic: "image/heic", heif: "image/heif", tiff: "image/tiff", tif: "image/tiff",
  mp3: "audio/mpeg", ogg: "audio/ogg", opus: "audio/opus", wav: "audio/wav",
  flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", weba: "audio/webm",
  mid: "audio/midi", midi: "audio/midi",
  mp4: "video/mp4", webm: "video/webm", mkv: "video/x-matroska",
  mov: "video/quicktime", m4v: "video/x-m4v", avi: "video/x-msvideo",
  srt: "application/x-subrip", vtt: "text/vtt", lrc: "text/plain",
};
export function mimeMedia(nom) { return MIME_MEDIA[extensionMedia(nom)] ?? "application/octet-stream"; }

export function titreDepuisNom(nom = "") {
  const base = String(nom).split(/[\\/]/).pop() ?? "";
  const ext = extensionMedia(base);
  const sans = ext ? base.slice(0, -(ext.length + 1)) : base;
  return sans.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim() || base;
}

export function cleMedia(item) {
  return item.cle ?? [...(item.segments ?? [item.nom])].join("/") + "|" + (item.source ?? "");
}

export function formaterDuree(secondes) {
  if (!Number.isFinite(secondes) || secondes < 0) return "0:00";
  const total = Math.floor(secondes);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

// Parcours récursif borné d'un DossierPwavron (ou compatible lister /
// sousDossier). Les fichiers compagnons .lrc/.srt/.vtt sont rattachés par
// chemin sans extension ; les archives sont listées comme entrées
// ouvrables, jamais décompressées pendant le balayage.
export const DOSSIERS_IGNORES_BALAYAGE = new Set([
  ".git", "node_modules", "System Volume Information", "$RECYCLE.BIN",
  ".Trash", ".pwavron-corbeille", "__MACOSX",
]);

export async function balayerBibliotheque(racine, {
  maxEntrees = 5000, profondeurMax = 12, inclureArchives = true,
  surProgression = null, signal = null, metadonnees = true,
} = {}) {
  const medias = [], compagnons = new Map();
  let vus = 0, tronque = false, dernierEnvoi = 0, dernierNombre = 0;
  const attacher = () => {
    for (const item of medias) {
      const base = item.cle.slice(0, -(extensionMedia(item.nom).length + 1)).toLowerCase();
      Object.assign(item, compagnons.get(base) ?? {});
    }
  };
  const envoyer = (force = false) => {
    if (!surProgression) return;
    const maintenant = Date.now();
    const premierResultat = dernierNombre === 0 && medias.length > 0;
    if (!force && !premierResultat && maintenant - dernierEnvoi < 120) return;
    dernierEnvoi = maintenant;
    dernierNombre = medias.length;
    attacher();
    surProgression({ medias: [...medias], vus, tronque, annule: Boolean(signal?.aborted) });
  };
  async function visiter(dossier, profondeur) {
    if (signal?.aborted) return;
    if (profondeur > profondeurMax) { tronque = true; return; }
    let entrees;
    try { entrees = await dossier.lister({ metadonnees: false, signal }); } catch { return; }
    // Fichiers d'abord, sous-dossiers ensuite : premiers résultats vite.
    const ordonnees = [...entrees].sort((a, b) =>
      (a.kind === "directory") - (b.kind === "directory"));
    const sousDossiers = [];
    for (const entree of ordonnees) {
      if (signal?.aborted) return;
      if (vus >= maxEntrees) { tronque = true; return; }
      if (entree.nom.startsWith(".pwavron") || DOSSIERS_IGNORES_BALAYAGE.has(entree.nom)) continue;
      vus += 1;
      if (entree.kind === "directory") { sousDossiers.push(entree); continue; }
      const type = typeMedia(entree.nom);
      if (!type) continue;
      const item = {
        ...entree, type, titre: titreDepuisNom(entree.nom),
        dossier: (entree.segments ?? []).slice(0, -1).join("/") || "Racine",
        cle: (entree.segments ?? [entree.nom]).join("/"),
      };
      if (type === "paroles" || type === "sous-titres") {
        const base = item.cle.slice(0, -(extensionMedia(entree.nom).length + 1)).toLowerCase();
        if (!compagnons.has(base)) compagnons.set(base, {});
        compagnons.get(base)[type === "paroles" ? "parolesCompagnon" : "sousTitres"] = item;
      } else if (type !== "archive" || inclureArchives) {
        medias.push(item);
        if (medias.length % 25 === 0) envoyer();
      }
    }
    envoyer();
    for (const entree of sousDossiers) {
      if (signal?.aborted || vus >= maxEntrees) { if (vus >= maxEntrees) tronque = true; return; }
      try { await visiter(await dossier.sousDossier(entree.nom), profondeur + 1); } catch { /* illisible */ }
    }
  }
  await visiter(racine, 0);
  attacher();
  envoyer(true);
  if (metadonnees && !signal?.aborted && typeof racine.enrichirMetadonnees === "function") {
    await racine.enrichirMetadonnees(medias, {
      signal, surLot: () => envoyer(),
    });
    envoyer(true);
  }
  return { medias, tronque, vus, annule: Boolean(signal?.aborted) };
}

export function filtrerMedias(medias, { type = "tous", recherche = "", favoris = null } = {}) {
  const aiguille = recherche.trim().toLocaleLowerCase("fr");
  return medias.filter((item) => {
    if (type !== "tous" && item.type !== type) return false;
    if (favoris && !favoris.has(cleMedia(item))) return false;
    if (!aiguille) return true;
    const texte = [item.nom, item.titre, item.artiste, item.album, item.dossier]
      .filter(Boolean).join(" ").toLocaleLowerCase("fr");
    return texte.includes(aiguille);
  });
}

export function trierMedias(medias, tri = "date") {
  const copie = [...medias];
  const parNom = (a, b) => (a.titre || a.nom).localeCompare(b.titre || b.nom, "fr", { numeric: true, sensitivity: "base" });
  copie.sort((a, b) => {
    if (tri === "nom") return parNom(a, b);
    if (tri === "taille") return (b.taille ?? 0) - (a.taille ?? 0) || parNom(a, b);
    if (tri === "artiste") return String(a.artiste ?? "").localeCompare(String(b.artiste ?? ""), "fr") || parNom(a, b);
    if (tri === "album") return String(a.album ?? "").localeCompare(String(b.album ?? ""), "fr")
      || (a.piste ?? 0) - (b.piste ?? 0) || parNom(a, b);
    return (b.modifieLe ?? 0) - (a.modifieLe ?? 0) || parNom(a, b);
  });
  return copie;
}

export function grouperMedias(medias, par = "dossier") {
  const groupes = new Map();
  for (const item of medias) {
    const cle = par === "album" ? (item.album || "Album inconnu")
      : par === "artiste" ? (item.artiste || "Artiste inconnu")
      : (item.dossier || "Racine");
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(item);
  }
  return [...groupes.entries()]
    .map(([nom, items]) => ({ nom, items }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }));
}

// ---------- Paroles et sous-titres ----------

export function analyserLrc(texte = "") {
  const lignes = [];
  let decalage = 0;
  for (const brute of String(texte).split(/\r?\n/)) {
    const offset = brute.match(/\[offset:\s*([+-]?\d+)\]/i);
    if (offset) decalage = Number(offset[1]) / 1000;
    const temps = [...brute.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!temps.length) continue;
    const contenu = brute.replace(/\[[^\]]*\]/g, "").trim();
    for (const t of temps) {
      const fraction = t[3] ? Number(t[3].padEnd(3, "0")) / 1000 : 0;
      lignes.push({ temps: Number(t[1]) * 60 + Number(t[2]) + fraction + decalage, texte: contenu });
    }
  }
  return lignes.sort((a, b) => a.temps - b.temps);
}

export function ligneParolesA(lignes, secondes) {
  let index = -1;
  for (let i = 0; i < lignes.length; i++) if (lignes[i].temps <= secondes) index = i;
  return index;
}

export function srtVersVtt(texte = "") {
  const corps = String(texte).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${corps.trim()}\n`;
}

// ---------- File de lecture ----------

export function melangerFile(file, indexCourant, aleatoire = Math.random) {
  const reste = file.map((_, i) => i).filter((i) => i !== indexCourant);
  for (let i = reste.length - 1; i > 0; i--) {
    const j = Math.floor(aleatoire() * (i + 1));
    [reste[i], reste[j]] = [reste[j], reste[i]];
  }
  return [indexCourant, ...reste];
}

export function indexSuivant(file, index, { repetition = "aucune", aleatoire = false, ordre = null } = {}) {
  if (!file.length) return -1;
  if (repetition === "une") return index;
  if (aleatoire && ordre) {
    const position = ordre.indexOf(index);
    if (position >= 0 && position < ordre.length - 1) return ordre[position + 1];
    return repetition === "toutes" ? ordre[0] : -1;
  }
  if (index < file.length - 1) return index + 1;
  return repetition === "toutes" ? 0 : -1;
}

export function indexPrecedent(file, index, { repetition = "aucune", aleatoire = false, ordre = null } = {}) {
  if (!file.length) return -1;
  if (aleatoire && ordre) {
    const position = ordre.indexOf(index);
    if (position > 0) return ordre[position - 1];
    return repetition === "toutes" ? ordre[ordre.length - 1] : index;
  }
  if (index > 0) return index - 1;
  return repetition === "toutes" ? file.length - 1 : index;
}

// ---------- Métadonnées audio lues localement ----------

const decodeurTexte = new TextDecoder("utf-8", { fatal: false });
function texteOctets(octets, encodage = "utf-8") {
  try { return new TextDecoder(encodage).decode(octets).replace(/\0.*$/s, "").trim(); }
  catch { return decodeurTexte.decode(octets).replace(/\0.*$/s, "").trim(); }
}
function entierBE(octets, debut, longueur) {
  let valeur = 0;
  for (let i = 0; i < longueur; i++) valeur = valeur * 256 + octets[debut + i];
  return valeur;
}
function entierLE(octets, debut, longueur) {
  let valeur = 0;
  for (let i = longueur - 1; i >= 0; i--) valeur = valeur * 256 + octets[debut + i];
  return valeur;
}

function analyserId3(octets) {
  if (octets.length < 10 || texteOctets(octets.slice(0, 3)) !== "ID3") return null;
  const version = octets[3];
  const taille = ((octets[6] & 0x7f) << 21) | ((octets[7] & 0x7f) << 14)
    | ((octets[8] & 0x7f) << 7) | (octets[9] & 0x7f);
  const fin = Math.min(octets.length, 10 + taille);
  const meta = {};
  let pos = 10;
  const champs = { TIT2: "titre", TPE1: "artiste", TPE2: "artisteAlbum", TALB: "album", TRCK: "piste", TYER: "annee", TDRC: "annee", TCON: "genre" };
  while (pos + 10 <= fin) {
    const id = texteOctets(octets.slice(pos, pos + 4));
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const longueur = version >= 4
      ? ((octets[pos + 4] & 0x7f) << 21) | ((octets[pos + 5] & 0x7f) << 14) | ((octets[pos + 6] & 0x7f) << 7) | (octets[pos + 7] & 0x7f)
      : entierBE(octets, pos + 4, 4);
    const debut = pos + 10, finCadre = Math.min(fin, debut + longueur);
    if (longueur <= 0 || finCadre <= debut) break;
    const corps = octets.slice(debut, finCadre);
    const encodage = corps[0] === 1 || corps[0] === 2 ? "utf-16" : corps[0] === 3 ? "utf-8" : "iso-8859-1";
    if (champs[id]) {
      const valeur = texteOctets(corps.slice(1), encodage).split("\0")[0];
      meta[champs[id]] = champs[id] === "piste" ? Number.parseInt(valeur, 10) || valeur : valeur;
    } else if (id === "USLT") {
      const reste = corps.slice(4);
      const separateur = encodage === "utf-16" ? 2 : 1;
      let coupe = -1;
      for (let i = 0; i + separateur <= reste.length; i += separateur) {
        if (reste.slice(i, i + separateur).every((o) => o === 0)) { coupe = i + separateur; break; }
      }
      if (coupe >= 0) meta.paroles = texteOctets(reste.slice(coupe), encodage);
    } else if (id === "APIC") {
      let i = 1;
      while (i < corps.length && corps[i] !== 0) i++;
      const mime = texteOctets(corps.slice(1, i)) || "image/jpeg";
      i += 2; // type d'image
      const pas = encodage === "utf-16" ? 2 : 1;
      while (i + pas <= corps.length && !corps.slice(i, i + pas).every((o) => o === 0)) i += pas;
      i += pas;
      if (i < corps.length) meta.pochette = { mime, donnees: corps.slice(i) };
    }
    pos = finCadre;
  }
  return Object.keys(meta).length ? meta : null;
}

function analyserCommentairesVorbis(octets, debut) {
  try {
    let pos = debut;
    const vendeur = entierLE(octets, pos, 4); pos += 4 + vendeur;
    const nombre = entierLE(octets, pos, 4); pos += 4;
    const meta = {};
    const champs = { title: "titre", artist: "artiste", albumartist: "artisteAlbum", album: "album", tracknumber: "piste", date: "annee", genre: "genre", lyrics: "paroles" };
    for (let n = 0; n < nombre && pos + 4 <= octets.length; n++) {
      const longueur = entierLE(octets, pos, 4); pos += 4;
      const texte = texteOctets(octets.slice(pos, pos + longueur)); pos += longueur;
      const egal = texte.indexOf("=");
      if (egal < 0) continue;
      const cle = texte.slice(0, egal).toLowerCase(), valeur = texte.slice(egal + 1);
      if (champs[cle]) meta[champs[cle]] = cle === "tracknumber" ? Number.parseInt(valeur, 10) || valeur : valeur;
      if (cle === "metadata_block_picture") {
        try {
          const brut = Uint8Array.from(atob(valeur), (c) => c.charCodeAt(0));
          meta.pochette = analyserBlocImageFlac(brut, 0);
        } catch { /* pochette illisible */ }
      }
    }
    return Object.keys(meta).length ? meta : null;
  } catch { return null; }
}

function analyserBlocImageFlac(octets, debut) {
  let pos = debut + 4;
  const longueurMime = entierBE(octets, pos, 4); pos += 4;
  const mime = texteOctets(octets.slice(pos, pos + longueurMime)) || "image/jpeg"; pos += longueurMime;
  const longueurDesc = entierBE(octets, pos, 4); pos += 4 + longueurDesc + 16;
  const longueur = entierBE(octets, pos, 4); pos += 4;
  return { mime, donnees: octets.slice(pos, pos + longueur) };
}

function analyserFlac(octets) {
  if (texteOctets(octets.slice(0, 4)) !== "fLaC") return null;
  let pos = 4, meta = {};
  while (pos + 4 <= octets.length) {
    const dernier = (octets[pos] & 0x80) !== 0, type = octets[pos] & 0x7f;
    const longueur = entierBE(octets, pos + 1, 3);
    const corps = pos + 4;
    if (type === 4) Object.assign(meta, analyserCommentairesVorbis(octets, corps) ?? {});
    if (type === 6) { try { meta.pochette = analyserBlocImageFlac(octets, corps); } catch { /* ignoré */ } }
    pos = corps + longueur;
    if (dernier) break;
  }
  return Object.keys(meta).length ? meta : null;
}

function analyserOgg(octets) {
  const texte = decodeurTexte.decode(octets.slice(0, Math.min(octets.length, 512 * 1024)));
  for (const marqueur of ["OpusTags", "\x03vorbis"]) {
    const index = texte.indexOf(marqueur);
    if (index >= 0) {
      // L'index texte peut différer en octets pour vorbis ; OpusTags est ASCII.
      const debut = marqueur === "OpusTags" ? index + marqueur.length : index + 7;
      const meta = analyserCommentairesVorbis(octets, debut);
      if (meta) return meta;
    }
  }
  return null;
}

function analyserMp4(octets) {
  const meta = {};
  const champs = { "©nam": "titre", "©ART": "artiste", aART: "artisteAlbum", "©alb": "album", "©day": "annee", "©gen": "genre", "©lyr": "paroles" };
  const chercher = (debut, fin, profondeur) => {
    let pos = debut;
    while (pos + 8 <= fin && profondeur < 8) {
      let taille = entierBE(octets, pos, 4);
      const type = texteOctets(octets.slice(pos + 4, pos + 8), "iso-8859-1");
      let entete = 8;
      if (taille === 1) { taille = entierBE(octets, pos + 8, 8); entete = 16; }
      if (taille === 0) taille = fin - pos;
      if (taille < entete || pos + taille > octets.length + 8) break;
      const corps = pos + entete, finBoite = Math.min(octets.length, pos + taille);
      if (["moov", "udta", "meta", "ilst"].includes(type)) {
        chercher(corps + (type === "meta" ? 4 : 0), finBoite, profondeur + 1);
      } else if (champs[type] || type === "covr" || type === "trkn") {
        // Sous-boîte data : 8 d'en-tête + 8 de type/locale.
        let p = corps;
        while (p + 8 <= finBoite) {
          const t = entierBE(octets, p, 4);
          const nom = texteOctets(octets.slice(p + 4, p + 8), "iso-8859-1");
          if (nom === "data" && t >= 16) {
            const donnees = octets.slice(p + 16, Math.min(finBoite, p + t));
            if (type === "covr") {
              const mime = donnees[0] === 0x89 ? "image/png" : "image/jpeg";
              meta.pochette = { mime, donnees };
            } else if (type === "trkn") meta.piste = donnees.length >= 4 ? entierBE(donnees, 2, 2) : undefined;
            else meta[champs[type]] = texteOctets(donnees);
          }
          if (t < 8) break;
          p += t;
        }
      }
      pos += taille;
    }
  };
  chercher(0, octets.length, 0);
  return Object.keys(meta).length ? meta : null;
}

export function analyserMetadonneesAudio(octetsBruts, nom = "") {
  const octets = octetsBruts instanceof Uint8Array ? octetsBruts : new Uint8Array(octetsBruts);
  const ext = extensionMedia(nom);
  try {
    if (ext === "flac") return analyserFlac(octets) ?? {};
    if (["ogg", "opus", "weba"].includes(ext)) return analyserOgg(octets) ?? {};
    if (["m4a", "mp4", "mov", "m4v"].includes(ext)) return analyserMp4(octets) ?? analyserId3(octets) ?? {};
    return analyserId3(octets) ?? analyserFlac(octets) ?? analyserOgg(octets) ?? {};
  } catch { return {}; }
}

// ---------- EXIF photo ----------

export function analyserExif(octetsBruts) {
  const octets = octetsBruts instanceof Uint8Array ? octetsBruts : new Uint8Array(octetsBruts);
  const resultat = {};
  try {
    let debutTiff = -1;
    if (octets[0] === 0xff && octets[1] === 0xd8) {
      let pos = 2;
      while (pos + 4 <= octets.length) {
        if (octets[pos] !== 0xff) break;
        const marqueur = octets[pos + 1];
        const longueur = entierBE(octets, pos + 2, 2);
        if (marqueur === 0xe1 && texteOctets(octets.slice(pos + 4, pos + 10)) === "Exif") {
          debutTiff = pos + 10; break;
        }
        if (marqueur === 0xda || longueur < 2) break;
        pos += 2 + longueur;
      }
    } else if (["II", "MM"].includes(texteOctets(octets.slice(0, 2)))) debutTiff = 0;
    if (debutTiff < 0) return resultat;
    const petitBout = texteOctets(octets.slice(debutTiff, debutTiff + 2)) === "II";
    const lire16 = (p) => petitBout ? entierLE(octets, p, 2) : entierBE(octets, p, 2);
    const lire32 = (p) => petitBout ? entierLE(octets, p, 4) : entierBE(octets, p, 4);
    const tailles = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const rationnel = (p, signe = false) => {
      const n = signe ? (lire32(p) | 0) : lire32(p), d = signe ? (lire32(p + 4) | 0) : lire32(p + 4);
      return d ? n / d : 0;
    };
    const lireIfd = (decalage, champs, profondeur = 0) => {
      const debut = debutTiff + decalage;
      if (debut + 2 > octets.length || profondeur > 3) return;
      const nombre = lire16(debut);
      for (let i = 0; i < nombre; i++) {
        const entree = debut + 2 + i * 12;
        if (entree + 12 > octets.length) break;
        const tag = lire16(entree), type = lire16(entree + 2), compte = lire32(entree + 4);
        const taille = (tailles[type] ?? 1) * compte;
        const valeurPos = taille <= 4 ? entree + 8 : debutTiff + lire32(entree + 8);
        if (valeurPos < 0 || valeurPos >= octets.length) continue;
        const nomChamp = champs[tag];
        if (tag === 0x8769) { lireIfd(lire32(entree + 8), champsExif, profondeur + 1); continue; }
        if (tag === 0x8825) { lireIfd(lire32(entree + 8), champsGps, profondeur + 1); continue; }
        if (!nomChamp) continue;
        if (type === 2) resultat[nomChamp] = texteOctets(octets.slice(valeurPos, valeurPos + compte));
        else if (type === 3) resultat[nomChamp] = lire16(valeurPos);
        else if (type === 4 || type === 9) resultat[nomChamp] = lire32(valeurPos);
        else if (type === 5 || type === 10) {
          const valeurs = [];
          for (let n = 0; n < compte; n++) valeurs.push(rationnel(valeurPos + n * 8, type === 10));
          resultat[nomChamp] = compte === 1 ? valeurs[0] : valeurs;
        }
      }
    };
    const champsIfd0 = { 0x010f: "marque", 0x0110: "modele", 0x0112: "orientation", 0x0132: "date", 0x0100: "largeur", 0x0101: "hauteur" };
    const champsExif = { 0x9003: "dateOriginale", 0x829a: "exposition", 0x829d: "ouverture", 0x8827: "iso", 0x920a: "focale", 0xa002: "largeur", 0xa003: "hauteur" };
    const champsGps = { 0x0001: "gpsLatitudeRef", 0x0002: "gpsLatitude", 0x0003: "gpsLongitudeRef", 0x0004: "gpsLongitude" };
    lireIfd(lire32(debutTiff + 4), champsIfd0);
    const coord = (valeurs, ref) => Array.isArray(valeurs) && valeurs.length >= 3
      ? (valeurs[0] + valeurs[1] / 60 + valeurs[2] / 3600) * (["S", "W"].includes(ref) ? -1 : 1) : null;
    const lat = coord(resultat.gpsLatitude, resultat.gpsLatitudeRef);
    const lon = coord(resultat.gpsLongitude, resultat.gpsLongitudeRef);
    if (lat !== null && lon !== null) resultat.gps = { latitude: lat, longitude: lon };
    delete resultat.gpsLatitude; delete resultat.gpsLongitude;
    delete resultat.gpsLatitudeRef; delete resultat.gpsLongitudeRef;
  } catch { /* EXIF illisible : informations de base seulement */ }
  return resultat;
}

export function decrireExif(exif = {}) {
  const lignes = [];
  if (exif.marque || exif.modele) lignes.push(["Appareil", [exif.marque, exif.modele].filter(Boolean).join(" ")]);
  if (exif.dateOriginale || exif.date) lignes.push(["Prise de vue", exif.dateOriginale || exif.date]);
  if (exif.largeur && exif.hauteur) lignes.push(["Dimensions", `${exif.largeur} × ${exif.hauteur}`]);
  if (exif.orientation) lignes.push(["Orientation EXIF", String(exif.orientation)]);
  if (exif.iso) lignes.push(["ISO", String(exif.iso)]);
  if (exif.ouverture) lignes.push(["Ouverture", `f/${Number(exif.ouverture).toFixed(1)}`]);
  if (exif.exposition) lignes.push(["Exposition", exif.exposition < 1 ? `1/${Math.round(1 / exif.exposition)} s` : `${exif.exposition} s`]);
  if (exif.focale) lignes.push(["Focale", `${Number(exif.focale).toFixed(0)} mm`]);
  if (exif.gps) lignes.push(["GPS", `${exif.gps.latitude.toFixed(5)}, ${exif.gps.longitude.toFixed(5)}`]);
  return lignes;
}
