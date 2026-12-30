// Détection du type d'un fichier texte pour l'Éditeur de code Pwavron.
// Code original, aucune dépendance.

export const TYPES = {
  texte: { libelle: "Texte", apercu: false, execution: null },
  markdown: { libelle: "Markdown", apercu: true, execution: null },
  marp: { libelle: "Présentation Marp", apercu: true, execution: null },
  latex: { libelle: "LaTeX", apercu: true, execution: null },
  python: { libelle: "Python", apercu: false, execution: "python" },
  javascript: { libelle: "JavaScript", apercu: false, execution: "javascript" },
  html: { libelle: "HTML", apercu: true, execution: null },
  css: { libelle: "CSS", apercu: false, execution: null },
  json: { libelle: "JSON", apercu: false, execution: null },
  code: { libelle: "Code", apercu: false, execution: null },
};

const PAR_EXTENSION = {
  txt: "texte", text: "texte", log: "texte", ini: "texte", cfg: "texte",
  conf: "texte", env: "texte", gitignore: "texte",
  md: "markdown", markdown: "markdown", mdown: "markdown",
  tex: "latex", latex: "latex", sty: "latex", cls: "latex", bib: "latex",
  py: "python", pyw: "python",
  js: "javascript", mjs: "javascript", cjs: "javascript",
  html: "html", htm: "html", xhtml: "html",
  css: "css", scss: "css", less: "css",
  json: "json", jsonc: "json",
  ts: "code", tsx: "code", jsx: "code", java: "code", kt: "code",
  kts: "code", c: "code", h: "code", cpp: "code", cxx: "code", hpp: "code",
  cs: "code", rs: "code", go: "code", sh: "code", bash: "code", zsh: "code",
  xml: "code", yml: "code", yaml: "code", toml: "code", sql: "code",
  php: "code", rb: "code", pl: "code", lua: "code", r: "code",
  swift: "code", svg: "code", csv: "texte", tsv: "texte",
};

export const EXTENSIONS_TEXTE = Object.keys(PAR_EXTENSION);

export function extensionDe(nom) {
  const base = String(nom ?? "").split("/").pop() ?? "";
  if (base.startsWith(".") && base.indexOf(".", 1) === -1) return base.slice(1).toLowerCase();
  const morceaux = base.split(".");
  return morceaux.length > 1 ? morceaux.pop().toLowerCase() : "";
}

export function estMarp(contenu) {
  if (!contenu) return false;
  const debut = String(contenu).slice(0, 2000);
  // Front matter YAML Marp : ---\nmarp: true\n---
  return /^---\s*\n[\s\S]*?^marp:\s*true\s*$/m.test(debut);
}

export function typeDeFichier(nom, contenu = "") {
  const type = PAR_EXTENSION[extensionDe(nom)] ?? null;
  if (type === "markdown" && estMarp(contenu)) return "marp";
  return type;
}

export function estTexte(nom) {
  return typeDeFichier(nom) !== null;
}

export function exemplePour(type) {
  switch (type) {
    case "markdown":
      return "# Titre\n\nUn paragraphe avec **du gras**, *de l'italique* et `du code`.\n\n- Un élément\n- Un autre\n";
    case "marp":
      return "---\nmarp: true\ntheme: default\n---\n\n# Ma présentation\n\nÉcrite en Markdown, présentée avec Marp.\n\n---\n\n## Deuxième diapositive\n\n- Un point\n- Un autre point\n";
    case "latex":
      return "\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\title{Mon document}\n\\begin{document}\n\\maketitle\n\\section{Introduction}\nUn texte avec une formule $x^2 + 1$ et \\textbf{du gras}.\n\\end{document}\n";
    case "python":
      return "import matplotlib.pyplot as plt\n\nx = [1, 2, 3, 4]\ny = [1, 4, 9, 16]\nprint(\"Bonjour depuis Python\")\nplt.plot(x, y, marker=\"o\")\nplt.title(\"Carrés\")\nplt.show()\n";
    case "javascript":
      return "console.log(\"Bonjour depuis JavaScript\");\nconst carres = [1, 2, 3, 4].map((n) => n * n);\nconsole.log(carres);\n";
    case "html":
      return "<!doctype html>\n<html lang=\"fr\">\n<head><meta charset=\"utf-8\"><title>Page</title></head>\n<body>\n<h1>Bonjour</h1>\n<p>Un aperçu vivant, isolé de l'application.</p>\n</body>\n</html>\n";
    default:
      return "";
  }
}

export function nomParDefaut(type) {
  return {
    texte: "sans-titre.txt", markdown: "sans-titre.md", marp: "presentation.md",
    latex: "document.tex", python: "script.py", javascript: "script.js",
    html: "page.html", css: "style.css", json: "donnees.json", code: "sans-titre.txt",
  }[type] ?? "sans-titre.txt";
}
