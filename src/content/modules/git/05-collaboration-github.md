---
title: "Collaborer avec GitHub : remotes, forks et pull requests"
description: "Remotes et branches de suivi, fetch, pull et push sans surprise, contribution par fork, pull requests, revue de code, protection de branches et CODEOWNERS."
track: git
order: 5
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Expliquer la relation entre branche locale, branche de suivi et branche distante"
  - "Synchroniser un dépôt avec fetch, pull et push sans créer de merges parasites"
  - "Contribuer à un projet tiers par fork et pull request"
  - "Mener et recevoir une revue de code efficace"
  - "Protéger main avec des règles de branche et un fichier CODEOWNERS"
prerequisites:
  - git/03-branches-merge-rebase
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Parcours Forges logicielles"
    url: "https://www.stephane-robert.info/docs/services/forge/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git — Travailler avec des dépôts distants"
    url: "https://git-scm.com/book/fr/v2/Les-bases-de-Git-Travailler-avec-des-d%C3%A9p%C3%B4ts-distants"
  - title: "GitHub Docs — About code owners"
    url: "https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners"
  - title: "GitHub Docs — About protected branches"
    url: "https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches"
videos:
  - title: "Fork et pull request sur GitHub (recherche)"
    url: "https://www.youtube.com/results?search_query=github+fork+pull+request+tutoriel+fran%C3%A7ais"
    lang: fr
  - title: "GitHub pull request workflow (search)"
    url: "https://www.youtube.com/results?search_query=github+pull+request+workflow+code+review"
    lang: en
quiz:
  - q: "Que fait git fetch origin ?"
    options: ["Il fusionne origin/main dans main", "Il télécharge les nouveaux objets et met à jour les branches de suivi origin/*, sans toucher tes branches locales", "Il pousse tes commits", "Il écrase tes fichiers locaux"]
    answer: 1
    explain: "fetch est sans risque : il ne modifie que refs/remotes/origin/*. C'est pull qui enchaîne fetch puis merge ou rebase."
  - q: "Dans un fork, à quoi sert le remote upstream ?"
    options: ["À pousser tes branches", "À récupérer les nouveautés du dépôt d'origine pour garder ton fork à jour", "À stocker les secrets", "À rien, c'est une convention obsolète"]
    answer: 1
    explain: "origin pointe vers ton fork (où tu pousses), upstream vers le projet original (que tu lis). Tu rebases tes branches sur upstream/main."
  - q: "Dans .github/CODEOWNERS, deux lignes correspondent au fichier infra/main.tf. Laquelle s'applique ?"
    options: ["La première", "La dernière qui correspond", "Les deux sont fusionnées", "Aucune, il faut un chemin exact"]
    answer: 1
    explain: "Pour CODEOWNERS, c'est la dernière règle correspondante qui l'emporte. On met donc les règles générales en haut et les plus spécifiques en bas."
  - q: "Pourquoi exiger des status checks dans la protection de main ?"
    options: ["Pour ralentir les merges", "Pour qu'aucune PR ne soit fusionnée tant que la CI (tests, lint) n'est pas verte", "Pour signer les commits", "Pour interdire les forks"]
    answer: 1
    explain: "La revue humaine vérifie l'intention, la CI vérifie que rien n'est cassé. Rendre la CI obligatoire empêche de fusionner sur un test rouge."
---

## Le problème de départ

Ton dépôt local est complet, mais tes collègues ne le voient pas. Il faut un point d'échange commun, et surtout des règles : qui peut modifier `main`, comment on propose un changement, qui le relit, ce qui doit passer avant la fusion. Git fournit la mécanique (remotes, fetch, push). La forge (GitHub, GitLab, Forgejo) ajoute le processus : pull requests, revues, protections.

## Remotes et branches de suivi

Un **remote** est un nom court pour l'URL d'un autre dépôt. `git clone` en crée un, appelé `origin` par convention.

```bash
git remote -v                                  # liste les remotes et leurs URL
git remote add upstream https://github.com/org/projet.git
git remote set-url origin git@github.com:moi/projet.git   # passer de HTTPS à SSH
git remote show origin                         # branches distantes, suivi, état
```

Trois niveaux de branches coexistent, et les confondre est la source de la plupart des surprises :

| Niveau | Exemple | Mis à jour par |
|---|---|---|
| Branche locale | `main` | Tes commits, merge, rebase |
| Branche de suivi distante | `origin/main` (dans `refs/remotes/`) | `git fetch` uniquement |
| Branche sur le serveur | `main` sur GitHub | `git push` (le tien ou celui des autres) |

`origin/main` est une **photo** de la branche du serveur au moment de ton dernier `fetch`. Elle peut être en retard. `git status` qui annonce « Your branch is up to date with 'origin/main' » veut seulement dire « à jour par rapport à la dernière photo ».

```bash
git branch -vv                  # quelle branche locale suit quelle branche distante, et l'écart
git fetch --all --prune         # met à jour toutes les photos et supprime celles des branches effacées
git log --oneline main..origin/main   # ce que les autres ont poussé et que tu n'as pas
git log --oneline origin/main..main   # ce que tu as et que tu n'as pas encore poussé
```

## fetch, pull, push

- `git fetch` télécharge et met à jour `origin/*`. **Toujours sûr**, à faire souvent.
- `git pull` = `git fetch` + intégration de la branche suivie dans ta branche courante (merge par défaut, rebase si configuré).
- `git push` envoie tes commits et demande au serveur d'avancer sa branche. Le serveur **refuse** si ce n'est pas un fast-forward : quelqu'un a poussé entre-temps.

Configuration recommandée :

```bash
git config --global pull.rebase true            # rejoue tes commits locaux au lieu de créer un merge
git config --global fetch.prune true            # nettoie les branches distantes supprimées
git config --global push.autoSetupRemote true   # premier push d'une branche sans -u
git config --global rebase.autoStash true       # met de côté tes modifications pendant le rebase
```

Premier push d'une branche, avec suivi :

```bash
git switch -c feat/readyz
git push -u origin feat/readyz     # -u enregistre origin/feat/readyz comme branche suivie
```

Quand le push est refusé :

```text
 ! [rejected]        main -> main (fetch first)
error: failed to push some refs to 'github.com:moi/projet.git'
```

Ne force pas. Récupère et intègre, puis repousse :

```bash
git pull --rebase
git push
```

> [!CAUTION]
> `git push --force` écrase la branche distante, travail des autres compris. Sur ta propre branche de PR après un rebase, utilise `git push --force-with-lease` : il refuse si la branche distante a bougé depuis ton dernier fetch.

## Contribuer par fork

Sur un projet où tu n'as pas les droits d'écriture (open source, autre équipe), tu travailles dans une **copie serveur** du dépôt, le fork :

```text
 github.com/org/projet  (upstream)  ──fork──▶  github.com/moi/projet  (origin)
          ▲                                           │
          └────────── pull request ◀────── push ──────┘
                                                      ▲
                                    ton clone local ──┘
```

```bash
gh repo fork org/projet --clone        # avec la CLI GitHub : fork + clone + remote upstream
# ou à la main :
git clone git@github.com:moi/projet.git && cd projet
git remote add upstream https://github.com/org/projet.git

# Avant chaque nouvelle contribution : repartir d'un upstream à jour
git fetch upstream
git switch -c fix/typo-readme upstream/main
# ... commits ...
git push -u origin fix/typo-readme
gh pr create --repo org/projet --fill
```

Pour mettre à jour une branche de PR qui a pris du retard :

```bash
git fetch upstream
git rebase upstream/main
git push --force-with-lease
```

> [!TIP]
> Ne travaille jamais sur la branche `main` de ton fork. Garde-la comme miroir d'upstream (`gh repo sync` ou le bouton *Sync fork*) et crée une branche par contribution.

## La pull request

Une pull request (merge request chez GitLab) est une **demande d'intégration** d'une branche dans une autre, accompagnée d'une discussion, d'une revue et des résultats de CI. Une bonne PR :

- **est petite** : quelques centaines de lignes au maximum. Au-delà, la qualité de la revue s'effondre ;
- **fait une seule chose**, annoncée dans le titre (souvent au format Conventional Commits : `feat: add /readyz endpoint`) ;
- **explique le pourquoi** dans la description : contexte, choix faits, comment tester, lien vers le ticket ;
- **arrive verte** : tests et lint passent avant de demander une revue.

```bash
gh pr create --title "feat: add /readyz endpoint" --body-file .github/pr-readyz.md
gh pr list
gh pr checkout 42          # récupérer la branche d'une PR pour la tester en local
gh pr view 42 --web
```

Un modèle de description, `.github/pull_request_template.md`, pré-remplit chaque PR :

```markdown
## Pourquoi
<!-- Le problème résolu, le ticket lié -->

## Quoi
<!-- Les changements principaux -->

## Comment tester
<!-- Commandes, captures, cas limites -->
```

## La revue de code

La revue sert à partager la connaissance et à attraper ce que les outils ne voient pas (conception, lisibilité, cas oubliés), **pas** à corriger l'indentation : ça, c'est le travail du linter.

Côté relecteur :

- commente le code, jamais la personne : « cette fonction ignore l'erreur de connexion » plutôt que « tu as oublié » ;
- distingue l'obligatoire du facultatif avec des préfixes clairs : `bloquant:`, `suggestion:`, `question:`, `nit:` (détail sans importance) ;
- propose une solution concrète, au besoin avec la fonction *suggestion* de GitHub, que l'auteur applique en un clic ;
- réponds vite : une PR qui attend deux jours coûte plus cher qu'une revue imparfaite.

Côté auteur :

- relis ta propre PR dans l'interface avant de demander une revue ;
- réponds à chaque commentaire, même par « corrigé dans abc1234 » ;
- ne prends pas les remarques personnellement, et défends tes choix par des arguments.

## Protéger main

Par défaut, n'importe quel collaborateur peut pousser directement sur `main`. Les **règles de protection** (branch protection rules, ou les *rulesets* plus récents de GitHub, dans *Settings → Rules*) imposent le processus :

| Règle | Effet |
|---|---|
| Require a pull request before merging | Plus de push direct sur main |
| Required approvals (1 ou 2) | Au moins N relecteurs ont approuvé |
| Dismiss stale approvals | Un nouveau push annule les approbations existantes |
| Require status checks to pass | La CI doit être verte (et la branche à jour si coché) |
| Require conversation resolution | Tous les fils de discussion sont résolus |
| Require signed commits | Seuls les commits signés et vérifiés sont acceptés |
| Require linear history | Interdit les commits de merge (squash ou rebase uniquement) |
| Block force pushes / deletions | Personne ne réécrit ni ne supprime main |

> [!IMPORTANT]
> Active aussi ces règles pour les administrateurs, ou au moins ne les contourne jamais par confort. Une protection qui saute « juste cette fois » finit par sauter tout le temps.

## CODEOWNERS : qui doit relire quoi

Le fichier `CODEOWNERS` (à la racine, dans `.github/` ou dans `docs/`) désigne automatiquement les relecteurs selon les chemins modifiés. Combiné à l'option *Require review from Code Owners*, il rend leur approbation obligatoire.

```text
# .github/CODEOWNERS
# Règle par défaut : l'équipe plateforme relit tout
*                       @mon-org/plateforme

# Le code applicatif
/relay/                 @mon-org/backend

# L'infrastructure : relecture obligatoire par les ops
/infra/                 @mon-org/ops
*.tf                    @mon-org/ops

# Les workflows CI sont sensibles (secrets, déploiements)
/.github/workflows/     @mon-org/ops @mon-org/securite
```

La syntaxe ressemble à celle de `.gitignore`, avec une différence capitale : **la dernière règle qui correspond l'emporte**. Les règles générales vont donc en haut. Les propriétaires doivent avoir un accès en écriture au dépôt, sinon GitHub signale la ligne comme invalide dans l'interface.

> [!TIP]
> Protéger `.github/workflows/` via CODEOWNERS est une mesure de sécurité de base : un workflow modifié peut exfiltrer des secrets ou pousser une image en production.

## À retenir

- `origin/main` est une photo locale du serveur, rafraîchie uniquement par `git fetch`.
- `pull` = `fetch` + intégration ; configure `pull.rebase true` et ne force jamais sans `--force-with-lease`.
- Fork : `origin` pour pousser, `upstream` pour te mettre à jour, une branche par contribution.
- Une bonne PR est petite, explique le pourquoi et arrive avec une CI verte ; une bonne revue cible la conception.
- Protège `main` (PR, approbations, CI obligatoire, pas de force push) et route les revues avec CODEOWNERS.
