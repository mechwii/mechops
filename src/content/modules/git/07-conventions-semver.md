---
title: "Conventional Commits, SemVer, changelog et tags"
description: "Écrire des messages de commit exploitables par des outils, versionner selon SemVer, générer un changelog et poser des tags annotés pour publier des releases traçables."
track: git
order: 7
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Rédiger des messages au format Conventional Commits, y compris les ruptures de compatibilité"
  - "Calculer la prochaine version SemVer à partir d'une liste de commits"
  - "Tenir un changelog lisible, manuellement ou généré"
  - "Créer, pousser et lister des tags annotés et légers en connaissant leurs différences"
prerequisites:
  - git/05-collaboration-github
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Conventional Commits 1.0.0"
    url: "https://www.conventionalcommits.org/fr/v1.0.0/"
  - title: "Gestion sémantique de version 2.0.0"
    url: "https://semver.org/lang/fr/"
  - title: "Pro Git — Étiquetage"
    url: "https://git-scm.com/book/fr/v2/Les-bases-de-Git-%C3%89tiquetage"
  - title: "Keep a Changelog"
    url: "https://keepachangelog.com/fr/1.1.0/"
videos:
  - title: "Conventional commits et semantic versioning (recherche)"
    url: "https://www.youtube.com/results?search_query=conventional+commits+semantic+versioning"
    lang: en
  - title: "Git tag et versionning sémantique (recherche)"
    url: "https://www.youtube.com/results?search_query=git+tag+versionning+s%C3%A9mantique"
    lang: fr
quiz:
  - q: "Version actuelle 1.4.2. Depuis, trois commits : fix(api) ..., feat(cli) ..., docs ... Quelle est la prochaine version ?"
    options: ["1.4.3", "1.5.0", "2.0.0", "1.4.2-1"]
    answer: 1
    explain: "Le changement le plus fort l'emporte : un feat implique une version mineure, qui remet le patch à zéro. 1.5.0."
  - q: "Comment signaler une rupture de compatibilité en Conventional Commits ?"
    options: ["Le type break:", "Un ! après le type ou la portée, ou un pied de page BREAKING CHANGE:", "Mettre le message en majuscules", "Ajouter le tag v2"]
    answer: 1
    explain: "feat(api)!: ... ou un footer BREAKING CHANGE: description. Les deux déclenchent une version majeure (hors 0.y.z)."
  - q: "Quelle affirmation sur les tags est exacte ?"
    options: ["Les tags sont poussés automatiquement avec git push", "Un tag annoté est un objet avec auteur, date et message, un tag léger n'est qu'une référence", "git describe utilise par défaut les tags légers", "Un tag peut avancer comme une branche"]
    answer: 1
    explain: "Le tag annoté est un vrai objet Git (signable). Les tags ne sont pas poussés par défaut, et git describe ne considère que les tags annotés sauf avec --tags."
  - q: "Classe ces versions de la plus ancienne à la plus récente selon SemVer."
    options: ["1.0.0 < 1.0.0-rc.1 < 1.0.0-beta", "1.0.0-beta < 1.0.0-rc.1 < 1.0.0", "1.0.0-rc.1 < 1.0.0-beta < 1.0.0", "Elles sont équivalentes"]
    answer: 1
    explain: "Une pré-version précède la version normale. Entre pré-versions, les identifiants alphanumériques se comparent dans l'ordre ASCII : beta < rc."
---

## Le problème de départ

Voici un historique réel, malheureusement courant :

```text
a1b2c3d fix
9f8e7d6 wip
5c4b3a2 update
1d2e3f4 encore un fix
```

Impossible de savoir ce qui a changé, si une mise à jour casse la compatibilité, ni quoi écrire dans les notes de version. En DevOps, l'historique alimente des outils : génération du changelog, calcul automatique de la version, déclenchement de pipelines de release. Il doit donc suivre une **convention lisible par une machine**.

## Anatomie d'un bon message de commit

Indépendamment de toute convention, Git attend cette forme :

```text
feat(notes): limit note length to 500 characters

Very long notes were slowing down the list endpoint and filling the
database. Requests above the limit now get a 422 with an explicit error.

Refs: #42
```

- une **ligne de sujet** courte (une cinquantaine de caractères, 72 au plus), à l'impératif, sans point final ;
- une **ligne vide** ;
- un **corps** qui explique le **pourquoi** (le diff montre déjà le comment), avec des lignes d'environ 72 caractères ;
- des **pieds de page** éventuels (références, co-auteurs).

> [!TIP]
> `git commit` sans `-m` ouvre ton éditeur : c'est la bonne façon d'écrire un message avec un corps. Configure `core.editor` sur un éditeur que tu maîtrises.

## Conventional Commits

La spécification Conventional Commits structure la ligne de sujet :

```text
<type>[(portée)][!]: <description>

[corps]

[pieds de page]
```

| Type | Usage | Effet SemVer |
|---|---|---|
| `feat` | Nouvelle fonctionnalité visible | Mineure |
| `fix` | Correction de bug | Patch |
| `docs` | Documentation seule | Aucun |
| `refactor` | Restructuration sans changement de comportement | Aucun |
| `perf` | Amélioration de performance | Aucun (patch selon les outils) |
| `test` | Ajout ou correction de tests | Aucun |
| `build` | Système de build, dépendances | Aucun |
| `ci` | Configuration de CI | Aucun |
| `chore` | Maintenance diverse | Aucun |

Seuls `feat` et `fix` sont définis par la spécification. Les autres viennent de la convention Angular et sont devenus un standard de fait (notamment via `@commitlint/config-conventional`).

Une **rupture de compatibilité** se signale de deux façons, cumulables :

```text
feat(api)!: return notes as an object instead of a list

BREAKING CHANGE: GET /api/notes now returns {"items": [...], "count": n}.
Clients must read the items field.
```

Exemples réalistes pour un dépôt DevOps :

```text
fix(helm): set memory limit on relay container
ci: cache pip dependencies in test job
build(docker): switch base image to python slim
feat(terraform)!: rename module input vpc_cidr to network_cidr
```

> [!NOTE]
> Avec le *squash and merge*, c'est le **titre de la PR** qui devient le message de commit sur main. Beaucoup d'équipes valident donc le format du titre de PR plutôt que chaque commit intermédiaire.

## Semantic Versioning

SemVer donne un sens précis à chaque numéro de `MAJEUR.MINEUR.CORRECTIF` :

- **MAJEUR** : changement incompatible de l'API publique ;
- **MINEUR** : ajout de fonctionnalité rétrocompatible ;
- **CORRECTIF** : correction de bug rétrocompatible.

Incrémenter un numéro remet à zéro les suivants : `1.4.2` puis une fonctionnalité donne `1.5.0`, puis une rupture donne `2.0.0`.

Règles moins connues mais importantes :

- `0.y.z` : **développement initial**, tout peut changer à tout moment. Une API stable doit passer en `1.0.0` ;
- **pré-version** après un tiret : `2.0.0-alpha`, `2.0.0-beta.2`, `2.0.0-rc.1`. Elle a une précédence **inférieure** à la version normale ;
- **métadonnées de build** après un `+` : `1.5.0+build.217` ou `1.5.0+sha.5c4b3a2`. Elles sont **ignorées** dans la comparaison ;
- une version publiée est **immuable** : on ne republie jamais un `1.5.0` différent, on publie `1.5.1`.

```text
1.0.0-alpha < 1.0.0-alpha.1 < 1.0.0-beta < 1.0.0-beta.2 < 1.0.0-rc.1 < 1.0.0 < 1.0.1 < 1.1.0
```

> [!IMPORTANT]
> Le préfixe `v` (`v1.5.0`) est une convention de **nom de tag**, pas une partie de la version SemVer. La version est `1.5.0`, le tag Git est `v1.5.0`.

Le lien avec Conventional Commits est direct : depuis le dernier tag, on prend le changement le plus fort. Un `BREAKING CHANGE` donne une majeure, sinon un `feat` donne une mineure, sinon un `fix` donne un correctif. Des outils automatisent ce calcul :

| Outil | Écosystème | Rôle |
|---|---|---|
| release-please | GitHub Action, multi-langages | Ouvre une PR de release avec version et changelog |
| semantic-release | Node.js, plugins | Calcule, tague et publie en CI |
| git-cliff | Binaire Rust | Génère un changelog configurable depuis l'historique |
| commitizen | Python | Assistant de commit, bump de version, changelog |

## Le changelog

Un changelog est écrit **pour des humains** : les utilisateurs veulent savoir ce qui change pour eux, pas lire la liste des commits. Le format Keep a Changelog est le plus répandu :

```markdown
# Changelog

## [Unreleased]

## [1.5.0] - 2026-12-08
### Added
- Endpoint `GET /readyz` qui vérifie la base de données.
### Fixed
- Les connexions à la base sont fermées après un timeout.

## [1.4.2] - 2026-11-20
### Security
- Mise à jour de Flask pour corriger une vulnérabilité.
```

Les rubriques standard sont *Added*, *Changed*, *Deprecated*, *Removed*, *Fixed* et *Security*. Une section *Unreleased* en tête accumule les changements à venir. Générer ce fichier depuis des commits conventionnels fonctionne bien, à condition de relire le résultat.

## Les tags

Un tag est une référence **fixe** vers un commit, dans `refs/tags/`. Il marque les versions publiées.

```bash
# Tag annoté : un objet tag avec auteur, date, message (et signature possible)
git tag -a v1.5.0 -m "v1.5.0 : endpoint /readyz"

# Tag léger : une simple référence, sans métadonnées
git tag v1.5.0-local

# Taguer un commit passé
git tag -a v1.4.2 9f8e7d6 -m "v1.4.2"

git tag --list 'v1.*' --sort=-v:refname     # liste triée par version, la plus récente en tête
git show v1.5.0                              # pour un tag annoté : métadonnées du tag puis commit
git cat-file -t v1.5.0                       # tag (annoté) ou commit (léger)
```

| | Tag annoté | Tag léger |
|---|---|---|
| Nature | Objet `tag` dans la base | Simple référence vers un commit |
| Métadonnées | Auteur, date, message | Aucune |
| Signature | Possible (`-s`) | Impossible |
| Utilisé par `git describe` | Oui | Seulement avec `--tags` |
| Usage | Releases publiques | Marque-pages personnels, temporaires |

Les tags **ne sont pas poussés** par un simple `git push` :

```bash
git push origin v1.5.0              # pousse un tag précis
git push --follow-tags              # pousse les commits et les tags annotés qui pointent dessus
git config --global push.followTags true
git push origin --delete v1.5.0-local   # supprime un tag distant
```

`git describe` donne un identifiant de build lisible, très pratique pour injecter une version dans une image :

```bash
git describe --tags --always --dirty
# v1.5.0-3-g5c4b3a2   => 3 commits après v1.5.0, sur le commit 5c4b3a2
```

> [!CAUTION]
> Ne déplace jamais un tag déjà poussé (`git tag -f`). Les autres clones gardent l'ancienne valeur sans être prévenus, et des pipelines peuvent avoir déjà construit et publié des artefacts à partir de l'ancien commit. Publie une nouvelle version.

## À retenir

- Un message de commit a un sujet court à l'impératif et un corps qui explique le pourquoi.
- Conventional Commits : `type(portée)!: description`, avec `feat` en mineure, `fix` en correctif et `!` ou `BREAKING CHANGE` en majeure.
- SemVer : `MAJEUR.MINEUR.CORRECTIF`, pré-versions avant la version finale, versions publiées immuables.
- Le changelog s'adresse aux humains, Keep a Changelog en donne la structure.
- Releases en tags **annotés**, poussés explicitement, jamais déplacés.
