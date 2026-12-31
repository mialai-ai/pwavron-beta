// Catalogue des formats du Convertisseur Pwavron.
// Code original, aucune dépendance. Chaque sortie déclare le module
// requis : "base" (inclus, navigateur) ou un module complémentaire.
// Règle de Miai du 2026-12-31 : un module de moins de 10 Mo est
// téléchargé et précaché par défaut avec l'application qui l'utilise ;
// à partir de 10 Mo, il reste optionnel et téléchargé sur demande.
export const SEUIL_MODULE_DEFAUT_OCTETS = 10_000_000;
export function moduleParDefaut(module) {
  return Boolean(module?.fichiers?.length)
    && module.poidsOctets < SEUIL_MODULE_DEFAUT_OCTETS;
}

export const MODULES = {
  base: { id: "base", nom: "Inclus", licence: "Navigateur", poidsOctets: 0 },
  archives: {
    id: "archives", nom: "Archives ZIP et 7z (mots de passe)",
    licence: "BSD-3-Clause (zip.js), LGPL-2.1-or-later (7z-wasm)",
    poidsOctets: 1956202,
    fichiers: [
      "../../packages/archives/vendor/zip-2.31.0.js",
      "../../packages/archives/vendor/zip-LICENSE.txt",
      "../../packages/archives/vendor/7zz-1.2.0.js",
      "../../packages/archives/vendor/7zz-1.2.0.wasm",
      "../../packages/archives/vendor/7zz-License.txt",
      "../../packages/archives/vendor/7zz-unRarLicense.txt",
    ],
  },
  donnees: {
    id: "donnees", nom: "Données et documents",
    licence: "MIT (fflate, PapaParse, js-yaml, nanotar)", poidsOctets: 120994,
    fichiers: ["../../packages/convertisseur/vendor/donnees-1.0.0.js"],
  },
  media: {
    id: "media", nom: "Audio et vidéo (Mediabunny)",
    licence: "MPL-2.0 (Mediabunny et encodeurs MP3/FLAC/AAC)", poidsOctets: 2714262,
    fichiers: ["../../packages/convertisseur/vendor/media-1.66.8.js"],
  },
  images: {
    id: "images", nom: "Images avancées (ImageMagick)",
    licence: "Apache-2.0 (magick-wasm), délégués LGPL", poidsOctets: 15981774,
    fichiers: [
      "../../packages/convertisseur/vendor/magick-0.0.47.js",
      "../../packages/convertisseur/vendor/magick-0.0.47.wasm",
    ],
  },
  pdf: {
    id: "pdf", nom: "PDF (pdf-lib et PDF.js)",
    licence: "MIT (pdf-lib), Apache-2.0 (PDF.js)", poidsOctets: 2358536,
    fichiers: [
      "../../packages/convertisseur/vendor/pdf-1.0.0.js",
      "../../packages/convertisseur/vendor/pdfjs-6.5.438.mjs",
      "../../packages/convertisseur/vendor/pdfjs-worker-6.5.438.mjs",
    ],
  },
};

const F = (ext, nom, famille, sorties) => ({ ext, nom, famille, sorties });
const S = (ext, module = "base", note = "") => ({ ext, module, note });

const IMAGES_BASE = [S("png"), S("jpg"), S("webp"), S("bmp"), S("ico"), S("pdf", "pdf")];
// HEIC en entrée seulement : le moteur n'a pas de délégué d'encodage HEIC.
const IMAGES_MAX = [...IMAGES_BASE, S("avif", "images"), S("gif", "images"),
  S("tiff", "images")];
const AUDIO = [S("mp3", "media"), S("opus", "media"), S("ogg", "media", "Vorbis selon navigateur"),
  S("wav", "media"), S("flac", "media"), S("m4a", "media"), S("webm", "media")];
const VIDEO = [S("mp4", "media"), S("webm", "media"), S("mkv", "media"),
  S("mov", "media"), S("mp3", "media", "extraction audio"),
  S("opus", "media", "extraction audio"), S("wav", "media", "extraction audio"),
  S("gif", "media", "animé, court conseillé")];
const DOC_TEXTE = [S("txt", "donnees"), S("md", "donnees"), S("html", "donnees"),
  S("docx", "donnees"), S("odt", "donnees"), S("rtf", "donnees"),
  S("epub", "donnees"), S("pdf", "pdf")];
const TABLEUR = [S("csv", "donnees"), S("tsv", "donnees"), S("json", "donnees"),
  S("xlsx", "donnees"), S("ods", "donnees"), S("html", "donnees")];
const DONNEES = [S("json", "donnees"), S("csv", "donnees"), S("tsv", "donnees"),
  S("xml", "donnees"), S("yaml", "donnees"), S("xlsx", "donnees"), S("ods", "donnees")];

export const FORMATS = [
  // Images
  F("png", "PNG", "Images", IMAGES_MAX), F("jpg", "JPEG", "Images", IMAGES_MAX),
  F("jpeg", "JPEG", "Images", IMAGES_MAX), F("webp", "WebP", "Images", IMAGES_MAX),
  F("avif", "AVIF", "Images", IMAGES_MAX), F("gif", "GIF", "Images", IMAGES_MAX),
  F("bmp", "BMP", "Images", IMAGES_MAX), F("tiff", "TIFF", "Images", IMAGES_MAX),
  F("tif", "TIFF", "Images", IMAGES_MAX), F("ico", "ICO", "Images", IMAGES_MAX),
  F("svg", "SVG", "Images", IMAGES_MAX), F("heic", "HEIC", "Images", IMAGES_MAX),
  F("heif", "HEIF", "Images", IMAGES_MAX),
  // Audio
  F("mp3", "MP3", "Audio", AUDIO), F("opus", "Opus", "Audio", AUDIO),
  F("ogg", "Ogg Vorbis/Opus", "Audio", AUDIO), F("wav", "WAV", "Audio", AUDIO),
  F("flac", "FLAC", "Audio", AUDIO), F("m4a", "M4A/AAC", "Audio", AUDIO),
  F("aac", "AAC", "Audio", AUDIO), F("weba", "WebM audio", "Audio", AUDIO),
  // Vidéo
  F("mp4", "MP4", "Vidéo", VIDEO), F("webm", "WebM", "Vidéo", VIDEO),
  F("mkv", "MKV", "Vidéo", VIDEO), F("mov", "MOV", "Vidéo", VIDEO),
F("m4v", "M4V", "Vidéo", VIDEO),
  // Documents et bureautique
  F("docx", "Word DOCX", "Documents", DOC_TEXTE),
  F("odt", "LibreOffice ODT", "Documents", DOC_TEXTE),
  F("rtf", "RTF", "Documents", DOC_TEXTE),
  F("epub", "EPUB", "Documents", DOC_TEXTE),
  F("xlsx", "Excel XLSX", "Documents", TABLEUR),
  F("ods", "LibreOffice ODS", "Documents", TABLEUR),
  F("pptx", "PowerPoint PPTX", "Documents", DOC_TEXTE),
  F("odp", "LibreOffice ODP", "Documents", DOC_TEXTE),
  F("pdf", "PDF", "Documents", [S("txt", "pdf"), S("md", "pdf"),
    S("png", "pdf", "une image par page, ZIP"), S("jpg", "pdf", "une image par page, ZIP"),
    S("docx", "donnees", "texte extrait, mise en page simplifiée"),
    S("odt", "donnees", "texte extrait, mise en page simplifiée")]),
  // Données
  F("json", "JSON", "Données", DONNEES), F("csv", "CSV", "Données", DONNEES),
  F("tsv", "TSV", "Données", DONNEES), F("xml", "XML", "Données", DONNEES),
  F("yaml", "YAML", "Données", DONNEES), F("yml", "YAML", "Données", DONNEES),
  F("ndjson", "NDJSON", "Données", DONNEES),
  // Archives
  F("zip", "ZIP", "Archives", [S("7z", "archives", "mot de passe possible"),
    S("tar", "archives"), S("tar.gz", "archives"), S("gz", "archives")]),
  F("7z", "7z", "Archives", [S("zip", "archives", "mot de passe possible"),
    S("tar", "archives"), S("tar.gz", "archives"), S("gz", "archives")]),
  F("rar", "RAR (lecture)", "Archives", [S("zip", "archives", "mot de passe possible"),
    S("7z", "archives", "mot de passe possible"), S("tar", "archives"),
    S("tar.gz", "archives"), S("gz", "archives")]),
  F("tar", "TAR", "Archives", [S("zip", "archives", "mot de passe possible"),
    S("7z", "archives", "mot de passe possible"), S("tar.gz", "archives"),
    S("gz", "archives")]),
  F("gz", "GZIP", "Archives", [S("zip", "archives", "mot de passe possible"),
    S("7z", "archives", "mot de passe possible"),
    S("tar", "archives", "si contenu TAR"), S("tar.gz", "archives")]),
  F("tar.gz", "TAR.GZ", "Archives", [S("zip", "archives", "mot de passe possible"),
    S("7z", "archives", "mot de passe possible"), S("tar", "archives"),
    S("gz", "archives")]),
  F("tgz", "TAR.GZ", "Archives", [S("zip", "archives", "mot de passe possible"),
    S("7z", "archives", "mot de passe possible"), S("tar", "archives"),
    S("gz", "archives")]),
  // Texte et code
  F("txt", "Texte", "Texte", DOC_TEXTE), F("md", "Markdown", "Texte", DOC_TEXTE),
  F("markdown", "Markdown", "Texte", DOC_TEXTE),
  F("html", "HTML", "Texte", DOC_TEXTE), F("htm", "HTML", "Texte", DOC_TEXTE),
  F("tex", "LaTeX", "Texte", [S("html", "donnees"), S("txt", "donnees"), S("md", "donnees")]),
];

export function extensionDe(nom = "") {
  const base = String(nom).toLowerCase();
  if (base.endsWith(".tar.gz")) return "tar.gz";
  if (base.endsWith(".tgz")) return "tar.gz";
  const point = base.lastIndexOf(".");
  return point > 0 ? base.slice(point + 1) : "";
}

export function formatDe(nom) {
  const ext = extensionDe(nom);
  return FORMATS.find((f) => f.ext === ext) ?? null;
}

export function sortiesPour(nom) {
  const format = formatDe(nom);
  if (!format) return [];
  return format.sorties.filter((s) => s.ext !== format.ext
    && !(format.ext === "jpeg" && s.ext === "jpg")
    && !(format.ext === "yml" && s.ext === "yaml"));
}

export const MIME = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  avif: "image/avif", gif: "image/gif", bmp: "image/bmp", tiff: "image/tiff",
  ico: "image/x-icon", svg: "image/svg+xml", heic: "image/heic",
  mp3: "audio/mpeg", opus: "audio/opus", ogg: "audio/ogg", wav: "audio/wav",
  flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", weba: "audio/webm",
  mp4: "video/mp4", webm: "video/webm", mkv: "video/x-matroska",
  mov: "video/quicktime", avi: "video/x-msvideo", m4v: "video/x-m4v",
  pdf: "application/pdf", txt: "text/plain", md: "text/markdown",
  html: "text/html", json: "application/json", csv: "text/csv",
  tsv: "text/tab-separated-values", xml: "application/xml", yaml: "application/yaml",
  ndjson: "application/x-ndjson", zip: "application/zip", tar: "application/x-tar",
  gz: "application/gzip", "tar.gz": "application/gzip",
  "7z": "application/x-7z-compressed", rar: "application/vnd.rar", rtf: "application/rtf",
  epub: "application/epub+zip", tex: "text/x-tex",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
};

export function nomSortie(nom, extSortie) {
  const propre = String(nom).split(/[\\/]/).pop() || "fichier";
  const ext = extensionDe(propre);
  const base = ext ? propre.slice(0, -(ext.length + 1)) : propre;
  return `${base || "fichier"}.${extSortie}`;
}
