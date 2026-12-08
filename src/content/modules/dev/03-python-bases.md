---
title: "Python pour les Ops : installation, environnements et bases du langage"
description: "Installer Python proprement, isoler chaque projet avec venv ou uv, gérer ses dépendances, puis maîtriser types, structures, fonctions, modules et style pour écrire des scripts d'exploitation fiables."
track: dev
order: 3
kind: lesson
level: fondamental
duration: 45
objectives:
  - "Créer et activer un environnement virtuel, installer et figer des dépendances"
  - "Utiliser uv pour gérer un projet, ses dépendances et son fichier de verrouillage"
  - "Manipuler les types et structures de données de base"
  - "Écrire des fonctions typées et organiser un script en module importable"
  - "Appliquer les conventions de style PEP 8 avec un formateur"
prerequisites:
  - dev/02-formats-config
sources:
  - title: "Python : parcours fondamentaux"
    url: "https://www.stephane-robert.info/docs/developper/programmation/python/parcours-fondamentaux/"
    author: "Stéphane Robert"
  - title: "Le tutoriel Python (documentation officielle, en français)"
    url: "https://docs.python.org/fr/3/tutorial/index.html"
  - title: "venv — Création d'environnements virtuels"
    url: "https://docs.python.org/fr/3/library/venv.html"
  - title: "Documentation uv"
    url: "https://docs.astral.sh/uv/"
videos:
  - title: "Python pour débutants (recherche)"
    url: "https://www.youtube.com/results?search_query=python+d%C3%A9butant+cours+complet+fran%C3%A7ais"
    lang: fr
  - title: "Python for DevOps (search)"
    url: "https://www.youtube.com/results?search_query=python+for+devops+full+course"
    lang: en
quiz:
  - q: "pip install requests échoue avec externally-managed-environment. Quelle est la bonne réaction ?"
    options: ["Ajouter --break-system-packages", "Créer un environnement virtuel du projet et installer dedans", "Utiliser sudo pip install", "Désinstaller Python"]
    answer: 1
    explain: "La distribution protège le Python système (PEP 668). Chaque projet doit avoir son venv ; les outils globaux s'installent avec pipx ou uv tool."
  - q: "Que vaut la liste après deux appels à add(\"a\") puis add(\"b\") si la fonction est def add(x, items=[]): items.append(x); return items ?"
    options: ["['b']", "['a', 'b']", "['a']", "Une erreur"]
    answer: 1
    explain: "La valeur par défaut est créée une seule fois, à la définition de la fonction. Elle est partagée entre les appels. On utilise items=None puis on crée la liste dans la fonction."
  - q: "À quoi sert if __name__ == \"__main__\": en bas d'un script ?"
    options: ["À accélérer le script", "À n'exécuter le code principal que si le fichier est lancé directement, pas quand il est importé", "À déclarer la version de Python", "À rien, c'est décoratif"]
    answer: 1
    explain: "Grâce à cette garde, les fonctions du fichier restent importables par les tests ou d'autres scripts sans déclencher l'exécution."
  - q: "Quelle structure choisir pour vérifier très souvent si un nom d'hôte fait partie d'une liste de 50 000 hôtes autorisés ?"
    options: ["Une liste", "Un set", "Un tuple", "Une chaîne"]
    answer: 1
    explain: "Le test d'appartenance dans un set est en temps constant en moyenne, contre un parcours complet pour une liste."
---

## Le problème de départ

Le Bash est parfait pour enchaîner des commandes. Dès qu'il faut parser du JSON, appeler une API avec gestion d'erreurs, manipuler des structures imbriquées ou écrire des tests, il devient fragile et illisible. Python est le langage de script le plus répandu chez les Ops : Ansible est écrit en Python, la plupart des SDK cloud existent en Python, et un script Python bien écrit reste lisible par toute l'équipe.

L'objectif de cette leçon n'est pas d'apprendre tout Python, mais ce qu'il faut pour écrire des outils d'exploitation propres.

## Installer Python sans casser son système

Sur Linux, le Python du système appartient à la distribution : des outils système en dépendent. **Ne l'utilise jamais pour installer des paquets globalement.** Les distributions récentes l'interdisent d'ailleurs (PEP 668) :

```text
error: externally-managed-environment
× This environment is externally managed
```

Les options saines :

```bash
# Ubuntu / Debian / WSL : Python + venv depuis la distribution
sudo apt install -y python3 python3-venv python3-pip
# macOS
brew install python
# Une version précise, quel que soit l'OS, avec uv
uv python install 3.12
python3 --version
```

## Environnements virtuels avec venv

Un **environnement virtuel** est un dossier qui contient un interpréteur et ses paquets, isolé du reste du système. Une règle : **un venv par projet**.

```bash
mkdir -p ~/code/outils-ops && cd ~/code/outils-ops
python3 -m venv .venv            # crée l'environnement
source .venv/bin/activate        # l'active (le prompt affiche (.venv))
which python                     # ~/code/outils-ops/.venv/bin/python
pip install requests
pip freeze > requirements.txt    # fige les versions installées
deactivate
```

Sur un autre poste ou en CI :

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

> [!TIP]
> Ajoute `.venv/` au `.gitignore`. Un venv n'est pas portable : il se recrée, il ne se copie pas. Tu peux aussi l'utiliser sans l'activer, en appelant directement `.venv/bin/python`, ce qui est plus fiable dans les scripts et les unités systemd.

Pour les **outils en ligne de commande** que tu veux partout (`pre-commit`, `yamllint`, `ansible`), utilise `pipx install <outil>` ou `uv tool install <outil>` : chaque outil reçoit son propre venv caché.

## uv : le gestionnaire moderne

`uv` (Astral, écrit en Rust) remplace `pip`, `venv`, `pipx` et `pyenv` en un seul binaire, beaucoup plus rapide. Il gère un projet à partir de `pyproject.toml` et d'un fichier de verrouillage `uv.lock`.

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh     # ou : brew install uv, ou pipx install uv
uv init ghreport && cd ghreport                     # crée pyproject.toml, .python-version, main.py
uv add requests                                     # ajoute la dépendance, met à jour uv.lock et .venv
uv add --dev pytest ruff                            # dépendances de développement
uv run python main.py                               # exécute dans l'environnement du projet
uv run pytest
uv sync                                             # recrée .venv exactement depuis uv.lock (CI, nouveau poste)
```

| Besoin | Outils classiques | uv |
|---|---|---|
| Installer une version de Python | pyenv | `uv python install` |
| Créer un environnement | `python -m venv` | `uv venv` (ou automatique) |
| Installer des paquets | `pip install` | `uv add` / `uv pip install` |
| Verrouiller les versions | `pip freeze`, pip-tools | `uv.lock` |
| Installer un outil global | pipx | `uv tool install` |

> [!NOTE]
> Les deux approches coexistent dans le monde réel. Sache lire un `requirements.txt` et un `pyproject.toml`. Dans MechOps, l'application `relay` utilise un simple `requirements.txt` pour rester accessible, tes nouveaux outils peuvent utiliser uv.

## Types et opérations de base

```python
hostname = "web-01"                  # str
port = 8080                          # int
load = 0.75                          # float
healthy = True                       # bool
owner = None                         # absence de valeur

print(f"{hostname}:{port} charge={load:.0%}")   # f-string : web-01:8080 charge=75%
int("8080") + 1                      # conversion explicite : 8081
"8080" + 1                           # TypeError : Python ne convertit jamais implicitement
```

Les chaînes ont des méthodes très utiles en exploitation :

```python
line = "  2026-12-08 ERROR db timeout  "
line.strip()                         # enlève les espaces aux extrémités
line.split()                         # ['2026-12-08', 'ERROR', 'db', 'timeout']
"ERROR" in line                      # True
"relay-prod".startswith("relay-")    # True
",".join(["a", "b", "c"])            # 'a,b,c'
```

Les valeurs « fausses » sont `False`, `None`, `0`, `""`, `[]`, `{}` et `set()`. Tout le reste est vrai, ce qui permet d'écrire `if not hosts:` pour tester une liste vide.

## Les structures de données

| Structure | Syntaxe | Ordonnée | Modifiable | Usage typique |
|---|---|---|---|---|
| Liste | `["web-1", "web-2"]` | Oui | Oui | Séquence d'éléments |
| Tuple | `("10.0.0.1", 22)` | Oui | Non | Enregistrement fixe, clé de dict |
| Dictionnaire | `{"name": "web-1", "port": 22}` | Oui (ordre d'insertion) | Oui | Données structurées, JSON |
| Ensemble | `{"web-1", "web-2"}` | Non | Oui | Unicité, appartenance rapide |

```python
servers = [
    {"name": "web-1", "env": "prod", "cpu": 82},
    {"name": "web-2", "env": "prod", "cpu": 35},
    {"name": "dev-1", "env": "dev", "cpu": 91},
]

for server in servers:
    print(server["name"], server.get("owner", "inconnu"))   # get : valeur par défaut si absente

# Compréhensions : filtrer et transformer en une ligne lisible
hot = [s["name"] for s in servers if s["cpu"] > 80]          # ['web-1', 'dev-1']
by_name = {s["name"]: s for s in servers}                    # index par nom
envs = {s["env"] for s in servers}                           # {'prod', 'dev'}

# Compter
from collections import Counter
Counter(s["env"] for s in servers)                           # Counter({'prod': 2, 'dev': 1})

# Trier
sorted(servers, key=lambda s: s["cpu"], reverse=True)[0]["name"]   # 'dev-1'
```

> [!WARNING]
> `server["owner"]` lève une `KeyError` si la clé n'existe pas. Avec des données externes (API, fichiers), préfère `server.get("owner")` ou valide la structure dès la lecture.

## Fonctions

```python
def check_threshold(value: float, limit: float = 80.0) -> str:
    """Renvoie le niveau d'alerte d'une métrique."""
    if value >= limit:
        return "critical"
    if value >= limit * 0.8:
        return "warning"
    return "ok"

check_threshold(85)               # 'critical'
check_threshold(70, limit=100)    # 'ok' : argument nommé, plus lisible
```

Les **annotations de type** (`value: float`, `-> str`) ne sont pas vérifiées à l'exécution, mais elles documentent le code et permettent à `mypy` et à ton éditeur de détecter des erreurs. Prends l'habitude de les écrire.

```python
# Piège classique : valeur par défaut mutable
def add_host(host: str, hosts: list[str] | None = None) -> list[str]:
    if hosts is None:            # jamais hosts=[] dans la signature
        hosts = []
    hosts.append(host)
    return hosts
```

Pour regrouper des données avec un nom et des types, la `dataclass` est plus sûre qu'un dictionnaire :

```python
from dataclasses import dataclass

@dataclass
class Server:
    name: str
    env: str
    cpu: float = 0.0

s = Server("web-1", "prod", 82)
s.cpu > 80                       # True, et une faute de frappe sur s.cpuu est une erreur immédiate
```

## Modules et point d'entrée

Un fichier `.py` est un **module**. Un dossier avec des modules (et généralement un `__init__.py`) est un **paquet**. On importe ce dont on a besoin :

```python
import json                          # module standard
from pathlib import Path             # un nom précis
from collections import Counter

import requests                      # paquet tiers, installé dans le venv
```

Structure type d'un script d'exploitation :

```python
#!/usr/bin/env python3
"""Affiche les serveurs dont la charge CPU dépasse un seuil."""

import json
import sys
from pathlib import Path


def load_servers(path: Path) -> list[dict]:
    return json.loads(path.read_text())


def overloaded(servers: list[dict], limit: float) -> list[str]:
    return [s["name"] for s in servers if s.get("cpu", 0) > limit]


def main() -> int:
    servers = load_servers(Path(sys.argv[1]))
    names = overloaded(servers, limit=80)
    for name in names:
        print(name)
    return 1 if names else 0     # code de sortie exploitable par un autre script ou la CI


if __name__ == "__main__":
    sys.exit(main())
```

La garde `if __name__ == "__main__":` permet d'importer `overloaded` dans un test sans exécuter `main()`. Les fonctions petites et pures (sans entrée-sortie) sont les plus faciles à tester : garde la lecture de fichiers et l'affichage aux extrémités.

## Le style

Python a un guide de style officiel, **PEP 8** : quatre espaces d'indentation, `snake_case` pour les fonctions et variables, `PascalCase` pour les classes, `MAJUSCULES` pour les constantes, imports en tête de fichier. Ne le fais pas à la main : un formateur s'en charge.

```bash
uv tool install ruff           # ou pipx install ruff
ruff format .                  # formate tout le code
ruff check .                   # signale erreurs et mauvaises pratiques
ruff check --fix .             # corrige ce qui peut l'être automatiquement
```

> [!TIP]
> Le *Zen of Python* (`python3 -c "import this"`) résume l'esprit du langage. La ligne à retenir pour un Ops : « Explicit is better than implicit ». Un script explicite se dépanne à trois heures du matin.

## À retenir

- Ne touche pas au Python système : un **venv par projet**, `pipx` ou `uv tool` pour les outils globaux.
- `uv` regroupe installation de Python, environnements, dépendances et verrouillage.
- Listes, tuples, dicts et sets couvrent l'essentiel ; les compréhensions filtrent et transforment lisiblement.
- Fonctions courtes, typées, sans valeur par défaut mutable, et une garde `if __name__ == "__main__":`.
- Le style se délègue à `ruff format` et `ruff check`.
