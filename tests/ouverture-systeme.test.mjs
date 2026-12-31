import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  DECLARATIONS_SYSTEME, LIMITE_FICHIER_SYSTEME, acceptPartage,
  assainirNomFichier, brancherOuvertureSysteme, consommerPartage,
  extensionsSysteme, filtrerFichiersSysteme, nomCachePartage,
} from "../packages/integrations/ouverture-systeme.js";

// Intégration système : « Ouvrir avec » (file_handlers, bureau seulement)
// et Partager (share_target, Android). Les manifestes et les service
// workers doivent refléter les déclarations partagées ; le POST de
// partage est simulé avec de vrais fichiers, déposé par le vrai script
// de service worker, puis consommé par le vrai module de page.

const APPLICATIONS = Object.keys(DECLARATIONS_SYSTEME);

test("déclarations : types exacts par application", () => {
  const editeur = extensionsSysteme("editeur");
  for (const ext of ["txt", "md", "tex", "html", "py", "js", "css", "json"]) {
    assert.ok(editeur.includes(ext), `Éditeur de code doit ouvrir .${ext}`);
  }
  const lecteur = extensionsSysteme("lecteur-multimedia");
  for (const ext of ["png", "jpg", "gif", "svg", "mp3", "opus", "mp4", "mkv", "webp"]) {
    assert.ok(lecteur.includes(ext), `Lecteur doit ouvrir .${ext}`);
  }
  assert.ok(!lecteur.includes("zip"), "les archives vont au Gestionnaire");
  assert.ok(!lecteur.includes("avi"), "AVI non lu par le Lecteur, non déclaré");
  const convertisseur = extensionsSysteme("convertisseur");
  for (const ext of ["webp", "png", "opus", "mp3", "docx", "odt", "pdf", "zip", "7z", "json", "csv"]) {
    assert.ok(convertisseur.includes(ext), `Convertisseur doit convertir .${ext}`);
  }
  assert.deepEqual(extensionsSysteme("gestionnaire-fichiers").sort(),
    ["7z", "gz", "rar", "tar", "tgz", "zip"]);
});

test("manifestes : file_handlers et share_target conformes aux déclarations", async () => {
  for (const app of APPLICATIONS) {
    const manifeste = JSON.parse(
      await readFile(new URL(`../apps/${app}/manifest.webmanifest`, import.meta.url), "utf8"));
    const declaration = DECLARATIONS_SYSTEME[app];
    assert.equal(manifeste.file_handlers?.length, 1, app);
    assert.equal(manifeste.file_handlers[0].action, "./", app);
    assert.deepEqual(manifeste.file_handlers[0].accept, declaration.accept, app);
    assert.equal(manifeste.share_target?.action, "partage", app);
    assert.equal(manifeste.share_target.method, "POST", app);
    assert.equal(manifeste.share_target.enctype, "multipart/form-data", app);
    assert.deepEqual(manifeste.share_target.params.files,
      [{ name: "fichiers", accept: acceptPartage(app) }], app);
    if (declaration.texte) {
      assert.equal(manifeste.share_target.params.text, "texte", app);
      assert.equal(manifeste.share_target.params.url, "lien", app);
      assert.equal(manifeste.share_target.params.title, "titre", app);
    } else {
      assert.equal(manifeste.share_target.params.text, undefined, app);
    }
    // Le service worker branche le partage avec la même liste, précache
    // le module de page, et laisse le chemin « partage » au gestionnaire.
    const sw = await readFile(new URL(`../apps/${app}/service-worker.js`, import.meta.url), "utf8");
    const appel = sw.match(new RegExp(
      `brancherPartageSysteme\\("${app}", \\[([^\\]]*)\\]\\)`));
    assert.ok(appel, `${app} : brancherPartageSysteme absent du service worker`);
    const extensionsSw = [...appel[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(extensionsSw, extensionsSysteme(app), app);
    assert.ok(sw.includes('"../../packages/integrations/ouverture-systeme.js"'), app);
    assert.ok(sw.includes('importScripts("../../packages/integrations/partage-sw.js")'), app);
    // L'application branche la réception dès son démarrage.
    const code = await readFile(new URL(`../apps/${app}/app.js`, import.meta.url), "utf8");
    assert.ok(code.includes(`brancherOuvertureSysteme("${app}"`), app);
    assert.ok(code.includes("réinstallation peut être nécessaire"), app);
    assert.ok(code.includes("bureau"), app);
  }
});

test("assainissement et validation à la réception", () => {
  assert.equal(assainirNomFichier("../../etc/passwd.txt"), "passwd.txt");
  assert.equal(assainirNomFichier("..\\..\\note.md"), "note.md");
  assert.equal(assainirNomFichier(".."), "fichier-partage");
  assert.equal(assainirNomFichier(""), "fichier-partage");
  const { acceptes, refuses } = filtrerFichiersSysteme("lecteur-multimedia", [
    new File(["x"], "photo.png", { type: "image/png" }),
    new File(["x"], "programme.exe"),
    { name: "gros.mp4", size: LIMITE_FICHIER_SYSTEME + 1, type: "video/mp4" },
  ]);
  assert.deepEqual(acceptes.map((f) => f.name), ["photo.png"]);
  assert.equal(refuses.length, 2);
  assert.match(refuses[0].raison, /non pris en charge/);
  assert.match(refuses[1].raison, /trop gros/);
});

// Faux Cache Storage partagé entre le service worker simulé et la page.
function fauxCaches() {
  const magasins = new Map();
  return {
    magasins,
    async open(nom) {
      if (!magasins.has(nom)) magasins.set(nom, new Map());
      const magasin = magasins.get(nom);
      return {
        async put(cle, reponse) { magasin.set(String(cle), reponse.clone()); },
        async match(cle) { return magasin.get(String(cle))?.clone(); },
      };
    },
    async delete(nom) { return magasins.delete(nom); },
  };
}

async function serviceWorkerPartage(cachesImpl) {
  const code = await readFile(
    new URL("../packages/integrations/partage-sw.js", import.meta.url), "utf8");
  const ecouteurs = {};
  const selfSimule = {
    location: { origin: "https://exemple.test" },
    addEventListener(type, fn) { (ecouteurs[type] ??= []).push(fn); },
  };
  new Function("self", "caches", code)(selfSimule, cachesImpl);
  return { selfSimule, ecouteurs };
}

async function posterPartage(ecouteurs, app, formulaire) {
  const evenement = {
    request: new Request(
      `https://exemple.test/pwavron-beta/apps/${app}/partage`,
      { method: "POST", body: formulaire }),
    reponse: null,
    respondWith(promesse) { this.reponse = promesse; },
  };
  for (const fn of ecouteurs.fetch) fn(evenement);
  assert.ok(evenement.reponse, "le POST de partage doit être intercepté");
  return evenement.reponse;
}

test("partage Android simulé : dépôt cloisonné, redirection sans contenu, consommation et nettoyage", async () => {
  const cachesImpl = fauxCaches();
  const { selfSimule, ecouteurs } = await serviceWorkerPartage(cachesImpl);
  selfSimule.PwavronPartageSW.brancherPartageSysteme(
    "editeur", extensionsSysteme("editeur"));

  const formulaire = new FormData();
  formulaire.append("fichiers",
    new File(["# Note partagée\n"], "note.md", { type: "text/markdown" }));
  formulaire.append("fichiers",
    new File(["<h1>Site</h1>"], "page.html", { type: "text/html" }));
  formulaire.append("fichiers", new File(["MZ"], "programme.exe"));
  const reponse = await posterPartage(ecouteurs, "editeur", formulaire);
  assert.equal(reponse.status, 303);
  const cible = reponse.headers.get("location");
  assert.match(cible, /\/apps\/editeur\/\?partage=1$/);
  assert.ok(!cible.includes("note"), "aucun nom de fichier dans l'URL");

  globalThis.location = { href: "https://exemple.test/pwavron-beta/apps/editeur/?partage=1" };
  const partage = await consommerPartage("editeur", cachesImpl);
  assert.deepEqual(partage.fichiers.map((f) => f.name), ["note.md", "page.html"]);
  assert.equal(await partage.fichiers[0].text(), "# Note partagée\n");
  assert.equal(partage.refuses.length, 1);
  assert.equal(partage.refuses[0].nom, "programme.exe");
  assert.ok(!cachesImpl.magasins.has(nomCachePartage("editeur")),
    "cache de partage nettoyé après consommation");
  assert.equal(await consommerPartage("editeur", cachesImpl), null);
});

test("partage texte et lien vers l'Éditeur de code, refus propre si rien de valide", async () => {
  const cachesImpl = fauxCaches();
  const { selfSimule, ecouteurs } = await serviceWorkerPartage(cachesImpl);
  selfSimule.PwavronPartageSW.brancherPartageSysteme(
    "editeur", extensionsSysteme("editeur"));

  const formulaire = new FormData();
  formulaire.append("titre", "Un titre");
  formulaire.append("texte", "Un texte partagé");
  formulaire.append("lien", "https://exemple.test/article");
  const reponse = await posterPartage(ecouteurs, "editeur", formulaire);
  assert.match(reponse.headers.get("location"), /partage=1$/);
  globalThis.location = { href: "https://exemple.test/pwavron-beta/apps/editeur/?partage=1" };
  const partage = await consommerPartage("editeur", cachesImpl);
  assert.equal(partage.texte, "Un texte partagé");
  assert.equal(partage.url, "https://exemple.test/article");
  assert.equal(partage.fichiers.length, 0);

  const invalide = new FormData();
  invalide.append("fichiers", new File(["MZ"], "programme.exe"));
  const reponseInvalide = await posterPartage(ecouteurs, "editeur", invalide);
  assert.match(reponseInvalide.headers.get("location"), /partage=erreur$/);
  assert.equal(await consommerPartage("editeur", cachesImpl), null);
});

test("« Ouvrir avec » simulé : launchQueue livre les fichiers validés", async () => {
  const recus = [];
  const messages = [];
  const fenetre = {
    launchQueue: {
      consommateur: null,
      setConsumer(fn) { this.consommateur = fn; },
    },
    location: { search: "", pathname: "/pwavron-beta/apps/convertisseur/" },
    history: { replaceState() {} },
    caches: fauxCaches(),
  };
  brancherOuvertureSysteme("convertisseur",
    (livraison) => recus.push(livraison),
    { signaler: (message) => messages.push(message), fenetre });
  assert.ok(fenetre.launchQueue.consommateur, "consommateur enregistré dès le démarrage");
  await fenetre.launchQueue.consommateur({
    files: [
      { getFile: async () => new File(["opus"], "son.opus", { type: "audio/opus" }) },
      { getFile: async () => new File(["webp"], "image.webp", { type: "image/webp" }) },
      { getFile: async () => new File(["MZ"], "programme.exe") },
    ],
  });
  assert.equal(recus.length, 1);
  assert.equal(recus[0].source, "ouvrir-avec");
  assert.deepEqual(recus[0].fichiers.map((f) => f.name), ["son.opus", "image.webp"]);
  assert.match(messages.join(" "), /programme\.exe/);
});

test("scopes : le portail ne capture plus les applications", async () => {
  const base = "https://mialai-ai.github.io/pwavron-beta/";
  const portail = JSON.parse(await readFile(
    new URL("../manifest.webmanifest", import.meta.url), "utf8"));
  // Scope réduit à la propre page du portail, start_url dedans.
  assert.equal(portail.scope, "./index.html");
  assert.equal(portail.start_url, "./index.html");
  assert.equal(portail.id, "./index.html");
  const scopePortail = new URL(portail.scope, base).pathname;
  const dansPortail = (url) => new URL(url, base).pathname.startsWith(scopePortail);
  assert.ok(dansPortail("index.html"));
  assert.ok(!dansPortail("apps/editeur/"), "les applications sont hors du scope du portail");
  assert.ok(!dansPortail("apps/convertisseur/"));

  // Chaque application : scope limité à son dossier, id stable, aucun
  // chevauchement entre applications, toutes hors du scope du portail.
  const catalogue = JSON.parse(await readFile(
    new URL("../apps/catalogue.json", import.meta.url), "utf8"));
  const scopes = [];
  for (const application of catalogue.applications.filter((a) => a.lien)) {
    const manifeste = JSON.parse(await readFile(
      new URL(`../apps/${application.id}/manifest.webmanifest`, import.meta.url), "utf8"));
    assert.equal(manifeste.scope, ".", application.id);
    assert.equal(manifeste.id, "./", application.id);
    const scope = new URL(manifeste.scope, new URL(application.lien, base)).pathname;
    assert.equal(scope, `/pwavron-beta/apps/${application.id}/`, application.id);
    assert.ok(!scope.startsWith(scopePortail), application.id);
    for (const autre of scopes) {
      assert.ok(!scope.startsWith(autre) && !autre.startsWith(scope),
        `${application.id} chevauche ${autre}`);
    }
    scopes.push(scope);
    // Retour vers le portail dans son scope, pour le rouvrir installé.
    const html = await readFile(
      new URL(`../apps/${application.id}/index.html`, import.meta.url), "utf8");
    assert.ok(html.includes('href="../../index.html"'), application.id);
    // Lien du catalogue : vers le dossier de l'application, hors portail.
    assert.equal(application.lien, `apps/${application.id}/`);
    assert.ok(!dansPortail(application.lien), application.id);
  }

  // Service worker du portail : navigations vers apps/ laissées passer,
  // catalogue et logos toujours servis pour le hors connexion.
  const swPortail = await readFile(
    new URL("../service-worker.js", import.meta.url), "utf8");
  assert.match(swPortail, /request\.mode === "navigate"/);
  assert.match(swPortail, /apps\\\//);
  assert.ok(swPortail.includes('"apps/catalogue.json"'));
});

test("filet du portail : mêmes extensions autorisées par application", async () => {
  const portail = await readFile(
    new URL("../service-worker.js", import.meta.url), "utf8");
  assert.ok(portail.includes(
    'importScripts("packages/integrations/partage-sw.js")'));
  assert.ok(portail.includes("brancherFiletPartagePortail"));
  for (const app of APPLICATIONS) {
    const appel = portail.match(new RegExp(`"${app}": \\[([^\\]]*)\\]`));
    assert.ok(appel, `${app} absent du filet du portail`);
    const extensions = [...appel[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(extensions, extensionsSysteme(app), app);
  }
});
