---
title: "Lab — sysinfo.sh, un inventaire machine en JSON"
description: "Écrire un outil en ligne de commande qui collecte OS, CPU, mémoire, disques, réseau et services d'un Linux et produit un JSON valide, puis l'exploiter avec jq sur une ou plusieurs machines."
track: bash
order: 9
kind: lab
level: avance
duration: 105
objectives:
  - "Collecter des informations système depuis /proc, /etc/os-release, df, ip et systemctl"
  - "Produire du JSON valide en Bash sans concaténation de chaînes, grâce à jq -n"
  - "Concevoir une CLI propre (options, aide, codes de sortie, écriture atomique)"
  - "Interroger et agréger les inventaires de plusieurs machines avec jq"
prerequisites:
  - "bash/08-jq-yq"
environment:
  name: "Ubuntu avec systemd : Killercoda Ubuntu, VM Multipass ou WSL2"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Aucun coût. Le script lit /proc : il ne fonctionne pas sur macOS. Dans un conteneur Docker, il tourne mais la section services sera vide (pas de systemd)."
tasks:
  - title: "Explorer les sources de données (/proc, os-release, df, ip -j, systemctl)"
  - title: "Écrire les fonctions os_json et cpu_json et valider leur sortie avec jq"
  - title: "Ajouter mémoire et disques"
  - title: "Ajouter réseau et services"
  - title: "Assembler le document, gérer les options et l'écriture atomique"
  - title: "Interroger l'inventaire avec jq et agréger plusieurs machines"
  - title: "Passer ShellCheck et pousser dans devops-journey"
quiz:
  - q: "Pourquoi le script force-t-il `LC_ALL=C` ?"
    options: ["Pour accélérer awk", "Avec une locale française, printf peut écrire 47,7 au lieu de 47.7, ce qui produit un JSON invalide", "Parce que jq l'exige", "Pour afficher les messages en anglais uniquement"]
    answer: 1
    explain: "Certaines implémentations d'awk et de printf utilisent le séparateur décimal de la locale. JSON n'accepte que le point. Fixer LC_ALL=C rend la sortie déterministe."
  - q: "Pourquoi utiliser MemAvailable plutôt que MemFree pour calculer la mémoire utilisée ?"
    options: ["MemFree n'existe pas", "MemFree ignore le cache disque récupérable : il sous-estime fortement la mémoire disponible", "MemAvailable est en Mo", "C'est la même valeur"]
    answer: 1
    explain: "Linux utilise la RAM libre comme cache. Ce cache est rendu dès qu'une application en a besoin. MemAvailable estime ce qui est réellement disponible sans swapper."
  - q: "Quelle commande fusionne trois fichiers d'inventaire en un seul tableau JSON ?"
    options: ["cat *.json", "jq -s '.' a.json b.json c.json", "jq '.[]' *.json", "paste a.json b.json c.json"]
    answer: 1
    explain: "-s (slurp) lit tous les documents d'entrée et les place dans un seul tableau, sur lequel on peut ensuite filtrer, trier et agréger."
sources:
  - title: "Parcours Linux (administration et scripting)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "JSON : le parcours"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/json/parcours/"
    author: "Stéphane Robert"
  - title: "proc(5) — le système de fichiers /proc"
    url: "https://man7.org/linux/man-pages/man5/proc.5.html"
  - title: "jq Manual"
    url: "https://jqlang.org/manual/"
videos:
  - title: "Le système de fichiers /proc sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=linux+%2Fproc+meminfo+cpuinfo+explication"
    lang: fr
  - title: "Bash and jq to build JSON (search)"
    url: "https://www.youtube.com/results?search_query=bash+jq+create+json+script"
    lang: en
---

## Contexte

Avant d'automatiser un parc avec Ansible ou de le superviser avec Prometheus, il faut savoir **ce qu'il y a sur chaque machine**. Tu vas écrire `sysinfo.sh`, un petit outil qui produit un inventaire JSON standardisé. Le JSON est le bon format de sortie : il se stocke, se compare, se pousse dans une API et s'interroge avec jq.

Format de sortie visé :

```json
{
  "hostname": "web-01",
  "collected_at": "2025-03-10T08:12:44Z",
  "sysinfo_version": "1.0.0",
  "os": {"id": "ubuntu", "version": "24.04", "pretty_name": "Ubuntu 24.04 LTS", "kernel": "6.8.0-31-generic", "arch": "x86_64", "uptime_seconds": 86412},
  "cpu": {"model": "AMD EPYC 7B13", "cores": 2, "load": {"1m": 0.12, "5m": 0.08, "15m": 0.05}},
  "memory": {"total_mib": 3920, "available_mib": 2050, "used_percent": 47.7, "swap_total_mib": 0, "swap_used_mib": 0},
  "disks": [{"device": "/dev/sda1", "mount": "/", "size_bytes": 41555521536, "used_bytes": 9876543210, "avail_bytes": 31678978326, "used_percent": 23.8}],
  "network": {"default_gateway": "10.0.0.1", "interfaces": [{"name": "ens3", "state": "UP", "mac": "52:54:00:12:34:56", "ipv4": ["10.0.0.5/24"], "ipv6": []}]},
  "services": {"manager": "systemd", "running_count": 21, "failed_count": 0, "running": ["cron.service", "ssh.service"], "failed": []}
}
```

> [!IMPORTANT]
> Règle d'or du lab : **aucun JSON construit à la main** avec `echo` et des guillemets échappés. Chaque objet sort de `jq -n --arg/--argjson`, ou d'un `printf` qui ne contient que des nombres.

## Étape 1 — Explorer les sources de données

Ouvre le playground Killercoda Ubuntu (ou ta VM), installe les outils et regarde chaque source :

```bash
sudo apt update && sudo apt install -y jq shellcheck
cat /etc/os-release
cat /proc/uptime                          # secondes depuis le démarrage, temps idle
grep -m1 'model name' /proc/cpuinfo; nproc
cat /proc/loadavg
grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo
df -P -B1 -x tmpfs -x devtmpfs -x squashfs
ip -j addr show | jq '.[0]'               # iproute2 sait déjà sortir du JSON
ip -j route show default | jq .
systemctl list-units --type=service --state=running --no-legend --plain | head -3
```

> [!TIP]
> Avant d'analyser la sortie texte d'une commande, cherche si elle sait produire du JSON : `ip -j`, `lsblk -J`, `findmnt -J`, `docker inspect`, `systemctl show --output=json` (selon les versions). C'est plus robuste que n'importe quel `awk`.

## Étape 2 — Squelette, OS et CPU

Crée le dossier et le squelette dans ton dépôt :

```bash
mkdir -p ~/code/devops-journey/bash/sysinfo && cd ~/code/devops-journey/bash/sysinfo
```

Écris d'abord l'en-tête (shebang, `set -Eeuo pipefail`, `export LC_ALL=C`), puis deux fonctions :

- `os_json` : source `/etc/os-release` **dans un sous-shell** (pour ne pas polluer tes variables avec `ID`, `NAME`…), puis `jq -n` avec `--arg` pour les chaînes et `--argjson` pour l'uptime.
- `cpu_json` : modèle depuis `/proc/cpuinfo` (avec repli sur `lscpu`, car les CPU ARM n'ont pas toujours de ligne `model name`), cœurs avec `nproc`, charge avec `read -r l1 l5 l15 _ < /proc/loadavg`.

Teste chaque fonction isolément en sourçant le fichier sans lancer `main` :

```bash
bash -c 'source <(sed "/^main \"\$@\"$/d" sysinfo.sh); os_json; cpu_json'
```

## Étape 3 — Mémoire et disques

- `memory_json` : un seul `awk` sur `/proc/meminfo` qui imprime un objet ne contenant que des nombres, validé par `| jq .`.
- `disks_json` : `df -P -B1` (format POSIX, tailles en octets), `awk` vers du TSV, puis `jq -R -s` pour transformer les lignes en tableau d'objets. Calcule `used_percent` avec une décimale.

Attention à `df` : s'il ne trouve aucun système de fichiers après exclusions, il renvoie 1 et `pipefail` arrêterait le script. Protège-le avec `{ df ... || true; }`.

## Étape 4 — Réseau et services

- `network_json` : `ip -j addr show` filtré par jq (exclure `lo`, garder IPv4 et IPv6 globales), plus la passerelle par défaut via `ip -j route show default`. Prévois un repli `[]` si `ip` est absent.
- `services_json` : seulement si systemd est le gestionnaire actif (`[[ -d /run/systemd/system ]]`), sinon un objet vide avec `manager: "none"`.

## Étape 5 — Assembler et finaliser la CLI

La fonction `main` gère les options `-c` (compact), `-o FICHIER`, `-h`, `-V`, vérifie les prérequis, assemble le document avec un dernier `jq -n` et écrit la sortie. Avec `-o`, écris dans un fichier temporaire puis `mv`, pour qu'un lecteur ne voie jamais un fichier à moitié écrit.

<details>
<summary>Solution complète : sysinfo.sh</summary>

```bash
#!/usr/bin/env bash
# sysinfo.sh — inventaire JSON d'une machine Linux (os, cpu, mémoire, disques, réseau, services)
set -Eeuo pipefail
export LC_ALL=C   # point décimal et messages stables, quelle que soit la langue du système

readonly VERSION="1.0.0"
readonly SCRIPT_NAME="${0##*/}"
compact=0
output=""

usage() {
  cat <<USAGE
Usage: ${SCRIPT_NAME} [-c] [-o FICHIER] [-h] [-V]

Affiche un inventaire JSON de la machine sur stdout.

  -c          JSON compact (une ligne)
  -o FICHIER  écrit dans FICHIER au lieu de stdout
  -V          affiche la version
  -h          affiche cette aide
USAGE
}

die() { printf '%s: %s\n' "$SCRIPT_NAME" "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "commande requise introuvable : $1"; }

# Transforme des lignes de texte (stdin) en tableau JSON de chaînes
lines_to_json() { jq -R -s 'split("\n") | map(select(length > 0))'; }

os_json() {
  (
    if [[ -r /etc/os-release ]]; then
      # shellcheck source=/dev/null
      . /etc/os-release
    fi
    jq -n \
      --arg id "${ID:-unknown}" \
      --arg version "${VERSION_ID:-}" \
      --arg pretty "${PRETTY_NAME:-}" \
      --arg kernel "$(uname -r)" \
      --arg arch "$(uname -m)" \
      --argjson uptime "$(cut -d. -f1 /proc/uptime)" \
      '{id: $id, version: $version, pretty_name: $pretty, kernel: $kernel, arch: $arch, uptime_seconds: $uptime}'
  )
}

cpu_json() {
  local model cores l1 l5 l15
  model=$(awk -F': ' '/^model name/ {print $2; exit}' /proc/cpuinfo)
  if [[ -z "$model" ]] && command -v lscpu >/dev/null 2>&1; then
    model=$(lscpu | awk -F': +' '/^Model name/ {print $2; exit}')
  fi
  cores=$(nproc)
  read -r l1 l5 l15 _ < /proc/loadavg
  jq -n --arg model "${model:-unknown}" --argjson cores "$cores" \
        --argjson l1 "$l1" --argjson l5 "$l5" --argjson l15 "$l15" \
    '{model: $model, cores: $cores, load: {"1m": $l1, "5m": $l5, "15m": $l15}}'
}

memory_json() {
  awk '/^MemTotal:/ {t=$2} /^MemAvailable:/ {a=$2} /^SwapTotal:/ {st=$2} /^SwapFree:/ {sf=$2}
       END {printf "{\"total_mib\": %d, \"available_mib\": %d, \"used_percent\": %.1f, \"swap_total_mib\": %d, \"swap_used_mib\": %d}\n",
                   t/1024, a/1024, (t-a)*100/t, st/1024, (st-sf)/1024}' /proc/meminfo | jq '.'
}

disks_json() {
  { df -P -B1 -x tmpfs -x devtmpfs -x squashfs -x efivarfs 2>/dev/null || true; } \
    | awk 'NR > 1 {print $1 "\t" $6 "\t" $2 "\t" $3 "\t" $4}' \
    | jq -R -s '
        split("\n") | map(select(length > 0) | split("\t")
        | {device: .[0], mount: .[1],
           size_bytes: (.[2] | tonumber), used_bytes: (.[3] | tonumber), avail_bytes: (.[4] | tonumber)}
        | .used_percent = (if .size_bytes > 0 then ((.used_bytes * 1000 / .size_bytes) | round) / 10 else 0 end))'
}

network_json() {
  local ifaces gateway
  ifaces=$(ip -j addr show 2>/dev/null | jq '[.[] | select(.ifname != "lo") | {
      name: .ifname, state: .operstate, mac: .address,
      ipv4: [.addr_info[]? | select(.family == "inet") | "\(.local)/\(.prefixlen)"],
      ipv6: [.addr_info[]? | select(.family == "inet6" and .scope == "global") | "\(.local)/\(.prefixlen)"]
    }]' || echo '[]')
  gateway=$(ip -j route show default 2>/dev/null | jq -r '.[0].gateway // empty' || true)
  jq -n --argjson ifaces "$ifaces" --arg gw "$gateway" \
    '{default_gateway: (if $gw == "" then null else $gw end), interfaces: $ifaces}'
}

services_json() {
  if [[ -d /run/systemd/system ]] && command -v systemctl >/dev/null 2>&1; then
    local running failed
    running=$(systemctl list-units --type=service --state=running --no-legend --plain | awk '{print $1}' | lines_to_json)
    failed=$(systemctl list-units --type=service --state=failed --no-legend --plain | awk '{print $1}' | lines_to_json)
    jq -n --argjson running "$running" --argjson failed "$failed" \
      '{manager: "systemd", running_count: ($running | length), failed_count: ($failed | length), running: $running, failed: $failed}'
  else
    jq -n '{manager: "none", running_count: 0, failed_count: 0, running: [], failed: []}'
  fi
}

main() {
  local opt
  while getopts ":co:hV" opt; do
    case "$opt" in
      c) compact=1 ;;
      o) output="$OPTARG" ;;
      h) usage; exit 0 ;;
      V) echo "$VERSION"; exit 0 ;;
      :) printf '%s: -%s attend une valeur\n' "$SCRIPT_NAME" "$OPTARG" >&2; usage >&2; exit 2 ;;
      \?) printf '%s: option inconnue -%s\n' "$SCRIPT_NAME" "$OPTARG" >&2; usage >&2; exit 2 ;;
    esac
  done
  shift $((OPTIND - 1))
  (( $# == 0 )) || { usage >&2; exit 2; }

  need jq
  need awk
  [[ -r /proc/meminfo ]] || die "ce script cible Linux : /proc est introuvable"

  local doc
  doc=$(jq -n \
    --arg hostname "$(uname -n)" \
    --arg collected_at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    --arg version "$VERSION" \
    --argjson os "$(os_json)" \
    --argjson cpu "$(cpu_json)" \
    --argjson memory "$(memory_json)" \
    --argjson disks "$(disks_json)" \
    --argjson network "$(network_json)" \
    --argjson services "$(services_json)" \
    '{hostname: $hostname, collected_at: $collected_at, sysinfo_version: $version,
      os: $os, cpu: $cpu, memory: $memory, disks: $disks, network: $network, services: $services}')

  local filter='.'
  local -a jq_opts=(-M)
  if (( compact )); then jq_opts+=(-c); fi

  if [[ -n "$output" ]]; then
    local tmp
    tmp=$(mktemp "${output}.XXXXXX")
    jq "${jq_opts[@]}" "$filter" <<< "$doc" > "$tmp"
    mv -- "$tmp" "$output"
  else
    jq "${jq_opts[@]}" "$filter" <<< "$doc"
  fi
}

main "$@"
```

Points à remarquer :

- Chaque section est une fonction qui écrit un JSON valide sur stdout : elle se teste seule et s'assemble avec `--argjson`.
- `uname -n` remplace `hostname`, absent de certaines images minimales.
- Le tableau `jq_opts` démarre avec `-M` (pas de couleur) pour ne jamais être vide : `"${tab[@]}"` sur un tableau vide déclenche une erreur `set -u` sur les vieux Bash.

</details>

```bash
chmod +x sysinfo.sh
./sysinfo.sh | head -20
./sysinfo.sh -c | wc -l          # 1
./sysinfo.sh -o inventaire.json && jq -e . inventaire.json >/dev/null && echo "JSON valide"
./sysinfo.sh -x; echo "code=$?"  # 2
```

## Étape 6 — Exploiter l'inventaire avec jq

Réponds à chaque question avec une commande jq sur `inventaire.json`.

1. Afficher une ligne de résumé : `hostname | OS | cœurs | RAM en Gio`.
2. Lister les points de montage remplis à plus de 80 % (abaisse le seuil à 10 pour avoir un résultat).
3. Sortir en erreur (code non nul) si un service systemd est en échec, pour l'utiliser dans un script de contrôle.
4. Afficher toutes les adresses IPv4 de la machine, une par ligne.

<details>
<summary>Solutions</summary>

```bash
# 1. Résumé
jq -r '"\(.hostname) | \(.os.pretty_name) | \(.cpu.cores) cœurs | \(.memory.total_mib / 1024 * 10 | round / 10) Gio"' inventaire.json

# 2. Disques au-dessus d'un seuil passé en argument
jq -r --argjson seuil 80 '.disks[] | select(.used_percent > $seuil) | "\(.mount) \(.used_percent)%"' inventaire.json

# 3. Contrôle des services : -e renvoie 1 si le résultat est false
jq -e '.services.failed_count == 0' inventaire.json >/dev/null && echo "aucun service en échec" || echo "ALERTE services en échec"

# 4. Toutes les IPv4, sans le masque
jq -r '.network.interfaces[].ipv4[] | split("/")[0]' inventaire.json
```

</details>

### Plusieurs machines

Le vrai intérêt arrive avec un parc. Tu n'as qu'une machine ? Simule-en trois avec des conteneurs (la section services sera vide, c'est normal), ou utilise SSH si tu as plusieurs VM :

```bash
mkdir -p parc
./sysinfo.sh -o parc/local.json
for img in debian:12 ubuntu:24.04 rockylinux:9; do
  name=$(echo "$img" | tr ':.' '--')
  docker run --rm -v "$PWD/sysinfo.sh:/sysinfo.sh:ro" --hostname "$name" "$img" \
    bash -c 'command -v jq >/dev/null || { (apt-get update -qq && apt-get install -y -qq jq iproute2) >/dev/null 2>&1 || dnf install -y -q jq iproute >/dev/null; }; /sysinfo.sh' \
    > "parc/$name.json"
done
ls parc

# Avec de vraies machines, le script voyage sur stdin :
# ssh web-01 'bash -s' < sysinfo.sh > parc/web-01.json
```

Puis interroge le parc entier avec `jq -s` :

```bash
# Tableau récapitulatif
jq -rs '.[] | [.hostname, .os.id, .os.version, .cpu.cores, .memory.total_mib] | @tsv' parc/*.json | column -t

# Nombre de machines par distribution
jq -s 'group_by(.os.id) | map({os: .[0].os.id, machines: length})' parc/*.json

# La machine la plus chargée
jq -rs 'max_by(.cpu.load."1m") | "\(.hostname) \(.cpu.load."1m")"' parc/*.json
```

> [!NOTE]
> Docker n'est pas encore couvert à ce stade du parcours ; si tu n'es pas à l'aise, lance seulement le script en local et copie `inventaire.json` sous trois noms en modifiant `hostname` avec jq : `jq '.hostname = "web-02"' inventaire.json > parc/web-02.json`.

## Étape 7 — Qualité et publication

```bash
shellcheck sysinfo.sh && echo "ShellCheck OK"
cat > README.md <<'EOF'
# sysinfo.sh

Inventaire JSON d'une machine Linux : os, cpu, mémoire, disques, réseau, services.

    ./sysinfo.sh | jq .
    ./sysinfo.sh -c -o /var/lib/sysinfo/$(uname -n).json
    ssh hote 'bash -s' < sysinfo.sh > hote.json
EOF
cd ~/code/devops-journey
git add bash/sysinfo
git commit -m "bash: sysinfo.sh, inventaire machine en JSON"
git push
```

## Vérification

```bash
cd ~/code/devops-journey/bash/sysinfo
./sysinfo.sh | jq -e 'has("os") and has("cpu") and has("memory") and has("disks") and has("network") and has("services")'   # true
./sysinfo.sh | jq -e '.cpu.cores >= 1 and .memory.total_mib > 0 and (.disks | length) >= 1'                                  # true
./sysinfo.sh | jq -e '.services.manager == "systemd"'          # true sur Killercoda ou une VM
shellcheck sysinfo.sh && echo OK
```

<details>
<summary>Dépannage</summary>

- **`jq: error ... Invalid numeric literal`** : une section a produit autre chose que du JSON. Lance chaque fonction seule (commande de l'étape 2) et passe sa sortie à `jq .` pour trouver laquelle.
- **`--argjson` refuse une valeur vide** : une commande n'a rien renvoyé (par exemple `nproc` absent). Ajoute une valeur de repli : `"${cores:-0}"`.
- **Le pourcentage s'affiche avec une virgule** : `export LC_ALL=C` manque en tête du script.
- **`ip: command not found` dans un conteneur** : installe `iproute2` (Debian/Ubuntu) ou `iproute` (RHEL), ou accepte le repli `[]`.
- **La liste des disques est vide dans Docker** : normal si toutes les partitions visibles sont exclues ; retire `-x` pour voir l'`overlay` du conteneur.

</details>

## Pour aller plus loin

- Ajoute une section `packages` (nombre de paquets installés via `dpkg-query -f '.\n' -W | wc -l` ou `rpm -qa | wc -l`) et une section `listening` à partir de `ss -Htlnp`.
- Ajoute une option `-s os,cpu` pour ne collecter que certaines sections.
- Planifie le script avec un timer systemd et compare deux inventaires dans le temps avec `diff <(jq -S . hier.json) <(jq -S . aujourdhui.json)`.
- Écris des tests Bats qui valident le schéma avec `jq -e`.
