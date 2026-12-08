---
title: "Conteneurs et machines virtuelles : ce qui se passe vraiment"
description: "Un conteneur n'est qu'un processus Linux isolé : namespaces, cgroups et système de fichiers en couches, comparés aux VM, puis standardisés par l'OCI. Démo avec unshare."
track: docker
order: 1
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Expliquer la différence d'isolation entre une VM et un conteneur"
  - "Citer les principaux namespaces Linux et ce que chacun isole"
  - "Limiter la mémoire d'un processus avec les cgroups v2"
  - "Reproduire un mini-conteneur à la main avec unshare"
  - "Situer le rôle des spécifications OCI (image, runtime, distribution)"
prerequisites:
  - "demarrer/04-lab-poste-de-travail"
sources:
  - title: "Parcours Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/parcours/"
    author: "Stéphane Robert"
  - title: "man 7 namespaces"
    url: "https://man7.org/linux/man-pages/man7/namespaces.7.html"
  - title: "Docker Docs — What is a container?"
    url: "https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/"
  - title: "Open Container Initiative"
    url: "https://opencontainers.org/"
videos:
  - title: "Namespaces et cgroups expliqués (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+namespaces+cgroups+conteneur"
    channel: "Xavki"
    lang: fr
  - title: "Containers from scratch (search)"
    url: "https://www.youtube.com/results?search_query=liz+rice+containers+from+scratch"
    lang: en
quiz:
  - q: "Que voit un processus lancé avec unshare --pid --fork --mount-proc quand il exécute ps ?"
    options: ["Tous les processus de l'hôte", "Uniquement les processus de son propre namespace PID, lui-même avec le PID 1", "Rien, ps est interdit dans un namespace", "Les processus des autres conteneurs"]
    answer: 1
    explain: "Le namespace PID donne une nouvelle numérotation. Avec --mount-proc, /proc est remonté pour refléter ce namespace : le shell y apparaît comme PID 1."
  - q: "Quel mécanisme empêche un conteneur de consommer toute la RAM de l'hôte ?"
    options: ["Le namespace mnt", "Le namespace user", "Les cgroups", "OverlayFS"]
    answer: 2
    explain: "Les namespaces isolent ce que le processus voit ; les cgroups limitent ce qu'il consomme (mémoire, CPU, PIDs, I/O)."
  - q: "Pourquoi un conteneur Linux ne peut-il pas tourner nativement sur un noyau Windows ou macOS ?"
    options: ["Parce que l'image est trop grosse", "Parce qu'il partage le noyau de l'hôte et attend des appels système Linux", "Parce que Docker est interdit sur macOS", "Parce que les cgroups sont payants"]
    answer: 1
    explain: "Un conteneur n'embarque pas de noyau. Docker Desktop fait donc tourner une petite VM Linux en arrière-plan pour fournir ce noyau."
  - q: "Que normalise l'OCI Runtime Specification ?"
    options: ["Le format des Dockerfile", "La façon de configurer et lancer un conteneur à partir d'un bundle (config.json + rootfs)", "Les quotas de Docker Hub", "Le format des fichiers Compose"]
    answer: 1
    explain: "La runtime-spec décrit le bundle et le cycle de vie d'un conteneur. runc en est l'implémentation de référence. L'image-spec et la distribution-spec couvrent le reste."
---

## Le problème de départ

« Ça marche sur ma machine. » Ton application Python a besoin d'une version précise de l'interpréteur, de trois bibliothèques système et d'une variable d'environnement. Sur le serveur, la version de Python diffère, une bibliothèque manque, et un autre service utilise déjà le port 8080. Pendant des années, la réponse a été la **machine virtuelle** : un OS complet par application. C'est robuste, mais lourd : des centaines de Mo de RAM pour un noyau et des services dont tu n'as pas besoin, et des démarrages qui se comptent en dizaines de secondes.

Le conteneur répond au même besoin (empaqueter une application avec ses dépendances et l'isoler) avec une idée beaucoup plus légère : **ne pas virtualiser le matériel, mais isoler des processus sur un noyau partagé**.

## Le modèle mental : un conteneur est un processus

Retiens cette phrase, elle t'évitera beaucoup de confusion : **un conteneur, c'est un processus Linux ordinaire auquel le noyau ment**. Il lui fait croire qu'il est seul sur la machine, avec son propre nom d'hôte, sa propre arborescence de fichiers, sa propre pile réseau, et il plafonne ce qu'il peut consommer.

```text
        Machines virtuelles                       Conteneurs
 ┌──────────┐ ┌──────────┐ ┌──────────┐   ┌─────────┐ ┌─────────┐ ┌─────────┐
 │  App A   │ │  App B   │ │  App C   │   │  App A  │ │  App B  │ │  App C  │
 │ libs     │ │ libs     │ │ libs     │   │  libs   │ │  libs   │ │  libs   │
 │ OS invité│ │ OS invité│ │ OS invité│   └─────────┘ └─────────┘ └─────────┘
 │ (noyau)  │ │ (noyau)  │ │ (noyau)  │   ┌─────────────────────────────────┐
 └──────────┘ └──────────┘ └──────────┘   │   Moteur (dockerd, containerd)  │
 ┌──────────────────────────────────────┐ ├─────────────────────────────────┤
 │ Hyperviseur (KVM, Hyper-V, ESXi)     │ │ Noyau Linux de l'hôte (partagé) │
 ├──────────────────────────────────────┤ ├─────────────────────────────────┤
 │ Matériel                             │ │ Matériel                        │
 └──────────────────────────────────────┘ └─────────────────────────────────┘
```

| Critère | Machine virtuelle | Conteneur |
|---|---|---|
| Frontière d'isolation | Matériel virtualisé, noyau dédié | Fonctions du noyau partagé |
| Démarrage | Secondes à minutes (boot d'un OS) | Millisecondes (fork + exec) |
| Empreinte | Centaines de Mo minimum | Celle du processus |
| OS invité | Au choix (Windows sur Linux possible) | Même noyau que l'hôte |
| Surface d'attaque | Hyperviseur, réduite | Noyau entier, plus large |
| Usage typique | Multi-locataires hostiles, OS différents | Empaqueter et déployer des applications |

Les deux ne s'opposent pas : en production, tes conteneurs tournent presque toujours **dans** des VM (instances cloud, nœuds Kubernetes). Et sur macOS ou Windows, Docker Desktop lance une petite VM Linux, car un conteneur Linux a besoin d'un noyau Linux.

## Brique 1 : les namespaces (ce que le processus voit)

Un namespace enveloppe une ressource globale du noyau et en donne une vue privée aux processus qui y appartiennent.

| Namespace | Isole | Effet visible dans un conteneur |
|---|---|---|
| `pid` | Numérotation des processus | Ton application est PID 1 |
| `mnt` | Points de montage | Arborescence de fichiers propre |
| `net` | Interfaces, routes, ports, iptables | Sa propre `eth0`, son propre `localhost` |
| `uts` | Nom d'hôte et domaine | `hostname` différent de l'hôte |
| `ipc` | Files de messages, mémoire partagée | Pas d'accès aux segments IPC de l'hôte |
| `user` | UID et GID | root dans le conteneur, utilisateur normal dehors |
| `cgroup` | Vue de l'arborescence des cgroups | Le conteneur se voit à la racine |
| `time` | Horloges monotone et de démarrage | Rarement utilisé par Docker |

Tu peux voir les namespaces de n'importe quel processus :

```bash
ls -l /proc/$$/ns
# lrwxrwxrwx ... mnt -> 'mnt:[4026531841]'
# lrwxrwxrwx ... net -> 'net:[4026531840]'
# ...
```

Deux processus qui affichent le même numéro partagent le namespace.

## Brique 2 : les cgroups (ce que le processus consomme)

Les *control groups* regroupent des processus et leur appliquent des limites et une comptabilité : mémoire, CPU, nombre de PIDs, débit disque. Les distributions récentes utilisent les **cgroups v2**, une hiérarchie unique montée sur `/sys/fs/cgroup`.

```bash
stat -fc %T /sys/fs/cgroup     # cgroup2fs = cgroups v2
cat /proc/self/cgroup          # 0::/user.slice/... (le cgroup de ton shell)
```

Quand tu lances `docker run --memory 256m`, Docker écrit simplement `268435456` dans le fichier `memory.max` du cgroup du conteneur. Si le processus dépasse, le noyau déclenche l'**OOM killer** à l'intérieur de ce cgroup, et seulement là.

## Brique 3 : un système de fichiers en couches

Il reste à donner au processus une arborescence complète (un `/bin`, un `/usr/lib`...) sans copier un OS entier pour chaque conteneur. Docker utilise un **union filesystem**, aujourd'hui **OverlayFS** (pilote `overlay2`) : plusieurs répertoires en lecture seule (les couches de l'image) sont superposés, avec une couche inscriptible au-dessus propre au conteneur.

```text
 merged (ce que voit le conteneur)
   ▲
 upperdir   ← couche RW du conteneur (copy-on-write)
 lowerdir 3 ← couche image : COPY app/
 lowerdir 2 ← couche image : RUN pip install
 lowerdir 1 ← couche image : debian slim
```

Dix conteneurs lancés depuis la même image partagent les mêmes couches en lecture seule sur le disque. Seules leurs modifications sont écrites dans leur `upperdir`. On y revient en détail dans la leçon sur les images.

## Démo : un conteneur à la main avec unshare

Fais cette démo sur une **VM Linux** (Multipass, Vagrant) ou sur l'environnement Ubuntu gratuit de [Killercoda](https://killercoda.com/playgrounds/scenario/ubuntu). Pas sur macOS : `unshare` est un outil Linux.

```bash
# Nouveau namespace PID, UTS, réseau et montage ; /proc remonté pour refléter le PID ns
sudo unshare --pid --fork --mount-proc --uts --net --mount bash

hostname mini-conteneur   # ne touche que le namespace UTS
hostname                  # mini-conteneur
ps aux                    # bash est PID 1, presque rien d'autre
ip link                   # seulement lo, et DOWN : aucune connectivité
exit
hostname                  # l'hôte n'a pas changé
```

Ajoute une limite mémoire avec un cgroup v2 créé à la main :

```bash
sudo mkdir /sys/fs/cgroup/demo
echo 50M | sudo tee /sys/fs/cgroup/demo/memory.max
echo 0   | sudo tee /sys/fs/cgroup/demo/memory.swap.max

# Place ton shell courant dans le cgroup, puis alloue 200 Mo
echo $$ | sudo tee /sys/fs/cgroup/demo/cgroup.procs
python3 -c "x = 'a' * (200 * 1024 * 1024)"
# Killed : l'OOM killer a frappé dans le cgroup demo
```

Ouvre un nouveau terminal (le shell précédent est piégé dans le cgroup), puis nettoie avec `sudo rmdir /sys/fs/cgroup/demo` une fois le shell fermé. Variante plus propre avec systemd : `sudo systemd-run --scope -p MemoryMax=50M -p MemorySwapMax=0 python3 -c "x = 'a' * (200 * 1024 * 1024)"`.

> [!NOTE]
> Si `memory.max` n'existe pas dans le nouveau répertoire, le contrôleur mémoire n'est pas délégué à ce niveau. Vérifie `cat /sys/fs/cgroup/cgroup.subtree_control` ; il doit contenir `memory`.

Il ne manque plus qu'un `chroot` (ou mieux, `pivot_root`) vers un rootfs extrait d'une image, une paire d'interfaces `veth` reliée à un bridge et un profil de restriction des appels système. C'est exactement ce que fait **runc** à ta place, à partir d'un fichier de configuration.

## L'OCI : des standards pour ne pas dépendre de Docker

En 2015, Docker et d'autres acteurs créent l'**Open Container Initiative** pour normaliser trois choses :

| Spécification | Ce qu'elle définit | Exemple d'implémentation |
|---|---|---|
| **image-spec** | Format d'une image : manifeste, configuration, couches tar, index multi-architecture | Images produites par `docker build`, Buildah, kaniko |
| **runtime-spec** | Un *bundle* (`config.json` + `rootfs/`) et le cycle de vie create/start/kill/delete | runc, crun, youki, gVisor (runsc) |
| **distribution-spec** | L'API HTTP des registres (`/v2/...`) | Docker Hub, GHCR, Harbor, Distribution |

Conséquence pratique : une image construite avec Docker tourne avec Podman, containerd ou Kubernetes, et se pousse sur n'importe quel registre conforme. « Docker » n'est qu'un outil parmi d'autres autour d'un format ouvert.

> [!WARNING]
> Un conteneur n'est **pas** une frontière de sécurité aussi forte qu'une VM. Tous les conteneurs partagent le même noyau : une faille noyau exploitable depuis un conteneur compromet l'hôte. Pour héberger du code non fiable, on ajoute une couche (gVisor, Kata Containers, microVM Firecracker).

## Les pièges classiques

- **Croire qu'un conteneur est une mini-VM** : on n'y lance pas `systemd`, `sshd` et cron. Un conteneur = un processus principal. Quand il meurt, le conteneur s'arrête.
- **Oublier que root dans le conteneur est root sur l'hôte** quand le namespace `user` n'est pas utilisé (le cas par défaut avec Docker). La leçon sécurité y revient.
- **Penser qu'on peut lancer une image Windows sur un hôte Linux** : le noyau est partagé, l'image doit cibler le même OS (et la même architecture CPU, sauf émulation).

## À retenir

- Un conteneur est un processus isolé par des **namespaces** (ce qu'il voit) et limité par des **cgroups** (ce qu'il consomme).
- Son système de fichiers vient de **couches en lecture seule** superposées par OverlayFS, plus une couche inscriptible.
- Une VM virtualise le matériel et embarque son noyau ; un conteneur partage le noyau de l'hôte, d'où sa légèreté et sa frontière plus faible.
- `unshare` et `/sys/fs/cgroup` suffisent à fabriquer un mini-conteneur : Docker automatise et standardise ces briques.
- L'**OCI** normalise images, runtime et registres : ton image n'est pas prisonnière de Docker.
