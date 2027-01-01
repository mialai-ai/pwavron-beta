// Promotion de canal Pwavron : transforme une copie du code pour le canal
// cible (beta ou production) sans refaire le référencement à la main.
// Usage :
//   node tools/promouvoir.mjs --canal production --sortie /tmp/pwavron-prod
//   node tools/promouvoir.mjs --canal beta --sortie /tmp/pwavron-beta
// La source est le dépôt courant (canal bêta). La copie produite est prête
// à synchroniser vers le dépôt du canal cible. Voir docs/PROMOTION.md.
// Code original, aucune dépendance.

import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (nom) => {
  const i = args.indexOf(nom);
  return i >= 0 ? args[i + 1] : null;
};
const canal = option("--canal");
const sortie = option("--sortie");
if (!["beta", "production"].includes(canal) || !sortie) {
  console.error("Usage : node tools/promouvoir.mjs --canal beta|production --sortie <dossier>");
  process.exit(2);
}
const prod = canal === "production";
const config = JSON.parse(await readFile(join(racine, "tools/canaux.json"), "utf8"));
const baseProd = config.production.base;
const baseCanal = prod ? baseProd : config.beta.base;

const core = await readFile(join(racine, "packages/core/index.js"), "utf8");
const versionBeta = core.match(/VERSION = "([^"]+)"/)[1];
const version = prod ? versionBeta.replace(/-beta\.\d+$/, "") : versionBeta;

const EXCLUS = new Set([".git", "dist", "node_modules", "__pycache__"]);
await rm(sortie, { recursive: true, force: true });
await mkdir(sortie, { recursive: true });
await cp(racine, sortie, {
  recursive: true,
  filter: (src) => !EXCLUS.has(relative(racine, src).split("/")[0]),
});

const echapper = (texte) =>
  texte.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function fichiersTexte(dossier, extensions) {
  const trouves = [];
  for (const entree of await readdir(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name);
    if (entree.isDirectory()) {
      if (entree.name === "vendor" || EXCLUS.has(entree.name)) continue;
      trouves.push(...(await fichiersTexte(chemin, extensions)));
    } else if (extensions.some((ext) => entree.name.endsWith(ext))) {
      trouves.push(chemin);
    }
  }
  return trouves;
}

async function transformer(chemin, fonction) {
  const avant = await readFile(chemin, "utf8");
  const apres = fonction(avant);
  if (apres !== avant) await writeFile(chemin, apres);
}

// --- Identité de canal : caches, stockage, version, libellés -------------
for (const fichier of await fichiersTexte(sortie, [".js", ".mjs", ".html", ".json", ".webmanifest", ".css"])) {
  await transformer(fichier, (texte) => {
    let t = texte;
    if (prod) {
      t = t.replaceAll("pwavron-beta:", "pwavron-production:");
      t = t.replaceAll("pwavron-beta", "pwavron-prod");
      t = t.replaceAll("/pwavron-beta/", "/pwavron/");
      t = t.replaceAll(versionBeta, version);
      t = t.replaceAll(versionBeta.replaceAll(".", "\\."), version.replaceAll(".", "\\."));
      t = t.replaceAll("Pwavron Bêta", "Pwavron").replaceAll("Pwavron — Bêta", "Pwavron");
      t = t.replaceAll("Pwavron bêta", "Pwavron").replaceAll("Pwavron β", "Pwavron");
      t = t.replaceAll("Canal bêta.", "").replaceAll("canal bêta", "canal de production");
      t = t.replace(/<span class="badge">Bêta<\/span>/g, "");
      t = t.replace(/"canal": "beta"/g, '"canal": "production"');
      t = t.replace(/CANAL = "beta"/g, 'CANAL = "production"');
      t = t.replace(/"name": "pwavron-beta"/g, '"name": "pwavron"');
    }
    return t;
  });
}

// --- Référencement par page ---------------------------------------------
function blocSeo(page) {
  const canonique = baseProd + page.chemin;
  const image = baseProd + page.image;
  const lignes = [
    "<!-- seo:debut, généré par tools/promouvoir.mjs, ne pas éditer à la main -->",
  ];
  if (prod) {
    lignes.push(
      '  <meta name="robots" content="index, follow">',
      `  <link rel="canonical" href="${canonique}">`,
      '  <meta property="og:type" content="website">',
      '  <meta property="og:site_name" content="Pwavron">',
      '  <meta property="og:locale" content="fr_FR">',
      `  <meta property="og:title" content="${echapper(page.titre)}">`,
      `  <meta property="og:description" content="${echapper(page.description)}">`,
      `  <meta property="og:url" content="${canonique}">`,
      `  <meta property="og:image" content="${image}">`,
      '  <meta name="twitter:card" content="summary">',
      `  <meta name="twitter:title" content="${echapper(page.titre)}">`,
      `  <meta name="twitter:description" content="${echapper(page.description)}">`,
      `  <meta name="twitter:image" content="${image}">`,
      '  <script type="application/ld+json">',
      "  " + JSON.stringify({
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: page.nom,
        url: canonique,
        description: page.description,
        applicationCategory: page.categorie,
        operatingSystem: "Web, Android, Windows, macOS, Linux, ChromeOS",
        inLanguage: "fr",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
        license: "https://www.gnu.org/licenses/agpl-3.0.html",
      }),
      "  </script>",
    );
  } else {
    // Bêta non référencée : noindex, et canonical vers la production pour
    // consolider tout signal sur la version normale. robots.txt laisse
    // passer les robots, sinon ils ne liraient jamais ce noindex.
    lignes.push(
      '  <meta name="robots" content="noindex, follow">',
      `  <link rel="canonical" href="${canonique}">`,
    );
  }
  lignes.push("  <!-- seo:fin -->");
  return lignes.join("\n");
}

function blocDescriptif(page) {
  const prefixe = page.chemin === "" ? "" : "../../";
  const liens = config.pages
    .filter((p) => p.chemin !== page.chemin)
    .map((p) => `<li><a href="${prefixe}${p.chemin || "./"}">${echapper(p.nom)}</a></li>`)
    .join("");
  return [
    "<!-- descriptif:debut, généré par tools/promouvoir.mjs -->",
    `<section class="seo-descriptif" id="descriptif-statique" aria-label="Présentation">`,
    `<h2>${echapper(page.nom)}</h2>`,
    `<p>${echapper(page.description)}</p>`,
    `<ul>${page.fonctions.map((f) => `<li>${echapper(f)}</li>`).join("")}</ul>`,
    `<p>Gratuit, open source, sans compte, sans publicité, sans serveur : vos fichiers restent sur votre appareil et l'application fonctionne hors connexion après la première visite.</p>`,
    `<nav aria-label="Autres applications Pwavron"><ul>${liens}</ul></nav>`,
    "</section>",
    '<script>document.getElementById("descriptif-statique")?.remove();</script>',
    "<!-- descriptif:fin -->",
  ].join("\n");
}

// Avertissement temporaire demandé par Miai : la production reste une
// version bêta pour le moment. Réglage unique dans tools/canaux.json
// (avertissementBetaProduction.actif) : passer à false puis régénérer
// et promouvoir enlève l'avertissement partout, sans autre changement.
// Production seulement : la bêta garde son badge et son noindex, et le
// texte réel dans la page ne nuit pas au référencement.
const avertissement = config.avertissementBetaProduction;
const avertissementActif = prod && avertissement?.actif === true && avertissement.texte;

for (const page of config.pages) {
  const chemin = join(sortie, page.fichier);
  await transformer(chemin, (html) => {
    let t = html;
    t = t.replace(/\s*<!-- seo:debut[\s\S]*?<!-- seo:fin -->/, "");
    t = t.replace(/\s*<!-- descriptif:debut[\s\S]*?<!-- descriptif:fin -->/, "");
    t = t.replace(/\s*<!-- avertissement-beta:debut[\s\S]*?<!-- avertissement-beta:fin -->/, "");
    if (prod) {
      t = t.replace(/<title>[^<]*<\/title>/, `<title>${echapper(page.titre)}</title>`);
      t = t.replace(
        /<meta name="description" content="[^"]*">/,
        `<meta name="description" content="${echapper(page.description)}">`,
      );
    }
    t = t.replace("</head>", `${blocSeo(page)}\n</head>`);
    if (avertissementActif) {
      // Petite ligne discrète sous la version, dans l'en-tête du portail
      // et de chaque application, texte réel lisible sans JavaScript.
      t = t.replace(
        /(<p class="version" id="version"><\/p>)/,
        `$1\n      <!-- avertissement-beta:debut, généré par tools/promouvoir.mjs -->` +
          `\n      <p class="avertissement-beta" role="note">${echapper(avertissement.texte)}</p>` +
          `\n      <!-- avertissement-beta:fin -->`,
      );
    }
    const i = t.lastIndexOf('<script type="module"');
    t = t.slice(0, i) + blocDescriptif(page) + "\n  " + t.slice(i);
    return t;
  });
}

// --- robots.txt et sitemap.xml -------------------------------------------
if (prod) {
  const urls = config.pages
    .map((p) => `  <url><loc>${baseProd}${p.chemin}</loc><changefreq>weekly</changefreq></url>`)
    .join("\n");
  await writeFile(
    join(sortie, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  );
  await writeFile(
    join(sortie, "robots.txt"),
    `User-agent: *\nAllow: /\n\nSitemap: ${baseProd}sitemap.xml\n`,
  );
} else {
  await rm(join(sortie, "sitemap.xml"), { force: true });
  await writeFile(
    join(sortie, "robots.txt"),
    "# Canal bêta Pwavron : non référencé. Les robots peuvent lire les pages\n" +
      "# pour voir le noindex et la canonical vers la production.\n" +
      "User-agent: *\nAllow: /\n",
  );
}

// --- README du canal -------------------------------------------------------
await transformer(join(sortie, "README.md"), (readme) => {
  let t = readme;
  const liens = config.pages
    .slice(1)
    .map((p) => `- [${p.nom.replace(/ Pwavron$/, "")}](${baseCanal}${p.chemin}) : ${p.description.split(".")[0]}.`)
    .join("\n");
  const blocLiens = `## Applications en ligne\n\n- [Portail Pwavron](${baseCanal})\n${liens}\n`;
  t = t.replace(/## Applications en ligne[\s\S]*?(?=\n## )/, blocLiens);
  if (!t.includes("## Applications en ligne")) {
    t = t.replace("## État actuel", `${blocLiens}\n## État actuel`);
  }
  if (prod) {
    t = t.replace("# Pwavron — bêta", "# Pwavron");
    t = t.replace(
      /Ce dépôt est le canal \*\*bêta\*\*[\s\S]*?après validation\./,
      `Ce dépôt est la version normale, promue depuis la bêta après validation. ` +
        `Le développement et les tests se font sur le canal bêta, non référencé : https://mialai-ai.github.io/pwavron-beta/`,
    );
    t = t.replace("Site bêta : https://mialai-ai.github.io/pwavron-beta/",
      `Site : ${baseProd}\n\nApplications gratuites en ligne, sans compte, sans publicité et sans serveur : convertisseur de fichiers, calculatrice, lecteur multimédia, documents PDF et Office, éditeur de code, retouche photo et vidéo, gestionnaire de fichiers, accordeur et métronome. Tout fonctionne dans le navigateur, hors connexion, et aucun fichier n'est envoyé sur un serveur.`);
    t = t.replace(`Version bêta \`${versionBeta}\``, `Version \`${version}\``);
    if (avertissementActif && !t.includes(avertissement.texte)) {
      t = t.replace(`Site : ${baseProd}`, `Site : ${baseProd}\n\n> ${avertissement.texte}`);
    }
  }
  return t;
});

console.log(JSON.stringify({ canal, version, sortie, base: baseCanal }, null, 2));
