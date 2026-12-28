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
packages/musique/                Logique musicale et détection de hauteur épinglée
apps/calculatrice/               Première application : Calculatrice
apps/compagnon-musique/          Deuxième application : métronome, accordeur, diapason piano
tools/build.mjs                  Construction du site statique
tests/                           Tests de structure
docs/                            Règles du projet et architecture
```

## Paquets partagés

- `core` : canal, version, espace de noms des données, préférences communes.
- `files` : API d'accès aux dossiers de Chrome quand elle existe, replis par sélection de fichiers ailleurs. Utilisé par Fichiers, Musique, Galerie, Code, Documents et Convertisseur.
- `storage` : lecture et écriture locales, cloisonnées par canal et par application.
- `modules` : registre des gros moteurs optionnels, avec poids et licence, téléchargés une fois et partagés entre applications.
- `musique` : logique maison notes/fréquences/cents/presets/tap tempo, détection de hauteur par Pitchy 4.1.0 et fft.js 4.0.4 (MIT), hébergés dans `packages/musique/vendor/`, chargés à la première utilisation du micro. Intonome audité puis écarté comme trop disproportionné à intégrer, aucun code repris. Crédits : `docs/CREDITS.md`.
- `calcul` : intégration maison de math.js 15.3.0 (numérique, Apache-2.0) et Nerdamer 2.1.0 (formel, Apache-2.0), hébergés dans `packages/calcul/vendor/`, chargés à la demande. Normalisation française, liste blanche de sécurité, degrés/radians et affichage sont du code Pwavron. Crédits : `docs/CREDITS.md`.

## Canaux

- Bêta : ce dépôt, publié automatiquement depuis la branche principale après les tests.
- Production : seulement des versions étiquetées et validées en bêta.
- Les données, caches et installations des deux canaux sont cloisonnés.

## Hors connexion et stratégie de cache

Règle commune à toutes les applications, demandée par Miai le 2026-12-28 : **charger depuis le serveur, et en cas d'échec chercher dans le cache**. Chaque application a son périmètre, son manifeste et son cache cloisonné ; un service worker ne lit et ne supprime jamais le cache d'une autre application, même sur la même origine.

Par type de fichier :

- **Page, coquille et fichiers non versionnés** (HTML, `packages/`, manifeste) : réseau d'abord, cache en secours. Si le réseau répond, on sert la version fraîche et on met le cache à jour. S'il échoue, ou s'il dépasse un délai maximal de **2,5 secondes**, on sert le cache sans attendre davantage, et le réseau continue en arrière-plan pour mettre le cache à jour. Le délai évite l'attente indéfinie sur un réseau lent, tout en laissant sa chance à une connexion mobile normale ; sans rien en cache, on attend le réseau jusqu'au bout. Une réponse d'erreur du serveur avec un cache disponible sert aussi le cache.
- **Catalogue** (`apps/catalogue.json`) : réseau d'abord avec le même délai, plutôt que stale-while-revalidate. Il est petit, et servir une liste d'applications périmée serait plus gênant qu'attendre le réseau ; le cache ne sert qu'en secours.
- **Assets immuables** : cache d'abord, réseau seulement si absent. Cela concerne les URL versionnées (`app.js?v=<version>`), les gros moteurs épinglés dans `vendor/` dont le nom contient la version, et les images. Leur contenu ne change jamais à URL égale : retélécharger serait du gaspillage, surtout pour les moteurs de plusieurs centaines de kilo-octets.
- **Hors connexion complet** : après une première visite, la coquille précachée et les assets déjà utilisés suffisent à tout faire fonctionner depuis le cache, navigations comprises, avec repli sur la coquille de l'application.
- **Mise à jour sans mélange** : les assets de la coquille sont versionnés dans leur URL, le service worker est enregistré avec `updateViaCache: "none"`, et quand un nouveau service worker prend la main, la page se recharge une seule fois. L'utilisateur ne voit jamais un index récent avec un ancien code, ni l'inverse. Les noms de cache changent à chaque version et les anciens caches de la même application sont supprimés à l'activation.

## Largeur d'écran

Règle commune, après le débordement horizontal constaté sur téléphone le 2026-12-28 : **aucune application ne déborde horizontalement**, à aucune largeur. Les grilles déclarent explicitement leurs colonnes en `minmax(0, 1fr)` (une colonne implicite `auto` ou une piste `1fr`, qui vaut `minmax(auto, 1fr)`, prend la largeur du contenu minimal des enfants et peut dépasser l'écran), les enfants flex et grille portent `min-width: 0`, et les textes longs sont bornés. Masquer un débordement par `overflow-x: hidden` n'est pas une correction. Chaque application est testée aux largeurs 320, 360, 390 et 430 px, en plus de l'absence de défilement vertical pour l'action principale.

## Logos par application

Chaque application a son **logo distinct**, déclinaison de la famille poivron Pwavron : même orbite cyan-violet et satellite, mais couleur et symbole propres à l'application, lisibles en petite taille. Le logo général orange reste celui du portail et de la suite. Le logo propre est utilisé comme favicon, icônes PWA 192 et 512, en-tête de l'application et carte du catalogue (champ `icone` de `apps/catalogue.json`). Exemples : la Calculatrice, poivron rouge reconnaissable à tige verte avec écran « 42 × π » et symboles de calcul ; le Compagnon de musique, poivron jaune reconnaissable à tige verte avec orbite en portée de partition et notes de musique. Les applications à venir reçoivent leur logo quand elles sont construites, pas avant. Chaque logo doit être de qualité professionnelle, vérifié visuellement en grande taille et en miniature 48 px : poivron immédiatement reconnaissable, aucun dessin approximatif.
