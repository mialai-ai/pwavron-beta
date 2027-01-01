# Promotion bêta vers production

Le développement se fait sur le canal bêta (`mialai-ai/pwavron-beta`,
https://mialai-ai.github.io/pwavron-beta/), non référencé. La version
normale (`mialai-ai/pwavron`, https://mialai-ai.github.io/pwavron/) ne
reçoit que des promotions validées par Miai.

## Procédure répétable

Le référencement n'est jamais refait à la main : il est généré depuis
`tools/canaux.json` (titres, descriptions, fonctions par page) par
`tools/promouvoir.mjs`, qui transforme une copie du code pour le canal
cible.

```sh
# 1. Vérifier la bêta
npm test

# 2. Générer la copie production (code tel quel, différences de canal)
node tools/promouvoir.mjs --canal production --sortie /tmp/pwavron-prod

# 3. Vérifier la copie générée
cd /tmp/pwavron-prod && npm test

# 4. Synchroniser vers le dépôt production, un commit, arbre vérifié
python3 ~/workspace/custom-connectors/custom.github-pwavron/bin/github_pwavron.py \
  sync-prod --source-dir /tmp/pwavron-prod --message "Promotion <version>"

# 5. Vérifier en ligne : version affichée, sitemap, robots, canonicals
```

La bêta elle-même est régénérée de la même façon après tout changement de
`tools/canaux.json` :

```sh
node tools/promouvoir.mjs --canal beta --sortie /tmp/pwavron-beta-gen
```

puis synchronisée avec `sync-beta`. Le script est idempotent : les blocs
générés sont entre marqueurs `seo:debut/fin` et `descriptif:debut/fin`.

## Différences appliquées par le script

| Aspect | Bêta | Production |
| --- | --- | --- |
| Référencement | `noindex, follow` partout | `index, follow` |
| Canonical | vers la page production équivalente | vers elle-même |
| Titre et description | nom bêta | orientés recherches réelles, `tools/canaux.json` |
| Open Graph, Twitter, JSON-LD `WebApplication` prix 0 | absents | générés par page |
| Bloc descriptif statique sans JavaScript | présent | présent |
| `sitemap.xml` | absent | portail et applications |
| `robots.txt` | `Allow: /` pour laisser lire le `noindex` | `Allow: /` et ligne `Sitemap:` |
| Version | `X.Y.Z-beta.N` | `X.Y.Z` |
| Caches et stockage | préfixe `pwavron-beta` | préfixe `pwavron-prod`, cloisonnés |
| Badge et libellé | Bêta | aucun badge, canal Production |
| Avertissement bêta temporaire | absent, le badge suffit | petite ligne « Version bêta pour le moment, même sur le serveur de production. » sous la version, portail et applications, tant que `avertissementBetaProduction.actif` vaut `true` dans `tools/canaux.json` |
| README | canal bêta, liens bêta | version normale, liens production |

## Enlever l'avertissement bêta de la production

Le jour venu, passer `avertissementBetaProduction.actif` à `false` dans
`tools/canaux.json`, régénérer la production et la promouvoir comme
ci-dessus : l'avertissement disparaît du portail, des applications et du
README, sans autre changement. Le référencement n'est pas touché.

## Nouvelle application

Ajouter son entrée dans `tools/canaux.json` (chemin, titre, description,
catégorie, image, fonctions) avant la promotion : sitemap, canonical,
Open Graph, données structurées et bloc descriptif suivent tout seuls.

## Mesure, demande le compte de Miai

Aucun compte créé et aucune soumission sans accord explicite de Miai :

- Google Search Console : vérifier la propriété
  `https://mialai-ai.github.io/pwavron/`, soumettre `sitemap.xml`.
- Bing Webmaster Tools : même chose, import depuis Search Console possible.
- Annuaires et listes (AlternativeTo, listes awesome, annuaires open
  source) : soumission seulement avec accord, compte souvent requis.
