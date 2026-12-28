# Pwavron — bêta

Pwavron est une suite d'applications web progressives (PWA) open source, pensées pour fonctionner sans serveur, hors connexion, sur PC et sur téléphone.

Le but n'est pas de réinventer la roue, mais de proposer une suite d'outils fonctionnels, sans publicité, sans compte et sans serveur, avec des données locales. Pwavron assemble des briques open source éprouvées en une suite cohérente ; sa valeur ajoutée est l'intégration, la personnalisation, le hors-ligne, les options et la cohérence entre applications.

Ce dépôt est le canal **bêta** : c'est ici que la structure et les applications sont préparées et testées. La version normale ne sera publiée qu'après validation.

Site bêta : https://mialai-ai.github.io/pwavron-beta/

## État actuel

Portail catalogue, socle commun et première application : la **Calculatrice**, simple en apparence, scientifique et formelle selon les options. Elle réutilise math.js et Nerdamer, épinglés et hébergés localement ; voir [docs/CREDITS.md](docs/CREDITS.md).

## Principes

- Sans serveur, sans compte, données locales.
- Une PWA indépendante par application, un portail catalogue.
- Des modules partagés entre applications, par exemple l'accès aux dossiers.
- Compatibilité maximale, avec des fonctions renforcées sous Chrome quand c'est nécessaire.
- Personnalisation poussée, tout optionnel.
- Attention : code généré par IA.

## Développement

Aucune dépendance n'est requise pour l'instant.

```sh
npm test
npm run build
npm run serve
```

Le site bêta est servi directement depuis la branche `main` de ce dépôt.

## Licence

AGPL-3.0-or-later. Voir [LICENSE](LICENSE).
