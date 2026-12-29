// Construction des documents d'aperçu de l'Éditeur Pwavron.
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
`;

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
export function documentMarp({ html, css }, titre = "Présentation Marp") {
  const navigation = `<script>
    let courante = 0;
    const diapos = () => [...document.querySelectorAll(".marpit > svg")];
    function montrer(index) {
      const liste = diapos();
      if (!liste.length) return;
      courante = Math.max(0, Math.min(index, liste.length - 1));
      liste.forEach((d, i) => { d.style.display = i === courante ? "block" : "none"; });
      parent.postMessage({ type: "pwavron-marp", courante, total: liste.length }, "*");
    }
    addEventListener("message", (e) => {
      if (e.data?.type === "pwavron-marp-aller") montrer(e.data.index);
      if (e.data?.type === "pwavron-marp-suivant") montrer(courante + 1);
      if (e.data?.type === "pwavron-marp-precedent") montrer(courante - 1);
    });
    addEventListener("keydown", (e) => {
      if (["ArrowRight", " ", "PageDown"].includes(e.key)) montrer(courante + 1);
      if (["ArrowLeft", "PageUp"].includes(e.key)) montrer(courante - 1);
    });
    addEventListener("click", () => montrer(courante + 1));
    montrer(0);
  <\/script>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<title>${echapperHtml(titre)}</title><style>${css}\n`
    + `body{margin:0;background:#111;display:grid;place-items:center;min-height:100vh}`
    + `.marpit{width:100%}.marpit>svg{width:100%;height:auto;display:block}</style></head>`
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
