# Pwavron — bêta

Pwavron est une suite d'applications web progressives (PWA) open source, pensées pour fonctionner sans serveur, hors connexion, sur PC et sur téléphone.

Le but n'est pas de réinventer la roue, mais de proposer une suite d'outils fonctionnels, sans publicité, sans compte et sans serveur, avec des données locales. Pwavron assemble des briques open source éprouvées en une suite cohérente ; sa valeur ajoutée est l'intégration, la personnalisation, le hors-ligne, les options et la cohérence entre applications.

Ce dépôt est le canal **bêta** : c'est ici que la structure et les applications sont préparées et testées. La version normale ne sera publiée qu'après validation.

Site bêta : https://mialai-ai.github.io/pwavron-beta/

> **Attention : Code généré par IA**

## Applications en ligne

- [Portail Pwavron](https://mialai-ai.github.io/pwavron-beta/)
- [Calculatrice](https://mialai-ai.github.io/pwavron-beta/apps/calculatrice/) : Calculatrice gratuite en ligne : simple au quotidien, scientifique (sin, cos, log, racines) et calcul formel (simplifier, développer, dériver, résoudre) selon les options.
- [Accordeur et métronome](https://mialai-ai.github.io/pwavron-beta/apps/compagnon-musique/) : Accordeur chromatique au micro, métronome de 30 à 240 BPM avec tap tempo et subdivisions, et diapason sous forme de piano.
- [Gestionnaire de fichiers](https://mialai-ai.github.io/pwavron-beta/apps/gestionnaire-fichiers/) : Parcourez un vrai dossier de votre appareil depuis le navigateur sous Chrome, gérez vos fichiers, ouvrez et créez des archives ZIP, 7z, TAR et GZIP avec ou sans mot de passe.
- [Éditeur de code](https://mialai-ai.github.io/pwavron-beta/apps/editeur/) : Éditeur de texte et de code gratuit dans le navigateur : coloration syntaxique, aperçu Markdown, présentations Marp, LaTeX, site HTML local, exécution JavaScript et Python avec matplotlib en local.
- [Convertisseur](https://mialai-ai.github.io/pwavron-beta/apps/convertisseur/) : Convertissez images, audio, vidéo, documents, données et archives directement dans le navigateur : WebP vers PNG, Opus vers MP3, DOCX, PDF, ZIP vers 7z avec mots de passe.
- [Lecteur multimédia](https://mialai-ai.github.io/pwavron-beta/apps/lecteur-multimedia/) : Galerie photo, lecteur de musique avec playlists et paroles, et lecteur vidéo avec sous-titres, pour vos fichiers locaux.
- [Éditeur photo et vidéo](https://mialai-ai.github.io/pwavron-beta/apps/editeur-media/) : Éditeur d'image et de vidéo légère dans le navigateur : plus de 100 filtres, dessin, recadrage au doigt, collage, filigranes, création de GIF, découpage vidéo.
- [Documents](https://mialai-ai.github.io/pwavron-beta/apps/documents/) : Lisez, annotez et signez des PDF, remplissez des formulaires, éditez des documents DOCX et ODT, des tableurs XLSX et ODS, des présentations et des EPUB, directement dans le navigateur.
- [Horloge](https://mialai-ai.github.io/pwavron-beta/apps/horloge/) : Horloge mondiale avec fuseaux horaires, alarmes locales, chronomètre avec tours, minuteur et compte à rebours.
- [Caractères et texte stylisé](https://mialai-ai.github.io/pwavron-beta/apps/caracteres/) : Cherchez des emojis et des symboles Unicode par nom en français ou en anglais, copiez-les en un toucher, gardez récents et favoris, et transformez votre texte en styles Unicode copiables : gras, script, gothique, bulles, retourné.

## État actuel

Version bêta `0.13.12-beta.1` : portail catalogue, socle commun et module fichiers/dossiers partagé, avec dix applications :

- **Calculatrice** : simple en apparence, scientifique et formelle selon les options. Elle réutilise math.js et Nerdamer, épinglés et hébergés localement.
- **Accordeur et métronome** : accordeur au micro sur appui explicite, métronome et diapason sous forme de piano.
- **Gestionnaire de fichiers** : vrai dossier sous Chrome ou espace interne, corbeille, appui long et clic droit, archives ZIP/7z/TAR/GZIP avec mots de passe, module inclus par défaut ; les fichiers texte s'ouvrent dans l'Éditeur de code, photos, audio et vidéo dans le Lecteur multimédia, un HTML se lit comme site local (CSS, JS, images et polices du dossier, sans réseau, cadre isolé), et Convertir envoie la sélection au Convertisseur.
- **Éditeur de code** : texte, code, Markdown, présentation Marp, LaTeX et site HTML local avec aperçu, exécution JavaScript isolée et module Python optionnel avec matplotlib, téléchargé sur demande.
- **Convertisseur** : images, audio, vidéo, documents LibreOffice/Microsoft/PDF, données et archives ZIP/7z/TAR/GZIP avec mots de passe, convertis en local ; chargement et enregistrement depuis le Gestionnaire de fichiers, modules de moins de 10 Mo inclus par défaut, gros modules optionnels téléchargés sur demande.
- **Éditeur photo et vidéo** : image, vidéo légère, GIF, WebP animé et APNG, esprit Image Toolbox ; 102 filtres, dessin et annotation, recadrage, assemblage, collage, photomosaïque, palette, filigranes, EXIF, codes-barres, stéganographie, PDF images, traitement par lots et vidéo découper/recadrer/vitesse/audio/sous-titres/planche contact. Interface tactile directe : image plein centre, barre basse d’outils fréquents, recadrage aux poignées, taille en pourcentage et préréglages, réglages et filtres en curseurs avec aperçu en direct et glisser sur l’image, grande pastille couleur avec palette, récentes, favorites et pipette, texte déplaçable au doigt, catalogue complet cherchable en feuille. IA et OCR reportés honnêtement sans modèle libre audité.
- **Documents** : PDF, Office et EPUB locaux depuis le dossier du Gestionnaire, l'espace interne ou l'import ; bibliothèque avec récents, favoris, recherche et vignettes première page, lecture PDF pages/continu avec recherche et texte sélectionnable, annotations surlignage, note, texte, dessin et signature, formulaires, pages réorganiser/extraire/fusionner/diviser/compresser/protéger, texte riche DOCX/ODT/RTF/TXT/Markdown/HTML édité, tableur XLSX/ODS/CSV/TSV avec formules de base recalculées, présentation PPTX/ODP diapositive par diapositive, EPUB chapitres avec reprise, création de documents, tableurs, présentations et PDF. Mise en page Office complexe non fidèle et conversion Office vers PDF fidèle reportée, dits dans l'application.
- **Caractères et texte stylisé** : recherche d'emojis et de symboles Unicode par nom en français et en anglais, catégories, copie en un toucher, code U+, grand aperçu, récents et favoris locaux, et texte stylisé copiable en 30 styles Unicode (gras, italique, script, gothique, bulles, carrés, monospace, retourné, espacé, barré, souligné, petit texte…).
- **Horloge** : horloge mondiale et fuseaux, alarmes locales avec jours de répétition (limite application fermée dite), chronomètre et tours, minuteur, compte à rebours, formats 12/24 h, secondes, plein écran, thèmes clair et sombre.
- **Lecteur multimédia** : photos, audio et vidéo locaux depuis le dossier du Gestionnaire, l'espace interne ou l'import ; albums, playlists, file d'attente, paroles, sous-titres, favoris et médias dans les archives, avec les mêmes modules partagés, inclus par défaut sous 10 Mo.

Interface mobile épurée, inspiration Material : barre supérieure compacte, boutons icônes, actions secondaires dans un menu trois points en feuille du bas, tâche principale occupant l'essentiel de l'écran, aucune fonction retirée. Chaque menu trois points contient une aide pas à pas en gestes concrets, les crédits et licences à part, et un lien « Code source sur GitHub » vers le dépôt du canal courant.

Intégration système des applications installées : l'Éditeur de code, le Lecteur
multimédia, l'Éditeur photo et vidéo, Documents, le Convertisseur et le Gestionnaire de fichiers apparaissent
dans « Ouvrir avec » pour leurs types de fichiers sur Chrome et Edge de
bureau seulement (Chrome Android ignore l'association de fichiers des
PWA), et dans le menu Partager d'Android après installation, fichiers,
texte et lien selon l'application. Une réinstallation peut être
nécessaire après une mise à jour pour que le système écrive les
nouvelles associations. Tout reste local : aucun fichier reçu n'est
envoyé sur le réseau. Le périmètre du portail installé est limité à sa
propre page : les liens du catalogue ouvrent chaque application
installée séparément au lieu d'être capturés par le portail. Si les
applications s'ouvrent encore dans le portail, désinstaller puis
réinstaller le portail applique le nouveau périmètre.

Voir [docs/CREDITS.md](docs/CREDITS.md) pour les briques tierces et leurs licences.

## Principes

- Sans serveur, sans compte, données locales.
- Une PWA indépendante par application, un portail catalogue.
- Des modules partagés entre applications, par exemple l'accès aux dossiers.
- Compatibilité maximale, avec des fonctions renforcées sous Chrome quand c'est nécessaire.
- Personnalisation poussée ; modules de moins de 10 Mo inclus par défaut, gros modules optionnels sur demande.

## Développement

Les briques tierces sont épinglées et hébergées localement dans `packages/*/vendor/` ; aucun CDN, aucune installation requise pour tester.

```sh
npm test
npm run build
npm run serve
```

Le site bêta est servi directement depuis la branche `main` de ce dépôt.

## Licence

AGPL-3.0-or-later. Voir [LICENSE](LICENSE).
