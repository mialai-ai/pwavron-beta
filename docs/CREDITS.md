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
