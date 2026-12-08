---
title: "Lab — Incident en production : diagnostic complet et postmortem"
description: "Un script casse ton serveur de plusieurs façons : service qui ne démarre pas, disque plein invisible, conflit de port, fuite mémoire et zombies. Diagnostique, répare, puis rédige le postmortem."
track: linux
order: 18
kind: lab
level: expert
duration: 120
objectives:
  - "Mener un triage structuré d'un serveur en incident avec la méthode USE"
  - "Remonter une chaîne de causes multiples sur un service systemd qui ne démarre pas"
  - "Expliquer un écart entre df et du et libérer l'espace sans redémarrer"
  - "Identifier une fuite mémoire tuée par l'OOM killer de cgroup et des processus zombies"
  - "Rédiger un postmortem sans recherche de coupable avec chronologie et actions"
prerequisites:
  - linux/17-performance-troubleshooting
  - linux/10-lab-service-systemd
environment:
  name: "VM Ubuntu du homelab (lab1) ou Killercoda Ubuntu"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Gratuit. VM jetable obligatoire : le script modifie le système. Sur Multipass, prends un snapshot avant."
tasks:
  - title: "Installer le script de panne et déclencher l'incident"
  - title: "Faire le triage des 60 premières secondes et noter les observations horodatées"
  - title: "Trouver pourquoi webapp ne démarre pas (première cause)"
  - title: "Expliquer le disque plein que du ne voit pas et libérer l'espace"
  - title: "Résoudre le conflit de port et obtenir la bonne réponse JSON"
  - title: "Identifier et neutraliser la fuite mémoire et les zombies"
  - title: "Rédiger le postmortem dans devops-journey"
  - title: "Nettoyer avec la commande cleanup du script"
quiz:
  - q: "df indique 100 % sur /srv/app-data mais du -sh /srv/app-data ne trouve que quelques Ko. Quelle commande révèle le coupable ?"
    options: ["fsck", "lsof +L1 (fichiers supprimés mais encore ouverts)", "free -h", "ls -la"]
    answer: 1
    explain: "Un fichier supprimé reste sur le disque tant qu'un processus le garde ouvert. Il n'a plus de nom, donc du ne le voit pas ; lsof +L1 liste les fichiers dont le nombre de liens est 0."
  - q: "Comment se débarrasser de 30 processus zombies dont le parent est un service ?"
    options: ["kill -9 sur chaque zombie", "Arrêter ou corriger le parent : une fois le parent mort, les zombies sont adoptés par PID 1 qui récupère leur statut", "Redémarrer le serveur", "Vider /proc"]
    answer: 1
    explain: "Un zombie est déjà mort, aucun signal ne l'atteint. Seul son parent (en appelant wait) ou la disparition du parent permet de libérer l'entrée."
  - q: "Dans un postmortem « blameless », que contient la section des causes ?"
    options: ["Le nom de la personne responsable", "Les facteurs techniques et organisationnels qui ont permis l'incident, et pourquoi les protections n'ont pas suffi", "Uniquement le message d'erreur", "Les excuses de l'équipe"]
    answer: 1
    explain: "On cherche ce qui dans le système (code, process, outillage, alerting) a rendu l'erreur possible et non détectée, afin de le corriger. Blâmer une personne pousse à cacher les erreurs."
sources:
  - title: "Exploitation des serveurs Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/parcours/"
    author: "Stéphane Robert"
  - title: "systemd : gérer les services"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/exploiter/systemd/"
    author: "Stéphane Robert"
  - title: "Google SRE Book — Postmortem Culture"
    url: "https://sre.google/sre-book/postmortem-culture/"
  - title: "Brendan Gregg — The USE Method"
    url: "https://www.brendangregg.com/usemethod.html"
videos:
  - title: "Diagnostiquer un serveur Linux en incident (recherche)"
    url: "https://www.youtube.com/results?search_query=diagnostic+incident+serveur+linux"
    lang: fr
  - title: "Linux troubleshooting scenarios (search)"
    url: "https://www.youtube.com/results?search_query=linux+troubleshooting+scenarios+sysadmin"
    lang: en
---

## Contexte

Il est 10 h 05. Le ticket arrive :

> « L'API **webapp** sur le port 8081 renvoie une page HTML au lieu du JSON habituel depuis ce matin. Le service a été redéployé hier soir. Le monitoring signale aussi des **alertes mémoire** répétées et un **disque de données plein** sur la même machine. »

Ton rôle : rétablir le service, comprendre **toutes** les causes, puis rédiger le postmortem. Un script fourni crée la panne. Comme dans un vrai incident, **ne lis pas le script** avant d'avoir terminé : tu n'aurais pas le code source de la panne en production.

> [!IMPORTANT]
> Ouvre un fichier de notes **avant** de commencer et écris-y chaque observation avec l'heure (`date +%T`). Ces notes deviendront la chronologie du postmortem. C'est la différence entre un dépannage et un travail d'ingénieur.

## Étape 1 — Déclencher l'incident

Sur ta VM (snapshot pris), crée le script avec le contenu du bloc replié ci-dessous, **sans le lire** : ouvre le bloc, copie tout, colle-le dans le terminal.

<details>
<summary>Script de panne incident.sh (copie-le sans le lire)</summary>

```bash
sudo tee /usr/local/sbin/incident.sh >/dev/null <<'SCRIPT'
#!/usr/bin/env bash
# Lab MechOps linux/18 : crée et nettoie un incident multi-causes. VM jetable uniquement.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Lance-moi avec sudo"; exit 1; }

start() {
  apt-get update -qq && apt-get install -y -qq lsof psmisc sysstat >/dev/null || true
  id webapp >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin webapp
  mkdir -p /opt/incident /opt/webapp /etc/webapp /srv/app-data /var/tmp/incident

  truncate -s 300M /var/tmp/incident/data.img
  mkfs.ext4 -q -F /var/tmp/incident/data.img
  mountpoint -q /srv/app-data || mount -o loop /var/tmp/incident/data.img /srv/app-data
  chown webapp: /srv/app-data

  cat > /opt/webapp/app.py <<'EOF'
import json, os, sys
from http.server import HTTPServer, BaseHTTPRequestHandler
try:
    with open("/etc/webapp/config.json") as f:
        cfg = json.load(f)
except OSError as e:
    print(f"FATAL: lecture de la configuration impossible: {e}", file=sys.stderr, flush=True)
    sys.exit(1)
try:
    with open(os.path.join(cfg["data_dir"], "webapp.log"), "a") as f:
        f.write("demarrage\n"); f.flush(); os.fsync(f.fileno())
except OSError as e:
    print(f"FATAL: ecriture impossible dans {cfg['data_dir']}: {e}", file=sys.stderr, flush=True)
    sys.exit(1)
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"service": "webapp", "status": "ok"}).encode() + b"\n"
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
print(f"webapp en ecoute sur le port {cfg['port']}", flush=True)
HTTPServer(("0.0.0.0", cfg["port"]), H).serve_forever()
EOF
  echo '{"port": 8081, "data_dir": "/srv/app-data"}' > /etc/webapp/config.json
  chmod 600 /etc/webapp/config.json

  cat > /etc/systemd/system/webapp.service <<'EOF'
[Unit]
Description=API webapp
After=network-online.target
Wants=network-online.target

[Service]
User=webapp
ExecStart=/usr/bin/python3 /opt/webapp/app.py
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

  cat > /opt/incident/shipper.py <<'EOF'
import os, time
os.makedirs("/srv/app-data/.cache", exist_ok=True)
p = "/srv/app-data/.cache/buffer.tmp"
f = open(p, "wb"); os.unlink(p)
chunk = b"x" * 1048576
try:
    while True:
        f.write(chunk); f.flush()
except OSError:
    pass
while True:
    time.sleep(3600)
EOF
  cat > /opt/incident/worker.py <<'EOF'
import os, time
for _ in range(30):
    if os.fork() == 0:
        os._exit(0)
while True:
    time.sleep(3600)
EOF
  cat > /opt/incident/warmer.py <<'EOF'
import time
cache = []
while True:
    cache.append(b"x" * 10485760)
    time.sleep(0.5)
EOF

  systemd-run -q --unit=legacy-admin /usr/bin/python3 -m http.server 8081 --directory /opt/incident
  systemd-run -q --unit=metrics-agent /usr/bin/python3 /opt/incident/shipper.py
  systemd-run -q --unit=report-worker /usr/bin/python3 /opt/incident/worker.py
  systemd-run -q --unit=cache-warmer -p MemoryMax=150M -p MemorySwapMax=0 \
    -p Restart=always -p RestartSec=5 /usr/bin/python3 /opt/incident/warmer.py
  sleep 5
  systemctl daemon-reload
  systemctl enable -q --now webapp || true
  echo "Incident déclenché à $(date +%T). Bonne chance."
}

cleanup() {
  systemctl disable -q --now webapp 2>/dev/null || true
  for u in legacy-admin metrics-agent report-worker cache-warmer; do systemctl stop "$u" 2>/dev/null || true; done
  rm -f /etc/systemd/system/webapp.service
  systemctl daemon-reload; systemctl reset-failed
  mountpoint -q /srv/app-data && umount /srv/app-data
  rm -rf /var/tmp/incident /opt/incident /opt/webapp /etc/webapp
  rmdir /srv/app-data 2>/dev/null || true
  userdel webapp 2>/dev/null || true
  echo "Nettoyage terminé."
}

case "${1:-}" in
  start) start ;;
  cleanup) cleanup ;;
  *) echo "Usage: $0 start|cleanup"; exit 1 ;;
esac
SCRIPT
sudo chmod 700 /usr/local/sbin/incident.sh
```

</details>

Puis déclenche l'incident :

```bash
sudo /usr/local/sbin/incident.sh start
```

À partir de maintenant, tu es d'astreinte.

## Étape 2 — Triage : les 60 premières secondes

Commence par **constater le symptôme** décrit dans le ticket, puis fais le tour des ressources **avant** de te focaliser sur quoi que ce soit.

```bash
curl -s localhost:8081 | head -5          # le symptôme du ticket
uptime
sudo dmesg -T | tail -20
vmstat 1 5
free -h
df -hT; df -i
iostat -xz 1 3
systemctl --failed
systemctl list-units --type=service --state=running --no-pager
ps -eo pid,ppid,user,stat,%cpu,%mem,cmd --sort=-%mem | head -15
```

Note dans ton fichier tout ce qui est anormal. Tu dois avoir au moins **quatre** observations distinctes.

<details>
<summary>Indice : ce que tu aurais dû remarquer</summary>

- `curl` renvoie une page HTML de type « Directory listing » : ce n'est pas webapp qui répond sur 8081.
- `dmesg` montre des messages `Memory cgroup out of memory` répétés.
- `df` : `/srv/app-data` est à 100 %.
- `ps` : des processus en état `Z` (zombies) ; `systemctl status webapp` : le service est en `activating (auto-restart)`.

</details>

## Étape 3 — Pourquoi webapp ne démarre pas

Concentre-toi sur le service. Lis son état, ses logs, et remonte la **première** erreur.

```bash
systemctl status webapp --no-pager
journalctl -u webapp -n 20 --no-pager
```

Questions auxquelles répondre dans tes notes : quelle est l'erreur exacte ? Sous quel utilisateur tourne le service ? Que peut lire cet utilisateur ?

<details>
<summary>Indice</summary>

Le service tourne avec `User=webapp`. Compare avec `ls -l /etc/webapp/config.json` et teste directement : `sudo -u webapp cat /etc/webapp/config.json`.

</details>

<details>
<summary>Solution, cause n°1</summary>

Le fichier de configuration est en `600 root:root` : l'utilisateur `webapp` ne peut pas le lire. Correction au moindre privilège :

```bash
sudo chown root:webapp /etc/webapp/config.json
sudo chmod 640 /etc/webapp/config.json
sudo -u webapp cat /etc/webapp/config.json
sudo systemctl restart webapp
journalctl -u webapp -n 5 --no-pager
```

Le service échoue toujours, mais avec une **nouvelle** erreur. C'est normal : les incidents réels ont souvent plusieurs causes empilées.

</details>

## Étape 4 — Le disque plein que personne ne voit

Le nouveau message parle d'écriture impossible dans `/srv/app-data`. Investigue l'espace :

```bash
df -h /srv/app-data
sudo du -sh /srv/app-data
sudo du -ah /srv/app-data | sort -h | tail
```

Les deux commandes ne sont pas d'accord. Explique pourquoi, trouve le processus responsable et libère l'espace **sans redémarrer le serveur ni démonter le volume**.

<details>
<summary>Indice</summary>

Un fichier peut occuper de la place sans avoir de nom. Revois la leçon sur l'arborescence et les inodes : `lsof` a une option pour ça. Ensuite, retrouve à quelle unit systemd appartient le PID avec `systemctl status <PID>`.

</details>

<details>
<summary>Solution, cause n°2</summary>

```bash
sudo lsof +L1 | grep app-data
# python3  <PID> root  3w  REG  7,x  ~280M  0  12 /srv/app-data/.cache/buffer.tmp (deleted)
systemctl status <PID> --no-pager | head -3     # → metrics-agent.service
sudo ls -l /proc/<PID>/fd/
```

Le service `metrics-agent` a créé un fichier, l'a supprimé (`unlink`) tout en gardant le descripteur ouvert, puis a écrit jusqu'à remplir le disque. Sans nom, le fichier est invisible pour `du` et `ls`, mais ses blocs restent alloués tant que le descripteur est ouvert.

Deux façons de libérer l'espace :

```bash
# Option A : arrêter le processus fautif (ce qu'on fait ici)
sudo systemctl stop metrics-agent
# Option B, si on ne peut pas arrêter le processus : tronquer via /proc
# sudo truncate -s 0 /proc/<PID>/fd/3
df -h /srv/app-data
sudo systemctl restart webapp
journalctl -u webapp -n 5 --no-pager
```

Toujours en échec, avec une troisième erreur.

</details>

## Étape 5 — Le port volé

Lis la nouvelle erreur de webapp, puis trouve **qui** occupe le port et **pourquoi** le ticket parlait d'une page HTML.

```bash
journalctl -u webapp -n 10 --no-pager
sudo ss -tlnp | grep 8081
```

<details>
<summary>Solution, cause n°3</summary>

`OSError: [Errno 98] Address already in use` : un autre processus écoute sur 8081.

```bash
sudo ss -tlnp 'sport = :8081'
# users:(("python3",pid=<PID>,...))
systemctl status <PID> --no-pager | head -3     # → legacy-admin.service : un http.server oublié
sudo systemctl stop legacy-admin
sudo systemctl restart webapp
sleep 2
curl -s localhost:8081
```

`{"service": "webapp", "status": "ok"}` : le service est rétabli. Note l'heure : c'est la fin de l'impact utilisateur dans ta chronologie. Le ticket parlait de HTML parce que `legacy-admin` est un serveur de fichiers Python qui répond par une liste de répertoire : les clients recevaient une réponse 200 trompeuse, ce qui explique aussi pourquoi un health check qui ne vérifie que le code HTTP n'aurait rien vu.

</details>

## Étape 6 — Fuite mémoire et zombies

Le service est rétabli, mais l'incident n'est pas terminé : deux problèmes de fond restent.

```bash
sudo dmesg -T | grep -i "out of memory" | tail -3
journalctl -k -g "oom" --since "15 min ago" --no-pager | tail -5
ps -eo pid,ppid,stat,cmd | awk '$3 ~ /^Z/'
```

Identifie l'unit responsable de chaque problème, explique pourquoi la machine n'est pas tombée malgré la fuite, puis neutralise les deux.

<details>
<summary>Indice</summary>

- Le message OOM contient le nom du cgroup (`task_memcg=/system.slice/...`). `systemctl show <unit> -p NRestarts -p MemoryMax` est instructif.
- Pour les zombies, regarde leur **PPID**, puis `systemctl status <PPID>`.

</details>

<details>
<summary>Solution, causes n°4 et n°5</summary>

**Fuite mémoire** : `cache-warmer.service` alloue 10 Mo toutes les demi-secondes sans jamais libérer. Il a une limite `MemoryMax=150M` : le noyau le tue (OOM de cgroup) dès qu'il la dépasse, puis `Restart=always` le relance. Le reste de la machine est protégé par la limite : sans elle, l'OOM killer global aurait pu tuer webapp, sshd ou une base de données.

```bash
systemctl show cache-warmer -p NRestarts -p MemoryMax -p Result
sudo systemctl stop cache-warmer
```

La vraie correction est dans le code (un cache borné, par exemple LRU) : en attendant, le service reste arrêté.

**Zombies** : `report-worker.service` crée des processus enfants et n'appelle jamais `wait()`. Les 30 enfants sont morts mais restent dans la table des processus.

```bash
ps -o pid,ppid,stat,cmd --ppid "$(systemctl show -p MainPID --value report-worker)"
sudo kill -9 <PID_D_UN_ZOMBIE>          # essaie : aucun effet, il est déjà mort
sudo systemctl stop report-worker       # le parent disparaît, PID 1 récolte les zombies
ps -eo stat | grep -c '^Z'              # 0
```

</details>

## Étape 7 — Le postmortem

Un incident n'est terminé que quand on a appris quelque chose. Rédige le postmortem dans ton dépôt : `devops-journey/labs/linux-18-incident/postmortem.md`. Format **sans recherche de coupable** (*blameless*) : on décrit ce que le système a permis, pas qui s'est trompé.

```markdown
# Postmortem — Indisponibilité de webapp (AAAA-MM-JJ)

## Résumé
2 à 3 phrases : quoi, combien de temps, quel impact.

## Impact
Utilisateurs touchés, durée (début → fin de l'impact), données perdues ou non.

## Chronologie (heure locale)
- 10:05 Ticket reçu : réponses HTML sur 8081.
- 10:0x Triage : ...
- 10:xx Cause n°1 identifiée : ...
- 10:xx Service rétabli (fin de l'impact).
- 10:xx Fuite mémoire et zombies neutralisés.

## Causes
1. Permissions de /etc/webapp/config.json incompatibles avec User=webapp.
2. Disque de données saturé par un fichier supprimé maintenu ouvert (metrics-agent).
3. Port 8081 occupé par un service oublié (legacy-admin), qui répondait 200 en HTML.
4. Fuite mémoire dans cache-warmer (contenue par MemoryMax).
5. Zombies : report-worker ne récupère pas ses enfants.
Pour chacune : pourquoi ce n'a pas été détecté plus tôt ?

## Ce qui a bien fonctionné
Ex. : la limite MemoryMax a protégé le reste de la machine.

## Actions correctives
| Action | Type (prévention / détection / atténuation) | Responsable | Échéance |
|---|---|---|---|
| Déployer la config avec les bons droits via Ansible | prévention | ... | ... |
| Health check qui valide le corps JSON, pas seulement le code 200 | détection | ... | ... |
| Alerte sur df ET sur lsof +L1 / écart df-du | détection | ... | ... |
| Inventaire et suppression des services non documentés | prévention | ... | ... |
| Cache borné dans cache-warmer + alerte sur NRestarts | prévention | ... | ... |
| Corriger report-worker (wait / SIGCHLD) | prévention | ... | ... |
```

> [!TIP]
> Les meilleures actions correctives portent sur la **détection** et la **prévention systémique** (automatisation, tests, alertes), pas sur « faire plus attention ». Chaque action doit avoir un responsable et une échéance, sinon elle ne sera jamais faite.

## Vérification

```bash
curl -s localhost:8081                                   # {"service": "webapp", "status": "ok"}
systemctl is-active webapp                               # active
df -h /srv/app-data | tail -1                            # bien en dessous de 100 %
sudo lsof +L1 2>/dev/null | grep -c app-data             # 0
ps -eo stat | grep -c '^Z'                               # 0
systemctl is-active cache-warmer legacy-admin metrics-agent report-worker   # inactive x4 (ou unknown)
stat -c '%a %U:%G' /etc/webapp/config.json               # 640 root:webapp
test -s ~/code/devops-journey/labs/linux-18-incident/postmortem.md && echo "postmortem OK"
```

<details>
<summary>Dépannage : le script s'arrête avec une erreur</summary>

1. Il doit être lancé avec `sudo` sur une VM avec systemd (pas un conteneur, pas Codespaces).
2. Si une étape a échoué à mi-chemin, lance `sudo /usr/local/sbin/incident.sh cleanup` puis `start` à nouveau.
3. Si `mount -o loop` échoue, vérifie que des périphériques loop sont disponibles : `losetup -f`.

</details>

Nettoyage final :

```bash
sudo /usr/local/sbin/incident.sh cleanup
sudo rm /usr/local/sbin/incident.sh
```

## Pour aller plus loin

- Maintenant que c'est fini, **lis le script** et compare chaque panne avec ton diagnostic : y a-t-il un indice que tu as manqué ?
- Refais le lab en te chronométrant, puis une semaine plus tard sans aucun indice.
- Écris toi-même une panne supplémentaire (inodes épuisés, `fstab` cassé, certificat expiré) et fais-la diagnostiquer par quelqu'un d'autre.
- Lis le chapitre *Postmortem Culture* du SRE Book et ajoute une section « Leçons apprises » à ton postmortem.
