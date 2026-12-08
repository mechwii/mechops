---
title: "systemd : units, services, targets, timers et journald"
description: "Comprendre systemd comme gestionnaire de services : anatomie d'une unit, cycle de vie avec systemctl, dépendances et ordre, targets, timers en remplacement de cron, surcharges et journald."
track: linux
order: 9
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Lire et écrire une unit de type service avec ses trois sections"
  - "Piloter un service avec systemctl et interpréter son statut"
  - "Distinguer Wants, Requires, After et Before"
  - "Surcharger une unit fournie par un paquet sans la modifier"
  - "Remplacer une tâche cron par un timer systemd et consulter ses logs dans journald"
prerequisites:
  - linux/07-processus-signaux
sources:
  - title: "systemd : gérer les services"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/exploiter/systemd/"
    author: "Stéphane Robert"
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "man 5 systemd.service"
    url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html"
  - title: "man 5 systemd.timer"
    url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html"
videos:
  - title: "systemd, systemctl et journalctl (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+systemd+systemctl"
    channel: "Xavki"
    lang: fr
  - title: "systemd explained for sysadmins (search)"
    url: "https://www.youtube.com/results?search_query=systemd+units+services+targets+explained"
    lang: en
quiz:
  - q: "Quelle est la différence entre systemctl enable et systemctl start ?"
    options: ["Aucune", "enable crée les liens pour un démarrage automatique au boot ; start lance le service maintenant", "enable lance le service, start l'active au boot", "enable est réservé aux timers"]
    answer: 1
    explain: "Les deux sont indépendants. systemctl enable --now fait les deux d'un coup. Oublier enable est la cause classique d'un service absent après redémarrage."
  - q: "Une unit déclare Requires=postgresql.service mais pas After=postgresql.service. Que se passe-t-il au démarrage ?"
    options: ["L'unit attend que PostgreSQL soit prêt", "Les deux démarrent en parallèle : Requires gère la dépendance, pas l'ordre", "L'unit refuse de démarrer", "PostgreSQL démarre après l'unit"]
    answer: 1
    explain: "Dépendance et ordre sont deux notions séparées dans systemd. Il faut combiner Requires= (ou Wants=) avec After= pour attendre."
  - q: "Comment modifier proprement une option de l'unit nginx.service fournie par le paquet ?"
    options: ["Éditer /usr/lib/systemd/system/nginx.service", "Créer une surcharge avec systemctl edit nginx, qui écrit dans /etc/systemd/system/nginx.service.d/override.conf", "Copier le binaire nginx", "Modifier /etc/nginx/nginx.conf"]
    answer: 1
    explain: "Les fichiers de /usr/lib sont écrasés à chaque mise à jour du paquet. Les drop-in dans /etc/systemd/system/<unit>.d/ sont prioritaires et survivent aux mises à jour."
  - q: "Quel avantage d'un timer systemd avec Persistent=true sur une ligne cron ?"
    options: ["Il s'exécute plus vite", "Si la machine était éteinte à l'heure prévue, la tâche est rattrapée au démarrage ; et ses logs sont dans journald", "Il n'a pas besoin de service associé", "Il fonctionne sans systemd"]
    answer: 1
    explain: "Persistent=true rattrape les exécutions manquées. Le timer apporte aussi les journaux, les dépendances, les limites de ressources et le durcissement du service associé."
---

## Le problème de départ

Ton application doit démarrer au boot, redémarrer si elle plante, tourner sous un utilisateur dédié, écrire des logs consultables, et ne démarrer qu'une fois le réseau prêt. Autrefois, il fallait écrire un script d'init de 200 lignes. Aujourd'hui, sur la quasi-totalité des distributions serveur, c'est **systemd** qui s'en charge, avec un fichier déclaratif de quinze lignes.

## Le modèle : PID 1 et des units

systemd est le **premier processus** lancé par le noyau (PID 1). Il démarre le système, supervise les services, gère les journaux (journald), les montages, les timers, les sockets et l'isolation par **cgroups** : chaque service vit dans son propre cgroup, ce qui permet de suivre et de tuer tous ses processus, même ceux qui se sont détachés.

Tout ce que gère systemd est une **unit**, décrite par un fichier texte. Le suffixe indique le type :

| Type | Rôle | Exemple |
|---|---|---|
| `.service` | Un processus ou démon | `ssh.service`, `nginx.service` |
| `.timer` | Déclenchement planifié d'une unit | `logrotate.timer` |
| `.target` | Groupe d'units, point de synchronisation | `multi-user.target`, `network-online.target` |
| `.socket` | Activation à la demande sur une socket | `ssh.socket` |
| `.mount` | Point de montage | `srv-data.mount` |
| `.path` | Surveillance d'un chemin | déclencher un service quand un fichier apparaît |

### Où sont les fichiers

| Emplacement | Contenu | Priorité |
|---|---|---|
| `/usr/lib/systemd/system/` (ou `/lib/...`) | Units livrées par les paquets | Basse, **ne pas modifier** |
| `/run/systemd/system/` | Units générées à l'exécution | Moyenne |
| `/etc/systemd/system/` | Tes units et surcharges | **Haute** |

```bash
systemctl cat ssh.service          # le fichier et ses surcharges, avec leurs chemins
systemctl show ssh -p FragmentPath,DropInPaths
```

## Anatomie d'un service

```ini
# /etc/systemd/system/relay.service
[Unit]
Description=API relay
Documentation=https://github.com/mechwii/mechops
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=relay
Group=relay
WorkingDirectory=/opt/relay
Environment=PORT=8080
EnvironmentFile=-/etc/relay/relay.env
ExecStart=/opt/relay/venv/bin/python -m relay
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

- **`[Unit]`** : description et relations avec les autres units.
- **`[Service]`** : comment lancer le processus. `Type=simple` (par défaut) considère le service démarré dès le lancement ; `Type=notify` attend un signal de l'application ; `Type=oneshot` pour une tâche qui se termine (sauvegarde, migration) ; `Type=forking` pour les vieux démons qui se détachent.
- **`[Install]`** : utilisé uniquement par `enable`. `WantedBy=multi-user.target` signifie « démarre-moi quand le système atteint le mode multi-utilisateur ».

Le `-` devant le chemin d'`EnvironmentFile` rend le fichier facultatif. L'application doit écrire ses logs sur **stdout/stderr** : journald les capture automatiquement.

## Piloter avec systemctl

```bash
sudo systemctl daemon-reload          # OBLIGATOIRE après création ou modification d'un fichier d'unit
sudo systemctl start relay
sudo systemctl stop relay
sudo systemctl restart relay
sudo systemctl reload nginx           # recharge la config sans couper (si le service le supporte)
sudo systemctl enable relay           # démarrage au boot (crée un lien dans multi-user.target.wants/)
sudo systemctl enable --now relay     # enable + start
sudo systemctl disable relay
sudo systemctl mask relay             # interdit tout démarrage, même manuel ou en dépendance
systemctl status relay
systemctl is-active relay; systemctl is-enabled relay; systemctl is-failed relay
systemctl --failed                    # toutes les units en échec
systemctl list-units --type=service --state=running
```

### Lire un statut

```text
● relay.service - API relay
     Loaded: loaded (/etc/systemd/system/relay.service; enabled; preset: enabled)
     Active: active (running) since Mon 2026-12-07 10:12:03 CET; 2h ago
   Main PID: 1342 (python)
      Tasks: 3 (limit: 2276)
     Memory: 28.4M
        CPU: 1.204s
     CGroup: /system.slice/relay.service
             └─1342 /opt/relay/venv/bin/python -m relay
```

`Loaded` dit si le fichier est lu et s'il est activé au boot ; `Active` donne l'état courant ; `CGroup` liste **tous** les processus du service. En cas d'échec, les dernières lignes de log et le code de sortie (`status=203/EXEC`, `status=1/FAILURE`…) s'affichent en bas.

## Dépendances et ordre

systemd démarre un maximum de choses **en parallèle**. Deux familles de directives, à ne pas confondre :

| Directive | Effet |
|---|---|
| `Wants=B` | Démarre B aussi ; si B échoue, A démarre quand même |
| `Requires=B` | Démarre B aussi ; si B échoue ou s'arrête, A échoue ou s'arrête |
| `After=B` | Si les deux démarrent, A attend que B ait démarré |
| `Before=B` | L'inverse |

**`Wants`/`Requires` ne créent aucun ordre.** Pour « démarre après la base de données », il faut `Requires=postgresql.service` **et** `After=postgresql.service`.

```bash
systemctl list-dependencies relay
systemctl list-dependencies --reverse network-online.target
```

> [!TIP]
> `After=network.target` ne garantit pas que le réseau est configuré, seulement que la pile réseau est lancée. Pour une application qui doit joindre une base distante au démarrage, utilise `Wants=network-online.target` et `After=network-online.target`. Mieux encore : fais en sorte que l'application réessaie ses connexions, et laisse `Restart=on-failure` faire le reste.

## Targets : les modes de fonctionnement

Les targets remplacent les anciens *runlevels* :

```bash
systemctl get-default                 # graphical.target ou multi-user.target
sudo systemctl set-default multi-user.target
systemctl list-units --type=target
```

`multi-user.target` est l'état normal d'un serveur ; `rescue.target` un mode de maintenance mono-utilisateur ; `emergency.target` le strict minimum, racine en lecture seule.

## Surcharger sans modifier : les drop-in

Pour changer une option d'une unit fournie par un paquet :

```bash
sudo systemctl edit nginx
```

Un éditeur s'ouvre sur `/etc/systemd/system/nginx.service.d/override.conf`. Ajoute seulement ce qui change :

```ini
[Service]
Restart=always
RestartSec=5
LimitNOFILE=65536
```

`systemctl edit` fait le `daemon-reload` à l'enregistrement. Pour une directive qui accepte plusieurs valeurs comme `ExecStart=`, il faut d'abord la **vider** avant de la redéfinir :

```ini
[Service]
ExecStart=
ExecStart=/usr/sbin/nginx -g 'daemon off;' -c /etc/nginx/custom.conf
```

`systemctl revert nginx` supprime toutes tes surcharges.

## Les timers : cron en mieux

Un timer déclenche une unit (par défaut le `.service` de même nom).

```ini
# /etc/systemd/system/backup.service
[Unit]
Description=Sauvegarde de /srv

[Service]
Type=oneshot
ExecStart=/usr/local/bin/backup.sh
```

```ini
# /etc/systemd/system/backup.timer
[Unit]
Description=Sauvegarde quotidienne

[Timer]
OnCalendar=*-*-* 02:30:00
RandomizedDelaySec=15min
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now backup.timer      # on active le TIMER, pas le service
systemctl list-timers
systemd-analyze calendar "Mon..Fri 08:00"     # tester une expression OnCalendar
sudo systemctl start backup.service           # lancer la tâche à la main pour tester
```

Autres déclencheurs : `OnBootSec=5min`, `OnUnitActiveSec=1h` (toutes les heures après la dernière exécution). `Persistent=true` rattrape une exécution manquée pendant que la machine était éteinte ; `RandomizedDelaySec` évite que 200 serveurs lancent leur sauvegarde à la même seconde.

## journald : les logs de tous les services

```bash
journalctl -u relay                    # logs d'un service
journalctl -u relay -f                 # en continu
journalctl -u relay -b                 # depuis le dernier démarrage
journalctl -u relay --since "1 hour ago" -p warning
journalctl -u relay -n 50 --no-pager -o cat    # 50 dernières lignes, message seul
journalctl -u relay -o json-pretty -n 1        # toutes les métadonnées
```

On approfondira journald, sa persistance et sa rétention dans la leçon sur les logs.

## Le diagnostic en trois commandes

Quand un service ne démarre pas :

```bash
systemctl status relay --no-pager -l
journalctl -u relay -b -n 50 --no-pager
systemd-analyze verify /etc/systemd/system/relay.service
```

Codes fréquents : `203/EXEC` (binaire introuvable ou non exécutable, souvent un chemin relatif ou une faute de frappe), `217/USER` (utilisateur inexistant), `200/CHDIR` (`WorkingDirectory` absent), `1/FAILURE` (l'application elle-même a échoué : lis ses logs). Et si le service redémarre en boucle puis s'arrête : `start-limit-hit`, réinitialisable avec `systemctl reset-failed relay`.

> [!NOTE]
> `systemd-analyze blame` et `systemd-analyze critical-chain` montrent ce qui ralentit le démarrage de la machine. `systemd-analyze security relay` note l'exposition d'un service : tu t'en serviras dans le lab suivant pour le durcir.

## À retenir

- Tout est unit : `.service`, `.timer`, `.target`, `.socket`, `.mount` ; tes fichiers vont dans `/etc/systemd/system/`.
- `daemon-reload` après toute modification ; `enable` (boot) et `start` (maintenant) sont indépendants.
- `Wants`/`Requires` = dépendance, `After`/`Before` = ordre : il faut souvent les deux.
- `systemctl edit` crée une surcharge qui survit aux mises à jour ; ne touche jamais `/usr/lib/systemd`.
- Un timer avec `Persistent=true` remplace cron avec logs, dépendances et durcissement en prime.
