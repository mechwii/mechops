---
title: "Panorama de Linux : noyau, distributions, shell et philosophie Unix"
description: "Comprendre ce qu'est réellement Linux : le rôle du noyau et de l'espace utilisateur, les familles de distributions serveur, le shell et les principes Unix qui guident tout l'outillage DevOps."
track: linux
order: 1
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Distinguer le noyau, l'espace utilisateur et la distribution"
  - "Comparer les familles Debian/Ubuntu, RHEL/Rocky/Alma et Alpine pour un usage serveur"
  - "Identifier une distribution et sa version sur une machine inconnue"
  - "Expliquer les principes Unix et leur conséquence sur la façon d'administrer"
prerequisites:
  - demarrer/05-lab-homelab-gratuit
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Linux : notions de base"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/fondamentaux/decouvrir-linux/notions/"
    author: "Stéphane Robert"
  - title: "The Linux Command Line (livre gratuit)"
    url: "https://linuxcommand.org/tlcl.php"
  - title: "The Linux Kernel documentation"
    url: "https://docs.kernel.org/"
videos:
  - title: "Linux, c'est quoi ? Noyau et distributions (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+linux+noyau+distribution"
    channel: "Xavki"
    lang: fr
  - title: "Linux for DevOps engineers (search)"
    url: "https://www.youtube.com/results?search_query=linux+for+devops+engineers+full+course"
    lang: en
quiz:
  - q: "Un programme veut lire un fichier sur le disque. Qui accède réellement au matériel ?"
    options: ["Le shell", "Le programme lui-même", "Le noyau, à la demande du programme via un appel système", "systemd"]
    answer: 2
    explain: "Les programmes tournent en espace utilisateur et ne touchent jamais directement le matériel. Ils demandent au noyau via des appels système (open, read...), et le noyau vérifie les droits."
  - q: "Quel fichier est le moyen standard d'identifier la distribution et sa version ?"
    options: ["/etc/hostname", "/etc/os-release", "/proc/version", "/boot/grub/grub.cfg"]
    answer: 1
    explain: "/etc/os-release est standardisé (systemd) et présent sur toutes les distributions modernes, y compris Alpine. /proc/version donne la version du noyau, pas de la distribution."
  - q: "Pourquoi Alpine est-elle si répandue comme image de base de conteneur, mais rare comme OS de serveur classique ?"
    options: ["Elle est payante", "Elle est minuscule (musl, BusyBox), ce qui est idéal en conteneur, mais son écosystème et ses différences avec glibc la rendent moins standard sur serveur", "Elle n'a pas de gestionnaire de paquets", "Elle ne supporte pas x86_64"]
    answer: 1
    explain: "Alpine utilise musl libc et BusyBox, pour une image de quelques Mo. C'est un atout en conteneur, mais certaines applications compilées pour glibc posent problème et le support éditeur est plus rare."
  - q: "Dans la philosophie Unix, pourquoi les fichiers de configuration sont-ils en texte ?"
    options: ["Par manque de bases de données à l'époque", "Pour pouvoir les lire, les comparer, les versionner et les modifier avec des outils génériques", "Pour économiser de la mémoire", "Pour être compatibles Windows"]
    answer: 1
    explain: "Un format texte se lit avec less, se compare avec diff, se versionne avec Git et se modifie avec sed ou Ansible. C'est ce qui rend l'infrastructure as code possible."
---

## Le problème de départ

En production, l'écrasante majorité des serveurs web, des nœuds Kubernetes, des conteneurs et des instances cloud tournent sous Linux. Tout ce que tu feras en DevOps repose dessus : un conteneur, c'est un processus Linux isolé ; un pipeline CI, c'est un script qui tourne dans un Linux ; Ansible, c'est du SSH vers des Linux. Avant d'apprendre des commandes, il faut un **modèle mental** juste de ce qu'est le système.

## Linux, c'est d'abord un noyau

Au sens strict, **Linux est un noyau** (*kernel*), écrit par Linus Torvalds à partir de 1991 et développé aujourd'hui par des milliers de contributeurs. Le noyau :

- gère le **processeur** (ordonnancement des processus) ;
- gère la **mémoire** (mémoire virtuelle, pages, swap) ;
- pilote le **matériel** (disques, cartes réseau) via des pilotes ;
- fournit les **systèmes de fichiers**, la **pile réseau** et la **sécurité** (utilisateurs, droits, namespaces, cgroups).

Tout le reste tourne en **espace utilisateur** et passe par le noyau via des **appels système** :

```text
 ┌───────────────────────────────────────────────┐
 │ Espace utilisateur                            │
 │  bash   nginx   python   sshd   systemd (PID 1)│
 │        │ appels système (open, read, fork...) │
 ├────────▼──────────────────────────────────────┤
 │ Noyau Linux : processus, mémoire, FS, réseau  │
 ├───────────────────────────────────────────────┤
 │ Matériel : CPU, RAM, disques, cartes réseau   │
 └───────────────────────────────────────────────┘
```

```bash
uname -r          # version du noyau, par exemple 6.8.0-xx-generic
uname -m          # architecture : x86_64 ou aarch64
cat /proc/version
```

> [!NOTE]
> C'est ce modèle qui explique les conteneurs : un conteneur n'a **pas** son propre noyau. C'est un groupe de processus qui partagent le noyau de l'hôte, isolés par des namespaces et limités par des cgroups. Tu le verras en détail dans la piste Conteneurs.

## Une distribution, c'est un noyau plus tout le reste

Un noyau seul ne sert à rien. Une **distribution** assemble : le noyau, la bibliothèque C (glibc ou musl), les outils de base (GNU coreutils ou BusyBox), un gestionnaire de démarrage et de services (systemd le plus souvent), un **gestionnaire de paquets** avec ses dépôts, une politique de mises à jour et de sécurité.

### Les familles que tu croiseras en entreprise

| Famille | Distributions | Paquets | Où on la trouve | Cycle de vie |
|---|---|---|---|---|
| **Debian** | Debian, Ubuntu (Server, LTS) | `.deb`, `apt` | Cloud, start-ups, éditeurs, beaucoup d'images Docker | Ubuntu LTS tous les deux ans, maintenance standard de 5 ans, prolongeable |
| **Red Hat** | RHEL, Rocky Linux, AlmaLinux, CentOS Stream, Fedora | `.rpm`, `dnf` | Banques, assurances, grands comptes, éditeurs certifiés | RHEL majeure environ tous les 3 ans, support d'une dizaine d'années |
| **Alpine** | Alpine Linux | `.apk`, `apk` | Images de conteneur minimales | Versions semestrielles, support court |
| **SUSE** | SLES, openSUSE | `.rpm`, `zypper` | Industrie, SAP, en Europe surtout | Long |

Quelques repères :

- **Ubuntu LTS** est la distribution par défaut de la plupart des clouds et le choix de MechOps pour les labs.
- **RHEL** est payant (support et certifications). **Rocky Linux** et **AlmaLinux** sont des reconstructions gratuites et compatibles, très utilisées pour apprendre l'écosystème Red Hat et pour la production sans support éditeur.
- **CentOS Linux** classique est en fin de vie : si tu le croises, c'est une dette à migrer.
- **Alpine** fait quelques Mo grâce à **musl** et **BusyBox**. Excellent en conteneur, mais certains binaires prévus pour glibc ne fonctionnent pas tels quels.

> [!TIP]
> Apprends **les deux grandes familles**. Les commandes système sont à 90 % identiques ; ce qui change surtout, c'est le gestionnaire de paquets, l'emplacement de certains fichiers de configuration (`/etc/default/` côté Debian, `/etc/sysconfig/` côté Red Hat) et la sécurité par défaut (AppArmor côté Ubuntu, SELinux côté RHEL).

### Identifier une machine inconnue

Premier réflexe quand tu te connectes sur un serveur :

```bash
cat /etc/os-release
hostnamectl                 # nom, OS, noyau, architecture, virtualisation
uptime                      # depuis quand, charge
nproc; free -h; df -h /     # CPU, mémoire, disque racine
```

Sortie typique de `/etc/os-release` :

```text
PRETTY_NAME="Ubuntu 24.04.1 LTS"
NAME="Ubuntu"
VERSION_ID="24.04"
ID=ubuntu
ID_LIKE=debian
```

Le champ `ID_LIKE` indique la famille : c'est lui que les scripts et Ansible utilisent pour choisir entre `apt` et `dnf`.

## Le shell : ton interface de travail

Un serveur n'a pas d'interface graphique. Tu le pilotes avec un **shell**, un programme qui lit des commandes, les interprète et lance des processus. Sur la plupart des distributions, c'est **Bash** ; macOS utilise **zsh** par défaut ; Alpine fournit `ash` (BusyBox). Les scripts portables visent **POSIX sh**.

```bash
echo "$SHELL"               # ton shell de connexion
ps -p $$ -o comm=           # le shell en cours d'exécution
type ls cd                  # ls est un programme, cd est interne au shell
```

Une ligne de commande a toujours la même anatomie :

```text
commande  -options  --option-longue=valeur  arguments
   ls       -l          --sort=size           /var/log
```

Le shell fait beaucoup de travail **avant** de lancer la commande : expansion des variables (`$HOME`), des jokers (`*.log`), des sous-commandes (`$(date)`), puis découpage en mots. Comprendre cet ordre t'évitera de nombreux bugs, notamment avec les noms de fichiers contenant des espaces. La piste Shell y est consacrée.

## La philosophie Unix

Linux hérite d'Unix une manière de concevoir les outils, résumée par Doug McIlroy. Ces principes ne sont pas du folklore : ils expliquent pourquoi l'outillage DevOps fonctionne comme il fonctionne.

1. **Un programme fait une seule chose, et la fait bien.** `grep` cherche, `sort` trie, `wc` compte.
2. **Les programmes collaborent.** La sortie de l'un devient l'entrée de l'autre grâce aux **pipes** (`|`).
3. **Le texte est l'interface universelle.** Logs, configs, sorties de commandes : tout est texte.
4. **Tout est fichier** (ou presque). Disques (`/dev/sda`), informations noyau (`/proc/meminfo`), paramètres (`/sys`) se lisent comme des fichiers.

```bash
# Les 5 adresses IP les plus présentes dans un log d'accès, en une ligne
awk '{print $1}' /var/log/nginx/access.log | sort | uniq -c | sort -rn | head -5

# "Tout est fichier" : la mémoire libre et le modèle de CPU
grep MemAvailable /proc/meminfo
grep -m1 "model name" /proc/cpuinfo
```

Conséquence directe pour toi : **une configuration texte se versionne dans Git, se compare avec `diff` et se génère avec Ansible ou Terraform**. L'infrastructure as code est le prolongement naturel de la philosophie Unix.

> [!IMPORTANT]
> Sur un serveur, tu es souvent **root** ou proche de root. Le système ne te demandera presque jamais confirmation. `rm -rf` sur le mauvais chemin, une redirection `>` qui écrase un fichier, un `chmod -R` au mauvais endroit : il n'y a pas de corbeille. D'où l'intérêt des VMs jetables et des snapshots du lab précédent.

## Ce que couvre la piste Linux

Dans l'ordre : premiers pas dans le terminal, arborescence et fichiers, utilisateurs, permissions, processus, paquets, systemd, stockage, LVM et RAID, logs, SSH, performance et diagnostic. Chaque bloc a son lab. À la fin, tu sauras administrer un serveur sans interface graphique, écrire et durcir un service, et mener un diagnostic d'incident jusqu'au postmortem. Ce socle correspond aussi au programme de la certification **LFCS** de la Linux Foundation.

## À retenir

- Linux est un noyau ; une distribution y ajoute bibliothèques, outils, paquets et politique de support.
- Les programmes passent par le noyau via des appels système ; les conteneurs partagent le noyau de l'hôte.
- Deux grandes familles serveur : Debian/Ubuntu (`apt`) et RHEL/Rocky/Alma (`dnf`) ; Alpine pour les conteneurs.
- Premier réflexe sur une machine inconnue : `cat /etc/os-release`, `hostnamectl`, `uptime`, `free -h`, `df -h`.
- La philosophie Unix (petits outils, pipes, texte) est ce qui rend l'automatisation et l'IaC possibles.
