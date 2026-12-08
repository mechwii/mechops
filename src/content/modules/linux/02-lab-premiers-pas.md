---
title: "Lab — Premiers pas dans le terminal Linux"
description: "Naviguer dans l'arborescence, comprendre chemins absolus et relatifs, créer, copier, déplacer, inspecter et supprimer des fichiers en sécurité, avec pwd, ls, cd, cp, mv, rm, less, head, tail, file et stat."
track: linux
order: 2
kind: lab
level: fondamental
duration: 60
objectives:
  - "Se déplacer dans l'arborescence avec des chemins absolus et relatifs"
  - "Créer, copier, déplacer, renommer et supprimer fichiers et dossiers sans perte"
  - "Lire un fichier long ou un log en continu avec less, head et tail"
  - "Identifier le type et les métadonnées d'un fichier avec file et stat"
prerequisites:
  - linux/01-panorama-linux
environment:
  name: "VM Ubuntu du homelab (lab1) ou Killercoda Ubuntu"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Gratuit. Toutes les commandes se font en utilisateur normal, sauf mention de sudo."
tasks:
  - title: "Se repérer : pwd, ls -la, cd et les chemins spéciais ~ . .. -"
  - title: "Construire l'arborescence d'un faux projet avec mkdir -p et touch"
  - title: "Copier, déplacer et renommer avec cp -a et mv, sans écraser par erreur"
  - title: "Lire des fichiers avec cat, less, head, tail et suivre un log avec tail -f"
  - title: "Inspecter des fichiers avec file et stat"
  - title: "Supprimer proprement avec rm -i, rmdir et rm -r"
  - title: "Réussir le défi final de vérification"
quiz:
  - q: "Tu es dans /var/log/nginx. Que désigne le chemin ../../tmp ?"
    options: ["/var/log/tmp", "/var/tmp", "/tmp", "/var/log/nginx/tmp"]
    answer: 1
    explain: "Chaque .. remonte d'un niveau : /var/log/nginx → /var/log → /var, puis tmp donne /var/tmp."
  - q: "Que fait mv rapport.txt archives/ si archives/rapport.txt existe déjà ?"
    options: ["Il refuse toujours", "Il écrase le fichier existant sans prévenir, sauf avec -i ou -n", "Il crée rapport(1).txt", "Il fusionne les deux fichiers"]
    answer: 1
    explain: "Par défaut, mv et cp écrasent la destination silencieusement. -i demande confirmation, -n n'écrase jamais."
  - q: "Quelle commande suit en direct les nouvelles lignes d'un log, même s'il est renommé par logrotate ?"
    options: ["cat -f", "less app.log", "tail -F app.log", "head -f app.log"]
    answer: 2
    explain: "tail -f suit le descripteur de fichier ; tail -F suit le nom et rouvre le fichier s'il est remplacé, ce qui est le cas lors d'une rotation."
  - q: "Que montre la différence entre cp -r et cp -a ?"
    options: ["Aucune", "cp -a préserve permissions, propriétaire, dates et liens symboliques ; cp -r ne fait que copier le contenu récursivement", "cp -a est plus rapide", "cp -r copie les fichiers cachés, pas cp -a"]
    answer: 1
    explain: "-a (archive) équivaut à -dR --preserve=all. Indispensable pour copier une arborescence de configuration ou de site web à l'identique."
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Linux : notions de base"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/fondamentaux/decouvrir-linux/notions/"
    author: "Stéphane Robert"
  - title: "The Linux Command Line (livre gratuit)"
    url: "https://linuxcommand.org/tlcl.php"
  - title: "GNU Coreutils manual"
    url: "https://www.gnu.org/software/coreutils/manual/coreutils.html"
videos:
  - title: "Commandes Linux de base (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+commandes+linux+debutant"
    channel: "Xavki"
    lang: fr
  - title: "Linux command line for beginners (search)"
    url: "https://www.youtube.com/results?search_query=freecodecamp+linux+command+line+beginners"
    channel: "freeCodeCamp"
    lang: en
---

## Contexte

Tu viens d'obtenir un accès SSH à un serveur. Pas de souris, pas d'explorateur de fichiers : seulement une invite de commande. Ce lab te rend à l'aise avec les gestes de base que tu répéteras des milliers de fois. Tape **toutes** les commandes à la main, sans copier-coller : c'est la mémoire des doigts qui compte ici.

Connecte-toi à ta VM (`ssh lab1`) ou ouvre le playground Killercoda.

> [!TIP]
> Deux touches à utiliser en permanence : **Tab** complète les noms de commandes et de fichiers (deux fois Tab liste les possibilités), et **flèche haut** ou **Ctrl+R** retrouve une commande précédente.

## Étape 1 — Se repérer

```bash
pwd                 # print working directory : où suis-je ?
whoami              # qui suis-je ?
ls                  # contenu du dossier courant
ls -l               # format long : droits, propriétaire, taille, date
ls -la              # ... y compris les fichiers cachés (qui commencent par .)
ls -lh /var/log     # tailles lisibles (K, M, G) d'un autre dossier
ls -lt /etc | head  # triés par date de modification, plus récents d'abord
```

Les chemins :

- **absolu** : commence par `/`, valable depuis n'importe où (`/etc/ssh/sshd_config`) ;
- **relatif** : part du dossier courant (`notes/todo.txt`) ;
- `~` = ton dossier personnel, `.` = le dossier courant, `..` = le dossier parent, `-` (avec `cd`) = le dossier précédent.

```bash
cd /var/log         # absolu
pwd
cd ..               # remonte : /var
cd ./log            # relatif : /var/log
cd                  # sans argument : retour dans ~
cd -                # retour au dossier précédent (/var/log), et l'affiche
cd ~/..             # le parent de ton home : /home
ls -ld ~            # -d : infos sur le dossier lui-même, pas son contenu
```

## Étape 2 — Construire une arborescence

On simule un petit projet :

```bash
cd ~
mkdir -p projet/{src,docs,logs,backup}
touch projet/src/app.py projet/docs/README.md
echo "première ligne" > projet/docs/notes.txt     # > crée ou ÉCRASE
echo "deuxième ligne" >> projet/docs/notes.txt    # >> ajoute à la fin
ls -R projet
```

`mkdir -p` crée les dossiers parents si besoin et ne râle pas s'ils existent. Les accolades `{src,docs}` sont développées par le shell **avant** l'exécution : `mkdir` reçoit quatre arguments.

Générons un faux log de 500 lignes pour la suite :

```bash
for i in $(seq 1 500); do
  echo "$(date +%T) INFO requete $i traitee en $((RANDOM % 900 + 100)) ms"
done > projet/logs/app.log
echo "$(date +%T) ERROR connexion base refusee" >> projet/logs/app.log
wc -l projet/logs/app.log
```

## Étape 3 — Copier, déplacer, renommer

```bash
cd ~/projet
cp docs/notes.txt backup/                   # copie dans un dossier
cp docs/notes.txt backup/notes-$(date +%F).txt   # copie sous un autre nom
cp -r docs backup/docs-copie                # dossier : il faut -r
cp -a src backup/src-archive                # -a préserve droits, dates, liens
mv docs/README.md docs/LISEZMOI.md          # renommer = déplacer
mv backup/notes.txt .                       # déplacer ici
ls -l . backup
```

Le piège de l'écrasement silencieux :

```bash
echo "version A" > a.txt
echo "version B" > b.txt
cp b.txt a.txt          # a.txt est écrasé sans question
cat a.txt
echo "version A" > a.txt
cp -i b.txt a.txt       # -i demande confirmation : réponds n
mv -n b.txt a.txt       # -n : n'écrase jamais
ls
```

> [!WARNING]
> Sur un serveur, prends l'habitude de **sauvegarder avant de modifier** une configuration : `sudo cp -a /etc/ssh/sshd_config /etc/ssh/sshd_config.$(date +%F).bak`. Ce réflexe t'évitera des heures de reconstruction.

## Étape 4 — Lire des fichiers

```bash
cat docs/notes.txt                  # tout afficher (fichiers courts seulement)
head -n 5 logs/app.log              # 5 premières lignes
tail -n 3 logs/app.log              # 3 dernières lignes
tail -n +498 logs/app.log           # à partir de la ligne 498
less logs/app.log                   # lecture paginée
```

Dans `less` : `/ERROR` puis Entrée pour chercher, `n` pour l'occurrence suivante, `G` pour la fin, `g` pour le début, `q` pour quitter. `less +F fichier` suit le fichier en continu (Ctrl+C pour arrêter de suivre, `F` pour reprendre).

Suivre un log en direct : ouvre un **second terminal** sur la même machine.

```bash
# Terminal 1
tail -F ~/projet/logs/app.log

# Terminal 2
echo "$(date +%T) WARN disque a 85%" >> ~/projet/logs/app.log
```

La ligne apparaît immédiatement dans le terminal 1. Arrête avec Ctrl+C.

## Étape 5 — Inspecter : file et stat

L'extension d'un nom ne prouve rien sous Linux. `file` lit le **contenu** :

```bash
file logs/app.log /bin/ls /etc/passwd /usr/share/doc
cp /bin/ls ./image.jpg
file image.jpg                      # toujours un exécutable ELF
rm image.jpg
```

`stat` donne toutes les métadonnées stockées dans l'inode :

```bash
stat docs/notes.txt
stat -c '%n : %s octets, droits %A, proprio %U, modifié %y' docs/notes.txt
```

Repère les trois dates : **Access** (dernière lecture), **Modify** (dernière modification du contenu), **Change** (dernière modification des métadonnées, par exemple un `chmod`).

```bash
chmod 600 docs/notes.txt
stat -c 'Modify=%y Change=%z' docs/notes.txt   # Change a bougé, pas Modify
```

## Étape 6 — Supprimer, prudemment

```bash
rmdir backup                 # échoue : rmdir ne supprime que des dossiers vides
mkdir vide && rmdir vide     # fonctionne
rm -i a.txt                  # demande confirmation
rm -r backup/docs-copie      # récursif
ls
```

> [!CAUTION]
> `rm` ne met rien à la corbeille. Avant un `rm -r` avec un joker ou une variable, fais d'abord un `ls` avec exactement le même argument pour voir ce qui serait supprimé. Et ne lance jamais `rm -rf "$VAR/"` dans un script sans avoir vérifié que `$VAR` n'est pas vide : `set -u` dans tes scripts te protège de ce cas.

## Vérification

Défi final, sans regarder les étapes précédentes. Depuis ton home, en utilisant uniquement des chemins **relatifs** :

1. crée `~/defi/a/b/c` en une commande ;
2. place une copie de `/etc/hostname` dans `~/defi/a/b/c/` sous le nom `machine.txt` ;
3. déplace le dossier `c` dans `~/defi/` ;
4. affiche la dernière ligne de `~/projet/logs/app.log` contenant `ERROR`.

Puis vérifie :

```bash
ls -R ~/defi
cat ~/defi/c/machine.txt          # doit afficher le nom de ta machine
test -d ~/defi/a/b/c && echo "ERREUR : c est encore dans b" || echo "OK : c a été déplacé"
grep ERROR ~/projet/logs/app.log | tail -n 1
```

<details>
<summary>Solution du défi</summary>

```bash
cd ~
mkdir -p defi/a/b/c
cp ../../etc/hostname defi/a/b/c/machine.txt    # depuis /home/<toi>, ../../ mène à /
mv defi/a/b/c defi/
grep ERROR projet/logs/app.log | tail -n 1
```

Le chemin `../../etc/hostname` fonctionne car ton home est `/home/<toi>`, deux niveaux sous `/`. En pratique, pour un fichier système, le chemin absolu `/etc/hostname` est plus lisible : le relatif était ici un exercice.

</details>

<details>
<summary>Dépannage : « No such file or directory »</summary>

1. Vérifie où tu es avec `pwd` : un chemin relatif dépend du dossier courant.
2. Utilise Tab pour compléter : si la complétion ne propose rien, le chemin est faux.
3. Attention à la casse : `Docs` et `docs` sont deux noms différents sous Linux.
4. Un nom avec espace doit être entre guillemets : `cat "mon fichier.txt"`.

</details>

Nettoie quand tu as fini : `rm -r ~/defi ~/projet`.

## Pour aller plus loin

- Lis `man hier` pour une description de l'arborescence, préparation de la leçon suivante.
- Installe `tree` (`sudo apt install -y tree`) et compare `tree -L 2 /etc` avec `ls -R`.
- Entraîne-toi avec les premiers niveaux d'[OverTheWire Bandit](https://overthewire.org/wargames/bandit/) : ils reposent exactement sur ces commandes.
- Note dans `devops-journey/notes/linux/` les cinq commandes qui t'ont posé problème, et fais-en des cartes Anki.
