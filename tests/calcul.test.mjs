import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

import {
  ErreurCalcul, deriver, developper, evaluer, resoudre, simplifier,
} from "../packages/calcul/index.js";

// Les bundles tiers sont des scripts navigateur UMD : on les charge avec un
// shim module/exports, comme le ferait une balise script.
function chargerBundle(chemin) {
  const code = readFileSync(new URL(chemin, import.meta.url), "utf8");
  const precedent = globalThis.module;
  globalThis.module = { exports: {} };
  globalThis.exports = globalThis.module.exports;
  try {
    vm.runInThisContext(code);
    return globalThis.module.exports;
  } finally {
    if (precedent === undefined) delete globalThis.module;
    else globalThis.module = precedent;
    delete globalThis.exports;
  }
}

const math = chargerBundle("../packages/calcul/vendor/mathjs-15.3.0.js");
const nerdamer = chargerBundle("../packages/calcul/vendor/nerdamer-2.1.0.js");

test("arithmétique et priorités", () => {
  assert.equal(evaluer(math, "2+3×4").valeur, 14);
  assert.equal(evaluer(math, "(2+3)×4").valeur, 20);
  assert.equal(evaluer(math, "2^10").valeur, 1024);
  assert.equal(evaluer(math, "10÷4").texte, "2,5");
  assert.equal(evaluer(math, "1,5+1,5").valeur, 3);
  assert.equal(evaluer(math, "2(3+1)").valeur, 8);
  assert.equal(evaluer(math, "50%").valeur, 0.5);
  assert.equal(evaluer(math, "5!").valeur, 120);
});

test("fonctions et constantes", () => {
  assert.equal(evaluer(math, "sqrt(16)").valeur, 4);
  assert.equal(evaluer(math, "log(1000)").valeur, 3);
  assert.ok(Math.abs(evaluer(math, "ln(e)").valeur - 1) < 1e-12);
  assert.ok(Math.abs(evaluer(math, "π").valeur - Math.PI) < 1e-12);
  assert.equal(evaluer(math, "abs(-3)").valeur, 3);
});

test("degrés et radians", () => {
  assert.equal(evaluer(math, "sin(90)", { angle: "deg" }).valeur, 1);
  assert.equal(evaluer(math, "asin(1)", { angle: "deg" }).valeur, 90);
  assert.ok(Math.abs(evaluer(math, "sin(π/2)", { angle: "rad" }).valeur - 1) < 1e-12);
});

test("erreurs propres et liste blanche", () => {
  assert.throws(() => evaluer(math, "1/0"), ErreurCalcul);
  assert.throws(() => evaluer(math, "2+"), ErreurCalcul);
  assert.throws(() => evaluer(math, "import(1)"), ErreurCalcul);
  assert.throws(() => evaluer(math, "x+1"), /mode formel/);
  assert.throws(() => evaluer(math, ""), ErreurCalcul);
});

test("formel : simplification et développement", () => {
  assert.equal(simplifier(nerdamer, "2x+3x"), "5x");
  assert.equal(developper(nerdamer, "(x+1)^2"), "x² + 2x + 1");
  assert.equal(developper(nerdamer, "(x+1)(x-1)"), "x² - 1");
});

test("formel : dérivation", () => {
  assert.equal(deriver(nerdamer, "x^3+2x"), "3x² + 2");
  assert.match(deriver(nerdamer, "sin(x^2)"), /cos\(x²\)/);
  assert.match(deriver(nerdamer, "(x+1)/(x-1)"), /x/);
});

test("formel : résolution", () => {
  const solutions = resoudre(nerdamer, "x^2-5x+6=0");
  assert.match(solutions, /x = 3/);
  assert.match(solutions, /x = 2/);
  assert.match(resoudre(nerdamer, "2x+4=0"), /x = -2/);
});
