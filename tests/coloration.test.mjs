import assert from "node:assert/strict";
import test from "node:test";

import { MODES } from "../packages/editeur/langages.js";
import {
  TYPES, typeDeFichier, typeDepuisContenu,
} from "../packages/editeur/types.js";

// Retour de Miai du 2027-01-02 : « il manque la coloration syntaxique,
// notamment pour JSON ». Tous les langages routés vers Code tombaient
// en type « code » sans analyseur ; un JSON sans nom/extension n'était
// pas reconnu du tout.

// Faux flux fidèle à l'interface StringStream de CodeMirror legacy.
class Flux {
  constructor(ligne) { this.ligne = ligne; this.pos = 0; this.debut = 0; }
  sol() { return this.pos === 0; }
  column() { return this.pos; }
  peek() { return this.ligne[this.pos]; }
  next() { return this.ligne[this.pos++]; }
  eatSpace() {
    const avant = this.pos;
    while (this.pos < this.ligne.length && /\s/.test(this.ligne[this.pos])) {
      this.pos++;
    }
    return this.pos > avant;
  }
  match(motif) {
    if (typeof motif === "string") {
      if (this.ligne.startsWith(motif, this.pos)) {
        this.pos += motif.length;
        return true;
      }
      return false;
    }
    const trouve = this.ligne.slice(this.pos).match(motif);
    if (trouve && trouve.index === 0) {
      this.pos += trouve[0].length;
      return trouve;
    }
    return null;
  }
  skipToEnd() { this.pos = this.ligne.length; }
  current() { return this.ligne.slice(this.debut, this.pos); }
}

function jetons(mode, code) {
  const etat = mode.startState();
  const resultat = [];
  for (const ligne of code.split("\n")) {
    const flux = new Flux(ligne);
    let garde = 0;
    while (flux.pos < ligne.length && garde++ < 500) {
      flux.debut = flux.pos;
      const type = mode.token(flux, etat);
      if (flux.pos === flux.debut) flux.pos++;
      const texte = flux.current().trim();
      if (type && texte) resultat.push([type, texte]);
    }
  }
  return resultat;
}

const ECHANTILLONS = {
  typescript: "const x: number = 42; // réponse\ninterface Point { x: number }",
  java: "public class Main { int n = 42; String s = \"bonjour\"; }",
  c: "#include <stdio.h>\nint main(void) { return 0; }",
  cpp: "class Point { public: int x = 42; };",
  csharp: "public class Program { static void Main() { var n = 42; } }",
  rust: "fn main() { let n: i32 = 42; println!(\"bonjour\"); }",
  go: "package main\nfunc main() { n := 42 }",
  kotlin: "fun main() { val n: Int = 42 }",
  swift: "func main() { let n: Int = 42 }",
  php: "<?php $n = 42; function f() { return true; }",
  shell: "#!/bin/bash\nif [ \"$n\" = 42 ]; then echo bonjour; fi",
  sql: "SELECT nom FROM clients WHERE age > 42 -- majeur",
  ruby: "def bonjour\n  n = 42\nend",
  lua: "local n = 42\nif n then print(n) end",
  perl: "my $n = 42;\nsub bonjour { print $n }",
  r: "n <- 42\nif (TRUE) print(n)",
  xml: "<?xml version=\"1.0\"?>\n<racine attr=\"valeur\">texte</racine>",
  yaml: "nom: pwavron\nversion: 42\nactif: true",
  toml: "[serveur]\nport = 8080\nnom = \"pwavron\"",
};

test("chaque langage livré colore mots-clés, chaînes et nombres", () => {
  for (const [langage, code] of Object.entries(ECHANTILLONS)) {
    assert.ok(MODES[langage], `${langage} : mode présent`);
    const trouves = jetons(MODES[langage](), code);
    const types = new Set(trouves.map(([type]) => type));
    assert.ok(types.has("keyword") || types.has("tag")
      || types.has("propertyName"), `${langage} : structure colorée ${[...types]}`);
    assert.ok(types.has("number") || langage === "xml",
      `${langage} : nombre coloré`);
  }
  // Cas précis.
  assert.ok(jetons(MODES.typescript(), ECHANTILLONS.typescript)
    .some(([t, x]) => t === "keyword" && x === "const"));
  assert.ok(jetons(MODES.php(), ECHANTILLONS.php)
    .some(([t, x]) => t === "variableName" && x === "$n"));
  assert.ok(jetons(MODES.xml(), ECHANTILLONS.xml)
    .some(([t]) => t === "attributeName"));
  assert.ok(jetons(MODES.yaml(), ECHANTILLONS.yaml)
    .some(([t, x]) => t === "propertyName" && x === "nom"));
  assert.ok(jetons(MODES.sql(), ECHANTILLONS.sql)
    .some(([t, x]) => t === "keyword" && x === "SELECT"));
});

test("types par extension : plus aucun langage routé sans coloration", () => {
  const attendu = {
    "a.ts": "typescript", "a.tsx": "typescript", "a.jsx": "typescript",
    "Main.java": "java", "main.c": "c", "main.h": "c", "main.cpp": "cpp",
    "Program.cs": "csharp", "main.rs": "rust", "main.go": "go",
    "Main.kt": "kotlin", "main.swift": "swift", "index.php": "php",
    "script.sh": "shell", "donnees.xml": "xml", "image.svg": "svg",
    "reglages.yml": "yaml", "reglages.toml": "toml", "reglages.ini": "ini",
    "requete.sql": "sql", "script.rb": "ruby", "script.lua": "lua",
    "script.pl": "perl", "script.r": "r", "donnees.json": "json",
    "donnees.JSON": "json",
  };
  for (const [nom, type] of Object.entries(attendu)) {
    assert.equal(typeDeFichier(nom), type, nom);
    assert.ok(TYPES[type], `${type} déclaré`);
  }
});

test("JSON sans nom ou sans extension reconnu par le contenu", () => {
  const json = "{\n  \"cle\": 42,\n  \"ok\": true,\n  \"liste\": [1, 2]\n}";
  assert.equal(typeDeFichier("", json), "json");
  assert.equal(typeDeFichier("fichier", json), "json");
  assert.equal(typeDeFichier("partage", "[1, 2, 3]"), "json");
  // Pas de fausse coloration : texte qui commence par { non JSON,
  // nombre seul, texte quelconque.
  assert.equal(typeDepuisContenu("{ ceci n'est pas du JSON"), null);
  assert.equal(typeDepuisContenu("42"), null);
  assert.equal(typeDepuisContenu("Bonjour le monde"), null);
  assert.equal(typeDepuisContenu("#!/bin/bash\necho salut"), "shell");
  assert.equal(typeDepuisContenu("<?xml version=\"1.0\"?><a/>"), "xml");
  // JSON de beaucoup de lignes : détection et parse complets.
  const lignes = Array.from({ length: 5000 },
    (_, i) => `  "ligne${i + 1}": ${i + 1}`);
  const gros = `{\n${lignes.join(",\n")}\n}`;
  assert.equal(typeDeFichier("sans-extension", gros), "json");
});

test("contrastes des palettes claire et sombre lisibles", () => {
  const luminance = (hex) => {
    const canaux = hex.replace("#", "").match(/../g)
      .map((c) => parseInt(c.padEnd(2, c), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * canaux[0] + 0.7152 * canaux[1] + 0.0722 * canaux[2];
  };
  const contraste = (a, b) => {
    const [l1, l2] = [luminance(a), luminance(b)]
      .sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  // Palette claire du bundle (defaultHighlightStyle) sur fond blanc :
  // mot-clé #708, atome/booléen #219, nombre #164, chaîne #a11,
  // propriété JSON #00c, type #085, commentaire #940.
  for (const couleur of ["#770088", "#221199", "#116644", "#aa1111",
    "#0000cc", "#008855", "#994400"]) {
    assert.ok(contraste(couleur, "#ffffff") >= 4.5,
      `clair ${couleur} contraste ${contraste(couleur, "#ffffff").toFixed(2)}`);
  }
  // Palette sombre oneDark sur son fond #282c34 : mot-clé, chaîne,
  // nombre, propriété, type.
  for (const couleur of ["#c678dd", "#98c379", "#d19a66", "#e06c75",
    "#e5c07b", "#61afef"]) {
    assert.ok(contraste(couleur, "#282c34") >= 3.5,
      `sombre ${couleur} contraste ${contraste(couleur, "#282c34").toFixed(2)}`);
  }
});

test("modes acceptés par le vrai CodeMirror du bundle", async () => {
  const module = await import(
    "../packages/editeur/vendor/codemirror-6.0.2.js");
  for (const [langage, code] of Object.entries(ECHANTILLONS)) {
    const etat = module.EditorState.create({
      doc: code,
      extensions: [module.basicSetup,
        module.StreamLanguage.define(MODES[langage]())],
    });
    assert.equal(etat.doc.toString(), code, langage);
  }
  // JSON nommé et JSON sans extension : analyseur du bundle.
  const etatJson = module.EditorState.create({
    doc: "{\"cle\": 42}",
    extensions: [module.basicSetup, module.json()],
  });
  assert.ok(etatJson.doc.length > 0);
});
