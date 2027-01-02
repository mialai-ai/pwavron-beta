# Architecture

## Vue d'ensemble

Pwavron est un monodépôt : un portail catalogue, une PWA indépendante par application, et des paquets partagés. La séparation par application concerne l'installation et l'usage, pas la duplication du code.

```text
index.html, app.js, styles.css   Portail catalogue (canal bêta)
apps/catalogue.json              Liste des applications envisagées
packages/core/                   Canal, version, thème, réglages partagés
packages/files/                  Accès fichiers et dossiers, replis
packages/storage/                Données locales cloisonnées par canal
packages/modules/                Registre des modules complémentaires
packages/media/                  Logique média partagée du Lecteur multimédia
packages/editeur-media/          Filtres et logique pure de l’Éditeur photo et vidéo
packages/calcul/                 Intégration des moteurs de calcul tiers épinglés
packages/musique/                Logique musicale et détection de hauteur épinglée
packages/editeur/                Types, aperçus, exécution et moteurs épinglés de l'Éditeur de code
packages/python/                 Module Python optionnel épinglé, jamais précaché
apps/calculatrice/               Première application : Calculatrice
apps/compagnon-musique/          Deuxième application : Accordeur et métronome, diapason piano (URL historique conservée)
apps/gestionnaire-fichiers/      Troisième application : gestionnaire de fichiers
apps/editeur/                    Quatrième application : éditeur texte, code, Markdown, Marp, LaTeX
apps/convertisseur/              Cinquième application : conversion locale multiformats
apps/lecteur-multimedia/         Sixième application : photos, audio et vidéo locaux
apps/editeur-media/              Septième application : image, vidéo légère, GIF et animation
tools/build.mjs                  Construction du site statique
tests/                           Tests de structure
docs/                            Règles du projet et architecture
```

## Paquets partagés

- `core` : canal, version, espace de noms des données, préférences communes.
- `files` : module fichiers et dossiers partagé, détaillé ci-dessous. Utilisé par le Gestionnaire de fichiers, l'Éditeur de code et le Convertisseur, le Lecteur multimédia, l'Éditeur photo et vidéo et Documents.
- `integrations` : registre partagé des actions inter-applications, détaillé ci-dessous.
- `archives` : moteur partagé ZIP, 7z, TAR, TAR.GZ, GZIP et RAR en lecture, détaillé ci-dessous.
- `storage` : lecture et écriture locales, cloisonnées par canal et par application.
- `modules` : registre des moteurs complémentaires, avec poids et licence, partagés entre applications. Règle du 2026-12-31 : moins de 10 Mo (seuil strict, 10 000 000 octets), téléchargés et précachés par défaut avec l'application qui les utilise, hors connexion dès l'installation, non supprimables séparément ; 10 Mo et plus, optionnels sur demande explicite, poids et licence affichés avant, supprimables.
- `musique` : logique maison notes/fréquences/cents/presets/tap tempo, détection de hauteur par Pitchy 4.1.0 et fft.js 4.0.4 (MIT), hébergés dans `packages/musique/vendor/`, précachés par défaut avec l'Accordeur. Intonome audité puis écarté comme trop disproportionné à intégrer, aucun code repris. Crédits : `docs/CREDITS.md`.
- `calcul` : intégration maison de math.js 15.3.0 (numérique, Apache-2.0) et Nerdamer 2.1.0 (formel, Apache-2.0), hébergés dans `packages/calcul/vendor/`, précachés par défaut avec la Calculatrice. Normalisation française, liste blanche de sécurité, degrés/radians et affichage sont du code Pwavron. Crédits : `docs/CREDITS.md`.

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
- **Revalidation HTTP forcée** : GitHub Pages sert `Cache-Control: max-age=600`. Un `fetch()` par défaut peut donc être servi par le cache HTTP du navigateur sans jamais demander au serveur, et « réseau d'abord » affichait encore l'ancienne version, retour de Miai « ça affiche toujours la 3.1 » le 2026-12-28, la version affichée venant de `packages/core/index.js` non versionné. Tous les service workers forcent donc `cache: "no-cache"` sur le réseau d'abord et sur le précache d'installation : revalidation systématique, réponse 304 si rien n'a changé, contenu frais sinon. Les images au nom stable, logos compris, ne sont plus traitées comme immuables. L'enregistrement partagé `packages/core/service-worker.js` demande en plus une vérification de mise à jour à l'ouverture et à chaque retour au premier plan, avec rechargement unique quand un nouveau service worker prend la main.
- **Hors connexion complet** : après une première visite, la coquille précachée et les assets déjà utilisés suffisent à tout faire fonctionner depuis le cache, navigations comprises, avec repli sur la coquille de l'application.
- **Mise à jour sans mélange** : les assets de la coquille sont versionnés dans leur URL, le service worker est enregistré avec `updateViaCache: "none"`, et quand un nouveau service worker prend la main, la page se recharge une seule fois. L'utilisateur ne voit jamais un index récent avec un ancien code, ni l'inverse. Les noms de cache changent à chaque version et les anciens caches de la même application sont supprimés à l'activation.

## Largeur d'écran

Règle commune, après le débordement horizontal constaté sur téléphone le 2026-12-28 : **aucune application ne déborde horizontalement**, à aucune largeur. Les grilles déclarent explicitement leurs colonnes en `minmax(0, 1fr)` (une colonne implicite `auto` ou une piste `1fr`, qui vaut `minmax(auto, 1fr)`, prend la largeur du contenu minimal des enfants et peut dépasser l'écran), les enfants flex et grille portent `min-width: 0`, et les textes longs sont bornés. Masquer un débordement par `overflow-x: hidden` n'est pas une correction. Chaque application est testée aux largeurs 320, 360, 390 et 430 px, en plus de l'absence de défilement vertical pour l'action principale.

## Interface épurée mobile (`packages/core/design.css`, `packages/core/menu.js`)

Règle commune depuis la refonte du 2026-12-30, demandée par Miai : sur mobile, la tâche principale occupe l'essentiel de l'écran, dans un design inspiré Material, surfaces arrondies et élévation douce. Barre supérieure compacte de 56 px, boutons icônes vectorielles de 40 px avec `aria-label` et infobulle, action principale éventuelle en bouton flottant ou pastille libellée, actions secondaires dans un menu trois points groupé, feuille du bas sur mobile et menu déroulant sur bureau. Le texte ne reste visible que pour l'action principale, les onglets et les cas d'ambiguïté réelle ; crédits, aide et réglages secondaires vivent en sous-menu, jamais en texte permanent. Aucune fonction n'est perdue dans un déplacement : chaque action reste trouvable en un ou deux touchers, le menu trois points est complet et organisé par groupes, et les catalogues grands gardent leur recherche d'outil. Appui long tactile et clic droit ouvrent le même menu contextuel que le bouton d'actions visible. Sur bureau, les libellés reviennent là où la place le permet, avec les mêmes menus. Les composants communs vivent dans le socle partagé, jamais dupliqués par application. Appui long tactile (environ 450 ms) sur un bouton : bulle avec le nom et une courte description en français, sans déclencher l'action au relâchement ; les éléments portant déjà un autre appui long (entrées de fichiers, cartes média, menus contextuels, piano, dessin) sont marqués `data-appui-long="personnalise"` et ne reçoivent pas la bulle. Le survol bureau garde l'infobulle native `title`, alignée sur la même description, et le focus clavier affiche la bulle. Chaque menu trois points porte « Installer l'application » : invite native `beforeinstallprompt` capturée tôt quand le navigateur la propose, état « Application installée » désactivé si déjà installée, sinon instructions courtes (menu du navigateur, ou Partager puis « Sur l'écran d'accueil » sur iOS), aucune bannière. Les paires fond/icône des boutons sont appariées dans les thèmes clair et sombre, états survol, actif et désactivé compris ; le bouton principal lecture/pause garde sa paire explicite dans tous les états.

## Logos par application

Chaque application a son **logo distinct**, déclinaison de la famille poivron Pwavron : même orbite cyan-violet et satellite, mais couleur et symbole propres à l'application, lisibles en petite taille. Le logo général orange reste celui du portail et de la suite. Le logo propre est utilisé comme favicon, icônes PWA 192 et 512, en-tête de l'application et carte du catalogue (champ `icone` de `apps/catalogue.json`). Couleurs PWApps, appliquées à la fois au poivron du logo et à l'interface entière de chaque application (accents, boutons, onglets, curseurs, états actifs, theme-color, carte du catalogue champ `couleur`) : Calculatrice marron, Accordeur et métronome noir à notes blanches, Gestionnaire de fichiers jaune, Éditeur de code violet, Convertisseur rouge, Lecteur multimédia orange (distinct du portail orange par son triangle de lecture), Éditeur photo et vidéo vert, Documents bleu indigo, Horloge grise à aiguilles, Caractères et texte stylisé rose à oméga blanc. Contraste du texte sur accent et de l'accent secondaire vérifié en clair et en sombre par `tests/couleurs-apps.test.mjs`, texte sombre sur jaune et orange. Les applications à venir reçoivent leur logo quand elles sont construites, pas avant. Chaque logo doit être de qualité professionnelle, vérifié visuellement en grande taille et en miniature 48 px : poivron immédiatement reconnaissable, aucun dessin approximatif.

## Module fichiers et dossiers (`packages/files`)

Socle partagé par toutes les applications qui touchent aux fichiers. Code
original, aucune dépendance : browser-fs-access (Apache-2.0) a été audité
le 2026-12-28 puis écarté, car il ne couvre que l'ouverture et
l'enregistrement de fichiers et masque les handles de dossier nécessaires
au parcours, à l'écriture, au renommage, à la copie et à la mémorisation.

Interface principale :

- `capacitesFichiers()` : détection honnête, dossier direct Chrome, espace
  interne OPFS, partage de fichiers, mémorisation IndexedDB.
- `choisirDossier()` : sélecteur de dossier Chrome en lecture-écriture,
  `null` si annulé, erreur française sinon.
- `DossierPwavron` : dossier manipulable, vrai dossier ou espace interne,
  même interface : `lister`, `sousDossier`, `creerDossier`, `ecrireFichier`,
  `creerFichierVide`, `lireFichier`, `renommer`, `copierVers`,
  `deplacerVers`, `supprimer`. Copie récursive, écrasement seulement avec
  accord explicite, copie d'un dossier dans lui-même refusée, noms validés.
- `mettreALaCorbeille(racine, segments)` : déplace vers
  `.pwavron-corbeille` dans le dossier racine ouvert ; la suppression ne
  détruit rien, la suppression définitive n'a lieu que depuis la corbeille
  après confirmation. Aucune suppression en masse silencieuse.
- `memoriserDossier` / `relireDossierMemorise` : handle stocké en
  IndexedDB, réautorisation sur geste après redémarrage, protection du
  navigateur annoncée telle quelle.
- Replis : `ouvrirEspaceInterne()` (OPFS, privé, hors connexion),
  `choisirFichiers()` et `importerDans()` (sélection de fichiers ou de
  dossier en lecture, copiés dans le dossier courant, noms suffixés plutôt
  qu'écrasés), `exporterFichier()` (téléchargement), `partagerFichier()`.
- Ancien registre d'ouvreurs conservé pour compatibilité ; les nouvelles
  intégrations passent par `packages/integrations`.
- Erreurs normalisées en français, dossiers sensibles ou système bloqués
  par Chrome expliqués.

Capacités par navigateur : vrais dossiers sous Chrome bureau et Chrome
Android récent (`showDirectoryPicker`) ; ailleurs, espace interne et
import/export, sans faux semblant. Une autre application l'utilisera ainsi :
détecter les capacités, proposer le dossier mémorisé ou le choix d'un
dossier, puis travailler sur `DossierPwavron` sans connaître la source.

## Éditeur de code et module Python optionnel

L'Éditeur de code (`apps/editeur/`, logique partagée dans `packages/editeur/`)
édite texte et code sur CodeMirror 6 épinglé et précaché, avec repli
textarea si le moteur ne démarre pas. Aperçus précachés par défaut,
chacun faisant moins de 10 Mo : Markdown assaini (marked + DOMPurify,
iframe sans scripts), Marp (Marp Core allégé, KaTeX local, iframe
isolée `allow-scripts` sans `allow-same-origin`), LaTeX léger
(LaTeX.js, documents simples et formules, limites affichées, pas de
TikZ ni BibTeX complet), HTML vivant en iframe isolée.

Exécution : JavaScript dans un worker jetable sans réseau, console
relayée, limite de temps, Arrêter termine le worker. Python par
Pyodide 314.0.8 avec matplotlib, module optionnel de 26 797 465 octets
hébergé dans le dépôt bêta (`packages/python/`), jamais précaché,
téléchargé une fois sur demande explicite avec poids et licence
affichés, aucun CDN, cache propre `pwavron-beta-python-314.0.8`
supprimable sans toucher à la coquille. Figures matplotlib récoltées
en PNG affichables et exportables ; `input()` lit les lignes préparées
dans la console. Aucun accès aux fichiers réels pour le code exécuté.

Ouverture depuis le Gestionnaire de fichiers : le registre
d'intégrations dépose la demande en stockage local même origine,
l'Éditeur de code rouvre le dossier mémorisé ou l'espace interne, résout le
chemin et enregistre au même endroit, sans écrasement silencieux si le
fichier a changé ailleurs. Un bouton dossier ramène au Gestionnaire,
avec confirmation si des modifications ne sont pas enregistrées.

## Convertisseur et modules par famille

Le Convertisseur (`apps/convertisseur/`, logique partagée dans
`packages/convertisseur/`) convertit en local images, audio, vidéo,
documents, données, archives et texte. Le catalogue
(`catalogue.js`) déclare pour chaque sortie le module requis :
inclus (canvas et navigateur) ou module complémentaire. Moins de
10 Mo : précaché par défaut dans le cache partagé
`pwavron-beta-convertisseur-modules-v1` ou le cache archives, non
supprimable séparément. À partir de 10 Mo : optionnel, téléchargé
explicitement avec poids et licence affichés, supprimable, aucun CDN.
Modules : données (fflate, PapaParse,
js-yaml, nanotar, MIT, 120 994 octets), audio et vidéo (Mediabunny
et encodeurs MP3/FLAC/AAC, MPL-2.0, 2 714 262 octets, WebCodecs du
navigateur pour décoder et encoder Opus/Vorbis/VP9/H.264 selon
l'appareil), images avancées (ImageMagick WASM, 15 981 774 octets,
AVIF/GIF/TIFF et lecture HEIC), PDF (pdf-lib et PDF.js,
2 358 536 octets). Conversions pures données/archives/documents
dans `conversions.js`, testées avec de vrais petits fichiers ;
chemins d'archives validés contre la traversée, limites de taille
et d'entrées, annulation entre fichiers et sur la conversion média.
Bureautique légère : contenu OOXML/ODF lu et écrit en ZIP de XML,
mise en page complexe non fidèle, dit dans l'application ;
LibreOffice WASM complet reste un module futur à évaluer.


## Intégrations entre applications (`packages/integrations`)

Registre partagé d'actions inter-applications, code original. Une
application déclare une action avec `enregistrerActionInterApp` :
identifiant, application, libellé, URL relative, extensions,
catégories ou familles acceptées, sélection multiple ou dossiers
acceptés, priorité et disponibilité. `declarerActionsIntegres()`
déclare les actions de la suite : `editer` vers l'Éditeur de code,
`convertir` vers le Convertisseur, `parcourir-archive` dans le
Gestionnaire, `lire-media` et `voir-galerie` vers le Lecteur
multimédia, `lire-document` vers Documents. Le Gestionnaire construit
son menu d'actions, son appui long et son clic droit depuis
`actionsPourEntrees(entrees)` : ajouter une application ne demande
pas de modifier le Gestionnaire.

`lancerActionInterApp(actionId, entrees, contexte)` dépose une
demande en stockage local même origine, valable une heure, puis
navigue vers l'application cible. La demande ne contient ni handle
ni contenu de fichier, seulement la source (`reel` ou `interne`), le
nom de la racine, les segments de chaque entrée, la pile courante et
le contexte de retour. L'application cible lit
`lireDemandeInterApp({ action })`, rouvre l'espace interne ou le
dossier mémorisé `gestionnaire-fichiers` avec le module fichiers,
demande l'autorisation Chrome sur geste si nécessaire, résout les
segments et charge les fichiers. Le retour ramène au Gestionnaire,
qui restaure la pile d'origine pour l'espace interne, ou après
réautorisation du dossier mémorisé.

Convertisseur : bouton Fichiers pour charger depuis le dossier
mémorisé, l'espace interne ou l'import ; demande `convertir` chargée
automatiquement quand l'autorisation le permet ; destination des
résultats au choix, téléchargement, dossier du Gestionnaire dans le
dossier d'origine, ou espace interne, nom proposé modifiable et
conflit annoncé avant tout écrasement.

Interactions communes : boutons icônes vectorielles avec
`aria-label` et infobulle `title`, appui long tactile et clic droit
souris ouvrant le même menu contextuel que le bouton d'actions,
sélection de l'entrée au passage.

## Intégration système : « Ouvrir avec » et Partager

Deux portes d'entrée du système d'exploitation vers les applications
installées, déclarées dans `packages/integrations/ouverture-systeme.js`
(source de vérité des types par application, vérifiée contre les
manifestes et les service workers par
`tests/ouverture-systeme.test.mjs`) :

- `file_handlers` : association « Ouvrir avec » sur Chrome et Edge de
  bureau seulement (Windows, macOS, Linux, ChromeOS). Chrome Android
  ignore ce membre du manifeste : sur Android, une PWA ne peut pas
  apparaître dans « Ouvrir avec ». Les fichiers arrivent par
  `window.launchQueue`, consommé dès le démarrage de l'application.
  Types déclarés, exactement ce que chaque application ouvre : Éditeur de code
  texte, code, Markdown, LaTeX, Marp, HTML ; Lecteur multimédia photo,
  audio, vidéo, GIF, SVG (pas AVI, non lu) ; Convertisseur les familles
  de son catalogue ; Gestionnaire de fichiers archives ZIP, 7z, RAR,
  TAR, GZIP.
- `share_target` : menu Partager d'Android après installation. POST
  multipart vers « partage » dans le scope de l'application, intercepté
  localement par `packages/integrations/partage-sw.js` (script classique
  chargé par `importScripts`, les service workers Pwavron n'étant pas
  des modules). Validation des types, du nombre (50) et des tailles
  (512 Mo par fichier et au total), noms assainis, dépôt dans le cache
  cloisonné `pwavron-beta-partage-<application>`, redirection 303 avec
  le seul drapeau `?partage=1` : aucun contenu ni nom de fichier dans
  l'URL, aucun envoi réseau. L'application consomme le dépôt au
  démarrage, charge les fichiers dans la bonne vue, puis supprime le
  cache ; un partage non consommé périme après une heure. Texte et lien
  partagés aussi vers l'Éditeur de code (nouveau document) et le Convertisseur
  (fichier texte convertible). Filet de sécurité : le service worker du
  portail, dont le scope couvre toute la bêta, intercepte aussi les POST
  `apps/<application>/partage` avec les extensions autorisées de chaque
  application, pour le cas où le service worker de l'application visée
  est absent ou pas encore actif — sinon le POST atteint GitHub Pages,
  qui répond « 405 Not Allowed » sur une page blanche (bug du
  2026-12-31, .txt via Passerelle). Quand le service worker de
  l'application existe, son scope plus spécifique gagne et le filet ne
  voit jamais le POST ; même dépôt cloisonné, mêmes limites, même
  redirection. L'interception ne dépend donc d'aucune application
  ouverte : elle doit fonctionner application fermée.

Réception par application : Éditeur de code en onglets, HTML seul lu comme
document avec aperçu dans le cadre isolé existant ; Lecteur en mémoire,
premier média ouvert dans sa vue ; Convertisseur déjà dans la file avec
formats de sortie proposés ; Gestionnaire importé dans l'espace interne
sans écrasement (nom suffixé si conflit, original intact), sélectionné
puis parcouru. Les refus de type ou de taille sont nommés, jamais
silencieux. Une réinstallation de l'application peut être nécessaire
après un changement du manifeste pour que le système écrive la
nouvelle association ; c'est dit dans chaque application et sur le
portail.

Scopes et capture des liens : le manifeste du portail déclare
`scope`, `start_url` et `id` à `./index.html` seulement. Le scope est
un préfixe de chemin : celui du portail ne couvre donc ni `apps/` ni
aucune application, dont chacune déclare `scope: "."` dans son dossier,
plus spécifique et sans chevauchement entre applications. Un lien du
catalogue vers `apps/<application>/` sort du portail installé et ouvre
l'application installée quand elle existe, le navigateur sinon ; les
retours « Portail » visent `../../index.html`, dans le scope du
portail. Le service worker du portail, techniquement à la racine,
laisse passer les navigations vers `apps/` et ne sert de son cache que
la coquille du portail, le catalogue et les logos des cartes, pour le
hors connexion. Chaque application est contrôlée par son propre
service worker, au scope de son dossier. Changer le scope et l'`id` du
portail change son identité installée : désinstaller puis réinstaller
le portail est nécessaire pour que le nouveau périmètre prenne effet
sur un appareil où l'ancien portail capturait les liens.

Précache et hors-ligne : le précache est tolérant par fichier
(`precacherTolerant`, listes dédupliquées), jamais `cache.addAll` en
bloc. Un appel en bloc rejette au premier fichier en échec — URL en
double (`InvalidStateError`, bug Documents du 2026-12-31 où
`conversions.js` figurait deux fois dans la coquille), 404, réseau coupé
pendant l'installation, quota plein sur les modules — et l'installation
entière du service worker échoue silencieusement, donc tout le
hors-ligne et le partage système. Ici la coquille critique est précachée
d'abord, `skipWaiting` garantit l'activation, les modules suivent sans
pouvoir la faire échouer, chaque échec est journalisé en console, et le
nettoyage des anciens caches ne peut pas empêcher `clients.claim()`.
L'enregistrement partagé (`packages/core/service-worker.js`) signale
l'état à l'application (« prêt », « en cours d'activation », échec),
réveille un service worker resté en attente par message et retente
après un échec ; Documents affiche cet état dans « Aide et limites ».
`tests/hors-ligne.test.mjs` exécute les vrais service workers des huit
applications et du portail, installe depuis les vrais fichiers, coupe
le réseau, puis vérifie l'ouverture de chaque application, le module
PDF de Documents et le partage Android d'un PDF hors-ligne ;
`tests/partage-405.test.mjs` ajoute les pannes de précache, le filet du
portail sans service worker d'application et le partage par
application.
Après une première visite en ligne, chaque application installée
s'ouvre et fonctionne hors connexion avec ses modules inclus.

Garde anti-perte à l'actualisation : chaque application déclare au
socle partagé (`declarerTravailNonEnregistre` dans
`packages/core/service-worker.js`) une fonction d'état interrogée au
moment venu — document modifié dans Documents, onglets modifiés dans
l'Éditeur de code, items modifiés ou conversion en cours dans Retouche,
conversion ou résultats non enregistrés dans le Convertisseur,
opération fichier en cours dans le Gestionnaire ; rien à protéger,
prouvé par la persistance immédiate, au portail, à la Calculatrice, à
l'Accordeur et au Lecteur. `beforeunload` n'est armé que quand il y a
réellement quelque chose à perdre (limite Android : non garanti en cas
de balayage ou d'onglet tué). Quand un nouveau service worker prend la
main, la page ne recharge plus toute seule si un travail non enregistré
existe : proposition d'enregistrer puis recharger, de recharger en
perdant les modifications, ou d'attendre, auquel cas la mise à jour
s'applique dès l'état redevenu propre, une seule fois. État propre :
rechargement unique automatique comme avant.

Honnêteté des formats texte riche dans Documents : la barre d'outils ne
propose que ce qui survit à un aller-retour enregistrement puis
réouverture — tout en md, html, docx et odt ; pas de tableau ni d'image
en rtf ; aucun outil de mise en forme en txt, avec note explicite et
collage en texte brut. Si le document contient malgré tout de la mise
en forme et que la destination est txt ou rtf, l'enregistrement et
l'export avertissent avant d'écrire, avec choix explicites :
enregistrer en .md, en .docx, quand même, ou annuler. Jamais de perte
silencieuse.

## Archives (`packages/archives`)

Moteur partagé par le Gestionnaire de fichiers et le Convertisseur,
sans duplication. Lecture : ZIP, 7z, RAR, TAR, TAR.GZ et GZIP.
Écriture et conversion : ZIP, 7z, TAR, TAR.GZ et GZIP ; aucune
création RAR. Mots de passe réellement supportés : ZIP AES et
ZipCrypto en lecture, ZIP AES en écriture, 7z AES en lecture et
écriture, en-têtes 7z chiffrés compris ; RAR protégé en lecture.
TAR, TAR.GZ et GZIP n'ont pas de mot de passe : en demander un est
une erreur explicite. Le mot de passe n'est jamais stocké ni
journalisé ; dans le Gestionnaire il reste en mémoire pour l'archive
ouverte seulement, dans le Convertisseur les champs sont effacés
après le lot.

Module inclus par défaut de 1 956 202 octets licences comprises,
précaché avec chaque application qui l'utilise : zip.js 2.31.0
(BSD-3-Clause) et 7z-wasm 1.2.0, 7-Zip 24.09
(LGPL-2.1-or-later, restriction unRAR), versions épinglées,
hébergées localement, aucun CDN. Cache partagé
`pwavron-beta-archives-zip2.31.0-7z1.2.0`, non supprimable
séparément ;
les service workers ne servent les moteurs que depuis ce cache, ou
pendant le téléchargement explicite signalé par en-tête. Sécurité :
chemins validés contre la traversée et les liens, limites d'entrées,
de taille par entrée, de taille totale et de ratio contre les
bombes, conflits annoncés avant extraction, aucun écrasement
silencieux. Gestionnaire : parcourir une archive comme un dossier,
extraire ici ou vers l'espace interne, créer une archive depuis une
sélection, ajouter à une archive ZIP, 7z, TAR ou TAR.GZ existante
par réécriture. Convertisseur : conversion d'archives entre les
formats d'écriture, mot de passe d'entrée et de sortie indépendants.


## Lecteur multimédia (`apps/lecteur-multimedia`, `packages/media`)

Bibliothèque locale depuis le dossier mémorisé du Gestionnaire,
l'espace interne ou l'import de fichiers et dossiers ; parcours
récursif borné en entrées et profondeur, aucune donnée envoyée,
aucun accès à la photothèque système. Inspirations fonctionnelles
de Miai : Fossify Galerie pour les photos, Booming Music pour
l'audio, VLC pour la vidéo ; aucun code ni asset repris, projet
indépendant non affilié. Snae Player (MIT) audité puis écarté comme
base : application SvelteKit complète, compteur GoatCounter et copie
IndexedDB incompatibles avec le socle partagé.

Photo : albums par dossier, toutes les photos, tri, recherche,
favoris, visionneuse plein écran, pincé, double toucher, balayage,
diaporama, EXIF lu localement, rotation d'affichage, partage,
export, corbeille du Gestionnaire avec confirmation, sélection
multiple, appui long et clic droit. HEIC et TIFF passent par le
module images avancées partagé avec le Convertisseur.

Audio : titres, albums, artistes, dossiers, playlists, favoris,
historique, recherche, pochettes et métadonnées ID3, FLAC, Ogg et
MP4 lues localement, file d'attente, aléatoire, répétition,
égaliseur Web Audio, vitesse, minuteur de sommeil, paroles intégrées
et fichiers .lrc voisins synchronisés, reprise de position, Media
Session quand le navigateur l'offre.

Vidéo : MP4 et WebM natifs, MKV et MOV quand les codecs sont
compatibles, sinon conversion temporaire locale par le module média
Mediabunny partagé si l'appareil sait décoder ; sous-titres .srt et
.vtt voisins, pistes intégrées quand le navigateur les expose,
vitesse, double toucher ±10 s, glisser vertical volume et
luminosité d'affichage, plein écran, picture-in-picture si
disponible, reprise de position, playlist vidéo. Limites affichées :
codecs du navigateur seulement hors module média, aucun équivalent
VLC complet promis.

Autres médias : GIF animé et SVG dans la visionneuse, médias dans
les archives ZIP, 7z, RAR en lecture, TAR, TAR.GZ et GZIP par le
module archives partagé, mot de passe demandé sans stockage,
ouverture depuis le Gestionnaire et le Convertisseur par les
actions `lire-media` et `voir-galerie`, retour au Gestionnaire,
conversion depuis le lecteur. Média et archives, moins de 10 Mo,
précachés par défaut dans les caches partagés ; images avancées,
15 981 774 octets, optionnelles sur demande et supprimables, aucun CDN.

## Site local (`packages/site-local`)

Moteur partagé de lecture d'un fichier HTML avec ses fichiers locaux :
CSS et `@import`, JS classiques, modules ES locaux regroupés, images,
polices et médias, chemins relatifs et sous-dossiers résolus dans une
frontière explicite (dossier choisi ou espace interne), jamais au-delà.
Les ressources locales sont intégrées au document ; les références
externes sont retirées et signalées, les ressources manquantes ou trop
grosses listées lisiblement. Le document est affiché dans un cadre
sandboxé `allow-scripts` sans `allow-same-origin`, avec une CSP
`default-src 'none'` et `connect-src 'none'` : le site lu ne peut ni
joindre le réseau, ni accéder au parent, au stockage ou aux données
Pwavron. Les liens vers d'autres pages locales passent par le parent,
qui ne sert que les pages construites par le moteur.

Deux portes d'entrée, aucune duplication : le Gestionnaire de fichiers
touche un HTML et l'ouvre par l'action `lire-site` du registre
d'intégrations (menu contextuel aussi, retour au dossier, rechargement
depuis le disque), et l'Éditeur de code sert le même moteur d'aperçu site pour
le fichier en cours d'édition, ressources voisines relues dans le
dossier d'origine, rechargement après enregistrement. Ce n'est pas un
média : rien dans le Lecteur multimédia.

## Éditeur photo et vidéo (`apps/editeur-media`, `packages/editeur-media`)

Refonte tactile : image plein centre, barre basse d'outils fréquents,
panneau contextuel bas en flux qui ne couvre pas l'image, catalogue
complet cherchable en feuille. Recadrage aux poignées avec grille des
tiers et ratios en pastilles, redimensionnement en pourcentage,
préréglages et tailles courantes (pixels en option avancée), réglages et
filtres en curseurs avec aperçu en direct, glisser vertical sur l'image
pour l'intensité et maintien du doigt pour l'original, grande pastille
couleur (palette, nuancier HSL, récentes et favorites locales, pipette,
hexadécimal avancé), dessin taille/opacité en curseurs avec aperçu du
trait et annulation deux doigts, texte et stickers déplaçables,
redimensionnables et pivotables au doigt. Vidéo : début, fin, vitesse,
taille en pourcentage et débit en curseurs ou pastilles, valeurs exactes
en option avancée. Inspiration fonctionnelle Snapseed, Lightroom mobile
et Image Toolbox, aucun code ni asset repris.

Image, vidéo légère, GIF, WebP animé et APNG en local, esprit Image
Toolbox à la demande de Miai : inspiration fonctionnelle seulement,
aucun code ni asset repris d'Image Toolbox (Apache-2.0), projet
indépendant non affilié. Catalogue d'outils cherchable par familles,
crédits en sous-menu, aucun texte permanent long.

Image : 102 filtres paramétrables et chaînes partageables, réglages,
courbes et histogramme, LUT .cube, dessin et annotation, formes,
texte et stickers, lasso et masques manuels, recadrage, taille,
compression et profils, assemblage, grille, collage, photomosaïque,
comparaison, palette et pipette, dégradés, filigranes,
stéganographie LSB, EXIF, codes-barres, Base64, ASCII art,
générateurs, chiffrement AES-GCM local, traitement par lots.
Animation : images vers GIF/WebP/APNG, décomposition, fusion et
conversion. PDF : images vers PDF et pages vers images par le module
PDF partagé. Vidéo : découper, diviser, vitesse, inverser et boucler
en clips courts, recadrer, redimensionner, compresser, rotation,
filtres, audio extraire/couper/remplacer, silences de début et fin,
filigrane, sous-titres incrustés et piste WebVTT, images, planche
contact, GIF, assemblage, collage, fondu, superposition et image
figée, par Mediabunny partagé. Limites codecs et mémoire affichées ;
les assemblages par images sont courts et sans audio.

Intégrations : action `editer-media` depuis Gestionnaire, Lecteur et
Convertisseur, retour conservé, enregistrement dossier d'origine sans
écrasement silencieux, conversion depuis l'éditeur, `file_handlers`
bureau et `share_target` Android image, vidéo et PDF. Modules lourds
partagés existants réutilisés : média, PDF et données précachés par
défaut, images avancées optionnelles, aucun CDN.

Reporté honnêtement : suppression de fond automatique, masquage de
visages automatique, upscale, débruitage, colorisation et OCR,
faute de modèle ou moteur libre léger audité ; versions manuelles au
lasso et au flou disponibles. Génération QR non incluse, lecture QR
selon `BarcodeDetector` du navigateur ; Code 39 et EAN-13 créés.
JXL non intégré faute de moteur libre propre dans les modules actuels.

## Balayage et vignettes

Le balayage récursif (Lecteur multimédia, Convertisseur) affiche ses
résultats progressivement, fichiers d'abord, avec progression et
annulation ; parcours borné en profondeur et en nombre, dossiers
système ou lourds ignorés, métadonnées enrichies par lots après
l'affichage. Un index local par dossier (chemins, dates, tailles)
rend la réouverture quasi immédiate, rafraîchie en arrière-plan.
Le Gestionnaire affiche les noms avant les métadonnées.

Les vignettes du Lecteur et du Gestionnaire sont réduites à la
taille d'affichage (vignette EXIF intégrée si présente), générées
seulement pour les éléments visibles ou proches, par une file
limitée à trois générations simultanées avec annulation hors écran,
et mises en cache local borné (800 vignettes, purge des plus
anciennes, vidable depuis le menu trois points), clé par chemin,
date et taille du fichier. Espace réservé stable, aucun saut.

## Documents (`apps/documents`, `packages/documents`)

Huitième application : lecteur et éditeur PDF, Office et EPUB, sans
nouvelle brique tierce. Elle réutilise les modules déjà partagés
avec le Convertisseur, tous deux de moins de 10 Mo donc précachés
par défaut dans le cache partagé
`pwavron-beta-convertisseur-modules-v1`, non supprimables séparément : PDF
(PDF.js 6.5.438 Apache-2.0 pour le rendu, la couche texte
sélectionnable, le sommaire et la recherche ; @cantoo/pdf-lib 2.11.1
MIT pour annotations, formulaires, organisation, fusion, division,
compression, métadonnées et protection, 2 358 536 octets) et données
(fflate, PapaParse, js-yaml, nanotar, MIT, 120 994 octets).
`packages/documents/index.js` est le modèle pur testable : blocs de
texte riche DOCX/ODT/RTF/TXT/Markdown/HTML assaini, tableur
XLSX/ODS/CSV/TSV multi-feuilles avec formules de base recalculées,
présentation PPTX/ODP diapositive par diapositive avec notes, EPUB
chapitres et sommaire. `packages/documents/pdf.js` enveloppe pdf-lib
injecté, testable en Node avec le vrai bundle.

Bibliothèque comme le Lecteur : dossier mémorisé du Gestionnaire,
espace interne ou import, changement de dossier toujours possible,
balayage progressif annulable borné, index local, récents, favoris,
recherche, tri, vignettes première page PDF paresseuses en cache
borné partagé. Le Gestionnaire ouvre PDF et Office ici au toucher
(action `lire-document` du registre) et par menu contextuel, retour
conservé ; Convertir, Éditeur de code pour le texte brut et Retouche
pour les pages images partent d'ici avec retour. `file_handlers`
bureau et `share_target` Android déclarés dans
`packages/integrations/ouverture-systeme.js`. Enregistrement au même
emplacement après confirmation, enregistrement sous avec conflit
annoncé et suffixe proposé, jamais d'écrasement silencieux.

Limites honnêtes, dites dans l'application : mise en page Office
complexe non fidèlement reproduite (contenu, tableaux et images
convertis), conversion Office vers PDF fidèle reportée car
ZetaOffice/LibreOffice WASM est incompatible avec GitHub Pages
(COOP/COEP absents, fichiers de plus de 100 Mio, environ 1,6 Go de
RAM) ; audit du 2026-12-31 : BentoPDF écarté comme dépendance
(application AGPL, moteurs CDN), Univer écarté (XLSX commercial),
Tiptap/Lexical sans conversion Office gratuite, FortuneSheet en
sommeil, EmbedPDF/PDFium, foliate-js, mammoth et Pandoc WASM gardés
comme modules futurs possibles étiquetés. Voir `docs/CREDITS.md`.
