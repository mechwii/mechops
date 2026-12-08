---
title: "Lab — Enquêter sur un incident avec des one-liners"
description: "Générer un faux access.log Nginx de 50 000 lignes puis répondre en une ligne de shell aux questions d'un incident : top IP, taux de 5xx par heure, endpoints lents, scanners."
track: bash
order: 3
kind: lab
level: fondamental
duration: 75
objectives:
  - "Découper une ligne de log Nginx en champs exploitables avec awk"
  - "Produire un top-N avec sort, uniq et head"
  - "Calculer un taux d'erreur et des percentiles en une ligne"
  - "Isoler une fenêtre d'incident et la cause probable"
prerequisites:
  - "bash/02-outils-texte"
environment:
  name: "Terminal Linux, WSL2 ou macOS, ou Killercoda Ubuntu"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Aucun coût. Il faut python3 (présent sur Ubuntu et Killercoda ; sur macOS, `xcode-select --install` ou Homebrew)."
tasks:
  - title: "Générer le fichier access.log avec le script fourni"
  - title: "Identifier les 5 adresses IP les plus actives"
  - title: "Afficher la répartition des codes HTTP"
  - title: "Calculer le taux de 5xx par heure et trouver l'heure de l'incident"
  - title: "Classer les endpoints par temps de réponse moyen et calculer le p95 du plus lent"
  - title: "Repérer l'IP qui scanne des chemins sensibles"
  - title: "Écrire un rapport d'incident de cinq lignes dans devops-journey"
quiz:
  - q: "Dans ce format de log, pourquoi lire le temps de réponse avec `$NF` plutôt qu'avec un numéro de champ fixe ?"
    options: ["$NF est plus rapide", "Le user-agent contient des espaces, donc le nombre de champs varie d'une ligne à l'autre", "awk ne sait pas compter au-delà de 9 champs", "Le temps de réponse est toujours le premier champ"]
    answer: 1
    explain: "awk découpe sur les blancs. Un user-agent de navigateur contient plusieurs espaces, alors que curl n'en contient aucun. Le dernier champ, lui, est toujours le temps de réponse."
  - q: "Pourquoi le maximum du temps de réponse vaut 60 s sur presque tous les endpoints ?"
    options: ["Tous les endpoints sont lents", "Quelques 504 renvoyés après le délai de 60 s du proxy écrasent la valeur maximale", "Le générateur est buggé", "Nginx arrondit à la minute"]
    answer: 1
    explain: "Un 504 correspond à un timeout amont. Le maximum est dominé par ces valeurs aberrantes : la moyenne et surtout les percentiles calculés sur les réponses réussies sont plus parlants."
  - q: "Que retourne `substr($4, 14, 2)` sur le champ `[10/Mar/2025:14:05:12` ?"
    options: ["10", "Ma", "14", "05"]
    answer: 2
    explain: "Le crochet est en position 1, le jour en 2-3, le mois en 5-7, l'année en 9-12, le deux-points en 13 : l'heure commence en position 14."
sources:
  - title: "Parcours Linux (outils et logs)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Parcours services web (Nginx)"
    url: "https://www.stephane-robert.info/docs/services/web/parcours/"
    author: "Stéphane Robert"
  - title: "Nginx — module ngx_http_log_module"
    url: "https://nginx.org/en/docs/http/ngx_http_log_module.html"
  - title: "The GNU Awk User's Guide"
    url: "https://www.gnu.org/software/gawk/manual/gawk.html"
videos:
  - title: "Analyser des logs avec awk (recherche)"
    url: "https://www.youtube.com/results?search_query=analyser+logs+nginx+awk+linux"
    lang: fr
  - title: "Parsing nginx logs with awk (search)"
    url: "https://www.youtube.com/results?search_query=parse+nginx+access+log+awk+command+line"
    lang: en
---

## Contexte

Lundi 10 mars, l'équipe produit signale que « l'application a ramé dans l'après-midi ». Tu n'as ni Grafana ni Loki, seulement l'`access.log` du reverse proxy Nginx devant l'API `relay`. Ta mission : établir les faits avec des commandes en une ligne, puis écrire un court rapport.

Le log utilise un format personnalisé qui ajoute le temps de réponse à la fin de la ligne, ce qui est une très bonne pratique en production :

```text
log_format timed '$remote_addr - $remote_user [$time_local] "$request" '
                 '$status $body_bytes_sent "$http_referer" "$http_user_agent" $request_time';
```

> [!NOTE]
> Pour chaque question, essaie d'abord seul. Construis le pipeline commande par commande avec `| head`. La solution est dans le bloc dépliable.

## Étape 1 — Générer le log

Crée un dossier de travail et le script générateur :

```bash
mkdir -p ~/labs/logs && cd ~/labs/logs
cat > gen_access_log.py <<'EOF'
#!/usr/bin/env python3
"""Génère un faux access.log Nginx (format « timed ») pour le lab MechOps."""
import argparse
import random
from datetime import datetime, timedelta, timezone

parser = argparse.ArgumentParser(description="Faux access.log Nginx")
parser.add_argument("-n", "--lines", type=int, default=50000, help="nombre de lignes")
parser.add_argument("-s", "--seed", type=int, default=42, help="graine aléatoire")
parser.add_argument("-o", "--output", default="access.log", help="fichier de sortie")
args = parser.parse_args()
rng = random.Random(args.seed)

start = datetime(2025, 3, 10, tzinfo=timezone(timedelta(hours=1)))
clients = [f"192.0.2.{i}" for i in range(1, 80)] + [f"203.0.113.{i}" for i in range(1, 150)]
heavy = ["198.51.100.23", "198.51.100.24"]
scanner = "198.51.100.66"
# (méthode, chemin, poids, temps de réponse moyen en secondes)
endpoints = [
    ("GET", "/", 30, 0.004),
    ("GET", "/healthz", 25, 0.001),
    ("GET", "/api/notes", 20, 0.040),
    ("POST", "/api/notes", 8, 0.090),
    ("GET", "/api/notes/{id}", 10, 0.030),
    ("GET", "/api/search?q={q}", 5, 0.400),
    ("GET", "/api/export", 2, 1.800),
    ("GET", "/static/app.js", 10, 0.002),
]
weights = [e[2] for e in endpoints]
scan_paths = ["/wp-login.php", "/.env", "/admin.php", "/phpmyadmin/", "/.git/config"]
agents = [
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_2) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15",
    "curl/8.5.0",
    "python-requests/2.31.0",
]
words = ["devops", "linux", "nginx", "docker", "backup", "tls"]

with open(args.output, "w") as out:
    for i in range(args.lines):
        t = start + timedelta(seconds=86400 * i / args.lines)
        r = rng.random()
        if r < 0.03:
            ip, method, path = scanner, "GET", rng.choice(scan_paths)
            status, size, rt, ua = 404, 153, round(rng.uniform(0.0, 0.002), 3), "Mozilla/5.0 zgrab/0.x"
        else:
            ip = rng.choice(heavy) if r < 0.18 else rng.choice(clients)
            method, path, _, mean = rng.choices(endpoints, weights)[0]
            path = path.replace("{id}", str(rng.randint(1, 500))).replace("{q}", rng.choice(words))
            ua = "kube-probe/1.29" if path == "/healthz" else rng.choice(agents)
            status = 201 if method == "POST" else 200
            if path.startswith("/static/") and rng.random() < 0.3:
                status = 304
            if path.startswith("/api/notes/") and rng.random() < 0.05:
                status = 404
            rt = round(rng.expovariate(1 / mean), 3)
            size = 0 if status == 304 else rng.randint(200, 4000)
            if path == "/api/export":
                size = rng.randint(200000, 900000)
            # Incident : entre 14h et 15h, l'API notes casse
            incident = t.hour == 14 and path.startswith("/api/notes")
            if (incident and rng.random() < 0.4) or rng.random() < 0.004:
                status = rng.choice([500, 502, 503, 504])
                size = 157
                if status == 504:
                    rt = 60.0
        ts = t.strftime("%d/%b/%Y:%H:%M:%S %z")
        out.write(f'{ip} - - [{ts}] "{method} {path} HTTP/1.1" {status} {size} "-" "{ua}" {rt:.3f}\n')
print(f"{args.lines} lignes écrites dans {args.output}")
EOF
python3 gen_access_log.py
head -3 access.log
```

Avec la graine par défaut (`42`), tout le monde obtient exactement le même fichier, donc les mêmes chiffres que les solutions.

## Étape 2 — Comprendre le découpage en champs

Avant toute question, regarde comment awk découpe une ligne :

```bash
head -1 access.log | awk '{for (i = 1; i <= NF; i++) printf "%2d: %s\n", i, $i}'
```

| Champ | Contenu | Exemple |
|---|---|---|
| `$1` | IP cliente | `192.0.2.7` |
| `$4` | date avec crochet | `[10/Mar/2025:00:00:00` |
| `$6` | méthode avec guillemet | `"POST` |
| `$7` | chemin (avec query string) | `/api/notes` |
| `$9` | code HTTP | `201` |
| `$10` | octets envoyés | `2971` |
| `$NF` | temps de réponse (s) | `0.120` |

> [!IMPORTANT]
> Le user-agent contient un nombre variable d'espaces. Tout ce qui est **après** lui doit être lu depuis la fin (`$NF`, `$(NF-1)`), jamais avec un numéro fixe.

## Étape 3 — Volume et top des IP

Questions : combien de requêtes au total ? Quelles sont les 5 IP les plus actives ?

<details>
<summary>Solution</summary>

```bash
wc -l < access.log
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -5
```

Résultat attendu : 50 000 lignes ; en tête `198.51.100.23` et `198.51.100.24` (environ 3 700 requêtes chacune), puis `198.51.100.66` (1 454).

</details>

## Étape 4 — Répartition des codes HTTP

Question : combien de réponses par code de statut ? Quelle part de 5xx sur la journée ?

<details>
<summary>Solution</summary>

```bash
awk '{print $9}' access.log | sort | uniq -c | sort -rn
awk '$9 >= 500 {e++} END {printf "%d erreurs 5xx, %.2f %%\n", e, 100 * e / NR}' access.log
```

Environ 460 réponses 5xx, soit à peine 0,9 % sur la journée. Ce chiffre global semble rassurant : c'est précisément pour ça qu'il faut découper par heure.

</details>

## Étape 5 — Taux de 5xx par heure

Question : pour chaque heure, combien de requêtes, combien de 5xx et quel pourcentage ? À quelle heure a eu lieu l'incident, et sur quel endpoint ?

Indice : l'heure est extraite avec `substr($4, 14, 2)`.

<details>
<summary>Solution</summary>

```bash
awk '{ h = substr($4, 14, 2); total[h]++; if ($9 >= 500) err[h]++ }
     END { for (h in total) printf "%sh %6d req %5d 5xx %6.2f%%\n", h, total[h], err[h], 100 * err[h] / total[h] }' \
  access.log | sort
```

Toutes les heures restent sous 1 %, sauf `14h` qui monte à environ 13,6 %. Pour trouver le coupable :

```bash
awk '$9 >= 500 {print substr($4, 14, 2) "h", $7}' access.log | sort | uniq -c | sort -rn | head -5
```

`14h /api/notes` domine très largement : l'incident touche la liste des notes entre 14h et 15h.

</details>

## Étape 6 — Endpoints les plus lents

Question : pour chaque couple méthode + endpoint (sans query string, avec les identifiants numériques remplacés par `{id}`), affiche le nombre d'appels, le temps moyen et le maximum. Ne garde que les endpoints appelés au moins 50 fois et trie par moyenne décroissante.

<details>
<summary>Solution</summary>

```bash
awk '{ split($7, p, "?"); path = p[1]; sub(/\/[0-9]+$/, "/{id}", path)
       key = substr($6, 2) " " path
       n[key]++; s[key] += $NF; if ($NF > m[key]) m[key] = $NF }
     END { for (k in n) if (n[k] >= 50)
             printf "%-24s %7d %8.3f %8.3f\n", k, n[k], s[k] / n[k], m[k] }' access.log \
  | sort -k4 -rn | head
```

`GET /api/export` arrive en tête avec une moyenne proche de 1,8 s. Remarque que le maximum vaut `60.000` pour presque tout le monde : ce sont les 504 (timeout amont après 60 s), qui faussent aussi la moyenne des endpoints touchés par l'incident.

</details>

Question bonus : calcule les percentiles p50, p95 et p99 de `/api/export` **sur les réponses réussies uniquement**.

<details>
<summary>Solution</summary>

```bash
awk '$7 == "/api/export" && $9 < 500 {print $NF}' access.log | sort -n \
  | awk '{v[NR] = $1} END {printf "n=%d p50=%s p95=%s p99=%s\n", NR, v[int(NR*0.50)], v[int(NR*0.95)], v[int(NR*0.99)]}'
```

Environ `p50=1.25`, `p95=5.7`, `p99=8.4`. La moyenne cache une longue traîne : 5 % des exports dépassent 5 secondes. C'est ce genre de chiffre qui justifie un SLO de latence exprimé en percentile.

</details>

## Étape 7 — Le scanner et la bande passante

Questions : quelle IP sonde des chemins sensibles (`/wp-login.php`, `/.env`, `/.git/`…) ? Quel endpoint consomme le plus de bande passante ?

<details>
<summary>Solution</summary>

```bash
grep -E '"[A-Z]+ /(wp-login\.php|\.env|\.git/|phpmyadmin|admin\.php)' access.log \
  | awk '{print $1}' | sort | uniq -c | sort -rn

awk '{ split($7, p, "?"); b[p[1]] += $10 }
     END { for (k in b) printf "%10.1f Mio %s\n", b[k] / 1048576, k }' access.log | sort -rn | head -3
```

`198.51.100.66` fait 1 454 requêtes de scan, toutes en 404 : à bloquer au pare-feu ou par fail2ban. `/api/export` représente environ 450 Mio, soit bien plus que tout le reste réuni.

</details>

## Étape 8 — Le rapport d'incident

Rédige un fichier `incident-2025-03-10.md` de cinq lignes maximum dans ton dépôt, avec **les commandes qui prouvent chaque affirmation** :

```bash
cd ~/code/devops-journey
mkdir -p bash/logs
cp ~/labs/logs/gen_access_log.py bash/logs/
cat > bash/logs/incident-2025-03-10.md <<'EOF'
# Incident du 10/03/2025
- Impact : 13,6 % de 5xx entre 14h et 15h (moyenne journée < 1 %).
- Endpoint touché : /api/notes (GET, POST, /{id}) ; 504 après 60 s => dépendance amont lente.
- Latence : /api/export p95 ~ 5,7 s, à traiter même hors incident.
- Sécurité : 198.51.100.66 scanne /.env, /.git/config, /wp-login.php (1 454 requêtes).
- Actions : vérifier la base à 14h, bloquer le scanner, rendre l'export asynchrone.
EOF
git add bash/logs && git commit -m "bash: lab analyse de logs" && git push
```

## Vérification

```bash
cd ~/labs/logs
wc -l < access.log                                                     # 50000
awk '$9 >= 500 && substr($4,14,2) == "14"' access.log | wc -l          # environ 280
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -1      # 198.51.100.23
git -C ~/code/devops-journey log --oneline -1                          # ton commit
```

<details>
<summary>Dépannage</summary>

- **`python3: command not found`** : `sudo apt install -y python3` (Ubuntu) ou `xcode-select --install` (macOS).
- **Résultats différents des solutions** : tu as changé la graine ou le nombre de lignes. Relance `python3 gen_access_log.py` sans option.
- **`sort` trie mal les nombres** : il manque `-n`. Pour des pourcentages ou des décimales avec une locale française, préfixe par `LC_ALL=C` afin que le point soit compris comme séparateur décimal.
- **awk affiche des colonnes décalées** : vérifie que tu n'utilises pas un numéro de champ après le user-agent ; utilise `$NF`.

</details>

## Pour aller plus loin

- Relance le générateur avec `-n 2000000` et compare le temps de `grep` et de `grep -F`, puis de `LC_ALL=C grep`.
- Transforme tes one-liners en un script `logstats.sh` qui prend le fichier en argument (piste suivante : scripts Bash).
- Suis le log en direct : `tail -F access.log | grep --line-buffered ' 50[0-9] '`.
- Sur un vrai serveur, les logs tournés sont compressés : `zcat -f access.log* | awk ...` les lit tous d'un coup.
