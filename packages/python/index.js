// Module Python optionnel Pwavron : Pyodide 314.0.8 (CPython 3.14.2,
// MPL-2.0) avec matplotlib 3.10.8 et ses dépendances, épinglés et
// hébergés localement dans le dépôt bêta, jamais précachés, aucun CDN.
// Téléchargement seulement sur demande explicite, poids affiché avant,
// cache hors-ligne ensuite, supprimable. Code d'intégration original.

export const VERSION_PYTHON = "314.0.8";
export const CACHE_PYTHON = "pwavron-beta-python-314.0.8";
export const DOSSIER_PYTHON = "packages/python/vendor/pyodide-314.0.8/";
export const TAILLE_PYTHON = 26797465;
export const FICHIERS_PYTHON = [
  {
    "nom": "contourpy-1.3.3-cp314-cp314-pyemscripten_2026_0_wasm32.whl",
    "taille": 118874,
    "sha256": "0ac15ebf9f820d2d1c3526388aa2818b631cb6c4aae1682efd6b4cc12c1f302c"
  },
  {
    "nom": "cycler-0.12.1-py3-none-any.whl",
    "taille": 8321,
    "sha256": "8ee450085f15b47f78b034d60059af6a3649e98fa5dde073363437742cc0b4ea"
  },
  {
    "nom": "fonttools-4.62.1-py3-none-any.whl",
    "taille": 1152647,
    "sha256": "0d1516e073fd0a8d8e6d9af46417b6a26209a42518024a18f7085e72d2599605"
  },
  {
    "nom": "kiwisolver-1.5.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl",
    "taille": 36616,
    "sha256": "47781998156721147c128a3c74547d5703e0e3cc454d8203e629339368308a93"
  },
  {
    "nom": "matplotlib-3.10.8-cp314-cp314-pyemscripten_2026_0_wasm32.whl",
    "taille": 6982033,
    "sha256": "722857932f8f62eac64f8439af15c94d427f9fb945f9590cd242805c983d2d54"
  },
  {
    "nom": "numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl",
    "taille": 2960568,
    "sha256": "a292c1f5d7d8a2208cd5e94fc467604c131cabcd2fc14fed6eefde121e7fabdf"
  },
  {
    "nom": "packaging-26.1-py3-none-any.whl",
    "taille": 95852,
    "sha256": "565acbbea54da30348b6d68b6a54373e6f777987db9f1db6966b4b3a5060d303"
  },
  {
    "nom": "pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl",
    "taille": 1037806,
    "sha256": "e29838b7a756e4ee0f27a9cfa9a387ee0dfa2e9dd44be2dd595130b9f9d93ac3"
  },
  {
    "nom": "pyodide-lock.json",
    "taille": 119077,
    "sha256": "5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010"
  },
  {
    "nom": "pyodide.asm.mjs",
    "taille": 1250259,
    "sha256": "22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972"
  },
  {
    "nom": "pyodide.asm.wasm",
    "taille": 9597892,
    "sha256": "e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329"
  },
  {
    "nom": "pyodide.mjs",
    "taille": 17758,
    "sha256": "1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70"
  },
  {
    "nom": "pyparsing-3.3.2-py3-none-any.whl",
    "taille": 122781,
    "sha256": "f0dd8225b5f8e945980b400bd465b4b90cb0498a2eede0d9dbea98372f6110c5"
  },
  {
    "nom": "python_dateutil-2.9.0.post0-py2.py3-none-any.whl",
    "taille": 229892,
    "sha256": "9b13365edf9c188f570baf9c540bbb3029ada2a2dacb9694b3659941693ee9e5"
  },
  {
    "nom": "python_stdlib.zip",
    "taille": 2545550,
    "sha256": "2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28"
  },
  {
    "nom": "pytz-2026.1.post1-py2.py3-none-any.whl",
    "taille": 510489,
    "sha256": "b8249d6450146e0b61e6d710dc02ebb35a904796c4c2f97fe87d4ac5872db36a"
  },
  {
    "nom": "six-1.17.0-py2.py3-none-any.whl",
    "taille": 11050,
    "sha256": "228c50f73aa7addf2c2ccf2979c256802a59ab69cad8152b31b9443cc8140f42"
  }
];

// base : URL du dossier packages/python/ depuis l'application appelante,
// par exemple "../../packages/python/".
export async function modulePythonTelecharge(base) {
  if (!("caches" in globalThis)) return false;
  const cache = await caches.open(CACHE_PYTHON);
  const temoin = new URL(DOSSIER_PYTHON.replace("packages/python/", "") + "pyodide.asm.wasm", new URL(base, location.href));
  return Boolean(await cache.match(temoin.href));
}

export async function telechargerModulePython(base, progression = () => {}) {
  const cache = await caches.open(CACHE_PYTHON);
  let fait = 0;
  for (const fichier of FICHIERS_PYTHON) {
    const url = new URL(DOSSIER_PYTHON.replace("packages/python/", "") + fichier.nom, new URL(base, location.href));
    const reponse = await fetch(url.href, { cache: "no-cache" });
    if (!reponse.ok) throw new Error(`Téléchargement impossible : ${fichier.nom} (HTTP ${reponse.status})`);
    await cache.put(url.href, reponse);
    fait += fichier.taille;
    progression(fait, TAILLE_PYTHON, fichier.nom);
  }
  return TAILLE_PYTHON;
}

export async function supprimerModulePython() {
  if (!("caches" in globalThis)) return false;
  return caches.delete(CACHE_PYTHON);
}
