---
title: "Lab — Un script de sauvegarde digne de la production"
description: "Écrire backup.sh : archives tar.gz horodatées, somme SHA-256, rotation, options getopts, logs, dry-run et verrou, validé par ShellCheck et une suite de tests Bats, puis publié sur GitHub."
track: bash
order: 6
kind: lab
level: avance
duration: 120
objectives:
  - "Concevoir un script avec une interface en ligne de commande claire et des codes de sortie précis"
  - "Garantir l'atomicité d'une archive et le nettoyage des fichiers temporaires"
  - "Mettre en place une rotation par nombre d'archives"
  - "Obtenir zéro avertissement ShellCheck et une suite Bats verte"
  - "Publier le script et ses tests dans devops-journey"
prerequisites:
  - "bash/05-scripts-robustes"
environment:
  name: "Ubuntu (WSL2, VM Multipass ou Killercoda Ubuntu)"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Aucun coût. Les paquets shellcheck et bats sont dans les dépôts Ubuntu. Sur macOS : brew install shellcheck bats-core."
tasks:
  - title: "Installer shellcheck et bats, créer l'arborescence dans devops-journey"
  - title: "Écrire backup.sh selon le cahier des charges"
  - title: "Tester à la main : aide, erreurs, archive, somme, rotation, dry-run, échec"
  - title: "Obtenir zéro avertissement ShellCheck"
  - title: "Écrire la suite Bats et la faire passer au vert"
  - title: "Planifier le script et vérifier qu'un échec laisse une trace"
  - title: "Pousser le script et ses tests sur GitHub"
quiz:
  - q: "Pourquoi écrire l'archive dans un fichier temporaire puis faire `mv` vers le nom final ?"
    options: ["mv compresse mieux", "Un renommage dans le même système de fichiers est atomique : on n'a jamais d'archive tronquée sous le nom final", "tar ne sait pas écrire un nom avec date", "Pour contourner les droits"]
    answer: 1
    explain: "Si tar échoue ou si le script est tué, seul le fichier temporaire est incomplet, et le trap EXIT le supprime. Une archive qui porte le nom final est donc toujours complète."
  - q: "Pourquoi la rotation s'exécute-t-elle APRÈS la création réussie de l'archive ?"
    options: ["Pour gagner du temps", "Si la sauvegarde échoue, on ne doit surtout pas supprimer les anciennes archives", "Parce que find l'exige", "C'est indifférent"]
    answer: 1
    explain: "C'est le scénario catastrophe du disque plein : supprimer d'abord puis échouer laisse zéro sauvegarde. Avec set -e, un échec de tar arrête le script avant la rotation."
  - q: "Que vérifie `shasum -a 256 -c ./*.sha256` dans le dossier des sauvegardes ?"
    options: ["Que l'archive est compressée", "Que l'empreinte enregistrée correspond au contenu actuel de chaque archive", "Que le dossier existe", "Que le script est exécutable"]
    answer: 1
    explain: "-c relit le fichier de sommes et recalcule l'empreinte de chaque fichier listé. C'est aussi la commande à lancer avant une restauration pour détecter une corruption."
sources:
  - title: "Parcours Linux (scripting et sauvegardes)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "ShellCheck — wiki des règles"
    url: "https://www.shellcheck.net/wiki/"
  - title: "Bats-core — documentation"
    url: "https://bats-core.readthedocs.io/en/stable/"
  - title: "GNU tar manual"
    url: "https://www.gnu.org/software/tar/manual/tar.html"
videos:
  - title: "Script de sauvegarde Bash (recherche)"
    url: "https://www.youtube.com/results?search_query=script+bash+sauvegarde+rotation+tar"
    lang: fr
  - title: "Bats testing framework tutorial (search)"
    url: "https://www.youtube.com/results?search_query=bats+core+bash+automated+testing+tutorial"
    lang: en
---

## Contexte

L'API `relay` stocke ses données et sa configuration sur un serveur. On te demande une sauvegarde quotidienne, simple, sans outil tiers, mais **fiable** : si elle échoue, quelqu'un doit le savoir, et une sauvegarde ratée ne doit jamais détruire les précédentes.

Cahier des charges de `backup.sh` :

| Exigence | Détail |
|---|---|
| Interface | `backup.sh -d DEST [-k N] [-p PREFIXE] [-l LOG] [-n] [-v] SOURCE...` |
| Archive | `DEST/PREFIXE-AAAAMMJJTHHMMSS.tar.gz`, chemins relatifs, noms avec espaces supportés |
| Intégrité | archive relue après écriture, somme SHA-256 dans un fichier `.sha256` |
| Atomicité | jamais d'archive partielle sous le nom final, aucun fichier temporaire laissé |
| Rotation | garder les N archives les plus récentes (défaut 7), seulement après un succès |
| Sécurité | `set -Eeuo pipefail`, verrou contre les exécutions concurrentes |
| Logs | horodatés sur stderr, et dans un fichier si `-l` |
| Codes | 0 succès, 1 erreur d'exécution, 2 mauvaise utilisation |
| Qualité | ShellCheck sans avertissement, suite Bats verte |

> [!TIP]
> Essaie d'écrire le script toi-même à partir du squelette de la leçon précédente. La solution complète est fournie, mais tu apprendras bien plus en la comparant à ta version qu'en la copiant.

## Étape 1 — Préparer l'environnement

```bash
sudo apt update && sudo apt install -y shellcheck bats git tar
shellcheck --version | head -2
bats --version
```

Place-toi dans ton dépôt (sur Killercoda, clone-le d'abord avec `git clone https://github.com/<ton-pseudo>/devops-journey.git ~/code/devops-journey`) :

```bash
cd ~/code/devops-journey
mkdir -p bash/backup/test
cd bash/backup
```

Crée des données d'exemple qui imitent celles de `relay`, dont un dossier avec un espace dans son nom :

```bash
mkdir -p "$HOME/relay-data/notes" "$HOME/relay-data/conf prod"
for i in $(seq 1 20); do echo "note $i" > "$HOME/relay-data/notes/note-$i.txt"; done
echo "PORT=8080" > "$HOME/relay-data/conf prod/relay.env"
find "$HOME/relay-data" -type f | wc -l     # 21
```

> [!NOTE]
> Écris `"$HOME/..."` et non `"~/..."` : le tilde n'est pas développé entre guillemets, tu créerais un dossier nommé littéralement `~`.

## Étape 2 — Écrire le script

Découpe le travail en fonctions : `usage`, `log`/`info`/`debug`/`die`, `run` (dry-run), `cleanup` (trap), `parse_args` (getopts), `lock` (flock), `create_archive`, `rotate`, `main`. Crée `backup.sh` et rends-le exécutable avec `chmod +x backup.sh`.

Points de conception à respecter :

1. Toutes les validations (options, sources) avant la moindre écriture.
2. `tar` écrit dans `mktemp "$dest/.prefix.XXXXXX"`, puis `tar -tzf` relit l'archive, puis `mv` vers le nom final.
3. Pour stocker des chemins relatifs, `tar -C dossier_parent nom` pour chaque source.
4. La rotation s'appuie sur l'ordre du glob : des noms horodatés se trient chronologiquement.

<details>
<summary>Solution complète : backup.sh</summary>

```bash
#!/usr/bin/env bash
# backup.sh — archive des dossiers en tar.gz avec rotation, logs et verrou.
set -Eeuo pipefail

readonly SCRIPT_NAME="${0##*/}"
readonly VERSION="1.0.0"

# Valeurs par défaut (surchargées par les options)
dest=""
keep=7
prefix="backup"
logfile=""
dry_run=0
verbose=0
tmp_archive=""

usage() {
  cat <<USAGE
Usage: ${SCRIPT_NAME} -d DEST [-k N] [-p PREFIXE] [-l LOG] [-n] [-v] SOURCE...

Archive une ou plusieurs SOURCES dans DEST/PREFIXE-AAAAMMJJTHHMMSS.tar.gz,
vérifie l'archive, écrit sa somme SHA-256 et ne garde que les N plus récentes.

  -d DEST     dossier de destination (obligatoire, créé si absent)
  -k N        nombre d'archives à conserver (défaut : 7, minimum 1)
  -p PREFIXE  préfixe des archives (défaut : backup)
  -l LOG      fichier de log en plus de stderr
  -n          dry-run : affiche les actions sans rien modifier
  -v          mode verbeux
  -V          affiche la version
  -h          affiche cette aide

Codes de sortie : 0 succès, 1 erreur d'exécution, 2 mauvaise utilisation.
USAGE
}

log() {
  local level="$1"; shift
  local line
  line="$(date '+%Y-%m-%dT%H:%M:%S%z') ${level} ${SCRIPT_NAME}: $*"
  printf '%s\n' "$line" >&2
  if [[ -n "$logfile" ]]; then
    printf '%s\n' "$line" >> "$logfile"
  fi
}
info()  { log INFO "$@"; }
debug() { if (( verbose )); then log DEBUG "$@"; fi; }
die()   { log ERROR "$@"; exit 1; }
usage_error() { printf '%s: %s\n' "$SCRIPT_NAME" "$*" >&2; usage >&2; exit 2; }

# Exécute une commande, ou l'affiche seulement en dry-run
run() {
  if (( dry_run )); then
    info "[dry-run] $*"
  else
    debug "exec: $*"
    "$@"
  fi
}

# shellcheck disable=SC2317  # fonction appelée par trap
cleanup() {
  local rc=$?
  if [[ -n "$tmp_archive" && -e "$tmp_archive" ]]; then
    rm -f -- "$tmp_archive"
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'log ERROR "échec ligne $LINENO : $BASH_COMMAND"' ERR

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1"
  else
    shasum -a 256 "$1"
  fi
}

parse_args() {
  local opt
  while getopts ":d:k:p:l:nvVh" opt; do
    case "$opt" in
      d) dest="$OPTARG" ;;
      k) keep="$OPTARG" ;;
      p) prefix="$OPTARG" ;;
      l) logfile="$OPTARG" ;;
      n) dry_run=1 ;;
      v) verbose=1 ;;
      V) echo "$VERSION"; exit 0 ;;
      h) usage; exit 0 ;;
      :) usage_error "l'option -$OPTARG attend une valeur" ;;
      \?) usage_error "option inconnue : -$OPTARG" ;;
    esac
  done
}

lock() {
  if command -v flock >/dev/null 2>&1; then
    exec 9>"${dest}/.${prefix}.lock"
    flock -n 9 || die "une sauvegarde '${prefix}' est déjà en cours dans ${dest}"
  else
    debug "flock absent : pas de verrou"
  fi
}

create_archive() {
  local archive="$1"; shift
  local -a tar_args=()
  local src parent
  for src in "$@"; do
    parent="$(cd "$(dirname -- "$src")" && pwd)"
    tar_args+=(-C "$parent" "$(basename -- "$src")")
  done

  if (( dry_run )); then
    info "[dry-run] tar -czf ${archive} ${tar_args[*]}"
    return 0
  fi

  tmp_archive="$(mktemp "${dest}/.${prefix}.XXXXXX")"
  tar -czf "$tmp_archive" "${tar_args[@]}"
  tar -tzf "$tmp_archive" >/dev/null || die "archive illisible : $tmp_archive"
  mv -- "$tmp_archive" "$archive"
  tmp_archive=""
  (cd "$dest" && sha256 "${archive##*/}") > "${archive}.sha256"
  info "archive créée : ${archive} ($(du -h "$archive" | cut -f1))"
}

rotate() {
  local -a archives=()
  local f i excess
  for f in "$dest/$prefix"-*.tar.gz; do
    [[ -e "$f" ]] && archives+=("$f")
  done
  excess=$(( ${#archives[@]} - keep ))
  if (( excess <= 0 )); then
    debug "rotation : ${#archives[@]} archive(s), rien à supprimer"
    return 0
  fi
  # Les noms contiennent un horodatage : l'ordre du glob est chronologique
  for (( i = 0; i < excess; i++ )); do
    info "rotation : suppression de ${archives[i]##*/}"
    run rm -f -- "${archives[i]}" "${archives[i]}.sha256"
  done
}

main() {
  parse_args "$@"
  shift $((OPTIND - 1))

  [[ -n "$dest" ]] || usage_error "-d DEST est obligatoire"
  if [[ ! "$keep" =~ ^[0-9]+$ ]] || (( 10#$keep < 1 )); then
    usage_error "-k attend un entier >= 1"
  fi
  keep=$(( 10#$keep ))
  [[ "$prefix" =~ ^[A-Za-z0-9._-]+$ ]] || usage_error "préfixe invalide : $prefix"
  (( $# > 0 )) || usage_error "au moins une SOURCE est requise"

  local src
  for src in "$@"; do
    [[ -e "$src" ]] || die "source introuvable : $src"
  done

  if [[ ! -d "$dest" ]]; then
    run mkdir -p -- "$dest"
  fi
  if (( ! dry_run )); then
    lock
  fi

  local archive
  archive="${dest}/${prefix}-$(date +%Y%m%dT%H%M%S).tar.gz"
  [[ ! -e "$archive" ]] || die "l'archive existe déjà : $archive (relance dans une seconde)"

  info "début : $# source(s) vers ${dest}, rétention ${keep}"
  create_archive "$archive" "$@"
  rotate
  info "terminé"
}

main "$@"
```

Remarques sur la solution :

- `mktemp` crée l'archive en mode `600` : seules les personnes autorisées peuvent lire la sauvegarde, ce qui est souhaitable pour des données applicatives.
- `10#$keep` force la base 10 : sans cela, `-k 08` serait lu comme un nombre octal invalide.
- Le verrou est un fichier `.PREFIXE.lock` dans la destination ; il est libéré automatiquement à la fin du processus.
- Le commentaire `# shellcheck disable=SC2317` évite un faux positif possible sur une fonction appelée uniquement par `trap`.

</details>

## Étape 3 — Tester à la main

```bash
./backup.sh; echo "code=$?"                                        # usage, code 2
./backup.sh -d /tmp/bk -k zero "$HOME/relay-data"; echo "code=$?"  # code 2
./backup.sh -d /tmp/bk /nexiste/pas; echo "code=$?"                # code 1
./backup.sh -v -d /tmp/bk "$HOME/relay-data/notes" "$HOME/relay-data/conf prod"; echo "code=$?"
ls -l /tmp/bk
tar -tzf /tmp/bk/backup-*.tar.gz | head
(cd /tmp/bk && sha256sum -c ./*.sha256)
```

Teste ensuite la rotation en fabriquant de fausses archives anciennes :

```bash
for d in 20240101 20240102 20240103 20240104 20240105 20240106 20240107 20240108; do
  touch "/tmp/bk/backup-${d}T020000.tar.gz"
done
./backup.sh -n -d /tmp/bk -k 3 "$HOME/relay-data"   # dry-run : liste ce qui serait supprimé
ls /tmp/bk | wc -l                                  # rien n'a bougé
sleep 1; ./backup.sh -d /tmp/bk -k 3 "$HOME/relay-data"
ls /tmp/bk                                          # 3 archives et leurs .sha256
```

Vérifie enfin qu'un échec ne déclenche pas la rotation et ne laisse aucun fichier temporaire :

```bash
mkdir -p /tmp/bk-ro && chmod 555 /tmp/bk-ro
./backup.sh -d /tmp/bk-ro "$HOME/relay-data"; echo "code=$?"   # code 1 et message d'erreur
ls -A /tmp/bk-ro                                               # vide
```

> [!WARNING]
> Si tu es `root` (cas fréquent sur Killercoda), `chmod 555` ne t'empêche pas d'écrire. Simule alors un disque plein avec un petit tmpfs : `sudo mkdir -p /mnt/petit && sudo mount -t tmpfs -o size=64k tmpfs /mnt/petit`, crée un gros fichier source avec `head -c 5M /dev/urandom > /tmp/gros.bin`, puis lance `./backup.sh -d /mnt/petit /tmp/gros.bin`. Le script doit sortir en 1 et `/mnt/petit` ne doit contenir que le fichier de verrou.

## Étape 4 — ShellCheck

```bash
shellcheck backup.sh && echo "ShellCheck OK"
```

Corrige chaque avertissement plutôt que de le désactiver. Les plus fréquents à ce stade : `SC2086` (guillemets manquants), `SC2155` (`local v=$(cmd)` qui masque le code de retour), `SC2015` (`A && B || C` qui n'est pas un vrai if/else).

## Étape 5 — La suite de tests Bats

Crée `test/backup.bats` :

```bash
#!/usr/bin/env bats
# Tests du script backup.sh — lancer avec : bats test/

setup() {
  SCRIPT="${BATS_TEST_DIRNAME}/../backup.sh"
  WORK="$(mktemp -d)"
  SRC="${WORK}/data"
  DEST="${WORK}/backups"
  mkdir -p "${SRC}/sub dir"
  echo "hello" > "${SRC}/file.txt"
  echo "world" > "${SRC}/sub dir/other.txt"
}

teardown() {
  rm -rf "$WORK"
}

count_archives() {
  find "$DEST" -maxdepth 1 -name 'backup-*.tar.gz' | wc -l | tr -d ' '
}

@test "-h affiche l'aide et sort en 0" {
  run "$SCRIPT" -h
  [ "$status" -eq 0 ]
  [[ "$output" == *"Usage:"* ]]
}

@test "sans argument, sort en 2" {
  run "$SCRIPT"
  [ "$status" -eq 2 ]
  [[ "$output" == *"-d DEST est obligatoire"* ]]
}

@test "-k non numérique est refusé" {
  run "$SCRIPT" -d "$DEST" -k abc "$SRC"
  [ "$status" -eq 2 ]
}

@test "option inconnue est refusée" {
  run "$SCRIPT" -x
  [ "$status" -eq 2 ]
  [[ "$output" == *"option inconnue"* ]]
}

@test "source absente : erreur 1 et aucune archive" {
  run "$SCRIPT" -d "$DEST" "${WORK}/nexiste-pas"
  [ "$status" -eq 1 ]
  [ ! -d "$DEST" ] || [ "$(count_archives)" -eq 0 ]
}

@test "crée une archive complète et une somme valide" {
  run "$SCRIPT" -d "$DEST" "$SRC"
  [ "$status" -eq 0 ]
  [ "$(count_archives)" -eq 1 ]
  archive="$(find "$DEST" -name 'backup-*.tar.gz')"
  tar -tzf "$archive" | grep -q 'data/file.txt'
  tar -tzf "$archive" | grep -q 'data/sub dir/other.txt'
  (cd "$DEST" && shasum -a 256 -c ./*.sha256)
}

@test "rotation : ne garde que les N plus récentes" {
  mkdir -p "$DEST"
  for d in 20240101 20240102 20240103 20240104 20240105; do
    touch "${DEST}/backup-${d}T000000.tar.gz" "${DEST}/backup-${d}T000000.tar.gz.sha256"
  done
  run "$SCRIPT" -d "$DEST" -k 3 "$SRC"
  [ "$status" -eq 0 ]
  [ "$(count_archives)" -eq 3 ]
  [ ! -e "${DEST}/backup-20240103T000000.tar.gz" ]
  [ -e "${DEST}/backup-20240104T000000.tar.gz" ]
  [ ! -e "${DEST}/backup-20240101T000000.tar.gz.sha256" ]
}

@test "dry-run ne crée rien" {
  run "$SCRIPT" -n -d "$DEST" "$SRC"
  [ "$status" -eq 0 ]
  [[ "$output" == *"[dry-run]"* ]]
  [ ! -e "$DEST" ]
}

@test "-l écrit aussi dans un fichier de log" {
  run "$SCRIPT" -d "$DEST" -l "${WORK}/backup.log" "$SRC"
  [ "$status" -eq 0 ]
  grep -q "INFO backup.sh: terminé" "${WORK}/backup.log"
}

@test "aucun fichier temporaire ne reste dans la destination" {
  run "$SCRIPT" -d "$DEST" "$SRC"
  [ "$status" -eq 0 ]
  [ -z "$(find "$DEST" -name '.backup.*' ! -name '*.lock')" ]
}
```

```bash
bats test/
```

Sortie attendue : `10 tests, 0 failures`. Casse ensuite volontairement le script (par exemple, remplace `excess=$(( ${#archives[@]} - keep ))` par `excess=0`), vérifie que le test de rotation échoue, puis répare. Un test qui ne peut pas échouer ne protège de rien.

> [!NOTE]
> Les tests utilisent `shasum -a 256 -c`, disponible sur Ubuntu comme sur macOS. Le script, lui, choisit `sha256sum` s'il existe, sinon `shasum`.

## Étape 6 — Planifier et rendre l'échec visible

Installe le script et planifie-le chaque nuit à 2 h 30 dans la crontab de root :

```bash
sudo install -m 755 backup.sh /usr/local/bin/backup.sh
sudo mkdir -p /var/backups/relay
sudo crontab -e
```

Ajoute cette ligne (remplace `/home/<toi>` par ton dossier personnel, cron ne connaît pas ton `$HOME`) :

```text
30 2 * * * /usr/local/bin/backup.sh -d /var/backups/relay -k 14 -l /var/backups/relay/backup.log /home/<toi>/relay-data || logger -t backup "ECHEC sauvegarde relay"
```

Le `|| logger` garantit qu'un échec laisse une trace dans le journal système. Teste la ligne immédiatement, sans attendre la nuit :

```bash
sudo /usr/local/bin/backup.sh -d /var/backups/relay -k 14 -l /var/backups/relay/backup.log "$HOME/relay-data"
sudo /usr/local/bin/backup.sh -d /var/backups/relay /nexiste || logger -t backup "ECHEC sauvegarde relay"
journalctl -t backup --since "5 min ago"
```

La leçon suivante compare cron et les timers systemd ; la piste observabilité remplacera ce `logger` par une vraie alerte.

## Étape 7 — Publier

```bash
cd ~/code/devops-journey
cat > bash/backup/README.md <<'EOF'
# backup.sh

Sauvegarde tar.gz horodatée avec somme SHA-256, rotation, dry-run et verrou.

    ./backup.sh -d /var/backups/relay -k 14 -l /var/log/backup.log /srv/relay
    bats test/
    shellcheck backup.sh
EOF
git add bash/backup
git commit -m "bash: script de sauvegarde avec rotation, shellcheck et tests bats"
git push
```

## Vérification

```bash
cd ~/code/devops-journey/bash/backup
shellcheck backup.sh && echo "lint OK"
bats test/ | tail -1                               # 10 tests, 0 failures
./backup.sh -h >/dev/null; echo "aide=$?"          # 0
./backup.sh -x 2>/dev/null; echo "usage=$?"        # 2
git log --oneline -1 -- .                          # ton commit
```

<details>
<summary>Dépannage</summary>

- **`bats: command not found`** : `sudo apt install -y bats`. Si la version des dépôts est trop ancienne, clone `https://github.com/bats-core/bats-core` et lance `./install.sh "$HOME/.local"`.
- **« l'archive existe déjà »** : deux sauvegardes dans la même seconde avec le même préfixe. C'est voulu ; ajoute `sleep 1` entre deux appels manuels.
- **Le script reste bloqué ou annonce une sauvegarde en cours** : une autre exécution tient le verrou. `fuser -v DEST/.backup.lock` montre le processus.
- **L'archive contient `home/...` en entier** : tu as passé le chemin complet à `tar` sans `-C`. Utilise la construction `-C parent nom` de la solution.
- **Le trap ERR affiche deux lignes d'erreur** : normal quand une commande échoue dans une fonction, car `-E` propage le trap. Le code de sortie reste correct.
- **Rien ne se passe à 2 h 30** : vérifie `grep CRON /var/log/syslog` ou `journalctl -u cron`, et que la ligne se termine par un retour à la ligne.

</details>

## Pour aller plus loin

- Ajoute une option `-e` qui chiffre l'archive avec `age` ou `gpg --symmetric` avant le `mv`.
- Ajoute un workflow GitHub Actions qui lance `shellcheck` et `bats` à chaque push (piste CI/CD).
- Écris le script symétrique `restore.sh`, qui vérifie la somme avant d'extraire.
- Remplace la rotation par nombre par une politique grand-père/père/fils (7 quotidiennes, 4 hebdomadaires, 12 mensuelles).
