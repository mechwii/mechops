---
title: "Scripts robustes : mode strict, trap, getopts, ShellCheck et Bats"
description: "Rendre un script Bash digne de la production : mode strict et ses limites, nettoyage avec trap, fichiers temporaires sûrs, options avec getopts, logs, idempotence, analyse ShellCheck et tests Bats."
track: bash
order: 5
kind: lesson
level: avance
duration: 45
objectives:
  - "Activer set -euo pipefail en connaissant ses angles morts"
  - "Garantir le nettoyage avec trap et mktemp, même en cas d'erreur ou de Ctrl+C"
  - "Parser des options courtes avec getopts et produire une aide claire"
  - "Rendre un script idempotent et le valider avec ShellCheck et Bats"
prerequisites:
  - "bash/04-scripts-bash"
sources:
  - title: "Parcours Linux (scripting avancé)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "ShellCheck — wiki des règles"
    url: "https://www.shellcheck.net/wiki/"
  - title: "Bats-core — documentation"
    url: "https://bats-core.readthedocs.io/en/stable/"
  - title: "Greg's Wiki — BashFAQ/105 (pourquoi set -e ne fait pas ce qu'on croit)"
    url: "https://mywiki.wooledge.org/BashFAQ/105"
videos:
  - title: "Bash : scripts robustes et bonnes pratiques (recherche)"
    url: "https://www.youtube.com/results?search_query=bash+set+-euo+pipefail+bonnes+pratiques"
    lang: fr
  - title: "Testing bash scripts with bats (search)"
    url: "https://www.youtube.com/results?search_query=bats+core+testing+bash+scripts"
    lang: en
quiz:
  - q: "Avec `set -e`, le script s'arrête-t-il si `grep -q motif f` échoue dans `if grep -q motif f; then ...` ?"
    options: ["Oui, toujours", "Non : une commande testée par if, while, && ou || ne déclenche pas set -e", "Seulement avec pipefail", "Seulement si grep renvoie 2"]
    answer: 1
    explain: "set -e est volontairement désactivé dans les conditions. C'est ce qui permet de tester un code de retour, mais c'est aussi un angle mort quand une fonction est appelée dans un if."
  - q: "Quel signal un `trap ... EXIT` ne permet-il PAS d'intercepter ?"
    options: ["La fin normale du script", "Un exit 1", "SIGKILL (kill -9)", "Une erreur avec set -e"]
    answer: 2
    explain: "SIGKILL ne peut être ni intercepté ni ignoré : le noyau tue le processus immédiatement. Tous les autres cas déclenchent le trap EXIT."
  - q: "Dans `getopts \"hvn:o:\" opt`, que signifient les deux-points ?"
    options: ["Les options sont obligatoires", "Les options n et o attendent une valeur, disponible dans $OPTARG", "Les options sont longues", "Le séparateur entre options"]
    answer: 1
    explain: "Une lettre suivie de : attend un argument. Un : en tête de la chaîne active le mode silencieux, où tu gères toi-même les erreurs."
  - q: "Pourquoi `(( compteur++ ))` peut-il arrêter un script en `set -e` ?"
    options: ["Parce que ++ est interdit en Bash", "Parce que l'expression vaut 0 quand compteur valait 0, et (( 0 )) renvoie le code 1", "Parce que compteur n'est pas déclaré", "Ce n'est jamais le cas"]
    answer: 1
    explain: "(( expr )) renvoie 1 si l'expression vaut 0. Le post-incrément renvoie l'ancienne valeur. Écris compteur=$((compteur + 1)) ou (( ++compteur ))."
---

## Le problème de départ

Un script de sauvegarde tourne en cron depuis des mois. Un jour, le disque cible est plein : `tar` échoue, mais le script continue, supprime les anciennes archives au titre de la rotation et renvoie 0. Personne n'est alerté. Tu n'as plus aucune sauvegarde.

Par défaut, Bash **ignore les erreurs** et continue à la ligne suivante. Un script de production doit faire l'inverse : échouer tôt, bruyamment, proprement, et pouvoir être relancé sans danger.

## Le mode strict

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
```

| Option | Effet |
|---|---|
| `-e` (errexit) | sort dès qu'une commande renvoie un code non nul |
| `-u` (nounset) | une variable non définie est une erreur (fini les `rm -rf "$DIR/"` avec `DIR` vide) |
| `-o pipefail` | le code d'un pipeline est celui de la dernière commande en échec, pas de la dernière tout court |
| `-E` (errtrace) | le trap `ERR` est hérité par les fonctions et sous-shells |

### Les angles morts de set -e

Le mode strict n'est pas magique. Connais ces cas :

```bash
# 1. Les conditions désactivent -e, y compris dans les fonctions appelées
deployer() { false; echo "continue quand même"; }
if deployer; then :; fi          # affiche « continue quand même »

# 2. local masque le code de retour de la substitution
f() { local v=$(false); echo "pas d'arrêt"; }   # local renvoie 0
f() { local v; v=$(false); }                    # correct : arrêt

# 3. L'arithmétique qui vaut 0 renvoie 1
n=0; (( n++ ))                   # arrêt du script !
n=$((n + 1))                     # sûr

# 4. Les commandes qui « échouent » normalement
grep -c motif f                  # renvoie 1 s'il n'y a aucune correspondance
nb=$(grep -c motif f || true)    # assume explicitement
```

Avec `-u`, les variables facultatives se lisent avec une valeur par défaut : `"${1:-}"`, `"${DEBUG:-0}"`.

## trap : nettoyer quoi qu'il arrive

`trap 'commande' SIGNAL` exécute du code à la réception d'un signal ou d'un pseudo-signal Bash :

```bash
tmpdir=$(mktemp -d)
cleanup() {
  local rc=$?
  rm -rf -- "$tmpdir"
  exit "$rc"
}
trap cleanup EXIT                  # fin normale, exit, erreur set -e
trap 'exit 130' INT                # Ctrl+C -> passe par EXIT avec le code 130
trap 'exit 143' TERM               # systemctl stop, kill
trap 'echo "Erreur ligne $LINENO : $BASH_COMMAND" >&2' ERR
```

- `EXIT` est le point de passage unique : mets-y tout le nettoyage (fichiers temporaires, verrous, conteneurs de test).
- `ERR` sert au diagnostic : il affiche la ligne et la commande fautives.
- Rien ne protège contre `kill -9`. Conçois tes scripts pour qu'une exécution interrompue puisse être relancée.

## Fichiers temporaires et verrous

N'écris jamais `/tmp/monscript.tmp` en dur : collisions entre exécutions simultanées, et attaques par lien symbolique dans un `/tmp` partagé. `mktemp` crée un nom unique avec des droits restreints :

```bash
tmp=$(mktemp)                                  # fichier
tmpdir=$(mktemp -d)                            # dossier
tmp=$(mktemp "${TMPDIR:-/tmp}/backup.XXXXXX")  # avec préfixe lisible
```

Pour empêcher deux exécutions en parallèle (un cron qui dure plus longtemps que son intervalle), `flock` pose un verrou :

```bash
exec 9>/var/lock/backup.lock
flock -n 9 || { echo "Déjà en cours" >&2; exit 1; }
```

Le verrou est relâché automatiquement à la fin du processus, même en cas de crash. `flock` fait partie d'util-linux et n'existe pas nativement sur macOS.

## getopts : des options propres

```bash
usage() {
  cat <<EOF
Usage: ${0##*/} [-n] [-v] [-k JOURS] -d DESTINATION SOURCE...

  -d DEST   dossier de destination (obligatoire)
  -k JOURS  durée de rétention (défaut : 7)
  -n        dry-run : affiche sans exécuter
  -v        mode verbeux
  -h        cette aide
EOF
}

dest="" keep=7 dry_run=0 verbose=0
while getopts ":d:k:nvh" opt; do
  case "$opt" in
    d) dest="$OPTARG" ;;
    k) keep="$OPTARG" ;;
    n) dry_run=1 ;;
    v) verbose=1 ;;
    h) usage; exit 0 ;;
    :) echo "L'option -$OPTARG attend une valeur" >&2; usage >&2; exit 2 ;;
    \?) echo "Option inconnue : -$OPTARG" >&2; usage >&2; exit 2 ;;
  esac
done
shift $((OPTIND - 1))              # "$@" ne contient plus que les arguments

[[ -n "$dest" ]] || { echo "-d est obligatoire" >&2; exit 2; }
[[ "$keep" =~ ^[0-9]+$ ]] || { echo "-k attend un entier" >&2; exit 2; }
(( $# > 0 )) || { echo "Au moins une SOURCE" >&2; exit 2; }
```

`getopts` est intégré à Bash et portable POSIX, mais ne gère que les options courtes. Pour `--dest`, il faut une boucle `while (( $# )); do case "$1" in --dest) …; shift 2;; esac; done` écrite à la main (évite `getopt` externe, dont le comportement diffère entre Linux et macOS).

## Des logs utiles

```bash
readonly SCRIPT_NAME="${0##*/}"
log()  { printf '%s %-5s %s: %s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$1" "$SCRIPT_NAME" "${*:2}" >&2; }
info() { log INFO "$@"; }
warn() { log WARN "$@"; }
die()  { log ERROR "$@"; exit 1; }
debug(){ (( verbose )) && log DEBUG "$@" || true; }

info "Début de la sauvegarde vers $dest"
command -v tar >/dev/null || die "tar introuvable"
```

- Horodatage ISO 8601, niveau, nom du script : grep-able et compréhensible par un collecteur de logs.
- Tout sur **stderr** : stdout reste disponible pour un résultat exploitable.
- Pour envoyer aussi dans syslog/journald : `logger -t "$SCRIPT_NAME" "message"`. Un script lancé par un service systemd voit son stderr capturé par journald automatiquement.

## Idempotence

Un script **idempotent** produit le même état qu'on le lance une ou dix fois. C'est ce qui permet de le relancer après une panne sans réfléchir :

| Non idempotent | Idempotent |
|---|---|
| `mkdir /srv/app` | `mkdir -p /srv/app` |
| `echo "x" >> /etc/hosts` | `grep -qxF "x" /etc/hosts \|\| echo "x" >> /etc/hosts` |
| `useradd relay` | `id relay &>/dev/null \|\| useradd --system relay` |
| `ln -s cible lien` | `ln -sfn cible lien` |
| `cp new.conf app.conf && systemctl restart app` | `cmp -s new.conf app.conf \|\| { install -m 644 new.conf app.conf; systemctl restart app; }` |

Ajoute un mode **dry-run** qui affiche les actions sans les faire :

```bash
run() {
  if (( dry_run )); then info "[dry-run] $*"; else "$@"; fi
}
run rm -f -- "$vieille_archive"
```

## ShellCheck : le linter indispensable

ShellCheck détecte les guillemets oubliés, les `cd` non vérifiés, les variables jamais utilisées, les bashismes dans un script `sh` :

```bash
sudo apt install -y shellcheck      # ou : brew install shellcheck
shellcheck backup.sh
```

```text
In backup.sh line 12:
rm -rf $dest/*
       ^---^ SC2086 (info): Double quote to prevent globbing and word splitting.
```

Chaque code (`SC2086`…) a une page sur le wiki. Corrige plutôt que d'ignorer ; si c'est vraiment voulu, documente l'exception juste au-dessus de la ligne :

```bash
# shellcheck disable=SC2086  # découpage voulu : liste d'options
tar $TAR_OPTS -cf archive.tar src
```

Intègre-le dans l'éditeur (extension VS Code) et dans la CI : un script qui ne passe pas ShellCheck ne fusionne pas.

## Bats : tester ses scripts

[Bats](https://github.com/bats-core/bats-core) exécute des tests écrits en Bash. `run` lance une commande et capture `$status` et `$output` :

```bash
# test/backup.bats
setup() {
  SRC="$(mktemp -d)"; DEST="$(mktemp -d)"
  echo "hello" > "$SRC/file.txt"
}
teardown() { rm -rf "$SRC" "$DEST"; }

@test "sans argument, affiche l'usage et sort en 2" {
  run ./backup.sh
  [ "$status" -eq 2 ]
  [[ "$output" == *Usage* ]]
}

@test "crée une archive lisible" {
  run ./backup.sh -d "$DEST" "$SRC"
  [ "$status" -eq 0 ]
  archive=$(ls "$DEST"/*.tar.gz)
  tar -tzf "$archive" | grep -q 'file.txt'
}
```

```bash
sudo apt install -y bats            # ou : brew install bats-core
bats test/
```

Par défaut, `run` fusionne stdout et stderr dans `$output`. Les bibliothèques `bats-assert` et `bats-support` ajoutent des assertions lisibles (`assert_success`, `assert_output --partial`).

## Le squelette à réutiliser

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
IFS=$'\n\t'

readonly SCRIPT_NAME="${0##*/}"
log() { printf '%s %-5s %s: %s\n' "$(date '+%FT%T%z')" "$1" "$SCRIPT_NAME" "${*:2}" >&2; }
die() { log ERROR "$@"; exit 1; }

cleanup() { local rc=$?; [[ -n "${tmpdir:-}" ]] && rm -rf -- "$tmpdir"; exit "$rc"; }
trap cleanup EXIT
trap 'log ERROR "ligne $LINENO : $BASH_COMMAND"' ERR

main() {
  tmpdir=$(mktemp -d)
  log INFO "travail dans $tmpdir"
}

main "$@"
```

`IFS=$'\n\t'` retire l'espace des séparateurs : une variable oubliée sans guillemets ne se coupe plus sur les espaces. Le `main "$@"` en dernière ligne garantit que Bash a lu tout le fichier avant de l'exécuter, ce qui évite des comportements étranges si le fichier est modifié pendant l'exécution.

## À retenir

- `set -Eeuo pipefail` en tête, mais connais ses exceptions : conditions, `local v=$(...)`, `(( n++ ))`.
- `trap cleanup EXIT` + `mktemp` : aucun résidu, même sur erreur ou Ctrl+C ; `flock` contre les exécutions concurrentes.
- `getopts` avec une aide claire, validation des arguments et code 2 pour une mauvaise utilisation.
- Logs horodatés sur stderr, mode dry-run, actions idempotentes.
- ShellCheck sans avertissement et tests Bats sont le minimum avant de mettre un script en cron.
