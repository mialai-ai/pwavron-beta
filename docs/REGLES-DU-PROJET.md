# Règles du projet Pwavron

Ce fichier regroupe les règles du projet. Elles ne sont pas répétées dans le README ni dans la documentation utilisateur.

## Canaux

- Le travail se fait sur le canal bêta, sauf indication contraire explicite.
- La version normale ne reçoit que des versions testées et validées en bêta.
- La promotion se fait par étiquette de version, jamais par copie ou fork du code.

## Produit

- Applications PWA installables et utilisables hors connexion.
- En principe sans serveur, sans compte et sans synchronisation imposée.
- PC et téléphone, compatibilité maximale ; Chrome seulement si une fonction centrale l'exige, avec mention claire dans le catalogue.
- Une PWA indépendante par application, un portail catalogue, un socle commun.
- Les modules utiles à plusieurs applications sont partagés, jamais dupliqués.
- Données locales, import et export manuels.
- Personnalisation poussée ; chaque fonction optionnelle peut être désactivée.
- Ne jamais promettre une équivalence native quand le navigateur impose des limites.

## Code et licences

- Licence par défaut du code Pwavron : AGPL-3.0-or-later.
- Aucun code de projet tiers n'est réutilisé sans audit préalable du code, des dépendances, des assets et des licences.
- Chaque module tiers conserve sa licence d'origine, avec crédits, notices et accès aux sources affichés dans l'application.
- Modules complémentaires (règle de Miai du 2026-12-31) : moins de 10 Mo, téléchargés et précachés par défaut avec l'application qui les utilise, disponibles hors connexion dès l'installation et non supprimables séparément ; 10 Mo et plus, modules optionnels téléchargés sur demande, avec poids et licence affichés avant téléchargement, mis en cache hors connexion et supprimables.
- Écartés : propriétaire, source-available, codecs non libres, GPL-2.0-only en combinaison incompatible.
- Versions des bibliothèques épinglées ; mises à jour proposées automatiquement, relues et testées avant fusion.
- Les forks suivent leur amont et gardent des modifications minimales et documentées.

## Données et sécurité

- Les données de chaque application et de chaque canal sont cloisonnées.
- Aucune donnée ne quitte l'appareil sans action explicite de l'utilisateur.
- Les suppressions de fichiers demandent une confirmation claire.
- Aucun secret dans le dépôt.

## Interface

- Simple, jolie, personnalisable, arrondie.
- Icônes vectorielles plutôt qu'emojis dans l'interface.
- Français pour les nouvelles chaînes.
- Canal et numéro de version affichés dans chaque application.
- Mention sobre : « Attention : Code généré par IA ».
