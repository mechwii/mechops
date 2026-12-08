---
title: "Versionner et publier : SemVer, Conventional Commits et outils de release"
description: "Numéroter ses versions avec SemVer, écrire des Conventional Commits, et comparer tags manuels, semantic-release et release-please pour produire changelog, release et artefacts."
track: cicd
order: 10
kind: lesson
level: intermediaire
duration: 30
objectives:
  - "Appliquer les règles de SemVer à un changement donné"
  - "Écrire des messages de commit au format Conventional Commits"
  - "Comparer tags manuels, semantic-release et release-please"
  - "Relier une release Git à ses artefacts publiés (image, paquet, notes)"
prerequisites:
  - "cicd/06-lab-build-push-ghcr"
sources:
  - title: "Les artefacts dans un pipeline"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/fondamentaux/artefacts/"
    author: "Stéphane Robert"
  - title: "Semantic Versioning 2.0.0 (en français)"
    url: "https://semver.org/lang/fr/"
  - title: "Conventional Commits 1.0.0"
    url: "https://www.conventionalcommits.org/fr/v1.0.0/"
  - title: "release-please-action"
    url: "https://github.com/googleapis/release-please-action"
  - title: "semantic-release"
    url: "https://semantic-release.gitbook.io/semantic-release/"
videos:
  - title: "Semantic versioning et conventional commits (recherche)"
    url: "https://www.youtube.com/results?search_query=conventional+commits+semantic+versioning+tutoriel"
    lang: fr
  - title: "release-please GitHub Actions (search)"
    url: "https://www.youtube.com/results?search_query=release-please+github+actions"
    lang: en
quiz:
  - q: "relay est en 2.3.1. Tu ajoutes un endpoint sans rien casser. Quelle version suivante ?"
    options: ["2.3.2", "2.4.0", "3.0.0", "2.3.1-1"]
    answer: 1
    explain: "Une fonctionnalité rétrocompatible incrémente le MINOR et remet le PATCH à 0."
  - q: "Quel message de commit déclenche une version majeure avec Conventional Commits ?"
    options: ["fix: correct typo", "feat(api): add pagination", "feat(api)!: remove /v1 endpoints", "chore: bump deps"]
    answer: 2
    explain: "Le ! après le type (ou un pied de page BREAKING CHANGE:) signale une rupture de compatibilité, donc un MAJOR."
  - q: "Quelle est la différence d'approche principale entre semantic-release et release-please ?"
    options: ["semantic-release ne lit pas les commits", "semantic-release publie directement à chaque merge ; release-please maintient une PR de release que l'on merge quand on veut publier", "release-please ne fonctionne qu'avec npm", "Aucune"]
    answer: 1
    explain: "release-please ajoute un point de contrôle humain (la PR de release, avec changelog visible). semantic-release est entièrement automatique."
  - q: "Pourquoi ne jamais déplacer un tag Git déjà publié (git tag -f v1.2.0) ?"
    options: ["Git l'interdit", "Ceux qui l'ont déjà récupéré gardent l'ancien : la même version désigne alors deux contenus différents", "Ça supprime la release", "Ça casse le cache"]
    answer: 1
    explain: "Une version publiée est immuable. Si elle est fautive, on publie 1.2.1."
---

## Le problème de départ

« Quelle version tourne en prod ? » « Qu'est-ce qui a changé depuis la dernière ? » « Est-ce que je peux mettre à jour sans risque ? » Sans politique de version, chaque question demande une fouille dans l'historique Git. Avec un numéro de version qui a un sens, un changelog généré et une release liée à ses artefacts, les réponses tiennent en une ligne.

## SemVer en dix lignes

Le *Semantic Versioning* donne un sens à `MAJEUR.MINEUR.CORRECTIF` :

| Changement | Exemple | Incrément |
|---|---|---|
| Rupture de compatibilité (API supprimée, comportement changé) | 2.3.1 → **3.0.0** | MAJEUR |
| Fonctionnalité rétrocompatible | 2.3.1 → **2.4.0** | MINEUR |
| Correction rétrocompatible | 2.3.1 → **2.3.2** | CORRECTIF |
| Pré-version | 3.0.0-rc.1 | suffixe |
| Métadonnées de build | 2.4.0+sha.3f9c2a1 | ignoré pour la précédence |

Règles qui piègent :

- En **0.y.z**, tout peut changer à tout moment : l'API n'est pas considérée comme stable. Passer en 1.0.0, c'est s'engager.
- Une version publiée est **immuable**. On ne déplace pas un tag, on ne republie pas une image sous un tag de version existant. Une erreur se corrige par une nouvelle version.
- Le préfixe `v` (`v1.4.0`) est une convention de tag Git, pas une partie de la version SemVer. Les images Docker sont en général taguées sans (`1.4.0`), comme dans le lab GHCR.

Pour une API web comme `relay`, « compatibilité » veut dire : les clients existants continuent de fonctionner. Ajouter un champ JSON est mineur ; en retirer un ou changer son type est majeur.

## Conventional Commits

Pour automatiser le calcul de version, il faut que les commits disent **quel type de changement** ils portent. C'est le rôle de la spécification Conventional Commits :

```text
<type>[portée optionnelle][!]: <description>

[corps optionnel]

[pied de page optionnel, ex. BREAKING CHANGE: ..., Refs: #42]
```

| Type | Sens | Effet sur la version |
|---|---|---|
| `feat` | Nouvelle fonctionnalité | MINEUR |
| `fix` | Correction de bug | CORRECTIF |
| `feat!`, `fix!` ou pied `BREAKING CHANGE:` | Rupture | MAJEUR |
| `docs`, `chore`, `ci`, `test`, `refactor`, `style`, `build`, `perf` | Le reste | Aucun en général (configurable, `perf` est souvent traité en correctif) |

```bash
git commit -m "feat(api): add GET /api/notes/{id}"
git commit -m "fix: return 404 instead of 500 for unknown note"
git commit -m "feat(api)!: rename field body to content" -m "BREAKING CHANGE: clients must read content instead of body"
```

Pour que ça tienne dans la durée, fais respecter le format : `commitlint` en hook pre-commit ou en CI, ou un check sur le **titre de PR** si tu merges en *squash* (c'est alors le titre qui devient le message de commit sur `main`). Le squash merge est d'ailleurs la combinaison la plus simple : un commit conventionnel par PR, quel que soit le désordre de la branche.

## Trois façons de publier

### Tags manuels

```bash
git tag -a v1.4.0 -m "relay 1.4.0"
git push origin v1.4.0
gh release create v1.4.0 --generate-notes
```

Le tag déclenche le pipeline de publication (comme dans le lab GHCR). Simple, explicite, adapté aux petits projets. Faiblesses : le choix du numéro est humain (donc parfois faux), et le changelog dépend de la discipline de chacun. L'option `--generate-notes` de GitHub produit des notes à partir des PR mergées, ce qui aide déjà beaucoup ; un fichier `.github/release.yml` permet de les classer par label.

### semantic-release

Outil Node.js, **entièrement automatique** : à chaque push sur `main`, il analyse les commits depuis le dernier tag, calcule la version, génère les notes, crée le tag et la release, et publie (npm, PyPI via plugin, etc.). Il n'y a aucune intervention humaine.

```json
{
  "branches": ["main"],
  "plugins": [
    "@semantic-release/commit-analyzer",
    "@semantic-release/release-notes-generator",
    ["@semantic-release/changelog", { "changelogFile": "CHANGELOG.md" }],
    "@semantic-release/github"
  ]
}
```

Parfait pour du déploiement continu de bibliothèques. Inconvénients : écosystème Node à installer même pour un projet Python, et une release part dès qu'un `feat` est mergé, sans possibilité de regrouper.

### release-please

Outil de Google, approche **par pull request** :

```text
 merge feat/fix sur main ──▶ release-please ouvre ou met à jour une PR « chore(main): release 1.4.0 »
                              (CHANGELOG.md + fichier de version mis à jour)
 merge de la PR de release ──▶ release-please crée le tag v1.4.0 et la GitHub Release
                              ──▶ les jobs de publication (image, paquet) se déclenchent
```

La PR de release s'accumule au fil des merges : tu publies quand tu veux, en la mergeant, et tu relis le changelog avant. Côté configuration, un fichier `release-please-config.json` décrit les paquets (type `python`, `node`, `go`, `simple`...) et `.release-please-manifest.json` mémorise la version courante. Il gère nativement les monorepos.

| | Tag manuel | semantic-release | release-please |
|---|---|---|---|
| Calcul de version | Humain | Automatique | Automatique |
| Point de contrôle | Le tag | Aucun | Merge de la PR de release |
| Changelog fichier | À la main | Plugin | Natif |
| Runtime | Aucun | Node.js | Action GitHub (ou CLI Node) |
| Monorepo | Manuel | Plugins tiers | Natif |
| Adapté à | Petits projets | Libs en déploiement continu | Applications et services |

D'autres outils valent le détour : **git-cliff** (générateur de changelog configurable, en Rust), **Changesets** (monorepos JavaScript), **GoReleaser** (binaires Go multi-plateformes), et sur GitLab, la commande `release-cli` et le mot-clé `release:` du `.gitlab-ci.yml`.

## Release et artefacts

Une release n'est pas qu'un tag : c'est le point d'ancrage de **tout ce qui a été produit pour cette version**.

- L'**image** taguée `1.4.0` (et `1.4`), construite une seule fois à partir du commit tagué.
- Les **notes de version** : ce qui a changé, ce qui casse, comment migrer.
- Des fichiers attachés : binaires, SBOM, attestations de provenance, sommes de contrôle.

```bash
gh release upload v1.4.0 dist/relay-1.4.0.tar.gz sbom.spdx.json checksums.txt
```

Et, côté application, la version doit être **visible à l'exécution** : `relay` l'expose dans `GET /` via `APP_VERSION`, injectée au build. Quand une alerte se déclenche, la première question est « quelle version tourne ? », et la réponse doit être immédiate.

> [!WARNING]
> Une subtilité GitHub te piégera dans le lab : un tag ou une release créés par un workflow avec le `GITHUB_TOKEN` **ne déclenchent pas** les workflows `on: push: tags` ou `on: release`. Solutions : publier dans le même workflow que celui qui crée la release, ou utiliser le jeton d'une GitHub App.

## À retenir

- SemVer : MAJEUR pour une rupture, MINEUR pour un ajout compatible, CORRECTIF pour une correction ; une version publiée est immuable.
- Conventional Commits (`feat`, `fix`, `!`, `BREAKING CHANGE:`) rendent le calcul de version automatisable ; le squash merge avec un titre de PR vérifié simplifie la discipline.
- semantic-release publie à chaque merge ; release-please passe par une PR de release qui sert de point de contrôle.
- Une release relie un tag à ses artefacts : image, notes, SBOM, et une version visible à l'exécution.
