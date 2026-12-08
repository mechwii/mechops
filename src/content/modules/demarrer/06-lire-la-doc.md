---
title: "Lire la doc et chercher : man, tldr, docs officielles et bonnes questions"
description: "Trouver seul la réponse à un problème technique : pages man, --help, tldr, apropos, docs officielles, RFC, issues GitHub, puis formuler une question qui obtient une vraie réponse."
track: demarrer
order: 6
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Naviguer dans une page man et choisir la bonne section"
  - "Retrouver une commande inconnue avec apropos, tldr et --help"
  - "Hiérarchiser les sources : doc officielle, RFC, code, issues, forums"
  - "Rédiger une question technique reproductible et complète"
prerequisites:
  - demarrer/04-lab-poste-de-travail
sources:
  - title: "Linux : notions de base"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/fondamentaux/decouvrir-linux/notions/"
    author: "Stéphane Robert"
  - title: "Bien démarrer en DevOps"
    url: "https://www.stephane-robert.info/docs/demarrer/parcours/"
    author: "Stéphane Robert"
  - title: "tldr pages"
    url: "https://tldr.sh/"
  - title: "The Linux Command Line (livre gratuit)"
    url: "https://linuxcommand.org/tlcl.php"
  - title: "Stack Overflow — How do I ask a good question?"
    url: "https://stackoverflow.com/help/how-to-ask"
videos:
  - title: "Utiliser les pages man sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=linux+commande+man+tutoriel"
    lang: fr
  - title: "How to read man pages (search)"
    url: "https://www.youtube.com/results?search_query=how+to+read+linux+man+pages"
    lang: en
quiz:
  - q: "Tu veux la documentation du FICHIER /etc/passwd et non de la commande passwd. Que tapes-tu ?"
    options: ["man passwd", "man 5 passwd", "passwd --help", "man -k passwd /etc"]
    answer: 1
    explain: "La section 5 du manuel décrit les formats de fichiers. man passwd affiche par défaut la section 1, la commande."
  - q: "Que fait apropos (ou man -k) ?"
    options: ["Il affiche les exemples d'une commande", "Il cherche un mot-clé dans les descriptions courtes de toutes les pages man", "Il met à jour les pages man", "Il traduit une page man"]
    answer: 1
    explain: "apropos interroge la base des pages man (nom et description). Utile quand tu connais le besoin mais pas le nom de la commande."
  - q: "Ton erreur apparaît dans une issue GitHub fermée du projet. Quelle est la première chose à vérifier ?"
    options: ["Le nombre d'étoiles du dépôt", "Si la correction est dans une version publiée et laquelle, par rapport à ta version", "Le pseudo de l'auteur", "La date de création du dépôt"]
    answer: 1
    explain: "Une issue fermée renvoie souvent à une PR fusionnée. Compare la version qui contient le correctif avec celle que tu utilises : parfois la solution est simplement de mettre à jour."
  - q: "Quel élément manque le plus souvent dans une question technique qui reste sans réponse ?"
    options: ["Une formule de politesse", "Le message d'erreur exact, les versions et les étapes pour reproduire", "Un lien vers son CV", "Le mot « urgent »"]
    answer: 1
    explain: "Sans erreur exacte, sans versions et sans reproduction minimale, personne ne peut aider. Ce sont les trois piliers d'une bonne question."
---

## Le problème de départ

Un ingénieur DevOps passe une partie importante de sa journée à **chercher** : une option de commande, le format d'un fichier de configuration, la cause d'un message d'erreur inconnu. Ce qui distingue un junior d'un senior n'est pas tant ce qu'il sait par cœur que **la vitesse et la fiabilité avec lesquelles il trouve une réponse juste**. Cette leçon te donne une méthode, de la source la plus proche (ton terminal) à la plus lointaine (demander à quelqu'un).

## Niveau 1 — La doc est déjà sur ta machine

### `--help` : le rappel rapide

La plupart des commandes affichent un résumé de leurs options :

```bash
ls --help | less
cp --help | grep -i -- '--preserve'
```

C'est le réflexe le plus rapide quand tu connais la commande et cherches une option.

### `man` : la référence

```bash
man ls
man 5 crontab
man -f passwd        # dans quelles sections existe "passwd" ? (équivaut à whatis)
```

Les pages sont réparties en **sections**, à connaître :

| Section | Contenu | Exemple |
|---|---|---|
| 1 | Commandes utilisateur | `man 1 chmod` |
| 2 | Appels système du noyau | `man 2 open` |
| 3 | Fonctions de bibliothèque C | `man 3 printf` |
| 5 | Formats de fichiers | `man 5 fstab`, `man 5 sshd_config` |
| 7 | Conventions et vue d'ensemble | `man 7 signal`, `man 7 hier` |
| 8 | Commandes d'administration | `man 8 useradd`, `man 8 mount` |

Une page man suit toujours le même plan : `NAME`, `SYNOPSIS`, `DESCRIPTION`, `OPTIONS`, souvent `EXAMPLES`, `FILES` et `SEE ALSO`. Dans le `SYNOPSIS`, ce qui est entre `[ ]` est facultatif et `...` signifie « répétable ».

Navigation dans `man` (c'est le pager `less`) :

| Touche | Action |
|---|---|
| `/motif` puis `n` / `N` | Chercher, occurrence suivante / précédente |
| `g` / `G` | Début / fin de la page |
| `espace` / `b` | Page suivante / précédente |
| `q` | Quitter |

> [!TIP]
> Pour aller directement aux exemples : ouvre la page puis tape `/EXAMPLES`. Pour chercher une option précise comme `-r`, cherche `/^ *-r` pour tomber sur sa définition et non sur ses mentions.

### `apropos` : quand tu ne connais pas le nom

```bash
apropos "disk usage"
man -k partition | head
```

Si `apropos` ne renvoie rien sur une machine fraîche, la base n'est pas encore indexée : `sudo mandb`.

> [!NOTE]
> Les images Docker et certaines images cloud minimales suppriment les pages man pour gagner de la place. Sur Ubuntu minimal, la commande `unminimize` les réinstalle. Sinon, consulte les pages en ligne sur [man7.org](https://man7.org/linux/man-pages/) ou [manpages.ubuntu.com](https://manpages.ubuntu.com/).

### `tldr` : les exemples d'abord

Les pages man sont exhaustives mais rarement pédagogiques. `tldr` propose les cinq à dix usages les plus courants d'une commande :

```bash
sudo apt install -y tldr     # ou : brew install tlrc
tldr --update
tldr tar
tldr rsync
```

Utilise `tldr` pour démarrer, puis `man` pour comprendre ce que fait chaque option. Ne colle jamais une commande sans savoir ce que fait **chaque** option, surtout avec `rm`, `dd`, `chmod -R` ou `iptables`.

### Les autres docs locales

- `type cd` et `help cd` : `cd` est une commande **interne** de Bash, documentée par `help` et non par `man`.
- `info coreutils` : la doc GNU complète, parfois plus détaillée que le man.
- `/usr/share/doc/<paquet>/` : changelogs, exemples de configuration, README.
- Les fichiers de configuration livrés par défaut sont souvent abondamment commentés : lis `/etc/ssh/sshd_config` avant de chercher en ligne.

```bash
type ls cd grep
ls /usr/share/doc/openssh-server/ 2>/dev/null
```

## Niveau 2 — La documentation officielle en ligne

Pour un outil (Docker, Terraform, Kubernetes, Ansible…), **la documentation officielle de la version que tu utilises** est la référence. Trois réflexes :

1. **Vérifie ta version** (`terraform version`, `kubectl version --client`) et choisis la même dans le sélecteur de version de la doc. Une option apparue dans une version récente n'existe pas dans la tienne.
2. **Lis la page de référence**, pas seulement le tutoriel : la référence d'un module Ansible ou d'une ressource Terraform liste tous les paramètres, leurs valeurs par défaut et leurs contraintes.
3. **Lis le changelog** quand un comportement change après une mise à jour.

Pour les protocoles réseau, la source primaire est la **RFC** : HTTP, DNS, TLS ou SSH sont définis dans des RFC publiques, consultables sur [rfc-editor.org](https://www.rfc-editor.org/). Tu n'as pas à les lire en entier, mais savoir y retrouver la signification d'un code de statut ou d'un champ d'en-tête te rend autonome.

## Niveau 3 — Issues, code source et forums

Quand la doc ne suffit pas, ton message d'erreur a probablement déjà été rencontré.

**Chercher le message exact** : copie la partie stable de l'erreur, entre guillemets, sans les éléments propres à ta machine (chemins, IP, identifiants).

```text
Mauvais : erreur docker mon conteneur /home/alice/app ne marche pas 172.17.0.3
Bon    : "exec format error" docker
```

**Les issues GitHub du projet** sont souvent la meilleure source après la doc :

- cherche dans les issues **ouvertes et fermées** (`is:issue <mot-clé>`) ;
- une issue fermée renvoie souvent à la PR de correction et à la version qui la contient ;
- regarde la date : une réponse de 2017 sur un outil qui a changé trois fois de version est suspecte.

**Le code source** : pour un outil open source, une recherche du message d'erreur dans le dépôt (`grep -rn "message" .` après un clone, ou la recherche GitHub) mène directement à la condition qui le déclenche. C'est un réflexe de senior.

**Forums et Stack Overflow** : utiles, mais vérifie la date, la version et lis les commentaires sous la réponse acceptée. Les réponses les mieux notées ne sont pas toujours les plus récentes ni les plus sûres.

> [!WARNING]
> Méfie-toi des réponses qui proposent de désactiver une protection pour « faire marcher » : `chmod 777`, `setenforce 0`, `--insecure`, `StrictHostKeyChecking no`, `curl ... | sudo bash`. Elles suppriment le symptôme en ouvrant une faille. Comprends la cause d'abord.

### Et les assistants IA ?

Ils peuvent faire gagner du temps pour expliquer une commande ou proposer une piste. Mais ils inventent parfois des options qui n'existent pas. Règle : **toute commande proposée se vérifie dans `man` ou la doc officielle avant d'être exécutée**, et jamais sur un serveur de production sans test préalable.

## Niveau 4 — Poser une bonne question

Si tu as cherché sans trouver, demande. Une bonne question contient :

1. **Le contexte et l'objectif** : ce que tu essaies de faire, pas seulement ce qui échoue.
2. **L'environnement** : OS et version, version de l'outil.
3. **Ce que tu as fait**, de façon reproductible : commandes exactes, extrait de configuration minimal.
4. **Le résultat attendu et le résultat obtenu**, avec l'erreur **complète en texte** (pas de capture d'écran).
5. **Ce que tu as déjà essayé** et ce que tu as lu.

Exemple :

````text
Objectif : faire démarrer un service systemd pour un script Python.
Env : Ubuntu 24.04, systemd 255 (systemctl --version).

Fichier /etc/systemd/system/demo.service :
```
[Service]
ExecStart=/opt/demo/app.py
```

`sudo systemctl start demo` échoue. `journalctl -u demo -n 20` affiche :
  demo.service: Main process exited, code=exited, status=203/EXEC

Déjà essayé : le script se lance à la main avec python3 /opt/demo/app.py.
ls -l /opt/demo/app.py : -rw-r--r-- root root.
Lu : man systemd.service, section ExecStart.
````

Souvent, rédiger une question aussi précise **te fait trouver la réponse toi-même** (ici : le code 203/EXEC signifie que systemd n'a pas pu exécuter le programme ; le script n'a pas le droit d'exécution, et il lui faudrait aussi une ligne shebang `#!/usr/bin/env python3`, ou bien `ExecStart=/usr/bin/python3 /opt/demo/app.py`). C'est l'effet canard en caoutchouc.

> [!CAUTION]
> Avant de coller une sortie ou une configuration dans un forum public, retire les mots de passe, tokens, adresses IP publiques, noms de domaine internes et noms de clients.

## À retenir

- Avant Internet : `--help`, `man` (avec la bonne section), `apropos`, `tldr`, `/usr/share/doc`.
- La doc officielle **de ta version** et son changelog sont la référence ; les RFC pour les protocoles.
- Les issues GitHub ouvertes et fermées, puis le code source, résolvent beaucoup d'erreurs obscures.
- Toute commande trouvée en ligne ou proposée par une IA se vérifie avant d'être exécutée.
- Une bonne question : objectif, environnement, reproduction, erreur exacte, ce qui a déjà été essayé.
