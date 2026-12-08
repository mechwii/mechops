---
title: "Branches, merge et rebase"
description: "Les branches comme simples pointeurs, la fusion fast-forward ou avec commit de merge, le rebase qui rejoue les commits, et la règle d'or pour choisir sans casser l'historique des autres."
track: git
order: 3
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Créer, lister, renommer et supprimer des branches"
  - "Prédire si une fusion sera fast-forward ou produira un commit de merge"
  - "Expliquer ce que fait un rebase et pourquoi il change les empreintes"
  - "Choisir entre merge, rebase et squash selon le contexte et la règle d'or"
prerequisites:
  - git/02-lab-premiers-commits
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git — Les branches en bref"
    url: "https://git-scm.com/book/fr/v2/Les-branches-avec-Git-Les-branches-en-bref"
  - title: "Pro Git — Rebaser (Rebasing)"
    url: "https://git-scm.com/book/fr/v2/Les-branches-avec-Git-Rebaser-Rebasing"
videos:
  - title: "Git merge vs rebase (recherche)"
    url: "https://www.youtube.com/results?search_query=git+merge+vs+rebase+fran%C3%A7ais"
    lang: fr
  - title: "Git merge vs rebase explained (search)"
    url: "https://www.youtube.com/results?search_query=git+merge+vs+rebase+explained"
    lang: en
quiz:
  - q: "main n'a reçu aucun commit depuis la création de feature. Que fait git merge feature depuis main ?"
    options: ["Un commit de merge à deux parents", "Un fast-forward : main avance simplement jusqu'au dernier commit de feature", "Un rebase automatique", "Une erreur, il faut --force"]
    answer: 1
    explain: "Si main est un ancêtre direct de feature, il n'y a rien à fusionner : Git déplace le pointeur. Utilise --no-ff si tu veux quand même un commit de merge."
  - q: "Après git rebase main sur ta branche feature, les commits de feature..."
    options: ["Gardent leurs empreintes", "Sont de nouveaux commits avec de nouvelles empreintes, les anciens restent dans le reflog", "Sont fusionnés en un seul commit", "Sont supprimés de main"]
    answer: 1
    explain: "Le rebase rejoue chaque commit sur une nouvelle base. Le parent change, donc l'empreinte change. Les originaux restent accessibles via le reflog pendant un temps."
  - q: "Quelle situation viole la règle d'or du rebase ?"
    options: ["Rebaser ta branche locale jamais poussée sur main", "Rebaser la branche main partagée et la pousser en force", "Faire git pull --rebase sur ta propre branche", "Réordonner tes commits locaux avant une PR"]
    answer: 1
    explain: "On ne réécrit pas des commits sur lesquels d'autres ont basé leur travail. main est partagée : la réécrire oblige tout le monde à réparer son clone."
  - q: "Que donne git merge-base main feature ?"
    options: ["Le dernier commit de main", "Le plus récent ancêtre commun des deux branches, base de la fusion à trois voies", "Le premier commit du dépôt", "Le nombre de commits d'écart"]
    answer: 1
    explain: "La fusion à trois voies compare la base commune, la pointe de main et la pointe de feature. merge-base trouve cette base."
---

## Le problème de départ

Tu développes une fonctionnalité qui prendra deux jours. Pendant ce temps, un collègue doit corriger un bug urgent en production. Si vous travaillez tous les deux directement sur la même ligne d'historique, ton travail à moitié fini part en production avec son correctif. Les **branches** isolent les lignes de travail, et la **fusion** les réunit au bon moment.

## Une branche n'est qu'un pointeur

Tu l'as vu dans le modèle : une branche est un fichier qui contient l'empreinte d'un commit. Créer une branche ne copie rien.

```bash
git switch -c feature/healthz     # crée la branche et bascule dessus
git branch                        # liste les branches locales, * = courante
git branch -vv                    # + dernier commit et branche suivie
git branch -m feature/health      # renomme la branche courante
git switch main                   # revient sur main
git branch -d feature/health      # supprime (refuse si non fusionnée)
git branch -D feature/health      # supprime même si non fusionnée
```

```text
          main
           │
A ◀── B ◀── C
            ▲
            │
     feature/healthz ◀── HEAD
```

Au commit suivant sur `feature/healthz`, seul ce pointeur avance. `main` reste sur C.

> [!NOTE]
> `git switch` et `git restore` ont remplacé les deux usages de l'ancien `git checkout` (changer de branche et restaurer des fichiers). `checkout` fonctionne toujours, mais les nouvelles commandes évitent des erreurs coûteuses.

## La fusion fast-forward

Situation : `feature` a avancé de deux commits, `main` n'a pas bougé.

```text
A ◀── B ◀── C                (main)
             ╲
              D ◀── E        (feature)
```

`main` est un ancêtre direct de `feature`. Fusionner revient simplement à **avancer le pointeur** :

```bash
git switch main
git merge feature
# Updating 3f2a1c0..9b8e7d6
# Fast-forward
```

```text
A ◀── B ◀── C ◀── D ◀── E    (main, feature)
```

Aucun nouveau commit, historique parfaitement linéaire. Inconvénient : on ne voit plus qu'une fonctionnalité a existé en tant que branche. Deux options pour contrôler ce comportement :

```bash
git merge --no-ff feature    # force un commit de merge même si un fast-forward est possible
git merge --ff-only feature  # refuse de fusionner si ce n'est pas un fast-forward
```

> [!TIP]
> `git config --global pull.ff only` est une protection simple : un `git pull` qui ne peut pas avancer en fast-forward s'arrête au lieu de créer silencieusement un commit de merge. Tu choisis alors consciemment entre merge et rebase.

## La fusion à trois voies et le commit de merge

Situation : les deux branches ont avancé.

```text
A ◀── B ◀── C ◀── F          (main)
             ╲
              D ◀── E        (feature)
```

Impossible d'avancer un pointeur. Git fait une **fusion à trois voies** entre :

1. la **base** commune, le plus récent ancêtre partagé (`git merge-base main feature` donne C) ;
2. la pointe de `main` (F, côté *ours*) ;
3. la pointe de `feature` (E, côté *theirs*).

Pour chaque zone de chaque fichier : si un seul côté l'a modifiée par rapport à la base, Git prend cette modification. Si les deux l'ont modifiée différemment, c'est un **conflit** (traité dans le lab suivant). Le résultat est un **commit de merge à deux parents** :

```text
A ◀── B ◀── C ◀── F ◀── M    (main)
             ╲         ╱
              D ◀── E        (feature)
```

```bash
git log --oneline --graph       # montre la bifurcation et la jonction
git show M --format='%P'        # affiche les deux parents
git log --first-parent main     # ne suit que la ligne principale : un commit par fonctionnalité
```

Le commit de merge est **véridique** : il raconte ce qui s'est réellement passé, en parallèle. Avec beaucoup de branches courtes, l'historique peut toutefois devenir un enchevêtrement difficile à lire.

## Le rebase : rejouer ses commits ailleurs

Le rebase répond à une autre question : « et si j'avais commencé mon travail à partir de la pointe actuelle de main ? ».

```bash
git switch feature
git rebase main
```

Git calcule les commits de `feature` absents de `main` (D et E), met `feature` de côté, se place sur F, puis **rejoue** chaque commit un par un, comme un `cherry-pick` :

```text
A ◀── B ◀── C ◀── F                (main)
                   ╲
                    D' ◀── E'      (feature)
```

D' et E' ont le même contenu de modification que D et E, mais un **parent différent**, donc de **nouvelles empreintes**. D et E existent toujours dans la base d'objets, accessibles via `git reflog`, jusqu'au nettoyage automatique.

Ensuite, la fusion dans `main` est un fast-forward : l'historique est linéaire, comme si tout avait été fait à la suite.

```bash
git switch main
git merge --ff-only feature
```

> [!NOTE]
> Pendant un rebase, chaque commit rejoué peut produire un conflit. Tu le résous, tu fais `git add`, puis `git rebase --continue`. `git rebase --abort` remet tout dans l'état initial. Le lab suivant te fait pratiquer les deux.

Le rebase sert aussi à garder une branche à jour sans polluer son historique de merges « Merge branch 'main' into feature » :

```bash
git pull --rebase                    # fetch, puis rebase de tes commits locaux sur la branche distante
git config --global pull.rebase true # en faire le comportement par défaut
```

## La règle d'or

> [!IMPORTANT]
> **Ne rebase jamais des commits que d'autres ont déjà récupérés.** Rebaser crée de nouveaux commits. Si un collègue a construit son travail sur les anciens, son historique et le tien divergent, et il devra réparer son clone à la main.

Concrètement :

| Situation | Rebase ? |
|---|---|
| Ta branche locale, jamais poussée | Oui, librement |
| Ta branche poussée, sur laquelle toi seul travailles (PR en cours) | Oui, avec `git push --force-with-lease` |
| Une branche partagée par plusieurs personnes | Non, sauf accord explicite de l'équipe |
| `main`, `develop`, une branche de release | Jamais |

`--force-with-lease` refuse d'écraser la branche distante si quelqu'un y a poussé depuis ton dernier `fetch`. C'est le seul « push en force » acceptable. On y revient dans la leçon sur la réécriture d'historique.

## Merge, rebase ou squash : quand utiliser quoi

Sur GitHub et GitLab, le bouton de fusion d'une PR propose trois stratégies, qui correspondent aux mécanismes vus plus haut :

| Stratégie | Résultat sur main | Pour | Contre |
|---|---|---|---|
| **Merge commit** | Commits de la branche + un commit de merge | Historique fidèle, revert d'une fonctionnalité en un `git revert -m 1` | Graphe chargé, commits « wip » visibles |
| **Squash and merge** | Un seul commit par PR | main très lisible, un commit = une PR | Perte du détail des commits, la branche source n'est plus « fusionnée » au sens de Git |
| **Rebase and merge** | Les commits de la branche rejoués, sans merge | Linéaire et détaillé | Exige des commits individuellement propres |

Règles pratiques qui fonctionnent dans la plupart des équipes :

- **en local**, rebase pour te mettre à jour et nettoyer tes commits avant la revue ;
- **à l'intégration**, choisis une stratégie pour tout le dépôt et applique-la partout (souvent *squash* pour les petites PR, *merge commit* pour les grosses branches structurées) ;
- **une branche vit peu de temps** : plus elle diverge longtemps, plus la fusion fait mal, quelle que soit la méthode.

> [!WARNING]
> Après un *squash and merge*, ne continue pas à travailler sur la même branche : Git ne sait pas que ses commits sont déjà dans main, et la PR suivante montrera de faux conflits. Crée une nouvelle branche depuis main à jour.

## Commandes de diagnostic

```bash
git log --oneline --graph --all          # vue d'ensemble
git log main..feature                    # commits de feature absents de main
git log feature..main                    # commits de main absents de feature
git branch --merged main                 # branches entièrement fusionnées (supprimables)
git branch --no-merged main              # branches avec du travail non intégré
git diff main...feature                  # ce que feature a changé depuis la base commune
```

La syntaxe à deux points (`A..B`) liste les commits accessibles depuis B mais pas depuis A. Dans `git diff`, la syntaxe à trois points compare la base commune à B, ce qui correspond exactement à ce qu'une PR affiche.

## À retenir

- Une branche est un pointeur : la créer est gratuit, la supprimer ne détruit aucun commit immédiatement.
- Fast-forward quand main n'a pas divergé, sinon fusion à trois voies et commit de merge à deux parents.
- Le rebase rejoue tes commits sur une nouvelle base : historique linéaire, mais nouvelles empreintes.
- Règle d'or : ne réécris jamais des commits déjà partagés ; pour ta propre branche, `--force-with-lease`.
- Choisis une stratégie d'intégration (merge, squash, rebase) pour tout le dépôt et garde les branches courtes.
