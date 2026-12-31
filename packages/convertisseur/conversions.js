// Conversions pures du Convertisseur : données, archives, texte et
// documents bureautiques légers (OOXML/ODF lus et écrits comme des ZIP
// de XML). Code original ; les briques tierces (fflate, PapaParse,
// js-yaml, nanotar) sont injectées par l'application depuis le module
// inclus par défaut « donnees », épinglé et hébergé localement.

const encodeur = new TextEncoder();
const decodeur = new TextDecoder("utf-8");

export function echapperXml(texte = "") {
  return String(texte).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
export function desechapperXml(texte = "") {
  return String(texte).replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

// ---------- Données ----------

export function versLignes(valeur) {
  if (Array.isArray(valeur)) {
    if (valeur.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
      const colonnes = [...new Set(valeur.flatMap((v) => Object.keys(v)))];
      return [colonnes, ...valeur.map((v) => colonnes.map((c) => v[c] ?? ""))];
    }
    return valeur.map((v) => (Array.isArray(v) ? v : [v]));
  }
  if (valeur && typeof valeur === "object") {
    return [["cle", "valeur"], ...Object.entries(valeur)
      .map(([c, v]) => [c, typeof v === "object" ? JSON.stringify(v) : v])];
  }
  return [[valeur]];
}

export function lignesVersObjets(lignes) {
  if (!lignes.length) return [];
  const [entetes, ...reste] = lignes;
  return reste.filter((l) => l.some((c) => String(c).trim() !== ""))
    .map((ligne) => Object.fromEntries(entetes.map((h, i) => [h, ligne[i] ?? ""])));
}

function xmlVersValeur(noeud) {
  const enfants = noeud.enfants;
  if (!enfants.length) {
    const texte = noeud.texte.trim();
    return Object.keys(noeud.attributs).length
      ? { ...prefixer(noeud.attributs), ...(texte ? { "#texte": texte } : {}) }
      : texte;
  }
  const objet = { ...prefixer(noeud.attributs) };
  for (const enfant of enfants) {
    const valeur = xmlVersValeur(enfant);
    if (enfant.nom in objet) {
      objet[enfant.nom] = [].concat(objet[enfant.nom], valeur);
    } else objet[enfant.nom] = valeur;
  }
  const texte = noeud.texte.trim();
  if (texte) objet["#texte"] = texte;
  return objet;
}
function prefixer(attributs) {
  return Object.fromEntries(Object.entries(attributs).map(([c, v]) => [`@${c}`, v]));
}

// Petit analyseur XML tolérant, suffisant pour la conversion de données
// et l'extraction de texte bureautique. Pas un validateur.
export function analyserXml(source) {
  const racine = { nom: "#racine", attributs: {}, enfants: [], texte: "" };
  const pile = [racine];
  const jetons = String(source).match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/[^>]+>|<[^>]+\/>|<[^>]+>|[^<]+/g) ?? [];
  for (const jeton of jetons) {
    const sommet = pile[pile.length - 1];
    if (jeton.startsWith("<!--") || jeton.startsWith("<?") || jeton.startsWith("<![")) {
      if (jeton.startsWith("<![CDATA[")) sommet.texte += jeton.slice(9, -3);
      continue;
    }
    if (jeton.startsWith("<!")) continue;
    if (jeton.startsWith("</")) { if (pile.length > 1) pile.pop(); continue; }
    if (jeton.startsWith("<")) {
      const autoFermant = jeton.endsWith("/>");
      const corps = jeton.slice(1, autoFermant ? -2 : -1).trim();
      const espace = corps.search(/\s/);
      const nom = espace === -1 ? corps : corps.slice(0, espace);
      const attributs = {};
      for (const m of corps.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g)) {
        attributs[m[1] ?? m[3]] = desechapperXml(m[2] ?? m[4]);
      }
      const noeud = { nom, attributs, enfants: [], texte: "" };
      sommet.enfants.push(noeud);
      if (!autoFermant) pile.push(noeud);
      continue;
    }
    sommet.texte += desechapperXml(jeton);
  }
  return racine.enfants[0] ?? racine;
}

function valeurVersXml(nom, valeur, niveau = 0) {
  const marge = "  ".repeat(niveau);
  if (Array.isArray(valeur)) {
    return valeur.map((v) => valeurVersXml(nom, v, niveau)).join("\n");
  }
  if (valeur && typeof valeur === "object") {
    const attributs = Object.entries(valeur).filter(([c]) => c.startsWith("@"))
      .map(([c, v]) => ` ${c.slice(1)}="${echapperXml(v)}"`).join("");
    const enfants = Object.entries(valeur).filter(([c]) => !c.startsWith("@") && c !== "#texte");
    const texte = valeur["#texte"] ?? "";
    if (!enfants.length) return `${marge}<${nom}${attributs}>${echapperXml(texte)}</${nom}>`;
    return `${marge}<${nom}${attributs}>\n${enfants.map(([c, v]) => valeurVersXml(c, v, niveau + 1)).join("\n")}\n${marge}</${nom}>`;
  }
  return `${marge}<${nom}>${echapperXml(valeur ?? "")}</${nom}>`;
}

export async function convertirDonnees(texte, extEntree, extSortie, libs) {
  const { Papa, yaml } = libs;
  let valeur;
  if (extEntree === "json") valeur = JSON.parse(texte);
  else if (extEntree === "ndjson") {
    valeur = texte.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
  } else if (extEntree === "csv" || extEntree === "tsv") {
    const resultat = Papa.parse(texte, { delimiter: extEntree === "tsv" ? "\t" : "" });
    valeur = lignesVersObjets(resultat.data);
  } else if (extEntree === "yaml" || extEntree === "yml") valeur = yaml.load(texte);
  else if (extEntree === "xml") {
    const racine = analyserXml(texte);
    valeur = { [racine.nom]: xmlVersValeur(racine) };
  } else throw new Error(`Format de données non pris en charge : ${extEntree}`);

  if (extSortie === "json") return JSON.stringify(valeur, null, 2) + "\n";
  if (extSortie === "ndjson") {
    return (Array.isArray(valeur) ? valeur : [valeur])
      .map((v) => JSON.stringify(v)).join("\n") + "\n";
  }
  if (extSortie === "yaml" || extSortie === "yml") return yaml.dump(valeur);
  if (extSortie === "xml") {
    const racine = valeur && typeof valeur === "object" && !Array.isArray(valeur)
      && Object.keys(valeur).length === 1 ? Object.entries(valeur)[0] : ["racine", valeur];
    return `<?xml version="1.0" encoding="UTF-8"?>\n${valeurVersXml(racine[0], racine[1])}\n`;
  }
  if (extSortie === "csv" || extSortie === "tsv") {
    return Papa.unparse(versLignes(valeur), { delimiter: extSortie === "tsv" ? "\t" : "," }) + "\n";
  }
  throw new Error(`Sortie de données non prise en charge : ${extSortie}`);
}

// ---------- Archives ----------

const LIMITE_ENTREES = 10000;
const LIMITE_DECOMPRESSE = 512 * 1024 * 1024;

export function validerCheminArchive(chemin) {
  const propre = String(chemin).replace(/\\/g, "/");
  if (propre.startsWith("/") || propre.split("/").includes("..")) {
    throw new Error(`Chemin d'archive refusé : ${chemin}`);
  }
  return propre;
}

export function lireZip(octets, fflate) {
  const fichiers = fflate.unzipSync(octets);
  const entrees = Object.entries(fichiers);
  if (entrees.length > LIMITE_ENTREES) throw new Error("Archive trop nombreuse.");
  let total = 0;
  return entrees.map(([nom, donnees]) => {
    total += donnees.length;
    if (total > LIMITE_DECOMPRESSE) throw new Error("Archive décompressée trop volumineuse.");
    return { nom: validerCheminArchive(nom), donnees };
  }).filter((e) => !e.nom.endsWith("/"));
}

export function ecrireZip(entrees, fflate) {
  const objet = {};
  for (const { nom, donnees } of entrees) objet[validerCheminArchive(nom)] = donnees;
  return fflate.zipSync(objet, { level: 6 });
}

// TAR ustar minimal, lecture et écriture, code original.
export function ecrireTar(entrees) {
  const blocs = [];
  for (const { nom, donnees } of entrees) {
    const chemin = validerCheminArchive(nom);
    const entete = new Uint8Array(512);
    const ecrire = (texte, debut, longueur) =>
      entete.set(encodeur.encode(texte).subarray(0, longueur), debut);
    ecrire(chemin, 0, 100);
    ecrire("0000644\0", 100, 8); ecrire("0000000\0", 108, 8); ecrire("0000000\0", 116, 8);
    ecrire(donnees.length.toString(8).padStart(11, "0") + "\0", 124, 12);
    ecrire(Math.floor(Date.now() / 1000).toString(8).padStart(11, "0") + "\0", 136, 12);
    entete.fill(32, 148, 156);
    entete[156] = 48; // type fichier
    ecrire("ustar\0", 257, 6); ecrire("00", 263, 2);
    let somme = 0; for (const o of entete) somme += o;
    ecrire(somme.toString(8).padStart(6, "0") + "\0 ", 148, 8);
    blocs.push(entete, donnees);
    const reste = donnees.length % 512;
    if (reste) blocs.push(new Uint8Array(512 - reste));
  }
  blocs.push(new Uint8Array(1024));
  return concatener(blocs);
}

export function lireTar(octets) {
  const entrees = [];
  let position = 0, total = 0;
  while (position + 512 <= octets.length) {
    const entete = octets.subarray(position, position + 512);
    if (entete.every((o) => o === 0)) break;
    const lire = (debut, longueur) =>
      decodeur.decode(entete.subarray(debut, debut + longueur)).replace(/\0.*$/, "").trim();
    const nom = lire(0, 100);
    const prefixe = lire(345, 155);
    const taille = parseInt(lire(124, 12) || "0", 8) || 0;
    const type = String.fromCharCode(entete[156] || 48);
    position += 512;
    if (type === "0" || type === "\0") {
      total += taille;
      if (total > LIMITE_DECOMPRESSE || entrees.length > LIMITE_ENTREES) {
        throw new Error("Archive trop volumineuse.");
      }
      entrees.push({ nom: validerCheminArchive(prefixe ? `${prefixe}/${nom}` : nom),
        donnees: octets.slice(position, position + taille) });
    }
    position += Math.ceil(taille / 512) * 512;
  }
  return entrees;
}

export function concatener(blocs) {
  const total = blocs.reduce((s, b) => s + b.length, 0);
  const sortie = new Uint8Array(total);
  let position = 0;
  for (const bloc of blocs) { sortie.set(bloc, position); position += bloc.length; }
  return sortie;
}

// ---------- Texte ----------

export function convertirTexte(texte, { finsDeLigne = "lf", encodageSortie = "utf-8" } = {}) {
  let sortie = texte.replace(/\r\n?/g, "\n");
  if (finsDeLigne === "crlf") sortie = sortie.replace(/\n/g, "\r\n");
  if (encodageSortie === "windows-1252") {
    const octets = [];
    for (const caractere of sortie) {
      const code = caractere.codePointAt(0);
      octets.push(code < 256 ? code : 63);
    }
    return new Uint8Array(octets);
  }
  return encodeur.encode(sortie);
}

export function markdownVersHtmlSimple(md) {
  const lignes = String(md).split(/\r?\n/);
  const html = [];
  let liste = false, code = false;
  const enLigne = (t) => echapperXml(t)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  for (const ligne of lignes) {
    if (ligne.startsWith("```")) { html.push(code ? "</pre>" : "<pre>"); code = !code; continue; }
    if (code) { html.push(echapperXml(ligne)); continue; }
    const titre = ligne.match(/^(#{1,6})\s+(.*)$/);
    const item = ligne.match(/^\s*[-*]\s+(.*)$/);
    if (item && !liste) { html.push("<ul>"); liste = true; }
    if (!item && liste) { html.push("</ul>"); liste = false; }
    if (titre) html.push(`<h${titre[1].length}>${enLigne(titre[2])}</h${titre[1].length}>`);
    else if (item) html.push(`<li>${enLigne(item[1])}</li>`);
    else if (ligne.trim()) html.push(`<p>${enLigne(ligne)}</p>`);
  }
  if (liste) html.push("</ul>");
  if (code) html.push("</pre>");
  return html.join("\n");
}

export function htmlVersTexte(html) {
  return desechapperXml(String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")).replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function htmlVersMarkdown(html) {
  let md = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  for (let n = 6; n >= 1; n--) {
    md = md.replace(new RegExp(`<h${n}[^>]*>([\\s\\S]*?)</h${n}>`, "gi"),
      (_, t) => `\n\n${"#".repeat(n)} ${htmlVersTexte(t).trim()}\n\n`);
  }
  md = md.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, "**$1**")
    .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, "*$1*")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n")
    .replace(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)");
  return htmlVersTexte(md);
}

export function texteVersRtf(texte) {
  const corps = String(texte).split(/\r?\n/).map((ligne) =>
    [...ligne].map((c) => {
      const code = c.codePointAt(0);
      if (c === "\\" || c === "{" || c === "}") return "\\" + c;
      return code > 127 ? `\\u${code > 32767 ? code - 65536 : code}?` : c;
    }).join("")).join("\\par\n");
  return `{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Arial;}}\\f0\\fs24\n${corps}\n}\n`;
}

export function rtfVersTexte(rtf) {
  return String(rtf)
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCodePoint(Number(n) < 0 ? Number(n) + 65536 : Number(n)))
    .replace(/\\par\b/g, "\n").replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ---------- Documents bureautiques légers ----------

function texteDepuisXml(xml, balisesParagraphe) {
  let texte = String(xml);
  for (const balise of balisesParagraphe) {
    texte = texte.replace(new RegExp(`</${balise}>`, "g"), "\n");
  }
  texte = texte.replace(/<[^>]+>/g, "");
  return desechapperXml(texte).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function extraireTexteBureautique(octets, ext, fflate) {
  const fichiers = fflate.unzipSync(octets);
  const lire = (nom) => fichiers[nom] ? decodeur.decode(fichiers[nom]) : "";
  if (ext === "docx") return texteDepuisXml(lire("word/document.xml"), ["w:p"]);
  if (ext === "odt" || ext === "odp") return texteDepuisXml(lire("content.xml"), ["text:p", "text:h"]);
  if (ext === "pptx") {
    return Object.keys(fichiers).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort()
      .map((n) => texteDepuisXml(lire(n), ["a:p"])).join("\n");
  }
  if (ext === "epub") {
    return Object.keys(fichiers).filter((n) => /\.x?html?$/.test(n)).sort()
      .map((n) => htmlVersTexte(lire(n))).join("\n");
  }
  throw new Error(`Extraction non prise en charge : ${ext}`);
}

export function extraireTableur(octets, ext, fflate) {
  const fichiers = fflate.unzipSync(octets);
  const lire = (nom) => fichiers[nom] ? decodeur.decode(fichiers[nom]) : "";
  if (ext === "ods") {
    const racine = analyserXml(lire("content.xml"));
    const lignes = [];
    const parcourir = (noeud) => {
      if (noeud.nom === "table:table-row") {
        lignes.push(noeud.enfants.filter((e) => e.nom.startsWith("table:table-cell"))
          .map((cellule) => cellule.attributs["office:value"]
            ?? texteDepuisXml(cellule.texte + cellule.enfants.map((e) => e.texte).join(""), []).trim()));
        return;
      }
      noeud.enfants.forEach(parcourir);
    };
    parcourir(racine);
    return lignes;
  }
  if (ext === "xlsx") {
    const chaines = [];
    const sst = lire("xl/sharedStrings.xml");
    if (sst) {
      for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
        chaines.push(texteDepuisXml(m[1], []).trim());
      }
    }
    const feuille = Object.keys(fichiers).find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const xml = lire(feuille ?? "");
    const lignes = [];
    for (const ligne of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cellules = [];
      for (const cellule of ligne[1].matchAll(/<c[^>]*?(?:\st="(\w+)")?[^>]*>(?:<v>([^<]*)<\/v>|<is>[\s\S]*?<t[^>]*>([^<]*)<\/t>[\s\S]*?<\/is>)?<\/c>/g)) {
        const [, type, valeur, inline] = cellule;
        cellules.push(type === "s" ? chaines[Number(valeur)] ?? "" : desechapperXml(inline ?? valeur ?? ""));
      }
      lignes.push(cellules);
    }
    return lignes;
  }
  throw new Error(`Tableur non pris en charge : ${ext}`);
}

const paragraphes = (texte) => String(texte).split(/\n{2,}|\n/)
  .map((p) => p.trim()).filter(Boolean);

export function creerDocx(texte, fflate) {
  const corps = paragraphes(texte).map((p) =>
    `<w:p><w:r><w:t xml:space="preserve">${echapperXml(p)}</w:t></w:r></w:p>`).join("");
  return ecrireZip([
    { nom: "[Content_Types].xml", donnees: encodeur.encode(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`) },
    { nom: "_rels/.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`) },
    { nom: "word/document.xml", donnees: encodeur.encode(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corps}</w:body></w:document>`) },
  ], fflate);
}

export function creerOdt(texte, fflate) {
  const corps = paragraphes(texte).map((p) => `<text:p>${echapperXml(p)}</text:p>`).join("");
  return ecrireZip([
    { nom: "mimetype", donnees: encodeur.encode("application/vnd.oasis.opendocument.text") },
    { nom: "content.xml", donnees: encodeur.encode(`<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text>${corps}</office:text></office:body></office:document-content>`) },
    { nom: "META-INF/manifest.xml", donnees: encodeur.encode(`<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`) },
  ], fflate);
}

export function creerXlsx(lignes, fflate) {
  const cellule = (valeur, colonne, ligne) => {
    const ref = `${String.fromCharCode(65 + (colonne % 26))}${ligne + 1}`;
    const nombre = valeur !== "" && !Number.isNaN(Number(valeur));
    return nombre
      ? `<c r="${ref}"><v>${Number(valeur)}</v></c>`
      : `<c r="${ref}" t="inlineStr"><is><t>${echapperXml(valeur)}</t></is></c>`;
  };
  const corps = lignes.map((ligne, i) =>
    `<row r="${i + 1}">${ligne.map((v, j) => cellule(v, j, i)).join("")}</row>`).join("");
  return ecrireZip([
    { nom: "[Content_Types].xml", donnees: encodeur.encode(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`) },
    { nom: "_rels/.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { nom: "xl/workbook.xml", donnees: encodeur.encode(`<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Feuille1" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { nom: "xl/_rels/workbook.xml.rels", donnees: encodeur.encode(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`) },
    { nom: "xl/worksheets/sheet1.xml", donnees: encodeur.encode(`<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${corps}</sheetData></worksheet>`) },
  ], fflate);
}

export function creerOds(lignes, fflate) {
  const corps = lignes.map((ligne) => `<table:table-row>${ligne.map((v) => {
    const nombre = v !== "" && !Number.isNaN(Number(v));
    return nombre
      ? `<table:table-cell office:value-type="float" office:value="${Number(v)}"><text:p>${Number(v)}</text:p></table:table-cell>`
      : `<table:table-cell office:value-type="string"><text:p>${echapperXml(v)}</text:p></table:table-cell>`;
  }).join("")}</table:table-row>`).join("");
  return ecrireZip([
    { nom: "mimetype", donnees: encodeur.encode("application/vnd.oasis.opendocument.spreadsheet") },
    { nom: "content.xml", donnees: encodeur.encode(`<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:spreadsheet><table:table table:name="Feuille1">${corps}</table:table></office:spreadsheet></office:body></office:document-content>`) },
    { nom: "META-INF/manifest.xml", donnees: encodeur.encode(`<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`) },
  ], fflate);
}

export function creerEpub(texte, titre, fflate) {
  const corps = paragraphes(texte).map((p) => `<p>${echapperXml(p)}</p>`).join("\n");
  return ecrireZip([
    { nom: "mimetype", donnees: encodeur.encode("application/epub+zip") },
    { nom: "META-INF/container.xml", donnees: encodeur.encode(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`) },
    { nom: "OEBPS/content.opf", donnees: encodeur.encode(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="id" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">pwavron-${Date.now()}</dc:identifier><dc:title>${echapperXml(titre)}</dc:title><dc:language>fr</dc:language></metadata><manifest><item id="chapitre" href="chapitre.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapitre"/></spine></package>`) },
    { nom: "OEBPS/chapitre.xhtml", donnees: encodeur.encode(`<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${echapperXml(titre)}</title></head><body><h1>${echapperXml(titre)}</h1>${corps}</body></html>`) },
  ], fflate);
}

// ---------- ZIP stocké et GIF, code original ----------

const TABLE_CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(octets) {
  let crc = 0xffffffff;
  for (const o of octets) crc = TABLE_CRC[(crc ^ o) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ZIP sans compression : sert aux lots d'images PDF sans exiger le
// module données.
export function ecrireZipStocke(entrees) {
  const blocs = [], central = [];
  let position = 0;
  for (const { nom, donnees } of entrees) {
    const nomOctets = encodeur.encode(validerCheminArchive(nom));
    const crc = crc32(donnees);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, donnees.length, true); local.setUint32(22, donnees.length, true);
    local.setUint16(26, nomOctets.length, true);
    blocs.push(new Uint8Array(local.buffer), nomOctets, donnees);
    const centre = new DataView(new ArrayBuffer(46));
    centre.setUint32(0, 0x02014b50, true); centre.setUint16(4, 20, true);
    centre.setUint16(6, 20, true); centre.setUint16(8, 0x0800, true);
    centre.setUint32(16, crc, true);
    centre.setUint32(20, donnees.length, true); centre.setUint32(24, donnees.length, true);
    centre.setUint16(28, nomOctets.length, true);
    centre.setUint32(42, position, true);
    central.push(new Uint8Array(centre.buffer), nomOctets);
    position += 30 + nomOctets.length + donnees.length;
  }
  const tailleCentral = central.reduce((s, b) => s + b.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, entrees.length, true); fin.setUint16(10, entrees.length, true);
  fin.setUint32(12, tailleCentral, true); fin.setUint32(16, position, true);
  return concatener([...blocs, ...central, new Uint8Array(fin.buffer)]);
}

// GIF animé : palette 3-3-2, compression LZW. frames = tableaux RGBA.
export function encoderGif(frames, largeur, hauteur, delaiCentiemes = 10) {
  const blocs = [];
  const entete = new Uint8Array(13);
  entete.set(encodeur.encode("GIF89a"));
  const vue = new DataView(entete.buffer);
  vue.setUint16(6, largeur, true); vue.setUint16(8, hauteur, true);
  entete[10] = 0xf7; entete[11] = 0; entete[12] = 0;
  blocs.push(entete);
  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    palette[i * 3] = ((i >> 5) & 7) * 36;
    palette[i * 3 + 1] = ((i >> 2) & 7) * 36;
    palette[i * 3 + 2] = (i & 3) * 85;
  }
  blocs.push(palette);
  blocs.push(new Uint8Array([0x21, 0xff, 11, ...encodeur.encode("NETSCAPE2.0"), 3, 1, 0, 0, 0]));
  for (const frame of frames) {
    const controle = new Uint8Array(8);
    controle.set([0x21, 0xf9, 4, 0]);
    new DataView(controle.buffer).setUint16(4, delaiCentiemes, true);
    blocs.push(controle);
    const descripteur = new Uint8Array(10);
    descripteur[0] = 0x2c;
    const dv = new DataView(descripteur.buffer);
    dv.setUint16(5, largeur, true); dv.setUint16(7, hauteur, true);
    blocs.push(descripteur);
    const indices = new Uint8Array(largeur * hauteur);
    for (let i = 0; i < indices.length; i++) {
      const r = frame[i * 4], g = frame[i * 4 + 1], b = frame[i * 4 + 2];
      indices[i] = ((r >> 5) << 5) | ((g >> 5) << 2) | (b >> 6);
    }
    blocs.push(new Uint8Array([8]), ...lzwGif(indices));
  }
  blocs.push(new Uint8Array([0x3b]));
  return concatener(blocs);
}

function lzwGif(indices) {
  const sortie = [];
  let tampon = 0, bits = 0;
  const codes = [];
  let dictionnaire, prochain, tailleCode;
  const reinitialiser = () => {
    dictionnaire = new Map();
    for (let i = 0; i < 256; i++) dictionnaire.set(String(i), i);
    prochain = 258; tailleCode = 9;
  };
  const emettre = (code) => {
    tampon |= code << bits; bits += tailleCode;
    while (bits >= 8) { codes.push(tampon & 0xff); tampon >>= 8; bits -= 8; }
  };
  reinitialiser();
  emettre(256);
  let courant = String(indices[0]);
  for (let i = 1; i < indices.length; i++) {
    const suivant = `${courant},${indices[i]}`;
    if (dictionnaire.has(suivant)) { courant = suivant; continue; }
    emettre(dictionnaire.get(courant));
    if (prochain < 4096) {
      dictionnaire.set(suivant, prochain++);
      if (prochain > (1 << tailleCode) && tailleCode < 12) tailleCode++;
    } else {
      emettre(256); reinitialiser();
    }
    courant = String(indices[i]);
  }
  emettre(dictionnaire.get(courant));
  emettre(257);
  if (bits > 0) codes.push(tampon & 0xff);
  for (let i = 0; i < codes.length; i += 255) {
    const morceau = codes.slice(i, i + 255);
    sortie.push(new Uint8Array([morceau.length, ...morceau]));
  }
  sortie.push(new Uint8Array([0]));
  return sortie;
}
