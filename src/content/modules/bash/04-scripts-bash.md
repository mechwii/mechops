---
title: "Écrire des scripts Bash : variables, tests, boucles et fonctions"
description: "Passer de la ligne de commande au script : shebang, variables, tests avec [[ ]], if et case, boucles, fonctions, tableaux et codes de sortie, avec les pièges qui font planter en production."
track: bash
order: 4
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Créer un script exécutable avec un shebang portable"
  - "Écrire des conditions avec [[ ]], if et case sans erreur de syntaxe"
  - "Parcourir fichiers, lignes et tableaux avec for et while"
  - "Structurer un script en fonctions qui renvoient des codes de sortie significatifs"
prerequisites:
  - "bash/03-lab-analyse-logs"
sources:
  - title: "Parcours Linux (scripting Bash)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "GNU Bash Reference Manual"
    url: "https://www.gnu.org/software/bash/manual/bash.html"
  - title: "Greg's Wiki — BashGuide"
    url: "https://mywiki.wooledge.org/BashGuide"
  - title: "Google Shell Style Guide"
    url: "https://google.github.io/styleguide/shellguide.html"
videos:
  - title: "Formation Bash scripting (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+bash+script+formation"
    channel: "Xavki"
    lang: fr
  - title: "Bash scripting full course (search)"
    url: "https://www.youtube.com/results?search_query=freecodecamp+bash+scripting+full+course"
    channel: "freeCodeCamp"
    lang: en
quiz:
  - q: "Pourquoi `[ $nom = admin ]` plante quand `nom` est vide alors que `[[ $nom == admin ]]` fonctionne ?"
    options: ["[ ] n'accepte pas le signe =", "[ est une commande : la variable vide disparaît et la commande reçoit `= admin`", "[[ ]] est plus récent", "Il manque un point-virgule"]
    answer: 1
    explain: "`[` est une commande ordinaire : sans guillemets, une variable vide ne produit aucun argument. `[[` est un mot-clé du shell qui ne découpe pas les variables."
  - q: "Que vaut `$?` après une fonction qui se termine par `return 3` ?"
    options: ["0", "1", "3", "La sortie de la fonction"]
    answer: 2
    explain: "return fixe le code de sortie de la fonction, entre 0 et 255. Pour renvoyer une donnée, on l'écrit sur stdout et on la capture avec $(...)."
  - q: "Quelle boucle lit un fichier ligne par ligne sans perdre les espaces ni les antislashs ?"
    options: ["for l in $(cat f)", "while read l; do ...; done < f", "while IFS= read -r l; do ...; done < f", "cat f | for l"]
    answer: 2
    explain: "IFS= conserve les espaces de début et de fin, -r empêche l'interprétation des antislashs. `for l in $(cat f)` découpe sur tous les blancs, pas sur les lignes."
  - q: "Que contient `$@` dans un script lancé avec `./s.sh \"a b\" c` ?"
    options: ["Une seule chaîne a b c", "Deux arguments : a b et c (si on écrit \"$@\")", "Trois arguments a, b, c quoi qu'il arrive", "Le nom du script"]
    answer: 1
    explain: "\"$@\" restitue chaque argument tel qu'il a été passé. Sans guillemets, le découpage en mots transformerait « a b » en deux arguments."
---

## Le problème de départ

Tu as une suite de commandes que tu tapes chaque semaine. Un jour tu la colles dans un fichier, et ça marche. Puis quelqu'un la lance avec un nom de fichier contenant un espace, sur une machine où `/bin/sh` n'est pas Bash, et le script détruit des données. Un script, c'est du **code**, avec des entrées, des branches et des cas d'erreur. Cette leçon pose les bases propres ; la suivante le rendra robuste.

## Anatomie d'un script

```bash
#!/usr/bin/env bash
# disk-report.sh — affiche les partitions au-dessus d'un seuil
# Usage : disk-report.sh [seuil]

seuil="${1:-80}"

df -P | awk -v s="$seuil" 'NR > 1 && $5+0 >= s {print $6, $5}'
```

```bash
chmod +x disk-report.sh
./disk-report.sh 50
```

- **Shebang** : `#!/usr/bin/env bash` trouve Bash dans le `PATH` (utile sur macOS ou NixOS). `#!/bin/bash` marche sur la quasi-totalité des Linux. Ne mets **jamais** `#!/bin/sh` si tu utilises `[[`, des tableaux ou `$(( ))` en mode Bash : sur Debian/Ubuntu, `/bin/sh` est `dash`.
- `bash script.sh` ignore le shebang ; `./script.sh` l'utilise et exige le bit `x`.
- `source script.sh` (ou `. script.sh`) l'exécute **dans ton shell courant** : ses variables et ses `cd` te restent. C'est voulu pour un fichier de configuration, dangereux pour un script.

## Variables et arguments

```bash
app="relay"                 # pas d'espace autour du =
readonly CONF_DIR="/etc/relay"
export LOG_LEVEL="info"     # visible des processus enfants
declare -i compteur=0       # entier
local tmp                   # dans une fonction seulement
```

Arguments positionnels :

| Variable | Contenu |
|---|---|
| `$0` | nom du script |
| `$1` … `$9`, `${10}` | arguments |
| `$#` | nombre d'arguments |
| `"$@"` | tous les arguments, chacun préservé |
| `$$` | PID du script |
| `$?` | code de retour de la dernière commande |

`shift` décale les arguments (`$2` devient `$1`). Pour lire une saisie : `read -rp "Environnement ? " env`.

## Tests : [[ ]], (( )) et test

`[[ … ]]` est le test Bash moderne. Il ne découpe pas les variables et accepte `&&`, `||`, les motifs et les regex :

```bash
[[ -f /etc/os-release ]]          # fichier régulier existe
[[ -d "$dir" && -w "$dir" ]]      # dossier accessible en écriture
[[ -z "$var" ]]                   # chaîne vide ; -n : non vide
[[ "$env" == prod* ]]             # motif glob (pas de guillemets à droite)
[[ "$version" =~ ^v([0-9]+)\.([0-9]+)$ ]] && echo "majeur=${BASH_REMATCH[1]}"
(( nb > 10 ))                     # comparaison arithmétique
```

| Fichiers | Chaînes | Nombres dans `[[ ]]` | Nombres dans `(( ))` |
|---|---|---|---|
| `-e` existe | `==` `!=` | `-eq` `-ne` | `==` `!=` |
| `-f` fichier | `<` `>` (ordre lexical) | `-lt` `-le` | `<` `<=` |
| `-d` dossier | `-z` vide | `-gt` `-ge` | `>` `>=` |
| `-x` exécutable | `-n` non vide | | |
| `-s` non vide | `=~` regex | | |

> [!WARNING]
> Dans `[[ ]]`, `<` et `>` comparent des **chaînes** : `[[ 10 < 9 ]]` est vrai, car « 1 » vient avant « 9 ». Pour des nombres, utilise `(( 10 < 9 ))` ou `-lt`.

## if, case

```bash
if [[ ! -r "$fichier" ]]; then
  echo "Impossible de lire $fichier" >&2
  exit 1
elif [[ -s "$fichier" ]]; then
  echo "OK"
else
  echo "Fichier vide"
fi
```

`if` teste le **code de retour** de n'importe quelle commande, pas seulement `[[` :

```bash
if grep -q '^relay:' /etc/passwd; then echo "utilisateur présent"; fi
if ! ping -c1 -W1 10.0.0.1 >/dev/null 2>&1; then echo "passerelle injoignable" >&2; fi
```

`case` est idéal pour les sous-commandes et les motifs :

```bash
case "$1" in
  start|run)  start_app ;;
  stop)       stop_app ;;
  *.tar.gz)   tar -xzf "$1" ;;
  -h|--help)  usage; exit 0 ;;
  *)          echo "Commande inconnue : $1" >&2; usage; exit 2 ;;
esac
```

## Boucles

```bash
# Sur une liste ou un glob
for env in dev staging prod; do echo "Déploiement $env"; done
for f in /etc/nginx/sites-enabled/*; do echo "$f"; done

# Style C
for (( i = 1; i <= 5; i++ )); do echo "essai $i"; done

# Lire un fichier ligne par ligne, proprement
while IFS= read -r ligne; do
  [[ -z "$ligne" || "$ligne" == \#* ]] && continue
  echo "hôte : $ligne"
done < hosts.txt

# Lire des colonnes
while IFS=: read -r user _ uid _; do
  (( uid >= 1000 )) && echo "$user"
done < /etc/passwd

# Attendre qu'un service réponde (avec limite)
for (( n = 0; n < 30; n++ )); do
  curl -fsS http://localhost:8080/healthz >/dev/null && break
  sleep 1
done
```

> [!CAUTION]
> `cat f | while read …` exécute la boucle dans un **sous-shell** : les variables modifiées dedans sont perdues à la sortie. Préfère `while … done < f` ou `done < <(commande)` (substitution de processus).

`break` sort de la boucle, `continue` passe au tour suivant.

## Fonctions

```bash
log() {
  printf '%s [%s] %s\n' "$(date +%T)" "$1" "${*:2}" >&2
}

est_port_ouvert() {
  local hote="$1" port="$2"
  timeout 2 bash -c "</dev/tcp/${hote}/${port}" 2>/dev/null
}

if est_port_ouvert localhost 22; then log INFO "SSH écoute"; else log WARN "SSH fermé"; fi
```

Règles à respecter :

- Déclare les variables internes avec `local`, sinon elles écrasent les variables globales.
- Une fonction **renvoie un code** (`return 0` à `255`) ; une **valeur** s'écrit sur stdout et se capture : `ip=$(get_ip eth0)`.
- Les messages pour l'humain vont sur **stderr** (`>&2`), pour ne pas polluer la valeur capturée.
- Sans `return`, le code est celui de la dernière commande exécutée.

## Tableaux

```bash
serveurs=(web1 web2 "db primaire")
echo "${serveurs[0]}"          # web1
echo "${#serveurs[@]}"         # 3
serveurs+=(cache1)
for s in "${serveurs[@]}"; do echo "-> $s"; done   # 4 tours, "db primaire" intact

# Tableau associatif (Bash 4+)
declare -A ports=([http]=80 [https]=443 [ssh]=22)
for svc in "${!ports[@]}"; do echo "$svc=${ports[$svc]}"; done

# Remplir un tableau depuis une commande, une ligne par élément
mapfile -t fichiers < <(find /var/log -name '*.log' -mtime -1)
```

> [!NOTE]
> macOS fournit Bash 3.2 (licence oblige) : pas de `declare -A` ni de `mapfile`. Installe un Bash récent avec `brew install bash` et utilise `#!/usr/bin/env bash`.

## Codes de sortie

Un script doit terminer par un code qui a du sens, car cron, systemd, CI et Ansible s'en servent pour décider si c'est un échec :

| Code | Convention |
|---|---|
| 0 | succès |
| 1 | erreur générale |
| 2 | mauvaise utilisation (arguments) |
| 126 | commande trouvée mais non exécutable |
| 127 | commande introuvable |
| 128+N | tué par le signal N (130 = Ctrl+C, 137 = SIGKILL) |

```bash
usage() { echo "Usage: $0 <env> [version]" >&2; }
(( $# >= 1 )) || { usage; exit 2; }
```

## Un script complet

```bash
#!/usr/bin/env bash
# check-urls.sh — vérifie une liste d'URL et sort en erreur si l'une échoue
# Usage : check-urls.sh urls.txt

usage() { echo "Usage: $0 <fichier-urls>" >&2; }

check() {
  local url="$1" code
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$url")
  if [[ "$code" =~ ^(2|3)[0-9]{2}$ ]]; then
    printf 'OK   %s %s\n' "$code" "$url"
  else
    printf 'FAIL %s %s\n' "$code" "$url"
    return 1
  fi
}

(( $# == 1 )) || { usage; exit 2; }
[[ -r "$1" ]] || { echo "Fichier illisible : $1" >&2; exit 1; }

echecs=0
while IFS= read -r url; do
  [[ -z "$url" || "$url" == \#* ]] && continue
  check "$url" || echecs=$((echecs + 1))
done < "$1"

echo "$echecs échec(s)" >&2
(( echecs == 0 ))
```

La dernière ligne fait du résultat du test le code de sortie du script : 0 si tout va bien, 1 sinon.

## À retenir

- Shebang `#!/usr/bin/env bash`, `chmod +x`, et jamais `/bin/sh` si tu utilises des fonctionnalités Bash.
- `[[ ]]` pour les chaînes et fichiers, `(( ))` pour l'arithmétique ; `<` dans `[[ ]]` compare des chaînes.
- `while IFS= read -r ligne; do …; done < fichier` est la seule bonne façon de lire ligne par ligne.
- Fonctions : `local`, valeur sur stdout, messages sur stderr, `return` pour le statut.
- Toujours `"$@"` et `"${tab[@]}"` entre guillemets ; un code de sortie précis pour chaque issue.
