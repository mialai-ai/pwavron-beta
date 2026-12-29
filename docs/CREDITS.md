# Crédits et licences tierces

Pwavron ne réinvente pas la roue : la suite assemble des briques open source
éprouvées, épinglées à une version exacte et hébergées localement pour le
hors connexion. Chaque brique conserve sa licence d'origine ; le code
d'intégration Pwavron est sous AGPL-3.0-or-later, compatible avec les
licences ci-dessous.

## Calculatrice

- **math.js 15.3.0** — moteur numérique et scientifique.
  Licence Apache-2.0. Poids : 654 054 octets
  (`packages/calcul/vendor/mathjs-15.3.0.js`,
  SHA-256 `877f0a6a20e2f17cca43ffebd801ef885366def4b8e1d211f811a41f522c32ea`).
  Projet : https://github.com/josdejong/mathjs
  Licence et notice : `packages/calcul/vendor/mathjs-LICENSE-Apache-2.0.txt`,
  `packages/calcul/vendor/mathjs-NOTICE.txt`,
  `packages/calcul/vendor/mathjs-15.3.0.LICENSE.txt`.
- **Nerdamer 2.1.0** — moteur de calcul formel, chargé seulement si le mode
  formel est activé. Licence Apache-2.0. Poids : 698 469 octets
  (`packages/calcul/vendor/nerdamer-2.1.0.js`,
  SHA-256 `ce269e0d91737f3182f6378deae40f0db39677f7e9a15257ee6755872c125b2f`).
  Projet : https://github.com/jiggzson/nerdamer
  Licence : `packages/calcul/vendor/nerdamer-LICENSE-Apache-2.0.md`,
  `packages/calcul/vendor/nerdamer-2.1.0.LICENSE.txt`.
- **decimal.js 10.6.0** — embarqué dans les deux bundles ci-dessus.
  Licence MIT, mentionnée dans leurs fichiers de licence.

Intégrité vérifiée à l'intégration le 2026-12-28 contre les empreintes
SHA-512 publiées par le registre npm pour ces versions exactes.

## Compagnon de musique

- **Pitchy 4.1.0** — détection de hauteur de l'accordeur, chargée à la
  première utilisation du micro. Licence MIT. Poids : 18 545 octets
  (`packages/musique/vendor/pitchy-4.1.0.js`,
  SHA-256 `40265400bdb259622f73415cc1dff004a8771a9d8c13fa82f319aead352cfa66`).
  Seul changement Pwavron : l'import de fft.js pointe vers le fichier
  local épinglé. Projet : https://github.com/ianprime0509/pitchy
  Licence : `packages/musique/vendor/pitchy-LICENSE.txt`.
- **fft.js 4.0.4** — transformée de Fourier utilisée par Pitchy.
  Licence MIT. Poids : 13 254 octets
  (`packages/musique/vendor/fft-4.0.4.js`,
  SHA-256 `7c0482765fee84ed4a889816b9707d7e2b9655237c4bff74e2a0dae5318a5515`).
  Seul changement Pwavron : export CommonJS converti en export ES.
  Licence : `packages/musique/vendor/fft-LICENSE.txt`.
- **Intonome 2.11.3** — audité le 2026-12-28 comme piste principale
  (MIT, PWA accordeur/métronome/bourdon), mais non repris : application
  complète TypeScript/Vite/Capacitor orientée instruments à cordes, sans
  français, dont l'intégration aurait été disproportionnée. Aucun code
  ni asset d'Intonome n'est utilisé.

Intégrité de Pitchy et fft.js vérifiée à l'intégration le 2026-12-28
contre les empreintes SHA-512 publiées par le registre npm pour ces
versions exactes.

## Gestionnaire de fichiers

- **browser-fs-access 0.39.0** — audité le 2026-12-28 comme piste
  principale (Apache-2.0, GoogleChromeLabs, ouverture et enregistrement
  de fichiers avec replis), mais non repris : il renvoie des listes de
  `File` et masque les handles de dossier dont le module partagé a besoin
  pour parcourir, écrire, renommer, copier, supprimer et mémoriser un
  dossier. Aucun code ni asset de browser-fs-access n'est utilisé ; le
  module `packages/files` enveloppe directement l'API native de Chrome,
  avec espace interne OPFS et import/export en replis.

## Éditeur

Bundles construits le 2026-12-29 avec esbuild depuis les paquets npm
épinglés ci-dessous, intégrité des paquets vérifiée contre les
empreintes SHA-512 du registre npm ; aucun CDN à l'exécution.

- **CodeMirror 6.0.2** et langages `@codemirror/lang-markdown` 6.5.3,
  `lang-python` 6.2.1, `lang-javascript` 6.2.5, `lang-html` 6.4.12,
  `lang-css` 6.3.1, `lang-json` 6.0.2, `legacy-modes` 6.5.5 (LaTeX),
  `theme-one-dark` 6.1.3, `search` 6.7.3 — MIT. Bundle précaché :
  678 885 octets (`packages/editeur/vendor/codemirror-6.0.2.js`,
  SHA-256 `0c058d7f9d4b122924a8bc615b3afbb6baa66e265ad7701f1a8d909bf86f8674`).
  Projet : https://github.com/codemirror/dev
- **marked 18.4.5** (MIT) et **DOMPurify 3.5.2** (MPL-2.0 ou
  Apache-2.0) — aperçu Markdown assaini, chargé à la demande.
  Bundle : 108 958 octets
  (`packages/editeur/vendor/markdown-outils-18.4.5.js`,
  SHA-256 `a39c4f4c4826d301a80fb455c0e820084c1059902e30dc0de07e6462061c35e4`).
- **Marp Core 4.4.0** et Marpit (MIT), **KaTeX 0.17.0** (MIT, polices
  woff2 locales 259 792 octets), **highlight.js** langages courants
  seulement (BSD-3-Clause) — présentation Marp, chargée à la demande.
  Bundle allégé Pwavron : 1 138 086 octets
  (`packages/editeur/vendor/marp-core-4.4.0.js`,
  SHA-256 `cff9c6f68a2c6bb25206f7bba663a23b84597671a2e9e1694780db5fb4b99bcd`).
  Allègement documenté : MathJax retiré (formules par KaTeX local),
  langages highlight.js hors liste courante remplacés par du texte,
  emoji en Unicode local plutôt que twemoji CDN. Projet :
  https://github.com/marp-team/marp-core
- **LaTeX.js 0.13.2** (MIT) — aperçu LaTeX léger, chargé à la demande.
  Bundle : 572 972 octets (`packages/editeur/vendor/latex-0.13.2.js`,
  SHA-256 `457e2e782ada257c8db6be3b6ba1ce8afcdcdbf1aa53284d83ce59a59c72928b`),
  CSS et polices KaTeX locales dans `packages/editeur/vendor/latex-0.13.2/`
  (308 334 octets) ; polices CMU non embarquées, repli serif système,
  import retiré de `base.css`. Projet : https://github.com/michael-brade/LaTeX.js
- **Monaco Editor** écarté : non pris en charge sur navigateurs mobiles.
  **Moteur TeX complet en WebAssembly** non inclus : trop lourd pour
  l'installation de base, LaTeX.js couvre les documents simples.

## Module Python optionnel

- **Pyodide 314.0.8** (CPython 3.14.2, MPL-2.0) avec **matplotlib
  3.10.8** et dépendances épinglées du lock Pyodide : numpy 2.4.6,
  contourpy 1.3.3, cycler 0.12.1, fonttools 4.62.1, kiwisolver 1.5.0,
  packaging 26.1, pillow 12.2.0, pyparsing 3.3.2, python-dateutil
  2.9.0.post0, pytz 2026.1.post1, six 1.17.0, chacune sous sa licence
  d'origine, contenue dans sa wheel. Total : 26 797 465 octets dans
  `packages/python/vendor/pyodide-314.0.8/`, empreintes SHA-256 de
  chaque fichier dans `packages/python/index.js`, wheels vérifiées
  contre le `pyodide-lock.json` officiel. Jamais précaché :
  téléchargement explicite, cache hors-ligne, supprimable, aucun CDN.
  Projet : https://github.com/pyodide/pyodide
