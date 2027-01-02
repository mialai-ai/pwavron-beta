// Modèle document pur de l'application Documents : texte riche, tableur,
// présentation et EPUB, lisibles et écrivables sans DOM (Node comme
// navigateur). Code original français, aucune dépendance nouvelle :
// on réutilise packages/convertisseur/conversions.js (analyserXml,
// echapperXml, desechapperXml, lireZip/ecrireZip, htmlVersTexte,
// markdownVersHtmlSimple...) et fflate est injecté en paramètre par
// l'application depuis le module inclus par défaut « donnees », comme dans le
// Convertisseur. PapaParse est optionnel pour le CSV (parseur maison
// sinon).
//
// Modèles :
// - Texte riche : blocs [{ type: "p"|"h1"|"h2"|"h3"|"li"|"table"|"image",
//     runs: [{ texte, gras?, italique?, lien? }],   // sauf table/image
//     lignes?: [[celluleTexte, ...], ...],           // type "table"
//     src?: "data:image/...", alt?: string, relative?: true }] // "image"
// - Tableur : { feuilles: [{ nom, cellules: { "A1": { valeur, formule? } } }] }
//     valeur : nombre | chaîne | booléen | null ; formule avec « = »
//     initial, ex. "=SOMME(A1:A3)" (noms français ou anglais acceptés).
// - Présentation : { diapos: [{ titre, paragraphes: [chaîne],
//     images: [{ src, alt }], notes: chaîne }] }
// - EPUB : { titre, auteur, chapitres: [{ id, titre, html, texte }],
//     sommaire: [{ titre, href }] } ; html assaini, images en dataURL.
//
// ecrireTexteRiche(blocs, ext, fflate, { titre }) : titre = métadonnée
// seulement (jamais inséré comme bloc supplémentaire).
// Limites honnêtes : mise en forme simple seulement (pas de styles
// nommés complexes, pas de positions absolues, dates de tableur non
// converties depuis les numéros de série xlsx, formules partagées xlsx
// traduites au mieux, tableaux RTF exportés en lignes tabulées).

import {
  analyserXml, desechapperXml, echapperXml, htmlVersTexte, lireZip, ecrireZip,
} from "../convertisseur/conversions.js";

const encodeur = new TextEncoder();
const decodeur = new TextDecoder("utf-8");

export const LIMITES_DOCUMENTS = Object.freeze({
  octetsEntree: 64 * 1024 * 1024,
  entreesZip: 5000,
  octetsDecompresses: 256 * 1024 * 1024,
  octetsTexte: 32 * 1024 * 1024,
  blocs: 50000,
  cellules: 200000,
  diapos: 1000,
  chapitres: 2000,
});

// ---------- Types de documents ----------

export const EXTENSIONS_DOCUMENTS = Object.freeze({
  pdf: "pdf",
  docx: "texte-riche", odt: "texte-riche", rtf: "texte-riche",
  txt: "texte-riche", md: "texte-riche", markdown: "texte-riche",
  html: "texte-riche", htm: "texte-riche",
  xlsx: "tableur", ods: "tableur", csv: "tableur", tsv: "tableur",
  pptx: "presentation", odp: "presentation",
  epub: "epub",
});

const TYPES = new Set(["pdf", "texte-riche", "tableur", "presentation", "epub"]);

export function extensionDocument(nom = "") {
  const propre = String(nom).trim().toLowerCase().split(/[?#]/)[0];
  const point = propre.lastIndexOf(".");
  const ext = point === -1 ? propre.replace(/^\./, "") : propre.slice(point + 1);
  return /^[a-z0-9]+$/.test(ext) ? ext : "";
}

export function typeDocument(nom = "") {
  return EXTENSIONS_DOCUMENTS[extensionDocument(nom)] ?? null;
}

// Accepte un nom de fichier, une extension ou déjà un type.
export function familleDocument(nomOuType = "") {
  const valeur = String(nomOuType).trim().toLowerCase();
  return TYPES.has(valeur) ? valeur : typeDocument(valeur);
}

// ---------- Utilitaires généraux ----------

function versOctets(entree) {
  let octets;
  if (typeof entree === "string") octets = encodeur.encode(entree);
  else if (entree instanceof Uint8Array) octets = entree;
  else if (entree instanceof ArrayBuffer) octets = new Uint8Array(entree);
  else if (ArrayBuffer.isView(entree)) {
    octets = new Uint8Array(entree.buffer, entree.byteOffset, entree.byteLength);
  } else throw new Error("Document illisible : octets attendus.");
  if (octets.length > LIMITES_DOCUMENTS.octetsEntree) {
    throw new Error("Document trop volumineux.");
  }
  return octets;
}

function versTexte(octets) {
  if (octets.length > LIMITES_DOCUMENTS.octetsTexte) {
    throw new Error("Fichier texte interne trop volumineux.");
  }
  return decodeur.decode(octets).replace(/^\uFEFF/, "");
}

function exigerFflate(fflate) {
  if (!fflate?.unzipSync || !fflate?.zipSync) {
    throw new Error("Module donnees (fflate) requis pour ce format.");
  }
  return fflate;
}

// Ouvre un ZIP (docx/odt/xlsx/ods/pptx/odp/epub) avec limites resserrées
// par rapport à lireZip : entrées, taille décompressée, chemins validés
// (lireZip refuse déjà « .. » et les chemins absolus).
function ouvrirZip(octets, fflate) {
  const entrees = lireZip(versOctets(octets), exigerFflate(fflate));
  if (entrees.length > LIMITES_DOCUMENTS.entreesZip) {
    throw new Error("Archive trop nombreuse.");
  }
  let total = 0;
  const fichiers = new Map();
  for (const { nom, donnees } of entrees) {
    total += donnees.length;
    if (total > LIMITES_DOCUMENTS.octetsDecompresses) {
      throw new Error("Archive décompressée trop volumineuse.");
    }
    fichiers.set(nom, donnees);
  }
  return fichiers;
}

function texteZip(fichiers, nom, requis = false) {
  const donnees = fichiers.get(nom);
  if (!donnees) {
    if (requis) throw new Error(`Fichier interne manquant : ${nom}`);
    return "";
  }
  return versTexte(donnees);
}

// Résout une cible relative à un dossier interne ; null si elle sort de
// l'archive (chemin refusé plutôt que suivi).
function resoudreChemin(dossier, cible) {
  let propre = String(cible ?? "").split("#")[0].split("?")[0];
  try { propre = decodeURIComponent(propre); } catch { /* garder tel quel */ }
  const morceaux = propre.startsWith("/")
    ? propre.slice(1).split("/")
    : [...(dossier ? dossier.split("/") : []), ...propre.split("/")];
  const pile = [];
  for (const morceau of morceaux) {
    if (!morceau || morceau === ".") continue;
    if (morceau === "..") {
      if (!pile.length) return null;
      pile.pop();
    } else pile.push(morceau);
  }
  return pile.join("/");
}

const dossierDe = (chemin) => chemin.includes("/")
  ? chemin.slice(0, chemin.lastIndexOf("/")) : "";

const TYPES_IMAGE = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml", avif: "image/avif",
};

function octetsVersBase64(octets) {
  let binaire = "";
  for (let i = 0; i < octets.length; i += 0x8000) {
    binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  }
  return btoa(binaire);
}

function base64VersOctets(base64) {
  const binaire = atob(String(base64).replace(/\s/g, ""));
  const octets = new Uint8Array(binaire.length);
  for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i);
  return octets;
}

function imageDataUrl(chemin, donnees) {
  const ext = extensionDocument(chemin);
  const type = TYPES_IMAGE[ext];
  if (!type || !donnees?.length) return null;
  return `data:${type};base64,${octetsVersBase64(donnees)}`;
}

// Décompose une dataURL image ; null si ce n'en est pas une sûre.
function analyserDataUrlImage(src) {
  const m = String(src ?? "").match(
    /^data:(image\/(?:png|jpeg|gif|webp|bmp|svg\+xml|avif));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return null;
  const ext = Object.keys(TYPES_IMAGE).find((e) => TYPES_IMAGE[e] === m[1]) ?? "png";
  try {
    return { type: m[1], ext: ext === "jpeg" ? "jpg" : ext, donnees: base64VersOctets(m[2]) };
  } catch { return null; }
}

function lienSur(href) {
  const propre = String(href ?? "").trim();
  if (!propre || propre.startsWith("//")) return null;
  if (/^(https?:|mailto:)/i.test(propre)) return propre;
  if (propre.startsWith("#")) return propre;
  // Relatif sans schéma : accepté seulement sans « : » avant tout « / ».
  if (!/^[a-z][a-z0-9+.-]*:/i.test(propre)) return propre;
  return null;
}

// ---------- Analyseur balisage ordonné ----------
// analyserXml (conversions.js) suffit pour les métadonnées, mais il
// regroupe le texte direct d'un nœud : l'ordre du texte mixte
// (« Bonjour <span>gras</span> suite ») serait perdu. Ce petit analyseur
// maison garde les nœuds #texte à leur place, pour XML comme HTML.

const BALISES_VIDES_HTML = new Set(["area", "base", "br", "col", "embed", "hr",
  "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

const ENTITES_HTML = {
  nbsp: "\u00A0", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à",
  ccedil: "ç", ugrave: "ù", ocirc: "ô", icirc: "î", laquo: "«", raquo: "»",
  hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘",
  ldquo: "“", rdquo: "”", copy: "©", reg: "®", deg: "°", euro: "€",
  middot: "·", bull: "•", times: "×", divide: "÷", plusmn: "±",
};

function desechapperHtml(texte) {
  return desechapperXml(String(texte).replace(/&([a-z]+);/gi,
    (tout, nom) => ENTITES_HTML[nom.toLowerCase()] ?? tout));
}

function analyserBalisage(source, { html = false } = {}) {
  let texte = String(source);
  if (html) {
    // Conteneurs actifs retirés avec leur contenu, avant analyse.
    texte = texte.replace(/<(script|style|iframe|object|embed|form|svg|math|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<(script|style|iframe|object|embed|link|meta|base)\b[^>]*\/?>/gi, "");
  }
  const racine = { nom: "#racine", attributs: {}, enfants: [] };
  const pile = [racine];
  const jetons = texte.match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/[^>]+>|<[^>]+>|[^<]+/g) ?? [];
  for (const jeton of jetons) {
    const sommet = pile[pile.length - 1];
    if (jeton.startsWith("<!--") || jeton.startsWith("<?")) continue;
    if (jeton.startsWith("<![CDATA[")) {
      sommet.enfants.push({ nom: "#texte", texte: jeton.slice(9, -3) });
      continue;
    }
    if (jeton.startsWith("<!")) continue;
    if (jeton.startsWith("</")) {
      let nom = jeton.slice(2, -1).trim().split(/\s/)[0];
      if (html) nom = nom.toLowerCase();
      for (let i = pile.length - 1; i > 0; i--) {
        if (pile[i].nom === nom) { pile.length = i; break; }
      }
      continue;
    }
    if (jeton.startsWith("<")) {
      const autoFermant = jeton.endsWith("/>");
      const corps = jeton.slice(1, autoFermant ? -2 : -1).trim();
      const espace = corps.search(/\s/);
      let nom = espace === -1 ? corps : corps.slice(0, espace);
      if (html) nom = nom.toLowerCase();
      const attributs = {};
      for (const m of corps.matchAll(/([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
        if (m.index === 0) continue;
        const cle = html ? m[1].toLowerCase() : m[1];
        attributs[cle] = desechapperHtml(m[2] ?? m[3] ?? m[4] ?? "");
      }
      const noeud = { nom, attributs, enfants: [] };
      sommet.enfants.push(noeud);
      if (!autoFermant && !(html && BALISES_VIDES_HTML.has(nom))) pile.push(noeud);
      continue;
    }
    sommet.enfants.push({ nom: "#texte", texte: desechapperHtml(jeton) });
  }
  return racine;
}

const enfantsNom = (noeud, nom) => (noeud?.enfants ?? []).filter((e) => e.nom === nom);
const premierEnfant = (noeud, nom) => enfantsNom(noeud, nom)[0] ?? null;

function descendants(noeud, nom, sortie = []) {
  for (const enfant of noeud?.enfants ?? []) {
    if (enfant.nom === nom) sortie.push(enfant);
    descendants(enfant, nom, sortie);
  }
  return sortie;
}

function texteNoeud(noeud) {
  if (!noeud) return "";
  if (noeud.nom === "#texte") return noeud.texte;
  if (noeud.nom === "br" || noeud.nom === "text:line-break") return "\n";
  if (noeud.nom === "text:tab" || noeud.nom === "w:tab" || noeud.nom === "a:tab") return "\t";
  if (noeud.nom === "text:s") return " ".repeat(Number(noeud.attributs["text:c"]) || 1);
  return (noeud.enfants ?? []).map(texteNoeud).join("");
}

// Attribut par nom exact, sinon par nom local (préfixe ignoré).
function attribut(noeud, nom) {
  if (!noeud?.attributs) return undefined;
  if (nom in noeud.attributs) return noeud.attributs[nom];
  const local = nom.includes(":") ? nom.split(":")[1] : nom;
  const cle = Object.keys(noeud.attributs)
    .find((c) => c === local || c.endsWith(`:${local}`));
  return cle ? noeud.attributs[cle] : undefined;
}

// Relations OOXML (Id -> {cible, externe}) depuis un fichier .rels.
function lireRelations(fichiers, cheminRels, dossierBase) {
  const relations = new Map();
  const xml = texteZip(fichiers, cheminRels);
  if (!xml) return relations;
  for (const rel of descendants(analyserXml(xml), "Relationship")) {
    const cible = rel.attributs.Target ?? "";
    relations.set(rel.attributs.Id, {
      type: rel.attributs.Type ?? "",
      externe: rel.attributs.TargetMode === "External",
      cible: rel.attributs.TargetMode === "External"
        ? cible : resoudreChemin(dossierBase, cible),
    });
  }
  return relations;
}

// ---------- HTML assaini et blocs ----------

const BALISES_HTML_SURES = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "strong", "b", "em", "i", "a", "br", "hr", "table",
  "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "img",
  "blockquote", "pre", "code", "span", "div", "section", "article",
  "figure", "figcaption", "sup", "sub", "small"]);

// Liste blanche stricte : aucun script/style, aucun attribut on*, aucun
// href javascript:/data:, images data:image ou relatives seulement.
// options.resoudreSrc(src) peut réécrire une image relative (EPUB) ;
// options.liensInternes = "neutraliser" retire les href non externes.
export function assainirHtml(html, options = {}) {
  const racine = analyserBalisage(html, { html: true });
  const corps = descendants(racine, "body")[0] ?? racine;
  const serialiser = (noeud) => {
    if (noeud.nom === "#texte") return echapperXml(noeud.texte);
    if (noeud.nom === "head" || noeud.nom === "title") return "";
    const enfants = (noeud.enfants ?? []).map(serialiser).join("");
    if (!BALISES_HTML_SURES.has(noeud.nom)) return enfants;
    if (noeud.nom === "br") return "<br>";
    if (noeud.nom === "hr") return "<hr>";
    if (noeud.nom === "img") {
      let src = String(noeud.attributs.src ?? "").trim();
      if (options.resoudreSrc) src = options.resoudreSrc(src) ?? "";
      const sure = analyserDataUrlImage(src) ? src
        : (src && !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.startsWith("//") ? src : "");
      if (!sure) return "";
      const alt = echapperXml(noeud.attributs.alt ?? "");
      return `<img src="${echapperXml(sure)}" alt="${alt}">`;
    }
    if (noeud.nom === "a") {
      let href = lienSur(noeud.attributs.href);
      if (href && options.liensInternes === "neutraliser"
        && !/^(https?:|mailto:)/i.test(href)) href = null;
      return href
        ? `<a href="${echapperXml(href)}" rel="noopener noreferrer">${enfants}</a>`
        : `<a>${enfants}</a>`;
    }
    return `<${noeud.nom}>${enfants}</${noeud.nom}>`;
  };
  return (corps.enfants ?? []).map(serialiser).join("").trim();
}

function normaliserRuns(runs) {
  const sortie = [];
  for (const run of runs ?? []) {
    const texte = String(run?.texte ?? "");
    if (!texte) continue;
    const propre = { texte };
    if (run.gras) propre.gras = true;
    if (run.italique) propre.italique = true;
    const lien = run.lien ? lienSur(run.lien) : null;
    if (lien && !lien.startsWith("#")) propre.lien = lien;
    const dernier = sortie[sortie.length - 1];
    if (dernier && !!dernier.gras === !!propre.gras
      && !!dernier.italique === !!propre.italique
      && (dernier.lien ?? null) === (propre.lien ?? null)) {
      dernier.texte += propre.texte;
    } else sortie.push(propre);
  }
  // Espaces de bord retirés sans toucher l'intérieur.
  if (sortie.length) {
    sortie[0].texte = sortie[0].texte.replace(/^[ \t]+/, "");
    sortie[sortie.length - 1].texte = sortie[sortie.length - 1].texte.replace(/[ \t]+$/, "");
  }
  return sortie.filter((r) => r.texte);
}

const texteRuns = (runs) => (runs ?? []).map((r) => r.texte).join("");

export function texteBlocs(blocs) {
  return (blocs ?? []).map((bloc) => {
    if (bloc.type === "table") {
      return (bloc.lignes ?? []).map((l) => l.join("\t")).join("\n");
    }
    if (bloc.type === "image") return bloc.alt ? `[Image : ${bloc.alt}]` : "[Image]";
    return texteRuns(bloc.runs);
  }).join("\n\n");
}

function runsVersHtml(runs) {
  return normaliserRuns(runs).map((run) => {
    let html = echapperXml(run.texte).replace(/\n/g, "<br>");
    if (run.italique) html = `<em>${html}</em>`;
    if (run.gras) html = `<strong>${html}</strong>`;
    if (run.lien) html = `<a href="${echapperXml(run.lien)}" rel="noopener noreferrer">${html}</a>`;
    return html;
  }).join("");
}

export function blocsVersHtml(blocs) {
  const morceaux = [];
  let listeOuverte = false;
  const fermerListe = () => { if (listeOuverte) { morceaux.push("</ul>"); listeOuverte = false; } };
  for (const bloc of blocs ?? []) {
    if (bloc.type === "li") {
      if (!listeOuverte) { morceaux.push("<ul>"); listeOuverte = true; }
      morceaux.push(`<li>${runsVersHtml(bloc.runs)}</li>`);
      continue;
    }
    fermerListe();
    if (bloc.type === "table") {
      const lignes = (bloc.lignes ?? []).map((ligne, i) =>
        `<tr>${ligne.map((c) => `<${i === 0 ? "th" : "td"}>${echapperXml(c).replace(/\n/g, "<br>")}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`);
      morceaux.push(`<table>${lignes.join("")}</table>`);
    } else if (bloc.type === "image") {
      const src = analyserDataUrlImage(bloc.src) ? bloc.src
        : (bloc.relative && lienSur(bloc.src) ? bloc.src : "");
      if (src) morceaux.push(`<p><img src="${echapperXml(src)}" alt="${echapperXml(bloc.alt ?? "")}"></p>`);
    } else {
      const balise = ["h1", "h2", "h3"].includes(bloc.type) ? bloc.type : "p";
      morceaux.push(`<${balise}>${runsVersHtml(bloc.runs)}</${balise}>`);
    }
  }
  fermerListe();
  return morceaux.join("\n");
}

// HTML (contenteditable ou fichier) -> blocs, sans DOM.
export function htmlVersBlocs(html) {
  const racine = analyserBalisage(html, { html: true });
  const corps = descendants(racine, "body")[0] ?? racine;
  const blocs = [];

  const runsDe = (noeud, contexte = {}) => {
    const runs = [];
    for (const enfant of noeud.enfants ?? []) {
      if (enfant.nom === "#texte") {
        runs.push({ texte: enfant.texte.replace(/\s+/g, " "), ...contexte });
      } else if (enfant.nom === "br") {
        runs.push({ texte: "\n", ...contexte });
      } else if (enfant.nom === "strong" || enfant.nom === "b") {
        runs.push(...runsDe(enfant, { ...contexte, gras: true }));
      } else if (enfant.nom === "em" || enfant.nom === "i") {
        runs.push(...runsDe(enfant, { ...contexte, italique: true }));
      } else if (enfant.nom === "a") {
        const lien = lienSur(enfant.attributs.href);
        runs.push(...runsDe(enfant, lien && !lien.startsWith("#")
          ? { ...contexte, lien } : contexte));
      } else if (enfant.nom !== "img" && enfant.nom !== "head") {
        runs.push(...runsDe(enfant, contexte));
      }
    }
    return runs;
  };

  const ajouterTexte = (type, noeud) => {
    const runs = normaliserRuns(runsDe(noeud));
    if (runs.length) blocs.push({ type, runs });
    for (const img of descendants(noeud, "img")) ajouterImage(img);
  };
  const ajouterImage = (img) => {
    const src = String(img.attributs.src ?? "").trim();
    if (analyserDataUrlImage(src)) {
      blocs.push({ type: "image", src, alt: img.attributs.alt ?? "" });
    } else if (src && !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.startsWith("//")) {
      // Image relative : conservée mais signalée, jamais chargée ici.
      blocs.push({ type: "image", src, alt: img.attributs.alt ?? "", relative: true });
    }
  };

  const parcourir = (noeud) => {
    for (const enfant of noeud.enfants ?? []) {
      if (enfant.nom === "#texte") {
        if (enfant.texte.trim()) {
          blocs.push({ type: "p", runs: normaliserRuns([{ texte: enfant.texte }]) });
        }
      } else if (/^h[1-6]$/.test(enfant.nom)) {
        ajouterTexte(`h${Math.min(3, Number(enfant.nom[1]))}`, enfant);
      } else if (enfant.nom === "p" || enfant.nom === "blockquote"
        || enfant.nom === "pre" || enfant.nom === "figcaption") {
        ajouterTexte("p", enfant);
      } else if (enfant.nom === "li") {
        ajouterTexte("li", enfant);
      } else if (enfant.nom === "img") {
        ajouterImage(enfant);
      } else if (enfant.nom === "table") {
        const lignes = descendants(enfant, "tr").map((tr) =>
          tr.enfants.filter((c) => c.nom === "td" || c.nom === "th")
            .map((c) => texteNoeud(c).replace(/\s+/g, " ").trim()));
        if (lignes.length) blocs.push({ type: "table", lignes });
      } else if (enfant.nom !== "head") {
        parcourir(enfant);
      }
      if (blocs.length > LIMITES_DOCUMENTS.blocs) throw new Error("Document trop long.");
    }
  };
  parcourir(corps);
  return blocs;
}

// ---------- Texte riche : lecture ----------

function blocsDepuisTexteBrut(texte) {
  return String(texte).split(/\n{2,}/).map((morceau) => morceau.trim())
    .filter(Boolean).map((morceau) => {
      const lignes = morceau.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lignes.length && lignes.every((l) => /^[-*•]\s+/.test(l))) {
        return lignes.map((l) => ({
          type: "li", runs: [{ texte: l.replace(/^[-*•]\s+/, "") }],
        }));
      }
      return [{ type: "p", runs: [{ texte: lignes.join(" ") }] }];
    }).flat();
}

function runsDepuisMarkdownInline(texte) {
  const runs = [];
  const motif = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|`([^`]+)`/g;
  let position = 0;
  const pousser = (t, extra = {}) => {
    if (t) runs.push({ texte: t.replace(/\\([\\`*_[\]])/g, "$1"), ...extra });
  };
  for (const m of String(texte).matchAll(motif)) {
    pousser(texte.slice(position, m.index));
    if (m[2] !== undefined && m[0].startsWith("!")) {
      pousser(m[1] ? `[Image : ${m[1]}]` : "[Image]");
    } else if (m[4] !== undefined) pousser(m[3], { lien: m[4] });
    else if (m[5] !== undefined) pousser(m[5], { gras: true, italique: true });
    else if (m[6] !== undefined || m[7] !== undefined) pousser(m[6] ?? m[7], { gras: true });
    else if (m[8] !== undefined || m[9] !== undefined) pousser(m[8] ?? m[9], { italique: true });
    else pousser(m[10]);
    position = m.index + m[0].length;
  }
  pousser(texte.slice(position));
  return normaliserRuns(runs);
}

function blocsDepuisMarkdown(md) {
  const lignes = String(md).split(/\r?\n/);
  const blocs = [];
  let paragraphe = [];
  const vider = () => {
    if (paragraphe.length) {
      blocs.push({ type: "p", runs: runsDepuisMarkdownInline(paragraphe.join(" ")) });
      paragraphe = [];
    }
  };
  for (let i = 0; i < lignes.length; i++) {
    const ligne = lignes[i];
    const titre = ligne.match(/^(#{1,6})\s+(.*)$/);
    const item = ligne.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    const image = ligne.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    const estTableau = /^\s*\|.*\|\s*$/.test(ligne)
      && /^\s*\|[\s:|-]+\|\s*$/.test(lignes[i + 1] ?? "");
    if (estTableau) {
      vider();
      const cellules = (l) => l.trim().replace(/^\||\|$/g, "").split("|")
        .map((c) => texteRuns(runsDepuisMarkdownInline(c.trim())));
      const lignesTableau = [cellules(ligne)];
      i += 2;
      while (i < lignes.length && /^\s*\|.*\|\s*$/.test(lignes[i])) {
        lignesTableau.push(cellules(lignes[i++])); 
      }
      i--;
      blocs.push({ type: "table", lignes: lignesTableau });
    } else if (titre) {
      vider();
      blocs.push({ type: `h${Math.min(3, titre[1].length)}`,
        runs: runsDepuisMarkdownInline(titre[2]) });
    } else if (image) {
      vider();
      const src = image[2];
      if (analyserDataUrlImage(src)) blocs.push({ type: "image", src, alt: image[1] });
      else if (!/^[a-z][a-z0-9+.-]*:/i.test(src)) {
        blocs.push({ type: "image", src, alt: image[1], relative: true });
      }
    } else if (item) {
      vider();
      blocs.push({ type: "li", runs: runsDepuisMarkdownInline(item[1]) });
    } else if (!ligne.trim()) vider();
    else paragraphe.push(ligne.trim());
  }
  vider();
  return blocs.filter((b) => b.type === "table" || b.type === "image" || b.runs.length);
}

// RTF : gras/italique, titres (\s1..\s3 ou grande taille), listes à
// puce, liens champ HYPERLINK, \uN et \'hh. Destinations techniques
// (fonttbl, pict...) ignorées.
function blocsDepuisRtf(rtf) {
  const blocs = [];
  let runs = [];
  const etatInitial = () => ({ gras: false, italique: false, style: 0, taille: 24 });
  const pile = [etatInitial()];
  let ignorer = 0; // profondeur de pile de la destination ignorée
  let captureLien = null; // texte de l'instruction HYPERLINK en cours
  let lienEnAttente = null;
  const destinationsIgnorees = new Set(["fonttbl", "colortbl", "stylesheet",
    "info", "pict", "object", "header", "footer", "footnote", "annotation",
    "themedata", "colorschememapping", "latentstyles", "datastore"]);
  const pousser = (texte) => {
    if (!texte) return;
    if (captureLien !== null) { captureLien += texte; return; }
    if (ignorer) return;
    const etat = pile[pile.length - 1];
    runs.push({ texte, gras: etat.gras, italique: etat.italique,
      ...(lienEnAttente ? { lien: lienEnAttente } : {}) });
  };
  const viderParagraphe = () => {
    const etat = pile[pile.length - 1];
    let propres = normaliserRuns(runs);
    runs = [];
    if (!propres.length) return;
    let type = "p";
    if (etat.style >= 1 && etat.style <= 3) type = `h${etat.style}`;
    else if (etat.taille >= 36) type = "h1";
    else if (etat.taille >= 32) type = "h2";
    else if (etat.taille >= 28 && propres.every((r) => r.gras)) type = "h3";
    if (type === "p" && /^[•·-]\s+/.test(texteRuns(propres))) {
      type = "li";
      propres[0].texte = propres[0].texte.replace(/^[•·-]\s+/, "");
      propres = normaliserRuns(propres);
    }
    if (propres.length) blocs.push({ type, runs: propres });
  };
  const jetons = String(rtf).match(/\\'([0-9a-f]{2})|\\u(-?\d+)\??|\\([a-z]+)(-?\d+)? ?|\\(.)|[{}]|[^\\{}]+/gi) ?? [];
  for (const jeton of jetons) {
    if (jeton === "{") {
      pile.push({ ...pile[pile.length - 1], fldrslt: false });
      continue;
    }
    if (jeton === "}") {
      if (captureLien !== null) {
        const m = captureLien.match(/HYPERLINK\s+"([^"]+)"/i);
        lienEnAttente = m ? lienSur(m[1]) : null;
        captureLien = null;
      }
      if (ignorer && pile.length <= ignorer) ignorer = 0;
      if (pile.length > 1 && pile.pop().fldrslt) lienEnAttente = null;
      continue;
    }
    const etat = pile[pile.length - 1];
    let m;
    if ((m = jeton.match(/^\\'([0-9a-f]{2})$/i))) {
      pousser(String.fromCharCode(parseInt(m[1], 16)));
    } else if ((m = jeton.match(/^\\u(-?\d+)\??$/))) {
      const code = Number(m[1]);
      pousser(String.fromCodePoint(code < 0 ? code + 65536 : code));
    } else if ((m = jeton.match(/^\\([a-z]+)(-?\d+)? ?$/i))) {
      const mot = m[1].toLowerCase();
      const valeur = m[2] === undefined ? null : Number(m[2]);
      if (destinationsIgnorees.has(mot)) {
        if (!ignorer) ignorer = pile.length;
        continue;
      }
      if (mot === "fldinst") { captureLien = ""; continue; }
      if (mot === "fldrslt") { etat.fldrslt = true; continue; }
      if (ignorer || captureLien !== null) continue;
      if (mot === "b") etat.gras = valeur !== 0;
      else if (mot === "i") etat.italique = valeur !== 0;
      else if (mot === "s") etat.style = valeur ?? 0;
      else if (mot === "fs") etat.taille = valeur ?? 24;
      else if (mot === "pard") Object.assign(etat, etatInitial());
      else if (mot === "par") { viderParagraphe(); lienEnAttente = null; }
      else if (mot === "line") pousser("\n");
      else if (mot === "tab") pousser("\t");
      else if (mot === "cell") pousser("\t");
      else if (mot === "row") viderParagraphe();
    } else if ((m = jeton.match(/^\\(.)$/))) {
      if (m[1] === "~") pousser("\u00A0");
      else if (m[1] === "*") { /* destination suivante gérée par son mot */ }
      else pousser(m[1]);
    } else pousser(jeton.replace(/\r?\n/g, ""));
  }
  viderParagraphe();
  return blocs;
}

function blocsDepuisDocx(fichiers) {
  const relations = lireRelations(fichiers, "word/_rels/document.xml.rels", "word");
  const styles = new Map();
  const xmlStyles = texteZip(fichiers, "word/styles.xml");
  if (xmlStyles) {
    for (const style of descendants(analyserXml(xmlStyles), "w:style")) {
      const nom = premierEnfant(style, "w:name")?.attributs["w:val"] ?? "";
      styles.set(style.attributs["w:styleId"], nom);
    }
  }
  const racine = analyserBalisage(texteZip(fichiers, "word/document.xml", true));
  const corps = descendants(racine, "w:body")[0] ?? racine;
  const blocs = [];

  const runsDe = (noeud, contexte = {}) => {
    const runs = [];
    const images = [];
    for (const enfant of noeud.enfants ?? []) {
      if (enfant.nom === "w:r") {
        const rPr = premierEnfant(enfant, "w:rPr");
        const gras = rPr ? !!premierEnfant(rPr, "w:b")
          && attribut(premierEnfant(rPr, "w:b"), "w:val") !== "false" : contexte.gras;
        const italique = rPr ? !!premierEnfant(rPr, "w:i")
          && attribut(premierEnfant(rPr, "w:i"), "w:val") !== "false" : contexte.italique;
        let texte = "";
        for (const morceau of enfant.enfants ?? []) {
          if (morceau.nom === "w:t") texte += texteNoeud(morceau);
          else if (morceau.nom === "w:tab") texte += "\t";
          else if (morceau.nom === "w:br" || morceau.nom === "w:cr") texte += "\n";
        }
        if (texte) runs.push({ texte, gras, italique, ...(contexte.lien ? { lien: contexte.lien } : {}) });
        for (const blip of descendants(enfant, "a:blip")) {
          const rel = relations.get(attribut(blip, "r:embed"));
          const src = rel?.cible ? imageDataUrl(rel.cible, fichiers.get(rel.cible)) : null;
          if (src) images.push({ type: "image", src, alt: "" });
        }
      } else if (enfant.nom === "w:hyperlink") {
        const rel = relations.get(attribut(enfant, "r:id"));
        const lien = rel?.externe ? lienSur(rel.cible) : null;
        const sous = runsDe(enfant, { ...contexte, ...(lien ? { lien } : {}) });
        runs.push(...sous.runs); images.push(...sous.images);
      } else if (enfant.nom !== "w:pPr" && enfant.nom !== "w:bookmarkStart"
        && enfant.nom !== "w:bookmarkEnd" && enfant.nom !== "w:proofErr") {
        const sous = runsDe(enfant, contexte);
        runs.push(...sous.runs); images.push(...sous.images);
      }
    }
    return { runs, images };
  };

  for (const enfant of corps.enfants ?? []) {
    if (enfant.nom === "w:p") {
      const pPr = premierEnfant(enfant, "w:pPr");
      const styleId = attribut(premierEnfant(pPr, "w:pStyle"), "w:val") ?? "";
      const nomStyle = `${styleId} ${styles.get(styleId) ?? ""}`;
      const titre = nomStyle.match(/(?:heading|titre)\s*([1-6])/i);
      const estListe = !!premierEnfant(pPr, "w:numPr")
        || /list|liste/i.test(nomStyle);
      const { runs, images } = runsDe(enfant);
      const propres = normaliserRuns(runs);
      if (propres.length) {
        blocs.push({ type: titre ? `h${Math.min(3, Number(titre[1]))}`
          : estListe ? "li" : "p", runs: propres });
      }
      blocs.push(...images);
    } else if (enfant.nom === "w:tbl") {
      const lignes = enfantsNom(enfant, "w:tr").map((tr) =>
        enfantsNom(tr, "w:tc").map((tc) =>
          enfantsNom(tc, "w:p").map((p) => texteRuns(runsDe(p).runs)).join("\n").trim()));
      if (lignes.length) blocs.push({ type: "table", lignes });
    }
    if (blocs.length > LIMITES_DOCUMENTS.blocs) throw new Error("Document trop long.");
  }
  return blocs;
}

function blocsDepuisOdt(fichiers) {
  const racine = analyserBalisage(texteZip(fichiers, "content.xml", true));
  // Styles automatiques : gras/italique des spans, style parent des §.
  const styles = new Map();
  for (const style of descendants(racine, "style:style")) {
    const texteProps = premierEnfant(style, "style:text-properties");
    styles.set(attribut(style, "style:name"), {
      gras: /bold/i.test(attribut(texteProps, "fo:font-weight") ?? ""),
      italique: /italic|oblique/i.test(attribut(texteProps, "fo:font-style") ?? ""),
      parent: attribut(style, "style:parent-style-name") ?? "",
    });
  }
  const texteBureau = descendants(racine, "office:text")[0]
    ?? descendants(racine, "office:body")[0] ?? racine;
  const blocs = [];

  const runsDe = (noeud, contexte = {}) => {
    const runs = [];
    const images = [];
    for (const enfant of noeud.enfants ?? []) {
      if (enfant.nom === "#texte") {
        if (enfant.texte) runs.push({ texte: enfant.texte, ...contexte });
      } else if (enfant.nom === "text:span") {
        const style = styles.get(attribut(enfant, "text:style-name")) ?? {};
        const sous = runsDe(enfant, { ...contexte,
          gras: contexte.gras || style.gras, italique: contexte.italique || style.italique });
        runs.push(...sous.runs); images.push(...sous.images);
      } else if (enfant.nom === "text:a") {
        const lien = lienSur(attribut(enfant, "xlink:href"));
        const sous = runsDe(enfant, { ...contexte, ...(lien ? { lien } : {}) });
        runs.push(...sous.runs); images.push(...sous.images);
      } else if (enfant.nom === "draw:frame" || enfant.nom === "draw:image") {
        const image = enfant.nom === "draw:image" ? enfant
          : descendants(enfant, "draw:image")[0];
        const href = attribut(image, "xlink:href");
        const chemin = href ? resoudreChemin("", href) : null;
        const src = chemin ? imageDataUrl(chemin, fichiers.get(chemin)) : null;
        const alt = texteNoeud(descendants(enfant, "svg:desc")[0]
          ?? descendants(enfant, "svg:title")[0]).trim();
        if (src) images.push({ type: "image", src, alt });
        else if (href && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
          images.push({ type: "image", src: href, alt, relative: true });
        }
      } else if (enfant.nom === "text:s" || enfant.nom === "text:tab"
        || enfant.nom === "text:line-break") {
        runs.push({ texte: texteNoeud(enfant), ...contexte });
      } else if (!enfant.nom.startsWith("office:annotation")) {
        const sous = runsDe(enfant, contexte);
        runs.push(...sous.runs); images.push(...sous.images);
      }
    }
    return { runs, images };
  };

  const ajouterParagraphe = (noeud, forceListe = false) => {
    const niveau = Number(attribut(noeud, "text:outline-level")) || 0;
    const style = styles.get(attribut(noeud, "text:style-name"));
    const parent = `${attribut(noeud, "text:style-name") ?? ""} ${style?.parent ?? ""}`;
    const titreParent = parent.match(/(?:heading|titre)[ _]*([1-6])/i);
    const { runs, images } = runsDe(noeud);
    const propres = normaliserRuns(runs);
    if (propres.length) {
      const rang = noeud.nom === "text:h" ? (niveau || 1)
        : titreParent ? Number(titreParent[1]) : 0;
      blocs.push({ type: rang ? `h${Math.min(3, rang)}` : forceListe ? "li" : "p",
        runs: propres });
    }
    blocs.push(...images);
  };

  const parcourir = (noeud) => {
    for (const enfant of noeud.enfants ?? []) {
      if (enfant.nom === "text:p" || enfant.nom === "text:h") ajouterParagraphe(enfant);
      else if (enfant.nom === "text:list") {
        for (const item of enfantsNom(enfant, "text:list-item")) {
          for (const p of item.enfants ?? []) {
            if (p.nom === "text:p" || p.nom === "text:h") ajouterParagraphe(p, true);
            else if (p.nom === "text:list") parcourir({ enfants: [p] });
          }
        }
      } else if (enfant.nom === "table:table") {
        const lignes = descendants(enfant, "table:table-row").map((tr) =>
          tr.enfants.filter((c) => c.nom === "table:table-cell")
            .map((c) => enfantsNom(c, "text:p").map((p) => texteRuns(runsDe(p).runs))
              .join("\n").trim()));
        if (lignes.length) blocs.push({ type: "table", lignes });
      } else if (enfant.nom === "draw:frame") {
        blocs.push(...runsDe({ enfants: [enfant] }).images);
      } else if (enfant.enfants) parcourir(enfant);
      if (blocs.length > LIMITES_DOCUMENTS.blocs) throw new Error("Document trop long.");
    }
  };
  parcourir(texteBureau);
  return blocs;
}

export function lireTexteRiche(octets, ext, fflate) {
  const format = extensionDocument(ext);
  const donnees = versOctets(octets);
  switch (format) {
    case "txt": return blocsDepuisTexteBrut(versTexte(donnees));
    case "md": case "markdown": return blocsDepuisMarkdown(versTexte(donnees));
    case "html": case "htm": return htmlVersBlocs(versTexte(donnees));
    case "rtf": return blocsDepuisRtf(versTexte(donnees));
    case "docx": return blocsDepuisDocx(ouvrirZip(donnees, fflate));
    case "odt": return blocsDepuisOdt(ouvrirZip(donnees, fflate));
    case "epub": {
      const livre = lireEpub(donnees, fflate);
      return livre.chapitres.flatMap((c) => htmlVersBlocs(c.html));
    }
    default: throw new Error(`Texte riche non pris en charge : ${ext}`);
  }
}

// ---------- Texte riche : écriture ----------

function echapperMarkdown(texte) {
  return String(texte).replace(/\\/g, "\\\\").replace(/([`*_[\]])/g, "\\$1");
}

function runsVersMarkdown(runs) {
  return normaliserRuns(runs).map((run) => {
    let texte = echapperMarkdown(run.texte);
    if (run.gras && run.italique) texte = `***${texte}***`;
    else if (run.gras) texte = `**${texte}**`;
    else if (run.italique) texte = `*${texte}*`;
    if (run.lien) texte = `[${texte}](${run.lien})`;
    return texte;
  }).join("");
}

function blocsVersMarkdown(blocs) {
  const morceaux = [];
  for (const bloc of blocs) {
    if (bloc.type === "table") {
      const lignes = bloc.lignes ?? [];
      if (!lignes.length) continue;
      const largeur = Math.max(...lignes.map((l) => l.length));
      const ligne = (l) => `| ${Array.from({ length: largeur },
        (_, i) => echapperMarkdown(l[i] ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`;
      morceaux.push([ligne(lignes[0]),
        `| ${Array(largeur).fill("---").join(" | ")} |`,
        ...lignes.slice(1).map(ligne)].join("\n"));
    } else if (bloc.type === "image") {
      if (analyserDataUrlImage(bloc.src) || bloc.relative) {
        morceaux.push(`![${echapperMarkdown(bloc.alt ?? "")}](${bloc.src})`);
      }
    } else if (bloc.type === "li") morceaux.push(`- ${runsVersMarkdown(bloc.runs)}`);
    else if (/^h[123]$/.test(bloc.type)) {
      morceaux.push(`${"#".repeat(Number(bloc.type[1]))} ${runsVersMarkdown(bloc.runs)}`);
    } else morceaux.push(runsVersMarkdown(bloc.runs));
  }
  // Listes regroupées sans ligne vide entre items.
  return morceaux.join("\n\n").replace(/^(- .*)\n\n(?=- )/gm, "$1\n") + "\n";
}

function echapperRtf(texte) {
  let sortie = "";
  for (const caractere of String(texte)) {
    if (caractere === "\\" || caractere === "{" || caractere === "}") {
      sortie += `\\${caractere}`;
    } else if (caractere === "\n") sortie += "\\line ";
    else if (caractere === "\t") sortie += "\\tab ";
    else if (caractere.codePointAt(0) > 127) {
      // Unités UTF-16 : les paires de substitution passent telles quelles.
      for (let i = 0; i < caractere.length; i++) {
        const code = caractere.charCodeAt(i);
        sortie += `\\u${code > 32767 ? code - 65536 : code}?`;
      }
    } else sortie += caractere;
  }
  return sortie;
}

function blocsVersRtf(blocs, titre) {
  const tailles = { h1: 36, h2: 32, h3: 28 };
  const runRtf = (run) => {
    const texte = echapperRtf(run.texte);
    // Groupe RTF : l'espace suivant un mot de contrôle est un délimiteur,
    // le groupe évite de manger l'espace du texte qui suit le run.
    const formate = run.gras || run.italique
      ? `{${run.gras ? "\\b " : ""}${run.italique ? "\\i " : ""}${texte}}`
      : texte;
    return run.lien
      ? `{\\field{\\*\\fldinst HYPERLINK "${run.lien.replace(/"/g, "")}"}{\\fldrslt ${formate}}}`
      : formate;
  };
  const paragraphes = [];
  for (const bloc of blocs) {
    if (bloc.type === "table") {
      // Limite : tableau RTF exporté en lignes tabulées, pas en vrai tableau.
      for (const ligne of bloc.lignes ?? []) {
        paragraphes.push(`\\pard\\fs24 ${ligne.map(echapperRtf).join("\\tab ")}\\par`);
      }
    } else if (bloc.type === "image") {
      paragraphes.push(`\\pard\\fs24\\i [Image${bloc.alt ? ` : ${echapperRtf(bloc.alt)}` : ""}]\\i0\\par`);
    } else if (/^h[123]$/.test(bloc.type)) {
      const rang = bloc.type[1];
      paragraphes.push(`\\pard\\s${rang}\\fs${tailles[bloc.type]}\\b ${normaliserRuns(bloc.runs).map((r) => runRtf({ ...r, gras: false })).join("")}\\b0\\par`);
    } else if (bloc.type === "li") {
      paragraphes.push(`\\pard\\fs24 \\u8226? ${normaliserRuns(bloc.runs).map(runRtf).join("")}\\par`);
    } else {
      paragraphes.push(`\\pard\\fs24 ${normaliserRuns(bloc.runs).map(runRtf).join("")}\\par`);
    }
  }
  const info = titre ? `{\\info{\\title ${echapperRtf(titre)}}}` : "";
  return `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Arial;}}${info}\\f0\n${paragraphes.join("\n")}\n}\n`;
}

// Collecte les images dataURL d'une liste de blocs (dédupliquées).
function collecterImages(blocs, dossier) {
  const images = new Map(); // src -> {nom, donnees, ext}
  let compteur = 0;
  for (const bloc of blocs) {
    if (bloc.type !== "image" || images.has(bloc.src)) continue;
    const image = analyserDataUrlImage(bloc.src);
    if (!image) continue;
    compteur++;
    images.set(bloc.src, { ...image, nom: `${dossier}/image${compteur}.${image.ext}` });
  }
  return images;
}

function blocsVersDocx(blocs, fflate, titre) {
  const images = collecterImages(blocs, "word/media");
  const relations = [
    { id: "rId1", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles", cible: "styles.xml" },
    { id: "rId2", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering", cible: "numbering.xml" },
  ];
  let prochainId = 3;
  const idImage = new Map();
  for (const [src, image] of images) {
    const id = `rId${prochainId++}`;
    idImage.set(src, id);
    relations.push({ id, type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", cible: image.nom.replace("word/", "") });
  }
  const idLien = new Map();
  for (const bloc of blocs) {
    for (const run of bloc.runs ?? []) {
      if (run.lien && lienSur(run.lien) && !idLien.has(run.lien)) {
        const id = `rId${prochainId++}`;
        idLien.set(run.lien, id);
        relations.push({ id, type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", cible: run.lien, externe: true });
      }
    }
  }
  const runXml = (run) => {
    const rPr = run.gras || run.italique
      ? `<w:rPr>${run.gras ? "<w:b/>" : ""}${run.italique ? "<w:i/>" : ""}</w:rPr>` : "";
    const morceaux = String(run.texte).split("\n").map((partie, i) =>
      `${i ? "<w:br/>" : ""}${partie ? `<w:t xml:space="preserve">${echapperXml(partie)}</w:t>` : ""}`).join("");
    const xml = `<w:r>${rPr}${morceaux}</w:r>`;
    return run.lien && idLien.has(run.lien)
      ? `<w:hyperlink r:id="${idLien.get(run.lien)}">${xml}</w:hyperlink>` : xml;
  };
  const imageXml = (bloc) => {
    const id = idImage.get(bloc.src);
    if (!id) return `<w:p><w:r><w:t>[Image${bloc.alt ? ` : ${echapperXml(bloc.alt)}` : ""}]</w:t></w:r></w:p>`;
    // Dimensions par défaut 12 x 9 cm ; le format réel n'est pas décodé.
    return `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="4320000" cy="3240000"/><wp:docPr id="1" name="Image" descr="${echapperXml(bloc.alt ?? "")}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="image" descr="${echapperXml(bloc.alt ?? "")}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4320000" cy="3240000"/></a:xfrm><a:prstGeom prst="rect"/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  };
  const corps = [];
  for (const bloc of blocs) {
    if (bloc.type === "table") {
      const lignes = (bloc.lignes ?? []).map((ligne) => `<w:tr>${ligne.map((cellule) =>
        `<w:tc><w:p>${runXml({ texte: cellule })}</w:p></w:tc>`).join("")}</w:tr>`).join("");
      corps.push(`<w:tbl><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"]
        .map((b) => `<w:${b} w:val="single" w:sz="4"/>`).join("")}</w:tblBorders></w:tblPr>${lignes}</w:tbl>`);
    } else if (bloc.type === "image") corps.push(imageXml(bloc));
    else {
      const pPr = /^h[123]$/.test(bloc.type)
        ? `<w:pPr><w:pStyle w:val="Heading${bloc.type[1]}"/></w:pPr>`
        : bloc.type === "li"
          ? `<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>` : "";
      corps.push(`<w:p>${pPr}${normaliserRuns(bloc.runs).map(runXml).join("")}</w:p>`);
    }
  }
  const extensionsImages = [...new Set([...images.values()].map((i) => i.ext))];
  const typesContenu = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${extensionsImages.map((e) => `<Default Extension="${e}" ContentType="${TYPES_IMAGE[e]}"/>`).join("")}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[1, 2, 3].map((n) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:pPr><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${40 - n * 4}"/></w:rPr></w:style>`).join("")}</w:styles>`;
  const numerotation = `<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const relsDocument = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relations.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${echapperXml(r.cible)}"${r.externe ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
  return ecrireZip([
    { nom: "[Content_Types].xml", donnees: encodeur.encode(typesContenu) },
    { nom: "_rels/.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`) },
    { nom: "docProps/core.xml", donnees: encodeur.encode(`<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${echapperXml(titre ?? "")}</dc:title></cp:coreProperties>`) },
    { nom: "word/document.xml", donnees: encodeur.encode(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${corps.join("")}</w:body></w:document>`) },
    { nom: "word/styles.xml", donnees: encodeur.encode(styles) },
    { nom: "word/numbering.xml", donnees: encodeur.encode(numerotation) },
    { nom: "word/_rels/document.xml.rels", donnees: encodeur.encode(relsDocument) },
    ...[...images.values()].map((i) => ({ nom: i.nom, donnees: i.donnees })),
  ], exigerFflate(fflate));
}

function blocsVersOdt(blocs, fflate, titre) {
  const images = collecterImages(blocs, "Pictures");
  const runXml = (run) => {
    let texte = echapperXml(run.texte).replace(/\n/g, "<text:line-break/>");
    const style = run.gras && run.italique ? "GrasItalique"
      : run.gras ? "Gras" : run.italique ? "Italique" : null;
    if (style) texte = `<text:span text:style-name="${style}">${texte}</text:span>`;
    if (run.lien && lienSur(run.lien)) {
      texte = `<text:a xlink:href="${echapperXml(run.lien)}">${texte}</text:a>`;
    }
    return texte;
  };
  const corps = [];
  for (const bloc of blocs) {
    if (bloc.type === "table") {
      corps.push(`<table:table>${(bloc.lignes ?? []).map((ligne) =>
        `<table:table-row>${ligne.map((c) => `<table:table-cell><text:p>${echapperXml(c)}</text:p></table:table-cell>`).join("")}</table:table-row>`).join("")}</table:table>`);
    } else if (bloc.type === "image") {
      const image = images.get(bloc.src);
      corps.push(image
        ? `<text:p><draw:frame draw:name="Image" svg:width="12cm" svg:height="9cm"><draw:image xlink:href="${image.nom}"/><svg:desc>${echapperXml(bloc.alt ?? "")}</svg:desc></draw:frame></text:p>`
        : `<text:p>[Image${bloc.alt ? ` : ${echapperXml(bloc.alt)}` : ""}]</text:p>`);
    } else if (/^h[123]$/.test(bloc.type)) {
      corps.push(`<text:h text:outline-level="${bloc.type[1]}">${normaliserRuns(bloc.runs).map(runXml).join("")}</text:h>`);
    } else if (bloc.type === "li") {
      corps.push(`<text:list><text:list-item><text:p>${normaliserRuns(bloc.runs).map(runXml).join("")}</text:p></text:list-item></text:list>`);
    } else {
      corps.push(`<text:p>${normaliserRuns(bloc.runs).map(runXml).join("")}</text:p>`);
    }
  }
  const stylesAuto = `<office:automatic-styles>`
    + `<style:style style:name="Gras" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>`
    + `<style:style style:name="Italique" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>`
    + `<style:style style:name="GrasItalique" style:family="text"><style:text-properties fo:font-weight="bold" fo:font-style="italic"/></style:style>`
    + `</office:automatic-styles>`;
  const contenu = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink">${stylesAuto}<office:body><office:text>${corps.join("")}</office:text></office:body></office:document-content>`;
  const manifeste = `<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>${[...images.values()].map((i) => `<manifest:file-entry manifest:full-path="${i.nom}" manifest:media-type="${i.type}"/>`).join("")}</manifest:manifest>`;
  return ecrireZip([
    { nom: "mimetype", donnees: encodeur.encode("application/vnd.oasis.opendocument.text") },
    { nom: "content.xml", donnees: encodeur.encode(contenu) },
    { nom: "meta.xml", donnees: encodeur.encode(`<?xml version="1.0"?><office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><office:meta><dc:title>${echapperXml(titre ?? "")}</dc:title></office:meta></office:document-meta>`) },
    { nom: "META-INF/manifest.xml", donnees: encodeur.encode(manifeste) },
    ...[...images.values()].map((i) => ({ nom: i.nom, donnees: i.donnees })),
  ], exigerFflate(fflate));
}


// Honnêteté des outils de mise en forme, bug du 2026-12-31 : Documents
// proposait titres, gras, listes, etc. dans un .txt, alors que
// l'écriture .txt aplatit tout en texte brut et que la réouverture relit
// du texte brut. Matrice vérifiée par aller-retour enregistrement puis
// réouverture (tests/documents.test.mjs) : tout survit en md, html,
// docx et odt ; en rtf, le tableau devient des lignes tabulées et
// l'image un texte de remplacement ; en txt, tout est aplati, la liste
// réduite à « - texte ». L'interface ne propose donc que les outils qui
// survivent au format du document ouvert.
export function outilsTexteRiche(ext) {
  const format = extensionDocument(ext);
  const tous = {
    gras: true, italique: true, titre: true, liste: true,
    lien: true, tableau: true, image: true, note: "",
  };
  if (format === "txt") {
    return {
      gras: false, italique: false, titre: false, liste: false,
      lien: false, tableau: false, image: false,
      note: "Texte brut (.txt) : aucune mise en forme n'est conservée. "
        + "Enregistrez en .md ou .docx pour conserver titres, gras, "
        + "italique, listes, liens, tableaux et images.",
    };
  }
  if (format === "rtf") {
    return {
      ...tous, tableau: false, image: false,
      note: "RTF : tableaux et images ne sont pas conservés à la "
        + "réouverture dans Documents. Enregistrez en .md ou .docx "
        + "pour les conserver.",
    };
  }
  return tous;
}

// Ce qui serait perdu en écrivant ces blocs dans ce format, en libellés
// lisibles pour l'avertissement avant enregistrement. Jamais de perte
// silencieuse : l'application demande, l'utilisateur choisit.
export function pertesMiseEnForme(blocs, ext) {
  const format = extensionDocument(ext);
  if (format !== "txt" && format !== "rtf") return [];
  const pertes = [];
  const liste = blocs ?? [];
  const aRun = (predicat) => liste.some((bloc) =>
    (bloc.runs ?? []).some(predicat));
  if (format === "txt") {
    if (liste.some((bloc) => /^h[123]$/.test(bloc.type))) pertes.push("titres");
    if (aRun((run) => run.gras)) pertes.push("gras");
    if (aRun((run) => run.italique)) pertes.push("italique");
    if (aRun((run) => run.lien)) pertes.push("liens");
    if (liste.some((bloc) => bloc.type === "li")) {
      pertes.push("listes (réduites à « - texte »)");
    }
  }
  if (liste.some((bloc) => bloc.type === "table")) pertes.push("tableaux");
  if (liste.some((bloc) => bloc.type === "image")) pertes.push("images");
  return pertes;
}

export function ecrireTexteRiche(blocs, ext, fflate, { titre = "" } = {}) {
  const format = extensionDocument(ext);
  const liste = blocs ?? [];
  if (liste.length > LIMITES_DOCUMENTS.blocs) throw new Error("Document trop long.");
  switch (format) {
    case "docx": return blocsVersDocx(liste, fflate, titre);
    case "odt": return blocsVersOdt(liste, fflate, titre);
    case "epub": return creerEpubDepuisBlocs(liste, { titre: titre || "Document" }, fflate);
    case "rtf": return encodeur.encode(blocsVersRtf(liste, titre));
    case "md": case "markdown":
      return encodeur.encode(blocsVersMarkdown(liste));
    case "html": case "htm":
      return encodeur.encode(`<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8">`
        + `<title>${echapperXml(titre || "Document")}</title></head><body>\n`
        + `${blocsVersHtml(liste)}\n</body></html>\n`);
    case "txt":
      return encodeur.encode(liste.map((bloc) => bloc.type === "li"
          ? `- ${texteRuns(bloc.runs)}` : texteBlocs([bloc])).join("\n\n") + "\n");
    default: throw new Error(`Texte riche non pris en charge : ${ext}`);
  }
}

// ---------- Tableur : références et grilles ----------

export function colonneVersLettres(colonne) {
  let n = colonne + 1;
  let lettres = "";
  while (n > 0) {
    lettres = String.fromCharCode(65 + ((n - 1) % 26)) + lettres;
    n = Math.floor((n - 1) / 26);
  }
  return lettres;
}

export function lettresVersColonne(lettres) {
  let n = 0;
  for (const c of String(lettres).toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

export function refCellule(colonne, ligne) {
  return `${colonneVersLettres(colonne)}${ligne + 1}`;
}

// "B12" ou "$B$12" -> { colonne, ligne } (0-based) ; null si invalide.
export function analyserRef(ref) {
  const m = String(ref ?? "").match(/^\$?([A-Za-z]{1,3})\$?([1-9]\d*)$/);
  if (!m) return null;
  const colonne = lettresVersColonne(m[1]);
  const ligne = Number(m[2]) - 1;
  return colonne <= 16383 && ligne <= 1048575 ? { colonne, ligne } : null;
}

export function grilleVersFeuille(lignes, nom = "Feuille1") {
  const cellules = {};
  (lignes ?? []).forEach((ligne, i) => {
    (ligne ?? []).forEach((valeur, j) => {
      if (valeur === "" || valeur === null || valeur === undefined) return;
      cellules[refCellule(j, i)] = typeof valeur === "string" && valeur.startsWith("=")
        ? { valeur: null, formule: valeur } : { valeur };
    });
  });
  return { nom, cellules };
}

export function feuilleVersGrille(feuille, { formules = false } = {}) {
  let maxLigne = -1, maxColonne = -1;
  const positions = [];
  for (const ref of Object.keys(feuille?.cellules ?? {})) {
    const pos = analyserRef(ref);
    if (!pos) continue;
    positions.push([pos, feuille.cellules[ref]]);
    maxLigne = Math.max(maxLigne, pos.ligne);
    maxColonne = Math.max(maxColonne, pos.colonne);
  }
  const grille = Array.from({ length: maxLigne + 1 },
    () => Array(maxColonne + 1).fill(""));
  for (const [pos, cellule] of positions) {
    grille[pos.ligne][pos.colonne] = formules && cellule.formule
      ? cellule.formule : (cellule.valeur ?? "");
  }
  return grille;
}

function nombreDepuisTexte(texte, virguleDecimale = false) {
  const propre = String(texte).trim();
  const motif = virguleDecimale
    ? /^-?(0|[1-9]\d*)(,\d+)?([eE][+-]?\d+)?$/
    : /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
  if (!motif.test(propre)) return null;
  const nombre = Number(propre.replace(",", "."));
  return Number.isFinite(nombre) ? nombre : null;
}

function celluleDepuisTexte(texte, virguleDecimale = false) {
  const propre = String(texte ?? "");
  if (propre.startsWith("=") && propre.length > 1) return { valeur: null, formule: propre };
  const nombre = nombreDepuisTexte(propre, virguleDecimale);
  if (nombre !== null) return { valeur: nombre };
  if (/^(vrai|true)$/i.test(propre.trim())) return { valeur: true };
  if (/^(faux|false)$/i.test(propre.trim())) return { valeur: false };
  return { valeur: propre };
}

// ---------- CSV / TSV maison (guillemets, retours dans les champs) ----------

export function analyserCsv(texte, delimiteur = ",") {
  const lignes = [];
  let ligne = [], champ = "", dansGuillemets = false;
  const source = String(texte).replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (dansGuillemets) {
      if (c === '"') {
        if (source[i + 1] === '"') { champ += '"'; i++; }
        else dansGuillemets = false;
      } else champ += c;
    } else if (c === '"' && champ === "") dansGuillemets = true;
    else if (c === delimiteur) { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && source[i + 1] === "\n") i++;
      ligne.push(champ); champ = "";
      lignes.push(ligne); ligne = [];
    } else champ += c;
  }
  if (champ !== "" || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  while (lignes.length && lignes[lignes.length - 1].every((c) => c === "")) lignes.pop();
  if (lignes.length > 100000) throw new Error("Tableur trop grand.");
  return lignes;
}

function lignesVersCsv(lignes, delimiteur) {
  const champ = (valeur) => {
    const texte = valeur === null || valeur === undefined ? ""
      : typeof valeur === "boolean" ? (valeur ? "VRAI" : "FAUX") : String(valeur);
    return new RegExp(`["${delimiteur === "\t" ? "\\t" : delimiteur}\\r\\n]`).test(texte)
      ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  return lignes.map((ligne) => ligne.map(champ).join(delimiteur)).join("\n") + "\n";
}

// ---------- Tableur : lecture xlsx / ods / csv ----------

function texteChainePartagee(noeud) {
  return descendants(noeud, "t").map((t) => texteNoeud(t)).join("");
}

function tableurDepuisXlsx(fichiers) {
  const chaines = [];
  const xmlChaines = texteZip(fichiers, "xl/sharedStrings.xml");
  if (xmlChaines) {
    for (const si of enfantsNom(analyserBalisage(xmlChaines), "sst")[0]?.enfants
      ?? descendants(analyserBalisage(xmlChaines), "si")) {
      chaines.push(texteChainePartagee(si));
    }
  }
  const relations = lireRelations(fichiers, "xl/_rels/workbook.xml.rels", "xl");
  const classeur = analyserBalisage(texteZip(fichiers, "xl/workbook.xml", true));
  const feuillesXml = descendants(classeur, "sheet");
  const feuilles = [];
  let totalCellules = 0;
  const formulesPartagees = new Map(); // si -> {formule, ref}
  for (const feuilleXml of feuillesXml) {
    const nom = feuilleXml.attributs.name ?? `Feuille${feuilles.length + 1}`;
    const rel = relations.get(attribut(feuilleXml, "r:id"));
    const chemin = rel?.cible
      ?? `xl/worksheets/sheet${feuilles.length + 1}.xml`;
    const racine = analyserBalisage(texteZip(fichiers, chemin, true));
    const cellules = {};
    for (const ligneXml of descendants(racine, "row")) {
      let colonneAuto = 0;
      for (const c of enfantsNom(ligneXml, "c")) {
        const ref = (c.attributs.r ?? refCellule(colonneAuto,
          (Number(ligneXml.attributs.r) || 1) - 1)).toUpperCase();
        const pos = analyserRef(ref);
        if (!pos) continue;
        colonneAuto = pos.colonne + 1;
        const type = c.attributs.t ?? "n";
        const f = premierEnfant(c, "f");
        const v = premierEnfant(c, "v");
        const is = premierEnfant(c, "is");
        let valeur = null;
        if (type === "s") valeur = chaines[Number(texteNoeud(v))] ?? "";
        else if (type === "inlineStr") valeur = is ? texteChainePartagee(is) : "";
        else if (type === "str" || type === "e") valeur = texteNoeud(v);
        else if (type === "b") valeur = texteNoeud(v) === "1" || /true/i.test(texteNoeud(v));
        else if (v) {
          const nombre = Number(texteNoeud(v));
          valeur = Number.isFinite(nombre) ? nombre : texteNoeud(v);
        }
        let formule = null;
        if (f) {
          const texteFormule = texteNoeud(f).trim();
          const si = f.attributs.si;
          if (texteFormule) {
            formule = `=${texteFormule}`;
            if (f.attributs.t === "shared" && si !== undefined) {
              formulesPartagees.set(si, { formule, ref });
            }
          } else if (f.attributs.t === "shared" && formulesPartagees.has(si)) {
            formule = translaterFormule(formulesPartagees.get(si), ref);
          }
        }
        if (valeur === null && !formule) continue;
        if (valeur === "" && !formule) continue;
        cellules[ref] = formule ? { valeur, formule } : { valeur };
        if (++totalCellules > LIMITES_DOCUMENTS.cellules) {
          throw new Error("Tableur trop grand.");
        }
      }
    }
    feuilles.push({ nom, cellules });
  }
  if (!feuilles.length) throw new Error("Classeur xlsx sans feuille.");
  return { feuilles };
}

// Décale les références relatives d'une formule partagée xlsx.
function translaterFormule({ formule, ref: refOrigine }, refCible) {
  const origine = analyserRef(refOrigine);
  const cible = analyserRef(refCible);
  if (!origine || !cible) return formule;
  const dColonne = cible.colonne - origine.colonne;
  const dLigne = cible.ligne - origine.ligne;
  return formule.replace(/(\$?)([A-Za-z]{1,3})(\$?)(\d+)/g,
    (tout, dollarColonne, lettres, dollarLigne, numero) => {
      const colonne = lettresVersColonne(lettres) + (dollarColonne ? 0 : dColonne);
      const ligne = Number(numero) - 1 + (dollarLigne ? 0 : dLigne);
      return colonne < 0 || ligne < 0 ? "#REF!"
        : `${dollarColonne}${colonneVersLettres(colonne)}${dollarLigne}${ligne + 1}`;
    });
}

function formuleOdsVersInterne(formule) {
  let propre = String(formule).replace(/^(?:of|oooc|msoxl):=/, "=");
  if (!propre.startsWith("=")) propre = `=${propre}`;
  // [.A1:.B3] -> A1:B3 ; [$Feuille.A1] -> Feuille!A1 ; ; -> ,
  const ref = String.raw`\$?[A-Za-z]{1,3}\$?\d+`;
  propre = propre.replace(new RegExp(String.raw`\[\.(${ref})(?::\.(${ref}))?\]`, "g"),
    (_, debut, fin) => fin ? `${debut}:${fin}` : debut);
  propre = propre.replace(
    new RegExp(String.raw`\[\$?([^\].:]+)\.(${ref})(?::(?:\$?[^\].:]+\.)?(${ref}))?\]`, "g"),
    (_, feuille, debut, fin) => `${feuille}!${debut}${fin ? `:${fin}` : ""}`);
  propre = propre.replace(/\[\.([^\]]+)\]/g, "$1");
  return propre.replace(/;/g, ",");
}

function tableurDepuisOds(fichiers) {
  const racine = analyserBalisage(texteZip(fichiers, "content.xml", true));
  const feuilles = [];
  let totalCellules = 0;
  for (const table of descendants(racine, "table:table")) {
    // Évite les tables imbriquées comptées deux fois : seules celles
    // sous office:spreadsheet comptent, descendants les trouve toutes ;
    // les tables de texte riche n'existent pas dans un ods.
    const nom = attribut(table, "table:name") ?? `Feuille${feuilles.length + 1}`;
    const cellules = {};
    let ligneIndex = 0;
    const lignesXml = [];
    const collecterLignes = (noeud) => {
      for (const enfant of noeud.enfants ?? []) {
        if (enfant.nom === "table:table-row") lignesXml.push(enfant);
        else if (enfant.nom !== "table:table") collecterLignes(enfant);
      }
    };
    collecterLignes(table);
    for (const ligneXml of lignesXml) {
      const repetitions = Math.min(
        Number(attribut(ligneXml, "table:number-rows-repeated")) || 1, 1048576);
      let colonneIndex = 0;
      const cellulesLigne = [];
      for (const c of ligneXml.enfants ?? []) {
        if (c.nom !== "table:table-cell" && c.nom !== "table:covered-table-cell") continue;
        const repetitionsColonne = Math.min(
          Number(attribut(c, "table:number-columns-repeated")) || 1, 16384);
        if (c.nom === "table:table-cell") {
          const typeValeur = attribut(c, "office:value-type");
          const formuleBrute = attribut(c, "table:formula");
          let valeur = null;
          if (typeValeur === "float" || typeValeur === "percentage"
            || typeValeur === "currency") {
            const nombre = Number(attribut(c, "office:value"));
            valeur = Number.isFinite(nombre) ? nombre : null;
          } else if (typeValeur === "boolean") {
            valeur = attribut(c, "office:boolean-value") === "true";
          } else if (typeValeur === "date") {
            valeur = attribut(c, "office:date-value") ?? null;
          } else {
            const texte = enfantsNom(c, "text:p")
              .map((p) => texteNoeud(p)).join("\n");
            valeur = texte === "" ? null : texte;
          }
          if (valeur !== null || formuleBrute) {
            cellulesLigne.push({ colonne: colonneIndex, valeur,
              formule: formuleBrute ? formuleOdsVersInterne(formuleBrute) : null });
          }
        }
        colonneIndex += repetitionsColonne;
        if (colonneIndex > 16384) break;
      }
      // Lignes répétées vides (LibreOffice en met ~1 million) : on
      // avance l'index sans rien matérialiser.
      if (cellulesLigne.length) {
        for (let r = 0; r < Math.min(repetitions, 10000); r++) {
          for (const cellule of cellulesLigne) {
            cellules[refCellule(cellule.colonne, ligneIndex + r)] = cellule.formule
              ? { valeur: cellule.valeur, formule: cellule.formule }
              : { valeur: cellule.valeur };
            if (++totalCellules > LIMITES_DOCUMENTS.cellules) {
              throw new Error("Tableur trop grand.");
            }
          }
        }
      }
      ligneIndex += repetitions;
      if (ligneIndex > 1048576) break;
    }
    feuilles.push({ nom, cellules });
  }
  if (!feuilles.length) throw new Error("Classeur ods sans feuille.");
  return { feuilles };
}

export function lireTableur(octets, ext, fflate, papaOuOptions) {
  const format = extensionDocument(ext);
  const donnees = versOctets(octets);
  if (format === "xlsx") return tableurDepuisXlsx(ouvrirZip(donnees, fflate));
  if (format === "ods") return tableurDepuisOds(ouvrirZip(donnees, fflate));
  if (format === "csv" || format === "tsv") {
    const texte = versTexte(donnees);
    const Papa = papaOuOptions?.parse ? papaOuOptions : papaOuOptions?.Papa;
    let lignes;
    let delimiteur = format === "tsv" ? "\t" : ",";
    if (format === "csv") {
      const premiereLigne = texte.split(/\r?\n/)[0] ?? "";
      if ((premiereLigne.match(/;/g) ?? []).length
        > (premiereLigne.match(/,/g) ?? []).length) delimiteur = ";";
    }
    if (Papa?.parse) {
      lignes = Papa.parse(texte, { delimiter: delimiteur }).data
        .filter((l) => l.some((c) => String(c).trim() !== ""));
    } else lignes = analyserCsv(texte, delimiteur);
    const virguleDecimale = delimiteur === ";";
    const feuille = { nom: "Feuille1", cellules: {} };
    lignes.forEach((ligne, i) => ligne.forEach((champ, j) => {
      if (String(champ ?? "") === "") return;
      feuille.cellules[refCellule(j, i)] = celluleDepuisTexte(champ, virguleDecimale);
    }));
    const modele = { feuilles: [feuille] };
    recalculer(modele);
    return modele;
  }
  throw new Error(`Tableur non pris en charge : ${ext}`);
}

// ---------- Formules ----------

class ErreurFormule extends Error {
  constructor(code) { super(code); this.code = code; }
}

const NOMS_FONCTIONS = {
  SOMME: "SUM", MOYENNE: "AVERAGE", NB: "COUNT", NBVAL: "COUNTA",
  SI: "IF", ET: "AND", OU: "OR", NON: "NOT", ARRONDI: "ROUND",
  RACINE: "SQRT", PUISSANCE: "POWER", CONCATENER: "CONCAT",
};

function jetonsFormule(formule) {
  const source = String(formule).trim().replace(/^=/, "");
  const virguleDecimale = source.includes(";");
  const jetons = [];
  let i = 0;
  while (i < source.length) {
    const reste = source.slice(i);
    let m;
    if (/^\s/.test(reste)) { i++; continue; }
    if ((m = reste.match(/^(?:\d+(?:[.,]\d+)?|\.\d+)(?:[eE][+-]?\d+)?/))
      && !(reste[m[0].length] === "," && !virguleDecimale && m[0].includes(","))) {
      // Sans « ; », la virgule sépare les arguments : 1,5 = deux nombres.
      let texteNombre = m[0];
      if (!virguleDecimale && texteNombre.includes(",")) {
        texteNombre = texteNombre.split(",")[0];
      }
      jetons.push({ type: "nombre", valeur: Number(texteNombre.replace(",", ".")) });
      i += texteNombre.length;
      continue;
    }
    if ((m = reste.match(/^"((?:[^"]|"")*)"/))) {
      jetons.push({ type: "chaine", valeur: m[1].replace(/""/g, '"') });
      i += m[0].length;
      continue;
    }
    // Référence, éventuellement préfixée par une feuille et en plage.
    if ((m = reste.match(/^(?:('[^']+'|[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*)!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?/))
      && reste[m[0].length] !== "(") {
      const feuille = m[1] ? m[1].replace(/^'|'$/g, "") : null;
      const debut = analyserRef(m[2]);
      if (!debut) throw new ErreurFormule("#REF!");
      if (m[3]) {
        const fin = analyserRef(m[3]);
        if (!fin) throw new ErreurFormule("#REF!");
        jetons.push({ type: "plage", feuille, debut, fin });
      } else {
        jetons.push({ type: "ref", feuille,
          ref: refCellule(debut.colonne, debut.ligne) });
      }
      i += m[0].length;
      continue;
    }
    if ((m = reste.match(/^[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*/))) {
      jetons.push({ type: "ident", valeur: m[0].toUpperCase() });
      i += m[0].length;
      continue;
    }
    if ((m = reste.match(/^(<=|>=|<>|[+\-*/^&=<>(),;:%])/))) {
      jetons.push({ type: m[1] === ";" ? "," : m[1], valeur: m[1] });
      i += m[0].length;
      continue;
    }
    throw new ErreurFormule("#NOM?");
  }
  return jetons;
}

function analyserFormule(formule) {
  const jetons = jetonsFormule(formule);
  let position = 0;
  const voir = () => jetons[position];
  const prendre = (type) => {
    if (voir()?.type === type) { position++; return true; }
    return false;
  };
  const attendre = (type) => {
    if (!prendre(type)) throw new ErreurFormule("#VALEUR!");
  };

  function comparaison() {
    let gauche = concatenation();
    while (["=", "<>", "<", ">", "<=", ">="].includes(voir()?.type)) {
      const op = jetons[position++].type;
      gauche = { type: "binaire", op, gauche, droite: concatenation() };
    }
    return gauche;
  }
  function concatenation() {
    let gauche = addition();
    while (prendre("&")) {
      gauche = { type: "binaire", op: "&", gauche, droite: addition() };
    }
    return gauche;
  }
  function addition() {
    let gauche = multiplication();
    while (voir()?.type === "+" || voir()?.type === "-") {
      const op = jetons[position++].type;
      gauche = { type: "binaire", op, gauche, droite: multiplication() };
    }
    return gauche;
  }
  function multiplication() {
    let gauche = puissance();
    while (voir()?.type === "*" || voir()?.type === "/") {
      const op = jetons[position++].type;
      gauche = { type: "binaire", op, gauche, droite: puissance() };
    }
    return gauche;
  }
  function puissance() {
    const base = unaire();
    if (prendre("^")) return { type: "binaire", op: "^", gauche: base, droite: puissance() };
    return base;
  }
  function unaire() {
    if (prendre("-")) return { type: "unaire", op: "-", operande: unaire() };
    if (prendre("+")) return unaire();
    let noeud = primaire();
    while (prendre("%")) noeud = { type: "unaire", op: "%", operande: noeud };
    return noeud;
  }
  function primaire() {
    const jeton = voir();
    if (!jeton) throw new ErreurFormule("#VALEUR!");
    if (jeton.type === "nombre" || jeton.type === "chaine") {
      position++;
      return { type: "valeur", valeur: jeton.valeur };
    }
    if (jeton.type === "ref" || jeton.type === "plage") {
      position++;
      return jeton;
    }
    if (jeton.type === "(") {
      position++;
      const noeud = comparaison();
      attendre(")");
      return noeud;
    }
    if (jeton.type === "ident") {
      position++;
      if (prendre("(")) {
        const args = [];
        if (!prendre(")")) {
          do { args.push(comparaison()); } while (prendre(","));
          attendre(")");
        }
        return { type: "fonction",
          nom: NOMS_FONCTIONS[jeton.valeur] ?? jeton.valeur, args };
      }
      if (jeton.valeur === "VRAI" || jeton.valeur === "TRUE") {
        return { type: "valeur", valeur: true };
      }
      if (jeton.valeur === "FAUX" || jeton.valeur === "FALSE") {
        return { type: "valeur", valeur: false };
      }
      throw new ErreurFormule("#NOM?");
    }
    throw new ErreurFormule("#VALEUR!");
  }

  const arbre = comparaison();
  if (position !== jetons.length) throw new ErreurFormule("#VALEUR!");
  return arbre;
}

function versNombre(valeur) {
  if (valeur === null || valeur === undefined || valeur === "") return 0;
  if (typeof valeur === "boolean") return valeur ? 1 : 0;
  if (typeof valeur === "number") return valeur;
  const nombre = nombreDepuisTexte(valeur)
    ?? nombreDepuisTexte(String(valeur).replace(",", "."), false);
  if (nombre === null) throw new ErreurFormule("#VALEUR!");
  return nombre;
}

function versTexteFormule(valeur) {
  if (valeur === null || valeur === undefined) return "";
  if (typeof valeur === "boolean") return valeur ? "VRAI" : "FAUX";
  return String(valeur);
}

function versBooleen(valeur) {
  if (typeof valeur === "boolean") return valeur;
  if (typeof valeur === "number") return valeur !== 0;
  if (/^(vrai|true)$/i.test(String(valeur).trim())) return true;
  if (/^(faux|false)$/i.test(String(valeur).trim())) return false;
  throw new ErreurFormule("#VALEUR!");
}

// Résout une référence via obtenirCellule ; si la cellule retournée a
// une formule, elle est évaluée récursivement (cycles détectés par
// l'ensemble visites, clés « Feuille!A1 » en majuscules).
function valeurRef(feuille, ref, env) {
  const feuilleEffective = feuille ?? env.feuille ?? null;
  const cle = `${feuilleEffective ? `${feuilleEffective}!` : ""}${ref}`.toUpperCase();
  if (env.visites.has(cle)) throw new ErreurFormule("#CYCLE!");
  const demande = feuilleEffective && (feuille || env.feuille)
    ? `${feuilleEffective}!${ref}` : ref;
  const cellule = env.obtenir(demande, env.visites);
  if (cellule && typeof cellule === "object" && cellule.formule) {
    env.visites.add(cle);
    try {
      return evaluerArbre(analyserFormule(cellule.formule), {
        ...env,
        feuille: cellule.feuille ?? feuilleEffective,
      });
    } finally {
      env.visites.delete(cle);
    }
  }
  if (cellule && typeof cellule === "object" && "valeur" in cellule) {
    return cellule.valeur;
  }
  return cellule ?? null;
}

function valeursPlage(noeud, env) {
  const c1 = Math.min(noeud.debut.colonne, noeud.fin.colonne);
  const c2 = Math.max(noeud.debut.colonne, noeud.fin.colonne);
  const l1 = Math.min(noeud.debut.ligne, noeud.fin.ligne);
  const l2 = Math.max(noeud.debut.ligne, noeud.fin.ligne);
  if ((c2 - c1 + 1) * (l2 - l1 + 1) > LIMITES_DOCUMENTS.cellules) {
    throw new ErreurFormule("#REF!");
  }
  const valeurs = [];
  for (let l = l1; l <= l2; l++) {
    for (let c = c1; c <= c2; c++) {
      valeurs.push(valeurRef(noeud.feuille, refCellule(c, l), env));
    }
  }
  return valeurs;
}

function evaluerArbre(noeud, env) {
  switch (noeud.type) {
    case "valeur": return noeud.valeur;
    case "ref": return valeurRef(noeud.feuille, noeud.ref, env);
    case "plage": throw new ErreurFormule("#VALEUR!");
    case "unaire": {
      const valeur = versNombre(evaluerArbre(noeud.operande, env));
      return noeud.op === "-" ? -valeur : valeur / 100;
    }
    case "binaire": {
      if (noeud.op === "&") {
        return versTexteFormule(evaluerArbre(noeud.gauche, env))
          + versTexteFormule(evaluerArbre(noeud.droite, env));
      }
      const gauche = evaluerArbre(noeud.gauche, env);
      const droite = evaluerArbre(noeud.droite, env);
      if (["=", "<>", "<", ">", "<=", ">="].includes(noeud.op)) {
        const a = typeof gauche === "string" && typeof droite === "string"
          ? gauche.toLowerCase() : gauche;
        const b = typeof gauche === "string" && typeof droite === "string"
          ? droite.toLowerCase() : droite;
        const na = typeof a === "string" ? a : versNombre(a);
        const nb = typeof b === "string" ? b : versNombre(b);
        switch (noeud.op) {
          case "=": return na === nb;
          case "<>": return na !== nb;
          case "<": return na < nb;
          case ">": return na > nb;
          case "<=": return na <= nb;
          default: return na >= nb;
        }
      }
      const a = versNombre(gauche);
      const b = versNombre(droite);
      switch (noeud.op) {
        case "+": return a + b;
        case "-": return a - b;
        case "*": return a * b;
        case "/":
          if (b === 0) throw new ErreurFormule("#DIV/0!");
          return a / b;
        case "^": return a ** b;
        default: throw new ErreurFormule("#VALEUR!");
      }
    }
    case "fonction": return evaluerFonction(noeud, env);
    default: throw new ErreurFormule("#VALEUR!");
  }
}

function evaluerFonction(noeud, env) {
  const { nom, args } = noeud;
  if (nom === "IF") {
    if (args.length < 2) throw new ErreurFormule("#VALEUR!");
    return versBooleen(evaluerArbre(args[0], env))
      ? evaluerArbre(args[1], env)
      : (args[2] ? evaluerArbre(args[2], env) : false);
  }
  const valeurs = [];
  for (const arg of args) {
    if (arg.type === "plage") valeurs.push(...valeursPlage(arg, env));
    else valeurs.push(evaluerArbre(arg, env));
  }
  const nombres = valeurs
    .filter((v) => v !== null && v !== undefined && v !== ""
      && typeof v !== "boolean")
    .map((v) => (typeof v === "number" ? v : nombreDepuisTexte(v)))
    .filter((v) => v !== null);
  switch (nom) {
    case "SUM": return nombres.reduce((s, n) => s + n, 0);
    case "AVERAGE":
      if (!nombres.length) throw new ErreurFormule("#DIV/0!");
      return nombres.reduce((s, n) => s + n, 0) / nombres.length;
    case "MIN": return nombres.length ? Math.min(...nombres) : 0;
    case "MAX": return nombres.length ? Math.max(...nombres) : 0;
    case "COUNT": return nombres.length;
    case "COUNTA":
      return valeurs.filter((v) => v !== null && v !== undefined && v !== "").length;
    case "AND": return valeurs.every(versBooleen);
    case "OR": return valeurs.some(versBooleen);
    case "NOT": return !versBooleen(valeurs[0]);
    case "ABS": return Math.abs(versNombre(valeurs[0]));
    case "ROUND": {
      const decimales = valeurs[1] === undefined ? 0 : versNombre(valeurs[1]);
      const facteur = 10 ** decimales;
      return Math.round(versNombre(valeurs[0]) * facteur) / facteur;
    }
    case "SQRT": {
      const n = versNombre(valeurs[0]);
      if (n < 0) throw new ErreurFormule("#NOMBRE!");
      return Math.sqrt(n);
    }
    case "POWER": return versNombre(valeurs[0]) ** versNombre(valeurs[1]);
    case "CONCAT": return valeurs.map(versTexteFormule).join("");
    default: throw new ErreurFormule("#NOM?");
  }
}

// obtenirCellule(ref, visites) -> valeur, ou { valeur, formule?, feuille? }.
// Retourne un nombre/chaîne/booléen, ou un code d'erreur lisible
// (« #DIV/0! », « #VALEUR! », « #REF! », « #NOM? », « #CYCLE! »...).
export function evaluerFormule(formule, obtenirCellule = () => null,
  visites = new Set()) {
  try {
    const resultat = evaluerArbre(analyserFormule(formule), {
      obtenir: obtenirCellule, visites, feuille: null,
    });
    if (typeof resultat === "number" && !Number.isFinite(resultat)) {
      return "#NOMBRE!";
    }
    return resultat;
  } catch (erreur) {
    if (erreur instanceof ErreurFormule) return erreur.code;
    throw erreur;
  }
}

// Recalcule les valeurs des cellules à formule, en place. Accepte une
// feuille seule ou le modèle complet { feuilles } (références entre
// feuilles « Autre!A1 » alors résolues).
export function recalculer(feuilleOuModele) {
  const feuilles = feuilleOuModele?.feuilles ?? [feuilleOuModele];
  const parNom = new Map(feuilles.map((f) => [f.nom.toLowerCase(), f]));
  const obtenir = (demande) => {
    const separateur = demande.lastIndexOf("!");
    let feuille = feuilles[0];
    let ref = demande;
    if (separateur !== -1) {
      feuille = parNom.get(demande.slice(0, separateur).toLowerCase());
      ref = demande.slice(separateur + 1);
      if (!feuille) throw new ErreurFormule("#REF!");
    }
    const cellule = feuille.cellules[ref.toUpperCase()];
    return cellule ? { ...cellule, feuille: feuille.nom } : null;
  };
  for (const feuille of feuilles) {
    for (const [ref, cellule] of Object.entries(feuille.cellules)) {
      if (!cellule.formule) continue;
      // obtenir doit viser la feuille courante par défaut.
      const obtenirLocal = (demande, visites) => demande.includes("!")
        ? obtenir(demande, visites)
        : obtenir(`${feuille.nom}!${demande}`, visites);
      cellule.valeur = evaluerFormule(cellule.formule, obtenirLocal,
        new Set([`${feuille.nom}!${ref}`.toUpperCase()]));
    }
  }
  return feuilleOuModele;
}

// Tri et filtre purs sur des grilles (tableaux de lignes).
export function trierLignes(lignes, colonne = 0,
  { decroissant = false, entete = false } = {}) {
  const [premiere, ...reste] = lignes ?? [];
  const corps = entete ? reste : (lignes ?? []);
  const triees = [...corps].sort((a, b) => {
    const va = a?.[colonne] ?? "";
    const vb = b?.[colonne] ?? "";
    if (va === "" && vb !== "") return 1; // vides toujours en dernier
    if (vb === "" && va !== "") return -1;
    const na = typeof va === "number" ? va : nombreDepuisTexte(va);
    const nb = typeof vb === "number" ? vb : nombreDepuisTexte(vb);
    const comparaison = na !== null && nb !== null
      ? na - nb
      : String(va).localeCompare(String(vb), "fr", { numeric: true });
    return decroissant ? -comparaison : comparaison;
  });
  return entete && premiere ? [premiere, ...triees] : triees;
}

export function filtrerLignes(lignes, critere) {
  const predicat = typeof critere === "function" ? critere
    : (ligne) => {
      const valeur = ligne?.[critere?.colonne ?? 0] ?? "";
      if (critere?.egal !== undefined) return String(valeur) === String(critere.egal);
      return String(valeur).toLowerCase()
        .includes(String(critere?.contient ?? "").toLowerCase());
    };
  return (lignes ?? []).filter((ligne, i) => predicat(ligne, i));
}

// ---------- Tableur : écriture ----------

function nomFeuilleSur(nom, index, dejaVus) {
  let propre = String(nom || `Feuille${index + 1}`)
    .replace(/[\[\]:*?/\\]/g, " ").trim().slice(0, 31) || `Feuille${index + 1}`;
  let candidat = propre;
  let suffixe = 2;
  while (dejaVus.has(candidat.toLowerCase())) {
    candidat = `${propre.slice(0, 28)} ${suffixe++}`;
  }
  dejaVus.add(candidat.toLowerCase());
  return candidat;
}

// Formule interne -> xlsx : noms anglais, « ; » devient « , ».
function formuleVersXlsx(formule) {
  return String(formule).replace(/^=/, "")
    .replace(/\b(SOMME|MOYENNE|NBVAL|NB|SI|ET|OU|NON|ARRONDI|RACINE|PUISSANCE|CONCATENER)\s*\(/gi,
      (_, nom) => `${NOMS_FONCTIONS[nom.toUpperCase()]}(`)
    .replace(/;/g, ",");
}

// Formule interne -> ods : noms anglais, séparateur « ; », références
// entre crochets [.A1:.B3] / [$Feuille.A1].
function formuleVersOds(formule) {
  let propre = formuleVersXlsx(formule).replace(/,/g, ";");
  propre = propre.replace(/(?:('[^']+'|[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*)!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?/g,
    (tout, feuille, debut, fin) => {
      const normaliser = (ref) => ref.replace(/^(\$?)([A-Za-z]+)(\$?)(\d+)$/,
        (_, d1, lettres, d2, numero) => `${d1}${lettres.toUpperCase()}${d2}${numero}`);
      const prefixe = feuille ? `$${feuille.replace(/^'|'$/g, "")}.` : ".";
      return `[${prefixe}${normaliser(debut)}${fin ? `:.${normaliser(fin)}` : ""}]`;
    });
  return `of:=${propre}`;
}

function tableurVersXlsx(modele, fflate) {
  const dejaVus = new Set();
  const feuilles = modele.feuilles.map((feuille, i) => ({
    ...feuille, nom: nomFeuilleSur(feuille.nom, i, dejaVus),
  }));
  const entrees = [];
  feuilles.forEach((feuille, index) => {
    const lignes = new Map();
    for (const [ref, cellule] of Object.entries(feuille.cellules)) {
      const pos = analyserRef(ref);
      if (!pos) continue;
      if (!lignes.has(pos.ligne)) lignes.set(pos.ligne, []);
      lignes.get(pos.ligne).push([pos.colonne, ref.toUpperCase(), cellule]);
    }
    const corps = [...lignes.entries()].sort((a, b) => a[0] - b[0])
      .map(([ligne, cellules]) => `<row r="${ligne + 1}">${cellules
        .sort((a, b) => a[0] - b[0]).map(([, ref, cellule]) => {
          const formule = cellule.formule
            ? `<f>${echapperXml(formuleVersXlsx(cellule.formule))}</f>` : "";
          const valeur = cellule.valeur;
          if (typeof valeur === "number" && Number.isFinite(valeur)) {
            return `<c r="${ref}">${formule}<v>${valeur}</v></c>`;
          }
          if (typeof valeur === "boolean") {
            return `<c r="${ref}" t="b">${formule}<v>${valeur ? 1 : 0}</v></c>`;
          }
          if (valeur === null || valeur === undefined || valeur === "") {
            return formule ? `<c r="${ref}">${formule}</c>` : "";
          }
          return formule
            ? `<c r="${ref}" t="str">${formule}<v>${echapperXml(valeur)}</v></c>`
            : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${echapperXml(valeur)}</t></is></c>`;
        }).join("")}</row>`).join("");
    entrees.push({ nom: `xl/worksheets/sheet${index + 1}.xml`,
      donnees: encodeur.encode(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${corps}</sheetData></worksheet>`) });
  });
  const typesContenu = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`;
  const classeur = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${feuilles.map((f, i) => `<sheet name="${echapperXml(f.nom)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`;
  return ecrireZip([
    { nom: "[Content_Types].xml", donnees: encodeur.encode(typesContenu) },
    { nom: "_rels/.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { nom: "xl/workbook.xml", donnees: encodeur.encode(classeur) },
    { nom: "xl/_rels/workbook.xml.rels", donnees: encodeur.encode(rels) },
    ...entrees,
  ], exigerFflate(fflate));
}

function tableurVersOds(modele, fflate) {
  const dejaVus = new Set();
  const tables = modele.feuilles.map((feuille, index) => {
    const nom = nomFeuilleSur(feuille.nom, index, dejaVus);
    const grille = feuilleVersGrille(feuille);
    const lignes = grille.map((ligne, i) => `<table:table-row>${ligne.map((_, j) => {
      const cellule = feuille.cellules[refCellule(j, i)];
      if (!cellule) return "<table:table-cell/>";
      const formule = cellule.formule
        ? ` table:formula="${echapperXml(formuleVersOds(cellule.formule))}"` : "";
      const valeur = cellule.valeur;
      if (typeof valeur === "number" && Number.isFinite(valeur)) {
        return `<table:table-cell office:value-type="float" office:value="${valeur}"${formule}><text:p>${valeur}</text:p></table:table-cell>`;
      }
      if (typeof valeur === "boolean") {
        return `<table:table-cell office:value-type="boolean" office:boolean-value="${valeur}"${formule}><text:p>${valeur ? "VRAI" : "FAUX"}</text:p></table:table-cell>`;
      }
      if (valeur === null || valeur === undefined || valeur === "") {
        return `<table:table-cell${formule}/>`;
      }
      return `<table:table-cell office:value-type="string"${formule}><text:p>${echapperXml(valeur)}</text:p></table:table-cell>`;
    }).join("")}</table:table-row>`).join("");
    return `<table:table table:name="${echapperXml(nom)}">${lignes}</table:table>`;
  }).join("");
  const contenu = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"><office:body><office:spreadsheet>${tables}</office:spreadsheet></office:body></office:document-content>`;
  return ecrireZip([
    { nom: "mimetype", donnees: encodeur.encode("application/vnd.oasis.opendocument.spreadsheet") },
    { nom: "content.xml", donnees: encodeur.encode(contenu) },
    { nom: "META-INF/manifest.xml", donnees: encodeur.encode(`<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`) },
  ], exigerFflate(fflate));
}

export function ecrireTableur(modele, ext, fflate) {
  const format = extensionDocument(ext);
  const feuilles = modele?.feuilles?.length ? modele.feuilles : [{ nom: "Feuille1", cellules: {} }];
  const copie = { feuilles: feuilles.map((f) => ({
    nom: f.nom, cellules: Object.fromEntries(Object.entries(f.cellules ?? {})
      .map(([ref, c]) => [ref.toUpperCase(), { ...c }])),
  })) };
  recalculer(copie); // valeurs en cache à jour, modèle d'origine intact
  if (format === "xlsx") return tableurVersXlsx(copie, fflate);
  if (format === "ods") return tableurVersOds(copie, fflate);
  if (format === "csv" || format === "tsv") {
    // CSV/TSV : première feuille seulement, formules conservées.
    const grille = feuilleVersGrille(copie.feuilles[0], { formules: true });
    return encodeur.encode(lignesVersCsv(grille, format === "tsv" ? "\t" : ","));
  }
  throw new Error(`Tableur non pris en charge : ${ext}`);
}

// ---------- Présentation : lecture ----------

function paragraphesDrawing(noeud) {
  return descendants(noeud, "a:p").map((p) =>
    descendants(p, "a:t").map((t) => texteNoeud(t)).join("").trim())
    .filter(Boolean);
}

function diapoDepuisPptx(fichiers, chemin) {
  const racine = analyserBalisage(texteZip(fichiers, chemin, true));
  const relations = lireRelations(fichiers,
    `${dossierDe(chemin)}/_rels/${chemin.split("/").pop()}.rels`, dossierDe(chemin));
  let titre = "";
  const paragraphes = [];
  for (const forme of descendants(racine, "p:sp")) {
    const type = attribut(descendants(forme, "p:ph")[0], "type") ?? "";
    const textes = paragraphesDrawing(forme);
    if (!textes.length) continue;
    if ((type === "title" || type === "ctrTitle") && !titre) {
      titre = textes[0];
      paragraphes.push(...textes.slice(1));
    } else paragraphes.push(...textes);
  }
  // Tableaux et autres formes : texte restant non capté ci-dessus.
  if (!titre && paragraphes.length) titre = paragraphes.shift();
  const images = [];
  for (const blip of descendants(racine, "a:blip")) {
    const rel = relations.get(attribut(blip, "r:embed"));
    const src = rel?.cible ? imageDataUrl(rel.cible, fichiers.get(rel.cible)) : null;
    if (src) images.push({ src, alt: "" });
  }
  for (const pic of descendants(racine, "p:pic")) {
    const cNvPr = descendants(pic, "p:cNvPr")[0];
    const blip = descendants(pic, "a:blip")[0];
    const rel = relations.get(attribut(blip, "r:embed"));
    const src = rel?.cible ? imageDataUrl(rel.cible, fichiers.get(rel.cible)) : null;
    const existante = images.find((i) => i.src === src);
    if (existante) existante.alt = cNvPr?.attributs.descr ?? cNvPr?.attributs.name ?? "";
  }
  let notes = "";
  for (const rel of relations.values()) {
    if (rel.type.endsWith("/notesSlide") && rel.cible && fichiers.has(rel.cible)) {
      const racineNotes = analyserBalisage(texteZip(fichiers, rel.cible));
      notes = descendants(racineNotes, "p:sp")
        .filter((forme) => {
          const type = attribut(descendants(forme, "p:ph")[0], "type") ?? "";
          return type !== "sldNum" && type !== "dt" && type !== "ftr";
        })
        .flatMap((forme) => paragraphesDrawing(forme)).join("\n");
    }
  }
  return { titre, paragraphes, images, notes };
}

function presentationDepuisPptx(fichiers) {
  const relations = lireRelations(fichiers,
    "ppt/_rels/presentation.xml.rels", "ppt");
  let chemins = [];
  const xmlPresentation = texteZip(fichiers, "ppt/presentation.xml");
  if (xmlPresentation) {
    const racine = analyserBalisage(xmlPresentation);
    chemins = descendants(racine, "p:sldId")
      .map((sldId) => relations.get(attribut(sldId, "r:id"))?.cible)
      .filter((c) => c && fichiers.has(c));
  }
  if (!chemins.length) {
    chemins = [...fichiers.keys()]
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  }
  if (!chemins.length) throw new Error("Présentation pptx sans diapositive.");
  if (chemins.length > LIMITES_DOCUMENTS.diapos) {
    throw new Error("Présentation trop longue.");
  }
  return { diapos: chemins.map((c) => diapoDepuisPptx(fichiers, c)) };
}

function presentationDepuisOdp(fichiers) {
  const racine = analyserBalisage(texteZip(fichiers, "content.xml", true));
  const pages = descendants(racine, "draw:page");
  if (!pages.length) throw new Error("Présentation odp sans page.");
  if (pages.length > LIMITES_DOCUMENTS.diapos) {
    throw new Error("Présentation trop longue.");
  }
  const diapos = pages.map((page) => {
    let titre = "";
    const paragraphes = [];
    const images = [];
    let notes = "";
    const parcourir = (noeud, dansNotes) => {
      for (const enfant of noeud.enfants ?? []) {
        const classe = attribut(enfant, "presentation:class") ?? "";
        if (enfant.nom === "presentation:notes") { parcourir(enfant, true); continue; }
        if (enfant.nom === "draw:image") {
          const href = attribut(enfant, "xlink:href");
          const chemin = href ? resoudreChemin("", href) : null;
          const src = chemin ? imageDataUrl(chemin, fichiers.get(chemin)) : null;
          if (src) images.push({ src, alt: "" });
          continue;
        }
        if (enfant.nom === "text:p" || enfant.nom === "text:h") {
          const texte = texteNoeud(enfant).trim();
          if (!texte) continue;
          if (dansNotes) notes += (notes ? "\n" : "") + texte;
          else if (!titre && (classe === "title" || enfant.nom === "text:h")) titre = texte;
          else paragraphes.push(texte);
          continue;
        }
        // Le cadre titre transmet sa classe à ses paragraphes.
        if (enfant.nom === "draw:frame" && classe === "title" && !dansNotes) {
          const textes = descendants(enfant, "text:p")
            .map((p) => texteNoeud(p).trim()).filter(Boolean);
          if (textes.length && !titre) {
            titre = textes[0];
            paragraphes.push(...textes.slice(1));
          }
          for (const image of descendants(enfant, "draw:image")) {
            parcourir({ enfants: [image] }, dansNotes);
          }
          continue;
        }
        parcourir(enfant, dansNotes);
      }
    };
    parcourir(page, false);
    if (!titre && paragraphes.length) titre = paragraphes.shift();
    return { titre, paragraphes, images, notes };
  });
  return { diapos };
}

export function lirePresentation(octets, ext, fflate) {
  const format = extensionDocument(ext);
  const donnees = versOctets(octets);
  if (format === "pptx") return presentationDepuisPptx(ouvrirZip(donnees, fflate));
  if (format === "odp") return presentationDepuisOdp(ouvrirZip(donnees, fflate));
  throw new Error(`Présentation non prise en charge : ${ext}`);
}

// ---------- Présentation : écriture ----------

const NS_PPTX = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;

function formeTextePptx(id, nom, type, x, y, cx, cy, paragraphes, taille) {
  const corps = paragraphes.length ? paragraphes : [""];
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${nom}"/><p:cNvSpPr/><p:nvPr><p:ph type="${type}"${type === "body" ? ' idx="1"' : ""}/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${corps.map((p) => `<a:p><a:r><a:rPr lang="fr-FR" sz="${taille}"/><a:t>${echapperXml(p)}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>`;
}

function presentationVersPptx(diapos, fflate) {
  const entrees = [];
  const types = [
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`,
    `<Default Extension="xml" ContentType="application/xml"/>`,
  ];
  const extensionsImages = new Set();
  let compteurImage = 0;
  diapos.forEach((diapo, index) => {
    const numero = index + 1;
    const relsDiapo = [{
      id: "rId1",
      type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout",
      cible: "../slideLayouts/slideLayout1.xml",
    }];
    let prochainId = 2;
    const formesImages = [];
    for (const image of diapo.images ?? []) {
      const analysee = analyserDataUrlImage(image.src);
      if (!analysee) continue;
      compteurImage++;
      const nom = `ppt/media/image${compteurImage}.${analysee.ext}`;
      extensionsImages.add(analysee.ext);
      entrees.push({ nom, donnees: analysee.donnees });
      const id = `rId${prochainId++}`;
      relsDiapo.push({ id,
        type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
        cible: `../media/image${compteurImage}.${analysee.ext}` });
      formesImages.push(`<p:pic><p:nvPicPr><p:cNvPr id="${10 + compteurImage}" name="Image ${compteurImage}" descr="${echapperXml(image.alt ?? "")}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="6858000" y="1828800"/><a:ext cx="4572000" cy="3429000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:pic>`);
    }
    if (diapo.notes) {
      relsDiapo.push({ id: `rId${prochainId++}`,
        type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide",
        cible: `../notesSlides/notesSlide${numero}.xml` });
      const notesXml = `<?xml version="1.0" encoding="UTF-8"?><p:notes ${NS_PPTX}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${formeTextePptx(2, "Notes", "body", 685800, 3657600, 5486400, 4114800, String(diapo.notes).split("\n"), 1200)}</p:spTree></p:cSld></p:notes>`;
      entrees.push({ nom: `ppt/notesSlides/notesSlide${numero}.xml`,
        donnees: encodeur.encode(notesXml) });
      entrees.push({ nom: `ppt/notesSlides/_rels/notesSlide${numero}.xml.rels`,
        donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${numero}.xml"/></Relationships>`) });
      types.push(`<Override PartName="/ppt/notesSlides/notesSlide${numero}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`);
    }
    const diapoXml = `<?xml version="1.0" encoding="UTF-8"?><p:sld ${NS_PPTX}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${formeTextePptx(2, "Titre", "title", 685800, 457200, 10972800, 1143000, [diapo.titre ?? ""], 3200)}${formeTextePptx(3, "Contenu", "body", 685800, 1828800, 5486400, 4114800, diapo.paragraphes ?? [], 1800)}${formesImages.join("")}</p:spTree></p:cSld></p:sld>`;
    entrees.push({ nom: `ppt/slides/slide${numero}.xml`,
      donnees: encodeur.encode(diapoXml) });
    entrees.push({ nom: `ppt/slides/_rels/slide${numero}.xml.rels`,
      donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relsDiapo.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.cible}"/>`).join("")}</Relationships>`) });
    types.push(`<Override PartName="/ppt/slides/slide${numero}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
  });
  for (const ext of extensionsImages) {
    types.push(`<Default Extension="${ext}" ContentType="${TYPES_IMAGE[ext]}"/>`);
  }
  types.push(
    `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
    `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
    `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
    `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`);
  const presentationXml = `<?xml version="1.0" encoding="UTF-8"?><p:presentation ${NS_PPTX}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${diapos.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  const relsPresentation = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${diapos.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join("")}<Relationship Id="rId${diapos.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>`;
  const masterXml = `<?xml version="1.0" encoding="UTF-8"?><p:sldMaster ${NS_PPTX}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`;
  const layoutXml = `<?xml version="1.0" encoding="UTF-8"?><p:sldLayout ${NS_PPTX} type="titleAndContent"><p:cSld name="Titre et contenu"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sldLayout>`;
  const themeXml = `<?xml version="1.0" encoding="UTF-8"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Pwavron"><a:themeElements><a:clrScheme name="Pwavron"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Pwavron"><a:majorFont><a:latin typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/></a:minorFont></a:fontScheme><a:fmtScheme name="Pwavron"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  return ecrireZip([
    { nom: "[Content_Types].xml", donnees: encodeur.encode(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${types.join("")}</Types>`) },
    { nom: "_rels/.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`) },
    { nom: "ppt/presentation.xml", donnees: encodeur.encode(presentationXml) },
    { nom: "ppt/_rels/presentation.xml.rels", donnees: encodeur.encode(relsPresentation) },
    { nom: "ppt/slideMasters/slideMaster1.xml", donnees: encodeur.encode(masterXml) },
    { nom: "ppt/slideMasters/_rels/slideMaster1.xml.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`) },
    { nom: "ppt/slideLayouts/slideLayout1.xml", donnees: encodeur.encode(layoutXml) },
    { nom: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`) },
    { nom: "ppt/theme/theme1.xml", donnees: encodeur.encode(themeXml) },
    ...entrees,
  ], exigerFflate(fflate));
}

function presentationVersOdp(diapos, fflate) {
  const images = [];
  let compteurImage = 0;
  const pages = diapos.map((diapo, index) => {
    const cadresImages = [];
    for (const image of diapo.images ?? []) {
      const analysee = analyserDataUrlImage(image.src);
      if (!analysee) continue;
      compteurImage++;
      const nom = `Pictures/image${compteurImage}.${analysee.ext}`;
      images.push({ nom, donnees: analysee.donnees, type: analysee.type });
      cadresImages.push(`<draw:frame draw:name="Image ${compteurImage}" svg:x="15cm" svg:y="4cm" svg:width="10cm" svg:height="7.5cm"><draw:image xlink:href="${nom}"/><svg:desc>${echapperXml(image.alt ?? "")}</svg:desc></draw:frame>`);
    }
    const notes = diapo.notes
      ? `<presentation:notes><draw:frame presentation:class="notes" svg:x="2cm" svg:y="12cm" svg:width="24cm" svg:height="5cm"><draw:text-box>${String(diapo.notes).split("\n").map((p) => `<text:p>${echapperXml(p)}</text:p>`).join("")}</draw:text-box></draw:frame></presentation:notes>`
      : "";
    return `<draw:page draw:name="Diapositive ${index + 1}" draw:master-page-name="Default">`
      + `<draw:frame presentation:class="title" svg:x="2cm" svg:y="1cm" svg:width="24cm" svg:height="2.5cm"><draw:text-box><text:p>${echapperXml(diapo.titre ?? "")}</text:p></draw:text-box></draw:frame>`
      + `<draw:frame presentation:class="outline" svg:x="2cm" svg:y="4cm" svg:width="12cm" svg:height="9cm"><draw:text-box>${(diapo.paragraphes ?? []).map((p) => `<text:p>${echapperXml(p)}</text:p>`).join("")}</draw:text-box></draw:frame>`
      + cadresImages.join("") + notes + `</draw:page>`;
  }).join("");
  const contenu = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"><office:automatic-styles><style:page-layout style:name="Page"><style:page-layout-properties fo:page-width="28cm" fo:page-height="15.87cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="Page"/></office:master-styles><office:body><office:presentation>${pages}</office:presentation></office:body></office:document-content>`;
  const manifeste = `<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>${images.map((i) => `<manifest:file-entry manifest:full-path="${i.nom}" manifest:media-type="${i.type}"/>`).join("")}</manifest:manifest>`;
  return ecrireZip([
    { nom: "mimetype", donnees: encodeur.encode("application/vnd.oasis.opendocument.presentation") },
    { nom: "content.xml", donnees: encodeur.encode(contenu) },
    { nom: "META-INF/manifest.xml", donnees: encodeur.encode(manifeste) },
    ...images.map((i) => ({ nom: i.nom, donnees: i.donnees })),
  ], exigerFflate(fflate));
}

export function ecrirePresentation(diaposOuModele, ext, fflate) {
  const format = extensionDocument(ext);
  const diapos = Array.isArray(diaposOuModele)
    ? diaposOuModele : (diaposOuModele?.diapos ?? []);
  if (!diapos.length) throw new Error("Présentation sans diapositive.");
  if (diapos.length > LIMITES_DOCUMENTS.diapos) {
    throw new Error("Présentation trop longue.");
  }
  if (format === "pptx") return presentationVersPptx(diapos, fflate);
  if (format === "odp") return presentationVersOdp(diapos, fflate);
  throw new Error(`Présentation non prise en charge : ${ext}`);
}

// ---------- EPUB ----------

export function lireEpub(octets, fflate) {
  const fichiers = ouvrirZip(octets, fflate);
  const container = analyserBalisage(
    texteZip(fichiers, "META-INF/container.xml", true));
  const rootfile = descendants(container, "rootfile")[0];
  const cheminOpf = resoudreChemin("", rootfile?.attributs["full-path"] ?? "");
  if (!cheminOpf || !fichiers.has(cheminOpf)) {
    throw new Error("EPUB sans fichier OPF lisible.");
  }
  const dossierOpf = dossierDe(cheminOpf);
  const opf = analyserBalisage(texteZip(fichiers, cheminOpf, true));
  const titre = texteNoeud(descendants(opf, "dc:title")[0]).trim();
  const auteur = texteNoeud(descendants(opf, "dc:creator")[0]).trim();
  const manifeste = new Map();
  for (const item of descendants(opf, "item")) {
    manifeste.set(item.attributs.id, {
      href: item.attributs.href ?? "",
      chemin: resoudreChemin(dossierOpf, item.attributs.href ?? ""),
      type: item.attributs["media-type"] ?? "",
      proprietes: item.attributs.properties ?? "",
    });
  }
  const spine = descendants(opf, "itemref")
    .map((ref) => ref.attributs.idref)
    .filter((id) => manifeste.has(id));
  if (!spine.length) throw new Error("EPUB sans contenu (spine vide).");
  if (spine.length > LIMITES_DOCUMENTS.chapitres) {
    throw new Error("EPUB trop long.");
  }

  const chapitres = [];
  for (const id of spine) {
    const item = manifeste.get(id);
    if (!/x?html/i.test(item.type) && !/\.x?html?$/i.test(item.href)) continue;
    if (!item.chemin || !fichiers.has(item.chemin)) continue;
    const brut = texteZip(fichiers, item.chemin);
    const racine = analyserBalisage(brut, { html: true });
    const titreChapitre = texteNoeud(descendants(racine, "h1")[0]
      ?? descendants(racine, "h2")[0]
      ?? descendants(racine, "title")[0]).trim();
    const dossierChapitre = dossierDe(item.chemin);
    const html = assainirHtml(brut, {
      liensInternes: "neutraliser",
      resoudreSrc: (src) => {
        if (analyserDataUrlImage(src)) return src;
        const chemin = resoudreChemin(dossierChapitre, src);
        return chemin ? imageDataUrl(chemin, fichiers.get(chemin)) : null;
      },
    });
    chapitres.push({ id, titre: titreChapitre, html,
      texte: htmlVersTexte(html).trim() });
  }
  if (!chapitres.length) throw new Error("EPUB sans chapitre lisible.");

  // Sommaire : document de navigation EPUB 3, sinon NCX, sinon chapitres.
  let sommaire = [];
  const itemNav = [...manifeste.values()]
    .find((i) => i.proprietes.split(/\s+/).includes("nav"));
  if (itemNav?.chemin && fichiers.has(itemNav.chemin)) {
    const racine = analyserBalisage(texteZip(fichiers, itemNav.chemin), { html: true });
    sommaire = descendants(racine, "a")
      .map((a) => ({ titre: texteNoeud(a).trim(), href: a.attributs.href ?? "" }))
      .filter((e) => e.titre && e.href);
  }
  if (!sommaire.length) {
    const itemNcx = [...manifeste.values()]
      .find((i) => /ncx/i.test(i.type) || /\.ncx$/i.test(i.href));
    if (itemNcx?.chemin && fichiers.has(itemNcx.chemin)) {
      const racine = analyserBalisage(texteZip(fichiers, itemNcx.chemin));
      sommaire = descendants(racine, "navPoint").map((point) => ({
        titre: texteNoeud(descendants(point, "text")[0]).trim(),
        href: descendants(point, "content")[0]?.attributs.src ?? "",
      })).filter((e) => e.titre);
    }
  }
  if (!sommaire.length) {
    sommaire = chapitres.map((c, i) => ({
      titre: c.titre || `Chapitre ${i + 1}`, href: `#${c.id}`,
    }));
  }
  return { titre, auteur, chapitres, sommaire };
}

// EPUB depuis des blocs : un chapitre par titre h1, images dataURL
// extraites en fichiers internes, navigation EPUB 3 incluse.
export function creerEpubDepuisBlocs(blocs, { titre = "Document", auteur = "" } = {},
  fflate) {
  const liste = blocs ?? [];
  const chapitres = [];
  let courant = { titre, blocs: [] };
  for (const bloc of liste) {
    if (bloc.type === "h1" && (courant.blocs.length || chapitres.length)) {
      chapitres.push(courant);
      courant = { titre: texteRuns(bloc.runs) || titre, blocs: [bloc] };
    } else {
      if (bloc.type === "h1" && !courant.blocs.length) {
        courant.titre = texteRuns(bloc.runs) || titre;
      }
      courant.blocs.push(bloc);
    }
  }
  chapitres.push(courant);

  const images = collecterImages(liste, "OEBPS/images");
  const htmlChapitre = (chapitre) => {
    const blocsHtml = chapitre.blocs.map((bloc) => {
      if (bloc.type === "image" && images.has(bloc.src)) {
        return { ...bloc, src: `images/${images.get(bloc.src).nom.split("/").pop()}`,
          relative: true };
      }
      return bloc;
    });
    return `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" lang="fr"><head><title>${echapperXml(chapitre.titre)}</title></head><body>${blocsVersHtml(blocsHtml)}</body></html>`;
  };
  const items = chapitres.map((_, i) =>
    `<item id="chapitre${i + 1}" href="chapitre${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join("");
  const itemsImages = [...images.values()].map((image, i) =>
    `<item id="image${i + 1}" href="images/${image.nom.split("/").pop()}" media-type="${image.type}"/>`).join("");
  const opf = `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="id" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">pwavron-${Date.now()}</dc:identifier><dc:title>${echapperXml(titre)}</dc:title>${auteur ? `<dc:creator>${echapperXml(auteur)}</dc:creator>` : ""}<dc:language>fr</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items}${itemsImages}</manifest><spine>${chapitres.map((_, i) => `<itemref idref="chapitre${i + 1}"/>`).join("")}</spine></package>`;
  const nav = `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr"><head><title>Sommaire</title></head><body><nav epub:type="toc"><ol>${chapitres.map((c, i) => `<li><a href="chapitre${i + 1}.xhtml">${echapperXml(c.titre)}</a></li>`).join("")}</ol></nav></body></html>`;
  return ecrireZip([
    { nom: "mimetype", donnees: encodeur.encode("application/epub+zip") },
    { nom: "META-INF/container.xml", donnees: encodeur.encode(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`) },
    { nom: "OEBPS/content.opf", donnees: encodeur.encode(opf) },
    { nom: "OEBPS/nav.xhtml", donnees: encodeur.encode(nav) },
    ...chapitres.map((chapitre, i) => ({
      nom: `OEBPS/chapitre${i + 1}.xhtml`,
      donnees: encodeur.encode(htmlChapitre(chapitre)),
    })),
    ...[...images.values()].map((i) => ({ nom: i.nom, donnees: i.donnees })),
  ], exigerFflate(fflate));
}

// ---------- Copie depuis la couche texte d'un PDF ----------

// Reconstruit le texte copié depuis les fragments sélectionnés d'une
// couche texte PDF, dans l'ordre du document. Chaque fragment porte son
// texte et son rectangle d'affichage ({ texte, gauche, droite, haut,
// hauteur }, en pixels CSS). Deux fragments d'une même ligne séparés
// visuellement (items PDF distincts : mot en gras, changement de police)
// reçoivent un espace s'il n'y en a pas déjà ; un changement de ligne
// devient un retour de ligne. Sans cela, la copie colle les mots des
// items voisins (« Motgras ») ou perd les fins de ligne.
export function texteDepuisFragmentsPdf(fragments) {
  let texte = "";
  let precedent = null;
  for (const fragment of fragments ?? []) {
    if (!fragment?.texte) continue;
    if (precedent) {
      const memeLigne = Math.abs(fragment.haut - precedent.haut)
        < Math.max(fragment.hauteur, precedent.hauteur) * 0.6;
      if (!memeLigne) {
        if (!texte.endsWith("\n")) texte += "\n";
      } else if (fragment.gauche - precedent.droite > 2
        && !/\s$/.test(texte) && !/^\s/.test(fragment.texte)) {
        texte += " ";
      }
    }
    texte += fragment.texte;
    precedent = fragment;
  }
  return texte.replace(/[ \t]+\n/g, "\n").trim();
}

// Texte d'une page PDF depuis les items de getTextContent() de PDF.js,
// pour « Copier tout le texte » : extraction seule, sans rendre la page
// en canvas ni construire sa couche texte. L'ordre est celui des items
// (ordre du document), hasEOL donne les fins de ligne, et l'écart
// horizontal entre deux items d'une même ligne décide de l'espace, comme
// pour la copie depuis la couche texte. Retour de Miai du 2027-01-02 :
// « tout sélectionner » ne prenait que les pages déjà affichées.
export function texteDepuisItemsPdf(items) {
  let texte = "";
  let precedent = null;
  for (const item of items ?? []) {
    if (!item || typeof item.str !== "string") continue;
    if (precedent && item.str) {
      const yPrecedent = precedent.transform?.[5] ?? 0;
      const y = item.transform?.[5] ?? 0;
      const hauteur = Math.max(
        Math.abs(precedent.transform?.[3] ?? 0),
        Math.abs(item.transform?.[3] ?? 0), 1);
      const memeLigne = Math.abs(y - yPrecedent) < hauteur * 0.6;
      if (!memeLigne) {
        if (texte && !texte.endsWith("\n")) texte += "\n";
      } else {
        const droitePrecedente = (precedent.transform?.[4] ?? 0)
          + (precedent.width ?? 0);
        const ecart = (item.transform?.[4] ?? 0) - droitePrecedente;
        if (ecart > hauteur * 0.15 && texte && !/\s$/.test(texte)
          && !/^\s/.test(item.str)) {
          texte += " ";
        }
      }
    }
    texte += item.str;
    if (item.hasEOL && !texte.endsWith("\n")) texte += "\n";
    if (item.str) precedent = item;
  }
  return texte.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
