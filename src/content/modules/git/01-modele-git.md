---
title: "Le modèle de Git : instantanés, objets et références"
description: "Comprendre ce que Git stocke vraiment : blobs, trees, commits, le graphe orienté acyclique, les références, HEAD et les trois zones de travail."
track: git
order: 1
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Expliquer pourquoi un système de gestion de versions est indispensable en DevOps"
  - "Décrire les quatre types d'objets Git et leur adressage par empreinte"
  - "Lire un historique comme un graphe orienté acyclique de commits"
  - "Distinguer répertoire de travail, index et dépôt, et situer HEAD"
prerequisites:
  - demarrer/04-lab-poste-de-travail
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git, chapitre 10 — Les tripes de Git"
    url: "https://git-scm.com/book/fr/v2/Les-tripes-de-Git-Plomberie-et-porcelaine"
  - title: "Pro Git, chapitre 1 — Rudiments de Git"
    url: "https://git-scm.com/book/fr/v2/D%C3%A9marrage-rapide-Rudiments-de-Git"
videos:
  - title: "Git : comprendre le fonctionnement interne (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+git+fonctionnement+interne"
    channel: "Xavki"
    lang: fr
  - title: "Git internals explained (search)"
    url: "https://www.youtube.com/results?search_query=git+internals+blob+tree+commit+explained"
    lang: en
quiz:
  - q: "Tu renommes un fichier sans modifier son contenu, puis tu commites. Que crée Git pour ce fichier ?"
    options: ["Un nouveau blob, car le nom a changé", "Aucun nouveau blob : seul un nouveau tree référence l'ancien blob sous un autre nom", "Un objet de type rename", "Un delta entre l'ancien et le nouveau nom"]
    answer: 1
    explain: "Le blob ne contient que le contenu. Le nom vit dans le tree. Même contenu, même empreinte : le blob est réutilisé, seul le tree change."
  - q: "Que contient le fichier .git/HEAD quand tu es sur la branche main ?"
    options: ["L'empreinte du dernier commit", "ref: refs/heads/main", "La liste des fichiers suivis", "Le nom du dépôt distant"]
    answer: 1
    explain: "HEAD est une référence symbolique : elle pointe vers une branche, qui elle-même pointe vers un commit. En HEAD détachée, le fichier contient directement une empreinte."
  - q: "Après git add fichier.txt, où se trouve la nouvelle version du contenu ?"
    options: ["Uniquement dans le répertoire de travail", "Dans un blob de .git/objects, référencé par l'index", "Dans un commit temporaire", "Sur le serveur distant"]
    answer: 1
    explain: "git add écrit le blob dans la base d'objets immédiatement et met à jour l'index. Le commit ne fera que créer les trees et l'objet commit."
  - q: "Pourquoi modifier un vieux commit change-t-il l'empreinte de tous ses descendants ?"
    options: ["Parce que Git recalcule tout par sécurité", "Parce que chaque commit contient l'empreinte de son parent", "Parce que les branches sont des copies", "Ce n'est pas le cas"]
    answer: 1
    explain: "L'empreinte d'un commit dépend de son contenu, qui inclut la ligne parent. Changer un ancêtre change en cascade toutes les empreintes suivantes : c'est la base de l'intégrité de l'historique."
---

## Le problème de départ

Sans gestion de versions, une équipe finit avec des dossiers `config-final`, `config-final-v2` et `config-final-VRAI`, des fichiers écrasés par un collègue et aucune réponse à la question qui compte en incident : **qu'est-ce qui a changé depuis hier, qui l'a changé et pourquoi ?**

Un système de gestion de versions (VCS) répond à trois besoins :

- **l'historique** : chaque état passé est récupérable, avec son auteur, sa date et son intention ;
- **la collaboration** : plusieurs personnes modifient le même projet en parallèle, puis intègrent leur travail ;
- **la traçabilité** : en DevOps, tout passe par Git, code, Dockerfile, pipeline, Terraform, manifestes Kubernetes. Le dépôt devient la source de vérité de l'infrastructure. Le GitOps pousse cette logique jusqu'au bout.

Git, créé en 2005 par Linus Torvalds pour le noyau Linux, est **distribué** : chaque clone contient l'historique complet. Tu peux commiter, consulter l'historique ou créer des branches sans réseau. Le serveur (GitHub, GitLab, Forgejo) n'est qu'un clone partagé par convention.

> [!IMPORTANT]
> Beaucoup de gens utilisent Git par recettes. Dès qu'une recette échoue, ils clonent à nouveau et recopient leurs fichiers. Comprendre le modèle de cette leçon, c'est ce qui te permettra plus tard de réparer n'importe quel historique sans paniquer.

## Des instantanés, pas des différences

Les anciens outils (CVS, Subversion) stockaient surtout des **différences** entre versions successives d'un fichier. Git raisonne autrement : chaque commit est un **instantané complet** du projet à un instant donné. Pour rester économe, un fichier inchangé n'est pas recopié : le nouvel instantané pointe simplement vers le contenu déjà stocké.

> [!NOTE]
> Sur le disque, Git compresse quand même les objets dans des *packfiles* avec des deltas (`git gc`, `git count-objects -vH`). Mais c'est une optimisation de stockage, invisible dans le modèle. Pense « instantanés ».

## Une base de données adressée par contenu

Le cœur de Git est une base clé-valeur dans `.git/objects`. La clé d'un objet est **l'empreinte SHA-1 de son contenu** (40 caractères hexadécimaux). Même contenu, même empreinte, sur toutes les machines du monde. Essaie :

```bash
echo 'hello' | git hash-object --stdin
# ce013625030ba8dba906f756967f9e9ca394464a
```

Tu obtiens exactement la même empreinte que tout le monde, parce que Git hache le contenu précédé d'un en-tête `blob <taille>\0`. Conséquences directes :

- **déduplication** : dix fichiers identiques ne sont stockés qu'une fois ;
- **intégrité** : un octet corrompu change l'empreinte, et Git le détecte (`git fsck`) ;
- **immuabilité** : un objet ne se modifie jamais. « Modifier » un commit, c'est en créer un nouveau.

> [!TIP]
> Git sait aussi fonctionner en SHA-256 (`git init --object-format=sha256`), mais l'écosystème (forges, outils) reste majoritairement en SHA-1 renforcé. Pour l'instant, tu n'as rien à changer.

## Les quatre types d'objets

| Objet | Contient | Analogie |
|---|---|---|
| **blob** | Le contenu brut d'un fichier, sans nom ni droits | Le contenu d'un fichier |
| **tree** | Une liste d'entrées : mode, type, empreinte, nom | Un répertoire |
| **commit** | Un tree racine, zéro à n parents, auteur, committer, message | Un instantané daté et signé |
| **tag** (annoté) | Une cible, un nom, un auteur, un message, une signature éventuelle | Une étiquette officielle |

Voici ce que donne un commit inspecté avec `git cat-file -p` :

```text
tree 4b825dc642cb6eb9a060e54bf8d69288fbee4904
parent 9fceb02d0ae598e95dc970b74767f19372d61af8
author Ada Lovelace <ada@example.com> 1733650000 +0100
committer Ada Lovelace <ada@example.com> 1733650000 +0100

feat: ajoute le endpoint /healthz
```

Et le tree racine correspondant :

```text
100644 blob a906cb2a4a904a152e80877d4088654daad0c859    README.md
100755 blob 8f94139338f9404f26296befa88755fc2598c289    deploy.sh
040000 tree 2fb23b3e1f39fbb1ef2b0e4c33a8bd4d1d2df0f3    src
```

Remarque trois choses : le **nom** du fichier est dans le tree, pas dans le blob ; le **bit exécutable** (`100755`) est stocké, mais pas les autres droits ni le propriétaire ; un **répertoire vide** n'a pas de place dans ce modèle, d'où l'habitude de créer un fichier `.gitkeep`.

```text
commit C3 ──▶ tree racine ──▶ blob README.md
   │                     ├──▶ blob deploy.sh
   │                     └──▶ tree src ──▶ blob app.py
   ▼
commit C2 ──▶ tree racine' ──▶ (réutilise les blobs inchangés)
```

## L'historique est un graphe orienté acyclique

Chaque commit pointe vers son ou ses **parents**. L'ensemble forme un **DAG** (*Directed Acyclic Graph*) : les flèches vont toujours vers le passé, et aucun cycle n'est possible, puisqu'un commit ne peut pas référencer un commit qui n'existe pas encore.

```text
A ◀── B ◀── C ◀── F        (main)
       ▲              ╲
       └── D ◀── E ◀── G   (merge : deux parents, E et F)
```

- un commit ordinaire a **un** parent ;
- le premier commit (racine) n'en a **aucun** ;
- un commit de fusion en a **deux** (ou plus).

Comme l'empreinte d'un commit inclut celle de son parent, chaque commit **scelle** tout son passé, à la manière d'une chaîne de blocs. Si tu modifies B, alors C, F et G changent d'empreinte. C'est pour cela que réécrire un historique déjà partagé pose problème : pour les autres, ce sont des commits entièrement différents.

## Les références : des noms sur des commits

Retenir des empreintes est impossible. Git ajoute donc des **références**, de simples fichiers texte qui contiennent une empreinte :

```bash
cat .git/refs/heads/main
# 9fceb02d0ae598e95dc970b74767f19372d61af8
git rev-parse main          # même résultat, y compris si la ref est dans .git/packed-refs
git show-ref                # toutes les références
```

| Référence | Emplacement | Rôle |
|---|---|---|
| Branche locale | `refs/heads/<nom>` | Avance automatiquement à chaque commit |
| Branche de suivi distante | `refs/remotes/origin/<nom>` | Dernier état connu du serveur, mis à jour par `fetch` |
| Tag | `refs/tags/<nom>` | Ne bouge jamais (par convention) |

Une **branche n'est donc qu'un pointeur mobile de 41 octets**. La créer est instantané, la supprimer ne supprime aucun commit : les commits deviennent simplement inaccessibles par ce nom.

## HEAD : où tu te trouves

`HEAD` répond à la question « sur quoi suis-je en train de travailler ? ». C'est en général une **référence symbolique** vers une branche :

```bash
cat .git/HEAD
# ref: refs/heads/main
```

Quand tu commites, Git crée le commit avec pour parent le commit pointé par HEAD, puis fait avancer **la branche** désignée par HEAD. Si tu fais `git switch --detach <empreinte>` ou `git checkout v1.0.0`, HEAD contient directement une empreinte : c'est l'état **HEAD détachée**. Les commits faits dans cet état ne sont rattachés à aucune branche. Ils sont faciles à perdre, sauf si tu crées une branche avant de repartir (`git switch -c sauvetage`).

Quelques notations à connaître dès maintenant :

```bash
git show HEAD~1      # le parent de HEAD
git show HEAD~3      # l'arrière-arrière-grand-parent (en suivant le premier parent)
git show HEAD^2      # le second parent d'un commit de fusion
git show main@{1}    # la valeur précédente de main, d'après le reflog
```

## Les trois zones

Le modèle se termine par les trois endroits où vit ton travail :

```text
 Répertoire de travail ──git add──▶  Index (staging) ──git commit──▶  Dépôt (.git)
      (tes fichiers)                (.git/index)                    (objets + refs)
          ◀──────────── git restore ─────┘  ◀── git restore --staged ──┘
```

1. **Le répertoire de travail** : les fichiers que tu édites.
2. **L'index** (ou *staging area*) : la **proposition du prochain commit**. C'est un fichier binaire, `.git/index`, qui liste chemin, mode et empreinte de blob. `git ls-files -s` l'affiche.
3. **Le dépôt** : la base d'objets et les références.

L'index est ce qui permet de faire des commits **atomiques** : tu as modifié cinq fichiers pour deux raisons différentes, tu n'en indexes que trois pour un premier commit cohérent, puis les deux autres pour un second. `git status` compare d'ailleurs ces trois zones deux à deux : HEAD contre index (« Changes to be committed »), index contre répertoire de travail (« Changes not staged »).

> [!WARNING]
> `git add` écrit déjà le blob dans `.git/objects`. Un fichier indexé mais jamais commité reste donc récupérable un temps (avec `git fsck --lost-found`), alors qu'une modification jamais indexée et écrasée par `git restore` est **perdue pour de bon**.

## Plomberie et porcelaine

Git distingue les commandes de **porcelaine** (`add`, `commit`, `switch`, `log`), faites pour les humains, et celles de **plomberie** (`hash-object`, `cat-file`, `update-ref`, `write-tree`), stables et faites pour les scripts. Tu n'utiliseras pas la plomberie tous les jours, mais `git cat-file -p` et `git rev-parse` sont tes meilleurs outils pour comprendre ce qui se passe réellement. Le lab suivant te fait explorer `.git/objects` à la main.

## À retenir

- Git stocke des **instantanés** dans une base d'objets adressée par l'empreinte de leur contenu.
- Quatre objets : **blob** (contenu), **tree** (répertoire), **commit** (instantané + parents), **tag** annoté.
- L'historique est un **DAG** : chaque commit scelle tout son passé, toute réécriture change les empreintes.
- Une branche est un **pointeur mobile** vers un commit, HEAD indique la branche courante.
- Le travail circule entre **répertoire de travail, index et dépôt** : l'index sert à composer des commits atomiques.
