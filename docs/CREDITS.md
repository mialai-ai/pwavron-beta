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
