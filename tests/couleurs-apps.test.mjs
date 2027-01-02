import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Couleurs PWApps : même couleur pour l'interface entière et le poivron
// du logo de chaque application. Contraste vérifié clair et sombre.
const APPS = {
  calculatrice: "#8a5a2b",            // marron
  "compagnon-musique": "#17171c",     // noir, notes blanches
  "gestionnaire-fichiers": "#f2c200", // jaune
  editeur: "#7c3aed",                 // violet
  convertisseur: "#d92b2b",           // rouge
  "lecteur-multimedia": "#f97316",    // orange
  "editeur-media": "#177245",         // vert
  documents: "#315fc4",               // bleu
  horloge: "#5b6470",                 // gris
  caracteres: "#c2187a",              // rose
};

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");

test("couleur PWApps cohérente : accent, theme, manifeste, catalogue", async () => {
  const catalogue = JSON.parse(await lire("apps/catalogue.json"));
  for (const [app, couleur] of Object.entries(APPS)) {
    const css = await lire(`apps/${app}/styles.css`);
    assert.match(css, new RegExp(`--accent:\\s*${couleur}`), `${app} accent`);
    assert.match(css, new RegExp(`--pw-accent:${couleur}`), `${app} socle`);
    assert.match(css, /accent-color:var\(--accent\)/, `${app} curseurs`);
    const sur = css.match(/--sur-accent:(#[0-9a-f]{6})/)[1];
    assert.ok(contraste(couleur, sur) >= 4.5,
      `${app} texte sur accent ${contraste(couleur, sur).toFixed(2)}`);
    const accent2 = css.match(/--accent-2:\s*(#[0-9a-f]{6})/)[1];
    assert.ok(contraste(accent2, "#0b0b12") >= 4.5,
      `${app} accent-2 sur sombre ${contraste(accent2, "#0b0b12").toFixed(2)}`);
    const clair = css.match(/prefers-color-scheme: light\)\{html:root\{--accent-2:(#[0-9a-f]{6})/)[1];
    assert.ok(contraste(clair, "#ffffff") >= 4.5,
      `${app} accent-2 sur clair ${contraste(clair, "#ffffff").toFixed(2)}`);
    const html = await lire(`apps/${app}/index.html`);
    assert.match(html, new RegExp(`theme-color" content="${couleur}"`), `${app} theme`);
    const manifeste = JSON.parse(await lire(`apps/${app}/manifest.webmanifest`));
    assert.equal(manifeste.theme_color, couleur, `${app} manifeste`);
    const entree = catalogue.applications.find((a) => a.lien?.includes(app));
    assert.equal(entree.couleur, couleur, `${app} catalogue`);
  }
  // Portail inchangé orange, distinct du Lecteur par son symbole.
  const portail = await lire("styles.css");
  assert.match(portail, /--accent: #ff8a3d/);
  assert.match(portail, /--carte-accent/);
});
