---
title: "Lab — Un outil Python testé qui interroge l'API GitHub"
description: "Écrire ghreport, une CLI Python qui liste les dépôts publics d'un utilisateur GitHub, gère pagination et erreurs, produit un rapport Markdown et un CSV, et livre avec ses tests pytest."
track: dev
order: 5
kind: lab
level: intermediaire
duration: 120
objectives:
  - "Structurer un outil Python en fonctions pures testables et en couche d'entrée-sortie"
  - "Consommer une API REST paginée avec timeout et gestion du quota"
  - "Produire un rapport Markdown et un export CSV"
  - "Écrire des tests pytest sans réseau grâce à des doublures et à monkeypatch"
  - "Livrer l'outil dans ton dépôt devops-journey"
prerequisites:
  - dev/04-python-ops
environment:
  name: "Ton poste (macOS, Linux ou WSL2) avec Python 3.10 ou plus récent"
  note: "Gratuit. L'API GitHub publique accepte 60 requêtes par heure sans authentification, largement assez pour ce lab. Un token est facultatif."
tasks:
  - title: "Créer le projet ghreport et son environnement virtuel"
  - title: "Explorer l'API GitHub avec curl et jq"
  - title: "Écrire ghreport.py (récupération, filtrage, rendu, CLI)"
  - title: "Générer un vrai rapport Markdown et CSV"
  - title: "Écrire les tests pytest et atteindre au moins 85 % de couverture"
  - title: "Passer ruff et pousser le projet dans devops-journey"
quiz:
  - q: "Pourquoi séparer render_markdown (pure) de main (qui écrit les fichiers) ?"
    options: ["Pour la performance", "Parce qu'une fonction pure se teste avec une simple égalité, sans fichiers ni réseau", "Parce que Python l'impose", "Pour réduire le nombre de lignes"]
    answer: 1
    explain: "Les entrées-sorties (réseau, disque, horloge) sont repoussées aux bords. Le cœur logique devient déterministe, donc trivial à tester."
  - q: "Comment l'API GitHub indique-t-elle qu'il existe une page suivante ?"
    options: ["Un champ next dans le JSON", "Un en-tête HTTP Link avec rel=\"next\"", "Un code 206", "Il n'y a pas de pagination"]
    answer: 1
    explain: "requests analyse cet en-tête dans response.links. On suit l'URL next jusqu'à ce qu'elle disparaisse."
  - q: "Pourquoi les tests utilisent-ils FakeSession plutôt que l'API réelle ?"
    options: ["L'API réelle est payante", "Pour des tests rapides, déterministes, sans quota ni réseau, et capables de simuler des erreurs comme un 404 ou un quota épuisé", "Parce que pytest ne sait pas faire de HTTP", "Pour cacher le token"]
    answer: 1
    explain: "Un test qui dépend du réseau échoue pour de mauvaises raisons. La doublure permet aussi de tester des cas difficiles à provoquer en vrai."
sources:
  - title: "Python : parcours fondamentaux"
    url: "https://www.stephane-robert.info/docs/developper/programmation/python/parcours-fondamentaux/"
    author: "Stéphane Robert"
  - title: "GitHub REST API — List repositories for a user"
    url: "https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user"
  - title: "GitHub REST API — Using pagination"
    url: "https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api"
  - title: "pytest — How to monkeypatch"
    url: "https://docs.pytest.org/en/stable/how-to/monkeypatch.html"
videos:
  - title: "Python requests et API REST (recherche)"
    url: "https://www.youtube.com/results?search_query=python+requests+api+rest+tutoriel"
    lang: fr
  - title: "pytest mocking tutorial (search)"
    url: "https://www.youtube.com/results?search_query=pytest+monkeypatch+mock+tutorial"
    lang: en
---

## Contexte

Ton équipe veut un état des lieux rapide des dépôts publics d'un compte GitHub : langages, popularité, projets archivés. Tu vas écrire `ghreport`, un vrai petit outil d'exploitation :

```bash
python ghreport.py torvalds --min-stars 100 --out-dir reports
# reports/torvalds.md   rapport lisible
# reports/torvalds.csv  données pour un tableur
```

Le code est découpé pour être **testable** : les fonctions de calcul ne touchent ni au réseau ni au disque, et les tests remplacent l'API par une doublure.

```text
 main() ── parse_args ── make_session ── fetch_repos ──▶ API GitHub (réseau)
   │
   ├── select / normalize      (pur : filtre et trie)
   ├── render_markdown         (pur : construit le texte)
   └── write_csv / write_text  (disque)
```

## Étape 1 — Créer le projet

```bash
cd ~/code/devops-journey          # ton dépôt créé au lab de démarrage
mkdir -p ghreport/tests && cd ghreport
python3 -m venv .venv
source .venv/bin/activate
python --version                  # 3.10 ou plus récent

cat > requirements.txt <<'EOF'
requests>=2.31
EOF
cat > requirements-dev.txt <<'EOF'
-r requirements.txt
pytest>=8.0
pytest-cov>=5.0
ruff>=0.6
EOF
pip install -r requirements-dev.txt

printf '.venv/\n__pycache__/\n.pytest_cache/\n.coverage\nreports/\n' > .gitignore
```

Ajoute la configuration de pytest et de ruff :

```bash
cat > pyproject.toml <<'EOF'
[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]

[tool.ruff]
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "B", "UP"]
ignore = ["UP017"]
EOF
```

`pythonpath = ["."]` permet aux tests d'importer `ghreport` sans installer le projet comme paquet.

## Étape 2 — Explorer l'API avant de coder

Regarde toujours les données réelles avant d'écrire le code qui les traite :

```bash
curl -s -H "Accept: application/vnd.github+json" \
  "https://api.github.com/users/octocat/repos?per_page=2" | jq '.[0] | {name, fork, language, stargazers_count, forks_count, archived, pushed_at, html_url}'

# La pagination est dans l'en-tête Link
curl -sI "https://api.github.com/users/torvalds/repos?per_page=2" | grep -i '^link:'

# Ton quota restant
curl -s https://api.github.com/rate_limit | jq '.resources.core'
```

Retiens trois choses : la liste est **paginée** (100 éléments au maximum par page, page suivante annoncée dans l'en-tête `Link`), `language` peut valoir `null`, et le quota non authentifié est de **60 requêtes par heure** par adresse IP.

> [!TIP]
> Si tu partages ton IP (école, entreprise) et que le quota est épuisé, crée un token *fine-grained* sans aucune permission (lecture des données publiques uniquement) dans *Settings → Developer settings*, puis `export GITHUB_TOKEN=...` dans ton terminal. Ne l'écris jamais dans un fichier du dépôt.

## Étape 3 — Écrire ghreport.py

Crée `ghreport.py` avec le contenu suivant. Lis-le fonction par fonction avant de le copier : chaque choix (timeout, en-têtes, exceptions, tri) répond à un point de la leçon précédente.

```python
#!/usr/bin/env python3
"""Rapport Markdown et CSV des dépôts publics d'un utilisateur GitHub."""

from __future__ import annotations

import argparse
import csv
import logging
import os
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import requests

API_URL = "https://api.github.com"
CSV_FIELDS = ["name", "language", "stars", "forks", "open_issues", "pushed_at", "archived", "url"]

log = logging.getLogger("ghreport")


class GitHubError(Exception):
    """Erreur fonctionnelle remontée par l'API GitHub."""


def make_session(token: str | None = None) -> requests.Session:
    """Session HTTP avec les en-têtes recommandés par GitHub."""
    session = requests.Session()
    session.headers.update(
        {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "mechops-ghreport",
        }
    )
    if token:
        session.headers["Authorization"] = f"Bearer {token}"
    return session


def fetch_repos(user: str, session: requests.Session, max_pages: int = 10) -> list[dict]:
    """Récupère tous les dépôts publics de `user`, en suivant la pagination."""
    url: str | None = f"{API_URL}/users/{user}/repos"
    params: dict | None = {"per_page": 100, "type": "owner", "sort": "pushed"}
    repos: list[dict] = []
    for page in range(1, max_pages + 1):
        if url is None:
            break
        log.debug("GET %s (page %d)", url, page)
        resp = session.get(url, params=params, timeout=10)
        if resp.status_code == 404:
            raise GitHubError(f"utilisateur introuvable : {user}")
        if resp.status_code in (403, 429) and resp.headers.get("X-RateLimit-Remaining") == "0":
            raise GitHubError("quota de l'API épuisé : attends ou définis GITHUB_TOKEN")
        resp.raise_for_status()
        repos.extend(resp.json())
        url = resp.links.get("next", {}).get("url")
        params = None  # l'URL « next » contient déjà les paramètres
    log.info("%d dépôts récupérés pour %s", len(repos), user)
    return repos


def normalize(repo: dict) -> dict:
    """Ne garde que les champs utiles, avec des valeurs par défaut sûres."""
    return {
        "name": repo["name"],
        "language": repo.get("language") or "n/a",
        "stars": repo.get("stargazers_count", 0),
        "forks": repo.get("forks_count", 0),
        "open_issues": repo.get("open_issues_count", 0),
        "pushed_at": (repo.get("pushed_at") or "")[:10],
        "archived": bool(repo.get("archived", False)),
        "url": repo["html_url"],
    }


def select(
    repos: list[dict],
    include_forks: bool = False,
    min_stars: int = 0,
    limit: int | None = None,
) -> list[dict]:
    """Filtre, normalise et trie par étoiles décroissantes puis par nom."""
    kept = [
        normalize(r)
        for r in repos
        if (include_forks or not r.get("fork")) and r.get("stargazers_count", 0) >= min_stars
    ]
    kept.sort(key=lambda r: (-r["stars"], r["name"].lower()))
    return kept[:limit] if limit else kept


def render_markdown(user: str, repos: list[dict], generated_at: datetime) -> str:
    """Construit le rapport Markdown (fonction pure : facile à tester)."""
    lines = [
        f"# Rapport GitHub : {user}",
        "",
        f"Généré le {generated_at:%Y-%m-%d %H:%M} UTC.",
        "",
        "## Synthèse",
        "",
        f"- Dépôts retenus : {len(repos)}",
        f"- Étoiles cumulées : {sum(r['stars'] for r in repos)}",
        f"- Forks cumulés : {sum(r['forks'] for r in repos)}",
        "",
        "## Langages",
        "",
        "| Langage | Dépôts |",
        "|---|---:|",
    ]
    for language, count in Counter(r["language"] for r in repos).most_common():
        lines.append(f"| {language} | {count} |")
    lines += [
        "",
        "## Dépôts",
        "",
        "| Dépôt | Langage | Étoiles | Forks | Dernier push |",
        "|---|---|---:|---:|---|",
    ]
    for r in repos:
        suffix = " (archivé)" if r["archived"] else ""
        lines.append(
            f"| [{r['name']}]({r['url']}){suffix} | {r['language']} "
            f"| {r['stars']} | {r['forks']} | {r['pushed_at']} |"
        )
    if not repos:
        lines.append("")
        lines.append("_Aucun dépôt ne correspond aux critères._")
    return "\n".join(lines) + "\n"


def write_csv(repos: list[dict], path: Path) -> None:
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(repos)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("user", help="pseudo GitHub à analyser")
    parser.add_argument("-o", "--out-dir", type=Path, default=Path("reports"))
    parser.add_argument("--min-stars", type=int, default=0, help="seuil minimal d'étoiles")
    parser.add_argument("--include-forks", action="store_true", help="inclure les forks")
    parser.add_argument("--limit", type=int, default=None, help="nombre maximal de dépôts")
    parser.add_argument("-v", "--verbose", action="store_true")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    session = make_session(os.environ.get("GITHUB_TOKEN"))
    try:
        raw = fetch_repos(args.user, session)
    except GitHubError as exc:
        log.error("%s", exc)
        return 1
    except requests.RequestException as exc:
        log.error("erreur réseau ou HTTP : %s", exc)
        return 1

    repos = select(raw, args.include_forks, args.min_stars, args.limit)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    md_path = args.out_dir / f"{args.user}.md"
    csv_path = args.out_dir / f"{args.user}.csv"
    md_path.write_text(
        render_markdown(args.user, repos, datetime.now(timezone.utc)), encoding="utf-8"
    )
    write_csv(repos, csv_path)
    print(md_path)
    print(csv_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

Points à remarquer :

- `fetch_repos` reçoit la **session en paramètre** : c'est ce qui permettra aux tests de lui donner une fausse session ;
- les erreurs fonctionnelles (utilisateur inconnu, quota) deviennent une exception métier `GitHubError`, traduite en **code de sortie 1** dans `main` ;
- `select`, `normalize` et `render_markdown` sont **pures** : mêmes entrées, même sortie ;
- les chemins des fichiers produits sont affichés sur **stdout** (exploitable par un script), les logs partent sur **stderr**.

## Étape 4 — Lancer l'outil pour de vrai

```bash
chmod +x ghreport.py
python ghreport.py --help
python ghreport.py octocat
cat reports/octocat.md
python ghreport.py torvalds --min-stars 1000 --limit 5 -v
column -s, -t < reports/torvalds.csv
python ghreport.py utilisateur-qui-nexiste-pas-123456; echo "code: $?"   # code: 1
```

Essaie aussi avec ton propre pseudo et avec `--include-forks`.

## Étape 5 — Les tests

Crée `tests/test_ghreport.py`. Les tests n'appellent **jamais** le réseau : `FakeSession` imite la partie de `requests.Session` utilisée par le code, et `monkeypatch` remplace `make_session` pour le test de bout en bout.

```python
from datetime import datetime, timezone

import pytest

import ghreport


def raw_repo(name, stars=0, forks=0, fork=False, language="Python", archived=False):
    """Fabrique un dépôt au format de l'API GitHub (champs utiles uniquement)."""
    return {
        "name": name,
        "html_url": f"https://github.com/ada/{name}",
        "stargazers_count": stars,
        "forks_count": forks,
        "open_issues_count": 0,
        "language": language,
        "fork": fork,
        "archived": archived,
        "pushed_at": "2026-12-01T10:00:00Z",
    }


class FakeResponse:
    def __init__(self, payload, status=200, next_url=None, headers=None):
        self._payload = payload
        self.status_code = status
        self.headers = headers or {}
        self.links = {"next": {"url": next_url}} if next_url else {}

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise ghreport.requests.HTTPError(f"HTTP {self.status_code}")


class FakeSession:
    """Remplace requests.Session : renvoie des réponses préparées, dans l'ordre."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []
        self.headers = {}

    def get(self, url, params=None, timeout=None):
        assert timeout is not None, "toute requête doit avoir un timeout"
        self.calls.append((url, params))
        return self.responses.pop(0)


@pytest.fixture
def sample():
    return [
        raw_repo("relay", stars=5, forks=1),
        raw_repo("dotfiles", stars=12, language=None),
        raw_repo("forked-lib", stars=50, fork=True),
        raw_repo("old-tool", stars=0, language="Go", archived=True),
    ]


def test_fetch_follows_pagination():
    session = FakeSession(
        [
            FakeResponse([raw_repo("a")], next_url="https://api.github.com/page2"),
            FakeResponse([raw_repo("b")]),
        ]
    )
    repos = ghreport.fetch_repos("ada", session)
    assert [r["name"] for r in repos] == ["a", "b"]
    assert session.calls[1] == ("https://api.github.com/page2", None)


def test_fetch_unknown_user_raises():
    session = FakeSession([FakeResponse({"message": "Not Found"}, status=404)])
    with pytest.raises(ghreport.GitHubError, match="introuvable"):
        ghreport.fetch_repos("personne-xyz", session)


def test_fetch_rate_limited_raises():
    resp = FakeResponse({}, status=403, headers={"X-RateLimit-Remaining": "0"})
    with pytest.raises(ghreport.GitHubError, match="quota"):
        ghreport.fetch_repos("ada", FakeSession([resp]))


def test_select_excludes_forks_and_sorts(sample):
    names = [r["name"] for r in ghreport.select(sample)]
    assert names == ["dotfiles", "relay", "old-tool"]


@pytest.mark.parametrize(
    ("kwargs", "expected"),
    [
        ({"include_forks": True}, ["forked-lib", "dotfiles", "relay", "old-tool"]),
        ({"min_stars": 5}, ["dotfiles", "relay"]),
        ({"limit": 1}, ["dotfiles"]),
    ],
)
def test_select_options(sample, kwargs, expected):
    assert [r["name"] for r in ghreport.select(sample, **kwargs)] == expected


def test_normalize_handles_missing_language(sample):
    assert ghreport.normalize(sample[1])["language"] == "n/a"


def test_render_markdown(sample):
    repos = ghreport.select(sample)
    md = ghreport.render_markdown("ada", repos, datetime(2026, 12, 8, 9, 30, tzinfo=timezone.utc))
    assert md.startswith("# Rapport GitHub : ada\n")
    assert "- Étoiles cumulées : 17" in md
    assert "| [relay](https://github.com/ada/relay) | Python | 5 | 1 | 2026-12-01 |" in md
    assert "(archivé)" in md


def test_render_markdown_empty():
    md = ghreport.render_markdown("ada", [], datetime.now(timezone.utc))
    assert "Aucun dépôt" in md


def test_write_csv(tmp_path, sample):
    path = tmp_path / "out.csv"
    ghreport.write_csv(ghreport.select(sample), path)
    lines = path.read_text(encoding="utf-8").splitlines()
    assert lines[0] == ",".join(ghreport.CSV_FIELDS)
    assert len(lines) == 4


def test_main_end_to_end(tmp_path, monkeypatch, sample, capsys):
    monkeypatch.setattr(ghreport, "make_session", lambda token: FakeSession([FakeResponse(sample)]))
    code = ghreport.main(["ada", "--out-dir", str(tmp_path)])
    assert code == 0
    assert (tmp_path / "ada.md").exists()
    assert (tmp_path / "ada.csv").exists()
    assert "ada.md" in capsys.readouterr().out


def test_main_unknown_user(tmp_path, monkeypatch):
    monkeypatch.setattr(
        ghreport, "make_session", lambda token: FakeSession([FakeResponse({}, status=404)])
    )
    assert ghreport.main(["personne-xyz", "--out-dir", str(tmp_path)]) == 1
```

```bash
pytest -v
pytest --cov=ghreport --cov-report=term-missing
```

Tu dois obtenir 13 tests verts et une couverture d'environ 90 %. Les lignes non couvertes sont `make_session` (remplacée dans les tests) et la gestion des erreurs réseau.

> [!NOTE]
> Le test `test_select_options` est **paramétré** : une seule fonction, trois cas. C'est la façon idiomatique de tester plusieurs combinaisons d'options sans dupliquer de code.

## Étape 6 — Qualité et livraison

```bash
ruff check .
ruff format --check .        # si des fichiers sont signalés : ruff format .
pytest -q
cd ~/code/devops-journey
git add ghreport
git status --short           # vérifie qu'aucun .venv ni reports/ n'est ajouté
git commit -m "feat(ghreport): GitHub repositories report with tests"
git push
```

## Vérification

```bash
cd ~/code/devops-journey/ghreport
source .venv/bin/activate
pytest -q                                              # 13 passed
pytest -q --cov=ghreport --cov-fail-under=85           # Required test coverage of 85% reached
ruff check . && echo "lint OK"
python ghreport.py octocat >/dev/null && head -12 reports/octocat.md
head -1 reports/octocat.csv                            # name,language,stars,forks,open_issues,pushed_at,archived,url
python ghreport.py personne-xyz-123456 2>/dev/null; echo $?   # 1
git -C .. log --oneline -1 -- ghreport                 # ton commit est présent
```

<details>
<summary>Dépannage : ModuleNotFoundError: No module named 'ghreport' dans les tests</summary>

Lance pytest depuis le dossier `ghreport/` (celui qui contient `pyproject.toml`) : c'est là que pytest lit `pythonpath = ["."]`. L'option existe depuis pytest 7, vérifie ta version avec `pytest --version`. En dernier recours, `python -m pytest` ajoute aussi le dossier courant au chemin d'import.

</details>

<details>
<summary>Dépannage : « quota de l'API épuisé »</summary>

Tu as dépassé les 60 requêtes par heure de ton IP. Vérifie avec `curl -s https://api.github.com/rate_limit | jq .resources.core.reset` (horodatage Unix de remise à zéro : `date -d @<valeur>` sous Linux, `date -r <valeur>` sous macOS). Ou utilise un token sans permission comme indiqué à l'étape 2 : le quota passe à 5 000 requêtes par heure.

</details>

<details>
<summary>Solution : ajouter une option --format json</summary>

Ajoute l'argument dans `parse_args` :

```python
parser.add_argument("--format", choices=["md", "json"], default="md")
```

Puis, dans `main`, après `select` :

```python
if args.format == "json":
    print(json.dumps(repos, indent=2, ensure_ascii=False))
    return 0
```

N'oublie pas `import json` en tête de fichier, et un test qui vérifie que la sortie se relit avec `json.loads` (utilise la fixture `capsys`).

</details>

## Pour aller plus loin

- Remplace `requests` par `httpx` : seules `make_session` et les exceptions changent, les tests restent quasiment identiques.
- Ajoute des nouvelles tentatives sur les erreurs 5xx avec `urllib3.util.retry.Retry`, et un test qui simule un 502 suivi d'un 200.
- Exécute le rapport chaque semaine avec un workflow GitHub Actions planifié (`on: schedule`) qui commite le résultat : tu verras cette technique dans la piste CI/CD.
