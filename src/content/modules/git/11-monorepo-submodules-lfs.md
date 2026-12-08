---
title: "Monorepo, submodules, subtree, sparse-checkout et Git LFS"
description: "Organiser plusieurs projets dans un ou plusieurs dépôts, intégrer du code externe sans douleur, travailler sur une partie d'un grand dépôt et versionner des fichiers volumineux avec Git LFS."
track: git
order: 11
kind: lesson
level: expert
duration: 45
objectives:
  - "Argumenter un choix entre monorepo et polyrepo selon l'équipe et l'outillage"
  - "Ajouter, cloner et mettre à jour un submodule en évitant ses pièges"
  - "Comparer submodule et subtree pour intégrer un dépôt externe"
  - "Réduire le coût d'un grand dépôt avec partial clone, shallow clone et sparse-checkout"
  - "Versionner des binaires volumineux avec Git LFS"
prerequisites:
  - git/08-reecrire-historique
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git — Sous-modules"
    url: "https://git-scm.com/book/fr/v2/Utilitaires-Git-Sous-modules"
  - title: "Documentation git-sparse-checkout"
    url: "https://git-scm.com/docs/git-sparse-checkout"
  - title: "Git LFS"
    url: "https://git-lfs.com/"
videos:
  - title: "Git submodules explained (search)"
    url: "https://www.youtube.com/results?search_query=git+submodules+explained"
    lang: en
  - title: "Monorepo vs polyrepo (recherche)"
    url: "https://www.youtube.com/results?search_query=monorepo+vs+polyrepo"
    lang: en
quiz:
  - q: "Que stocke le dépôt parent pour un submodule ?"
    options: ["Une copie complète du dépôt enfant", "Une entrée de type commit (gitlink) avec l'empreinte exacte du commit enfant, plus l'URL dans .gitmodules", "Uniquement l'URL", "Une branche du dépôt enfant"]
    answer: 1
    explain: "Le parent épingle un commit précis (mode 160000 dans le tree). C'est pour ça qu'un submodule est en HEAD détachée après un update."
  - q: "Tu clones un dépôt avec submodules et les dossiers sont vides. Que faire ?"
    options: ["Recloner avec --depth 1", "git submodule update --init --recursive", "git pull --all", "git lfs pull"]
    answer: 1
    explain: "Un clone simple ne récupère pas les submodules. --init les enregistre dans la config locale et update les extrait au commit épinglé. git clone --recurse-submodules fait tout d'un coup."
  - q: "Quelle combinaison réduit le plus le téléchargement initial en CI tout en gardant le dernier commit complet ?"
    options: ["git clone --mirror", "git clone --depth 1", "git clone --recurse-submodules", "git clone --bare"]
    answer: 1
    explain: "Un shallow clone de profondeur 1 ne récupère qu'un commit. C'est le comportement par défaut d'actions/checkout. Attention : git describe et l'historique ne fonctionnent plus."
  - q: "Pourquoi git lfs migrate import est-il une opération délicate ?"
    options: ["Il supprime les fichiers", "Il réécrit l'historique : toutes les empreintes changent et chaque clone doit être refait ou réaligné", "Il est payant", "Il ne fonctionne que sur main"]
    answer: 1
    explain: "Convertir des fichiers déjà commités en pointeurs LFS revient à réécrire chaque commit qui les contient. Il faut coordonner l'équipe et pousser en force."
---

## Le problème de départ

Ton organisation a une API, un frontend, des modules Terraform, des charts Helm et une bibliothèque partagée. Faut-il un dépôt par composant ou un seul pour tout ? Comment réutiliser la bibliothèque dans plusieurs dépôts ? Et que faire quand le dépôt pèse 8 Go à cause de fichiers de modèles ou d'images ? Ces questions d'organisation ont un impact direct sur la CI, les droits et la vitesse de l'équipe.

## Monorepo ou polyrepo

| Critère | Monorepo (un dépôt, plusieurs projets) | Polyrepo (un dépôt par projet) |
|---|---|---|
| Changement transverse | Un seul commit atomique, une seule PR | Plusieurs PR coordonnées, versions à aligner |
| Réutilisation de code | Import direct | Publication de paquets versionnés |
| Visibilité | Tout le monde voit tout | Droits fins par dépôt |
| CI | Doit détecter ce qui a changé, sinon tout se reconstruit | Simple, un pipeline par dépôt |
| Taille et performance Git | Grossit vite, demande de l'outillage | Dépôts légers |
| Propriété | CODEOWNERS par dossier | Propriété par dépôt |
| Outillage typique | Bazel, Nx, Turborepo, Pants, filtres de chemins en CI | Gestionnaire de paquets, Renovate |

Il n'y a pas de bonne réponse universelle. Google ou Meta vivent en monorepo géant avec un outillage maison ; beaucoup d'organisations fonctionnent très bien en polyrepo. Pour une petite équipe DevOps, un compromis fréquent : **un dépôt par application** (code, Dockerfile, chart) et **un dépôt d'infrastructure** (Terraform, Ansible) ou de **configuration GitOps**.

En monorepo, la CI doit ne construire que ce qui a changé. Avec GitHub Actions, les filtres de chemins suffisent pour commencer :

```yaml
on:
  pull_request:
    paths:
      - "services/relay/**"
      - "libs/common/**"
```

## Les submodules

Un submodule insère un **autre dépôt Git** dans un sous-dossier, épinglé sur un commit précis.

```bash
git submodule add https://github.com/org/terraform-modules.git modules/shared
cat .gitmodules
git commit -m "build: add shared terraform modules as submodule"
```

```text
[submodule "modules/shared"]
	path = modules/shared
	url = https://github.com/org/terraform-modules.git
```

Dans le tree du parent, `modules/shared` n'est ni un blob ni un tree, mais une entrée spéciale (*gitlink*, mode `160000`) qui contient **l'empreinte d'un commit** du dépôt enfant :

```bash
git ls-tree HEAD modules/
# 160000 commit 3f2a1c0e...    modules/shared
```

Les opérations courantes :

```bash
git clone --recurse-submodules git@github.com:org/infra.git     # cloner avec les submodules
git submodule update --init --recursive                         # rattraper un clone fait sans
git submodule update --remote modules/shared                    # avancer vers la pointe de la branche suivie
git add modules/shared && git commit -m "build: bump shared modules"   # enregistrer le nouvel épinglage
git submodule status                                            # commit épinglé de chaque submodule
git config --global submodule.recurse true                      # pull, switch, etc. suivent les submodules
```

Les pièges qui font la mauvaise réputation des submodules :

- après un `update`, le submodule est en **HEAD détachée** : un commit fait dedans sans créer de branche est facile à perdre ;
- modifier le submodule sans committer le **nouvel épinglage** dans le parent : les autres ne verront jamais ta mise à jour ;
- pousser le parent avant le submodule : le parent référence un commit introuvable pour les autres (`git push --recurse-submodules=check` l'empêche) ;
- oublier `--recurse-submodules` en CI (avec `actions/checkout`, option `submodules: true`).

> [!TIP]
> Avant d'ajouter un submodule, demande-toi si un **paquet versionné** (module Terraform par tag Git, paquet Python, chart Helm dans un registre) ne ferait pas mieux l'affaire. Pour Terraform, `source = "git::https://github.com/org/modules.git//vpc?ref=v1.4.0"` évite totalement le submodule.

## Le subtree

`git subtree` (fourni dans la plupart des distributions de Git) **copie** le contenu d'un autre dépôt dans un sous-dossier, en l'intégrant à l'historique du parent :

```bash
git subtree add --prefix=vendor/policies https://github.com/org/policies.git main --squash
git subtree pull --prefix=vendor/policies https://github.com/org/policies.git main --squash
git subtree push --prefix=vendor/policies https://github.com/org/policies.git feat/from-infra
```

| | Submodule | Subtree |
|---|---|---|
| Contenu dans le parent | Une référence de commit | Les fichiers eux-mêmes |
| Clone | Étape supplémentaire | Rien de spécial |
| Mise à jour | `update --remote` + commit de l'épinglage | `subtree pull` |
| Contribuer en retour | Naturel (c'est un vrai dépôt) | `subtree push`, plus laborieux |
| Pour les utilisateurs du dépôt | Doivent connaître les submodules | Transparent |

En pratique : subtree pour **vendoriser** du code qu'on modifie rarement, submodule quand on veut **un lien explicite** vers une version précise d'un projet vivant.

## Travailler sur une partie d'un grand dépôt

Trois mécanismes complémentaires réduisent ce que tu télécharges et ce que tu extrais.

**Shallow clone** : seulement les N derniers commits. C'est le défaut de `actions/checkout` (profondeur 1).

```bash
git clone --depth 1 https://github.com/org/gros-depot.git
git fetch --unshallow             # récupérer tout l'historique plus tard
```

> [!WARNING]
> En shallow clone, `git describe`, `git log` complet, `git blame` ou le calcul de version par Conventional Commits échouent ou mentent. En CI, utilise `fetch-depth: 0` pour les jobs de release.

**Partial clone** : tout l'historique des commits et des trees, mais les **blobs** sont téléchargés à la demande.

```bash
git clone --filter=blob:none https://github.com/org/gros-depot.git
```

**Sparse-checkout** : n'extraire qu'une partie des dossiers dans le répertoire de travail. Combiné au partial clone, seuls les blobs de ces dossiers sont téléchargés :

```bash
git clone --filter=blob:none --sparse https://github.com/org/gros-depot.git
cd gros-depot
git sparse-checkout set services/relay libs/common     # mode « cône » : des dossiers entiers
git sparse-checkout list
git sparse-checkout add charts/relay
git sparse-checkout disable                            # revenir au dépôt complet
```

Tu utiliseras exactement cette technique dans la piste Dev pour récupérer uniquement l'application de référence `workspace/relay` du dépôt MechOps.

Pour les très grands dépôts, Git propose aussi de la maintenance en tâche de fond et un moniteur de fichiers :

```bash
git maintenance start                 # commit-graph, prefetch, repack planifiés
git config core.fsmonitor true        # git status rapide sur des centaines de milliers de fichiers
git config core.untrackedCache true
```

`scalar`, livré avec Git, active d'un coup ces réglages recommandés (`scalar register` dans un dépôt existant).

## Git LFS : les fichiers volumineux

Git conserve **chaque version** de chaque fichier. Un binaire de 200 Mo modifié dix fois, c'est 2 Go dans l'historique de tous les clones, pour toujours. **Git LFS** (*Large File Storage*) remplace ces fichiers dans Git par de petits **pointeurs texte** et stocke le contenu réel sur un serveur LFS (GitHub, GitLab et la plupart des forges en fournissent un).

```bash
git lfs install                         # une fois par machine : installe les filtres
git lfs track "*.onnx" "datasets/**"    # écrit les règles dans .gitattributes
cat .gitattributes
# *.onnx filter=lfs diff=lfs merge=lfs -text
git add .gitattributes model.onnx
git commit -m "build: track models with git lfs"
git lfs ls-files                        # fichiers gérés par LFS
git show HEAD:model.onnx                # le pointeur : version, oid sha256, size
```

```text
version https://git-lfs.github.com/spec/v1
oid sha256:4d7a2146...
size 184320512
```

À savoir :

- `.gitattributes` doit être commité **avant ou avec** les fichiers concernés ;
- les forges appliquent des **quotas** de stockage et de bande passante LFS, gratuits jusqu'à un certain volume : vérifie ceux de ton offre ;
- en CI, `actions/checkout` ne télécharge le contenu LFS qu'avec `lfs: true` ;
- `GIT_LFS_SKIP_SMUDGE=1 git clone ...` clone sans télécharger les gros fichiers.

Si des binaires sont **déjà** dans l'historique, `git lfs migrate import --include="*.onnx" --everything` les convertit, mais en **réécrivant tout l'historique** : nouvelles empreintes, push en force, et chaque collaborateur doit recloner.

> [!CAUTION]
> Git LFS n'est pas un outil de gestion d'artefacts. Les binaires **produits** par ton build (images, paquets, archives) vont dans un registre ou un dépôt d'artefacts (registre OCI, Nexus, Artifactory), pas dans Git. LFS sert aux fichiers **sources** volumineux : modèles, jeux de données de test, médias.

## À retenir

- Monorepo et polyrepo sont deux compromis : changements atomiques et réutilisation d'un côté, isolation et simplicité de CI de l'autre.
- Un submodule épingle un commit d'un autre dépôt ; pense `--recurse-submodules` et commit de l'épinglage.
- Subtree copie le code dans le parent : plus simple pour les utilisateurs, moins pratique pour contribuer en retour.
- Shallow clone, partial clone et sparse-checkout rendent les grands dépôts utilisables, en CI comme en local.
- Git LFS remplace les gros fichiers par des pointeurs ; migrer l'existant réécrit l'historique, et les artefacts de build n'ont rien à faire dans Git.
