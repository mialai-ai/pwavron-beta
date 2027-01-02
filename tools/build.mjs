// Construction du site statique bêta dans dist/.
// Code original, aucune dépendance : bibliothèque standard de Node seulement.

import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(racine, "dist");

const fichiers = [
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  "service-worker.js",
  "assets",
  "apps",
  "packages",
];

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const fichier of fichiers) {
  await cp(join(racine, fichier), join(dist, fichier), { recursive: true });
}
await writeFile(
  join(dist, "version.json"),
  JSON.stringify({ canal: "beta", version: "0.13.12-beta.1" }, null, 2) + "\n",
);
console.log("Site bêta construit dans dist/");
