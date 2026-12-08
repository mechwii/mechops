---
title: "Logs et diagnostic : journalctl, /var/log, dmesg, rsyslog et logrotate"
description: "Retrouver vite l'information utile dans les journaux d'un serveur : filtrer journald, lire les fichiers de /var/log et les messages du noyau, configurer la persistance, rsyslog et la rotation des logs."
track: linux
order: 14
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Filtrer le journal par unit, période, priorité, démarrage et champ"
  - "Rendre le journal persistant et limiter sa taille"
  - "Lire les messages du noyau avec dmesg et journalctl -k"
  - "Expliquer le rôle de rsyslog et transférer des logs vers un serveur central"
  - "Écrire une règle logrotate correcte pour une application"
prerequisites:
  - linux/09-systemd
sources:
  - title: "Exploitation des serveurs Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/parcours/"
    author: "Stéphane Robert"
  - title: "systemd : gérer les services"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/exploiter/systemd/"
    author: "Stéphane Robert"
  - title: "man 1 journalctl"
    url: "https://www.freedesktop.org/software/systemd/man/latest/journalctl.html"
  - title: "man 8 logrotate"
    url: "https://man7.org/linux/man-pages/man8/logrotate.8.html"
  - title: "Documentation rsyslog"
    url: "https://www.rsyslog.com/doc/"
videos:
  - title: "journalctl et logs sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+journalctl+logs+linux"
    channel: "Xavki"
    lang: fr
  - title: "Linux logging journalctl rsyslog logrotate (search)"
    url: "https://www.youtube.com/results?search_query=linux+logging+journalctl+rsyslog+logrotate"
    lang: en
quiz:
  - q: "Le serveur a redémarré tout seul cette nuit. Quelle commande montre les derniers messages AVANT ce redémarrage ?"
    options: ["journalctl -b", "journalctl -b -1 -e", "dmesg", "tail /var/log/boot.log"]
    answer: 1
    explain: "-b -1 sélectionne le démarrage précédent, -e saute à la fin. Cela suppose un journal persistant : sinon, il a disparu avec le redémarrage."
  - q: "Quelle est la priorité de journald la plus grave parmi celles-ci ?"
    options: ["warning", "err", "crit", "notice"]
    answer: 2
    explain: "Ordre syslog : emerg (0), alert (1), crit (2), err (3), warning (4), notice (5), info (6), debug (7). -p err affiche err et tout ce qui est plus grave."
  - q: "Une application garde son fichier de log ouvert et ne sait pas le rouvrir. Quelle option logrotate permet d'éviter qu'elle continue d'écrire dans l'ancien fichier renommé ?"
    options: ["compress", "copytruncate", "missingok", "notifempty"]
    answer: 1
    explain: "copytruncate copie le fichier puis le vide sur place, sans changer d'inode. Quelques lignes peuvent être perdues entre la copie et la troncature ; la meilleure solution reste un signal de réouverture via postrotate."
  - q: "Où vérifier en premier si un processus a été tué pour manque de mémoire ?"
    options: ["/var/log/apt/history.log", "Dans les messages du noyau : journalctl -k ou dmesg, en cherchant « Out of memory » ou « oom-kill »", "/etc/fstab", "Dans ~/.bash_history"]
    answer: 1
    explain: "L'OOM killer est un mécanisme du noyau : il journalise le processus choisi, sa mémoire et le contexte dans les messages noyau."
---

## Le problème de départ

« L'application est tombée vers 3 h du matin. » Tu te connectes, et tu as quelques minutes pour comprendre. Les logs sont ta **boîte noire**. Encore faut-il savoir où ils sont, comment filtrer des millions de lignes en quelques secondes, et s'assurer qu'ils existent encore (rotation, redémarrage) au moment où tu en as besoin.

## Deux systèmes qui cohabitent

Sur une distribution moderne, deux chaînes de journalisation coexistent :

```text
 Services systemd (stdout/stderr) ─┐
 Appels syslog() des programmes ───┼──▶ systemd-journald ──▶ journal binaire (/var/log/journal ou /run/log/journal)
 Messages du noyau (kmsg) ─────────┘            │
                                                └──▶ rsyslog (si installé) ──▶ /var/log/syslog, auth.log, ...
                                                                           └──▶ serveur de logs distant
 Applications qui écrivent leurs propres fichiers ──▶ /var/log/nginx/, /var/log/postgresql/ ...
```

- **journald** collecte tout, avec des métadonnées riches (unit, PID, UID, priorité) et un format binaire indexé.
- **rsyslog** (installé par défaut sur Ubuntu et RHEL) écrit des fichiers texte classiques et sait transférer vers un serveur central.
- Certaines applications (nginx, PostgreSQL, Apache) écrivent **leurs propres fichiers**.

## journalctl : filtrer comme un pro

```bash
journalctl -e                               # aller à la fin
journalctl -f                               # suivre en direct
journalctl -u nginx -u php8.3-fpm           # une ou plusieurs units
journalctl -u nginx --since "2026-12-07 02:30" --until "2026-12-07 03:30"
journalctl --since "10 min ago"
journalctl -p err -b                        # erreurs et plus grave, démarrage courant
journalctl -b -1 -e                         # fin du démarrage précédent
journalctl --list-boots                     # liste des démarrages connus
journalctl -k                               # messages du noyau uniquement
journalctl _PID=1342                        # par champ : PID
journalctl _UID=33                          # par utilisateur (33 = www-data sur Debian)
journalctl _COMM=sshd                       # par nom de commande
journalctl -t CRON                          # par identifiant syslog
journalctl -g "timeout|refused" -u relay    # grep intégré (expression régulière)
```

Formats de sortie utiles :

```bash
journalctl -u relay -o cat                  # message seul, idéal pour des logs JSON
journalctl -u relay -o short-iso            # dates ISO 8601
journalctl -u relay -o json -n 1 | python3 -m json.tool   # tous les champs
journalctl -u relay --no-pager | grep -c ERROR             # compter, en script
```

Les champs commençant par `_` sont ajoutés par journald lui-même et ne peuvent pas être falsifiés par l'application : `_PID`, `_UID`, `_SYSTEMD_UNIT`, `_HOSTNAME`. Pour voir tous les champs disponibles : `journalctl -N`.

### Priorités

| Niveau | Nom | Exemple |
|---|---|---|
| 0 | emerg | Système inutilisable |
| 1 | alert | Action immédiate requise |
| 2 | crit | Panne matérielle, condition critique |
| 3 | err | Erreur d'un service |
| 4 | warning | Avertissement |
| 5 | notice | Événement normal mais significatif |
| 6 | info | Information |
| 7 | debug | Débogage |

### Persistance et taille

Si `/var/log/journal/` n'existe pas, journald garde tout **en mémoire** dans `/run/log/journal/` : tout est perdu au redémarrage. Ubuntu active la persistance par défaut, mais certaines images minimales ne le font pas.

```bash
ls -d /var/log/journal /run/log/journal 2>/dev/null
journalctl --disk-usage
```

Configuration par drop-in :

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
sudo tee /etc/systemd/journald.conf.d/50-mechops.conf <<'EOF'
[Journal]
Storage=persistent
SystemMaxUse=1G
SystemKeepFree=2G
MaxRetentionSec=30day
EOF
sudo systemctl restart systemd-journald
journalctl --disk-usage
```

Nettoyage manuel : `sudo journalctl --vacuum-size=500M` ou `--vacuum-time=14d`.

> [!TIP]
> `journalctl --verify` contrôle l'intégrité des fichiers du journal. Après un crash brutal, un fichier corrompu est simplement ignoré et renommé, pas besoin de paniquer.

## /var/log : les fichiers à connaître

| Fichier (Debian/Ubuntu) | Équivalent RHEL | Contenu |
|---|---|---|
| `/var/log/syslog` | `/var/log/messages` | Journal général |
| `/var/log/auth.log` | `/var/log/secure` | Authentifications, sudo, SSH |
| `/var/log/kern.log` | (dans messages) | Noyau |
| `/var/log/dpkg.log`, `/var/log/apt/history.log` | `/var/log/dnf.log` | Installations de paquets |
| `/var/log/cloud-init.log`, `cloud-init-output.log` | idem | Initialisation de l'instance cloud |
| `/var/log/nginx/`, `/var/log/postgresql/` | idem | Logs applicatifs |
| `/var/log/wtmp`, `/var/log/btmp` (binaires) | idem | Connexions réussies (`last`) et échouées (`lastb`) |

```bash
sudo tail -f /var/log/auth.log
sudo grep "Failed password" /var/log/auth.log | awk '{print $(NF-3)}' | sort | uniq -c | sort -rn | head
last -n 10                # dernières connexions
sudo lastb -n 10          # dernières tentatives échouées
zcat -f /var/log/syslog.2.gz | grep -i error | tail     # fichiers déjà compressés par la rotation
```

`zgrep`, `zcat` et `zless` lisent directement les archives `.gz` laissées par logrotate.

## Le noyau : dmesg

Le noyau a son propre tampon circulaire de messages : détection du matériel, erreurs disque, OOM killer, segfaults, problèmes réseau.

```bash
sudo dmesg -T | tail -30             # -T : horodatage lisible
sudo dmesg -T --level=err,warn
sudo dmesg -w                        # suivre
journalctl -k -b -1                  # noyau, démarrage précédent (si persistant)
```

Messages qui doivent t'alerter :

```text
Out of memory: Killed process 2271 (java) total-vm:... anon-rss:...
EXT4-fs error (device vdb1): ...
blk_update_request: I/O error, dev sdb, sector ...
nf_conntrack: table full, dropping packet
python3[1342]: segfault at 0 ip ... error 4
```

> [!NOTE]
> Sur les distributions récentes, `dmesg` exige root (`kernel.dmesg_restrict=1`), car les messages du noyau peuvent révéler des adresses mémoire utiles à un attaquant.

## rsyslog : fichiers texte et centralisation

rsyslog reçoit les messages de journald et les répartit selon des règles `facility.priorité  destination` :

```bash
cat /etc/rsyslog.d/50-default.conf | grep -v '^#' | grep -v '^$'
```

```text
auth,authpriv.*                 /var/log/auth.log
*.*;auth,authpriv.none          -/var/log/syslog
kern.*                          -/var/log/kern.log
```

L'usage le plus important en entreprise : **envoyer les logs vers un serveur central**, pour qu'un attaquant qui prend la machine ne puisse pas effacer ses traces et pour corréler plusieurs serveurs.

```bash
sudo tee /etc/rsyslog.d/90-forward.conf <<'EOF'
# Transfert TCP vers le collecteur central, avec file d'attente sur disque si le collecteur est indisponible
*.* action(type="omfwd" target="logs.interne.exemple" port="514" protocol="tcp"
           queue.type="LinkedList" queue.filename="fwd" queue.saveOnShutdown="on"
           action.resumeRetryCount="-1")
EOF
sudo rsyslogd -N1               # vérifie la configuration
sudo systemctl restart rsyslog
logger -p user.warning "test de transfert depuis $(hostname)"
```

En production, on chiffre ce transport en TLS. Les piles modernes (Loki avec Alloy ou Promtail, Elasticsearch avec Filebeat, Vector, Fluent Bit) lisent directement journald ou les fichiers : tu les verras dans la piste Observabilité.

## logrotate : éviter le disque plein

Sans rotation, un log applicatif grossit jusqu'à remplir le disque. `logrotate` renomme, compresse et supprime les anciens fichiers. Il est lancé chaque jour par un timer systemd (`logrotate.timer`) ou par cron.

```bash
systemctl list-timers logrotate.timer
ls /etc/logrotate.d/
cat /etc/logrotate.d/nginx
```

Règle pour une application maison :

```text
/var/log/relay/*.log {
    daily
    rotate 14
    maxsize 200M
    missingok
    notifempty
    compress
    delaycompress
    create 0640 relay adm
    sharedscripts
    postrotate
        systemctl kill -s HUP relay.service >/dev/null 2>&1 || true
    endscript
}
```

| Directive | Effet |
|---|---|
| `daily` / `weekly` + `rotate 14` | Fréquence et nombre d'archives conservées |
| `maxsize 200M` | Rotation anticipée si le fichier dépasse 200M (au passage suivant de logrotate) |
| `compress` + `delaycompress` | Compresse, mais garde la dernière archive en clair (l'application peut encore y finir une écriture) |
| `create 0640 relay adm` | Recrée un fichier vide avec ces droits |
| `postrotate` | Demande à l'application de rouvrir ses fichiers (signal HUP ou USR1 selon l'app) |
| `copytruncate` | Alternative quand l'app ne sait pas rouvrir : copie puis vide le fichier sur place |

```bash
sudo logrotate -d /etc/logrotate.d/relay     # simulation : n'exécute rien, explique tout
sudo logrotate -f /etc/logrotate.d/relay     # forcer une rotation pour tester
cat /var/lib/logrotate/status | grep relay   # date de dernière rotation
```

> [!WARNING]
> Une application qui garde son fichier ouvert continue d'écrire dans l'ancien inode renommé `app.log.1` si elle n'est pas prévenue. Résultat : `app.log` reste vide, `app.log.1` grossit sans fin, et après compression et suppression, l'espace n'est jamais libéré. Soit `postrotate` avec un signal, soit `copytruncate`. La meilleure option dans un monde systemd : faire écrire l'application sur stdout et laisser journald gérer la rétention.

## Méthode : lire les logs pendant un incident

1. **Borner dans le temps** : à quelle heure le symptôme a-t-il commencé ? `--since`/`--until`.
2. **Remonter à la première erreur**, pas à la dernière : la dernière est souvent une conséquence. `journalctl -p err --since ... | head`.
3. **Élargir** : noyau (`journalctl -k`), autres services sur la même période (`journalctl --since ... --until ...` sans `-u`), installations récentes (`/var/log/apt/history.log`).
4. **Corréler** avec les changements : déploiement, mise à jour, modification de configuration.
5. **Noter** les horodatages et extraits clés au fil de l'eau : ils nourriront le postmortem.

## À retenir

- journald centralise tout ; `-u`, `-p`, `-b`, `--since`, `-k`, `-g` et les champs `_PID`, `_UID` filtrent en secondes.
- Vérifie la persistance (`/var/log/journal`) et borne la taille avec `SystemMaxUse`.
- `/var/log/auth.log` (ou `secure`), `syslog` (ou `messages`), `dmesg -T` sont les premiers réflexes.
- rsyslog transfère les logs vers un collecteur central : un attaquant ne peut plus effacer ses traces.
- logrotate avec `postrotate` ou `copytruncate`, testé avec `logrotate -d`, sinon disque plein garanti.
