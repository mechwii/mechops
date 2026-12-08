---
title: "Lab — Écrire, superviser et durcir un service systemd"
description: "Transformer un serveur HTTP Python en vrai service : unit systemd, politique de redémarrage, utilisateur dynamique, sandboxing mesuré avec systemd-analyze security, limites et timer de santé."
track: linux
order: 10
kind: lab
level: avance
duration: 90
objectives:
  - "Écrire une unit de service avec environnement, répertoire d'état et logs dans journald"
  - "Configurer Restart, RestartSec et les limites de démarrage, et provoquer un start-limit-hit"
  - "Supprimer les droits root d'un service avec DynamicUser et le sandboxing systemd"
  - "Mesurer l'exposition d'un service avant et après durcissement"
  - "Planifier une vérification de santé avec un timer systemd"
prerequisites:
  - linux/09-systemd
environment:
  name: "VM Ubuntu du homelab (lab1) ou Killercoda Ubuntu"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Gratuit. Il faut une vraie VM avec systemd en PID 1 : Codespaces et les conteneurs Docker ne conviennent pas."
tasks:
  - title: "Déployer l'application hello dans /opt/hello et la tester à la main"
  - title: "Écrire une première unit naïve (root) et constater le risque avec /selftest"
  - title: "Ajouter Restart, RestartSec et StartLimit, tester un crash puis une boucle de crash"
  - title: "Durcir avec DynamicUser, StateDirectory et le sandboxing"
  - title: "Comparer le score de systemd-analyze security avant et après"
  - title: "Ajouter des limites de ressources (MemoryMax, CPUQuota)"
  - title: "Créer un timer de health check toutes les minutes"
quiz:
  - q: "Que fait DynamicUser=yes ?"
    options: ["Crée un compte permanent dans /etc/passwd", "Alloue un UID temporaire au démarrage du service et active automatiquement plusieurs protections (ProtectSystem=strict, PrivateTmp, NoNewPrivileges...)", "Lance le service en root", "Change d'utilisateur à chaque requête"]
    answer: 1
    explain: "L'utilisateur n'existe que pendant la vie du service. Les données persistantes passent par StateDirectory=, dont systemd gère la propriété."
  - q: "Avec ProtectSystem=strict, où le service peut-il encore écrire ?"
    options: ["Partout sauf /etc", "Nulle part, sauf dans les chemins explicitement autorisés (StateDirectory, ReadWritePaths, PrivateTmp...)", "Uniquement dans /usr", "Dans /home"]
    answer: 1
    explain: "strict monte tout le système de fichiers en lecture seule pour le service, à l'exception de /dev, /proc, /sys et des chemins qu'on ouvre explicitement."
  - q: "Ton service crashe 5 fois en 10 secondes puis systemd arrête de le relancer. Quelle directive est en jeu ?"
    options: ["RestartSec", "StartLimitIntervalSec et StartLimitBurst", "TimeoutStopSec", "WantedBy"]
    answer: 1
    explain: "Au-delà de StartLimitBurst démarrages dans StartLimitIntervalSec, l'unit passe en échec avec start-limit-hit. systemctl reset-failed remet le compteur à zéro."
sources:
  - title: "systemd : gérer les services"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/exploiter/systemd/"
    author: "Stéphane Robert"
  - title: "Exploitation des serveurs Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/parcours/"
    author: "Stéphane Robert"
  - title: "man 5 systemd.exec (sandboxing)"
    url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html"
  - title: "man 5 systemd.resource-control"
    url: "https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html"
videos:
  - title: "Créer un service systemd (recherche)"
    url: "https://www.youtube.com/results?search_query=cr%C3%A9er+service+systemd+linux"
    lang: fr
  - title: "systemd service hardening (search)"
    url: "https://www.youtube.com/results?search_query=systemd+service+hardening+sandboxing"
    lang: en
---

## Contexte

Une équipe te livre un petit serveur HTTP en Python et te dit : « il suffit de lancer `python3 app.py` ». En production, ça ne suffit pas. Il doit démarrer au boot, redémarrer s'il plante sans boucler à l'infini, ne **pas** tourner en root, ne pouvoir écrire que dans son propre dossier, avoir des limites de mémoire, et être surveillé.

L'application `hello` imite `relay`, l'app fil rouge de MechOps, mais n'utilise que la bibliothèque standard de Python : aucune dépendance à installer. Elle expose :

- `GET /` : JSON avec version, nom d'hôte, UID et un compteur de visites persistant ;
- `GET /healthz` : vérification de vie ;
- `GET /selftest` : essaie d'écrire dans `/etc`, `/root`, `/tmp` et son répertoire d'état, et dit ce qui a réussi.

> [!IMPORTANT]
> Avant de commencer sur Multipass : `multipass stop lab1 && multipass snapshot lab1 --name avant-systemd && multipass start lab1`.

## Étape 1 — Déployer l'application

```bash
sudo mkdir -p /opt/hello
sudo tee /opt/hello/app.py >/dev/null <<'EOF'
#!/usr/bin/env python3
"""hello : mini-service HTTP pour le lab systemd de MechOps."""
import json
import os
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8080"))
VERSION = os.environ.get("APP_VERSION", "dev")
STATE = os.environ.get("STATE_DIRECTORY", "/tmp")
HITS = os.path.join(STATE, "hits")

if os.environ.get("CRASH") == "1":
    print("CRASH=1 : arrêt volontaire au démarrage", file=sys.stderr, flush=True)
    sys.exit(1)


def bump():
    try:
        with open(HITS) as f:
            n = int(f.read())
    except (FileNotFoundError, ValueError):
        n = 0
    with open(HITS, "w") as f:
        f.write(str(n + 1))
    return n + 1


def try_write(path):
    try:
        with open(path, "w") as f:
            f.write("test")
        os.remove(path)
        return "ok"
    except OSError as e:
        return f"refusé ({e.strerror})"


class Handler(BaseHTTPRequestHandler):
    def send_json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/healthz":
            self.send_json(200, {"status": "ok"})
        elif self.path == "/":
            self.send_json(200, {"service": "hello", "version": VERSION,
                                 "hostname": socket.gethostname(),
                                 "uid": os.getuid(), "hits": bump()})
        elif self.path == "/selftest":
            self.send_json(200, {"etc": try_write("/etc/hello-test"),
                                 "root": try_write("/root/hello-test"),
                                 "tmp": try_write("/tmp/hello-test"),
                                 "state": try_write(os.path.join(STATE, "probe"))})
        else:
            self.send_json(404, {"error": "not found"})

    def log_message(self, fmt, *args):
        print(json.dumps({"client": self.client_address[0], "msg": fmt % args}), flush=True)


if __name__ == "__main__":
    print(json.dumps({"event": "start", "port": PORT, "version": VERSION}), flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
EOF
sudo chmod 755 /opt/hello/app.py
```

Teste-la à la main, en utilisateur normal :

```bash
python3 /opt/hello/app.py &
sleep 1
curl -s localhost:8080/ ; echo
curl -s localhost:8080/selftest ; echo
kill %1
```

`/selftest` montre `etc` et `root` refusés : tu n'es pas root. Retiens ce résultat.

## Étape 2 — Une unit naïve

Beaucoup de services en production ressemblent à ceci :

```bash
sudo tee /etc/systemd/system/hello.service >/dev/null <<'EOF'
[Unit]
Description=Service hello (version naïve)
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/bin/python3 /opt/hello/app.py
Environment=APP_VERSION=1.0.0

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now hello
systemctl status hello --no-pager
curl -s localhost:8080/ ; echo
curl -s localhost:8080/selftest ; echo
```

Résultat : `"uid": 0` et `"etc": "ok"`. Le service tourne **en root** et peut modifier `/etc`. La moindre faille dans le code (ou dans une bibliothèque) donne la main sur toute la machine.

```bash
sudo systemd-analyze security hello --no-pager | tail -1
```

Note le score d'exposition (proche de 10, qualifié `UNSAFE`). Les logs sont déjà dans journald :

```bash
journalctl -u hello -n 5 --no-pager -o cat
```

## Étape 3 — Redémarrage et limites de démarrage

Tue le processus brutalement : avec la configuration actuelle, il ne revient pas.

```bash
sudo kill -9 "$(systemctl show -p MainPID --value hello)"
sleep 1; systemctl is-active hello      # failed
```

Ajoute une politique de redémarrage avec `systemctl edit --full`, qui ouvre le fichier complet :

```bash
sudo systemctl edit --full hello
```

Modifie les sections `[Unit]` et `[Service]` ainsi :

```ini
[Unit]
Description=Service hello
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=60
StartLimitBurst=3

[Service]
ExecStart=/usr/bin/python3 /opt/hello/app.py
Environment=APP_VERSION=1.1.0
EnvironmentFile=-/etc/hello/hello.env
Restart=on-failure
RestartSec=2
```

```bash
sudo systemctl restart hello
PID1=$(systemctl show -p MainPID --value hello)
sudo kill -9 "$PID1"
sleep 3
echo "avant: $PID1  après: $(systemctl show -p MainPID --value hello)"
systemctl show hello -p NRestarts
```

Le PID a changé : systemd a relancé le service. Maintenant, simule une **boucle de crash** (mauvaise configuration déployée) :

```bash
sudo mkdir -p /etc/hello
echo "CRASH=1" | sudo tee /etc/hello/hello.env
sudo systemctl restart hello
sleep 10
systemctl status hello --no-pager | head -5
journalctl -u hello -n 15 --no-pager -o cat
```

Tu dois voir plusieurs `CRASH=1 : arrêt volontaire`, puis `Start request repeated too quickly` et l'état `failed (Result: start-limit-hit)`. Sans limite, le service redémarrerait toutes les deux secondes indéfiniment en remplissant les logs. Répare :

```bash
sudo rm /etc/hello/hello.env
sudo systemctl reset-failed hello
sudo systemctl start hello && systemctl is-active hello
```

> [!NOTE]
> `Restart=on-failure` relance après un code de sortie non nul, un signal non propre, un timeout ou un watchdog. `Restart=always` relance aussi après une sortie propre : utile pour un processus qui ne doit jamais s'arrêter, mais il masque des bugs.

## Étape 4 — Durcir : plus de root, plus d'écriture hors de son dossier

```bash
sudo systemctl edit --full hello
```

Remplace la section `[Service]` par :

```ini
[Service]
ExecStart=/usr/bin/python3 /opt/hello/app.py
Environment=APP_VERSION=2.0.0 PORT=8080
EnvironmentFile=-/etc/hello/hello.env
Restart=on-failure
RestartSec=2

# Identité : un UID éphémère, jamais root
DynamicUser=yes
StateDirectory=hello
UMask=0077

# Système de fichiers
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes

# Noyau et privilèges
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged @resources
```

```bash
sudo systemctl restart hello
systemctl status hello --no-pager | head -8
curl -s localhost:8080/ ; echo
curl -s localhost:8080/ ; echo
curl -s localhost:8080/selftest ; echo
```

Attendu :

- `uid` est un grand nombre (plage dynamique, typiquement entre 61184 et 65519), plus 0 ;
- `hits` s'incrémente : l'état est stocké dans `/var/lib/hello` (en réalité `/var/lib/private/hello`, avec un lien) ;
- `/selftest` renvoie `etc` et `root` **refusés**, `tmp` et `state` **ok**. Le `/tmp` vu par le service est privé.

```bash
sudo ls -la /var/lib/private/hello /var/lib/hello
sudo cat /var/lib/hello/hits; echo
```

### Ce que fait chaque bloc

| Directive | Protection |
|---|---|
| `DynamicUser` | UID temporaire, implique aussi `ProtectSystem=strict`, `PrivateTmp`, `NoNewPrivileges`, `RemoveIPC` |
| `StateDirectory` | Crée `/var/lib/hello` avec le bon propriétaire, seul endroit persistant inscriptible |
| `ProtectSystem=strict` | Tout le système de fichiers en lecture seule pour le service |
| `CapabilityBoundingSet=` (vide) | Aucune capability root possible, même via un binaire SUID |
| `RestrictAddressFamilies` | Seulement IPv4, IPv6 et sockets Unix (pas de sockets brutes ou netlink) |
| `SystemCallFilter` | Liste blanche d'appels système d'un service ordinaire, moins les appels privilégiés |

## Étape 5 — Mesurer le gain

```bash
sudo systemd-analyze security hello --no-pager | tail -1
sudo systemd-analyze security hello --no-pager | grep -E "✗" | head -15
```

Le score doit être nettement plus bas qu'à l'étape 2 (de `UNSAFE` vers `OK` ou mieux). Les lignes marquées `✗` sont les protections restantes possibles : lis-en quelques-unes dans `man systemd.exec` et décide si elles s'appliquent.

> [!TIP]
> Durcis **progressivement** : ajoute un bloc de directives, redémarre, teste. Si le service casse, `journalctl -u hello` montre généralement un `Permission denied` ou un `Operation not permitted`, et l'audit du noyau (`journalctl -k | grep -i audit`) révèle les appels système bloqués par `SystemCallFilter`.

## Étape 6 — Limites de ressources

Une fuite mémoire ne doit pas pouvoir faire tomber toute la machine :

```bash
sudo systemctl set-property hello MemoryMax=100M CPUQuota=50% TasksMax=50
systemctl show hello -p MemoryMax -p CPUQuotaPerSecUSec -p TasksMax
systemd-cgtop -n 1 | head -15
```

`set-property` crée un drop-in dans `/etc/systemd/system.control/` et applique la limite **à chaud**, sans redémarrage. Si le service dépasse `MemoryMax`, le noyau tue son processus (OOM dans le cgroup) et `Restart=on-failure` le relance : la machine, elle, reste saine.

## Étape 7 — Un timer de health check

```bash
sudo tee /etc/systemd/system/hello-health.service >/dev/null <<'EOF'
[Unit]
Description=Vérification de santé de hello
After=hello.service

[Service]
Type=oneshot
DynamicUser=yes
ExecStart=/usr/bin/curl -fsS --max-time 3 http://127.0.0.1:8080/healthz
EOF

sudo tee /etc/systemd/system/hello-health.timer >/dev/null <<'EOF'
[Unit]
Description=Health check de hello chaque minute

[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=1s

[Install]
WantedBy=timers.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now hello-health.timer
systemctl list-timers hello-health.timer --no-pager
sudo systemctl start hello-health.service
journalctl -u hello-health -n 5 --no-pager -o cat
```

Arrête `hello` et attends une minute : le health check échoue et passe l'unit `hello-health.service` en `failed`, ce qui la fait apparaître dans `systemctl --failed`. C'est un premier pas vers le monitoring ; Prometheus fera beaucoup mieux dans la piste Observabilité.

```bash
sudo systemctl stop hello; sleep 65
systemctl --failed --no-pager
sudo systemctl start hello
```

## Vérification

```bash
systemctl is-enabled hello hello-health.timer              # enabled enabled
systemctl is-active hello                                   # active
curl -s localhost:8080/ | python3 -c 'import sys,json; d=json.load(sys.stdin); print("uid non root:", d["uid"]!=0)'
curl -s localhost:8080/selftest                             # etc et root refusés
systemctl show hello -p DynamicUser -p MemoryMax -p Restart # yes / 104857600 / on-failure
sudo systemd-analyze security hello --no-pager | tail -1    # score bien inférieur à l'étape 2
systemctl list-timers hello-health.timer --no-pager         # prochaine exécution < 1 min
```

<details>
<summary>Dépannage : status=203/EXEC ou 200/CHDIR</summary>

- `203/EXEC` : le chemin de `ExecStart` est faux ou le binaire n'est pas exécutable. Vérifie `ls -l /usr/bin/python3 /opt/hello/app.py`.
- `200/CHDIR` : un `WorkingDirectory=` pointe vers un dossier absent ou inaccessible à l'utilisateur dynamique.
- Avec `ProtectHome=yes`, un script placé dans `/home/...` devient invisible pour le service : c'est pour cela que l'app est dans `/opt`.

</details>

<details>
<summary>Dépannage : le service démarre mais /selftest renvoie state refusé</summary>

`StateDirectory=hello` est-il bien présent ? Sans lui, avec `ProtectSystem=strict`, aucun chemin persistant n'est inscriptible et `STATE_DIRECTORY` n'est pas défini (l'app retombe alors sur `/tmp`). Vérifie avec `systemctl show hello -p StateDirectory` et `sudo systemctl cat hello`.

</details>

<details>
<summary>Solution : unit finale complète</summary>

```ini
[Unit]
Description=Service hello
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=60
StartLimitBurst=3

[Service]
ExecStart=/usr/bin/python3 /opt/hello/app.py
Environment=APP_VERSION=2.0.0 PORT=8080
EnvironmentFile=-/etc/hello/hello.env
Restart=on-failure
RestartSec=2
DynamicUser=yes
StateDirectory=hello
UMask=0077
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged @resources

[Install]
WantedBy=multi-user.target
```

Plus le drop-in de ressources créé par `set-property` (`MemoryMax=100M`, `CPUQuota=50%`, `TasksMax=50`).

</details>

Nettoyage :

```bash
sudo systemctl disable --now hello hello-health.timer
sudo rm -f /etc/systemd/system/hello.service /etc/systemd/system/hello-health.*
sudo rm -rf /etc/systemd/system.control/hello.service.d /etc/hello /opt/hello /var/lib/private/hello /var/lib/hello
sudo systemctl daemon-reload && sudo systemctl reset-failed
```

## Pour aller plus loin

- Ajoute `MemoryDenyWriteExecute=yes` et `IPAddressDeny=any` avec `IPAddressAllow=localhost` : que se passe-t-il pour les clients distants ?
- Passe le service en **activation par socket** (`hello.socket`) pour qu'il ne démarre qu'à la première requête.
- Remplace `hello` par l'application `relay` dans un virtualenv sous `/opt/relay`, avec la même unit durcie.
- Versionne tes units dans `devops-journey/labs/linux-10-systemd/` : tu les transformeras en rôle Ansible plus tard.
