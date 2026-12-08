---
title: "Performance et troubleshooting : méthode USE, CPU, mémoire, disque, réseau, strace et OOM"
description: "Diagnostiquer méthodiquement un serveur lent ou en panne : méthode USE, load average, vmstat, iostat, free, PSI, ss, lsof, strace et OOM killer, avec une checklist des 60 premières secondes."
track: linux
order: 17
kind: lesson
level: expert
duration: 45
objectives:
  - "Appliquer la méthode USE à chaque ressource d'un serveur"
  - "Interpréter load average, vmstat, iostat, free et la pression (PSI)"
  - "Identifier les connexions et fichiers d'un processus avec ss et lsof"
  - "Observer les appels système d'un processus bloqué avec strace"
  - "Reconnaître et expliquer une intervention de l'OOM killer"
prerequisites:
  - linux/07-processus-signaux
  - linux/14-logs-diagnostic
sources:
  - title: "Exploitation des serveurs Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/parcours/"
    author: "Stéphane Robert"
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Brendan Gregg — The USE Method"
    url: "https://www.brendangregg.com/usemethod.html"
  - title: "Linux kernel — Pressure Stall Information"
    url: "https://docs.kernel.org/accounting/psi.html"
  - title: "Google SRE Book — Effective Troubleshooting"
    url: "https://sre.google/sre-book/effective-troubleshooting/"
videos:
  - title: "Diagnostic de performance Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=linux+performance+diagnostic+vmstat+iostat"
    lang: fr
  - title: "Linux performance analysis in 60 seconds (search)"
    url: "https://www.youtube.com/results?search_query=brendan+gregg+linux+performance+analysis"
    lang: en
quiz:
  - q: "Un serveur 4 cœurs affiche un load average de 12, mais top montre un CPU à 15 % d'utilisation et un wa élevé. Quelle est la piste principale ?"
    options: ["Le CPU est saturé", "Des processus en attente d'IO (état D) : le load Linux compte aussi l'attente disque, cherche du côté du stockage", "Un bug de top", "La mémoire est pleine"]
    answer: 1
    explain: "Sous Linux, le load average inclut les processus en sommeil ininterruptible. iostat -x et la colonne b de vmstat confirmeront une saturation disque ou un NFS bloqué."
  - q: "free -h affiche 150 Mo en « free » mais 5 Go en « available ». Le serveur manque-t-il de mémoire ?"
    options: ["Oui, il faut ajouter de la RAM", "Non : le noyau utilise la mémoire libre comme cache disque, récupérable à la demande ; c'est available qu'il faut regarder", "Oui, il faut vider le cache avec drop_caches", "Impossible à dire"]
    answer: 1
    explain: "« Free » proche de zéro est normal. Les vrais signaux de manque : available faible, swap qui augmente activement (si/so dans vmstat), pression mémoire (PSI) et OOM kills."
  - q: "Dans la méthode USE, que mesure la « saturation » ?"
    options: ["Le pourcentage de temps où la ressource est occupée", "Le travail en attente que la ressource ne peut pas encore traiter (file d'attente)", "Le nombre d'erreurs", "La capacité totale"]
    answer: 1
    explain: "Utilisation = temps occupé, Saturation = file d'attente (run queue, avgqu-sz, retransmissions), Errors = erreurs. Une ressource peut être saturée bien avant 100 % d'utilisation moyenne."
  - q: "Un processus semble figé sans consommer de CPU. Quel outil montre sur quel appel système il est bloqué ?"
    options: ["df", "strace -p PID", "free", "uptime"]
    answer: 1
    explain: "strace -p affiche l'appel en cours (par exemple un connect() vers une base injoignable ou un read() sur un socket). cat /proc/PID/stack (root) et /proc/PID/wchan donnent aussi l'endroit où il attend dans le noyau."
---

## Le problème de départ

« Le site est lent. » C'est le pire ticket qui soit : pas d'erreur, pas de message, juste une impression. Le débutant ouvre `top`, voit un chiffre qui lui paraît élevé et redémarre un service au hasard. Le professionnel suit une **méthode** qui couvre toutes les ressources dans un ordre fixe, élimine les hypothèses une à une, et **note** ce qu'il observe. Cette leçon te donne la méthode et les outils.

## La méthode USE

Formalisée par Brendan Gregg : pour **chaque ressource**, vérifie trois choses.

- **U**tilisation : quelle part du temps la ressource est-elle occupée ?
- **S**aturation : y a-t-il du travail **en attente** qu'elle ne peut pas traiter ?
- **E**rreurs : y a-t-il des erreurs ?

| Ressource | Utilisation | Saturation | Erreurs |
|---|---|---|---|
| CPU | `mpstat -P ALL 1`, `top` (us+sy) | `vmstat 1` colonne `r` > nombre de cœurs, load, PSI cpu | `dmesg` (machine check) |
| Mémoire | `free -h` (available) | `vmstat` `si`/`so`, PSI memory, OOM | `dmesg` (OOM, ECC) |
| Disque | `iostat -x 1` `%util` | `aqu-sz`, `r_await`/`w_await`, `vmstat` `b`, PSI io | `dmesg` (I/O error), `smartctl` |
| Réseau | `sar -n DEV 1`, `ip -s link` | retransmissions (`nstat`, `ss -ti`), files de sockets pleines | `ip -s link` (errors, dropped) |
| Limites logicielles | descripteurs ouverts, PID, connexions | files d'attente d'accept (`ss -ltn` Recv-Q) | `Too many open files`, `EAGAIN` |

L'intérêt de USE est d'être **exhaustif** : tu ne t'arrêtes pas au premier chiffre suspect, tu passes toutes les ressources en revue, puis tu creuses celle qui coince.

> [!TIP]
> Avant même la méthode : **qu'est-ce qui a changé ?** Un déploiement, une mise à jour, un pic de trafic, une tâche planifiée ? `journalctl --since`, `/var/log/apt/history.log`, l'historique de la CI. La majorité des incidents suivent un changement.

## Les 60 premières secondes

Une séquence à connaître par cœur en arrivant sur une machine en difficulté (inspirée de la checklist publiée par Netflix) :

```bash
uptime                          # 1. load average : tendance sur 1, 5, 15 min
sudo dmesg -T | tail -20        # 2. erreurs noyau récentes : OOM, I/O, réseau
vmstat 1 5                      # 3. vue d'ensemble CPU, mémoire, swap, IO
mpstat -P ALL 1 3               # 4. un seul cœur saturé ?   (paquet sysstat)
pidstat 1 3                     # 5. quels processus consomment le CPU
iostat -xz 1 3                  # 6. disques : latence, file d'attente, saturation
free -h                         # 7. mémoire disponible
sar -n DEV 1 3                  # 8. débit réseau par interface
sar -n TCP,ETCP 1 3             # 9. connexions TCP, retransmissions
top                             # 10. vue globale pour confirmer
```

Installe `sysstat` (`sudo apt install -y sysstat`) sur tous tes serveurs **avant** d'en avoir besoin. Active aussi sa collecte (`sudo systemctl enable --now sysstat`) : `sar` pourra alors te montrer l'historique de la nuit dernière.

## CPU et load average

```bash
uptime
#  10:42:01 up 12 days,  3:11,  2 users,  load average: 7.85, 6.12, 3.40
nproc
cat /proc/pressure/cpu
```

Le **load average** est la moyenne du nombre de processus **en exécution ou prêts** (`R`) **et en attente ininterruptible** (`D`), sur 1, 5 et 15 minutes. Il se lit **relativement au nombre de cœurs** : 8 sur 8 cœurs est soutenu mais acceptable, 8 sur 2 cœurs signifie de la file d'attente. Et comme il inclut l'état `D`, un load élevé avec un CPU peu utilisé pointe vers le **stockage**.

Dans `vmstat 1` :

```text
procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st
 9  0      0 182340  51200 2104320    0    0     2    40 1800 3200 92  6  2  0  0
```

- `r` > nombre de cœurs : saturation CPU ;
- `b` : processus bloqués en IO ;
- `us`/`sy` : temps CPU utilisateur / noyau (un `sy` très élevé évoque beaucoup d'appels système ou de commutations) ;
- `wa` : CPU inactif en attente d'IO ;
- `st` : *steal*, temps pris par l'hyperviseur. Un `st` élevé sur une VM cloud signifie que tu partages un hôte surchargé ou que tu as épuisé des crédits CPU (instances « burstable »).

**PSI** (*Pressure Stall Information*, noyau 4.20+) mesure directement le temps perdu à attendre une ressource :

```text
some avg10=12.50 avg60=8.31 avg300=3.02 total=...
full avg10=0.00  avg60=0.00 avg300=0.00 total=...
```

`some` : part du temps où au moins une tâche attendait cette ressource ; `full` : part du temps où **toutes** attendaient. C'est l'indicateur de saturation le plus direct, disponible aussi par cgroup (`/sys/fs/cgroup/system.slice/relay.service/memory.pressure`).

## Mémoire

```bash
free -h
#               total   used   free  shared  buff/cache  available
# Mem:          3.8Gi  1.9Gi  150Mi    12Mi       1.8Gi      1.7Gi
# Swap:         2.0Gi   20Mi  2.0Gi
ps -eo pid,user,rss,cmd --sort=-rss | head
cat /proc/pressure/memory
```

Linux utilise toute la RAM inutilisée comme **cache disque** : « free » proche de zéro est **normal**. Regarde **available**, l'estimation de ce qui est réellement récupérable. Un peu de swap utilisé n'est pas inquiétant ; un swap **qui bouge** en permanence (`si`/`so` non nuls dans `vmstat`) l'est.

> [!WARNING]
> `echo 3 > /proc/sys/vm/drop_caches` « libère » de la mémoire en vidant le cache : cela ne résout rien, dégrade les performances disque juste après, et masque le diagnostic. Ne le fais pas en production pour « réparer » une alerte mémoire.

### L'OOM killer

Quand le noyau ne peut plus satisfaire une allocation, il choisit un processus à tuer, en fonction d'un score (`/proc/<PID>/oom_score`), généralement le plus gros consommateur.

```bash
sudo dmesg -T | grep -iE "out of memory|oom-kill|killed process"
journalctl -k -g "Out of memory" --since today
cat /proc/$(pidof -s sshd)/oom_score_adj
```

```text
Out of memory: Killed process 23110 (java) total-vm:6012340kB, anon-rss:3120456kB, ...
```

Depuis systemd, les limites sont souvent **par cgroup** : un service qui dépasse son `MemoryMax=` est tué par un OOM « local » (`memory cgroup out of memory`), sans affecter le reste. C'est souhaitable. `systemctl status` affiche alors `Result: oom-kill`. Certaines distributions activent aussi **systemd-oomd**, qui agit plus tôt en se basant sur la pression mémoire (PSI). Pour protéger un processus critique (sshd), on règle `OOMScoreAdjust=-1000` dans son unit.

## Disque

```bash
iostat -xz 1 3
```

```text
Device   r/s    w/s   rkB/s   wkB/s  r_await w_await aqu-sz  %util
vda     2.0  850.0     8.0 54000.0     0.50   38.20  32.40  99.80
```

- `r_await`/`w_await` : latence moyenne en ms. Quelques ms sur SSD, au-delà de dizaines de ms il y a un problème ;
- `aqu-sz` : taille moyenne de la file d'attente (saturation) ;
- `%util` : utile sur un disque unique ; sur un SSD ou un volume cloud qui traite des requêtes en parallèle, 100 % ne signifie pas forcément saturé : la latence fait foi.

Qui écrit ?

```bash
sudo pidstat -d 1 5              # IO par processus
sudo iotop -o                    # équivalent interactif (paquet iotop)
cat /proc/pressure/io
```

Sur le cloud, pense aux **limites d'IOPS et de débit** du volume : un disque cloud plafonne souvent bien avant le matériel, et certains fonctionnent avec des crédits de burst qui s'épuisent.

## Réseau : ss et lsof

`ss` remplace `netstat` :

```bash
ss -tlnp                         # sockets TCP en écoute, avec le processus
ss -tunap                        # toutes les connexions TCP/UDP
ss -s                            # résumé par état
ss -tan state time-wait | wc -l  # nombre de TIME-WAIT
ss -tn state established '( dport = :5432 )'   # connexions vers PostgreSQL
ss -ltn                          # Recv-Q sur un socket en écoute = connexions en attente d'accept
ss -ti dst 10.0.2.21             # détails TCP : rtt, retransmissions, fenêtre
ip -s link show eth0             # erreurs et paquets perdus de l'interface
```

Sur un socket en écoute, une colonne `Recv-Q` non nulle signifie que l'application n'accepte pas les connexions assez vite : elle est saturée ou bloquée, même si le CPU semble calme.

`lsof` liste les fichiers ouverts, et sous Linux, presque tout est fichier :

```bash
sudo lsof -p 1342 | wc -l           # nombre de descripteurs ouverts par un processus
sudo lsof -i :8080                  # qui utilise le port 8080
sudo lsof -u www-data | head
sudo lsof +L1                       # fichiers supprimés encore ouverts (espace disque fantôme)
cat /proc/1342/limits | grep "open files"
```

« Too many open files » se diagnostique en comparant le nombre de descripteurs à la limite, puis se corrige avec `LimitNOFILE=` dans l'unit systemd. Mais une croissance continue des descripteurs est souvent une **fuite** dans l'application : augmenter la limite ne fait que retarder la panne.

## strace : voir ce que fait vraiment un processus

`strace` affiche chaque appel système d'un processus. C'est l'outil ultime quand une application « ne fait rien » ou échoue sans message clair.

```bash
sudo strace -p 1342 -f -tt -T              # s'attacher à un processus en cours (-f : threads)
sudo strace -f -e trace=file,network -o /tmp/trace.txt ./app   # filtrer : fichiers et réseau
sudo strace -c -p 1342                      # résumé : quels appels, combien de temps (Ctrl+C)
strace -e trace=openat ls /nonexistent 2>&1 | tail -3
```

Exemples de ce qu'on y trouve :

```text
connect(5, {sa_family=AF_INET, sin_port=htons(5432), sin_addr=inet_addr("10.0.2.21")}, 16) = -1 ETIMEDOUT
openat(AT_FDCWD, "/etc/relay/config.yml", O_RDONLY) = -1 EACCES (Permission denied)
read(7, <unfinished ...>                       # bloqué en lecture sur le descripteur 7
```

Le premier dit que la base est injoignable, le deuxième pointe le fichier exact et l'erreur, le troisième dit sur quoi le processus attend (identifie le descripteur 7 avec `ls -l /proc/1342/fd/7`).

> [!CAUTION]
> `strace` ralentit fortement le processus tracé (chaque appel système est intercepté). Sur une production chargée, utilise-le brièvement et avec des filtres `-e`. Pour une observation à faible coût, les outils eBPF (`bpftrace`, `bcc` : `execsnoop`, `opensnoop`, `biolatency`) sont l'étape suivante, et `perf top` montre où le CPU passe son temps.

## Mener le diagnostic

1. **Décris le symptôme** de façon mesurable : quelle requête, quelle latence, depuis quand, pour qui.
2. **Cherche le changement** récent.
3. **Méthode USE** sur toutes les ressources, avec les 60 premières secondes.
4. **Formule une hypothèse** et un test qui peut la réfuter. Une hypothèse à la fois.
5. **Atténue d'abord** (redémarrer, basculer, limiter, annuler le déploiement) si l'impact est fort, **puis** cherche la cause racine, en ayant sauvegardé les preuves (sorties de commandes, logs) avant qu'elles disparaissent.
6. **Note tout** avec des horodatages : c'est la matière première du postmortem.

## À retenir

- USE : pour chaque ressource, utilisation, saturation, erreurs ; et toujours « qu'est-ce qui a changé ? ».
- Le load average Linux inclut l'attente disque (état `D`) ; il se lit par rapport au nombre de cœurs.
- Mémoire : regarde `available`, `si`/`so` et PSI ; l'OOM killer laisse sa trace dans les messages noyau.
- `iostat -x` (latence, file), `ss` (écoute, Recv-Q, retransmissions), `lsof` (descripteurs, fichiers supprimés).
- `strace -p` montre l'appel système sur lequel un processus bloque ; à utiliser brièvement en production.
