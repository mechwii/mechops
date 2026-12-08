---
title: "Planifier des tâches : cron, anacron, at et timers systemd"
description: "Lancer un script à heure fixe ou après un délai, de façon fiable : syntaxe cron et ses pièges d'environnement, anacron pour les machines éteintes, at, et timers systemd avec journalisation."
track: bash
order: 7
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Lire et écrire une expression cron, y compris les intervalles et listes"
  - "Éviter les pièges d'environnement de cron (PATH, %, shell, sortie)"
  - "Créer un timer systemd équivalent avec Persistent et RandomizedDelaySec"
  - "Choisir entre cron, anacron, at et systemd selon le besoin"
prerequisites:
  - "bash/06-lab-script-backup"
sources:
  - title: "Parcours Linux (planification et systemd)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "systemd.timer — page de manuel"
    url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html"
  - title: "systemd.time — format des calendriers"
    url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.time.html"
  - title: "crontab(5) — page de manuel"
    url: "https://man7.org/linux/man-pages/man5/crontab.5.html"
videos:
  - title: "Cron et crontab sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+cron+crontab"
    channel: "Xavki"
    lang: fr
  - title: "systemd timers vs cron (search)"
    url: "https://www.youtube.com/results?search_query=systemd+timers+vs+cron+tutorial"
    lang: en
quiz:
  - q: "Que signifie `*/15 9-18 * * 1-5` ?"
    options: ["Toutes les 15 heures en semaine", "Toutes les 15 minutes de 9 h à 18 h 45, du lundi au vendredi", "Le 15 de chaque mois à 9 h et 18 h", "Toutes les 15 minutes, 7 jours sur 7"]
    answer: 1
    explain: "Le champ minute */15 donne 0, 15, 30, 45 ; le champ heure 9-18 inclut 18 h, donc la dernière exécution est à 18 h 45 ; 1-5 couvre lundi à vendredi."
  - q: "Pourquoi `0 2 * * * tar czf /bk/$(date +%F).tgz /data` ne fonctionne-t-il pas dans une crontab ?"
    options: ["cron n'accepte pas tar", "Le caractère % est transformé en retour à la ligne par cron et doit être échappé", "$(...) est interdit", "Il faut un chemin vers bash"]
    answer: 1
    explain: "Dans une crontab, % non échappé termine la commande et le reste est envoyé sur stdin. Écris \\% ou, mieux, appelle un script."
  - q: "Quelle option d'un timer systemd rattrape une exécution manquée pendant que la machine était éteinte ?"
    options: ["OnBootSec", "AccuracySec", "Persistent=true", "WantedBy=timers.target"]
    answer: 2
    explain: "Persistent=true enregistre la dernière exécution sur disque et lance immédiatement le service au démarrage si un déclenchement a été manqué. C'est l'équivalent d'anacron."
---

## Le problème de départ

Ton script de sauvegarde fonctionne parfaitement quand tu le lances à la main. Planifié la nuit, il échoue en silence : `command not found`, fichier vide, ou rien du tout parce que le portable était éteint à 2 h 30. Planifier une tâche, ce n'est pas seulement choisir une heure, c'est garantir **l'environnement d'exécution, la journalisation et le rattrapage**.

## cron : le classique

Le démon `cron` lit chaque minute les tables de planification. Format d'une ligne :

```text
┌───────── minute (0-59)
│ ┌─────── heure (0-23)
│ │ ┌───── jour du mois (1-31)
│ │ │ ┌─── mois (1-12 ou jan-dec)
│ │ │ │ ┌─ jour de la semaine (0-7, 0 et 7 = dimanche, ou mon-sun)
│ │ │ │ │
* * * * * commande
```

| Expression | Signification |
|---|---|
| `30 2 * * *` | tous les jours à 2 h 30 |
| `*/5 * * * *` | toutes les 5 minutes |
| `0 9-18 * * 1-5` | chaque heure pile de 9 h à 18 h, en semaine |
| `0 0 1,15 * *` | le 1er et le 15 du mois à minuit |
| `0 3 * * sun` | le dimanche à 3 h |
| `@reboot` | une fois au démarrage du démon |
| `@daily`, `@hourly`, `@weekly` | raccourcis pour `0 0 * * *`, etc. |

> [!WARNING]
> Si **jour du mois** et **jour de la semaine** sont tous deux restreints, cron exécute la tâche quand **l'un ou l'autre** correspond. `0 0 13 * 5` tourne tous les 13 du mois **et** tous les vendredis, pas seulement le vendredi 13.

Utilise [crontab.guru](https://crontab.guru/) pour vérifier une expression avant de la déployer.

### Où se trouvent les crontabs

| Emplacement | Pour qui | Format |
|---|---|---|
| `crontab -e` | ton utilisateur | 5 champs + commande |
| `sudo crontab -e` | root | 5 champs + commande |
| `/etc/crontab` | système | 5 champs + **utilisateur** + commande |
| `/etc/cron.d/<fichier>` | paquets, Ansible | 5 champs + **utilisateur** + commande |
| `/etc/cron.daily/` etc. | scripts exécutés par `run-parts` | scripts exécutables sans extension |

`crontab -l` liste, `crontab -r` supprime **toute** ta table sans confirmation. Pour de l'automatisation, préfère déposer un fichier dans `/etc/cron.d/` : il se versionne et se déploie facilement.

```text
# /etc/cron.d/relay-backup
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
MAILTO=""
30 2 * * * root /usr/local/bin/backup.sh -d /var/backups/relay -k 14 >>/var/log/relay-backup.log 2>&1
```

> [!NOTE]
> Dans `/etc/cron.d/`, le nom du fichier ne doit contenir que des lettres, chiffres, tirets et underscores : un fichier `relay.backup` ou `relay-backup.cron` est ignoré silencieusement par le cron de Debian/Ubuntu.

### Les pièges de l'environnement cron

cron lance tes commandes avec un environnement minimal :

1. **PATH réduit** (souvent `/usr/bin:/bin`) : un outil dans `/usr/local/bin` ou `~/.local/bin` est introuvable. Mets des chemins absolus ou définis `PATH=` en tête.
2. **`/bin/sh`**, pas Bash : la syntaxe Bash directement dans la crontab échoue. Appelle un script avec son shebang.
3. **Pas de `.bashrc`** : ni alias, ni variables exportées dans ton profil.
4. **`%` est spécial** : il devient un retour à la ligne. `date +%F` doit s'écrire `date +\%F`. Encore une raison de tout mettre dans un script.
5. **La sortie part par mail** à l'utilisateur (`MAILTO`). Sans MTA installé, elle est perdue. Redirige explicitement vers un fichier ou vers `logger`.
6. **Le fuseau horaire** est celui du système, et les changements d'heure peuvent sauter ou doubler une exécution entre 2 h et 3 h. Évite cette plage pour les tâches critiques.

Pour reproduire l'environnement cron et déboguer :

```bash
env -i HOME="$HOME" PATH=/usr/bin:/bin SHELL=/bin/sh /bin/sh -c '/usr/local/bin/backup.sh -h'
grep CRON /var/log/syslog | tail          # Debian/Ubuntu avec rsyslog
journalctl -u cron --since today          # cron.service (crond sur RHEL)
```

## anacron : pour les machines qui dorment

cron ne rattrape rien : si la machine est éteinte à l'heure dite, la tâche est perdue. **anacron** raisonne en périodes (jours) : au démarrage, il regarde si chaque tâche a tourné dans sa période et la lance sinon. Sur Debian/Ubuntu, ce sont les dossiers `/etc/cron.daily`, `weekly` et `monthly` qui passent par anacron quand il est installé.

```text
# /etc/anacrontab
# période(jours)  délai(min)  identifiant      commande
1                 10          relay-backup     /usr/local/bin/backup.sh -d /var/backups/relay
```

La date de dernière exécution est stockée dans `/var/spool/anacron/<identifiant>`. anacron ne sait pas viser une heure précise.

## at : une seule fois, plus tard

```bash
sudo apt install -y at && sudo systemctl enable --now atd
echo "/usr/local/bin/backup.sh -d /tmp/bk /etc" | at now + 10 minutes
at 23:30 tomorrow <<< "systemctl restart relay"
atq            # file d'attente
atrm 3         # annule le job 3
```

Pratique pour une maintenance ponctuelle (« redémarre le service cette nuit »). `at` conserve l'environnement et le répertoire courant du moment de la soumission.

## Les timers systemd : le choix moderne

Un timer systemd est un couple de fichiers : un **service** (quoi faire) et un **timer** (quand le faire).

```ini
# /etc/systemd/system/relay-backup.service
[Unit]
Description=Sauvegarde des données relay

[Service]
Type=oneshot
ExecStart=/usr/local/bin/backup.sh -d /var/backups/relay -k 14 /srv/relay
Nice=10
IOSchedulingClass=idle
```

```ini
# /etc/systemd/system/relay-backup.timer
[Unit]
Description=Sauvegarde quotidienne de relay

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true
RandomizedDelaySec=15min

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now relay-backup.timer
systemctl list-timers relay-backup.timer          # prochaine et dernière exécution
sudo systemctl start relay-backup.service         # lancer tout de suite pour tester
journalctl -u relay-backup.service -n 50          # toute la sortie, horodatée
systemctl status relay-backup.service             # code de sortie du dernier passage
```

Le format `OnCalendar` est riche, et `systemd-analyze` le valide :

```bash
systemd-analyze calendar 'Mon..Fri 09..18:00/15'   # toutes les 15 min en heures ouvrées
systemd-analyze calendar 'daily' 'weekly' '*-*-01 04:00'
```

D'autres déclencheurs existent : `OnBootSec=5min` (après le démarrage), `OnUnitActiveSec=1h` (une heure après la dernière activation), utiles pour des tâches à intervalle relatif.

> [!TIP]
> Les timers utilisateur fonctionnent aussi sans root : fichiers dans `~/.config/systemd/user/` et commandes `systemctl --user`. Pour qu'ils tournent sans session ouverte, active `loginctl enable-linger $USER`.

## Comparatif

| Critère | cron | anacron | at | timer systemd |
|---|---|---|---|---|
| Récurrent | oui | oui (jours) | non | oui |
| Précision | minute | jour | minute | seconde |
| Rattrape les exécutions manquées | non | oui | non | oui (`Persistent`) |
| Logs | à rediriger soi-même | idem | mail | journald automatiquement |
| Empêche le chevauchement | non (`flock`) | oui | non | oui (une unité ne tourne qu'une fois) |
| Limites de ressources | non | non | non | oui (cgroups : `CPUQuota`, `MemoryMax`) |
| Dépendances (réseau, montage) | non | non | non | oui (`After=`, `Requires=`) |
| Simplicité | très simple | simple | très simple | deux fichiers |

En pratique : **timer systemd** pour tout ce qui compte sur un serveur moderne, **cron** pour une tâche simple ou sur un système sans systemd (conteneurs, certains NAS), **at** pour un one-shot, **anacron** pour un poste qui s'éteint.

> [!IMPORTANT]
> Quel que soit l'outil, une tâche planifiée doit être **surveillée** : un code de sortie non nul doit produire une alerte. Avec systemd, `OnFailure=notify@%n.service` dans `[Unit]` déclenche une unité de notification. On retrouvera ce principe avec les *dead man's switch* dans la piste observabilité.

## À retenir

- Cinq champs : minute, heure, jour du mois, mois, jour de semaine ; jour du mois et jour de semaine se combinent par OU.
- cron tourne avec un PATH minimal, `/bin/sh` et sans profil ; `%` doit être échappé : appelle un script avec des chemins absolus.
- anacron et `Persistent=true` rattrapent les exécutions manquées ; cron non.
- Un timer systemd = un `.service` oneshot + un `.timer` ; `systemctl list-timers` et `journalctl -u` donnent l'état et les logs.
- Toute tâche planifiée doit journaliser et alerter en cas d'échec.
