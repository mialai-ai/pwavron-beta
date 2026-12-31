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

## Accordeur et métronome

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

## Éditeur de code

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

## Convertisseur, modules complémentaires

Bundles construits le 2026-12-29 avec esbuild depuis les paquets npm
épinglés ci-dessous, intégrité vérifiée contre les empreintes SHA-512
du registre npm ; aucun CDN à l'exécution. Règle du 2026-12-31 :
moins de 10 Mo, module précaché par défaut avec l'application qui
l'utilise et non supprimable séparément ; 10 Mo et plus, téléchargement
explicite avec poids et licence affichés, cache hors-ligne, supprimable.

- **Données et documents** — fflate 0.8.4, PapaParse 5.7.2,
  js-yaml 5.6.2, nanotar 0.3.0, tous MIT. Bundle : 120 994 octets
  (`packages/convertisseur/vendor/donnees-1.0.0.js`,
  SHA-256 `bdf640907e09d82be0ed84f802458f933fecd72bbbfd69c3e36c75eb88111c4b`).
  Licences à côté du bundle. fast-xml-parser écarté : DOMParser natif
  et analyseur maison suffisent.
- **Audio et vidéo** — Mediabunny 1.66.8 et encodeurs
  @mediabunny/mp3-encoder, flac-encoder, aac-encoder 1.66.8, MPL-2.0
  (LAME, libFLAC et encodeur AAC sous leurs licences dans le bundle).
  Bundle : 2 714 262 octets
  (`packages/convertisseur/vendor/media-1.66.8.js`,
  SHA-256 `53e340840e064866af87039e9a6bb6e8d2d1a86835f87c523cbc444cee31bee5`).
  Projet : https://github.com/Vanilagy/mediabunny
  FFmpeg.wasm écarté pour l'instant : cœur GPL d'environ 31 Mo,
  multithread exigeant COOP/COEP difficile sur GitHub Pages.
- **Images avancées** — @imagemagick/magick-wasm 0.0.47, Apache-2.0,
  délégués notamment LGPL, avis complet dans `magick-NOTICE.txt`.
  JS 334 542 octets (SHA-256
  `482dbf686a138e307b58044fab772fa0fb49229e3717cf9b142b506422fd1ff9`),
  WASM 15 647 232 octets (SHA-256
  `c4a8388424d5cd4989918ac953bb977d6c7ddccc1a76ad2a95fe3eeda86c0157`).
  Projet : https://github.com/dlemstra/magick-wasm
  HEIC en entrée seulement : pas de délégué d'encodage HEIC dans le
  moteur. jSquash écarté : le canvas natif couvre PNG/JPEG/WebP et
  ImageMagick le reste, un seul moteur avancé à maintenir.
- **PDF** — @cantoo/pdf-lib 2.11.1, MIT, bundle 612 337 octets
  (SHA-256 `90e62466b576d58cbe26534b6db44017906ecd15f817196341470710b1e12f8c`) ;
  PDF.js 6.5.438, Apache-2.0, 474 284 octets plus worker
  1 271 915 octets. Projets : https://github.com/cantoo/pdf-lib et
  https://github.com/mozilla/pdf.js
- **Bureautique** — conversion légère originale du contenu OOXML/ODF
  (DOCX, ODT, XLSX, ODS, PPTX, ODP, EPUB, RTF) dans
  `packages/convertisseur/conversions.js`, aucune brique tierce.
  ZetaOffice/LibreOffice WASM non intégré à cette version : build
  officiel lourd et mémoire élevée sur téléphone, à évaluer comme
  module compatibilité Office séparé. La mise en page complexe n'est
  pas fidèlement reproduite, et l'application le dit.


## Archives, module partagé inclus par défaut

Module partagé par le Gestionnaire de fichiers, le Convertisseur et
le Lecteur multimédia, précaché par défaut car inférieur à 10 Mo :
1 956 202 octets licences comprises dans le cache partagé
`pwavron-beta-archives-zip2.31.0-7z1.2.0`, non supprimable
séparément, aucun CDN.
Intégrité des paquets vérifiée contre les empreintes SHA-512 du
registre npm pour ces versions exactes.

- **@zip.js/zip.js 2.31.0** — BSD-3-Clause. ZIP avec mot de passe :
  AES et ZipCrypto en lecture, AES en écriture. Fichier :
  `packages/archives/vendor/zip-2.31.0.js`, 215 959 octets,
  SHA-256 `a42eb0b028421c8a3bed71f608b1d099f383f80a42a5754a115e8846936cea33`.
  Licence : `zip-LICENSE.txt`. Projet :
  https://github.com/gildas-lormeau/zip.js
- **7z-wasm 1.2.0**, 7-Zip 24.09 — LGPL-2.1-or-later avec restriction
  unRAR. 7z avec mot de passe et en-têtes chiffrés en lecture et
  écriture, RAR en lecture seulement, aucune création RAR. Fichiers :
  `packages/archives/vendor/7zz-1.2.0.js`, 82 918 octets, SHA-256
  `f2010cb8d734cac7290a2b27278b30f2bbcd0d354f900173b4cad6b7d46a767a` ;
  `packages/archives/vendor/7zz-1.2.0.wasm`, 1 651 931 octets,
  SHA-256 `e16c6997e2eaa89575c0dd1f305074be629c3f4d87246244d37fd19debc8a285`.
  Licences : `7zz-License.txt` et `7zz-unRarLicense.txt`. Projet :
  https://github.com/use-strict/7z-wasm
- TAR, TAR.GZ et GZIP : code Pwavron et CompressionStream du
  navigateur, aucune brique tierce, pas de mot de passe dans ces
  formats.

## Lecteur multimédia

- **Snae Player** (minht11/local-music-pwa, MIT) — audité le 2026-12-30
  comme piste audio, mais non repris : application SvelteKit/Tailwind
  complète, compteur de visites GoatCounter à retirer, copie des fichiers
  dans IndexedDB hors Chrome, et aucun socle fichiers, intégrations, photo
  ou vidéo Pwavron. Aucun code ni asset de Snae Player n'est utilisé ;
  l'interface et la logique média (`packages/media`) sont originales.
- **Fossify Galerie, Booming Music, VLC** — inspirations fonctionnelles
  seulement, à la demande de Miai. Aucun code ni asset repris, projet
  indépendant non affilié.
- Moteurs partagés déjà épinglés ci-dessus, sans duplication : ImageMagick
  via magick-wasm pour HEIC/TIFF, Mediabunny pour MKV et codecs selon
  l'appareil, zip.js et 7z-wasm pour les médias dans les archives.
  Média et archives précachés par défaut, images avancées
  optionnelles, caches partagés avec le Convertisseur et le
  Gestionnaire de fichiers.

## Éditeur photo et vidéo

- **Image Toolbox** (T8RIN/ImageToolbox, Apache-2.0) — inspiration
  fonctionnelle seulement, inventaire consulté le 2026-12-30 à la
  demande de Miai. Aucun code, asset, filtre ou modèle repris ;
  interface, catalogue et logique `packages/editeur-media` originaux,
  projet indépendant non affilié.
- Moteurs partagés déjà épinglés ci-dessus, sans duplication :
  Mediabunny et encodeurs MP3/FLAC/AAC (MPL-2.0, 2 714 262 octets),
  ImageMagick via magick-wasm (Apache-2.0, délégués LGPL,
  15 981 774 octets), pdf-lib (MIT) et PDF.js (Apache-2.0,
  2 358 536 octets). Média, PDF et données précachés par défaut,
  images avancées optionnelles, caches partagés.
- Aucun modèle IA ni OCR intégré : fond automatique, visages,
  upscale, débruitage, colorisation et OCR reportés faute de modèle
  libre audité, poids et licence à afficher avant tout ajout.

## Documents

- Aucune nouvelle brique tierce. Moteurs partagés déjà épinglés
  ci-dessus, sans duplication : PDF.js 6.5.438 (Apache-2.0) et
  @cantoo/pdf-lib 2.11.1 (MIT), module PDF de 2 358 536 octets ;
  fflate 0.8.4, PapaParse 5.7.2, js-yaml 5.6.2, nanotar 0.3.0
  (MIT), module données de 120 994 octets. Les deux modules sont
  précachés par défaut, cache partagé avec le Convertisseur, non
  supprimables séparément, aucun CDN. Modèle Office/EPUB et enveloppe PDF
  originaux dans `packages/documents/`.
- Audit du 2026-12-31, candidats écartés comme dépendances :
  **BentoPDF** (AGPL-3.0, application entière, moteurs PyMuPDF et
  LibreOffice WASM chargés via CDN, hors-ligne complet environ
  370 Mo ; catalogue d'idées seulement) ; **ZetaOffice/LibreOffice
  WASM** (74 à 262 Mo, COOP/COEP requis, fichiers de plus de
  100 Mio, environ 1,6 Go de RAM : incompatible GitHub Pages et
  téléphone, conversion Office vers PDF fidèle reportée) ;
  **Univer** (cœur Apache-2.0 mais import/export XLSX commercial,
  environ 400 Mo d'onglet) ; **FortuneSheet** (MIT mais en
  sommeil) ; **epub.js** (BSD-2-Clause, npm figé en 2022) ;
  **Lexical** (MIT, pré-1.0, doublon de Tiptap) ; **SheetJS CE**
  (Apache-2.0, styles et calcul en version Pro, npm vulnérable :
  seulement si le .xls legacy est demandé un jour).
- Candidats futurs en modules optionnels étiquetés, par valeur :
  **foliate-js** (MIT, EPUB et livres, commit à épingler),
  **mammoth** (BSD-2-Clause, DOCX vers HTML sémantique, à assainir),
  **Tiptap** cœur MIT sans les extensions Pro, **EmbedPDF/PDFium
  WASM** (environ 7,5 Mo, licence de la version épinglée à
  vérifier), **Pandoc WASM** (GPL-2.0-or-later, environ 56 Mo,
  conversions sémantiques non fidèles).
