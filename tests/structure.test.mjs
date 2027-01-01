import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { CANAL, VERSION, espaceDeNoms } from "../packages/core/index.js";
import { listerModules } from "../packages/modules/index.js";

test("le canal est cohérent et les données sont cloisonnées", () => {
  assert.ok(["beta", "production"].includes(CANAL));
  if (CANAL === "beta") assert.match(VERSION, /beta/);
  else assert.doesNotMatch(VERSION, /beta/);
  assert.equal(espaceDeNoms("portail"), `pwavron-${CANAL}:portail:`);
});

test("le catalogue est valide et sans doublon", async () => {
  const brut = await readFile(new URL("../apps/catalogue.json", import.meta.url), "utf8");
  const { applications } = JSON.parse(brut);
  assert.ok(applications.length >= 9);
  const ids = applications.map((application) => application.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const application of applications) {
    assert.ok(application.nom && application.description && application.statut);
  }
});

test("aucun module tiers n'est enregistré pour le moment", () => {
  assert.deepEqual(listerModules(), []);
});

test("le manifeste annonce le canal", async () => {
  const brut = await readFile(new URL("../manifest.webmanifest", import.meta.url), "utf8");
  const manifeste = JSON.parse(brut);
  if (CANAL === "beta") assert.match(manifeste.name, /Bêta/);
  else assert.doesNotMatch(manifeste.name, /Bêta/);
  assert.ok(manifeste.icons.length >= 2);
});
