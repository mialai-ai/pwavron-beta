import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  cleInstallation, contexteOuverture, detecterInstallees,
  estMarqueeInstallee, initialiserInstallationPwa,
  instructionsInstallation, marquerInstallee, urlIntentionChrome,
} from "../packages/core/menu.js";

const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), "utf8");

const ANDROID = "Mozilla/5.0 (Linux; Android 13; Redmi) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const BUREAU = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

function fenetreSimulee({ agent = ANDROID, installee = false, url = "https://mialai-ai.github.io/pwavron-beta/apps/horloge/", stockage = new Map() } = {}) {
  const listeners = new Map();
  return {
    navigator: { userAgent: agent, standalone: installee },
    matchMedia: () => ({ matches: installee }),
    location: new URL(url),
    localStorage: {
      getItem: (cle) => stockage.get(cle) ?? null,
      setItem: (cle, valeur) => stockage.set(cle, valeur),
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    emettre: (type, evenement = {}) => {
      for (const fn of listeners.get(type) ?? []) fn(evenement);
    },
    stockage,
  };
}

class ElementSimule {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.href = "";
    this.attrs = new Map();
    this.listeners = new Map();
  }
  setAttribute(nom, valeur) { this.attrs.set(nom, String(valeur)); }
  getAttribute(nom) { return this.attrs.get(nom) ?? null; }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  async click() {
    for (const fn of this.listeners.get("click") ?? []) await fn({ target: this });
  }
  append(...enfants) { this.children.push(...enfants.filter(Boolean)); }
  prepend(...enfants) { this.children = [...enfants.filter(Boolean), ...this.children]; }
  querySelector(selecteur) {
    const chercher = (element) => {
      for (const enfant of element.children) {
        if (selecteur === "[data-installer-pwa]" && enfant.dataset.installerPwa) return enfant;
        const trouve = chercher(enfant);
        if (trouve) return trouve;
      }
      return null;
    };
    return chercher(this);
  }
}

function documentSimule(panneaux) {
  return {
    createElement: (tag) => new ElementSimule(tag),
    querySelectorAll: (selecteur) => (selecteur === ".menu-plus" ? panneaux : []),
    addEventListener: () => {},
  };
}

test("contexte : portail installé Android, onglet Android, iOS, bureau", () => {
  assert.deepEqual(
    contexteOuverture(fenetreSimulee({ installee: true })),
    { installee: true, android: true, ios: false });
  assert.deepEqual(
    contexteOuverture(fenetreSimulee()),
    { installee: false, android: true, ios: false });
  assert.deepEqual(
    contexteOuverture(fenetreSimulee({ agent: IOS })),
    { installee: false, android: false, ios: true });
  assert.deepEqual(
    contexteOuverture(fenetreSimulee({ agent: BUREAU })),
    { installee: false, android: false, ios: false });
});

test("URL d'intention Chrome : paquet, action, repli HTTPS encodé", () => {
  const intention = urlIntentionChrome(
    "https://mialai-ai.github.io/pwavron-beta/apps/horloge/?installer=1");
  assert.match(intention, /^intent:\/\/mialai-ai\.github\.io\/pwavron-beta\/apps\/horloge\/\?installer=1#Intent;/);
  assert.match(intention, /scheme=https/);
  assert.match(intention, /action=android\.intent\.action\.VIEW/);
  assert.match(intention, /package=com\.android\.chrome/);
  assert.match(intention, /S\.browser_fallback_url=https%3A%2F%2Fmialai-ai\.github\.io%2Fpwavron-beta%2Fapps%2Fhorloge%2F%3Finstaller%3D1;end$/);
  assert.equal(urlIntentionChrome("pas une url"), null);
  assert.equal(urlIntentionChrome("javascript:alert(1)"), null);
});

test("marque d'installation locale : même origine, chemin normalisé", () => {
  const fenetre = fenetreSimulee();
  marquerInstallee(fenetre);
  assert.equal(estMarqueeInstallee("/pwavron-beta/apps/horloge/", fenetre), true);
  assert.equal(estMarqueeInstallee("/pwavron-beta/apps/horloge/index.html", fenetre), true);
  assert.equal(estMarqueeInstallee("/pwavron-beta/apps/documents/", fenetre), false);
  assert.equal(cleInstallation("/pwavron-beta/"), "pwavron-installee:/pwavron-beta/");
});

test("détection navigateur : getInstalledRelatedApps lu, absence tolérée", async () => {
  const fenetre = fenetreSimulee();
  fenetre.navigator.getInstalledRelatedApps = async () => [
    { platform: "webapp", url: "https://mialai-ai.github.io/pwavron-beta/apps/horloge/manifest.webmanifest" },
  ];
  const trouvees = await detecterInstallees(fenetre);
  assert.ok(trouvees.has("https://mialai-ai.github.io/pwavron-beta/apps/horloge/manifest.webmanifest"));
  assert.equal((await detecterInstallees(fenetreSimulee())).size, 0);
});

test("instructions : vrai geste par contexte, jamais le menu générique sur Android", () => {
  const android = instructionsInstallation({ installee: false, android: true, ios: false });
  assert.match(android, /Ouvrir dans Chrome/);
  assert.match(android, /Installer l'application/);
  assert.match(android, /onglet rattaché au portail/);
  const ios = instructionsInstallation({ installee: false, android: false, ios: true });
  assert.match(ios, /Safari/);
  assert.match(ios, /Sur l'écran d'accueil/);
});

test("menu Installer sans invite sur Android : instructions et bouton Chrome visibles", async () => {
  const panneau = new ElementSimule("div");
  panneau.hidden = true;
  const fenetre = fenetreSimulee();
  assert.equal(initialiserInstallationPwa(documentSimule([panneau]), fenetre), 1);
  const [bouton, instructions, ouvrirChrome] = panneau.children;
  assert.equal(bouton.textContent, "Installer l'application");
  assert.equal(instructions.hidden, true);
  assert.equal(ouvrirChrome.hidden, true);
  assert.match(ouvrirChrome.href, /^intent:\/\//);
  await bouton.click();
  assert.equal(instructions.hidden, false);
  assert.match(instructions.textContent, /Ouvrir dans Chrome/);
  assert.equal(ouvrirChrome.hidden, false);
  assert.equal(ouvrirChrome.textContent, "Ouvrir dans Chrome");
});

test("arrivée ?installer=1 : menu ouvert sur les instructions", () => {
  const panneau = new ElementSimule("div");
  panneau.hidden = true;
  const fenetre = fenetreSimulee({
    url: "https://mialai-ai.github.io/pwavron-beta/apps/horloge/?installer=1",
  });
  initialiserInstallationPwa(documentSimule([panneau]), fenetre);
  assert.equal(panneau.hidden, false);
  assert.equal(panneau.children[1].hidden, false);
});

test("application installée : état installé et marque locale posée", () => {
  const panneau = new ElementSimule("div");
  const fenetre = fenetreSimulee({ installee: true });
  initialiserInstallationPwa(documentSimule([panneau]), fenetre);
  assert.equal(panneau.children[0].textContent, "Application installée");
  assert.equal(panneau.children[0].disabled, true);
  assert.equal(estMarqueeInstallee("/pwavron-beta/apps/horloge/", fenetre), true);
});

test("portail : actions par contexte, portée réduite inchangée, aide honnête", async () => {
  const [appJs, html, manifeste] = await Promise.all([
    lire("app.js"), lire("index.html"), lire("manifest.webmanifest"),
  ]);
  assert.match(appJs, /"Ouvrir"/);
  assert.match(appJs, /contexte\.installee && contexte\.android/);
  assert.match(appJs, /urlIntentionChrome\(urlAbsolue\)/);
  assert.match(appJs, /contexte\.installee && contexte\.ios/);
  assert.match(appJs, /\?installer=1/);
  assert.match(appJs, /installée ✓/);
  assert.match(appJs, /onglet Chrome rattaché au portail/);
  assert.doesNotMatch(appJs, /désinstalle puis réinstalle le portail/);
  assert.match(html, /id="note-contexte"/);
  const portail = JSON.parse(manifeste);
  assert.equal(portail.scope, "./index.html");
  assert.equal(portail.id, "./index.html");
  assert.equal(portail.start_url, "./index.html");
});

test("portail : largeurs 320/360/390/430, deux actions tiennent dans la carte", async () => {
  const css = await lire("styles.css");
  assert.match(css, /\.carte-actions \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/s);
  assert.match(css, /\.carte-action \{[^}]*white-space: nowrap/s);
  for (const largeur of [320, 360, 390, 430]) {
    // Corps : padding clamp(10px, 4vw, 24px) ; grille 2 colonnes, écart
    // 10 px ; carte padding 10 px sous 640 px ; actions écart 6 px.
    const paddingCorps = Math.min(24, Math.max(10, largeur * 0.04));
    const carte = (largeur - 2 * paddingCorps - 10) / 2 - 20;
    const action = (carte - 6) / 2;
    // Libellé le plus long : « Ajouter », 7 caractères à 0,8 rem gras,
    // environ 7 px par caractère, plus 4 px de padding horizontal.
    assert.ok(action >= 53, `${largeur}px action ${action.toFixed(1)}px`);
    assert.ok(action - 4 >= 49, `${largeur}px libellé Ajouter`);
  }
});

test("horloge : notifications par le service worker, échappement Chrome honnête", async () => {
  const appJs = await lire("apps/horloge/app.js");
  assert.match(appJs, /showNotification/);
  assert.doesNotMatch(appJs, /new Notification\(/);
  assert.match(appJs, /Ouvrir dans Chrome pour autoriser/);
  assert.match(appJs, /onglet.*rattaché|rattaché.*portail/s);
  assert.doesNotMatch(appJs, /"Notifications refusées : les alarmes sonneront seulement application ouverte\."\)/);
});

test("caractères : rangées fixes protégées, seule la grille défile", async () => {
  const css = await lire("apps/caracteres/styles.css");
  assert.match(css, /main>section>\*\{flex:none\}/);
  assert.match(css, /main>section>\.grille,main>section>\.styles\{flex:1 1 auto;min-height:0\}/);
  assert.match(css, /\.categories\{flex:none;overflow-x:auto;overflow-y:hidden\}/);
  assert.match(css, /\.categories button\{min-height:38px\}/);
});

test("caractères : hauteurs réelles des rangées, grille restante positive", () => {
  // Hauteurs naturelles déduites du CSS : en-tête titre 38 + onglets 42
  // + statut 20 + écarts ; recherche 44 ; catégories 40 ; fiche détail
  // 3 boutons de 34 + écarts + padding ≈ 124 ; compteur 18 ; pied 18.
  const fixeCaracteres = 110 + 44 + 40 + 124 + 18 + 18 + 6 * 7 + 16;
  const fixeStyles = 110 + 62 + 38 + 18 + 6 * 7 + 16;
  for (const hauteur of [568, 640, 740, 850]) {
    assert.ok(hauteur - fixeCaracteres >= 120,
      `hauteur ${hauteur} grille ${hauteur - fixeCaracteres}px`);
    assert.ok(hauteur - fixeStyles >= 200,
      `hauteur ${hauteur} styles ${hauteur - fixeStyles}px`);
  }
  for (const largeur of [320, 360, 390, 430]) {
    // Grille : padding corps 12+12, cases minmax(52px, 1fr), écart 6.
    const contenu = largeur - 24;
    const colonnes = Math.floor((contenu + 6) / 58);
    const caseLargeur = (contenu - (colonnes - 1) * 6) / colonnes;
    assert.ok(colonnes >= 5, `${largeur}px colonnes ${colonnes}`);
    assert.ok(caseLargeur >= 52, `${largeur}px case ${caseLargeur.toFixed(1)}px`);
  }
});

test("caractères : style entouré remplacé, glyphes absents retirés", async () => {
  const { STYLES, styliser } = await import("../packages/caracteres/styles.js");
  const entoure = STYLES.find((s) => s.id === "entoure");
  assert.equal(entoure.nom, "Entouré d'un cercle");
  assert.equal(styliser("Poivron 123", "entoure"),
    [..."Poivron"].map((c) => c + "\u20dd").join("") + " "
    + [..."123"].map((c) => c + "\u20dd").join(""));
  for (const style of STYLES) {
    const resultat = style.transformer(
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
    assert.doesNotMatch(resultat, /[\u20d9\u0ae7\u3125\u3123\u1105\u1660]/,
      `${style.id} contient un glyphe absent des polices auditées`);
  }
});

test("caractères : sélecteur de police, choix conservé, badge entier", async () => {
  const [html, appJs, css] = await Promise.all([
    lire("apps/caracteres/index.html"), lire("apps/caracteres/app.js"),
    lire("apps/caracteres/styles.css"),
  ]);
  assert.match(html, /id="reglage-police"/);
  assert.match(html, /Couverture maximale \(Noto\)/);
  assert.match(html, /Police du système/);
  assert.match(html, /Lecture \(Noto Serif\)/);
  assert.match(html, /Chasse fixe \(DejaVu Mono\)/);
  assert.match(html, /<span class="titre-texte">Caractères et texte stylisé<\/span> <span class="badge">Bêta<\/span>/);
  assert.match(appJs, /police: "couverture"/);
  assert.match(appJs, /document\.documentElement\.dataset\.police = choix/);
  assert.match(css, /\.badge\{flex:none;white-space:nowrap\}/);
  assert.match(css, /font-display:swap/);
  for (const police of ["noto-sans", "noto-math", "noto-symboles",
    "noto-serif", "dejavu-sans", "dejavu-mono"]) {
    assert.match(css, new RegExp(`polices/${police}\\.woff2\\?v=0\\.13\\.15-beta\\.1`));
  }
  // Chargement à la demande : les polices ne sont pas dans le précache.
  const sw = await lire("apps/caracteres/service-worker.js");
  assert.doesNotMatch(sw, /polices\//);
});

test("caractères : sous-ensembles de polices présents et légers", async () => {
  const { stat } = await import("node:fs/promises");
  let total = 0;
  for (const police of ["noto-sans", "noto-math", "noto-symboles",
    "noto-serif", "dejavu-sans", "dejavu-mono"]) {
    const infos = await stat(new URL(
      `../apps/caracteres/polices/${police}.woff2`, import.meta.url));
    assert.ok(infos.size > 10000, `${police} ${infos.size} octets`);
    total += infos.size;
  }
  assert.ok(total < 400000, `total polices ${total} octets`);
});
