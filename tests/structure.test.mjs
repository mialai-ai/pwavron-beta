import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { CANAL, VERSION, espaceDeNoms } from "../packages/core/index.js";
import { listerModules } from "../packages/modules/index.js";

test("le canal est la bêta et les données sont cloisonnées", () => {
  assert.equal(CANAL, "beta");
  assert.match(VERSION, /beta/);
  assert.equal(espaceDeNoms("portail"), "pwavron-beta:portail:");
});

test("le catalogue est valide et sans doublon", async () => {
  const brut = await readFile(new URL("../apps/catalogue.json", import.meta.url), "utf8");
  const { applications } = JSON.parse(brut);
  assert.ok(applications.length >= 10);
  const ids = applications.map((application) => application.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const application of applications) {
    assert.ok(application.nom && application.description && application.statut);
  }
});

test("aucun module tiers n'est enregistré pour le moment", () => {
  assert.deepEqual(listerModules(), []);
});

test("le manifeste annonce le canal bêta", async () => {
  const brut = await readFile(new URL("../manifest.webmanifest", import.meta.url), "utf8");
  const manifeste = JSON.parse(brut);
  assert.match(manifeste.name, /Bêta/);
  assert.ok(manifeste.icons.length >= 2);
});
