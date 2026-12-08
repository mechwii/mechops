---
title: "Processus, signaux, priorités, jobs et /proc"
description: "Comprendre le cycle de vie d'un processus Linux, lire ps et top comme un administrateur, envoyer le bon signal, ajuster les priorités, gérer les jobs du shell et explorer /proc."
track: linux
order: 7
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Expliquer fork, exec, PID, PPID et les états d'un processus"
  - "Trouver et trier les processus avec ps, pgrep, top et htop"
  - "Choisir entre SIGTERM, SIGKILL, SIGHUP et SIGINT et les envoyer avec kill et pkill"
  - "Ajuster la priorité CPU et IO avec nice, renice et ionice"
  - "Lire l'état d'un processus dans /proc/PID"
prerequisites:
  - linux/05-permissions
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Exploitation des serveurs Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/parcours/"
    author: "Stéphane Robert"
  - title: "man 7 signal"
    url: "https://man7.org/linux/man-pages/man7/signal.7.html"
  - title: "man 5 proc"
    url: "https://man7.org/linux/man-pages/man5/proc.5.html"
videos:
  - title: "Processus et signaux sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+linux+processus+kill+signaux"
    channel: "Xavki"
    lang: fr
  - title: "Linux processes and signals explained (search)"
    url: "https://www.youtube.com/results?search_query=linux+processes+signals+explained+fork+exec"
    lang: en
quiz:
  - q: "Pourquoi envoyer SIGTERM avant SIGKILL ?"
    options: ["SIGTERM est plus rapide", "SIGTERM peut être intercepté : le programme ferme proprement ses fichiers et connexions ; SIGKILL le tue immédiatement sans nettoyage", "SIGKILL ne fonctionne pas sur les services", "C'est une convention sans effet"]
    answer: 1
    explain: "SIGKILL (9) ne peut être ni intercepté ni ignoré : risque de fichiers corrompus, de verrous orphelins, de transactions coupées. On l'utilise seulement si SIGTERM ne suffit pas après un délai."
  - q: "Un processus est en état Z dans ps. Que faut-il faire ?"
    options: ["kill -9 sur son PID", "Il est déjà mort : c'est son parent qui doit récupérer son code de sortie ; on corrige ou redémarre le parent", "Redémarrer le serveur immédiatement", "Augmenter la RAM"]
    answer: 1
    explain: "Un zombie n'utilise plus ni CPU ni mémoire, seulement une entrée dans la table des processus. Il disparaît quand le parent appelle wait(), ou quand le parent meurt et que PID 1 l'adopte et le récolte."
  - q: "Quelle valeur de nice donne la priorité CPU la plus FAIBLE ?"
    options: ["-20", "0", "10", "19"]
    answer: 3
    explain: "Plus nice est élevé, plus le processus est « gentil » et laisse passer les autres. -20 est la priorité la plus haute, réservée à root."
  - q: "Que signifie un processus en état D ?"
    options: ["Déjà terminé", "En sommeil ininterruptible, généralement en attente d'une entrée/sortie disque ou réseau (NFS)", "En debug", "Démon"]
    answer: 1
    explain: "Un processus en D ne réagit même pas à SIGKILL tant que l'IO n'est pas terminée. Beaucoup de processus en D font grimper le load average sans consommer de CPU : on cherche un problème de stockage."
---

## Le problème de départ

Le serveur rame, le ventilateur hurle, une application ne répond plus, ou un déploiement « bloque » sans rien dire. À chaque fois, la question est la même : **qui tourne, qui consomme quoi, et comment l'arrêter proprement ?** Il faut comprendre ce qu'est un processus, comment on lui parle (les signaux) et où le noyau expose son état.

## Qu'est-ce qu'un processus

Un **processus** est un programme en cours d'exécution : du code, de la mémoire, des fichiers ouverts, un utilisateur, un dossier courant, des variables d'environnement. Le noyau lui attribue un **PID** unique.

Sous Linux, tout processus naît d'un autre par deux appels système :

1. `fork()` : le parent se duplique ; l'enfant reçoit un nouveau PID et son **PPID** pointe vers le parent ;
2. `exec()` : l'enfant remplace son code par celui d'un autre programme.

```text
systemd (PID 1)
 └─ sshd (PID 812)
     └─ sshd: alice (PID 2210)
         └─ bash (PID 2211)          ← tu tapes "ls"
             └─ ls (PID 2290)        ← fork de bash, puis exec de /usr/bin/ls
```

Le **PID 1** (systemd sur la plupart des distributions) est l'ancêtre de tout. Quand un parent meurt, ses enfants orphelins sont **adoptés** par PID 1 (ou par un processus *subreaper*).

```bash
echo $$            # PID de ton shell
echo $PPID         # PID de son parent
pstree -p $$       # arbre depuis ton shell (paquet psmisc)
pstree -p 1 | head -30
```

### Les états

| Code `ps` | État | Signification |
|---|---|---|
| `R` | Running | En cours d'exécution ou prêt à l'être |
| `S` | Sleeping | En attente d'un événement (cas normal de la plupart des démons) |
| `D` | Uninterruptible sleep | En attente d'IO, ne réagit pas aux signaux |
| `T` | Stopped | Suspendu (Ctrl+Z, SIGSTOP) |
| `Z` | Zombie | Terminé, mais son parent n'a pas encore lu son code de sortie |

> [!NOTE]
> Un **zombie** ne consomme ni CPU ni mémoire : c'est une simple ligne dans la table des processus. Tu ne peux pas le tuer, il est déjà mort. Le problème est **son parent**, qui n'appelle pas `wait()`. Quelques zombies sont sans gravité ; des milliers peuvent épuiser les PID disponibles. La solution est de corriger ou redémarrer le parent.

## Observer : ps, pgrep, top, htop

### ps : la photographie

```bash
ps aux                              # tous les processus, format BSD
ps -ef                              # format System V, avec PPID
ps -eo pid,ppid,user,stat,%cpu,%mem,rss,etime,cmd --sort=-%mem | head
ps -o pid,stat,cmd -p 1,$$          # des PID précis
ps -eLf | wc -l                     # nombre de threads sur la machine
```

Colonnes à connaître : `%CPU` (moyenne sur la vie du processus dans `ps`), `RSS` (mémoire physique réellement utilisée, en Ko), `VSZ` (mémoire virtuelle réservée, souvent énorme et peu significative), `STAT` (état, avec des suffixes comme `s` pour leader de session, `+` pour premier plan, `<` pour haute priorité, `N` pour basse).

### pgrep et pidof : trouver un PID

```bash
pgrep -a nginx              # PID et ligne de commande
pgrep -u www-data -c        # nombre de processus de www-data
pidof sshd
```

Évite `ps aux | grep nginx` dans les scripts : la commande `grep` elle-même apparaît dans le résultat.

### top et htop : le film

```bash
top
htop        # sudo apt install -y htop
```

Dans `top` : `P` trie par CPU, `M` par mémoire, `1` détaille chaque cœur, `c` affiche la commande complète, `k` envoie un signal, `q` quitte. La ligne `%Cpu(s)` contient `wa` (*iowait* : CPU inactif en attente de disque) et `st` (*steal* : temps volé par l'hyperviseur, révélateur d'une VM surchargée).

## Les signaux : parler aux processus

Un signal est une notification asynchrone envoyée à un processus. Le processus peut l'**intercepter** (exécuter un gestionnaire), l'**ignorer**, ou subir l'**action par défaut**.

| Signal | Numéro | Défaut | Usage |
|---|---|---|---|
| `SIGHUP` | 1 | Terminer | Par convention, « relis ta configuration » pour beaucoup de démons (nginx, sshd) |
| `SIGINT` | 2 | Terminer | Ctrl+C dans le terminal |
| `SIGQUIT` | 3 | Terminer + core dump | Ctrl+\ |
| `SIGKILL` | 9 | Terminer | **Ni interceptable ni ignorable** : mort immédiate |
| `SIGTERM` | 15 | Terminer | Demande polie d'arrêt, défaut de `kill` et de systemd |
| `SIGSTOP` | 19 | Suspendre | Non interceptable |
| `SIGTSTP` | 20 | Suspendre | Ctrl+Z |
| `SIGCONT` | 18 | Reprendre | Reprend un processus suspendu |
| `SIGUSR1/2` | 10/12 | Terminer | Usage défini par l'application (rouvrir les logs, dump d'état) |

Les numéros indiqués sont ceux de x86_64 et ARM ; utilise de préférence les **noms**, qui sont portables.

```bash
kill -l                           # liste des signaux
kill 4242                         # SIGTERM par défaut
sudo kill -HUP "$(cat /run/nginx.pid)"        # recharge nginx via son PID maître (préfère systemctl reload)
pkill -TERM -u bob python         # tous les python de bob
killall -s TERM gunicorn          # par nom exact
```

### La bonne séquence d'arrêt

```bash
kill -TERM 4242
sleep 10
kill -0 4242 2>/dev/null && kill -KILL 4242    # kill -0 teste l'existence sans rien envoyer
```

C'est exactement ce que fait systemd : `SIGTERM`, puis `SIGKILL` après `TimeoutStopSec` (90 secondes par défaut).

> [!WARNING]
> `kill -9` en premier réflexe est une mauvaise habitude. Une base de données tuée en `SIGKILL` doit rejouer son journal au redémarrage ; une application peut laisser des fichiers temporaires, des verrous ou des transactions à moitié écrites. Pour un service géré par systemd, utilise `systemctl stop` ou `systemctl kill`, pas `kill` directement : sinon systemd peut le relancer aussitôt.

## Priorités : nice, renice, ionice

L'ordonnanceur partage le CPU en tenant compte de la valeur **nice**, de `-20` (prioritaire) à `19` (très gentil). Par défaut : 0. Seul root peut baisser la valeur.

```bash
nice -n 10 tar czf /tmp/sauvegarde.tgz /srv/data      # lancer une tâche lourde en basse priorité
renice -n 15 -p 4242                                   # ajuster un processus en cours
ionice -c 3 -p 4242                                    # classe "idle" : n'utilise le disque que s'il est libre
nice -n 19 ionice -c 3 rsync -a /srv/ /backup/         # sauvegarde la plus discrète possible
```

Pour un service, on règle cela dans l'unité systemd (`Nice=`, `IOSchedulingClass=`, et plus finement `CPUWeight=` via les cgroups).

## Jobs : avant-plan et arrière-plan

Le shell peut gérer plusieurs tâches :

```bash
sleep 300            # bloque le terminal
# Ctrl+Z             -> [1]+ Stopped  sleep 300
bg                   # reprend en arrière-plan
jobs -l              # liste des jobs du shell courant
fg %1                # ramène au premier plan
sleep 600 &          # lance directement en arrière-plan
kill %2              # signal à un job par son numéro
```

Un job en arrière-plan **meurt quand tu fermes la session SSH** (il reçoit `SIGHUP`). Pour une tâche longue :

- `nohup commande > sortie.log 2>&1 &` : ignore `SIGHUP` ;
- `tmux` ou `screen` : une session que tu détaches et retrouves plus tard (la meilleure option en pratique) ;
- `systemd-run --unit=import-donnees commande` : en faire un vrai service temporaire, avec ses logs dans journald.

## /proc : le noyau à livre ouvert

`/proc` est un système de fichiers virtuel : rien n'est sur le disque, chaque lecture interroge le noyau. Chaque processus y a un dossier `/proc/<PID>/`.

```bash
PID=$(pidof -s sshd)
sudo cat /proc/$PID/status | grep -E 'Name|State|PPid|Uid|VmRSS|Threads'
sudo tr '\0' ' ' < /proc/$PID/cmdline; echo        # ligne de commande exacte
sudo ls -l /proc/$PID/cwd /proc/$PID/exe           # dossier courant, binaire
sudo ls -l /proc/$PID/fd | head                    # descripteurs de fichiers ouverts
sudo cat /proc/$PID/limits | grep -i "open files"  # limites (ulimit) appliquées
sudo tr '\0' '\n' < /proc/$PID/environ | head      # variables d'environnement
```

Et à l'échelle du système :

```bash
cat /proc/loadavg           # charge 1/5/15 min, processus actifs/total, dernier PID
grep -E 'MemTotal|MemAvailable' /proc/meminfo
cat /proc/sys/kernel/pid_max
```

> [!TIP]
> `/proc/<PID>/fd` est un outil de diagnostic redoutable : un processus qui atteint « Too many open files » y montrera des milliers de liens, et un fichier supprimé mais encore ouvert y apparaît avec la mention `(deleted)`.

## À retenir

- Tout processus naît par `fork` + `exec` ; PID 1 adopte les orphelins ; un zombie se règle par son parent.
- `ps -eo ... --sort`, `pgrep -a`, `top`/`htop` : savoir trier par CPU et par mémoire (RSS).
- `SIGTERM` d'abord, `SIGKILL` en dernier recours ; `SIGHUP` recharge souvent la configuration.
- `nice`/`ionice` pour les tâches lourdes ; `tmux` ou `systemd-run` pour survivre à la déconnexion.
- `/proc/<PID>/` expose tout : statut, commande, fichiers ouverts, limites, environnement.
