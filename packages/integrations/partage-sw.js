// Réception du partage système (share_target) dans le service worker.
//
// Script classique chargé par importScripts depuis le service worker de
// chaque application concernée : les service workers Pwavron ne sont pas
// des modules, pour rester compatibles partout. Le menu Partager
// d'Android envoie un POST multipart vers « partage » dans le scope de
// l'application installée ; ce gestionnaire valide types, nombre et
// tailles, dépose les fichiers dans un cache cloisonné par application
// (pwavron-beta-partage-<application>), puis redirige en 303 vers
// l'application avec le seul drapeau ?partage=1. Aucun contenu, aucun
// nom de fichier ne passe dans l'URL. L'application consomme le cache au
// démarrage et le supprime (voir ouverture-systeme.js). Aucun envoi
// réseau : le POST est intercepté localement, jamais transmis.
//
// Les limites et la validation d'extension reflètent
// ouverture-systeme.js ; tests/ouverture-systeme.test.mjs vérifie que la
// liste d'extensions passée par chaque service worker correspond aux
// déclarations.

(function () {
  var LIMITE_FICHIER = 512 * 1024 * 1024;
  var LIMITE_TOTAL = 512 * 1024 * 1024;
  var LIMITE_NOMBRE = 50;

  function assainirNom(nom) {
    var propre = String(nom == null ? "" : nom).split(/[\\/]/).pop() || "";
    propre = propre.replace(/[\0-\x1f\x7f]/g, "").trim();
    if (!propre || propre === "." || propre === "..") propre = "fichier-partage";
    if (propre.length > 200) {
      var point = propre.lastIndexOf(".");
      var extension = point > 0 ? propre.slice(point) : "";
      propre = propre.slice(0, 200 - extension.length) + extension;
    }
    return propre;
  }

  function extensionDe(nom) {
    var base = String(nom || "").toLowerCase();
    var point = base.lastIndexOf(".");
    return point > 0 ? base.slice(point + 1) : "";
  }

  // brancherPartageSysteme("editeur", ["txt", "md", ...])
  // À appeler au début du service worker, avant son gestionnaire fetch
  // habituel, qui doit laisser passer le chemin « partage ».
  function brancherPartageSysteme(application, extensions) {
    var autorisees = {};
    (extensions || []).forEach(function (ext) { autorisees[ext] = true; });
    var nomCache = "pwavron-beta-partage-" + application;

    self.addEventListener("fetch", function (evenement) {
      var url;
      try { url = new URL(evenement.request.url); } catch (e) { return; }
      if (url.origin !== self.location.origin) return;
      if (!/\/partage$/.test(url.pathname)) return;
      // Seul le POST du menu Partager est intercepté ; un GET direct sur
      // ce chemin repart vers l'application sans drapeau de contenu.
      if (evenement.request.method !== "POST") {
        evenement.respondWith(Response.redirect(
          new URL(".", url).href, 303));
        return;
      }
      evenement.respondWith((async function () {
        var cible = new URL(".", url);
        try {
          var formulaire = await evenement.request.formData();
          var bruts = formulaire.getAll("fichiers")
            .filter(function (valeur) {
              return valeur && typeof valeur === "object" && "name" in valeur;
            });
          var titre = String(formulaire.get("titre") || "").slice(0, 500);
          var texte = String(formulaire.get("texte") || "").slice(0, 100000);
          var lien = String(formulaire.get("lien") || "").slice(0, 4000);
          var retenus = [];
          var refuses = [];
          var total = 0;
          bruts.forEach(function (fichier) {
            var nom = assainirNom(fichier.name);
            if (retenus.length >= LIMITE_NOMBRE) {
              refuses.push({ nom: nom, raison: "plus de " + LIMITE_NOMBRE + " fichiers" });
            } else if (!autorisees[extensionDe(nom)]) {
              refuses.push({ nom: nom, raison: "type non pris en charge par cette application" });
            } else if ((fichier.size || 0) > LIMITE_FICHIER) {
              refuses.push({ nom: nom, raison: "fichier trop gros (512 Mo maximum)" });
            } else if (total + (fichier.size || 0) > LIMITE_TOTAL) {
              refuses.push({ nom: nom, raison: "total trop gros (512 Mo maximum)" });
            } else {
              total += fichier.size || 0;
              retenus.push({ fichier: fichier, nom: nom });
            }
          });
          if (!retenus.length && !texte && !lien) {
            cible.searchParams.set("partage", "erreur");
            return Response.redirect(cible.href, 303);
          }
          // Un nouveau partage remplace l'ancien non consommé.
          await caches.delete(nomCache);
          var cache = await caches.open(nomCache);
          var meta = {
            horodatage: Date.now(),
            titre: titre,
            texte: texte,
            url: lien,
            refuses: refuses,
            fichiers: retenus.map(function (retenu) {
              return {
                nom: retenu.nom,
                type: retenu.fichier.type || "",
                taille: retenu.fichier.size || 0,
                dernierModifie: retenu.fichier.lastModified || Date.now(),
              };
            }),
          };
          for (var i = 0; i < retenus.length; i++) {
            await cache.put(
              new URL("partage-fichier-" + i, url).href,
              new Response(retenus[i].fichier, {
                headers: { "Content-Type": retenus[i].fichier.type || "application/octet-stream" },
              }));
          }
          await cache.put(new URL("partage-meta", url).href,
            new Response(JSON.stringify(meta), {
              headers: { "Content-Type": "application/json" },
            }));
          cible.searchParams.set("partage", "1");
          return Response.redirect(cible.href, 303);
        } catch (erreur) {
          // Stockage plein ou formulaire illisible : message lisible dans
          // l'application, rien de chargé, aucun détail dans l'URL.
          try { await caches.delete(nomCache); } catch (e) { /* sans gravité */ }
          cible.searchParams.set("partage", "erreur");
          return Response.redirect(cible.href, 303);
        }
      })());
    });
  }

  self.PwavronPartageSW = { brancherPartageSysteme: brancherPartageSysteme };
})();
