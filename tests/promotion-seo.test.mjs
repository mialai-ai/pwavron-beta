// Promotion de canal et référencement : bêta non référencée, production
// référencée, génération répétable depuis tools/canaux.json.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const racine = new URL("..", import.meta.url).pathname;
const config = JSON.parse(readFileSync(join(racine, "tools/canaux.json"), "utf8"));

const canalCourant = readFileSync(join(racine, "packages/core/index.js"), "utf8")
  .includes('CANAL = "production"') ? "production" : "beta";

function generer(canal) {
  // Dans la copie production, la source est déjà transformée : on vérifie
  // l'arbre courant au lieu de régénérer depuis une source bêta absente.
  if (canalCourant === "production") return racine;
  const sortie = mkdtempSync(join(tmpdir(), `pwavron-${canal}-`));
  execFileSync("node", ["tools/promouvoir.mjs", "--canal", canal, "--sortie", sortie], {
    cwd: racine,
  });
  process.on("exit", () => rmSync(sortie, { recursive: true, force: true }));
  return sortie;
}

test("bêta : noindex, canonical vers production, pas de sitemap", { skip: canalCourant === "production" }, () => {
  const beta = generer("beta");
  for (const page of config.pages) {
    const html = readFileSync(join(beta, page.fichier), "utf8");
    assert.match(html, /name="robots" content="noindex, follow"/, page.fichier);
    assert.ok(
      html.includes(`rel="canonical" href="https://mialai-ai.github.io/pwavron/${page.chemin}"`),
      page.fichier,
    );
    assert.match(html, /id="descriptif-statique"/, page.fichier);
  }
  assert.equal(existsSync(join(beta, "sitemap.xml")), false);
  assert.match(readFileSync(join(beta, "robots.txt"), "utf8"), /Allow: \//);
});

test("production : indexable, SEO complet, sitemap, caches cloisonnés", () => {
  const prod = generer("production");
  const titres = new Set();
  for (const page of config.pages) {
    const html = readFileSync(join(prod, page.fichier), "utf8");
    assert.match(html, /name="robots" content="index, follow"/, page.fichier);
    assert.ok(
      html.includes(`rel="canonical" href="https://mialai-ai.github.io/pwavron/${page.chemin}"`),
      page.fichier,
    );
    assert.match(html, /property="og:image"/, page.fichier);
    assert.match(html, /"@type":"WebApplication"/, page.fichier);
    assert.match(html, /"price":"0"/, page.fichier);
    assert.match(html, /id="descriptif-statique"/, page.fichier);
    assert.doesNotMatch(html, /badge">Bêta/, page.fichier);
    const titre = html.match(/<title>([^<]*)<\/title>/)[1];
    assert.ok(!titres.has(titre), `titre en double : ${titre}`);
    titres.add(titre);
  }
  const sitemap = readFileSync(join(prod, "sitemap.xml"), "utf8");
  for (const page of config.pages) {
    assert.ok(sitemap.includes(`<loc>https://mialai-ai.github.io/pwavron/${page.chemin}</loc>`));
  }
  assert.match(
    readFileSync(join(prod, "robots.txt"), "utf8"),
    /Sitemap: https:\/\/mialai-ai\.github\.io\/pwavron\/sitemap\.xml/,
  );
  const core = readFileSync(join(prod, "packages/core/index.js"), "utf8");
  assert.match(core, /CANAL = "production"/);
  assert.doesNotMatch(core, /-beta\./);
  const sw = readFileSync(join(prod, "service-worker.js"), "utf8");
  assert.match(sw, /pwavron-prod-portail-/);
  assert.ok(!sw.includes("pwavron-" + "beta"));
});

test("avertissement bêta temporaire : production seulement, réglage unique", () => {
  const reglage = config.avertissementBetaProduction;
  assert.equal(typeof reglage?.actif, "boolean");
  assert.ok(reglage.texte.length > 0);
  const prod = generer("production");
  for (const page of config.pages) {
    const html = readFileSync(join(prod, page.fichier), "utf8");
    // Le référencement reste intact malgré l'avertissement.
    assert.match(html, /name="robots" content="index, follow"/, page.fichier);
    if (reglage.actif) {
      assert.ok(html.includes(`class="avertissement-beta" role="note">${reglage.texte}</p>`), page.fichier);
    } else {
      assert.ok(!html.includes("avertissement-beta"), page.fichier);
    }
  }
  if (canalCourant !== "production") {
    const beta = generer("beta");
    for (const page of config.pages) {
      const html = readFileSync(join(beta, page.fichier), "utf8");
      assert.ok(!html.includes("avertissement-beta"), page.fichier);
      assert.match(html, /name="robots" content="noindex, follow"/, page.fichier);
    }
  }
});
