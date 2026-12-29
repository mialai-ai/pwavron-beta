// Worker Python Pwavron : Pyodide épinglé hébergé localement, matplotlib
// inclus, aucun CDN, aucun accès aux fichiers réels ni au réseau fourni
// au code exécuté. Arrêter = terminer ce worker depuis l'application.
// Code d'intégration original ; Pyodide MPL-2.0, matplotlib et
// dépendances sous leurs licences (voir docs/CREDITS.md).

import { loadPyodide } from "../../packages/python/vendor/pyodide-314.0.8/pyodide.mjs";
import { PREAMBULE_PYTHON, RECOLTE_FIGURES_PYTHON } from "../../packages/editeur/execution.js";

let pyodide = null;

async function demarrer(entrees) {
  if (!pyodide) {
    const indexURL = new URL(
      "../../packages/python/vendor/pyodide-314.0.8/", self.location.href).href;
    pyodide = await loadPyodide({ indexURL });
    await pyodide.loadPackage(["matplotlib"]);
    await pyodide.runPythonAsync(PREAMBULE_PYTHON);
  }
  const lignes = [...entrees];
  pyodide.setStdin({ stdin: () => (lignes.length ? lignes.shift() : null) });
  pyodide.setStdout({ batched: (texte) => postMessage({ type: "sortie", texte }) });
  pyodide.setStderr({ batched: (texte) => postMessage({ type: "erreur", texte }) });
  return pyodide;
}

onmessage = async (evenement) => {
  const { code, entrees = [] } = evenement.data;
  try {
    const py = await demarrer(entrees);
    await py.runPythonAsync(code);
    const images = await py.runPythonAsync(RECOLTE_FIGURES_PYTHON);
    for (const image of images?.toJs?.() ?? []) {
      postMessage({ type: "figure", image });
    }
    postMessage({ type: "termine" });
  } catch (erreur) {
    postMessage({ type: "erreur", texte: erreur?.message ?? String(erreur) });
    postMessage({ type: "termine", erreur: true });
  }
};
