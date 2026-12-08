---
title: "Arborescence FHS, types de fichiers, inodes et liens"
description: "Savoir où chercher quoi sur un serveur Linux grâce au FHS, reconnaître les sept types de fichiers, comprendre les inodes et choisir entre lien physique et lien symbolique."
track: linux
order: 3
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Situer configurations, logs, données, binaires et fichiers temporaires dans le FHS"
  - "Reconnaître les types de fichiers dans la sortie de ls -l"
  - "Expliquer ce que contient un inode et ce que contient un répertoire"
  - "Choisir entre lien physique et lien symbolique et prévoir leur comportement"
  - "Diagnostiquer un disque plein en inodes avec df -i"
prerequisites:
  - linux/02-lab-premiers-pas
sources:
  - title: "Linux : notions de base"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/fondamentaux/decouvrir-linux/notions/"
    author: "Stéphane Robert"
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Filesystem Hierarchy Standard 3.0"
    url: "https://refspecs.linuxfoundation.org/FHS_3.0/fhs/index.html"
  - title: "man 7 inode"
    url: "https://man7.org/linux/man-pages/man7/inode.7.html"
videos:
  - title: "Arborescence Linux et FHS (recherche)"
    url: "https://www.youtube.com/results?search_query=arborescence+linux+fhs+explication"
    lang: fr
  - title: "Hard links vs soft links explained (search)"
    url: "https://www.youtube.com/results?search_query=linux+hard+link+vs+symbolic+link+inode"
    lang: en
quiz:
  - q: "Où devrait se trouver la base de données d'une application installée par paquet sur un serveur ?"
    options: ["/etc", "/usr/share", "/var/lib", "/tmp"]
    answer: 2
    explain: "/var/lib contient l'état persistant et variable des applications (bases PostgreSQL, Docker, apt...). /etc est réservé à la configuration, /usr est en principe en lecture seule."
  - q: "Un fichier a un compteur de liens égal à 2. On supprime l'un des deux noms avec rm. Que se passe-t-il ?"
    options: ["Le contenu est supprimé et l'autre nom devient cassé", "Le contenu reste accessible par l'autre nom ; il ne sera libéré que quand le compteur tombera à 0 et qu'aucun processus ne l'aura ouvert", "rm refuse de supprimer", "Les deux noms sont supprimés"]
    answer: 1
    explain: "rm retire une entrée de répertoire et décrémente le compteur de liens. Les données ne sont libérées que lorsqu'il n'y a plus aucun lien ni descripteur ouvert."
  - q: "df -h indique 40 % d'espace utilisé, mais la création de fichiers échoue avec « No space left on device ». Quelle est la cause la plus probable ?"
    options: ["Le disque est en lecture seule", "Toutes les inodes sont consommées, par exemple par des millions de petits fichiers", "Le fichier est trop gros", "Un bug de df"]
    answer: 1
    explain: "Sur ext4, le nombre d'inodes est fixé à la création du système de fichiers. df -i le révèle. Cause classique : une file de sessions ou un cache qui crée des millions de petits fichiers."
  - q: "Pourquoi ne peut-on pas créer un lien physique vers un fichier situé sur une autre partition ?"
    options: ["Par sécurité", "Parce qu'un lien physique pointe vers un numéro d'inode, qui n'a de sens qu'à l'intérieur d'un même système de fichiers", "Parce que les partitions sont chiffrées", "On peut, avec ln -f"]
    answer: 1
    explain: "Chaque système de fichiers a sa propre table d'inodes. Le lien symbolique, lui, contient un chemin texte et peut traverser les systèmes de fichiers."
---

## Le problème de départ

Une alerte tombe : « disque plein sur web-03 ». Ou un collègue te demande où est la configuration de nginx, ou pourquoi un fichier supprimé occupe encore de la place. Pour répondre vite, tu dois savoir **où les choses vivent** sur un Linux et **comment un fichier est réellement stocké**.

## Une seule arborescence

Sous Linux, il n'y a pas de lettres de lecteur. Tout part de la **racine** `/`, et les disques, partitions ou partages réseau sont **montés** quelque part dans cet arbre. Le *Filesystem Hierarchy Standard* (FHS) décrit le rôle de chaque dossier. Toutes les distributions s'en approchent.

| Dossier | Contenu | Ce que tu y fais |
|---|---|---|
| `/etc` | Configuration système, en texte | Modifier, sauvegarder, versionner |
| `/var/log` | Journaux | Lire, surveiller la taille |
| `/var/lib` | État persistant des applications (bases, Docker, paquets) | Sauvegarder, surveiller |
| `/var/cache`, `/var/spool` | Caches régénérables, files d'attente (mail, impression, cron) | Purger si besoin |
| `/home`, `/root` | Dossiers personnels des utilisateurs et de root | |
| `/usr/bin`, `/usr/sbin` | Programmes fournis par la distribution | Ne pas modifier à la main |
| `/usr/lib` | Bibliothèques, et unités systemd livrées par les paquets | |
| `/usr/local` | Logiciels installés **hors** gestionnaire de paquets | Tes binaires compilés ou téléchargés |
| `/opt` | Logiciels tiers autonomes (un dossier par éditeur) | |
| `/srv` | Données servies par ce serveur (sites, dépôts) | |
| `/tmp` | Temporaire, souvent vidé au redémarrage (parfois en RAM) | Ne rien y laisser d'important |
| `/boot` | Noyau, initramfs, chargeur de démarrage | Surveiller la place |
| `/dev` | Fichiers de périphériques (`/dev/sda`, `/dev/null`) | |
| `/proc`, `/sys` | Systèmes de fichiers **virtuels** exposés par le noyau | Lire l'état du système |
| `/run` | Données d'exécution volatiles (PID, sockets), en RAM | |
| `/mnt`, `/media` | Points de montage temporaires et amovibles | |

> [!NOTE]
> Sur les distributions récentes (Ubuntu, Debian, Fedora, RHEL), `/bin`, `/sbin` et `/lib` sont des **liens symboliques** vers `/usr/bin`, `/usr/sbin` et `/usr/lib` : c'est la fusion de `/usr` (*usrmerge*). Vérifie avec `ls -l /bin`.

### Le réflexe pour retrouver un fichier

```bash
dpkg -L openssh-server | grep etc      # fichiers installés par un paquet (Debian/Ubuntu)
rpm -ql openssh-server | grep etc      # équivalent Red Hat
dpkg -S /usr/sbin/sshd                 # quel paquet fournit ce fichier ?
find /etc -name "*.conf" -mmin -60     # fichiers .conf modifiés dans la dernière heure
sudo du -xh --max-depth=1 /var | sort -h | tail   # quels sous-dossiers de /var pèsent le plus ?
```

`/etc` est le dossier le plus important à **sauvegarder et versionner**. Des outils comme `etckeeper` le placent même sous Git automatiquement.

## Les types de fichiers

Le premier caractère de `ls -l` donne le type :

```bash
ls -ld /etc /etc/hostname /bin /dev/sda /dev/null /run/systemd/journal/stdout 2>/dev/null
```

| Caractère | Type | Exemple |
|---|---|---|
| `-` | Fichier régulier | `/etc/hostname` |
| `d` | Répertoire | `/etc` |
| `l` | Lien symbolique | `/bin` sur une distribution usrmerge |
| `b` | Périphérique bloc (accès par blocs, disques) | `/dev/sda`, `/dev/vda` |
| `c` | Périphérique caractère (flux) | `/dev/null`, `/dev/tty` |
| `s` | Socket Unix | `/run/systemd/journal/stdout` |
| `p` | Tube nommé (FIFO) | créé par `mkfifo` |

Les sockets Unix sont partout en DevOps : `/var/run/docker.sock` est le point d'entrée de l'API Docker. Donner l'accès en écriture à ce socket revient à donner root sur la machine.

## Inodes : ce qu'est vraiment un fichier

Sur un système de fichiers comme ext4 ou XFS, un fichier est fait de deux choses séparées :

1. un **inode** : une structure numérotée qui contient les **métadonnées** (type, droits, propriétaire, groupe, taille, dates, nombre de liens) et l'emplacement des **blocs de données** ;
2. une ou plusieurs **entrées de répertoire** : un répertoire n'est qu'une table qui associe des **noms** à des **numéros d'inode**.

```text
 Répertoire /home/alice          Table des inodes          Blocs de données
 ┌──────────────┬───────┐       ┌──────────────────────┐
 │ notes.txt    │ 13245 │──────▶│ inode 13245          │──────▶ "première ligne..."
 │ copie-dure   │ 13245 │──────▶│ -rw-r--r-- alice     │
 │ raccourci    │ 13311 │──┐    │ liens: 2, taille: 31 │
 └──────────────┴───────┘  │    └──────────────────────┘
                           │    ┌──────────────────────┐
                           └───▶│ inode 13311 (lien    │──────▶ "notes.txt"
                                │ symbolique)          │
                                └──────────────────────┘
```

**Le nom du fichier n'est pas dans l'inode.** C'est ce qui rend possibles les liens physiques, et c'est pourquoi renommer un fichier dans le même système de fichiers est instantané, quelle que soit sa taille : seule l'entrée de répertoire change.

```bash
ls -i /etc/hostname          # numéro d'inode
stat /etc/hostname           # Inode, Links, droits, dates
df -i                        # inodes utilisées / libres par système de fichiers
```

> [!WARNING]
> Sur ext4, le nombre d'inodes est **fixé à la création** du système de fichiers. Une application qui crée des millions de petits fichiers (sessions PHP, cache, files de mails) peut épuiser les inodes alors que `df -h` montre de la place libre. Le symptôme est « No space left on device ». Vérifie toujours `df -h` **et** `df -i`. XFS alloue les inodes dynamiquement et est moins exposé.

## Liens physiques et liens symboliques

```bash
cd ~ && echo "contenu original" > original.txt
ln original.txt dur.txt            # lien physique
ln -s original.txt symbolique.txt  # lien symbolique
ls -li original.txt dur.txt symbolique.txt
```

Sortie typique :

```text
13245 -rw-r--r-- 2 alice alice 17 ... dur.txt
13245 -rw-r--r-- 2 alice alice 17 ... original.txt
13311 lrwxrwxrwx 1 alice alice 12 ... symbolique.txt -> original.txt
```

`original.txt` et `dur.txt` ont **le même inode** et un compteur de liens à 2 : ce sont deux noms pour le même fichier. Le lien symbolique a son propre inode et contient simplement le texte `original.txt`.

```bash
rm original.txt
cat dur.txt             # fonctionne : le contenu existe encore
cat symbolique.txt      # erreur : le lien pointe vers un nom qui n'existe plus
ls -l symbolique.txt    # lien "cassé", souvent affiché en rouge
```

| | Lien physique | Lien symbolique |
|---|---|---|
| Pointe vers | Un inode | Un chemin (texte) |
| Autre système de fichiers | Impossible | Possible |
| Vers un répertoire | Interdit | Possible |
| Si la cible est supprimée | Le contenu reste accessible | Le lien est cassé |
| Usage typique | Sauvegardes incrémentales (rsnapshot), déduplication | Versions (`current -> releases/v42`), configs activées |

Les liens symboliques sont omniprésents en exploitation :

```bash
ls -l /etc/nginx/sites-enabled/            # liens vers sites-available
ls -l /etc/systemd/system/multi-user.target.wants/   # services activés = liens
readlink -f /usr/bin/python3                # résout la chaîne jusqu'à la vraie cible
```

> [!TIP]
> Le déploiement par lien symbolique est un classique : chaque version est livrée dans `releases/<date>/`, puis on bascule `current -> releases/<date>` en une opération. Le rollback consiste à repointer le lien vers la version précédente.

## Un fichier supprimé qui prend encore de la place

L'espace d'un fichier n'est libéré que si **le compteur de liens est à 0 et qu'aucun processus ne le garde ouvert**. Cas typique : un log de plusieurs Go supprimé avec `rm` alors que l'application écrit encore dedans. `df` ne bouge pas.

```bash
sudo lsof +L1                    # fichiers ouverts dont le nombre de liens est 0
# Solution : redémarrer ou recharger le service, ou vider sans supprimer :
sudo truncate -s 0 /var/log/app/enorme.log
```

Retiens : pour vider un log ouvert, **tronque-le** (`truncate -s 0` ou `: > fichier`), ne le supprime pas. Tu reverras ce cas dans le lab d'incident.

## À retenir

- Le FHS dit où chercher : config dans `/etc`, logs dans `/var/log`, état dans `/var/lib`, tes logiciels dans `/usr/local` ou `/opt`.
- Le premier caractère de `ls -l` donne le type : `-`, `d`, `l`, `b`, `c`, `s`, `p`.
- Un inode porte les métadonnées et les blocs ; le nom est dans le répertoire.
- Lien physique = même inode, même système de fichiers ; lien symbolique = chemin, peut être cassé.
- « Disque plein » : vérifie `df -h`, `df -i` et `lsof +L1`.
