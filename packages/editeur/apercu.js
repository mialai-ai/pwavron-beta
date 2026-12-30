// Construction des documents d'aperçu de l'Éditeur de code Pwavron.
// Code original, aucune dépendance : les moteurs (marked, Marp, LaTeX.js)
// sont injectés par l'application après chargement paresseux.

export function echapperHtml(texte) {
  return String(texte ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

const STYLE_APERCU = `
  body { font-family: system-ui, sans-serif; line-height: 1.55; margin: 0 auto;
    max-width: 760px; padding: 20px 16px 48px; color: #1a1a22; background: #fff; }
  pre { background: #14141d; color: #f2f2f7; padding: 12px; border-radius: 10px; overflow-x: auto; }
  code { font-family: ui-monospace, monospace; font-size: .92em; }
  :not(pre) > code { background: #ececf2; padding: 1px 5px; border-radius: 5px; }
  table { border-collapse: collapse; } th, td { border: 1px solid #c9c9d4; padding: 5px 9px; }
  blockquote { border-left: 4px solid #b9a7e8; margin-left: 0; padding-left: 14px; color: #44445a; }
  img { max-width: 100%; } a { color: #5b3df0; }
  svg.ico { width: 1em; height: 1em; vertical-align: -0.125em; }
  .ico-ok { color: #15803d; } .ico-ko, .ico-no { color: #dc2626; }
  .ico-warn { color: #d97706; }
`;


// --- SVG en ligne sûr -------------------------------------------------------
// Cause du bug des icônes (2026-12-29) : Marp était rendu avec html:false
// et le renderer Markdown échappait tout HTML brut, donc un <svg> du
// document arrivait en texte brut échappé dans l'aperçu. On extrait donc
// les <svg> en ligne avant le rendu, on les assainit par liste blanche
// stricte, on laisse un jeton à leur place pendant le rendu (le reste du
// HTML brut reste échappé), puis on réinjecte le SVG assaini dessiné.
// Aucun script, gestionnaire d'événement, lien, image, style, animation
// ni URL externe ne survit à l'assainissement.

const ELEMENTS_SVG_SURS = new Set([
  "svg", "g", "defs", "path", "circle", "ellipse", "line", "polyline",
  "polygon", "rect", "title", "desc", "lineargradient", "radialgradient",
  "stop", "clippath", "mask", "pattern", "symbol", "text", "tspan",
]);
const ELEMENTS_SVG_DANGEREUX = new Set([
  "script", "style", "foreignobject", "iframe", "object", "embed",
  "animate", "animatetransform", "animatemotion", "set", "handler",
]);
const ATTRIBUTS_SVG_SURS = new Set([
  "class", "id", "viewbox", "xmlns", "role", "aria-hidden", "aria-label",
  "focusable", "width", "height", "x", "y", "x1", "y1", "x2", "y2",
  "cx", "cy", "r", "rx", "ry", "d", "points", "transform", "fill",
  "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity",
  "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
  "stroke-dashoffset", "stroke-miterlimit", "opacity", "color",
  "clip-path", "clip-rule", "mask", "gradientunits", "gradienttransform",
  "spreadmethod", "offset", "stop-color", "stop-opacity", "patternunits",
  "patterntransform", "preserveaspectratio", "text-anchor", "font-size",
  "font-family", "font-weight", "letter-spacing", "dx", "dy", "rotate",
  "textlength", "lengthadjust", "marker-start", "marker-mid", "marker-end",
]);

function valeurSvgSure(nom, valeur) {
  const v = String(valeur).trim();
  if (!v || /[<>"'`\\]/.test(v)) return false;
  if (/javascript:|data:|vbscript:|expression\s*\(|@import/i.test(v)) return false;
  if (/url\s*\(/i.test(v)) {
    // Seules les références internes url(#id) sont admises (dégradés,
    // masques, marqueurs définis dans le même SVG).
    return /^url\(\s*#[A-Za-z][\w:.-]*\s*\)$/i.test(v)
      && ["fill", "stroke", "clip-path", "mask", "marker-start",
        "marker-mid", "marker-end"].includes(nom);
  }
  return true;
}

export function assainirSvg(source) {
  const texte = String(source ?? "");
  let sortie = "";
  const pile = [];
  let profondeurDangereuse = 0;
  let i = 0;
  while (i < texte.length) {
    const debut = texte.indexOf("<", i);
    if (debut === -1) {
      if (!profondeurDangereuse) sortie += echapperHtml(texte.slice(i));
      break;
    }
    if (!profondeurDangereuse && debut > i) {
      sortie += echapperHtml(texte.slice(i, debut));
    }
    // Commentaires, doctype, instructions de traitement : supprimés.
    if (texte.startsWith("<!--", debut)) {
      const fin = texte.indexOf("-->", debut + 4);
      i = fin === -1 ? texte.length : fin + 3;
      continue;
    }
    if (texte.startsWith("<!", debut) || texte.startsWith("<?", debut)) {
      const fin = texte.indexOf(">", debut);
      i = fin === -1 ? texte.length : fin + 1;
      continue;
    }
    const correspondance = /^<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^<>]*?)?)(\/?)>/
      .exec(texte.slice(debut));
    if (!correspondance) {
      if (!profondeurDangereuse) sortie += "&lt;";
      i = debut + 1;
      continue;
    }
    const [brut, fermeture, nomBrut, attrsBruts, autoFermant] = correspondance;
    const nom = nomBrut.toLowerCase();
    i = debut + brut.length;
    if (ELEMENTS_SVG_DANGEREUX.has(nom)) {
      if (fermeture) profondeurDangereuse = Math.max(0, profondeurDangereuse - 1);
      else if (!autoFermant) profondeurDangereuse += 1;
      continue;
    }
    if (profondeurDangereuse) continue;
    if (!ELEMENTS_SVG_SURS.has(nom)) continue; // balise retirée, enfants gardés
    if (fermeture) {
      const index = pile.lastIndexOf(nom);
      if (index !== -1) {
        while (pile.length > index) sortie += `</${pile.pop()}>`;
      }
      continue;
    }
    const attributs = [];
    const regexAttr = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    for (const m of attrsBruts.matchAll(regexAttr)) {
      const nomAttr = m[1].toLowerCase();
      const valeur = m[2] ?? m[3] ?? m[4] ?? "";
      if (nomAttr.startsWith("on") || nomAttr === "href"
        || nomAttr === "xlink:href" || nomAttr === "style") continue;
      if (!ATTRIBUTS_SVG_SURS.has(nomAttr)) continue;
      if (!valeurSvgSure(nomAttr, valeur)) continue;
      // viewBox et preserveAspectRatio gardent leur casse canonique.
      const nomFinal = nomAttr === "viewbox" ? "viewBox"
        : nomAttr === "preserveaspectratio" ? "preserveAspectRatio" : nomAttr;
      attributs.push(`${nomFinal}="${echapperHtml(valeur)}"`);
    }
    const nomFinal = nom === "lineargradient" ? "linearGradient"
      : nom === "radialgradient" ? "radialGradient"
      : nom === "clippath" ? "clipPath" : nom;
    sortie += `<${nomFinal}${attributs.length ? " " + attributs.join(" ") : ""}>`;
    if (autoFermant) sortie += `</${nomFinal}>`;
    else pile.push(nom);
  }
  while (pile.length) {
    const nom = pile.pop();
    sortie += `</${nom === "lineargradient" ? "linearGradient"
      : nom === "radialgradient" ? "radialGradient"
      : nom === "clippath" ? "clipPath" : nom}>`;
  }
  return sortie.startsWith("<svg") ? sortie : "";
}

function extraireSvg(texte, jetons) {
  let sortie = "";
  let i = 0;
  while (i < texte.length) {
    const debut = texte.slice(i).search(/<svg(?=[\s>])/i);
    if (debut === -1) { sortie += texte.slice(i); break; }
    const pos = i + debut;
    // Trouver la fin en respectant l'imbrication et les guillemets.
    let profondeur = 0;
    let j = pos;
    let fin = -1;
    while (j < texte.length) {
      const lt = texte.indexOf("<", j);
      if (lt === -1) break;
      let k = lt + 1;
      let guillemet = null;
      while (k < texte.length) {
        const c = texte[k];
        if (guillemet) { if (c === guillemet) guillemet = null; }
        else if (c === '"' || c === "'") guillemet = c;
        else if (c === ">") break;
        k += 1;
      }
      if (k >= texte.length) break;
      const balise = texte.slice(lt, k + 1);
      if (/^<svg(?=[\s>])/i.test(balise)) {
        if (/\/>$/.test(balise)) { if (profondeur === 0) { fin = k + 1; break; } }
        else profondeur += 1;
      } else if (/^<\/svg\s*>/i.test(balise)) {
        profondeur -= 1;
        if (profondeur === 0) { fin = k + 1; break; }
      }
      j = k + 1;
    }
    if (fin === -1) { sortie += texte.slice(i); break; }
    sortie += texte.slice(i, pos);
    const assaini = assainirSvg(texte.slice(pos, fin));
    if (assaini) {
      const jeton = `\uE000PWAVRONSVG${jetons.length}\uE001`;
      jetons.push([jeton, assaini]);
      sortie += jeton;
    }
    i = fin;
  }
  return sortie;
}

// Prépare un document Markdown/Marp : les SVG en ligne hors blocs de code
// deviennent des jetons ; restaurer(html) réinjecte les SVG assainis.
export function preparerSvgInline(contenu) {
  const jetons = [];
  const source = String(contenu ?? "");
  // Ne jamais toucher aux blocs de code clôturés ni au code en ligne :
  // un exemple de SVG dans du code doit rester du texte.
  const morceaux = source.split(/(^```[^\n]*\n[\s\S]*?(?:^```[^\n]*$|$)|^~~~[^\n]*\n[\s\S]*?(?:^~~~[^\n]*$|$))/gm);
  const prepare = morceaux.map((morceau, index) => {
    if (index % 2 === 1) return morceau;
    return morceau.split(/(`+[^`]*?`+)/g)
      .map((part, i) => (i % 2 === 1 ? part : extraireSvg(part, jetons)))
      .join("");
  }).join("");
  return {
    contenu: prepare,
    nombre: jetons.length,
    restaurer(html) {
      let resultat = String(html ?? "");
      for (const [jeton, svg] of jetons) resultat = resultat.split(jeton).join(svg);
      return resultat;
    },
  };
}

// Markdown : le HTML produit par marked est assaini par DOMPurify avant
// d'arriver ici ; l'iframe d'aperçu est en plus sans scripts (sandbox="").
export function documentMarkdown(htmlAssaini, titre = "Aperçu Markdown") {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<title>${echapperHtml(titre)}</title><style>${STYLE_APERCU}</style></head>`
    + `<body>${htmlAssaini}</body></html>`;
}

// Marp : html + css produits par Marp Core. Le petit script de navigation
// ci-dessous est du code Pwavron ; l'iframe est en sandbox="allow-scripts"
// sans allow-same-origin, donc isolée de l'application.
export function documentMarp({ html, css }, titre = "Présentation Marp", mode = "une") {
  const toutes = mode === "toutes";
  const navigation = `<script>
    const TOUTES = ${toutes ? "true" : "false"};
    let courante = 0;
    const diapos = () => [...document.querySelectorAll(".marpit > svg")];
    function montrer(index) {
      const liste = diapos();
      if (!liste.length) return;
      courante = Math.max(0, Math.min(index, liste.length - 1));
      liste.forEach((d, i) => {
        d.style.display = TOUTES || i === courante ? "block" : "none";
      });
      parent.postMessage({ type: "pwavron-marp", courante, total: liste.length, toutes: TOUTES }, "*");
    }
    addEventListener("message", (e) => {
      if (e.data?.type === "pwavron-marp-aller") montrer(e.data.index);
      if (e.data?.type === "pwavron-marp-suivant") montrer(courante + 1);
      if (e.data?.type === "pwavron-marp-precedent") montrer(courante - 1);
    });
    addEventListener("keydown", (e) => {
      if (TOUTES) return;
      if (["ArrowRight", " ", "PageDown"].includes(e.key)) montrer(courante + 1);
      if (["ArrowLeft", "PageUp"].includes(e.key)) montrer(courante - 1);
    });
    addEventListener("click", () => { if (!TOUTES) montrer(courante + 1); });
    montrer(0);
  <\/script>`;
  const styleMode = toutes
    ? `body{margin:0;background:#111;padding:10px;box-sizing:border-box}`
      + `.marpit{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;width:100%}`
      + `.marpit>svg{width:100%;max-width:100%;height:auto;display:block;box-shadow:0 4px 24px rgba(0,0,0,.45)}`
    : `body{margin:0;background:#111;display:grid;place-items:center;min-height:100vh}`
      + `.marpit{width:100%}.marpit>svg{width:100%;height:auto;display:block}`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<title>${echapperHtml(titre)}</title><style>${css}\n`
    + `${styleMode}`
    + `section svg.ico{width:1em;height:1em;vertical-align:-0.125em}`
    + `section .ico-ok{color:#15803d}section .ico-ko,section .ico-no{color:#dc2626}`
    + `section .ico-warn{color:#d97706}`
    + `@media print{body{display:block;padding:0;background:#fff}`
    + `.marpit{display:block}.marpit>svg{display:block!important;width:100%;`
    + `height:auto;page-break-after:always;break-after:page;box-shadow:none}}`
    + `</style></head>`
    + `<body>${html}${navigation}</body></html>`;
}

export function documentLatex(fragmentHtml, baseCss, titre = "Aperçu LaTeX") {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<title>${echapperHtml(titre)}</title>`
    + `<link rel="stylesheet" href="${echapperHtml(baseCss)}css/article.css">`
    + `<link rel="stylesheet" href="${echapperHtml(baseCss)}css/katex.css">`
    + `<style>body{background:#fff;color:#111;padding:20px 16px 48px}</style></head>`
    + `<body>${fragmentHtml}</body></html>`;
}

export function documentErreur(titre, message) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<style>${STYLE_APERCU}</style></head><body><h1>${echapperHtml(titre)}</h1>`
    + `<pre>${echapperHtml(message)}</pre></body></html>`;
}
