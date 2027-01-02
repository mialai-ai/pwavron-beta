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
  typescript: { libelle: "TypeScript", apercu: false, execution: null },
  java: { libelle: "Java", apercu: false, execution: null },
  c: { libelle: "C", apercu: false, execution: null },
  cpp: { libelle: "C++", apercu: false, execution: null },
  csharp: { libelle: "C#", apercu: false, execution: null },
  rust: { libelle: "Rust", apercu: false, execution: null },
  go: { libelle: "Go", apercu: false, execution: null },
  kotlin: { libelle: "Kotlin", apercu: false, execution: null },
  swift: { libelle: "Swift", apercu: false, execution: null },
  php: { libelle: "PHP", apercu: false, execution: null },
  shell: { libelle: "Shell", apercu: false, execution: null },
  xml: { libelle: "XML", apercu: false, execution: null },
  svg: { libelle: "SVG", apercu: true, execution: null },
  yaml: { libelle: "YAML", apercu: false, execution: null },
  toml: { libelle: "TOML", apercu: false, execution: null },
  ini: { libelle: "INI", apercu: false, execution: null },
  sql: { libelle: "SQL", apercu: false, execution: null },
  ruby: { libelle: "Ruby", apercu: false, execution: null },
  lua: { libelle: "Lua", apercu: false, execution: null },
  perl: { libelle: "Perl", apercu: false, execution: null },
  r: { libelle: "R", apercu: false, execution: null },
  code: { libelle: "Code", apercu: false, execution: null },
};

const PAR_EXTENSION = {
  txt: "texte", text: "texte", log: "texte", gitignore: "texte",
  ini: "ini", cfg: "ini", conf: "ini", env: "ini",
  md: "markdown", markdown: "markdown", mdown: "markdown",
  tex: "latex", latex: "latex", sty: "latex", cls: "latex", bib: "latex",
  py: "python", pyw: "python",
  js: "javascript", mjs: "javascript", cjs: "javascript",
  html: "html", htm: "html", xhtml: "html",
  css: "css", scss: "css", less: "css",
  json: "json", jsonc: "json",
  ts: "typescript", tsx: "typescript", jsx: "typescript",
  java: "java", kt: "kotlin", kts: "kotlin",
  c: "c", h: "c", cpp: "cpp", cxx: "cpp", hpp: "cpp", cc: "cpp",
  cs: "csharp", rs: "rust", go: "go",
  sh: "shell", bash: "shell", zsh: "shell",
  xml: "xml", yml: "yaml", yaml: "yaml", toml: "toml", sql: "sql",
  php: "php", rb: "ruby", pl: "perl", lua: "lua", r: "r",
  swift: "swift", svg: "svg", csv: "texte", tsv: "texte",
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
  if (type) return type;
  return typeDepuisContenu(contenu);
}

// Nom absent ou extension inconnue : on ne devine que ce qui est sûr.
// JSON seulement si le contenu entier se parse, XML/HTML seulement sur
// marqueurs explicites, scripts seulement sur shebang. Un texte
// quelconque qui commence par { sans être du JSON reste du texte.
export function typeDepuisContenu(contenu = "") {
  const texte = String(contenu ?? "");
  const debut = texte.trimStart();
  if (!debut) return null;
  if (debut.startsWith("#!")) {
    if (/python/.test(debut.slice(0, 80))) return "python";
    if (/(bash|sh|zsh)/.test(debut.slice(0, 80))) return "shell";
    if (/node/.test(debut.slice(0, 80))) return "javascript";
    return null;
  }
  if ((debut.startsWith("{") || debut.startsWith("["))
      && texte.length <= 5_000_000) {
    try {
      const valeur = JSON.parse(texte);
      if (valeur !== null && typeof valeur === "object") return "json";
    } catch { /* pas du JSON : on ne colore pas au hasard */ }
    return null;
  }
  if (/^<\?xml[\s>]/.test(debut)) return "xml";
  if (/^<!doctype html/i.test(debut) || /^<html[\s>]/i.test(debut)) {
    return "html";
  }
  if (/^<svg[\s>]/.test(debut)) return "svg";
  return null;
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
    html: "page.html", css: "style.css", json: "donnees.json",
    typescript: "script.ts", java: "Main.java", c: "main.c",
    cpp: "main.cpp", csharp: "Program.cs", rust: "main.rs",
    go: "main.go", kotlin: "Main.kt", swift: "main.swift",
    php: "index.php", shell: "script.sh", xml: "donnees.xml",
    svg: "image.svg", yaml: "reglages.yml", toml: "reglages.toml",
    ini: "reglages.ini", sql: "requete.sql", ruby: "script.rb",
    lua: "script.lua", perl: "script.pl", r: "script.r",
    code: "sans-titre.txt",
  }[type] ?? "sans-titre.txt";
}
