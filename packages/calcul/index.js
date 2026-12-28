// Paquet calcul Pwavron : intégration maison de moteurs tiers épinglés.
// - Numérique et scientifique : math.js 15.3.0 (Apache-2.0), vendor/mathjs-15.3.0.js
// - Formel : Nerdamer 2.1.0 (Apache-2.0), vendor/nerdamer-2.1.0.js
// Les deux embarquent decimal.js (MIT). Licences dans vendor/, crédits dans
// docs/CREDITS.md. Ce fichier est du code original : normalisation française,
// liste blanche de sécurité, degrés/radians, affichage lisible.

export const MOTEURS = [
  { id: "mathjs", nom: "math.js", version: "15.3.0", licence: "Apache-2.0", poidsOctets: 654054 },
  { id: "nerdamer", nom: "Nerdamer", version: "2.1.0", licence: "Apache-2.0", poidsOctets: 698469 },
];

export class ErreurCalcul extends Error {}

const FONCTIONS = [
  "sin", "cos", "tan", "asin", "acos", "atan",
  "ln", "log", "sqrt", "abs", "exp",
];

// Normalise la saisie française vers la syntaxe des moteurs.
export function normaliser(texte, { formel = false } = {}) {
  let s = String(texte ?? "").trim();
  if (!s) throw new ErreurCalcul("Expression vide.");
  s = s
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/π/g, "pi")
    .replace(/√/g, "sqrt")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s+/g, "");
  // ln = logarithme népérien, log = base 10, comme à l'école.
  s = s.replace(/\bln\(/g, "\u0001(").replace(/\blog\(/g, "log10(").replace(/\u0001\(/g, "log(");
  verifier(s, formel);
  return s;
}

function verifier(s, formel) {
  if (!/^[0-9a-zA-Z_+\-*/^().!%=<>]+$/.test(s)) {
    throw new ErreurCalcul("Caractère non autorisé dans l'expression.");
  }
  const identifiants = s.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) ?? [];
  const autorises = new Set([...FONCTIONS, "log10", "pi", "e", ...(formel ? ["x"] : [])]);
  for (const id of identifiants) {
    if (!autorises.has(id)) {
      throw new ErreurCalcul(
        id === "x" && !formel
          ? "La variable x demande le mode formel."
          : `Nom non autorisé : ${id}.`,
      );
    }
  }
}

function porteeDegres() {
  const versRad = (v) => (v * Math.PI) / 180;
  const versDeg = (v) => (v * 180) / Math.PI;
  return {
    sin: (v) => Math.sin(versRad(v)),
    cos: (v) => Math.cos(versRad(v)),
    tan: (v) => Math.tan(versRad(v)),
    asin: (v) => versDeg(Math.asin(v)),
    acos: (v) => versDeg(Math.acos(v)),
    atan: (v) => versDeg(Math.atan(v)),
  };
}

export function formaterNombre(valeur) {
  if (typeof valeur !== "number" || Number.isNaN(valeur)) {
    throw new ErreurCalcul("Résultat indéfini.");
  }
  if (!Number.isFinite(valeur)) throw new ErreurCalcul("Résultat infini.");
  const arrondi = Math.abs(valeur) < 1e-12 ? 0 : valeur;
  let texte = String(Number(arrondi.toPrecision(12)));
  return texte.replace(".", ",").replace("e", "×10^");
}

// Évaluation numérique via math.js. angle : "deg" ou "rad".
export function evaluer(math, texte, { angle = "deg" } = {}) {
  const expression = normaliser(texte);
  let resultat;
  try {
    resultat = math.evaluate(expression, angle === "deg" ? porteeDegres() : {});
  } catch (erreur) {
    throw new ErreurCalcul(traduireErreur(erreur));
  }
  if (typeof resultat !== "number") {
    throw new ErreurCalcul("Résultat non numérique.");
  }
  return { valeur: resultat, texte: formaterNombre(resultat) };
}

function traduireErreur(erreur) {
  const message = String(erreur?.message ?? erreur);
  if (/division by zero/i.test(message)) return "Division par zéro.";
  if (/undefined symbol|undefined function/i.test(message)) return "Nom inconnu dans l'expression.";
  if (/parenthesis|unexpected|value expected/i.test(message)) return "Expression mal formée.";
  return `Calcul impossible : ${message}`;
}

const EXPOSANTS = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

// Rend une sortie Nerdamer lisible : 5*x -> 5x, x^2 -> x², termes triés.
export function formaterFormel(brut) {
  let s = String(brut).trim();
  s = trierTermes(s);
  s = s
    .replace(/\^(-?\d+)/g, (_, exposant) =>
      [...exposant].map((c) => EXPOSANTS[c] ?? c).join(""))
    .replace(/(\d)\*/g, "$1")
    .replace(/\*/g, "·")
    .replace(/([+-])/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\+ /, "")
    .replace(/^- /, "-")
    .replace(/\./g, ",");
  return s;
}

// Trie les termes d'un polynôme par degré décroissant quand c'est simple.
function trierTermes(s) {
  if (/[()/]/.test(s)) return s;
  const termes = s.match(/[+-]?[^+-]+/g);
  if (!termes || termes.length < 2) return s;
  const degre = (terme) => {
    const m = terme.match(/x\^(-?\d+)/) ?? (terme.includes("x") ? [null, "1"] : null);
    return m ? Number(m[1]) : 0;
  };
  if (termes.some((t) => /[a-wyz]/.test(t.replace(/x/g, "")))) return s;
  return termes
    .map((t) => (t.startsWith("+") || t.startsWith("-") ? t : `+${t}`))
    .sort((a, b) => degre(b) - degre(a))
    .join("")
    .replace(/^\+/, "");
}

function formel(nerdamer, texte, operation) {
  const expression = normaliser(texte, { formel: true });
  try {
    return formaterFormel(operation(nerdamer, expression).toString());
  } catch (erreur) {
    if (erreur instanceof ErreurCalcul) throw erreur;
    throw new ErreurCalcul(`Calcul formel impossible : ${erreur?.message ?? erreur}`);
  }
}

export function simplifier(nerdamer, texte) {
  return formel(nerdamer, texte, (n, e) => n(e));
}

export function developper(nerdamer, texte) {
  return formel(nerdamer, texte, (n, e) => n.expand(e));
}

export function deriver(nerdamer, texte, { angle = "rad" } = {}) {
  const resultat = formel(nerdamer, texte, (n, e) => n.diff(e, "x"));
  // En degrés, la dérivée des fonctions trigonométriques gagne un facteur π/180.
  if (angle === "deg" && /\b(sin|cos|tan)\b/.test(texte)) {
    return `(${resultat}) · π/180`;
  }
  return resultat;
}

export function resoudre(nerdamer, texte) {
  const brut = String(texte ?? "").trim();
  const equation = brut.includes("=") ? brut : `${brut} = 0`;
  const normalisee = normaliser(equation, { formel: true });
  let solutions;
  try {
    solutions = nerdamer.solve(normalisee, "x").toString();
  } catch (erreur) {
    throw new ErreurCalcul(`Résolution impossible : ${erreur?.message ?? erreur}`);
  }
  const interieur = solutions.replace(/^\{|\}$/g, "").trim();
  if (!interieur) return "Aucune solution réelle trouvée.";
  const liste = interieur.split(",").map((s) => `x = ${formaterFormel(s.trim())}`);
  return liste.join("  ou  ");
}

// Chargement paresseux des moteurs dans le navigateur, hébergés localement.
const scriptsCharges = new Map();
export function chargerMoteur(id, url) {
  if (!scriptsCharges.has(id)) {
    scriptsCharges.set(id, new Promise((resoudre, rejeter) => {
      const script = document.createElement("script");
      script.src = url;
      script.onload = () => resoudre(window[id === "mathjs" ? "math" : "nerdamer"]);
      script.onerror = () => rejeter(new ErreurCalcul("Moteur de calcul indisponible hors connexion."));
      document.head.append(script);
    }));
  }
  return scriptsCharges.get(id);
}
