---
title: "Réécrire et réparer l'historique"
description: "amend, rebase interactif, fixup automatique, reflog, les trois modes de reset, revert, cherry-pick, bisect et push en force sécurisé : la boîte à outils pour corriger n'importe quelle erreur Git."
track: git
order: 8
kind: lesson
level: avance
duration: 45
objectives:
  - "Nettoyer une série de commits avec amend et rebase interactif avant une revue"
  - "Choisir entre reset soft, mixed et hard en connaissant leurs effets sur les trois zones"
  - "Annuler un commit publié avec revert, y compris un commit de merge"
  - "Retrouver n'importe quel état passé avec le reflog"
  - "Localiser un commit fautif avec git bisect"
prerequisites:
  - git/04-lab-conflits
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git — Réécrire l'historique"
    url: "https://git-scm.com/book/fr/v2/Utilitaires-Git-R%C3%A9%C3%A9crire-l%E2%80%99historique"
  - title: "Pro Git — Reset démystifié"
    url: "https://git-scm.com/book/fr/v2/Utilitaires-Git-Reset-d%C3%A9mystifi%C3%A9"
  - title: "Documentation git-bisect"
    url: "https://git-scm.com/docs/git-bisect"
videos:
  - title: "Git rebase interactif (recherche)"
    url: "https://www.youtube.com/results?search_query=git+rebase+interactif+squash+fixup"
    lang: fr
  - title: "Git reflog and reset explained (search)"
    url: "https://www.youtube.com/results?search_query=git+reflog+reset+soft+mixed+hard+explained"
    lang: en
quiz:
  - q: "Tu veux fusionner tes trois derniers commits en un seul, en gardant tous les changements indexés. Quelle commande ?"
    options: ["git reset --hard HEAD~3", "git reset --soft HEAD~3 puis git commit", "git revert HEAD~3", "git checkout HEAD~3"]
    answer: 1
    explain: "--soft ne déplace que la branche : l'index et le répertoire de travail gardent tout. Un nouveau commit regroupe alors les trois."
  - q: "Un commit défectueux est déjà sur main, poussé et récupéré par l'équipe. Comment l'annuler ?"
    options: ["git reset --hard HEAD~1 puis git push --force", "git revert <empreinte>, qui crée un commit inverse", "git commit --amend", "git rebase -i et drop"]
    answer: 1
    explain: "Sur une branche partagée, on n'efface pas : on ajoute un commit qui annule. L'historique reste cohérent pour tout le monde."
  - q: "Dans un git rebase -i, quelle est la différence entre squash et fixup ?"
    options: ["Aucune", "fixup fusionne le commit dans le précédent en jetant son message, squash permet de combiner les messages", "squash supprime le commit", "fixup crée une branche"]
    answer: 1
    explain: "Les deux fusionnent le commit dans celui du dessus. squash ouvre l'éditeur pour composer le message, fixup garde uniquement le message du commit cible."
  - q: "Pendant git bisect run, quel code de sortie du script signifie de sauter le commit courant ?"
    options: ["0", "1", "125", "128"]
    answer: 2
    explain: "0 = bon, 1 à 127 sauf 125 = mauvais, 125 = impossible à tester (skip). Au-delà de 127, bisect s'interrompt."
  - q: "Pourquoi préférer git push --force-with-lease à --force ?"
    options: ["Il est plus rapide", "Il refuse d'écraser la branche distante si elle contient des commits que tu n'as pas vus", "Il signe les commits", "Il crée une sauvegarde sur le serveur"]
    answer: 1
    explain: "Le bail (lease) vérifie que la branche distante est toujours à la valeur de ton dernier fetch. Sinon, quelqu'un a poussé et le push est refusé."
---

## Le problème de départ

Tout le monde se trompe avec Git : un message de commit raté, un fichier oublié, cinq commits « wip » avant une revue, un `reset --hard` de trop, une régression arrivée on ne sait quand. La bonne nouvelle : **Git ne perd presque jamais un commit**. La mauvaise : il faut connaître les bons outils, et la règle qui sépare les réparations sûres des réparations dangereuses.

> [!IMPORTANT]
> Rappel de la règle d'or : réécris librement ce qui est **local ou à toi seul** (ta branche de PR). Pour ce qui est **partagé** (main, release), n'efface rien, ajoute un commit correctif avec `git revert`.

## Corriger le dernier commit : amend

```bash
git commit --amend -m "feat: add /readyz endpoint"   # corrige le message
git add tests/test_readyz.py
git commit --amend --no-edit                          # ajoute un fichier oublié, garde le message
git commit --amend --reset-author --no-edit           # corrige l'auteur après un changement de config
```

`--amend` ne modifie pas le commit (impossible, les objets sont immuables) : il en crée un **nouveau** avec le même parent et remplace la branche. Si l'ancien était poussé, il faudra un push en force.

## Nettoyer une série : le rebase interactif

Avant de demander une revue, tu veux transformer ceci :

```text
e5f6a7b fix typo
d4e5f6a wip tests
c3d4e5f add readyz endpoint
b2c3d4e fix lint
a1b2c3d add db ping helper
```

en deux commits propres. Lance le rebase interactif sur les commits propres à ta branche :

```bash
git rebase -i main          # ou git rebase -i HEAD~5
```

Git ouvre une liste, **du plus ancien au plus récent** (l'inverse de `git log`) :

```text
pick a1b2c3d add db ping helper
fixup b2c3d4e fix lint
reword c3d4e5f add readyz endpoint
fixup d4e5f6a wip tests
fixup e5f6a7b fix typo
```

| Commande | Effet |
|---|---|
| `pick` | Garde le commit tel quel |
| `reword` | Garde le contenu, modifie le message |
| `edit` | S'arrête après ce commit pour le modifier (amend, découpage) |
| `squash` | Fusionne dans le commit précédent, combine les messages |
| `fixup` | Fusionne dans le commit précédent, jette ce message |
| `drop` | Supprime le commit |
| `exec` | Lance une commande shell (par exemple les tests) |

Tu peux aussi **réordonner** les lignes. Si un conflit survient, tu le résous comme dans le lab précédent, puis `git rebase --continue`.

Pour **découper** un commit trop gros, marque-le `edit`, puis quand Git s'arrête :

```bash
git reset HEAD~1          # défait le commit, garde les modifications non indexées
git add -p                # compose le premier commit
git commit -m "refactor: extract db helper"
git add -A && git commit -m "feat: add /readyz endpoint"
git rebase --continue
```

### fixup automatique

Le plus efficace est de préparer les corrections dès qu'elles arrivent :

```bash
git commit --fixup=c3d4e5f            # crée un commit « fixup! add readyz endpoint »
git rebase -i --autosquash main       # le place et le marque fixup automatiquement
git config --global rebase.autoSquash true
```

> [!TIP]
> Ajoute `--exec "pytest -q"` à un rebase interactif : Git lance les tests après chaque commit rejoué et s'arrête au premier échec. Chaque commit de ta série reste ainsi fonctionnel, ce qui rend `git bisect` fiable plus tard.

## reset : les trois modes

`git reset <commit>` **déplace la branche courante** vers `<commit>`. Le mode décide de ce qui arrive à l'index et au répertoire de travail :

| Mode | Branche (HEAD) | Index | Répertoire de travail | Usage typique |
|---|---|---|---|---|
| `--soft` | Déplacée | Inchangé | Inchangé | Refaire les derniers commits en un seul |
| `--mixed` (défaut) | Déplacée | Remis à la cible | Inchangé | Défaire des commits et réindexer autrement |
| `--hard` | Déplacée | Remis à la cible | **Remis à la cible** | Tout jeter et revenir à un état connu |

```bash
git reset --soft HEAD~3 && git commit -m "feat: add /readyz endpoint"   # 3 commits deviennent 1
git reset HEAD~1                                                         # défait le dernier commit, garde le travail
git reset --hard origin/main                                             # aligne ta branche sur le serveur
```

> [!CAUTION]
> `reset --hard` détruit les modifications **non commitées** du répertoire de travail, sans retour possible. Les commits, eux, restent récupérables via le reflog. Avant un `--hard`, fais un `git status` ou un `git stash`.

## reflog : le filet de sécurité

Chaque fois qu'une référence bouge (commit, reset, rebase, checkout, merge), Git note l'ancienne et la nouvelle valeur dans le **reflog**, local à ton clone :

```bash
git reflog                     # historique de HEAD
git reflog show feat/readyz    # historique d'une branche
```

```text
5c4b3a2 HEAD@{0}: reset: moving to HEAD~3
9f8e7d6 HEAD@{1}: commit: feat: add readyz tests
...
```

Pour revenir avant une erreur, il suffit de pointer l'entrée voulue :

```bash
git reset --hard HEAD@{1}           # annule le dernier reset
git reset --hard ORIG_HEAD          # ORIG_HEAD = position avant le dernier reset, rebase ou merge
git branch sauvetage 9f8e7d6        # ou crée une branche sur le commit retrouvé, sans rien toucher
```

Les entrées du reflog expirent (par défaut 90 jours, 30 pour les commits devenus inaccessibles), puis `git gc` supprime les objets orphelins. En dernier recours, `git fsck --lost-found` liste les objets sans référence.

## revert : annuler sans réécrire

`git revert` crée un **nouveau commit** qui applique l'inverse d'un commit existant. L'historique ne bouge pas, c'est la méthode pour les branches partagées :

```bash
git revert 5c4b3a2                      # annule un commit
git revert --no-commit A..B && git commit -m "revert: roll back notes export"   # une plage, en un seul commit
git revert -m 1 <empreinte-du-merge>    # annule une PR fusionnée par merge commit
```

Pour un commit de merge, `-m 1` indique que le premier parent (la ligne principale) est la référence à conserver.

> [!WARNING]
> Après avoir reverté un merge, refusionner la même branche ne réintroduit **rien** : Git considère ses commits comme déjà intégrés. Pour réintégrer la fonctionnalité, reverte le commit de revert.

## cherry-pick : copier un commit

```bash
git cherry-pick -x 9f8e7d6            # applique ce commit ici ; -x ajoute « (cherry picked from commit ...) »
git cherry-pick A^..B                 # une plage, A inclus
git cherry-pick --abort               # en cas de conflit inextricable
```

Usage légitime : reporter un correctif de main vers une branche de release. Mauvais usage : remplacer systématiquement une fusion, ce qui duplique les commits sous des empreintes différentes.

## bisect : trouver la régression

« Ça marchait en v1.4.0, ça ne marche plus aujourd'hui, et il y a 300 commits entre les deux. » `git bisect` fait une **recherche dichotomique** : environ `log2(300)`, soit 9 tests au lieu de 300.

```bash
git bisect start
git bisect bad HEAD           # l'état actuel est cassé
git bisect good v1.4.0        # cette version fonctionnait
# Git se place au milieu : teste, puis indique le résultat
git bisect good               # ou : git bisect bad, ou git bisect skip si impossible à tester
# ... jusqu'à « <empreinte> is the first bad commit »
git bisect reset              # revient où tu étais
```

L'idéal est d'automatiser avec un script dont le **code de sortie** donne le verdict :

```bash
git bisect start HEAD v1.4.0
git bisect run ./scripts/check-regression.sh
git bisect log > bisect.log   # trace à joindre au ticket
git bisect reset
```

| Code de sortie | Signification |
|---|---|
| `0` | Commit bon |
| `1` à `127`, sauf `125` | Commit mauvais |
| `125` | Impossible à tester, sauter |
| Plus de `127` | Arrêt du bisect |

> [!TIP]
> Place le script de test **hors du dépôt** (ou dans un fichier non suivi) : bisect change de commit, et un script versionné pourrait ne pas exister dans les vieilles versions.

## Pousser une histoire réécrite

Après un amend ou un rebase sur une branche déjà poussée, le serveur refuse le push normal. Utilise :

```bash
git push --force-with-lease
git push --force-with-lease --force-if-includes   # protection supplémentaire contre un fetch en arrière-plan
```

`--force-with-lease` vérifie que la branche distante est toujours là où ton `origin/<branche>` la voit. Si un collègue a poussé entre-temps, le push échoue au lieu d'effacer son travail. `--force-if-includes` vérifie en plus que tu as bien intégré localement ce que tu as récupéré.

## Quel outil pour quelle situation

| Situation | Outil |
|---|---|
| Message ou fichier oublié au dernier commit, non poussé | `git commit --amend` |
| Série de commits à nettoyer avant revue | `git rebase -i` + `--autosquash` |
| Défaire des commits locaux en gardant le travail | `git reset --soft` ou `--mixed` |
| Annuler un commit déjà sur main | `git revert` |
| Reporter un correctif sur une release | `git cherry-pick -x` |
| « J'ai tout cassé » | `git reflog` puis `reset` ou `branch` |
| Trouver quand un bug est apparu | `git bisect run` |

## À retenir

- Local ou à toi seul : réécris (amend, rebase -i, reset). Partagé : `git revert`.
- `reset` déplace la branche ; `--soft`, `--mixed` et `--hard` décident du sort de l'index et des fichiers.
- Le reflog garde la trace de chaque mouvement : un commit n'est presque jamais perdu.
- `git bisect run` trouve une régression en quelques tests grâce au code de sortie d'un script.
- Après réécriture d'une branche poussée, uniquement `git push --force-with-lease`.
