---
title: "Python pour l'automatisation : fichiers, commandes, API, CLI et logs"
description: "La boîte à outils Python d'un Ops : pathlib, subprocess sans injection, JSON, appels HTTP robustes avec requests ou httpx, CLI avec argparse ou Typer, logging structuré et gestion d'erreurs propre."
track: dev
order: 4
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Manipuler fichiers et dossiers avec pathlib"
  - "Lancer des commandes système avec subprocess de façon sûre et contrôlée"
  - "Appeler une API HTTP avec timeout, gestion d'erreurs et nouvelles tentatives"
  - "Construire une interface en ligne de commande avec argparse ou Typer"
  - "Journaliser avec logging et renvoyer des codes de sortie exploitables"
prerequisites:
  - dev/03-python-bases
sources:
  - title: "Python : parcours avancé"
    url: "https://www.stephane-robert.info/docs/developper/programmation/python/parcours-avance/"
    author: "Stéphane Robert"
  - title: "subprocess — Gestion de sous-processus"
    url: "https://docs.python.org/fr/3/library/subprocess.html"
  - title: "pathlib — Chemins de système de fichiers orientés objet"
    url: "https://docs.python.org/fr/3/library/pathlib.html"
  - title: "Tutoriel de journalisation (logging HOWTO)"
    url: "https://docs.python.org/fr/3/howto/logging.html"
videos:
  - title: "Automatiser avec Python : subprocess et pathlib (recherche)"
    url: "https://www.youtube.com/results?search_query=python+automatisation+subprocess+pathlib"
    lang: fr
  - title: "Python requests tutorial (search)"
    url: "https://www.youtube.com/results?search_query=python+requests+api+tutorial"
    lang: en
quiz:
  - q: "Pourquoi éviter subprocess.run(f\"ping {host}\", shell=True) quand host vient d'un utilisateur ?"
    options: ["C'est plus lent", "Une valeur comme 8.8.8.8; rm -rf ~ serait exécutée par le shell : c'est une injection de commande", "ping n'existe pas en Python", "shell=True est obsolète"]
    answer: 1
    explain: "Avec une liste d'arguments et shell=False (le défaut), chaque élément est passé tel quel au programme, sans interprétation par un shell."
  - q: "Que se passe-t-il si tu appelles requests.get(url) sans timeout et que le serveur ne répond jamais ?"
    options: ["requests abandonne après 30 secondes", "Le script peut rester bloqué indéfiniment", "Une exception est levée immédiatement", "requests réessaie automatiquement"]
    answer: 1
    explain: "requests n'a pas de timeout par défaut. Un script de supervision bloqué est pire qu'un script en erreur : passe toujours timeout=."
  - q: "Quel est l'effet de check=True dans subprocess.run ?"
    options: ["Vérifier que la commande existe avant de la lancer", "Lever CalledProcessError si la commande renvoie un code non nul", "Capturer la sortie", "Lancer la commande en arrière-plan"]
    answer: 1
    explain: "Sans check=True, un échec passe inaperçu sauf si tu testes returncode toi-même. C'est l'équivalent Python de set -e."
  - q: "Où un outil en ligne de commande doit-il écrire ses logs et messages de diagnostic ?"
    options: ["Sur stdout, avec les résultats", "Sur stderr, pour que stdout reste exploitable par un pipe", "Dans /tmp uniquement", "Nulle part"]
    answer: 1
    explain: "stdout porte le résultat (par exemple du JSON envoyé à jq), stderr porte le diagnostic. logging écrit sur stderr par défaut."
---

## Le problème de départ

La leçon précédente t'a donné le langage. Celle-ci te donne les **bibliothèques standard et tierces** qui reviennent dans quasiment tous les scripts d'exploitation : parcourir des fichiers, lancer des commandes, appeler une API, exposer des options en ligne de commande, journaliser et échouer proprement. Bien utilisées, elles font la différence entre un script jetable et un outil sur lequel l'équipe peut compter.

## Fichiers et chemins : pathlib

`pathlib` remplace avantageusement `os.path` et les concaténations de chaînes :

```python
from pathlib import Path

base = Path.home() / "labs" / "rapports"      # l'opérateur / assemble les chemins
base.mkdir(parents=True, exist_ok=True)       # équivalent de mkdir -p

conf = Path("/etc/relay/app.conf")
if conf.exists():
    text = conf.read_text(encoding="utf-8")

(base / "resume.txt").write_text("OK\n", encoding="utf-8")

# Parcourir : tous les .log, récursivement
for log in Path("/var/log/relay").rglob("*.log"):
    size_mb = log.stat().st_size / 1_000_000
    print(f"{log.name:30} {size_mb:8.1f} Mo  {log.suffix}  {log.parent}")

# Lire un gros fichier ligne à ligne, sans tout charger en mémoire
errors = 0
with open("/var/log/relay/app.log", encoding="utf-8") as fh:
    for line in fh:
        if " ERROR " in line:
            errors += 1
```

`shutil` complète pour les opérations de haut niveau : `shutil.copy2`, `shutil.move`, `shutil.rmtree`, `shutil.disk_usage("/")`, `shutil.which("docker")`.

> [!TIP]
> Précise toujours `encoding="utf-8"` en lecture et en écriture de texte. Sinon Python utilise l'encodage de la machine, qui peut différer entre ton poste et un serveur ou un conteneur.

## Lancer des commandes : subprocess

```python
import subprocess

result = subprocess.run(
    ["git", "rev-parse", "--short", "HEAD"],   # une liste : pas de shell, pas d'injection
    capture_output=True,                        # récupère stdout et stderr
    text=True,                                  # décode en str
    check=True,                                 # lève une exception si code != 0
    timeout=10,                                 # ne bloque jamais indéfiniment
)
commit = result.stdout.strip()
```

Gérer les échecs explicitement :

```python
try:
    subprocess.run(["systemctl", "is-active", "--quiet", "relay"], check=True, timeout=5)
    print("relay actif")
except subprocess.CalledProcessError as exc:
    print(f"relay inactif (code {exc.returncode})")
except FileNotFoundError:
    print("systemctl introuvable : pas de systemd ici ?")
except subprocess.TimeoutExpired:
    print("systemctl ne répond pas")
```

> [!CAUTION]
> N'utilise `shell=True` que pour des chaînes **entièrement fixes** que tu as écrites toi-même, et jamais avec une donnée externe (argument, nom de fichier, réponse d'API). Si tu as besoin d'un pipe, enchaîne deux appels ou traite la sortie en Python.

Avant de lancer une commande externe, demande-toi s'il existe une bibliothèque : lire du JSON avec `json` plutôt que `jq`, parcourir des fichiers avec `pathlib` plutôt que `find`, appeler Docker avec son SDK plutôt qu'en parsant `docker ps`. C'est plus robuste et plus testable.

## JSON et CSV

```python
import csv
import json
from pathlib import Path

data = json.loads(Path("inventory.json").read_text(encoding="utf-8"))   # str -> objet
Path("out.json").write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

# Lire la sortie JSON d'une commande
pods = json.loads(subprocess.run(
    ["kubectl", "get", "pods", "-o", "json"], capture_output=True, text=True, check=True
).stdout)

# Écrire un CSV
rows = [{"name": "web-1", "cpu": 82}, {"name": "web-2", "cpu": 35}]
with open("cpu.csv", "w", newline="", encoding="utf-8") as fh:
    writer = csv.DictWriter(fh, fieldnames=["name", "cpu"])
    writer.writeheader()
    writer.writerows(rows)
```

`ensure_ascii=False` garde les accents lisibles dans le fichier. `newline=""` est requis par le module `csv` pour éviter des lignes vides parasites sous Windows.

## Appeler une API HTTP : requests et httpx

`requests` est la bibliothèque HTTP historique, `httpx` offre une API presque identique avec en plus l'asynchrone et HTTP/2. Les règles sont les mêmes :

```python
import requests

resp = requests.get(
    "https://api.github.com/repos/python/cpython",
    headers={"Accept": "application/vnd.github+json"},
    timeout=10,                      # OBLIGATOIRE : pas de timeout par défaut
)
resp.raise_for_status()              # lève HTTPError pour les codes 4xx et 5xx
repo = resp.json()
print(repo["stargazers_count"])
```

Pour plusieurs appels, une **session** réutilise les connexions et porte les en-têtes communs. Les nouvelles tentatives se configurent sur l'adaptateur :

```python
import os
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

session = requests.Session()
session.headers["Accept"] = "application/vnd.github+json"
if token := os.environ.get("GITHUB_TOKEN"):
    session.headers["Authorization"] = f"Bearer {token}"

retry = Retry(total=3, backoff_factor=1, status_forcelist=[429, 500, 502, 503, 504])
session.mount("https://", HTTPAdapter(max_retries=retry))

resp = session.get("https://api.github.com/rate_limit", timeout=10)
```

Équivalent avec httpx :

```python
import httpx

with httpx.Client(timeout=10, headers={"Accept": "application/vnd.github+json"}) as client:
    resp = client.get("https://api.github.com/rate_limit")
    resp.raise_for_status()
```

> [!WARNING]
> Ne mets jamais un token en dur dans le code ni dans l'URL. Lis-le depuis une variable d'environnement et vérifie qu'il n'apparaît pas dans tes logs.

## Une vraie interface en ligne de commande

`argparse` (bibliothèque standard) génère l'aide, valide les types et gère les erreurs d'utilisation :

```python
import argparse

def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Vérifie la santé d'une liste d'URL.")
    parser.add_argument("urls", nargs="+", help="URL à tester")
    parser.add_argument("-t", "--timeout", type=float, default=5.0, help="timeout en secondes")
    parser.add_argument("--format", choices=["text", "json"], default="text")
    parser.add_argument("-v", "--verbose", action="store_true")
    return parser.parse_args(argv)

args = parse_args()
```

```bash
python check.py --help
python check.py https://example.com --timeout 2 --format json
python check.py --format xml https://example.com    # erreur claire : invalid choice
```

Passer `argv` en paramètre permet de tester l'analyse des arguments (`parse_args(["https://a", "-t", "2"])`).

`Typer` (bibliothèque tierce) construit la CLI à partir des annotations de type d'une fonction :

```python
import typer

app = typer.Typer()

@app.command()
def check(urls: list[str], timeout: float = 5.0, verbose: bool = False):
    """Vérifie la santé d'une liste d'URL."""
    for url in urls:
        typer.echo(f"test {url} (timeout {timeout}s)")

if __name__ == "__main__":
    app()
```

argparse suffit pour un script ; Typer devient agréable dès qu'un outil a plusieurs sous-commandes.

## Journaliser avec logging

`print` est fait pour les **résultats**. Le diagnostic passe par `logging`, qui ajoute niveau, horodatage et nom du module, et écrit sur **stderr** :

```python
import logging

log = logging.getLogger(__name__)

def main(verbose: bool) -> None:
    logging.basicConfig(
        level=logging.DEBUG if verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    log.info("démarrage, %d URL à tester", 3)
    log.debug("détail visible uniquement en mode verbeux")
    try:
        1 / 0
    except ZeroDivisionError:
        log.exception("échec du calcul")      # niveau ERROR + trace complète
```

| Niveau | Usage |
|---|---|
| `DEBUG` | Détail utile au développement |
| `INFO` | Étapes normales du traitement |
| `WARNING` | Situation anormale mais gérée (nouvelle tentative, valeur par défaut) |
| `ERROR` | Une opération a échoué |
| `CRITICAL` | Le programme ne peut pas continuer |

Passe les variables en arguments (`log.info("hôte %s", host)`) plutôt qu'en f-string : le formatage n'est fait que si le message est réellement émis. En production, on émet souvent les logs en **JSON**, une ligne par événement, pour qu'ils soient indexables par Loki ou Elasticsearch. Tu le feras dans l'application `relay`.

## Gestion d'erreurs et codes de sortie

Un outil d'exploitation est souvent appelé par un autre programme (cron, CI, Ansible) qui ne lit que le **code de sortie**. Conventions :

```python
import sys

EXIT_OK, EXIT_FAILURE, EXIT_USAGE = 0, 1, 2

def main() -> int:
    try:
        run()
    except requests.Timeout:
        log.error("l'API ne répond pas")
        return EXIT_FAILURE
    except requests.HTTPError as exc:
        log.error("erreur HTTP %s", exc.response.status_code)
        return EXIT_FAILURE
    except KeyboardInterrupt:
        return 130
    return EXIT_OK

if __name__ == "__main__":
    sys.exit(main())
```

Principes :

- attrape des exceptions **précises**, jamais un `except:` nu qui avale aussi les erreurs de programmation ;
- échoue **tôt et clairement** : vérifie variables d'environnement et arguments au démarrage ;
- laisse remonter ce que tu ne sais pas traiter : une trace complète vaut mieux qu'un silence ;
- `0` pour le succès, `1` pour un échec, `2` pour une erreur d'utilisation (argparse le fait seul).

## À retenir

- `pathlib` pour les chemins et fichiers, avec `encoding="utf-8"` explicite.
- `subprocess.run([...], check=True, timeout=...)` avec une liste d'arguments, jamais `shell=True` sur une donnée externe.
- Toute requête HTTP a un `timeout`, un `raise_for_status()`, et les secrets viennent de l'environnement.
- `argparse` ou Typer pour la CLI, `logging` sur stderr pour le diagnostic, stdout pour le résultat.
- Des exceptions précises et des codes de sortie significatifs rendent l'outil utilisable par la CI et les autres scripts.
