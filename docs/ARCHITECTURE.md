# Architecture

## Vue d'ensemble

Pwavron est un monodépôt : un portail catalogue, une PWA indépendante par application, et des paquets partagés. La séparation par application concerne l'installation et l'usage, pas la duplication du code.

```text
index.html, app.js, styles.css   Portail catalogue (canal bêta)
apps/catalogue.json              Liste des applications envisagées
packages/core/                   Canal, version, thème, réglages partagés
packages/files/                  Accès fichiers et dossiers, replis
packages/storage/                Données locales cloisonnées par canal
packages/modules/                Registre des modules optionnels
packages/calcul/                 Intégration des moteurs de calcul tiers épinglés
apps/calculatrice/               Première application : Calculatrice
tools/build.mjs                  Construction du site statique
tests/                           Tests de structure
docs/                            Règles du projet et architecture
```

## Paquets partagés

- `core` : canal, version, espace de noms des données, préférences communes.
- `files` : API d'accès aux dossiers de Chrome quand elle existe, replis par sélection de fichiers ailleurs. Utilisé par Fichiers, Musique, Galerie, Code, Documents et Convertisseur.
- `storage` : lecture et écriture locales, cloisonnées par canal et par application.
- `modules` : registre des gros moteurs optionnels, avec poids et licence, téléchargés une fois et partagés entre applications.
- `calcul` : intégration maison de math.js 15.3.0 (numérique, Apache-2.0) et Nerdamer 2.1.0 (formel, Apache-2.0), hébergés dans `packages/calcul/vendor/`, chargés à la demande. Normalisation française, liste blanche de sécurité, degrés/radians et affichage sont du code Pwavron. Crédits : `docs/CREDITS.md`.

## Canaux

- Bêta : ce dépôt, publié automatiquement depuis la branche principale après les tests.
- Production : seulement des versions étiquetées et validées en bêta.
- Les données, caches et installations des deux canaux sont cloisonnés.

## Hors connexion

Le portail enregistre un service worker qui met en cache la coquille de l'application. Chaque future application aura son périmètre, son manifeste et sa stratégie de cache propres.
