// Éditeur image / vidéo / GIF Pwavron — logique pure, sans dépendance externe.
//
// Tout ce module travaille sur des tampons RGBA (`Uint8ClampedArray`, 4 octets
// par pixel, ordre R,V,B,A) ou sur des octets de fichiers (`Uint8Array`).
// Aucune fonction ne mute son entrée : chaque transformation renvoie un
// nouveau tampon. Le décodage/encodage d'images réelles (JPEG, WebP, vidéo…)
// reste du ressort du navigateur (Canvas, ImageBitmap, MediaRecorder) ; ici
// on ne fait que du calcul testable sous Node comme dans le navigateur.
//
// La lecture EXIF réutilise `packages/media` (aucun cycle : media n'importe
// pas ce module).

import { analyserExif as analyserExifMedia, decrireExif } from "../media/index.js";

export { decrireExif };
/** Lecture EXIF (JPEG/TIFF) déléguée à packages/media. Renvoie un objet, {} si absent. */
export function lireExif(octets) { return analyserExifMedia(octets); }
export const analyserExif = lireExif;

// ---------------------------------------------------------------- utilitaires

const borner = (v, min, max) => Math.min(max, Math.max(min, v));
const clamp255 = (v) => borner(Math.round(v), 0, 255);

/** Nombre fini ou valeur de repli. */
function nombre(v, repli) {
  const n = Number(v);
  return Number.isFinite(n) ? n : repli;
}

/** Lit un paramètre sous plusieurs noms possibles (français d'abord). */
function param(params, noms, repli) {
  for (const nom of noms) if (params?.[nom] !== undefined) return nombre(params[nom], repli);
  return repli;
}

function validerPixels(data, largeur, hauteur) {
  if (!data || typeof data.length !== "number") throw new TypeError("Tampon de pixels manquant");
  if (!Number.isInteger(largeur) || !Number.isInteger(hauteur) || largeur <= 0 || hauteur <= 0) {
    throw new RangeError(`Dimensions invalides : ${largeur}×${hauteur}`);
  }
  if (data.length < largeur * hauteur * 4) {
    throw new RangeError(`Tampon trop petit : ${data.length} octets pour ${largeur}×${hauteur} RGBA`);
  }
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) à partir d'une graine. */
export function aleatoireDeterministe(graine = 1) {
  let etat = (Number(graine) >>> 0) || 1;
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0;
    let t = etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- couleurs

export function rgbVersHex(r, g, b) {
  const h = (v) => clamp255(v).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Accepte "#rgb", "#rrggbb", "rrggbb", {r,g,b} ou [r,g,b]. Renvoie {r,g,b} ou null. */
export function hexVersRgb(couleur) {
  if (Array.isArray(couleur) && couleur.length >= 3) {
    return { r: clamp255(couleur[0]), g: clamp255(couleur[1]), b: clamp255(couleur[2]) };
  }
  if (couleur && typeof couleur === "object" && "r" in couleur) {
    return { r: clamp255(couleur.r), g: clamp255(couleur.g), b: clamp255(couleur.b) };
  }
  if (typeof couleur !== "string") return null;
  let s = couleur.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) s = [...s].map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  const n = parseInt(s, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** r,g,b 0-255 → {h:0-360, s:0-1, l:0-1}. */
export function rgbVersHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h, s: borner(s, 0, 1), l };
}

/** h degrés, s/l 0-1 → {r,g,b} 0-255. */
export function hslVersRgb(h, s, l) {
  h = ((h % 360) + 360) % 360; s = borner(s, 0, 1); l = borner(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: clamp255((r + m) * 255), g: clamp255((g + m) * 255), b: clamp255((b + m) * 255) };
}

/** Luminance perçue (Rec. 709) 0-255. */
export function luminance(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

/** Ratio de contraste WCAG entre deux couleurs (1 à 21). */
export function contrasteCouleurs(a, b) {
  const lum = (c) => {
    const { r, g, b: bleu } = hexVersRgb(c) ?? { r: 0, g: 0, b: 0 };
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bleu);
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * Harmonies d'une couleur : renvoie un objet {complementaire, analogues,
 * triadique, tetradique, monochromes, chaudesFroides?} de listes hex,
 * toujours en commençant par la couleur d'origine.
 */
export function harmoniesCouleur(couleur) {
  const rgb = hexVersRgb(couleur);
  if (!rgb) throw new TypeError(`Couleur illisible : ${couleur}`);
  const { h, s, l } = rgbVersHsl(rgb.r, rgb.g, rgb.b);
  const a = (dh, ds = 0, dl = 0) => {
    const c = hslVersRgb(h + dh, borner(s + ds, 0, 1), borner(l + dl, 0, 1));
    return rgbVersHex(c.r, c.g, c.b);
  };
  return {
    complementaire: [a(0), a(180)],
    analogues: [a(-30), a(0), a(30)],
    triadique: [a(0), a(120), a(240)],
    tetradique: [a(0), a(90), a(180), a(270)],
    monochromes: [a(0, 0, -0.3), a(0, 0, -0.15), a(0), a(0, 0, 0.15), a(0, 0, 0.3)],
    degrade: [a(0, 0, -0.35), a(0, 0, -0.18), a(0), a(0, 0, 0.18), a(0, 0, 0.35)],
  };
}

/** Couleur moyenne d'un tampon RGBA (alpha ignoré sauf pondération optionnelle). */
export function couleurMoyenne(data, largeur, hauteur) {
  validerPixels(data, largeur, hauteur);
  let r = 0, g = 0, b = 0;
  const n = largeur * hauteur;
  for (let i = 0; i < n * 4; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
  const res = { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
  return { ...res, hex: rgbVersHex(res.r, res.g, res.b) };
}

/**
 * Palette dominante par quantification en boîtes de 16³ réduites par
 * comptage (rapide, déterministe). Renvoie [{r,g,b,hex,compte,proportion}]
 * triée par fréquence décroissante.
 */
export function paletteCouleurs(data, largeur, hauteur, { nombre: nb = 8 } = {}) {
  validerPixels(data, largeur, hauteur);
  const boites = new Map();
  const n = largeur * hauteur;
  for (let i = 0; i < n * 4; i += 4) {
    if (data[i + 3] < 8) continue; // pixels quasi transparents ignorés
    const cle = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const boite = boites.get(cle) ?? { r: 0, g: 0, b: 0, compte: 0 };
    boite.r += data[i]; boite.g += data[i + 1]; boite.b += data[i + 2]; boite.compte++;
    boites.set(cle, boite);
  }
  const total = [...boites.values()].reduce((s, b) => s + b.compte, 0) || 1;
  return [...boites.values()]
    .sort((a, b) => b.compte - a.compte)
    .slice(0, Math.max(1, Math.floor(nb)))
    .map((b) => {
      const r = Math.round(b.r / b.compte), g = Math.round(b.g / b.compte), bleu = Math.round(b.b / b.compte);
      return { r, g, b: bleu, hex: rgbVersHex(r, g, bleu), compte: b.compte, proportion: b.compte / total };
    });
}

/** Histogramme par canal + luminance, moyennes, extrêmes et écrêtages. */
export function histogramme(data, largeur, hauteur) {
  validerPixels(data, largeur, hauteur);
  const rouge = new Array(256).fill(0), vert = new Array(256).fill(0);
  const bleu = new Array(256).fill(0), lum = new Array(256).fill(0);
  const n = largeur * hauteur;
  let sr = 0, sg = 0, sb = 0, min = 255, max = 0, noirs = 0, blancs = 0;
  for (let i = 0; i < n * 4; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    rouge[r]++; vert[g]++; bleu[b]++;
    const l = Math.round(luminance(r, g, b));
    lum[l]++; sr += r; sg += g; sb += b;
    if (l < min) min = l; if (l > max) max = l;
    if (l === 0) noirs++; if (l === 255) blancs++;
  }
  return {
    rouge, vert, bleu, luminance: lum, total: n,
    moyennes: { r: sr / n, g: sg / n, b: sb / n },
    luminanceMin: min, luminanceMax: max,
    proportionNoirs: noirs / n, proportionBlancs: blancs / n,
  };
}

// ---------------------------------------------------------------- catalogue d'outils
//
// `disponibilite` est honnête sur ce que ce module (logique pure) fournit :
//  - "disponible"     : calcul implémenté ici, testable sans navigateur ;
//  - "navigateur"     : possible, mais exige Canvas/codecs du navigateur ;
//  - "partiel"        : une partie est ici, le reste dépend du navigateur ;
//  - "non-disponible" : pas d'implémentation raisonnable sans dépendance/serveur.

const outil = (famille, id, libelle, motsCles, disponibilite, note = "") =>
  ({ famille, id, libelle, motsCles, disponibilite, ...(note ? { note } : {}) });

export const OUTILS = [
  // Réglages
  outil("reglages", "luminosite", "Luminosité", ["clair", "sombre", "brightness"], "disponible"),
  outil("reglages", "contraste", "Contraste", ["contrast", "dynamique"], "disponible"),
  outil("reglages", "exposition", "Exposition", ["exposure", "ev", "lumiere"], "disponible"),
  outil("reglages", "gamma", "Gamma", ["courbe", "tons moyens"], "disponible"),
  outil("reglages", "niveaux", "Niveaux", ["levels", "point noir", "point blanc"], "disponible"),
  outil("reglages", "courbes", "Courbes", ["curves", "lut", "tonalite"], "disponible"),
  outil("reglages", "histogramme", "Histogramme", ["repartition", "tons"], "disponible"),
  outil("reglages", "temperature", "Température", ["chaud", "froid", "balance des blancs"], "disponible"),
  outil("reglages", "teinte-saturation", "Teinte / saturation", ["hsl", "couleurs", "vibrance"], "disponible"),
  outil("reglages", "balance-couleurs", "Balance des couleurs", ["canaux", "rvb"], "disponible"),
  outil("reglages", "nettete", "Netteté", ["sharpen", "detail", "accentuation"], "disponible"),
  outil("reglages", "flou", "Flou", ["blur", "adoucissement"], "disponible"),
  outil("reglages", "reduction-bruit", "Réduction de bruit", ["denoise", "grain"], "partiel", "Flou doux seulement ; pas de débruitage avancé."),
  // Filtres
  outil("filtres", "presets", "Filtres prédéfinis", ["presets", "effets", "instagram"], "disponible"),
  outil("filtres", "noir-blanc", "Noir et blanc", ["monochrome", "n&b", "gris"], "disponible"),
  outil("filtres", "sepia", "Sépia", ["vintage", "ancien"], "disponible"),
  outil("filtres", "inversion", "Inversion", ["negatif", "invert"], "disponible"),
  outil("filtres", "posterisation", "Postérisation", ["posterize", "aplats"], "disponible"),
  outil("filtres", "seuil", "Seuil", ["threshold", "binaire"], "disponible"),
  outil("filtres", "dithering", "Tramage (dithering)", ["bayer", "floyd", "retro"], "disponible"),
  outil("filtres", "pixelisation", "Pixelisation", ["mosaique", "pixel art"], "disponible"),
  outil("filtres", "contours", "Contours", ["sobel", "edges", "dessin"], "disponible"),
  outil("filtres", "gaufrage", "Gaufrage", ["emboss", "relief"], "disponible"),
  outil("filtres", "solarisation", "Solarisation", ["sabattier"], "disponible"),
  outil("filtres", "vignette", "Vignette", ["coins sombres"], "disponible"),
  outil("filtres", "grain", "Grain argentique", ["bruit", "film"], "disponible"),
  outil("filtres", "duotone", "Duotone", ["deux couleurs"], "disponible"),
  outil("filtres", "decalage-rgb", "Aberration chromatique", ["rgb shift", "glitch"], "disponible"),
  outil("filtres", "lut-cube", "LUT .cube", ["etalonnage", "color grading"], "disponible"),
  outil("filtres", "chaine-partageable", "Chaîne de filtres partageable", ["json", "recette", "preset"], "disponible"),
  // Géométrie
  outil("geometrie", "recadrage", "Recadrage", ["crop", "rogner"], "disponible"),
  outil("geometrie", "redimensionnement", "Redimensionnement", ["resize", "taille"], "disponible"),
  outil("geometrie", "rotation", "Rotation / retournement", ["pivoter", "miroir", "flip"], "disponible"),
  outil("geometrie", "rotation-libre", "Rotation libre", ["angle", "redresser"], "navigateur", "Interpolation à faire sur Canvas."),
  outil("geometrie", "grille-decoupe", "Découpage en grille", ["tranches", "tuiles", "instagram grid"], "disponible"),
  outil("geometrie", "collage", "Collage", ["montage", "mosaique photos"], "partiel", "Dispositions calculées ici ; assemblage sur Canvas."),
  outil("geometrie", "photomosaïque", "Photomosaïque", ["tuiles", "mosaique"], "disponible"),
  outil("geometrie", "bordure", "Bordure / cadre", ["frame", "marge"], "partiel"),
  // Texte et dessin
  outil("texte", "filigrane", "Filigrane", ["watermark", "copyright"], "partiel", "Positions répétées ici ; rendu du texte sur Canvas."),
  outil("texte", "texte-sur-image", "Texte sur image", ["titre", "legende"], "navigateur"),
  outil("texte", "dessin-libre", "Dessin libre", ["pinceau", "annotation"], "navigateur"),
  outil("texte", "ascii-art", "ASCII art", ["texte", "terminal"], "disponible"),
  outil("texte", "code-barres", "Code-barres Code 39 / EAN-13", ["barcode", "ean"], "disponible"),
  outil("texte", "qr-code", "QR code", ["qrcode"], "non-disponible", "Algorithme complet (correction d'erreurs Reed-Solomon) hors périmètre sans dépendance ; Code 39/EAN-13 fournis."),
  // Couleurs
  outil("couleurs", "palette", "Palette dominante", ["couleurs principales"], "disponible"),
  outil("couleurs", "harmonies", "Harmonies de couleurs", ["complementaire", "triadique"], "disponible"),
  outil("couleurs", "contraste-wcag", "Contraste WCAG", ["accessibilite", "lisibilite"], "disponible"),
  outil("couleurs", "pipette", "Pipette", ["eyedropper", "prelever"], "navigateur"),
  // Animation
  outil("animation", "gif-lecture", "Lire un GIF (images et délais)", ["gif", "frames"], "disponible"),
  outil("animation", "apng-lecture", "Lire un APNG", ["apng", "png anime"], "disponible"),
  outil("animation", "apng-creation", "Créer un APNG", ["animation", "export"], "disponible"),
  outil("animation", "webp-anime-detection", "Détecter un WebP animé", ["webp", "animation"], "disponible"),
  outil("animation", "gif-creation", "Créer un GIF", ["gif", "export"], "non-disponible", "Encodeur LZW GIF non implémenté ; APNG fourni à la place."),
  outil("animation", "video-decoupage", "Découper une vidéo", ["trim", "montage"], "navigateur", "Dépend des codecs et de MediaRecorder du navigateur."),
  outil("animation", "video-images", "Extraire des images d'une vidéo", ["capture", "frames"], "navigateur"),
  outil("animation", "video-gif", "Vidéo vers GIF/APNG", ["conversion"], "partiel", "Images extraites par le navigateur, APNG encodé ici."),
  // Métadonnées et vie privée
  outil("metadonnees", "exif-lecture", "Lire les EXIF", ["appareil", "gps", "date"], "disponible"),
  outil("metadonnees", "exif-suppression", "Supprimer EXIF / métadonnées", ["vie privee", "nettoyer", "gps"], "disponible", "JPEG, PNG et WebP, au niveau des segments/chunks."),
  outil("metadonnees", "steganographie", "Message caché (LSB)", ["stego", "cacher texte"], "disponible"),
  // Génération
  outil("generation", "bruit-perlin", "Bruit de Perlin", ["texture", "nuages"], "disponible"),
  outil("generation", "fractale", "Fractale de Mandelbrot", ["fractale", "zoom"], "disponible"),
  outil("generation", "textures", "Textures procédurales", ["damier", "degrade", "rayures"], "disponible"),
  outil("generation", "ia-generative", "Génération par IA", ["ia", "inpainting", "detourage ia"], "non-disponible", "Aucun modèle embarqué, aucun serveur : hors périmètre Pwavron."),
  outil("generation", "detourage", "Détourage automatique", ["fond transparent", "remove bg"], "non-disponible", "Sans modèle d'IA ; seuil de couleur possible via les filtres."),
  // Utilitaires et export
  outil("utilitaires", "comparaison", "Comparer deux images", ["diff", "psnr"], "disponible"),
  outil("utilitaires", "base64", "Base64 / data URL", ["encoder", "coller"], "disponible"),
  outil("utilitaires", "profils-export", "Profils d'export", ["web", "vignette", "reseaux sociaux"], "disponible"),
  outil("utilitaires", "conversion-format", "Convertir le format", ["png", "jpeg", "webp"], "navigateur", "Encodage par Canvas ; APNG encodé ici."),
];

export const FAMILLES_OUTILS = [...new Set(OUTILS.map((o) => o.famille))];

/** Recherche d'outils par texte libre (insensible aux accents et à la casse). */
export function rechercherOutils(requete = "") {
  const normaliser = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = normaliser(requete).trim();
  if (!q) return [...OUTILS];
  return OUTILS.filter((o) =>
    normaliser([o.id, o.libelle, o.famille, ...o.motsCles].join(" ")).includes(q));
}

// ---------------------------------------------------------------- filtres prédéfinis
//
// Un preset est une chaîne combinable : [{filtre, params}, …]. Les presets
// sont paramétrables : appliquerFiltrePixels accepte des `params` qui
// surchargent ceux de la première étape (ou de l'étape nommée via
// params.etape), et appliquerChaineFiltres enchaîne presets et primitives.

const preset = (id, libelle, famille, motsCles, chaine, parametres = []) =>
  ({ id, libelle, famille, motsCles, chaine, parametrable: true, parametres });

const P_INTENSITE = [{ nom: "intensite", libelle: "Intensité", min: 0, max: 1, defaut: 1 }];
const P_VALEUR = (min, max, defaut) => [{ nom: "valeur", libelle: "Valeur", min, max, defaut }];

function construireFiltres() {
  const liste = [
    preset("original", "Original", "base", ["aucun", "neutre"], [{ filtre: "identite", params: {} }]),
    preset("eclaircir", "Éclaircir", "reglages", ["clair", "lumineux"], [{ filtre: "luminosite", params: { valeur: 30 } }], P_VALEUR(-255, 255, 30)),
    preset("assombrir", "Assombrir", "reglages", ["sombre"], [{ filtre: "luminosite", params: { valeur: -30 } }], P_VALEUR(-255, 255, -30)),
    preset("contraste-fort", "Contraste fort", "reglages", ["punch", "dynamique"], [{ filtre: "contraste", params: { valeur: 45 } }], P_VALEUR(-100, 100, 45)),
    preset("contraste-doux", "Contraste doux", "reglages", ["mat", "fade"], [{ filtre: "contraste", params: { valeur: -25 } }, { filtre: "luminosite", params: { valeur: 12 } }]),
    preset("exposition-plus", "Surexposition douce", "reglages", ["ev", "clair"], [{ filtre: "exposition", params: { valeur: 0.7 } }], P_VALEUR(-3, 3, 0.7)),
    preset("exposition-moins", "Sous-exposition douce", "reglages", ["ev", "sombre"], [{ filtre: "exposition", params: { valeur: -0.7 } }], P_VALEUR(-3, 3, -0.7)),
    preset("gamma-clair", "Gamma clair", "reglages", ["tons moyens"], [{ filtre: "gamma", params: { valeur: 0.7 } }], P_VALEUR(0.1, 3, 0.7)),
    preset("gamma-sombre", "Gamma sombre", "reglages", ["tons moyens"], [{ filtre: "gamma", params: { valeur: 1.5 } }], P_VALEUR(0.1, 3, 1.5)),
    preset("noir-blanc", "Noir et blanc", "monochrome", ["n&b", "gris", "bw"], [{ filtre: "noir-blanc", params: {} }]),
    preset("noir-blanc-contraste", "Noir et blanc contrasté", "monochrome", ["n&b", "dramatique"], [{ filtre: "noir-blanc", params: {} }, { filtre: "contraste", params: { valeur: 40 } }]),
    preset("noir-blanc-doux", "Noir et blanc doux", "monochrome", ["n&b", "mat"], [{ filtre: "noir-blanc", params: {} }, { filtre: "contraste", params: { valeur: -20 } }, { filtre: "luminosite", params: { valeur: 10 } }]),
    preset("sepia", "Sépia", "vintage", ["ancien", "vintage"], [{ filtre: "sepia", params: { intensite: 1 } }], P_INTENSITE),
    preset("sepia-leger", "Sépia léger", "vintage", ["ancien", "doux"], [{ filtre: "sepia", params: { intensite: 0.45 } }], P_INTENSITE),
    preset("vintage", "Vintage", "vintage", ["retro", "film"], [{ filtre: "sepia", params: { intensite: 0.55 } }, { filtre: "contraste", params: { valeur: -15 } }, { filtre: "vignette", params: { intensite: 0.45 } }, { filtre: "grain", params: { intensite: 0.25, graine: 7 } }]),
    preset("polaroid", "Polaroid", "vintage", ["instantane", "retro"], [{ filtre: "saturation", params: { valeur: -0.25 } }, { filtre: "luminosite", params: { valeur: 14 } }, { filtre: "temperature", params: { valeur: 18 } }, { filtre: "vignette", params: { intensite: 0.3 } }]),
    preset("film-argentique", "Film argentique", "vintage", ["grain", "noir et blanc"], [{ filtre: "noir-blanc", params: {} }, { filtre: "grain", params: { intensite: 0.5, graine: 42 } }, { filtre: "vignette", params: { intensite: 0.5 } }]),
    preset("inversion", "Négatif", "effets", ["invert", "negatif"], [{ filtre: "inversion", params: {} }]),
    preset("solarisation", "Solarisation", "effets", ["sabattier"], [{ filtre: "solarisation", params: { seuil: 128 } }], [{ nom: "seuil", libelle: "Seuil", min: 0, max: 255, defaut: 128 }]),
    preset("contours", "Contours", "effets", ["sobel", "dessin", "edges"], [{ filtre: "contours-sobel", params: { intensite: 1 } }], P_INTENSITE),
    preset("contours-inverse", "Contours inversés", "effets", ["sobel", "noir"], [{ filtre: "contours-sobel", params: {} }, { filtre: "inversion", params: {} }]),
    preset("gaufrage", "Gaufrage", "effets", ["emboss", "relief"], [{ filtre: "gaufrage", params: { intensite: 1 } }], P_INTENSITE),
    preset("nettete", "Netteté", "reglages", ["sharpen", "detail"], [{ filtre: "nettete", params: { intensite: 0.8 } }], P_INTENSITE),
    preset("flou-doux", "Flou doux", "reglages", ["blur", "adoucissement"], [{ filtre: "flou-doux", params: { rayon: 2 } }], [{ nom: "rayon", libelle: "Rayon", min: 1, max: 32, defaut: 2 }]),
    preset("flou-fort", "Flou fort", "reglages", ["blur"], [{ filtre: "flou-boite", params: { rayon: 8 } }], [{ nom: "rayon", libelle: "Rayon", min: 1, max: 64, defaut: 8 }]),
    preset("saturation-plus", "Couleurs vives", "couleurs", ["saturation", "vif"], [{ filtre: "saturation", params: { valeur: 0.5 } }], P_VALEUR(-1, 2, 0.5)),
    preset("saturation-moins", "Couleurs éteintes", "couleurs", ["desature", "mat"], [{ filtre: "saturation", params: { valeur: -0.5 } }], P_VALEUR(-1, 2, -0.5)),
    preset("vibrance", "Vibrance", "couleurs", ["naturel", "saturation"], [{ filtre: "vibrance", params: { valeur: 0.6 } }], P_VALEUR(-1, 2, 0.6)),
    preset("chaud", "Chaud", "couleurs", ["temperature", "soleil"], [{ filtre: "temperature", params: { valeur: 35 } }], P_VALEUR(-100, 100, 35)),
    preset("froid", "Froid", "couleurs", ["temperature", "bleu"], [{ filtre: "temperature", params: { valeur: -35 } }], P_VALEUR(-100, 100, -35)),
    preset("heure-doree", "Heure dorée", "couleurs", ["sunset", "chaud"], [{ filtre: "temperature", params: { valeur: 45 } }, { filtre: "saturation", params: { valeur: 0.25 } }, { filtre: "luminosite", params: { valeur: 8 } }, { filtre: "vignette", params: { intensite: 0.35 } }]),
    preset("nuit-bleue", "Nuit bleue", "couleurs", ["nuit", "froid"], [{ filtre: "temperature", params: { valeur: -50 } }, { filtre: "luminosite", params: { valeur: -18 } }, { filtre: "saturation", params: { valeur: 0.15 } }]),
    preset("duotone-bleu", "Duotone bleu", "couleurs", ["deux couleurs"], [{ filtre: "duotone", params: { sombre: "#10203c", clair: "#cfe4ff" } }]),
    preset("duotone-rose", "Duotone rose", "couleurs", ["deux couleurs"], [{ filtre: "duotone", params: { sombre: "#2c0a1e", clair: "#ffd7e8" } }]),
    preset("duotone-vert", "Duotone vert", "couleurs", ["deux couleurs", "matrix"], [{ filtre: "duotone", params: { sombre: "#06180c", clair: "#c8ffd8" } }]),
    preset("duotone-orange", "Duotone orange", "couleurs", ["deux couleurs"], [{ filtre: "duotone", params: { sombre: "#2a1200", clair: "#ffe3c2" } }]),
    preset("glitch-rgb", "Glitch RGB", "effets", ["rgb shift", "decalage"], [{ filtre: "decalage-rgb", params: { valeur: 4 } }], P_VALEUR(-64, 64, 4)),
    preset("onde", "Onde", "effets", ["wave", "deformation"], [{ filtre: "onde", params: { amplitude: 6, periode: 32 } }]),
    preset("miroir-horizontal", "Miroir horizontal", "geometrie", ["flip", "retourner"], [{ filtre: "miroir-horizontal", params: {} }]),
    preset("miroir-vertical", "Miroir vertical", "geometrie", ["flip", "retourner"], [{ filtre: "miroir-vertical", params: {} }]),
    preset("rotation-180", "Rotation 180°", "geometrie", ["pivoter", "retourner"], [{ filtre: "rotation-180", params: {} }]),
    preset("bordure-noire", "Bordure noire", "geometrie", ["cadre", "frame"], [{ filtre: "bordure-interieure", params: { epaisseur: 12, couleur: "#000000" } }]),
    preset("bordure-blanche", "Bordure blanche", "geometrie", ["cadre", "frame"], [{ filtre: "bordure-interieure", params: { epaisseur: 12, couleur: "#ffffff" } }]),
    preset("fondu-blanc", "Fondu vers le blanc", "effets", ["fade", "voile"], [{ filtre: "fondu-couleur", params: { couleur: "#ffffff", intensite: 0.35 } }], P_INTENSITE),
    preset("fondu-noir", "Fondu vers le noir", "effets", ["fade", "voile"], [{ filtre: "fondu-couleur", params: { couleur: "#000000", intensite: 0.35 } }], P_INTENSITE),
    preset("canaux-inverses", "Canaux inversés (BVR)", "effets", ["canaux", "swap"], [{ filtre: "canaux", params: { ordre: "bvr" } }]),
    preset("rouge-seul", "Rouge seul", "couleurs", ["canal", "rouge"], [{ filtre: "canaux", params: { ordre: "r00" } }]),
    preset("vert-seul", "Vert seul", "couleurs", ["canal", "vert"], [{ filtre: "canaux", params: { ordre: "0v0" } }]),
    preset("bleu-seul", "Bleu seul", "couleurs", ["canal", "bleu"], [{ filtre: "canaux", params: { ordre: "00b" } }]),
  ];

  // Familles générées proprement : chaque variante est un vrai preset
  // paramétrable, avec un identifiant stable et unique.
  for (let deg = 30; deg < 360; deg += 30) {
    liste.push(preset(`teinte-${deg}`, `Teinte +${deg}°`, "couleurs", ["hue", "rotation teinte"],
      [{ filtre: "teinte", params: { valeur: deg } }], P_VALEUR(-180, 180, deg)));
  }
  for (const niveaux of [2, 3, 4, 6, 8]) {
    liste.push(preset(`posterisation-${niveaux}`, `Postérisation ${niveaux} niveaux`, "effets", ["posterize", "aplats"],
      [{ filtre: "posterisation", params: { niveaux } }], [{ nom: "niveaux", libelle: "Niveaux", min: 2, max: 32, defaut: niveaux }]));
  }
  for (const seuil of [64, 96, 128, 160, 192]) {
    liste.push(preset(`seuil-${seuil}`, `Seuil ${seuil}`, "monochrome", ["threshold", "binaire"],
      [{ filtre: "seuil", params: { seuil } }], [{ nom: "seuil", libelle: "Seuil", min: 0, max: 255, defaut: seuil }]));
  }
  for (const taille of [4, 8, 16, 32]) {
    liste.push(preset(`pixelisation-${taille}`, `Pixelisation ${taille}px`, "effets", ["mosaique", "pixel"],
      [{ filtre: "pixelisation", params: { taille } }], [{ nom: "taille", libelle: "Taille", min: 2, max: 128, defaut: taille }]));
  }
  for (const rayon of [1, 3, 5, 12]) {
    liste.push(preset(`flou-${rayon}`, `Flou rayon ${rayon}`, "reglages", ["blur"],
      [{ filtre: "flou-boite", params: { rayon } }], [{ nom: "rayon", libelle: "Rayon", min: 1, max: 64, defaut: rayon }]));
  }
  for (const [nom, intensite] of [["legere", 0.35], ["moyenne", 0.6], ["forte", 0.9]]) {
    liste.push(preset(`vignette-${nom}`, `Vignette ${nom}`, "effets", ["coins sombres"],
      [{ filtre: "vignette", params: { intensite } }], P_INTENSITE));
    liste.push(preset(`grain-${nom}`, `Grain ${nom}`, "vintage", ["bruit", "film"],
      [{ filtre: "grain", params: { intensite, graine: 1234 } }], P_INTENSITE));
  }
  for (const valeur of [-60, -20, 20, 60]) {
    liste.push(preset(`temperature-${valeur > 0 ? "plus" : "moins"}${Math.abs(valeur)}`,
      `Température ${valeur > 0 ? "+" : ""}${valeur}`, "couleurs", ["chaud", "froid"],
      [{ filtre: "temperature", params: { valeur } }], P_VALEUR(-100, 100, valeur)));
  }
  for (const [nom, valeur] of [["moins75", -0.75], ["moins25", -0.25], ["plus25", 0.25], ["plus100", 1]]) {
    liste.push(preset(`saturation-${nom}`, `Saturation ${valeur > 0 ? "+" : ""}${Math.round(valeur * 100)} %`,
      "couleurs", ["saturation"], [{ filtre: "saturation", params: { valeur } }], P_VALEUR(-1, 2, valeur)));
  }
  for (const [nom, valeur] of [["moins50", -50], ["moins20", -20], ["plus20", 20], ["plus70", 70]]) {
    liste.push(preset(`contraste-${nom}`, `Contraste ${valeur > 0 ? "+" : ""}${valeur}`, "reglages", ["contraste"],
      [{ filtre: "contraste", params: { valeur } }], P_VALEUR(-100, 100, valeur)));
  }
  for (const matrice of [2, 4, 8]) {
    liste.push(preset(`dithering-bayer-${matrice}`, `Tramage Bayer ${matrice}×${matrice}`, "monochrome",
      ["dithering", "retro"], [{ filtre: "dithering-bayer", params: { matrice } }]));
  }
  liste.push(preset("dithering-floyd", "Tramage Floyd–Steinberg", "monochrome", ["dithering", "retro"],
    [{ filtre: "dithering-floyd", params: {} }]));
  liste.push(preset("dithering-floyd-couleur", "Tramage Floyd couleur", "effets", ["dithering", "retro"],
    [{ filtre: "dithering-floyd", params: { couleur: true, niveaux: 4 } }]));
  liste.push(preset("dithering-bayer-couleur", "Tramage Bayer couleur", "effets", ["dithering", "retro"],
    [{ filtre: "dithering-bayer", params: { matrice: 4, couleur: true, niveaux: 4 } }]));

  const vus = new Set();
  return liste.filter((f) => (vus.has(f.id) ? false : (vus.add(f.id), true)));
}

export const FILTRES = construireFiltres();
export const FAMILLES_FILTRES = [...new Set(FILTRES.map((f) => f.famille))];

/** Recherche de presets par texte libre (insensible aux accents). */
export function rechercherFiltres(requete = "") {
  const normaliser = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = normaliser(requete).trim();
  if (!q) return [...FILTRES];
  return FILTRES.filter((f) => normaliser([f.id, f.libelle, f.famille, ...f.motsCles].join(" ")).includes(q));
}

// ---------------------------------------------------------------- moteur de filtres
//
// Conventions de paramètres (toutes optionnelles, valeurs par défaut sensées) :
//  - `valeur`    : réglage principal (unité selon le filtre, voir chaque cas) ;
//  - `intensite` : 0..1 le plus souvent (mélange avec l'original) ;
//  - `rayon`, `taille`, `niveaux`, `seuil`, `graine` : entiers explicites.
// Les alias anglais courants (amount, radius, levels, threshold, seed) sont
// aussi acceptés pour faciliter l'import de recettes tierces.

function copie(data, largeur, hauteur) {
  return new Uint8ClampedArray(data.subarray ? data.subarray(0, largeur * hauteur * 4) : data.slice(0, largeur * hauteur * 4));
}

/** Applique fn(r,g,b,a,x,y) → [r,g,b] ou [r,g,b,a] à chaque pixel. */
function parPixel(data, largeur, hauteur, fn) {
  const sortie = copie(data, largeur, hauteur);
  for (let y = 0; y < hauteur; y++) {
    for (let x = 0; x < largeur; x++) {
      const i = (y * largeur + x) * 4;
      const [r, g, b, a] = fn(data[i], data[i + 1], data[i + 2], data[i + 3], x, y);
      sortie[i] = r; sortie[i + 1] = g; sortie[i + 2] = b;
      if (a !== undefined) sortie[i + 3] = a;
    }
  }
  return sortie;
}

/** Convolution 3×3 (ou n×n impair) sur R,V,B ; bords répliqués, alpha intact. */
function convolution(data, largeur, hauteur, noyau, diviseur = 1, decalage = 0, luminanceSeule = false) {
  const cote = Math.round(Math.sqrt(noyau.length));
  const demi = Math.floor(cote / 2);
  const sortie = copie(data, largeur, hauteur);
  const lire = (x, y, c) => {
    const cx = borner(x, 0, largeur - 1), cy = borner(y, 0, hauteur - 1);
    const i = (cy * largeur + cx) * 4;
    return luminanceSeule ? luminance(data[i], data[i + 1], data[i + 2]) : data[i + c];
  };
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) {
    const i = (y * largeur + x) * 4;
    for (let c = 0; c < 3; c++) {
      if (luminanceSeule && c > 0) { sortie[i + c] = sortie[i]; continue; }
      let somme = 0;
      for (let ky = -demi; ky <= demi; ky++) for (let kx = -demi; kx <= demi; kx++) {
        somme += noyau[(ky + demi) * cote + (kx + demi)] * lire(x + kx, y + ky, c);
      }
      sortie[i + c] = somme / diviseur + decalage;
    }
  }
  return sortie;
}

/** Flou boîte séparable à fenêtre glissante (O(largeur×hauteur), rayon libre). */
function flouBoite(data, largeur, hauteur, rayon) {
  rayon = Math.max(0, Math.round(rayon));
  if (rayon === 0) return copie(data, largeur, hauteur);
  const passe = (src, horizontal) => {
    const dst = new Uint8ClampedArray(src.length);
    const longueur = horizontal ? largeur : hauteur;
    const lignes = horizontal ? hauteur : largeur;
    const pas = horizontal ? 4 : largeur * 4;
    const pasLigne = horizontal ? largeur * 4 : 4;
    for (let ligne = 0; ligne < lignes; ligne++) {
      for (let c = 0; c < 4; c++) {
        let somme = 0;
        const idx = (pos) => ligne * pasLigne + borner(pos, 0, longueur - 1) * pas + c;
        for (let k = -rayon; k <= rayon; k++) somme += src[idx(k)];
        for (let pos = 0; pos < longueur; pos++) {
          dst[ligne * pasLigne + pos * pas + c] = somme / (2 * rayon + 1);
          somme += src[idx(pos + rayon + 1)] - src[idx(pos - rayon)];
        }
      }
    }
    return dst;
  };
  return passe(passe(copie(data, largeur, hauteur), true), false);
}

function matriceBayer(taille) {
  if (taille === 2) return [[0, 2], [3, 1]];
  const petite = matriceBayer(taille / 2);
  const n = taille / 2, sortie = [];
  for (let y = 0; y < taille; y++) {
    sortie.push([]);
    for (let x = 0; x < taille; x++) {
      const base = petite[y % n][x % n] * 4;
      sortie[y].push(base + (y < n ? (x < n ? 0 : 2) : (x < n ? 3 : 1)));
    }
  }
  return sortie;
}

const melanger = (a, b, t) => a + (b - a) * borner(t, 0, 1);

const PRIMITIVES = {
  "identite": (d, w, h) => copie(d, w, h),

  "luminosite": (d, w, h, p) => {
    const v = param(p, ["valeur", "amount"], 0);
    return parPixel(d, w, h, (r, g, b) => [r + v, g + v, b + v]);
  },
  "contraste": (d, w, h, p) => {
    const v = param(p, ["valeur", "amount"], 0); // -100..100
    const f = p?.facteur !== undefined ? nombre(p.facteur, 1) : Math.max(0, 1 + v / 100);
    return parPixel(d, w, h, (r, g, b) => [
      (r - 128) * f + 128, (g - 128) * f + 128, (b - 128) * f + 128]);
  },
  "exposition": (d, w, h, p) => {
    const f = 2 ** param(p, ["valeur", "ev", "amount"], 0);
    return parPixel(d, w, h, (r, g, b) => [r * f, g * f, b * f]);
  },
  "gamma": (d, w, h, p) => {
    const gamma = Math.max(0.01, param(p, ["valeur", "gamma", "amount"], 1));
    const lut = Array.from({ length: 256 }, (_, i) => 255 * (i / 255) ** gamma);
    return parPixel(d, w, h, (r, g, b) => [lut[r], lut[g], lut[b]]);
  },
  "niveaux": (d, w, h, p) => {
    const eMin = param(p, ["entreeMin", "min"], 0), eMax = param(p, ["entreeMax", "max"], 255);
    const sMin = param(p, ["sortieMin"], 0), sMax = param(p, ["sortieMax"], 255);
    const gamma = Math.max(0.01, param(p, ["gamma"], 1));
    const lut = Array.from({ length: 256 }, (_, i) => {
      const t = borner((i - eMin) / Math.max(1, eMax - eMin), 0, 1) ** gamma;
      return sMin + t * (sMax - sMin);
    });
    return parPixel(d, w, h, (r, g, b) => [lut[r], lut[g], lut[b]]);
  },
  "courbe": (d, w, h, p) => {
    const lut = creerLUTCourbe(p?.points ?? [[0, 0], [255, 255]]);
    return parPixel(d, w, h, (r, g, b) => [lut[r], lut[g], lut[b]]);
  },
  "noir-blanc": (d, w, h, p) => {
    const intensite = param(p, ["intensite", "amount"], 1);
    const mode = p?.mode ?? "luminance";
    return parPixel(d, w, h, (r, g, b) => {
      const gris = mode === "moyenne" ? (r + g + b) / 3
        : mode === "clairte" ? (Math.max(r, g, b) + Math.min(r, g, b)) / 2
        : mode === "max" ? Math.max(r, g, b) : luminance(r, g, b);
      return [melanger(r, gris, intensite), melanger(g, gris, intensite), melanger(b, gris, intensite)];
    });
  },
  "sepia": (d, w, h, p) => {
    const t = param(p, ["intensite", "amount"], 1);
    return parPixel(d, w, h, (r, g, b) => [
      melanger(r, 0.393 * r + 0.769 * g + 0.189 * b, t),
      melanger(g, 0.349 * r + 0.686 * g + 0.168 * b, t),
      melanger(b, 0.272 * r + 0.534 * g + 0.131 * b, t)]);
  },
  "inversion": (d, w, h, p) => parPixel(d, w, h, (r, g, b, a) =>
    [255 - r, 255 - g, 255 - b, p?.alpha ? 255 - a : a]),
  "posterisation": (d, w, h, p) => {
    const niveaux = Math.max(2, Math.round(param(p, ["niveaux", "levels"], 4)));
    const pas = 255 / (niveaux - 1);
    const q = (v) => Math.round(Math.round(v / pas) * pas);
    return parPixel(d, w, h, (r, g, b) => [q(r), q(g), q(b)]);
  },
  "seuil": (d, w, h, p) => {
    const seuil = param(p, ["seuil", "threshold", "valeur"], 128);
    return parPixel(d, w, h, (r, g, b) => {
      const v = (luminance(r, g, b) >= seuil) !== Boolean(p?.inverse) ? 255 : 0;
      return [v, v, v];
    });
  },
  "dithering-bayer": (d, w, h, p) => {
    const taille = [2, 4, 8].includes(p?.matrice) ? p.matrice : 4;
    const matrice = matriceBayer(taille);
    const niveaux = Math.max(2, Math.round(param(p, ["niveaux", "levels"], 2)));
    const pas = 255 / (niveaux - 1);
    return parPixel(d, w, h, (r, g, b, a, x, y) => {
      const decalage = ((matrice[y % taille][x % taille] + 0.5) / (taille * taille) - 0.5) * pas;
      if (p?.couleur) {
        const q = (v) => Math.round(borner(v + decalage, 0, 255) / pas) * pas;
        return [q(r), q(g), q(b)];
      }
      const v = Math.round(borner(luminance(r, g, b) + decalage, 0, 255) / pas) * pas;
      return [v, v, v];
    });
  },
  "dithering-floyd": (d, w, h, p) => {
    const niveaux = Math.max(2, Math.round(param(p, ["niveaux", "levels"], 2)));
    const pas = 255 / (niveaux - 1);
    const canaux = p?.couleur ? 3 : 1;
    const travail = new Float32Array(w * h * canaux);
    for (let i = 0; i < w * h; i++) {
      if (canaux === 3) { travail[i * 3] = d[i * 4]; travail[i * 3 + 1] = d[i * 4 + 1]; travail[i * 3 + 2] = d[i * 4 + 2]; }
      else travail[i] = luminance(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    }
    const sortie = copie(d, w, h);
    const diffuser = (x, y, c, erreur, poids) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      travail[(y * w + x) * canaux + c] += erreur * poids;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      for (let c = 0; c < canaux; c++) {
        const idx = (y * w + x) * canaux + c;
        const ancien = travail[idx];
        const nouveau = Math.round(borner(ancien, 0, 255) / pas) * pas;
        const erreur = ancien - nouveau;
        diffuser(x + 1, y, c, erreur, 7 / 16);
        diffuser(x - 1, y + 1, c, erreur, 3 / 16);
        diffuser(x, y + 1, c, erreur, 5 / 16);
        diffuser(x + 1, y + 1, c, erreur, 1 / 16);
        const i = (y * w + x) * 4;
        if (canaux === 3) sortie[i + c] = nouveau;
        else { sortie[i] = sortie[i + 1] = sortie[i + 2] = nouveau; }
      }
    }
    return sortie;
  },
  "pixelisation": (d, w, h, p) => {
    const taille = Math.max(1, Math.round(param(p, ["taille", "size", "valeur"], 8)));
    const sortie = copie(d, w, h);
    for (let by = 0; by < h; by += taille) for (let bx = 0; bx < w; bx += taille) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = by; y < Math.min(h, by + taille); y++) for (let x = bx; x < Math.min(w, bx + taille); x++) {
        const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; n++;
      }
      for (let y = by; y < Math.min(h, by + taille); y++) for (let x = bx; x < Math.min(w, bx + taille); x++) {
        const i = (y * w + x) * 4;
        sortie[i] = r / n; sortie[i + 1] = g / n; sortie[i + 2] = b / n; sortie[i + 3] = a / n;
      }
    }
    return sortie;
  },
  "flou-boite": (d, w, h, p) => flouBoite(d, w, h, param(p, ["rayon", "radius", "valeur"], 3)),
  "flou-doux": (d, w, h, p) => { // trois passes ≈ gaussien
    const rayon = Math.max(1, Math.round(param(p, ["rayon", "radius", "valeur"], 2)));
    return flouBoite(flouBoite(flouBoite(d, w, h, rayon), w, h, rayon), w, h, rayon);
  },
  "nettete": (d, w, h, p) => {
    const a = param(p, ["intensite", "amount", "valeur"], 0.8);
    return convolution(d, w, h, [0, -a, 0, -a, 1 + 4 * a, -a, 0, -a, 0]);
  },
  "contours-sobel": (d, w, h, p) => {
    const intensite = param(p, ["intensite", "amount"], 1);
    const lum = (x, y) => {
      const i = (borner(y, 0, h - 1) * w + borner(x, 0, w - 1)) * 4;
      return luminance(d[i], d[i + 1], d[i + 2]);
    };
    return parPixel(d, w, h, (r, g, b, a, x, y) => {
      const gx = -lum(x - 1, y - 1) + lum(x + 1, y - 1)
        - 2 * lum(x - 1, y) + 2 * lum(x + 1, y)
        - lum(x - 1, y + 1) + lum(x + 1, y + 1);
      const gy = -lum(x - 1, y - 1) - 2 * lum(x, y - 1) - lum(x + 1, y - 1)
        + lum(x - 1, y + 1) + 2 * lum(x, y + 1) + lum(x + 1, y + 1);
      const v = borner(Math.hypot(gx, gy) * intensite, 0, 255);
      return p?.inverse ? [255 - v, 255 - v, 255 - v] : [v, v, v];
    });
  },
  "gaufrage": (d, w, h, p) => {
    const a = param(p, ["intensite", "amount"], 1);
    return convolution(d, w, h, [-2 * a, -a, 0, -a, 0, a, 0, a, 2 * a], 1, 128, true);
  },
  "solarisation": (d, w, h, p) => {
    const seuil = param(p, ["seuil", "threshold", "valeur"], 128);
    return parPixel(d, w, h, (r, g, b) => [
      r > seuil ? 255 - r : r, g > seuil ? 255 - g : g, b > seuil ? 255 - b : b]);
  },
  "teinte": (d, w, h, p) => {
    const deg = param(p, ["valeur", "degres", "amount"], 0);
    return parPixel(d, w, h, (r, g, b) => {
      const { h: teinte, s, l } = rgbVersHsl(r, g, b);
      const c = hslVersRgb(teinte + deg, s, l);
      return [c.r, c.g, c.b];
    });
  },
  "saturation": (d, w, h, p) => {
    const v = param(p, ["valeur", "amount"], 0); // -1 = gris, +1 = doublée
    return parPixel(d, w, h, (r, g, b) => {
      const { h: teinte, s, l } = rgbVersHsl(r, g, b);
      const c = hslVersRgb(teinte, borner(s * (1 + v), 0, 1), l);
      return [c.r, c.g, c.b];
    });
  },
  "vibrance": (d, w, h, p) => {
    const v = param(p, ["valeur", "amount"], 0);
    return parPixel(d, w, h, (r, g, b) => {
      const { h: teinte, s, l } = rgbVersHsl(r, g, b);
      const c = hslVersRgb(teinte, borner(s + v * (1 - s) * s * 2, 0, 1), l);
      return [c.r, c.g, c.b];
    });
  },
  "temperature": (d, w, h, p) => {
    const v = borner(param(p, ["valeur", "amount"], 0), -100, 100); // + = chaud
    return parPixel(d, w, h, (r, g, b) => [
      r * (1 + v / 250), g * (1 + v / 900), b * (1 - v / 250)]);
  },
  "balance": (d, w, h, p) => parPixel(d, w, h, (r, g, b) => [
    r + nombre(p?.rouge ?? p?.r, 0), g + nombre(p?.vert ?? p?.g, 0), b + nombre(p?.bleu ?? p?.b, 0)]),
  "canaux": (d, w, h, p) => {
    if (Array.isArray(p?.matrice) && p.matrice.length === 9) {
      const m = p.matrice.map((v) => nombre(v, 0));
      return parPixel(d, w, h, (r, g, b) => [
        m[0] * r + m[1] * g + m[2] * b,
        m[3] * r + m[4] * g + m[5] * b,
        m[6] * r + m[7] * g + m[8] * b]);
    }
    const ordre = String(p?.ordre ?? "rvb").toLowerCase();
    const source = { r: 0, v: 1, g: 1, b: 2 };
    return parPixel(d, w, h, (r, g, b) => {
      const canaux = [r, g, b];
      return [0, 1, 2].map((i) => (ordre[i] in source ? canaux[source[ordre[i]]] : 0));
    });
  },
  "vignette": (d, w, h, p) => {
    const intensite = borner(param(p, ["intensite", "amount"], 0.6), 0, 1);
    const rayon = borner(param(p, ["rayon", "radius"], 0.55), 0, 1); // début de l'assombrissement
    const couleur = hexVersRgb(p?.couleur ?? "#000000") ?? { r: 0, g: 0, b: 0 };
    return parPixel(d, w, h, (r, g, b, a, x, y) => {
      const dx = w > 1 ? (x / (w - 1)) * 2 - 1 : 0;
      const dy = h > 1 ? (y / (h - 1)) * 2 - 1 : 0;
      const dist = Math.hypot(dx, dy) / Math.SQRT2; // 0 centre, 1 coin
      const t = borner((dist - rayon) / Math.max(0.01, 1 - rayon), 0, 1) ** 1.5 * intensite;
      return [melanger(r, couleur.r, t), melanger(g, couleur.g, t), melanger(b, couleur.b, t)];
    });
  },
  "grain": (d, w, h, p) => {
    const intensite = borner(param(p, ["intensite", "amount"], 0.4), 0, 1);
    const alea = aleatoireDeterministe(param(p, ["graine", "seed"], 1));
    const amplitude = intensite * 64;
    return parPixel(d, w, h, (r, g, b) => {
      if (p?.couleur) {
        return [r + (alea() * 2 - 1) * amplitude, g + (alea() * 2 - 1) * amplitude, b + (alea() * 2 - 1) * amplitude];
      }
      const bruit = (alea() * 2 - 1) * amplitude;
      return [r + bruit, g + bruit, b + bruit];
    });
  },
  "duotone": (d, w, h, p) => {
    const sombre = hexVersRgb(p?.sombre ?? "#000000") ?? { r: 0, g: 0, b: 0 };
    const clair = hexVersRgb(p?.clair ?? "#ffffff") ?? { r: 255, g: 255, b: 255 };
    const intensite = param(p, ["intensite", "amount"], 1);
    return parPixel(d, w, h, (r, g, b) => {
      const t = luminance(r, g, b) / 255;
      return [
        melanger(r, melanger(sombre.r, clair.r, t), intensite),
        melanger(g, melanger(sombre.g, clair.g, t), intensite),
        melanger(b, melanger(sombre.b, clair.b, t), intensite)];
    });
  },
  "coloriser": (d, w, h, p) => {
    const cible = hexVersRgb(p?.couleur ?? "#ff8800") ?? { r: 255, g: 136, b: 0 };
    const { h: teinte, s } = rgbVersHsl(cible.r, cible.g, cible.b);
    const intensite = param(p, ["intensite", "amount"], 1);
    return parPixel(d, w, h, (r, g, b) => {
      const { l } = rgbVersHsl(r, g, b);
      const c = hslVersRgb(teinte, s, l);
      return [melanger(r, c.r, intensite), melanger(g, c.g, intensite), melanger(b, c.b, intensite)];
    });
  },
  "fondu-couleur": (d, w, h, p) => {
    const cible = hexVersRgb(p?.couleur ?? "#ffffff") ?? { r: 255, g: 255, b: 255 };
    const t = param(p, ["intensite", "amount"], 0.35);
    return parPixel(d, w, h, (r, g, b) => [
      melanger(r, cible.r, t), melanger(g, cible.g, t), melanger(b, cible.b, t)]);
  },
  "opacite": (d, w, h, p) => {
    const v = borner(param(p, ["valeur", "amount"], 1), 0, 1);
    return parPixel(d, w, h, (r, g, b, a) => [r, g, b, a * v]);
  },
  "fond": (d, w, h, p) => {
    const fond = hexVersRgb(p?.couleur ?? "#ffffff") ?? { r: 255, g: 255, b: 255 };
    return parPixel(d, w, h, (r, g, b, a) => {
      const t = a / 255;
      return [r * t + fond.r * (1 - t), g * t + fond.g * (1 - t), b * t + fond.b * (1 - t), 255];
    });
  },
  "decalage-rgb": (d, w, h, p) => {
    const dx = Math.round(param(p, ["valeur", "amount"], 4));
    const dy = Math.round(param(p, ["vertical"], 0));
    const sortie = copie(d, w, h);
    const lire = (x, y, c) => d[(borner(y, 0, h - 1) * w + borner(x, 0, w - 1)) * 4 + c];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      sortie[i] = lire(x - dx, y - dy, 0);
      sortie[i + 2] = lire(x + dx, y + dy, 2);
    }
    return sortie;
  },
  "onde": (d, w, h, p) => {
    const amplitude = param(p, ["amplitude", "valeur"], 6);
    const periode = Math.max(2, param(p, ["periode"], 32));
    const sortie = copie(d, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = borner(Math.round(x + Math.sin((y / periode) * Math.PI * 2) * amplitude), 0, w - 1);
      const i = (y * w + x) * 4, j = (y * w + sx) * 4;
      sortie[i] = d[j]; sortie[i + 1] = d[j + 1]; sortie[i + 2] = d[j + 2]; sortie[i + 3] = d[j + 3];
    }
    return sortie;
  },
  "miroir-horizontal": (d, w, h) => {
    const sortie = copie(d, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, j = (y * w + (w - 1 - x)) * 4;
      sortie.set(d.subarray(j, j + 4), i);
    }
    return sortie;
  },
  "miroir-vertical": (d, w, h) => {
    const sortie = copie(d, w, h);
    for (let y = 0; y < h; y++) sortie.set(d.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return sortie;
  },
  "rotation-180": (d, w, h) => PRIMITIVES["miroir-vertical"](PRIMITIVES["miroir-horizontal"](d, w, h), w, h),
  "bordure-interieure": (d, w, h, p) => {
    const epaisseur = Math.max(0, Math.round(param(p, ["epaisseur", "valeur"], 8)));
    const couleur = hexVersRgb(p?.couleur ?? "#000000") ?? { r: 0, g: 0, b: 0 };
    const t = param(p, ["intensite"], 1);
    return parPixel(d, w, h, (r, g, b, a, x, y) =>
      (x < epaisseur || y < epaisseur || x >= w - epaisseur || y >= h - epaisseur)
        ? [melanger(r, couleur.r, t), melanger(g, couleur.g, t), melanger(b, couleur.b, t), a]
        : [r, g, b, a]);
  },
};

export const FILTRES_PRIMITIFS = Object.keys(PRIMITIVES);

/**
 * Applique un filtre primitif, un preset de FILTRES, un objet
 * {filtre, params} ou un tableau (chaîne) à un tampon RGBA.
 * Ne mute jamais l'entrée ; renvoie un nouveau Uint8ClampedArray.
 * Pour un preset, `params` surcharge les paramètres de sa première étape.
 */
export function appliquerFiltrePixels(data, largeur, hauteur, filtre, params = {}) {
  validerPixels(data, largeur, hauteur);
  if (Array.isArray(filtre)) return appliquerChaineFiltres(data, largeur, hauteur, filtre);
  if (filtre && typeof filtre === "object") {
    return appliquerFiltrePixels(data, largeur, hauteur, filtre.filtre ?? filtre.id, filtre.params ?? params);
  }
  const nom = String(filtre ?? "identite");
  if (PRIMITIVES[nom]) return PRIMITIVES[nom](data, largeur, hauteur, params ?? {});
  const presetTrouve = FILTRES.find((f) => f.id === nom);
  if (presetTrouve) {
    const chaine = presetTrouve.chaine.map((etape, i) => ({
      filtre: etape.filtre,
      params: i === 0 ? { ...etape.params, ...(params ?? {}) } : { ...etape.params },
    }));
    return appliquerChaineFiltres(data, largeur, hauteur, chaine);
  }
  throw new RangeError(`Filtre inconnu : ${nom}`);
}

/** Enchaîne primitives et presets : [{filtre, params} | "id" | {preset, params}]. */
export function appliquerChaineFiltres(data, largeur, hauteur, chaine = []) {
  validerPixels(data, largeur, hauteur);
  let courant = copie(data, largeur, hauteur);
  for (const etape of chaine) {
    if (typeof etape === "string") courant = appliquerFiltrePixels(courant, largeur, hauteur, etape);
    else if (etape?.preset) courant = appliquerFiltrePixels(courant, largeur, hauteur, etape.preset, etape.params ?? {});
    else courant = appliquerFiltrePixels(courant, largeur, hauteur, etape?.filtre ?? etape?.id, etape?.params ?? {});
  }
  return courant;
}

/** Développe une chaîne (presets inclus) en étapes primitives validées. */
export function normaliserChaine(chaine = []) {
  const etapes = [];
  for (const etape of chaine) {
    const id = typeof etape === "string" ? etape : (etape?.preset ?? etape?.filtre ?? etape?.id);
    const params = (typeof etape === "object" && etape?.params) || {};
    if (PRIMITIVES[id]) { etapes.push({ filtre: id, params: { ...params } }); continue; }
    const presetTrouve = FILTRES.find((f) => f.id === id);
    if (!presetTrouve) throw new RangeError(`Filtre inconnu dans la chaîne : ${id}`);
    presetTrouve.chaine.forEach((sous, i) => {
      etapes.push({ filtre: sous.filtre, params: i === 0 ? { ...sous.params, ...params } : { ...sous.params } });
    });
  }
  return etapes;
}

/** Sérialise une chaîne de filtres en JSON partageable (presets développés). */
export function serialiserChaine(chaine, { nom = "Chaîne de filtres" } = {}) {
  return JSON.stringify({
    format: "pwavron-chaine-filtres", version: 1, nom,
    etapes: normaliserChaine(chaine),
  }, null, 2);
}

/** Relit un JSON produit par serialiserChaine (ou un tableau d'étapes brut). */
export function deserialiserChaine(source) {
  const objet = typeof source === "string" ? JSON.parse(source) : source;
  const etapes = Array.isArray(objet) ? objet : objet?.etapes;
  if (!Array.isArray(etapes)) throw new TypeError("Chaîne de filtres illisible : étapes manquantes");
  return normaliserChaine(etapes);
}

/** Encode une chaîne en texte court partageable (base64url du JSON). */
export function encoderChainePartage(chaine, options) {
  return octetsVersBase64Url(new TextEncoder().encode(serialiserChaine(chaine, options)));
}

/** Décode un texte produit par encoderChainePartage. */
export function decoderChainePartage(texte) {
  return deserialiserChaine(new TextDecoder().decode(base64VersOctets(texte)));
}

// ---------------------------------------------------------------- courbes et LUT

/**
 * Table 1D de 256 valeurs depuis des points de contrôle [[x,y], …]
 * (0..255), interpolation linéaire, extrémités prolongées à plat.
 */
export function creerLUTCourbe(points = [[0, 0], [255, 255]]) {
  const tries = [...points]
    .map(([x, y]) => [borner(nombre(x, 0), 0, 255), borner(nombre(y, 0), 0, 255)])
    .sort((a, b) => a[0] - b[0]);
  if (!tries.length) throw new TypeError("Courbe sans point de contrôle");
  const lut = new Uint8ClampedArray(256);
  for (let x = 0; x < 256; x++) {
    if (x <= tries[0][0]) { lut[x] = tries[0][1]; continue; }
    if (x >= tries.at(-1)[0]) { lut[x] = tries.at(-1)[1]; continue; }
    for (let i = 1; i < tries.length; i++) {
      if (x <= tries[i][0]) {
        const [x0, y0] = tries[i - 1], [x1, y1] = tries[i];
        lut[x] = y0 + ((x - x0) / Math.max(1, x1 - x0)) * (y1 - y0);
        break;
      }
    }
  }
  return lut;
}

/** Applique une LUT 1D (256 valeurs, ou {rouge, vert, bleu}) aux canaux. */
export function appliquerLUT1D(data, largeur, hauteur, lut) {
  validerPixels(data, largeur, hauteur);
  const parCanal = Array.isArray(lut) || lut instanceof Uint8ClampedArray
    ? [lut, lut, lut] : [lut.rouge ?? lut.r, lut.vert ?? lut.g, lut.bleu ?? lut.b];
  return parPixel(data, largeur, hauteur, (r, g, b) => [
    parCanal[0][r], parCanal[1][g], parCanal[2][b]]);
}

/**
 * Analyse un fichier LUT .cube (format Adobe/Iridas) : TITLE,
 * LUT_3D_SIZE, DOMAIN_MIN/MAX et les triplets flottants.
 * Renvoie {titre, taille, domaineMin, domaineMax, donnees: Float32Array}.
 */
export function analyserCube(texte) {
  let titre = "", taille = 0;
  let domaineMin = [0, 0, 0], domaineMax = [1, 1, 1];
  const valeurs = [];
  for (const ligneBrute of String(texte).split(/\r?\n/)) {
    const ligne = ligneBrute.trim();
    if (!ligne || ligne.startsWith("#")) continue;
    const mots = ligne.split(/\s+/);
    const cle = mots[0].toUpperCase();
    if (cle === "TITLE") titre = ligne.slice(5).trim().replace(/^"|"$/g, "");
    else if (cle === "LUT_3D_SIZE") taille = parseInt(mots[1], 10);
    else if (cle === "DOMAIN_MIN") domaineMin = mots.slice(1, 4).map(Number);
    else if (cle === "DOMAIN_MAX") domaineMax = mots.slice(1, 4).map(Number);
    else if (cle === "LUT_1D_SIZE") throw new RangeError("LUT 1D .cube non prise en charge (3D seulement)");
    else if (/^-?[\d.]/.test(mots[0])) {
      const triplet = mots.slice(0, 3).map(Number);
      if (triplet.length === 3 && triplet.every(Number.isFinite)) valeurs.push(...triplet);
    }
  }
  if (!taille || taille < 2) throw new RangeError("LUT .cube sans LUT_3D_SIZE valide");
  const attendu = taille ** 3 * 3;
  if (valeurs.length < attendu) {
    throw new RangeError(`LUT .cube incomplète : ${valeurs.length / 3} entrées pour ${taille}³ attendues`);
  }
  return { titre, taille, domaineMin, domaineMax, donnees: Float32Array.from(valeurs.slice(0, attendu)) };
}
export const parseCube = analyserCube;

/** Applique une LUT 3D (objet d'analyserCube) en interpolation trilinéaire. */
export function appliquerLUT3D(data, largeur, hauteur, lut, { intensite = 1 } = {}) {
  validerPixels(data, largeur, hauteur);
  const { taille, donnees, domaineMin = [0, 0, 0], domaineMax = [1, 1, 1] } = lut;
  const echantillon = (ir, ig, ib, c) =>
    donnees[((ib * taille + ig) * taille + ir) * 3 + c];
  return parPixel(data, largeur, hauteur, (r, g, b) => {
    const entree = [r, g, b].map((v, c) =>
      borner((v / 255 - domaineMin[c]) / Math.max(1e-9, domaineMax[c] - domaineMin[c]), 0, 1) * (taille - 1));
    const base = entree.map((v) => Math.min(taille - 2, Math.floor(v)));
    const frac = entree.map((v, c) => v - base[c]);
    const sortie = [0, 1, 2].map((c) => {
      let somme = 0;
      for (let db = 0; db <= 1; db++) for (let dg = 0; dg <= 1; dg++) for (let dr = 0; dr <= 1; dr++) {
        const poids = (dr ? frac[0] : 1 - frac[0]) * (dg ? frac[1] : 1 - frac[1]) * (db ? frac[2] : 1 - frac[2]);
        somme += poids * echantillon(base[0] + dr, base[1] + dg, base[2] + db, c);
      }
      return somme * 255;
    });
    return [
      melanger(r, sortie[0], intensite),
      melanger(g, sortie[1], intensite),
      melanger(b, sortie[2], intensite)];
  });
}

// ---------------------------------------------------------------- géométrie pure

/** Recadre un rectangle (borné à l'image). Renvoie {data, largeur, hauteur}. */
export function recadrerPixels(data, largeur, hauteur, { x = 0, y = 0, largeur: lw, hauteur: lh } = {}) {
  validerPixels(data, largeur, hauteur);
  const x0 = borner(Math.round(x), 0, largeur - 1), y0 = borner(Math.round(y), 0, hauteur - 1);
  const w = borner(Math.round(lw ?? largeur - x0), 1, largeur - x0);
  const h = borner(Math.round(lh ?? hauteur - y0), 1, hauteur - y0);
  const sortie = new Uint8ClampedArray(w * h * 4);
  for (let ligne = 0; ligne < h; ligne++) {
    const debut = ((y0 + ligne) * largeur + x0) * 4;
    sortie.set(data.subarray(debut, debut + w * 4), ligne * w * 4);
  }
  return { data: sortie, largeur: w, hauteur: h };
}

/**
 * Redimensionne en plus-proche-voisin ("proche", pixel art) ou bilinéaire
 * ("lineaire", défaut). Renvoie {data, largeur, hauteur}.
 */
export function redimensionnerPixels(data, largeur, hauteur, nouvelleLargeur, nouvelleHauteur, { methode = "lineaire" } = {}) {
  validerPixels(data, largeur, hauteur);
  const w = Math.max(1, Math.round(nouvelleLargeur)), h = Math.max(1, Math.round(nouvelleHauteur));
  const sortie = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (methode === "proche") {
      const sx = Math.min(largeur - 1, Math.floor(((x + 0.5) / w) * largeur));
      const sy = Math.min(hauteur - 1, Math.floor(((y + 0.5) / h) * hauteur));
      sortie.set(data.subarray((sy * largeur + sx) * 4, (sy * largeur + sx) * 4 + 4), i);
    } else {
      const gx = borner(((x + 0.5) / w) * largeur - 0.5, 0, largeur - 1);
      const gy = borner(((y + 0.5) / h) * hauteur - 0.5, 0, hauteur - 1);
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const x1 = Math.min(largeur - 1, x0 + 1), y1 = Math.min(hauteur - 1, y0 + 1);
      const fx = gx - x0, fy = gy - y0;
      for (let c = 0; c < 4; c++) {
        const haut = data[(y0 * largeur + x0) * 4 + c] * (1 - fx) + data[(y0 * largeur + x1) * 4 + c] * fx;
        const bas = data[(y1 * largeur + x0) * 4 + c] * (1 - fx) + data[(y1 * largeur + x1) * 4 + c] * fx;
        sortie[i + c] = haut * (1 - fy) + bas * fy;
      }
    }
  }
  return { data: sortie, largeur: w, hauteur: h };
}

/** Pivote de 90, 180 ou 270 degrés (sens horaire). Renvoie {data, largeur, hauteur}. */
export function pivoterPixels(data, largeur, hauteur, degres = 90) {
  validerPixels(data, largeur, hauteur);
  const angle = ((Math.round(degres / 90) % 4) + 4) % 4;
  if (angle === 0) return { data: copie(data, largeur, hauteur), largeur, hauteur };
  if (angle === 2) return { data: PRIMITIVES["rotation-180"](data, largeur, hauteur), largeur, hauteur };
  const w = hauteur, h = largeur;
  const sortie = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) {
    const [dx, dy] = angle === 1 ? [hauteur - 1 - y, x] : [y, largeur - 1 - x];
    sortie.set(data.subarray((y * largeur + x) * 4, (y * largeur + x) * 4 + 4), (dy * w + dx) * 4);
  }
  return { data: sortie, largeur: w, hauteur: h };
}

/** Compare deux tampons de même taille : différences, RMSE, PSNR (dB). */
export function comparerPixels(a, b, largeur, hauteur, { tolerance = 0 } = {}) {
  validerPixels(a, largeur, hauteur);
  validerPixels(b, largeur, hauteur);
  const n = largeur * hauteur;
  let differents = 0, sommeCarres = 0, sommeAbs = 0, maxDiff = 0;
  for (let i = 0; i < n; i++) {
    let pixelDiff = false;
    for (let c = 0; c < 4; c++) {
      const diff = Math.abs(a[i * 4 + c] - b[i * 4 + c]);
      if (diff > tolerance) pixelDiff = true;
      if (c < 3) { sommeCarres += diff * diff; sommeAbs += diff; }
      if (diff > maxDiff) maxDiff = diff;
    }
    if (pixelDiff) differents++;
  }
  const mse = sommeCarres / (n * 3);
  return {
    identiques: differents === 0,
    pixelsDifferents: differents,
    proportionDifferente: differents / n,
    erreurMoyenne: sommeAbs / (n * 3),
    rmse: Math.sqrt(mse),
    psnr: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse),
    differenceMax: maxDiff,
  };
}

/**
 * Coordonnées d'un découpage en grille (tranches égales, reste réparti sur
 * les dernières cellules, marge optionnelle entre cellules).
 */
export function decouperGrille(largeur, hauteur, colonnes, lignes, { marge = 0 } = {}) {
  colonnes = Math.max(1, Math.floor(colonnes)); lignes = Math.max(1, Math.floor(lignes));
  const cellules = [];
  const bornes = (total, parts) => Array.from({ length: parts + 1 }, (_, i) => Math.round((i * total) / parts));
  const bx = bornes(largeur, colonnes), by = bornes(hauteur, lignes);
  for (let ligne = 0; ligne < lignes; ligne++) for (let colonne = 0; colonne < colonnes; colonne++) {
    const x = bx[colonne] + (colonne > 0 ? marge : 0);
    const y = by[ligne] + (ligne > 0 ? marge : 0);
    cellules.push({
      index: ligne * colonnes + colonne, colonne, ligne, x, y,
      largeur: Math.max(0, bx[colonne + 1] - x - (colonne < colonnes - 1 ? marge : 0)),
      hauteur: Math.max(0, by[ligne + 1] - y - (ligne < lignes - 1 ? marge : 0)),
    });
  }
  return cellules;
}

/**
 * Disposition de collage pour `nombre` images dans un cadre : grille la
 * plus carrée possible (ou colonnes imposées), marge entre cellules.
 * Renvoie [{index, x, y, largeur, hauteur, colonne, ligne}].
 */
export function dispositionCollage(nombre, largeur, hauteur, { colonnes = null, marge = 8 } = {}) {
  nombre = Math.max(0, Math.floor(nombre));
  if (!nombre) return [];
  const cols = colonnes ? Math.max(1, Math.floor(colonnes))
    : Math.max(1, Math.round(Math.sqrt(nombre * (largeur / Math.max(1, hauteur)))));
  const lignes = Math.ceil(nombre / cols);
  return decouperGrille(largeur, hauteur, cols, lignes, { marge: Math.floor(marge / 2) })
    .slice(0, nombre);
}
export const collageLayout = dispositionCollage;

/**
 * Photomosaïque : pour chaque cellule d'une grille sur l'image, choisit la
 * tuile dont la couleur moyenne est la plus proche (distance euclidienne
 * pondérée). Tuiles : [{id, couleurMoyenne:{r,g,b}|hex} ou {id, data,
 * largeur, hauteur}]. Renvoie les placements avec la distance obtenue.
 */
export function choisirTuilesPhotomosaique(data, largeur, hauteur, tuiles, { colonnes = 16, lignes = null } = {}) {
  validerPixels(data, largeur, hauteur);
  if (!tuiles?.length) throw new TypeError("Photomosaïque sans tuile candidate");
  const cols = Math.max(1, Math.floor(colonnes));
  const rows = lignes ? Math.max(1, Math.floor(lignes))
    : Math.max(1, Math.round(cols * (hauteur / largeur)));
  const preparees = tuiles.map((tuile, index) => {
    const couleur = tuile.couleurMoyenne
      ? hexVersRgb(tuile.couleurMoyenne)
      : couleurMoyenne(tuile.data, tuile.largeur, tuile.hauteur);
    return { id: tuile.id ?? index, couleur };
  });
  return decouperGrille(largeur, hauteur, cols, rows).map((cellule) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = cellule.y; y < cellule.y + cellule.hauteur; y++) {
      for (let x = cellule.x; x < cellule.x + cellule.largeur; x++) {
        const i = (y * largeur + x) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
    }
    const cible = n ? { r: r / n, g: g / n, b: b / n } : { r: 0, g: 0, b: 0 };
    let meilleure = null, meilleureDistance = Infinity;
    for (const tuile of preparees) {
      const distance = 0.3 * (cible.r - tuile.couleur.r) ** 2
        + 0.59 * (cible.g - tuile.couleur.g) ** 2
        + 0.11 * (cible.b - tuile.couleur.b) ** 2;
      if (distance < meilleureDistance) { meilleureDistance = distance; meilleure = tuile; }
    }
    return {
      ...cellule,
      tuileId: meilleure.id,
      couleurCible: { r: Math.round(cible.r), g: Math.round(cible.g), b: Math.round(cible.b) },
      distance: Math.sqrt(meilleureDistance),
    };
  });
}

/**
 * Positions d'un filigrane : motif répété en grille (avec décalage une
 * ligne sur deux si `quinconce`), ou ancrages simples (centre, coins).
 * Le rendu du texte/motif reste au Canvas ; ici, que des coordonnées.
 */
export function positionsFiligrane(largeur, hauteur, {
  motifLargeur = 200, motifHauteur = 60, espacementX = 80, espacementY = 80,
  mode = "repete", angle = 0, quinconce = true, marge = 16,
} = {}) {
  if (mode === "centre") {
    return [{ x: (largeur - motifLargeur) / 2, y: (hauteur - motifHauteur) / 2, angle }];
  }
  if (mode === "coins") {
    return [
      { x: marge, y: marge, angle },
      { x: largeur - motifLargeur - marge, y: marge, angle },
      { x: marge, y: hauteur - motifHauteur - marge, angle },
      { x: largeur - motifLargeur - marge, y: hauteur - motifHauteur - marge, angle },
    ];
  }
  const positions = [];
  const pasX = motifLargeur + espacementX, pasY = motifHauteur + espacementY;
  let ligne = 0;
  for (let y = -motifHauteur; y < hauteur; y += pasY, ligne++) {
    const decalage = quinconce && ligne % 2 ? pasX / 2 : 0;
    for (let x = -motifLargeur - decalage; x < largeur; x += pasX) {
      positions.push({ x: Math.round(x + decalage), y: Math.round(y), angle });
    }
  }
  return positions;
}

/**
 * Applique un motif RGBA répété (filigrane image) avec opacité, sans
 * rotation (la rotation du texte se fait au rendu Canvas).
 */
export function appliquerMotifRepete(data, largeur, hauteur, motif, motifLargeur, motifHauteur, options = {}) {
  validerPixels(data, largeur, hauteur);
  validerPixels(motif, motifLargeur, motifHauteur);
  const opacite = borner(options.opacite ?? 0.35, 0, 1);
  const sortie = copie(data, largeur, hauteur);
  const positions = positionsFiligrane(largeur, hauteur, {
    motifLargeur, motifHauteur, ...options,
  });
  for (const pos of positions) {
    for (let my = 0; my < motifHauteur; my++) for (let mx = 0; mx < motifLargeur; mx++) {
      const x = pos.x + mx, y = pos.y + my;
      if (x < 0 || y < 0 || x >= largeur || y >= hauteur) continue;
      const i = (y * largeur + x) * 4, j = (my * motifLargeur + mx) * 4;
      const t = (motif[j + 3] / 255) * opacite;
      sortie[i] = melanger(sortie[i], motif[j], t);
      sortie[i + 1] = melanger(sortie[i + 1], motif[j + 1], t);
      sortie[i + 2] = melanger(sortie[i + 2], motif[j + 2], t);
    }
  }
  return sortie;
}

// ---------------------------------------------------------------- formats et métadonnées

const enOctets = (entree) => entree instanceof Uint8Array ? entree : new Uint8Array(entree);
const texteAscii = (octets, debut, longueur) =>
  String.fromCharCode(...octets.subarray(debut, debut + longueur));
const u16be = (o, p) => (o[p] << 8) | o[p + 1];
const u32be = (o, p) => ((o[p] << 24) | (o[p + 1] << 16) | (o[p + 2] << 8) | o[p + 3]) >>> 0;
const u16le = (o, p) => o[p] | (o[p + 1] << 8);
const u24le = (o, p) => o[p] | (o[p + 1] << 8) | (o[p + 2] << 16);
const u32le = (o, p) => (o[p] | (o[p + 1] << 8) | (o[p + 2] << 16) | (o[p + 3] << 24)) >>> 0;

/** Détecte le format d'après la signature : jpeg, png, gif, webp, bmp, avif ou null. */
export function detecterFormat(entree) {
  const o = enOctets(entree);
  if (o.length >= 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return "jpeg";
  if (o.length >= 8 && o[0] === 0x89 && texteAscii(o, 1, 3) === "PNG") return "png";
  if (o.length >= 6 && ["GIF87a", "GIF89a"].includes(texteAscii(o, 0, 6))) return "gif";
  if (o.length >= 12 && texteAscii(o, 0, 4) === "RIFF" && texteAscii(o, 8, 4) === "WEBP") return "webp";
  if (o.length >= 2 && texteAscii(o, 0, 2) === "BM") return "bmp";
  if (o.length >= 12 && texteAscii(o, 4, 4) === "ftyp" && /avif|avis/.test(texteAscii(o, 8, 4))) return "avif";
  return null;
}

/**
 * Retire les métadonnées (EXIF, XMP, commentaires, texte) d'un JPEG, PNG ou
 * WebP en travaillant au niveau des segments/chunks : les données d'image
 * ne sont pas ré-encodées, donc aucune perte de qualité. Les autres formats
 * sont renvoyés inchangés avec un avertissement honnête.
 * Renvoie {octets, format, supprimes: [noms], avertissement?}.
 */
export function nettoyerMetadonnees(entree) {
  const o = enOctets(entree);
  const format = detecterFormat(o);
  const supprimes = [];
  const morceaux = [];
  const pousser = (debut, fin) => morceaux.push(o.subarray(debut, fin));
  const assembler = () => {
    const total = morceaux.reduce((s, m) => s + m.length, 0);
    const sortie = new Uint8Array(total);
    let pos = 0;
    for (const m of morceaux) { sortie.set(m, pos); pos += m.length; }
    return sortie;
  };

  if (format === "jpeg") {
    pousser(0, 2); // SOI
    let pos = 2;
    while (pos + 4 <= o.length) {
      if (o[pos] !== 0xff) break;
      const marqueur = o[pos + 1];
      if (marqueur === 0xda) { pousser(pos, o.length); pos = o.length; break; } // SOS : le reste est l'image
      if (marqueur === 0xd9) { pousser(pos, pos + 2); pos += 2; break; }
      const longueur = u16be(o, pos + 2);
      if (longueur < 2 || pos + 2 + longueur > o.length) break;
      const entete = texteAscii(o, pos + 4, Math.min(29, longueur - 2));
      const aSupprimer =
        (marqueur === 0xe1 && (entete.startsWith("Exif") || entete.startsWith("http://ns.adobe.com/xap/1.0/"))) ||
        marqueur === 0xed || // APP13 (Photoshop/IPTC)
        marqueur === 0xfe;   // COM (commentaire)
      if (aSupprimer) {
        supprimes.push(marqueur === 0xe1 ? (entete.startsWith("Exif") ? "EXIF" : "XMP")
          : marqueur === 0xed ? "APP13/IPTC" : "Commentaire");
      } else pousser(pos, pos + 2 + longueur);
      pos += 2 + longueur;
    }
    if (pos < o.length && morceaux.length) pousser(pos, o.length);
    return { octets: assembler(), format, supprimes };
  }

  if (format === "png") {
    pousser(0, 8);
    let pos = 8;
    const aSupprimer = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);
    while (pos + 12 <= o.length) {
      const longueur = u32be(o, pos);
      const type = texteAscii(o, pos + 4, 4);
      const fin = pos + 12 + longueur;
      if (fin > o.length) break;
      if (aSupprimer.has(type)) supprimes.push(type === "eXIf" ? "EXIF" : type);
      else pousser(pos, fin);
      pos = fin;
      if (type === "IEND") break;
    }
    return { octets: assembler(), format, supprimes };
  }

  if (format === "webp") {
    // On reconstruit le RIFF sans les chunks EXIF / XMP, en corrigeant la
    // taille totale et les drapeaux VP8X correspondants.
    const chunks = [];
    let pos = 12;
    while (pos + 8 <= o.length) {
      const type = texteAscii(o, pos, 4);
      const longueur = u32le(o, pos + 4);
      const fin = Math.min(o.length, pos + 8 + longueur + (longueur % 2));
      if (type === "EXIF" || type === "XMP ") supprimes.push(type.trim());
      else chunks.push({ type, debut: pos, fin });
      pos = fin;
      if (longueur > o.length) break;
    }
    const corps = chunks.reduce((s, c) => s + (c.fin - c.debut), 0);
    const sortie = new Uint8Array(12 + corps);
    sortie.set(o.subarray(0, 12));
    const vue = new DataView(sortie.buffer);
    vue.setUint32(4, 4 + corps, true); // taille RIFF = "WEBP" + chunks
    let curseur = 12;
    for (const chunk of chunks) {
      sortie.set(o.subarray(chunk.debut, chunk.fin), curseur);
      if (chunk.type === "VP8X" && chunk.fin - chunk.debut >= 18) {
        // drapeaux : bit 3 = EXIF, bit 2 = XMP (dans l'octet de drapeaux)
        sortie[curseur + 8] &= ~(0x08 | 0x04);
      }
      curseur += chunk.fin - chunk.debut;
    }
    return { octets: sortie, format, supprimes };
  }

  return {
    octets: new Uint8Array(o), format, supprimes,
    avertissement: format
      ? `Nettoyage non implémenté pour ${format} : fichier inchangé.`
      : "Format non reconnu : fichier inchangé.",
  };
}

/** Version courte : renvoie seulement les octets nettoyés. */
export function supprimerExif(entree) { return nettoyerMetadonnees(entree).octets; }
export const supprimerMetadonnees = supprimerExif;

// ---------------------------------------------------------------- GIF / APNG / WebP animé

/**
 * Analyse un GIF sans décoder les pixels : dimensions, nombre d'images,
 * délais (ms), dispositions, transparence, répétitions (NETSCAPE2.0,
 * 0 = boucle infinie, null si absent).
 */
export function analyserGif(entree) {
  const o = enOctets(entree);
  if (detecterFormat(o) !== "gif") throw new TypeError("Ce fichier n'est pas un GIF");
  const largeur = u16le(o, 6), hauteur = u16le(o, 8);
  const drapeaux = o[10];
  let pos = 13;
  if (drapeaux & 0x80) pos += 3 * 2 ** ((drapeaux & 0x07) + 1); // table globale
  const images = [];
  let repetitions = null;
  let controle = null; // dernier Graphic Control Extension
  const sauterSousBlocs = (p) => {
    while (p < o.length && o[p] !== 0) p += 1 + o[p];
    return p + 1;
  };
  while (pos < o.length) {
    const marqueur = o[pos];
    if (marqueur === 0x3b) break; // fin
    if (marqueur === 0x21) { // extension
      const etiquette = o[pos + 1];
      if (etiquette === 0xf9 && o[pos + 2] === 4) { // Graphic Control
        controle = {
          disposition: (o[pos + 3] >> 2) & 0x07,
          delaiCentiemes: u16le(o, pos + 4),
          transparence: (o[pos + 3] & 1) ? o[pos + 6] : null,
        };
        pos += 8;
      } else if (etiquette === 0xff) { // Application
        const tailleBloc = o[pos + 2];
        const nom = texteAscii(o, pos + 3, tailleBloc);
        const debutSous = pos + 3 + tailleBloc;
        if (nom.startsWith("NETSCAPE") && o[debutSous] === 3 && o[debutSous + 1] === 1) {
          repetitions = u16le(o, debutSous + 2);
        }
        pos = sauterSousBlocs(debutSous);
      } else {
        pos = sauterSousBlocs(pos + 2);
      }
      continue;
    }
    if (marqueur === 0x2c) { // descripteur d'image
      const image = {
        gauche: u16le(o, pos + 1), haut: u16le(o, pos + 3),
        largeur: u16le(o, pos + 5), hauteur: u16le(o, pos + 7),
        delaiCentiemes: controle?.delaiCentiemes ?? 0,
        disposition: controle?.disposition ?? 0,
        transparence: controle?.transparence ?? null,
      };
      image.delaiMs = image.delaiCentiemes * 10;
      images.push(image);
      controle = null;
      const drapeauxImage = o[pos + 9];
      pos += 10;
      if (drapeauxImage & 0x80) pos += 3 * 2 ** ((drapeauxImage & 0x07) + 1);
      pos += 1; // taille minimale de code LZW
      pos = sauterSousBlocs(pos);
      continue;
    }
    break; // octet inconnu : on s'arrête proprement
  }
  return {
    format: "gif", largeur, hauteur,
    nombreImages: images.length, images,
    repetitions,
    dureeMs: images.reduce((s, i) => s + i.delaiMs, 0),
  };
}
export const parseGif = analyserGif;

/** Liste les chunks d'un PNG/APNG : [{type, longueur, decalage}]. */
export function analyserChunksPng(entree) {
  const o = enOctets(entree);
  if (detecterFormat(o) !== "png") throw new TypeError("Ce fichier n'est pas un PNG");
  const chunks = [];
  let pos = 8;
  while (pos + 12 <= o.length) {
    const longueur = u32be(o, pos);
    const type = texteAscii(o, pos + 4, 4);
    chunks.push({ type, longueur, decalage: pos, donnees: pos + 8 });
    pos += 12 + longueur;
    if (type === "IEND") break;
  }
  return chunks;
}

/**
 * Analyse un APNG (ou PNG fixe) : acTL (nombre d'images, répétitions) et
 * chaque fcTL (dimensions, position, délai, disposition, fusion).
 */
export function analyserAPNG(entree) {
  const o = enOctets(entree);
  const chunks = analyserChunksPng(o);
  let largeur = 0, hauteur = 0, nombreImages = 1, repetitions = 0, anime = false;
  const images = [];
  for (const chunk of chunks) {
    const p = chunk.donnees;
    if (chunk.type === "IHDR") { largeur = u32be(o, p); hauteur = u32be(o, p + 4); }
    else if (chunk.type === "acTL") {
      anime = true;
      nombreImages = u32be(o, p);
      repetitions = u32be(o, p + 4);
    } else if (chunk.type === "fcTL") {
      const delaiNum = u16be(o, p + 20), delaiDen = u16be(o, p + 22) || 100;
      images.push({
        sequence: u32be(o, p),
        largeur: u32be(o, p + 4), hauteur: u32be(o, p + 8),
        x: u32be(o, p + 12), y: u32be(o, p + 16),
        delaiMs: Math.round((delaiNum / delaiDen) * 1000),
        disposition: o[p + 24], fusion: o[p + 25],
      });
    }
  }
  return {
    format: anime ? "apng" : "png", anime, largeur, hauteur,
    nombreImages, repetitions, images,
    dureeMs: images.reduce((s, i) => s + i.delaiMs, 0),
    chunks: chunks.map(({ type, longueur }) => ({ type, longueur })),
  };
}
export const parseAPNG = analyserAPNG;

/** Détecte un WebP animé (VP8X + ANIM/ANMF) et lit ses délais d'images. */
export function analyserWebPAnime(entree) {
  const o = enOctets(entree);
  if (detecterFormat(o) !== "webp") throw new TypeError("Ce fichier n'est pas un WebP");
  let largeur = null, hauteur = null, repetitions = null;
  const images = [];
  let pos = 12;
  while (pos + 8 <= o.length) {
    const type = texteAscii(o, pos, 4);
    const longueur = u32le(o, pos + 4);
    const p = pos + 8;
    if (type === "VP8X" && longueur >= 10) {
      largeur = u24le(o, p + 4) + 1;
      hauteur = u24le(o, p + 7) + 1;
    } else if (type === "ANIM" && longueur >= 6) {
      repetitions = u16le(o, p + 4);
    } else if (type === "ANMF" && longueur >= 16) {
      images.push({
        x: u24le(o, p) * 2, y: u24le(o, p + 3) * 2,
        largeur: u24le(o, p + 6) + 1, hauteur: u24le(o, p + 9) + 1,
        delaiMs: u24le(o, p + 12),
      });
    }
    pos = p + longueur + (longueur % 2);
  }
  return {
    format: "webp", anime: images.length > 0, largeur, hauteur,
    nombreImages: images.length, images, repetitions,
    dureeMs: images.reduce((s, i) => s + i.delaiMs, 0),
  };
}
export const detecterWebPAnime = (entree) => analyserWebPAnime(entree).anime;

// ---- encodage APNG (PNG RGBA, zlib en blocs stockés : aucun codec requis)

const TABLE_CRC = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(octets) {
  let crc = -1;
  for (let i = 0; i < octets.length; i++) crc = (crc >>> 8) ^ TABLE_CRC[(crc ^ octets[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function adler32(octets) {
  let a = 1, b = 0;
  for (let i = 0; i < octets.length; i++) {
    a = (a + octets[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** Flux zlib valide sans compression (blocs stockés DEFLATE). */
function zlibStocke(donnees) {
  const morceaux = [new Uint8Array([0x78, 0x01])];
  let pos = 0;
  do {
    const bloc = donnees.subarray(pos, pos + 65535);
    const dernier = pos + bloc.length >= donnees.length;
    const entete = new Uint8Array(5);
    entete[0] = dernier ? 1 : 0;
    entete[1] = bloc.length & 0xff; entete[2] = bloc.length >> 8;
    const complement = (~bloc.length) & 0xffff;
    entete[3] = complement & 0xff; entete[4] = complement >> 8;
    morceaux.push(entete, bloc);
    pos += bloc.length;
  } while (pos < donnees.length);
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, adler32(donnees));
  morceaux.push(adler);
  const total = morceaux.reduce((s, m) => s + m.length, 0);
  const sortie = new Uint8Array(total);
  let curseur = 0;
  for (const m of morceaux) { sortie.set(m, curseur); curseur += m.length; }
  return sortie;
}

function chunkPng(type, donnees) {
  const sortie = new Uint8Array(12 + donnees.length);
  const vue = new DataView(sortie.buffer);
  vue.setUint32(0, donnees.length);
  sortie.set(new TextEncoder().encode(type), 4);
  sortie.set(donnees, 8);
  vue.setUint32(8 + donnees.length, crc32(sortie.subarray(4, 8 + donnees.length)));
  return sortie;
}

/** Données IDAT/fdAT d'une image RGBA pleine taille (filtre 0 par ligne). */
function donneesImagePng(data, largeur, hauteur) {
  const brut = new Uint8Array(hauteur * (1 + largeur * 4));
  for (let y = 0; y < hauteur; y++) {
    brut[y * (1 + largeur * 4)] = 0;
    brut.set(data.subarray(y * largeur * 4, (y + 1) * largeur * 4), y * (1 + largeur * 4) + 1);
  }
  return zlibStocke(brut);
}

/**
 * Encode un APNG simple : images RGBA pleine taille, délai par image.
 * Compression nulle (blocs stockés) : fichier plus gros qu'un APNG optimisé,
 * mais valide partout et sans dépendance. `repetitions` 0 = boucle infinie.
 * images : [{data, delaiMs}] ou tableaux RGBA avec `delaisMs` commun.
 */
export function encoderAPNG(images, largeur, hauteur, { delaisMs = 100, repetitions = 0 } = {}) {
  if (!images?.length) throw new TypeError("APNG sans image");
  const normalisees = images.map((image, i) => {
    const data = image.data ?? image;
    validerPixels(data, largeur, hauteur);
    const delai = Array.isArray(delaisMs) ? delaisMs[i] : (image.delaiMs ?? delaisMs);
    return { data, delaiMs: Math.max(0, Math.round(delai ?? 100)) };
  });
  const morceaux = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])];
  const ihdr = new Uint8Array(13);
  const vueIhdr = new DataView(ihdr.buffer);
  vueIhdr.setUint32(0, largeur); vueIhdr.setUint32(4, hauteur);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  morceaux.push(chunkPng("IHDR", ihdr));
  if (normalisees.length > 1) {
    const actl = new Uint8Array(8);
    const vue = new DataView(actl.buffer);
    vue.setUint32(0, normalisees.length); vue.setUint32(4, repetitions);
    morceaux.push(chunkPng("acTL", actl));
  }
  let sequence = 0;
  normalisees.forEach((image, index) => {
    if (normalisees.length > 1) {
      const fctl = new Uint8Array(26);
      const vue = new DataView(fctl.buffer);
      vue.setUint32(0, sequence++);
      vue.setUint32(4, largeur); vue.setUint32(8, hauteur);
      vue.setUint16(20, Math.min(65535, image.delaiMs));
      vue.setUint16(22, 1000);
      fctl[24] = 0; fctl[25] = 0; // disposition aucune, fusion source
      morceaux.push(chunkPng("fcTL", fctl));
    }
    const donnees = donneesImagePng(image.data, largeur, hauteur);
    if (index === 0) morceaux.push(chunkPng("IDAT", donnees));
    else {
      const fdat = new Uint8Array(4 + donnees.length);
      new DataView(fdat.buffer).setUint32(0, sequence++);
      fdat.set(donnees, 4);
      morceaux.push(chunkPng("fdAT", fdat));
    }
  });
  morceaux.push(chunkPng("IEND", new Uint8Array(0)));
  const total = morceaux.reduce((s, m) => s + m.length, 0);
  const sortie = new Uint8Array(total);
  let curseur = 0;
  for (const m of morceaux) { sortie.set(m, curseur); curseur += m.length; }
  return sortie;
}

/** Encode un PNG fixe RGBA (même principe, sans chunks d'animation). */
export function encoderPNG(data, largeur, hauteur) {
  return encoderAPNG([{ data }], largeur, hauteur);
}

// ---------------------------------------------------------------- Base64 et data URL

const ALPHABET_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Encode des octets en base64 (implémentation propre, sans btoa). */
export function octetsVersBase64(entree) {
  const o = enOctets(entree);
  let sortie = "";
  for (let i = 0; i < o.length; i += 3) {
    const a = o[i], b = o[i + 1], c = o[i + 2];
    sortie += ALPHABET_B64[a >> 2];
    sortie += ALPHABET_B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    sortie += b === undefined ? "=" : ALPHABET_B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    sortie += c === undefined ? "=" : ALPHABET_B64[c & 63];
  }
  return sortie;
}

/** Variante URL-safe sans remplissage (partage de chaînes, liens). */
export function octetsVersBase64Url(entree) {
  return octetsVersBase64(entree).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Décode du base64 standard ou URL-safe, avec ou sans remplissage. */
export function base64VersOctets(texte) {
  const propre = String(texte).replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (/[^A-Za-z0-9+/]/.test(propre)) throw new TypeError("Base64 illisible : caractère invalide");
  const sortie = [];
  let accumulateur = 0, bits = 0;
  for (const caractere of propre) {
    accumulateur = (accumulateur << 6) | ALPHABET_B64.indexOf(caractere);
    bits += 6;
    if (bits >= 8) { bits -= 8; sortie.push((accumulateur >> bits) & 0xff); }
  }
  return new Uint8Array(sortie);
}

export function texteVersBase64(texte) {
  return octetsVersBase64(new TextEncoder().encode(String(texte)));
}
export function base64VersTexte(base64) {
  return new TextDecoder().decode(base64VersOctets(base64));
}

/** data URL prête à coller (img src, CSS…) depuis des octets d'image. */
export function octetsVersDataUrl(octets, mime = "image/png") {
  return `data:${mime};base64,${octetsVersBase64(octets)}`;
}

/** Relit une data URL base64 : {mime, octets} ou null. */
export function dataUrlVersOctets(url) {
  const correspondance = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(url));
  if (!correspondance) return null;
  const [, mime = "text/plain", base64, corps] = correspondance;
  return {
    mime,
    octets: base64 ? base64VersOctets(corps) : new TextEncoder().encode(decodeURIComponent(corps)),
  };
}

// ---------------------------------------------------------------- ASCII art

/**
 * Rend l'image en art ASCII : échantillonnage par blocs moyens, correction
 * du ratio des caractères (environ deux fois plus hauts que larges).
 */
export function asciiArt(data, largeur, hauteur, {
  colonnes = Math.min(largeur, 80),
  caracteres = " .:-=+*#%@",
  inverser = false,
} = {}) {
  validerPixels(data, largeur, hauteur);
  const cols = borner(Math.floor(colonnes), 1, largeur * 4);
  const lignes = Math.max(1, Math.round((hauteur / largeur) * cols * 0.5));
  const sortie = [];
  for (let ligne = 0; ligne < lignes; ligne++) {
    let texte = "";
    for (let colonne = 0; colonne < cols; colonne++) {
      const x0 = Math.floor((colonne / cols) * largeur), x1 = Math.max(x0 + 1, Math.floor(((colonne + 1) / cols) * largeur));
      const y0 = Math.floor((ligne / lignes) * hauteur), y1 = Math.max(y0 + 1, Math.floor(((ligne + 1) / lignes) * hauteur));
      let somme = 0, n = 0;
      for (let y = y0; y < Math.min(hauteur, y1); y++) for (let x = x0; x < Math.min(largeur, x1); x++) {
        const i = (y * largeur + x) * 4;
        const alpha = data[i + 3] / 255;
        somme += luminance(data[i], data[i + 1], data[i + 2]) * alpha + 255 * (1 - alpha);
        n++;
      }
      let t = 1 - (somme / n) / 255; // 0 = blanc, 1 = noir
      if (inverser) t = 1 - t;
      texte += caracteres[borner(Math.floor(t * caracteres.length), 0, caracteres.length - 1)];
    }
    sortie.push(texte);
  }
  return sortie.join("\n");
}

// ---------------------------------------------------------------- stéganographie LSB
//
// Format : en-tête "PWV1" + longueur uint32 BE + texte UTF-8, bits du plus
// fort au plus faible dans le bit de poids faible des canaux R, V, B.
// Attention : survit uniquement à un ré-encodage sans perte (PNG/APNG) ;
// un passage en JPEG ou un redimensionnement détruit le message.

const MAGIE_STEGO = [0x50, 0x57, 0x56, 0x31]; // "PWV1"

/** Capacité utile en octets de texte pour une image donnée. */
export function capaciteStego(largeur, hauteur) {
  return Math.max(0, Math.floor((largeur * hauteur * 3) / 8) - 8);
}

/** Cache un texte dans les LSB. Renvoie un nouveau tampon, entrée intacte. */
export function cacherTexteLSB(data, largeur, hauteur, texte) {
  validerPixels(data, largeur, hauteur);
  const corps = new TextEncoder().encode(String(texte));
  if (corps.length > capaciteStego(largeur, hauteur)) {
    throw new RangeError(
      `Texte trop long : ${corps.length} octets pour une capacité de ${capaciteStego(largeur, hauteur)}`);
  }
  const charge = new Uint8Array(8 + corps.length);
  charge.set(MAGIE_STEGO);
  new DataView(charge.buffer).setUint32(4, corps.length);
  charge.set(corps, 8);
  const sortie = copie(data, largeur, hauteur);
  let bit = 0;
  const totalBits = charge.length * 8;
  for (let i = 0; i < largeur * hauteur && bit < totalBits; i++) {
    for (let c = 0; c < 3 && bit < totalBits; c++, bit++) {
      const valeurBit = (charge[bit >> 3] >> (7 - (bit & 7))) & 1;
      sortie[i * 4 + c] = (sortie[i * 4 + c] & 0xfe) | valeurBit;
    }
  }
  return sortie;
}

/** Extrait un texte caché par cacherTexteLSB ; null si aucun message détecté. */
export function extraireTexteLSB(data, largeur, hauteur) {
  validerPixels(data, largeur, hauteur);
  const lireOctets = (nombre) => {
    const octets = new Uint8Array(nombre);
    let bit = 0;
    for (let i = 0; i < largeur * hauteur && bit < nombre * 8; i++) {
      for (let c = 0; c < 3 && bit < nombre * 8; c++, bit++) {
        octets[bit >> 3] |= (data[i * 4 + c] & 1) << (7 - (bit & 7));
      }
    }
    return octets;
  };
  if (capaciteStego(largeur, hauteur) < 0 || largeur * hauteur * 3 < 64) return null;
  const entete = lireOctets(8);
  if (!MAGIE_STEGO.every((v, i) => entete[i] === v)) return null;
  const longueur = new DataView(entete.buffer).getUint32(4);
  if (longueur > capaciteStego(largeur, hauteur)) {
    throw new RangeError("Message caché corrompu : longueur annoncée impossible");
  }
  return new TextDecoder().decode(lireOctets(8 + longueur).subarray(8));
}

// ---------------------------------------------------------------- codes-barres
//
// Pas de QR code ici : un encodeur QR complet (Reed-Solomon, masques,
// niveaux de correction) dépasse ce qu'on peut écrire proprement sans
// dépendance dans ce module. Code 39 et EAN-13 couvrent l'essentiel des
// étiquettes ; le catalogue OUTILS le dit honnêtement.

const CODE39_MOTIFS = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn",
  "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw",
  "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  "A": "wnnnnwnnw", "B": "nnwnnwnnw", "C": "wnwnnwnnn", "D": "nnnnwwnnw",
  "E": "wnnnwwnnn", "F": "nnwnwwnnn", "G": "nnnnnwwnw", "H": "wnnnnwwnn",
  "I": "nnwnnwwnn", "J": "nnnnwwwnn", "K": "wnnnnnnww", "L": "nnwnnnnww",
  "M": "wnwnnnnwn", "N": "nnnnwnnww", "O": "wnnnwnnwn", "P": "nnwnwnnwn",
  "Q": "nnnnnnwww", "R": "wnnnnnwwn", "S": "nnwnnnwwn", "T": "nnnnwnwwn",
  "U": "wwnnnnnnw", "V": "nwwnnnnnw", "W": "wwwnnnnnn", "X": "nwnnwnnnw",
  "Y": "wwnnwnnnn", "Z": "nwwnwnnnn",
  "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn",
  "$": "nwnwnwnnn", "/": "nwnwnnnwn", "+": "nwnnnwnwn", "%": "nnnwnwnwn",
  "*": "nwnnwnwnn",
};
const CODE39_ORDRE = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";

/**
 * Matrice Code 39 : modules booléens (true = barre), astérisques de
 * début/fin inclus, zones de silence optionnelles. Caractères acceptés :
 * 0-9 A-Z - . espace $ / + % (minuscules converties).
 * Options : {sommeControle (modulo 43), ratioLarge (2 ou 3), silence}.
 */
export function matriceCode39(texte, { sommeControle = false, ratioLarge = 2, silence = 10 } = {}) {
  let propre = String(texte).toUpperCase();
  for (const caractere of propre) {
    if (!(caractere in CODE39_MOTIFS) || caractere === "*") {
      throw new RangeError(`Caractère Code 39 non pris en charge : « ${caractere} »`);
    }
  }
  let controle = null;
  if (sommeControle) {
    const somme = [...propre].reduce((s, c) => s + CODE39_ORDRE.indexOf(c), 0);
    controle = CODE39_ORDRE[somme % 43];
    propre += controle;
  }
  const modules = [];
  const pousserSilence = () => { for (let i = 0; i < silence; i++) modules.push(false); };
  pousserSilence();
  [...`*${propre}*`].forEach((caractere, indexCaractere) => {
    if (indexCaractere > 0) modules.push(false); // espace inter-caractère
    [...CODE39_MOTIFS[caractere]].forEach((element, indexElement) => {
      const barre = indexElement % 2 === 0;
      const largeurElement = element === "w" ? ratioLarge : 1;
      for (let i = 0; i < largeurElement; i++) modules.push(barre);
    });
  });
  pousserSilence();
  return { texte: propre, sommeControle: controle, modules, largeurModules: modules.length };
}

const EAN13_GAUCHE_L = ["0001101", "0011001", "0010011", "0111101", "0100011",
  "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN13_GAUCHE_G = ["0100111", "0110011", "0011011", "0100001", "0011101",
  "0111001", "0000101", "0010001", "0001001", "0010111"];
const EAN13_PARITES = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
  "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** Chiffre de contrôle EAN-13 pour les 12 premiers chiffres. */
export function chiffreControleEAN13(douzeChiffres) {
  const chiffres = String(douzeChiffres).replace(/\D/g, "");
  if (chiffres.length !== 12) throw new RangeError("EAN-13 : 12 chiffres attendus pour le contrôle");
  let somme = 0;
  [...chiffres].forEach((c, i) => { somme += Number(c) * (i % 2 === 0 ? 1 : 3); });
  return String((10 - (somme % 10)) % 10);
}

/**
 * Matrice EAN-13 (95 modules). Accepte 12 chiffres (contrôle calculé) ou
 * 13 (contrôle vérifié). Renvoie {code, chiffreControle, modules}.
 */
export function matriceEAN13(code, { silence = 11 } = {}) {
  let chiffres = String(code).replace(/[\s-]/g, "");
  if (!/^\d{12,13}$/.test(chiffres)) throw new RangeError("EAN-13 : 12 ou 13 chiffres attendus");
  const controle = chiffreControleEAN13(chiffres.slice(0, 12));
  if (chiffres.length === 13 && chiffres[12] !== controle) {
    throw new RangeError(`EAN-13 : chiffre de contrôle invalide (attendu ${controle})`);
  }
  if (chiffres.length === 12) chiffres += controle;
  const parites = EAN13_PARITES[Number(chiffres[0])];
  let motifs = "101";
  for (let i = 0; i < 6; i++) {
    const chiffre = Number(chiffres[1 + i]);
    motifs += parites[i] === "L" ? EAN13_GAUCHE_L[chiffre] : EAN13_GAUCHE_G[chiffre];
  }
  motifs += "01010";
  for (let i = 0; i < 6; i++) {
    motifs += [...EAN13_GAUCHE_L[Number(chiffres[7 + i])]]
      .map((bit) => (bit === "1" ? "0" : "1")).join("");
  }
  motifs += "101";
  const modules = [
    ...Array(silence).fill(false),
    ...[...motifs].map((bit) => bit === "1"),
    ...Array(silence).fill(false),
  ];
  return { code: chiffres, chiffreControle: controle, modules, largeurModules: modules.length };
}

/** Rend une matrice de code-barres en pixels RGBA noir sur blanc. */
export function rendreCodeBarresPixels(modules, { echelle = 3, hauteur = 80 } = {}) {
  const largeur = modules.length * echelle;
  const data = new Uint8ClampedArray(largeur * hauteur * 4);
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) {
    const i = (y * largeur + x) * 4;
    const noir = modules[Math.floor(x / echelle)];
    data[i] = data[i + 1] = data[i + 2] = noir ? 0 : 255;
    data[i + 3] = 255;
  }
  return { data, largeur, hauteur };
}

// ---------------------------------------------------------------- génération procédurale

const PALETTES = {
  gris: ["#000000", "#ffffff"],
  nuages: ["#1b2a4a", "#4a6fa5", "#a8c4e0", "#ffffff"],
  feu: ["#000000", "#7a0c00", "#e63c00", "#ffb300", "#fff6c9"],
  ocean: ["#02141f", "#065a7a", "#12a3b4", "#b8f0e8"],
  foret: ["#0a1a0c", "#1e4d24", "#4d8f3a", "#cfe8a8"],
  bonbon: ["#2c0a3e", "#b0308f", "#ff7ab8", "#ffe3f1"],
  arcenciel: ["#7a00c9", "#0037ff", "#00c2a8", "#7ee000", "#ffe600", "#ff7a00", "#e60012"],
};

function couleurPalette(palette, t) {
  const arrets = (Array.isArray(palette) ? palette : PALETTES[palette] ?? PALETTES.gris)
    .map((c) => hexVersRgb(c) ?? { r: 0, g: 0, b: 0 });
  const pos = borner(t, 0, 1) * (arrets.length - 1);
  const i = Math.min(arrets.length - 2, Math.floor(pos));
  const f = pos - i;
  return {
    r: melanger(arrets[i].r, arrets[i + 1].r, f),
    g: melanger(arrets[i].g, arrets[i + 1].g, f),
    b: melanger(arrets[i].b, arrets[i + 1].b, f),
  };
}

/**
 * Bruit de Perlin 2D classique (gradients, permutation issue de la graine).
 * Renvoie une fonction (x, y) → valeur environ dans [-1, 1], déterministe.
 */
export function creerPerlin(graine = 1) {
  const alea = aleatoireDeterministe(graine);
  const permutation = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(alea() * (i + 1));
    [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
  }
  const p = [...permutation, ...permutation];
  const gradients = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const fondu = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const melange = (a, b, t) => a + t * (b - a);
  return (x, y) => {
    const xi = Math.floor(x) & 255, yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x), yf = y - Math.floor(y);
    const u = fondu(xf), v = fondu(yf);
    const coin = (dx, dy) => {
      const g = gradients[p[p[xi + dx] + yi + dy] & 7];
      return g[0] * (xf - dx) + g[1] * (yf - dy);
    };
    return melange(
      melange(coin(0, 0), coin(1, 0), u),
      melange(coin(0, 1), coin(1, 1), u), v) * Math.SQRT1_2;
  };
}

/** Valeur fBm (octaves de Perlin) en un point, normalisée ~[-1, 1]. */
export function bruitFbm(perlin, x, y, { octaves = 4, persistance = 0.5, lacunarite = 2 } = {}) {
  let somme = 0, amplitude = 1, frequence = 1, normalisation = 0;
  for (let o = 0; o < octaves; o++) {
    somme += amplitude * perlin(x * frequence, y * frequence);
    normalisation += amplitude;
    amplitude *= persistance;
    frequence *= lacunarite;
  }
  return somme / normalisation;
}

/**
 * Génère une texture de bruit de Perlin colorée par palette.
 * Renvoie {data, largeur, hauteur} RGBA opaque.
 */
export function genererBruit({
  largeur = 256, hauteur = 256, graine = 1, echelle = 4,
  octaves = 4, palette = "nuages",
} = {}) {
  const perlin = creerPerlin(graine);
  const data = new Uint8ClampedArray(largeur * hauteur * 4);
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) {
    const valeur = bruitFbm(perlin, (x / largeur) * echelle, (y / hauteur) * echelle, { octaves });
    const couleur = couleurPalette(palette, valeur * 0.5 + 0.5);
    const i = (y * largeur + x) * 4;
    data[i] = couleur.r; data[i + 1] = couleur.g; data[i + 2] = couleur.b; data[i + 3] = 255;
  }
  return { data, largeur, hauteur };
}

/**
 * Fractale de Mandelbrot : centre et échelle (largeur du plan complexe
 * visible) réglables pour zoomer. Intérieur noir par défaut.
 */
export function genererFractaleMandelbrot({
  largeur = 256, hauteur = 256, centreX = -0.6, centreY = 0,
  echelle = 3, iterations = 80, palette = "arcenciel", couleurInterieur = "#000000",
} = {}) {
  const data = new Uint8ClampedArray(largeur * hauteur * 4);
  const interieur = hexVersRgb(couleurInterieur) ?? { r: 0, g: 0, b: 0 };
  const hauteurPlan = echelle * (hauteur / largeur);
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) {
    const cx = centreX + ((x / largeur) - 0.5) * echelle;
    const cy = centreY + ((y / hauteur) - 0.5) * hauteurPlan;
    let zx = 0, zy = 0, iteration = 0;
    while (zx * zx + zy * zy <= 4 && iteration < iterations) {
      [zx, zy] = [zx * zx - zy * zy + cx, 2 * zx * zy + cy];
      iteration++;
    }
    const i = (y * largeur + x) * 4;
    if (iteration >= iterations) {
      data[i] = interieur.r; data[i + 1] = interieur.g; data[i + 2] = interieur.b;
    } else {
      // lissage logarithmique pour éviter les bandes franches
      const lisse = iteration + 1 - Math.log2(Math.log2(Math.hypot(zx, zy)) || 1);
      const couleur = couleurPalette(palette, (lisse / iterations) ** 0.6);
      data[i] = couleur.r; data[i + 1] = couleur.g; data[i + 2] = couleur.b;
    }
    data[i + 3] = 255;
  }
  return { data, largeur, hauteur };
}

/**
 * Textures procédurales simples : damier, rayures, degrade, grille,
 * cercles, bruit (blanc déterministe), perlin, mandelbrot.
 */
export function genererTexture({
  type = "damier", largeur = 256, hauteur = 256,
  couleurA = "#000000", couleurB = "#ffffff", taille = 32,
  graine = 1, palette = "nuages", angle = 0,
} = {}) {
  if (type === "perlin") return genererBruit({ largeur, hauteur, graine, palette });
  if (type === "mandelbrot" || type === "fractale") {
    return genererFractaleMandelbrot({ largeur, hauteur, palette });
  }
  const a = hexVersRgb(couleurA) ?? { r: 0, g: 0, b: 0 };
  const b = hexVersRgb(couleurB) ?? { r: 255, g: 255, b: 255 };
  const alea = aleatoireDeterministe(graine);
  const data = new Uint8ClampedArray(largeur * hauteur * 4);
  const radians = (angle * Math.PI) / 180;
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) {
    let t;
    switch (type) {
      case "damier":
        t = (Math.floor(x / taille) + Math.floor(y / taille)) % 2; break;
      case "rayures":
        t = Math.floor(((x * Math.cos(radians) + y * Math.sin(radians)) / taille)) % 2 === 0 ? 0 : 1; break;
      case "degrade": {
        const projection = (x * Math.cos(radians) + y * Math.sin(radians));
        const etendue = Math.abs(largeur * Math.cos(radians)) + Math.abs(hauteur * Math.sin(radians));
        t = borner(projection / Math.max(1, etendue), 0, 1); break;
      }
      case "grille":
        t = (x % taille === 0 || y % taille === 0) ? 1 : 0; break;
      case "cercles": {
        const distance = Math.hypot(x - largeur / 2, y - hauteur / 2);
        t = Math.floor(distance / taille) % 2; break;
      }
      case "bruit":
        t = alea(); break;
      default:
        throw new RangeError(`Texture inconnue : ${type}`);
    }
    const i = (y * largeur + x) * 4;
    data[i] = melanger(a.r, b.r, t);
    data[i + 1] = melanger(a.g, b.g, t);
    data[i + 2] = melanger(a.b, b.b, t);
    data[i + 3] = 255;
  }
  return { data, largeur, hauteur };
}

// ---------------------------------------------------------------- profils d'export
//
// Un profil décrit une cible (format, qualité, dimensions). L'encodage
// JPEG/WebP se fait par Canvas dans le navigateur ; PNG et APNG peuvent
// être produits ici (encoderPNG / encoderAPNG). `disponibilite` le dit.

export const PROFILS_EXPORT = [
  { id: "original-png", libelle: "Original PNG", format: "png", mime: "image/png", qualite: null, dimensionMax: null, disponibilite: "disponible" },
  { id: "web-jpeg", libelle: "Web JPEG 1920", format: "jpeg", mime: "image/jpeg", qualite: 0.82, dimensionMax: 1920, disponibilite: "navigateur" },
  { id: "web-webp", libelle: "Web WebP 1920", format: "webp", mime: "image/webp", qualite: 0.8, dimensionMax: 1920, disponibilite: "navigateur" },
  { id: "web-leger", libelle: "Web léger 1024", format: "webp", mime: "image/webp", qualite: 0.7, dimensionMax: 1024, disponibilite: "navigateur" },
  { id: "vignette", libelle: "Vignette 320", format: "jpeg", mime: "image/jpeg", qualite: 0.8, dimensionMax: 320, disponibilite: "navigateur" },
  { id: "miniature-carree", libelle: "Miniature carrée 512", format: "png", mime: "image/png", qualite: null, cible: { largeur: 512, hauteur: 512 }, recadrer: true, disponibilite: "disponible" },
  { id: "reseau-carre", libelle: "Réseaux carré 1080", format: "jpeg", mime: "image/jpeg", qualite: 0.9, cible: { largeur: 1080, hauteur: 1080 }, recadrer: true, disponibilite: "navigateur" },
  { id: "reseau-portrait", libelle: "Réseaux portrait 1080×1350", format: "jpeg", mime: "image/jpeg", qualite: 0.9, cible: { largeur: 1080, hauteur: 1350 }, recadrer: true, disponibilite: "navigateur" },
  { id: "reseau-paysage", libelle: "Réseaux paysage 1200×630", format: "jpeg", mime: "image/jpeg", qualite: 0.9, cible: { largeur: 1200, hauteur: 630 }, recadrer: true, disponibilite: "navigateur" },
  { id: "story", libelle: "Story 1080×1920", format: "jpeg", mime: "image/jpeg", qualite: 0.9, cible: { largeur: 1080, hauteur: 1920 }, recadrer: true, disponibilite: "navigateur" },
  { id: "icone", libelle: "Icône 512 PNG", format: "png", mime: "image/png", qualite: null, cible: { largeur: 512, hauteur: 512 }, recadrer: false, disponibilite: "disponible" },
  { id: "impression-a4", libelle: "Impression A4 300 dpi", format: "png", mime: "image/png", qualite: null, dimensionMax: 3508, disponibilite: "disponible" },
  { id: "animation-apng", libelle: "Animation APNG", format: "apng", mime: "image/png", qualite: null, dimensionMax: null, disponibilite: "disponible" },
];

/**
 * Calcule les dimensions de sortie d'un profil pour une image donnée
 * (jamais d'agrandissement sauf cible fixe avec recadrage).
 */
export function appliquerProfilExport(largeur, hauteur, profil) {
  const p = typeof profil === "string"
    ? PROFILS_EXPORT.find((candidat) => candidat.id === profil)
    : profil;
  if (!p) throw new RangeError(`Profil d'export inconnu : ${profil}`);
  let sortieLargeur = largeur, sortieHauteur = hauteur;
  if (p.cible) {
    sortieLargeur = p.cible.largeur; sortieHauteur = p.cible.hauteur;
  } else if (p.dimensionMax && Math.max(largeur, hauteur) > p.dimensionMax) {
    const facteur = p.dimensionMax / Math.max(largeur, hauteur);
    sortieLargeur = Math.max(1, Math.round(largeur * facteur));
    sortieHauteur = Math.max(1, Math.round(hauteur * facteur));
  }
  return {
    profil: p.id, format: p.format, mime: p.mime, qualite: p.qualite ?? null,
    largeur: sortieLargeur, hauteur: sortieHauteur,
    recadrer: Boolean(p.recadrer), disponibilite: p.disponibilite,
  };
}
