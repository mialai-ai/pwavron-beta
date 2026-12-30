import assert from "node:assert/strict";
import test from "node:test";
import {
  actionsPourEntrees, declarerActionsIntegres, lancerActionInterApp,
  lireDemandeInterApp, preparerDemandeInterApp,
} from "../packages/integrations/index.js";

test("registre inter-applications : actions selon type, lecteur multimédia inclus", () => {
  declarerActionsIntegres();
  const ids = (entrees, options) => actionsPourEntrees(entrees, options).map((a) => a.id);
  assert.ok(ids([{ nom: "note.md", kind: "file" }]).includes("editer"));
  assert.ok(ids([{ nom: "note.md", kind: "file" }]).includes("convertir"));
  assert.ok(ids([{ nom: "photo.webp", kind: "file" }]).includes("convertir"));
  assert.ok(ids([{ nom: "photo.webp", kind: "file" }]).includes("voir-galerie"));
  assert.ok(ids([{ nom: "chanson.opus", kind: "file" }]).includes("lire-media"));
  assert.ok(ids([{ nom: "film.mkv", kind: "file" }]).includes("lire-media"));
  assert.ok(ids([{ nom: "sauvegarde.7z", kind: "file" }]).includes("parcourir-archive"));
  assert.ok(ids([{ nom: "a.mp3", kind: "file" }, { nom: "b.opus", kind: "file" }]).includes("convertir"));
  assert.ok(!ids([{ nom: "a.md", kind: "file" }, { nom: "b.md", kind: "file" }]).includes("editer"));
});

test("demande inter-application : contexte, retour, expiration, navigation", () => {
  const memoire = new Map();
  globalThis.localStorage = {
    getItem: (cle) => memoire.get(cle) ?? null,
    setItem: (cle, valeur) => memoire.set(cle, valeur),
    removeItem: (cle) => memoire.delete(cle),
  };
  let url = null;
  const demande = lancerActionInterApp("convertir",
    [{ nom: "photo.webp", kind: "file", segments: ["Images", "photo.webp"] }],
    {
      source: "reel", racineNom: "Documents", pile: ["Images"],
      retour: { app: "gestionnaire-fichiers", url: "../gestionnaire-fichiers/", libelle: "Retour aux Fichiers", pile: ["Images"] },
    },
    (cible) => { url = cible; });
  assert.equal(url, "../convertisseur/");
  assert.equal(demande.retour.pile[0], "Images");
  const lue = lireDemandeInterApp({ action: "convertir" });
  assert.equal(lue.entrees[0].segments.join("/"), "Images/photo.webp");
  assert.equal(lireDemandeInterApp({ action: "convertir" }), null);
  preparerDemandeInterApp({ action: "editer", entrees: [{ nom: "a.md", segments: ["a.md"] }] });
  const cle = [...memoire.keys()][0];
  const vieille = JSON.parse(memoire.get(cle));
  vieille.horodatage = Date.now() - 3_700_000;
  memoire.set(cle, JSON.stringify(vieille));
  assert.equal(lireDemandeInterApp(), null);
});
