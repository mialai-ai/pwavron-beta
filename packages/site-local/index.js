// Moteur de lecture de site local Pwavron, code original sans dépendance.
//
// Lit un fichier HTML avec ses fichiers locaux (CSS, JS classiques et
// modules ES, images, polices, médias) et produit un document autonome
// à afficher dans un cadre sandboxé. Sécurité d'abord :
// - aucune ressource réseau : les références externes sont retirées et
//   signalées, et la CSP injectée interdit toute connexion ;
// - le cadre est sandboxé sans allow-same-origin : le site lu ne peut ni
//   accéder au parent, ni au stockage, ni aux données Pwavron ;
// - les chemins relatifs sont résolus dans une frontière explicite
//   (dossier choisi ou espace interne), jamais au-delà ;
// - les ressources manquantes ou trop grosses sont listées lisiblement.
//
// Deux portes d'entrée, un seul moteur : le Gestionnaire de fichiers
// (action « Lire le site ») et l'Éditeur de code (aperçu site du fichier en
// cours d'édition).

import { resoudreEntree } from "../files/index.js";

export const SANDBOX_SITE_LOCAL = "allow-scripts";
export const CSP_SITE_LOCAL = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export const LIMITE_RESSOURCE_OCTETS = 32 * 1024 * 1024;
export const LIMITE_SITE_OCTETS = 64 * 1024 * 1024;

const MIME = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", svg: "image/svg+xml",
  ico: "image/x-icon", bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
  eot: "application/vnd.ms-fontobject",
  mp3: "audio/mpeg", opus: "audio/opus", ogg: "audio/ogg", wav: "audio/wav",
  flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", weba: "audio/webm",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska",
  vtt: "text/vtt", srt: "text/plain", json: "application/json",
  pdf: "application/pdf", txt: "text/plain", md: "text/markdown",
  css: "text/css", js: "text/javascript", mjs: "text/javascript",
  html: "text/html", htm: "text/html", xml: "application/xml",
};
export function mimeSiteLocal(nom = "") {
  const ext = String(nom).toLowerCase().split(".").pop();
  return MIME[ext] ?? "application/octet-stream";
}


// Résout une référence depuis un dossier (segments relatifs à la
// frontière). Renvoie { type: "local", segments, fragment },
// { type: "externe", url }, { type: "bloque", raison } ou
// { type: "ignore" } pour les ancres et références vides.
export function resoudreCheminSite(baseSegments = [], reference = "") {
  const brut = String(reference ?? "").trim();
  if (!brut || brut.startsWith("#")) return { type: "ignore" };
  if (/^data:/i.test(brut)) return { type: "donnees", url: brut };
  if (/^(blob|javascript|vbscript|file):/i.test(brut)) {
    return { type: "bloque", raison: `référence interdite : ${brut.split(":")[0]}:` };
  }
  if (/^(mailto|tel|sms):/i.test(brut)) return { type: "bloque", raison: "lien externe bloqué" };
  if (/^(https?:)?\/\//i.test(brut)) return { type: "externe", url: brut };
  if (/^[a-z][a-z0-9+.-]*:/i.test(brut)) return { type: "externe", url: brut };
  const [cheminBrut, fragment = ""] = brut.split("#", 2);
  const chemin = cheminBrut.split("?")[0];
  if (!chemin) return { type: "ignore" };
  let decode;
  try { decode = decodeURIComponent(chemin); } catch { decode = chemin; }
  const segments = decode.startsWith("/") ? [] : [...baseSegments];
  for (const morceau of decode.split("/")) {
    if (!morceau || morceau === ".") continue;
    if (morceau === "..") {
      if (!segments.length) {
        return { type: "bloque", raison: `chemin hors du dossier autorisé : ${brut}` };
      }
      segments.pop();
      continue;
    }
    segments.push(morceau);
  }
  if (!segments.length) return { type: "bloque", raison: `chemin vide : ${brut}` };
  return { type: "local", segments, fragment };
}

function base64(octets) {
  let binaire = "";
  const pas = 0x8000;
  for (let i = 0; i < octets.length; i += pas) {
    binaire += String.fromCharCode(...octets.subarray(i, i + pas));
  }
  return btoa(binaire);
}

async function octetsDe(donnees) {
  if (donnees == null) return null;
  if (typeof donnees === "string") return new TextEncoder().encode(donnees);
  if (donnees instanceof Uint8Array) return donnees;
  if (donnees instanceof ArrayBuffer) return new Uint8Array(donnees);
  if (typeof donnees.arrayBuffer === "function") {
    return new Uint8Array(await donnees.arrayBuffer());
  }
  return null;
}
const texteDe = async (donnees) => {
  const octets = await octetsDe(donnees);
  return octets ? new TextDecoder().decode(octets) : null;
};

// Résolveur depuis un dossier Pwavron : segments relatifs à ce dossier.
export function lireRessourceDepuisDossier(dossier) {
  return async (segments) => {
    if (!dossier || !segments.length) return null;
    try {
      const { parent, entree } = await resoudreEntree(dossier, segments);
      if (entree.kind !== "file") return null;
      return parent.lireFichier(entree);
    } catch {
      return null;
    }
  };
}

class ContexteSite {
  constructor({ lireRessource, limiteRessource, limiteSite }) {
    this.lireRessource = lireRessource;
    this.limiteRessource = limiteRessource;
    this.limiteSite = limiteSite;
    this.total = 0;
    this.ressources = [];
    this.manquantes = [];
    this.bloquees = [];
    this.cache = new Map();
  }
  noter(liste, valeur) {
    if (!liste.includes(valeur)) liste.push(valeur);
  }
  async lire(segments, reference) {
    const cle = segments.join("/");
    if (this.cache.has(cle)) return this.cache.get(cle);
    let resultat = null;
    try {
      const donnees = this.lireRessource ? await this.lireRessource(segments) : null;
      const octets = await octetsDe(donnees);
      if (!octets) {
        this.noter(this.manquantes, reference || cle);
      } else if (octets.length > this.limiteRessource) {
        this.noter(this.bloquees,
          `ressource trop grosse (${Math.round(octets.length / 1048576)} Mio) : ${reference || cle}`);
      } else if (this.total + octets.length > this.limiteSite) {
        this.noter(this.bloquees, `site trop gros, ressource écartée : ${reference || cle}`);
      } else {
        this.total += octets.length;
        this.noter(this.ressources, cle);
        resultat = octets;
      }
    } catch {
      this.noter(this.manquantes, reference || cle);
    }
    this.cache.set(cle, resultat);
    return resultat;
  }
  async lireTexte(segments, reference) {
    const octets = await this.lire(segments, reference);
    return octets ? new TextDecoder().decode(octets) : null;
  }
  async urlDonnees(segments, reference) {
    const octets = await this.lire(segments, reference);
    if (!octets) return null;
    return `data:${mimeSiteLocal(segments[segments.length - 1])};base64,${base64(octets)}`;
  }
}

// --- CSS : @import récursif et url() locales en données, externes bloquées ---
async function traiterCss(ctx, css, baseSegments, profondeur = 0) {
  let resultat = "";
  let reste = String(css);
  const motifImport = /@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)|"([^"]*)"|'([^']*)')\s*([^;]*);/i;
  for (;;) {
    const trouve = reste.match(motifImport);
    if (!trouve) break;
    resultat += await traiterUrlsCss(ctx, reste.slice(0, trouve.index), baseSegments);
    const reference = (trouve[1] ?? trouve[2] ?? trouve[3] ?? trouve[4] ?? trouve[5] ?? "").trim();
    const media = (trouve[6] ?? "").trim();
    const resolution = resoudreCheminSite(baseSegments, reference);
    if (resolution.type === "local" && profondeur < 8) {
      const texte = await ctx.lireTexte(resolution.segments, reference);
      if (texte != null) {
        const interne = await traiterCss(
          ctx, texte, resolution.segments.slice(0, -1), profondeur + 1);
        resultat += media && !/^supports\b/i.test(media)
          ? `@media ${media} {\n${interne}\n}\n` : `${interne}\n`;
      }
    } else if (resolution.type === "externe") {
      ctx.noter(ctx.bloquees, `feuille externe bloquée : ${reference}`);
    } else if (resolution.type === "bloque") {
      ctx.noter(ctx.bloquees, resolution.raison);
    }
    reste = reste.slice(trouve.index + trouve[0].length);
  }
  resultat += await traiterUrlsCss(ctx, reste, baseSegments);
  return resultat;
}

async function traiterUrlsCss(ctx, css, baseSegments) {
  const motif = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
  let resultat = "";
  let dernier = 0;
  for (const trouve of css.matchAll(motif)) {
    resultat += css.slice(dernier, trouve.index);
    const reference = (trouve[1] ?? trouve[2] ?? trouve[3] ?? "").trim();
    const resolution = resoudreCheminSite(baseSegments, reference);
    if (resolution.type === "donnees") {
      resultat += trouve[0];
    } else if (resolution.type === "local") {
      const url = await ctx.urlDonnees(resolution.segments, reference);
      resultat += url ? `url("${url}")` : "url(data:,)";
    } else if (resolution.type === "ignore") {
      resultat += trouve[0];
    } else {
      ctx.noter(ctx.bloquees,
        resolution.type === "externe"
          ? `ressource externe bloquée : ${reference}` : resolution.raison);
      resultat += "url(data:,)";
    }
    dernier = trouve.index + trouve[0].length;
  }
  return resultat + css.slice(dernier);
}

// --- Modules ES locaux : regroupés en un script classique ---
// Imports statiques et dynamiques relatifs, exports courants. Les
// spécificateurs nus ou externes sont bloqués et signalés.
async function regrouperModules(ctx, entree, baseSegments) {
  const modules = new Map();
  let compteur = 0;
  const charger = async (code, base, nom) => {
    const id = compteur++;
    const module = { id, code, base, nom };
    modules.set(id, module);
    const imports = [];
    const motif = /\bimport\s+(?:([^'";]+?)\s+from\s+)?(["'])([^"']+)\2|\bexport\s+(\{[^}]*\}|\*)\s+from\s+(["'])([^"']+)\5|\bimport\s*\(\s*(["'])([^"']+)\7\s*\)/g;
    for (const trouve of code.matchAll(motif)) {
      const reference = trouve[3] ?? trouve[6] ?? trouve[8];
      const resolution = resoudreCheminSite(base, reference);
      if (resolution.type !== "local") {
        ctx.noter(ctx.bloquees,
          resolution.type === "externe"
            ? `module externe bloqué : ${reference}`
            : `module bloqué : ${reference}`);
        imports.push({ trouve: trouve[0], id: -1, clause: trouve[1], reexport: trouve[4], dynamique: Boolean(trouve[8]) });
        continue;
      }
      const texte = await ctx.lireTexte(resolution.segments, reference);
      if (texte == null) {
        imports.push({ trouve: trouve[0], id: -1, clause: trouve[1], reexport: trouve[4], dynamique: Boolean(trouve[8]) });
        continue;
      }
      const sousId = await charger(texte, resolution.segments.slice(0, -1), reference);
      imports.push({ trouve: trouve[0], id: sousId, clause: trouve[1], reexport: trouve[4], dynamique: Boolean(trouve[8]) });
    }
    module.imports = imports;
    return id;
  };
  const idEntree = await charger(entree, baseSegments, "module en ligne");
  const transformer = (module) => {
    let code = module.code;
    for (const imp of module.imports) {
      const remplacement = imp.dynamique
        ? (imp.id >= 0 ? `__pwavronRequire(${imp.id})` : `Promise.reject(new Error("Module local introuvable ou bloqué"))`)
        : "";
      code = code.split(imp.trouve).join(remplacement);
    }
    const liaisons = [];
    for (const imp of module.imports) {
      if (imp.dynamique) continue;
      if (imp.id < 0) {
        if (imp.clause) {
          for (const nom of nomsImportes(imp.clause)) liaisons.push(`const ${nom} = undefined;`);
        }
        continue;
      }
      if (imp.reexport) {
        if (imp.reexport.trim() === "*") {
          liaisons.push(`Object.assign(__exports, await __pwavronRequire(${imp.id}));`);
        } else {
          const paires = imp.reexport.slice(1, -1).split(",").map((p) => p.trim()).filter(Boolean);
          liaisons.push(`{ const __m = await __pwavronRequire(${imp.id}); `
            + paires.map((p) => {
              const [source, alias] = p.split(/\s+as\s+/).map((x) => x.trim());
              return `__exports[${JSON.stringify(alias ?? source)}] = __m[${JSON.stringify(source)}];`;
            }).join(" ") + " }");
        }
        continue;
      }
      if (!imp.clause) {
        liaisons.push(`await __pwavronRequire(${imp.id});`);
        continue;
      }
      const clause = imp.clause.trim();
      const espaceNom = clause.match(/^\*\s+as\s+([\w$]+)$/);
      if (espaceNom) {
        liaisons.push(`const ${espaceNom[1]} = await __pwavronRequire(${imp.id});`);
        continue;
      }
      const accolades = clause.match(/\{([^}]*)\}/);
      const defaut = clause.replace(/\{[^}]*\}/, "").replace(/,/g, " ").trim()
        .match(/^([\w$]+)$/)?.[1];
      const noms = accolades
        ? accolades[1].split(",").map((p) => p.trim()).filter(Boolean).map((p) => {
          const [source, alias] = p.split(/\s+as\s+/).map((x) => x.trim());
          return alias ? `${source}: ${alias}` : source;
        }) : [];
      if (defaut) noms.unshift(`default: ${defaut}`);
      liaisons.push(noms.length
        ? `const { ${noms.join(", ")} } = await __pwavronRequire(${imp.id});`
        : `await __pwavronRequire(${imp.id});`);
    }
    code = code
      .replace(/\bexport\s+default\s+/g, "__exports.default = ")
      .replace(/\bexport\s+(async\s+function|function|class|const|let|var)\s+([\w$]+)/g,
        (tout, genre, nom) => `${genre} ${nom}`)
      .replace(/\bexport\s*\{([^}]*)\}\s*;?/g, (tout, liste) => liste.split(",")
        .map((p) => p.trim()).filter(Boolean).map((p) => {
          const [source, alias] = p.split(/\s+as\s+/).map((x) => x.trim());
          return `__exports[${JSON.stringify(alias ?? source)}] = ${source};`;
        }).join("\n"))
      .replace(/\bimport\.meta\.url\b/g, "location.href")
      .replace(/\bimport\.meta\b/g, "({ url: location.href })");
    const exportsDeclares = [...module.code.matchAll(
      /\bexport\s+(?:async\s+function|function|class|const|let|var)\s+([\w$]+)/g)]
      .map((m) => `__exports[${JSON.stringify(m[1])}] = ${m[1]};`);
    return `async function(__exports, __pwavronRequire) {\n${liaisons.join("\n")}\n${code}\n${exportsDeclares.join("\n")}\n}`;
  };
  const definitions = [...modules.values()]
    .map((module) => `${module.id}: ${transformer(module)}`).join(",\n");
  return `(() => {
const __pwavronModules = {\n${definitions}\n};
const __pwavronCache = new Map();
async function __pwavronRequire(id) {
  if (!__pwavronCache.has(id)) {
    const exports = {};
    __pwavronCache.set(id, (async () => {
      await __pwavronModules[id](exports, __pwavronRequire);
      return exports;
    })());
  }
  return __pwavronCache.get(id);
}
__pwavronRequire(${idEntree}).catch((erreur) => console.error(erreur));
})();`;
}
function nomsImportes(clause) {
  const noms = [];
  const accolades = clause.match(/\{([^}]*)\}/);
  if (accolades) {
    for (const partie of accolades[1].split(",").map((p) => p.trim()).filter(Boolean)) {
      noms.push(partie.split(/\s+as\s+/).pop().trim());
    }
  }
  const reste = clause.replace(/\{[^}]*\}/, "").replace(/,/g, " ").trim();
  const defaut = reste.match(/^([\w$]+)$/)?.[1]
    ?? reste.match(/\*\s+as\s+([\w$]+)/)?.[1];
  if (defaut) noms.push(defaut);
  return noms;
}

// --- Attributs HTML ---
function attributs(balise) {
  const resultat = new Map();
  const motif = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+)))?/g;
  const corps = balise.replace(/^<\/?[a-zA-Z][^\s/>]*/, "").replace(/\/?>$/, "");
  for (const trouve of corps.matchAll(motif)) {
    resultat.set(trouve[1].toLowerCase(), trouve[2] ?? trouve[3] ?? trouve[4] ?? "");
  }
  return resultat;
}
const echapperAttribut = (valeur) => String(valeur)
  .replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function reconstruire(nom, attrs) {
  const parties = [...attrs.entries()]
    .map(([cle, valeur]) => valeur === "" ? cle : `${cle}="${echapperAttribut(valeur)}"`);
  return `<${nom}${parties.length ? " " + parties.join(" ") : ""}>`;
}
const echapperScript = (code) => String(code).replace(/<\/script/gi, "<\\/script");
const echapperStyle = (css) => String(css).replace(/<\/style/gi, "<\\/style");

const SCRIPT_NAVIGATION = `<script>
document.addEventListener("click", (evenement) => {
  const lien = evenement.target.closest && evenement.target.closest("[data-pwavron-page]");
  if (!lien) return;
  evenement.preventDefault();
  parent.postMessage({ type: "pwavron-site-page", page: lien.dataset.pwavronPage }, "*");
});
<\/script>`;

// Construit le document autonome. `pages` contient les autres pages
// locales liées, par identifiant, pour la navigation par le parent.
export async function construireSiteLocal({
  nom = "index.html",
  html = "",
  baseSegments = [],
  lireRessource = null,
  limiteRessource = LIMITE_RESSOURCE_OCTETS,
  limiteSite = LIMITE_SITE_OCTETS,
} = {}) {
  const ctx = new ContexteSite({ lireRessource, limiteRessource, limiteSite });
  const pages = {};
  const pagesVues = new Map();
  const construirePage = async (texteHtml, base, nomPage, profondeur) => {
    let documentHtml = String(texteHtml);
    const modulesADeplacer = [];

    // Feuilles de style et icônes locales ; le reste des <link> est retiré.
    const liens = [...documentHtml.matchAll(/<link\b[^>]*>/gi)];
    for (const lien of liens) {
      const attrs = attributs(lien[0]);
      const rel = (attrs.get("rel") ?? "").toLowerCase();
      const href = attrs.get("href") ?? "";
      const resolution = resoudreCheminSite(base, href);
      let remplacement = "";
      if (rel.includes("stylesheet") && resolution.type === "local") {
        const css = await ctx.lireTexte(resolution.segments, href);
        if (css != null) {
          const traite = await traiterCss(ctx, css, resolution.segments.slice(0, -1));
          const media = attrs.get("media");
          remplacement = `<style${media ? ` media="${echapperAttribut(media)}"` : ""}>${echapperStyle(traite)}</style>`;
        }
      } else if (rel.includes("icon") && resolution.type === "local") {
        const url = await ctx.urlDonnees(resolution.segments, href);
        if (url) {
          attrs.set("href", url);
          remplacement = reconstruire("link", attrs);
        }
      } else if (resolution.type === "externe") {
        ctx.noter(ctx.bloquees, `ressource externe bloquée : ${href}`);
      } else if (resolution.type === "bloque") {
        ctx.noter(ctx.bloquees, resolution.raison);
      }
      documentHtml = documentHtml.replace(lien[0], () => remplacement);
    }

    // Styles en ligne : url() et @import traités comme les feuilles.
    const styles = [...documentHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)];
    for (const style of styles) {
      const traite = await traiterCss(ctx, style[1], base);
      documentHtml = documentHtml.replace(style[0],
        () => `<style>${echapperStyle(traite)}</style>`);
    }
    // Attributs style : url() locales seulement.
    const stylesAttribut = [...documentHtml.matchAll(/\bstyle\s*=\s*"([^"]*)"|\bstyle\s*=\s*'([^']*)'/gi)];
    for (const trouve of stylesAttribut) {
      const valeur = trouve[1] ?? trouve[2] ?? "";
      if (!/url\(/i.test(valeur)) continue;
      const traite = await traiterUrlsCss(ctx, valeur, base);
      documentHtml = documentHtml.replace(trouve[0],
        () => `style="${echapperAttribut(traite)}"`);
    }

    // Scripts : classiques intégrés sur place, modules regroupés et
    // déplacés en fin de document (ils sont différés par nature).
    const scripts = [...documentHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
    for (const script of scripts) {
      const attrs = attributs(`<script${script[1]}>`);
      const type = (attrs.get("type") ?? "").toLowerCase();
      const src = attrs.get("src");
      let remplacement = "";
      if (type && !["module", "text/javascript", "application/javascript"].includes(type)) {
        remplacement = script[0]; // JSON-LD, gabarits : inchangés, inertes
      } else if (src) {
        const resolution = resoudreCheminSite(base, src);
        if (resolution.type === "local") {
          const code = await ctx.lireTexte(resolution.segments, src);
          if (code != null) {
            if (type === "module") {
              modulesADeplacer.push(await regrouperModules(
                ctx, code, resolution.segments.slice(0, -1)));
            } else {
              remplacement = `<script>${echapperScript(code)}<\/script>`;
            }
          }
        } else if (resolution.type === "externe") {
          ctx.noter(ctx.bloquees, `script externe bloqué : ${src}`);
        } else if (resolution.type === "bloque") {
          ctx.noter(ctx.bloquees, resolution.raison);
        }
      } else if (type === "module") {
        modulesADeplacer.push(await regrouperModules(ctx, script[2], base));
      } else {
        remplacement = script[0];
      }
      documentHtml = documentHtml.replace(script[0], () => remplacement);
    }

    // Médias et ressources embarquées.
    const balisesMedia = [...documentHtml.matchAll(
      /<(img|source|video|audio|track|input|embed|object|iframe)\b[^>]*>/gi)];
    for (const balise of balisesMedia) {
      const nomBalise = balise[1].toLowerCase();
      const attrs = attributs(balise[0]);
      if (["embed", "object", "iframe"].includes(nomBalise)) {
        const reference = attrs.get("src") ?? attrs.get("data") ?? "";
        if (reference) ctx.noter(ctx.bloquees, `contenu embarqué bloqué : ${reference}`);
        attrs.delete("src"); attrs.delete("data"); attrs.delete("srcdoc");
        documentHtml = documentHtml.replace(balise[0], () => reconstruire(nomBalise, attrs));
        continue;
      }
      for (const attribut of ["src", "poster"]) {
        const reference = attrs.get(attribut);
        if (!reference) continue;
        const resolution = resoudreCheminSite(base, reference);
        if (resolution.type === "local") {
          const url = await ctx.urlDonnees(resolution.segments, reference);
          if (url) attrs.set(attribut, url);
          else attrs.delete(attribut);
        } else if (resolution.type === "externe" || resolution.type === "bloque") {
          ctx.noter(ctx.bloquees,
            resolution.type === "externe"
              ? `ressource externe bloquée : ${reference}` : resolution.raison);
          attrs.delete(attribut);
        }
      }
      const srcset = attrs.get("srcset");
      if (srcset && !/data:/i.test(srcset)) {
        const parties = [];
        for (const candidat of srcset.split(",")) {
          const [reference, ...descripteur] = candidat.trim().split(/\s+/);
          if (!reference) continue;
          const resolution = resoudreCheminSite(base, reference);
          if (resolution.type === "local") {
            const url = await ctx.urlDonnees(resolution.segments, reference);
            if (url) parties.push([url, ...descripteur].join(" "));
          } else if (resolution.type === "externe") {
            ctx.noter(ctx.bloquees, `ressource externe bloquée : ${reference}`);
          }
        }
        if (parties.length) attrs.set("srcset", parties.join(", "));
        else attrs.delete("srcset");
      }
      documentHtml = documentHtml.replace(balise[0], () => reconstruire(nomBalise, attrs));
    }

    // Liens : pages locales par navigation parent, externes bloqués.
    const ancres = [...documentHtml.matchAll(/<a\b[^>]*>/gi)];
    for (const ancre of ancres) {
      const attrs = attributs(ancre[0]);
      const href = attrs.get("href");
      if (!href) continue;
      const resolution = resoudreCheminSite(base, href);
      if (resolution.type === "local" && /\.html?$/i.test(resolution.segments.at(-1))) {
        const cle = resolution.segments.join("/");
        if (!pagesVues.has(cle) && profondeur < 4) {
          const texte = await ctx.lireTexte(resolution.segments, href);
          if (texte != null) {
            const id = `page-${pagesVues.size + 1}`;
            pagesVues.set(cle, id);
            pages[id] = await construirePage(
              texte, resolution.segments.slice(0, -1),
              resolution.segments.at(-1), profondeur + 1);
          }
        }
        const id = pagesVues.get(cle);
        if (id) {
          attrs.set("href", "#");
          attrs.set("data-pwavron-page", id);
        } else {
          attrs.delete("href");
          ctx.noter(ctx.bloquees, `page locale non lue : ${href}`);
        }
      } else if (resolution.type === "local") {
        attrs.delete("href");
        ctx.noter(ctx.bloquees, `téléchargement local bloqué dans le site lu : ${href}`);
      } else if (resolution.type === "externe" || resolution.type === "bloque") {
        attrs.delete("href");
        ctx.noter(ctx.bloquees,
          resolution.type === "externe"
            ? `lien externe bloqué : ${href}` : resolution.raison);
      }
      attrs.delete("target");
      documentHtml = documentHtml.replace(ancre[0], () => reconstruire("a", attrs));
    }

    // Formulaires, base, rafraîchissement : neutralisés.
    documentHtml = documentHtml
      .replace(/<base\b[^>]*>/gi, "")
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh[^>]*>/gi, "")
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, "")
      .replace(/(<form\b[^>]*?)\saction\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "$1");

    const enteteSecurite = `<meta http-equiv="Content-Security-Policy" content="${CSP_SITE_LOCAL}">`
      + `<meta name="referrer" content="no-referrer">`;
    if (/<head\b[^>]*>/i.test(documentHtml)) {
      documentHtml = documentHtml.replace(/<head\b[^>]*>/i, (trouve) => trouve + enteteSecurite);
    } else if (/<html\b[^>]*>/i.test(documentHtml)) {
      documentHtml = documentHtml.replace(/<html\b[^>]*>/i,
        (trouve) => `${trouve}<head>${enteteSecurite}</head>`);
    } else {
      documentHtml = `<!doctype html><html><head>${enteteSecurite}</head><body>${documentHtml}</body></html>`;
    }
    const fin = SCRIPT_NAVIGATION
      + modulesADeplacer.map((code) => `<script>${echapperScript(code)}<\/script>`).join("");
    if (/<\/body\s*>/i.test(documentHtml)) {
      documentHtml = documentHtml.replace(/<\/body\s*>/i, () => `${fin}</body>`);
    } else {
      documentHtml += fin;
    }
    return documentHtml;
  };

  const documentHtml = await construirePage(html, baseSegments, nom, 0);
  return {
    html: documentHtml,
    pages,
    ressources: ctx.ressources,
    manquantes: ctx.manquantes,
    bloquees: ctx.bloquees,
    sandbox: SANDBOX_SITE_LOCAL,
  };
}
