---
title: "Tests et qualité du code Python : pytest, couverture, ruff, mypy, pre-commit"
description: "Écrire des tests pytest utiles avec fixtures et paramétrage, mesurer la couverture sans en faire un objectif aveugle, et automatiser lint, format et typage avec ruff, mypy et pre-commit."
track: dev
order: 6
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Écrire des tests pytest lisibles avec assertions, fixtures et paramétrage"
  - "Isoler un test du réseau, du disque et de l'environnement avec tmp_path et monkeypatch"
  - "Mesurer la couverture et fixer un seuil minimal en CI"
  - "Configurer ruff et mypy dans pyproject.toml"
  - "Brancher ces contrôles dans pre-commit et dans un pipeline"
prerequisites:
  - dev/05-lab-python-api-rapport
sources:
  - title: "Python : parcours avancé"
    url: "https://www.stephane-robert.info/docs/developper/programmation/python/parcours-avance/"
    author: "Stéphane Robert"
  - title: "Documentation pytest"
    url: "https://docs.pytest.org/en/stable/"
  - title: "Documentation Ruff"
    url: "https://docs.astral.sh/ruff/"
  - title: "Documentation mypy"
    url: "https://mypy.readthedocs.io/en/stable/"
  - title: "pre-commit"
    url: "https://pre-commit.com/"
videos:
  - title: "pytest tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=pytest+tutoriel+fran%C3%A7ais"
    lang: fr
  - title: "pytest fixtures and parametrize (search)"
    url: "https://www.youtube.com/results?search_query=pytest+fixtures+parametrize+tutorial"
    lang: en
quiz:
  - q: "Que fournit la fixture intégrée tmp_path ?"
    options: ["Le dossier courant", "Un dossier temporaire unique par test, sous forme de pathlib.Path", "Le dossier /tmp partagé", "Le chemin du fichier de test"]
    answer: 1
    explain: "Chaque test reçoit son propre dossier vide : aucune interférence entre tests et rien n'est écrit dans ton projet."
  - q: "Ta couverture est de 100 %. Qu'est-ce que cela garantit ?"
    options: ["Que le code n'a pas de bug", "Que chaque ligne a été exécutée au moins une fois par les tests, pas que son comportement a été vérifié", "Que les tests sont rapides", "Que le typage est correct"]
    answer: 1
    explain: "La couverture mesure ce qui a été exécuté, pas ce qui a été vérifié. Un test sans assertion couvre des lignes sans rien prouver."
  - q: "Quelle est la portée par défaut d'une fixture pytest ?"
    options: ["session", "module", "function : recréée pour chaque test", "class"]
    answer: 2
    explain: "Par défaut chaque test reçoit une instance fraîche. scope=\"session\" la partage entre tous les tests, utile pour une ressource coûteuse comme une base de test."
  - q: "Pourquoi exécuter mypy alors que Python ignore les annotations à l'exécution ?"
    options: ["Pour accélérer le programme", "Pour détecter avant l'exécution des erreurs comme passer None là où une str est attendue", "Pour formater le code", "Pour générer la documentation"]
    answer: 1
    explain: "mypy vérifie statiquement la cohérence des types annotés. Il attrape une catégorie de bugs que les tests ne couvrent pas toujours."
---

## Le problème de départ

Un script d'exploitation non testé finit toujours de la même façon : quelqu'un le modifie « juste un peu », il casse un cas que personne n'a revérifié, et l'erreur se découvre pendant un incident. Les tests automatisés et les outils de qualité transforment ces vérifications manuelles en commandes rapides, lancées à chaque commit et dans chaque pipeline.

```text
                ▲  moins nombreux, plus lents, plus réalistes
   bout en bout │   ▓▓            (relay lancée, vrais appels HTTP)
   intégration  │   ▓▓▓▓▓         (base de données réelle dans un conteneur)
   unitaires    │   ▓▓▓▓▓▓▓▓▓▓▓   (fonctions isolées, millisecondes)
                ▼  nombreux, rapides, ciblés
```

La **pyramide de tests** résume la stratégie : beaucoup de tests unitaires rapides, quelques tests d'intégration, une poignée de tests de bout en bout.

## pytest : l'essentiel

pytest découvre les fichiers `test_*.py`, y exécute les fonctions `test_*` et réécrit les `assert` pour afficher des messages d'échec détaillés :

```python
# tests/test_thresholds.py
from monitoring import check_threshold

def test_critical_above_limit():
    assert check_threshold(85, limit=80) == "critical"

def test_ok_below_warning():
    assert check_threshold(10) == "ok"
```

```bash
pytest                       # tout
pytest -q                    # sortie compacte
pytest -k critical           # seulement les tests dont le nom contient « critical »
pytest -x                    # s'arrête au premier échec
pytest --lf                  # relance uniquement les tests qui ont échoué la dernière fois
pytest -vv tests/test_thresholds.py::test_ok_below_warning
```

```text
>       assert check_threshold(70) == "ok"
E       AssertionError: assert 'warning' == 'ok'
E         - ok
E         + warning
```

Tester une exception :

```python
import pytest

def test_rejects_negative_limit():
    with pytest.raises(ValueError, match="limit"):
        check_threshold(10, limit=-1)
```

Un bon test suit le schéma **Arrange, Act, Assert** : préparer les données, appeler le code, vérifier le résultat. Un test teste **un comportement**, porte un nom qui le décrit et ne dépend d'aucun autre test.

## Paramétrer

Plutôt que dix fonctions presque identiques :

```python
@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (0, "ok"),
        (63.9, "ok"),
        (64, "warning"),
        (80, "critical"),
        (150, "critical"),
    ],
)
def test_levels(value, expected):
    assert check_threshold(value, limit=80) == expected
```

Chaque ligne devient un test distinct dans le rapport. C'est l'outil idéal pour les **valeurs limites** (juste en dessous, pile sur, juste au-dessus d'un seuil), là où se cachent la plupart des bugs.

## Fixtures

Une fixture prépare ce dont un test a besoin. pytest l'injecte d'après le **nom du paramètre** :

```python
# tests/conftest.py : fixtures partagées par tous les fichiers de tests
import pytest

@pytest.fixture
def inventory():
    return [
        {"name": "web-1", "env": "prod", "cpu": 82},
        {"name": "dev-1", "env": "dev", "cpu": 12},
    ]

@pytest.fixture
def config_file(tmp_path):
    path = tmp_path / "app.conf"
    path.write_text("[server]\nport = 8080\n", encoding="utf-8")
    yield path                     # le test s'exécute ici
    # après yield : nettoyage éventuel (fermer une connexion, arrêter un conteneur)
```

Les fixtures intégrées les plus utiles en exploitation :

| Fixture | Rôle |
|---|---|
| `tmp_path` | Dossier temporaire unique (`pathlib.Path`) |
| `monkeypatch` | Remplacer temporairement attributs, variables d'environnement, dictionnaires |
| `capsys` | Capturer stdout et stderr |
| `caplog` | Capturer les logs émis via `logging` |

```python
def test_reads_port_from_env(monkeypatch):
    monkeypatch.setenv("PORT", "9090")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert load_settings().port == 9090

def test_logs_warning(caplog):
    with caplog.at_level("WARNING"):
        check_disk("/", threshold=0)
    assert "disque" in caplog.text
```

> [!TIP]
> `monkeypatch` annule tout automatiquement à la fin du test. N'utilise jamais `os.environ["X"] = ...` directement dans un test : la valeur fuirait vers les tests suivants et rendrait leur résultat dépendant de l'ordre d'exécution.

La portée d'une fixture (`scope="function"` par défaut, ou `module`, `session`) détermine combien de fois elle est créée. Une base de données de test lancée une fois pour toute la session est un usage typique de `scope="session"`.

## Isoler le réseau

Un test unitaire qui appelle une vraie API est lent, dépend du réseau et du quota, et échoue pour des raisons étrangères à ton code. Trois techniques, de la plus simple à la plus complète :

1. **Injection de dépendance** : la fonction reçoit sa session HTTP en paramètre, le test lui passe une doublure (c'est ce que tu as fait dans le lab `ghreport`) ;
2. **monkeypatch** d'une fonction ou d'un attribut du module testé ;
3. **bibliothèques spécialisées** qui interceptent les requêtes : `responses` pour requests, `respx` pour httpx.

```python
import responses

@responses.activate
def test_fetch_handles_404():
    responses.get("https://api.github.com/users/x/repos", status=404)
    with pytest.raises(GitHubError):
        fetch_repos("x", make_session())
```

## Marqueurs et organisation

```python
@pytest.mark.slow
def test_full_backup_restore():
    ...

@pytest.mark.skipif(shutil.which("docker") is None, reason="docker requis")
def test_container_starts():
    ...
```

Déclare tes marqueurs et tes options par défaut dans `pyproject.toml` :

```toml
[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-ra --strict-markers"
markers = ["slow: tests longs, exclus par défaut en local"]
```

```bash
pytest -m "not slow"         # boucle de développement rapide
pytest                       # tout, en CI
```

## La couverture

`pytest-cov` mesure les lignes (et branches) exécutées par les tests :

```bash
pip install pytest-cov
pytest --cov=monitoring --cov-branch --cov-report=term-missing --cov-fail-under=80
```

```text
Name              Stmts   Miss Branch BrPart  Cover   Missing
-------------------------------------------------------------
monitoring.py        48      4     16      2    91%   37-40, 52->55
```

La colonne *Missing* est la partie utile : elle montre le code jamais exécuté, souvent la gestion d'erreurs. `--cov-fail-under` fait échouer la CI si la couverture baisse.

> [!WARNING]
> La couverture est un **indicateur**, pas un objectif. Viser 100 % produit des tests sans assertion écrits pour faire monter le chiffre. Un seuil raisonnable (70 à 85 %) plus une revue des parties non couvertes valent mieux.

## Ruff : lint et format

Ruff remplace à lui seul flake8, isort, pyupgrade et black, en beaucoup plus rapide :

```toml
[tool.ruff]
line-length = 100
target-version = "py311"

[tool.ruff.lint]
select = [
  "E", "F",    # erreurs pycodestyle et pyflakes : variables inutilisées, imports manquants
  "I",         # tri des imports
  "B",         # bugbear : pièges courants (valeur par défaut mutable, except trop large)
  "UP",        # syntaxe moderne pour la version cible
  "S",         # bandit : problèmes de sécurité (subprocess shell=True, mots de passe en dur)
]
ignore = ["S101"]                  # autorise assert

[tool.ruff.lint.per-file-ignores]
"tests/**" = ["S"]
```

```bash
ruff check .                 # signale
ruff check --fix .           # corrige ce qui est sûr
ruff format .                # formate (compatible avec le style black)
ruff rule B006               # explique une règle
```

## mypy : vérifier les types

```python
def port_from_env(value: str | None) -> int:
    return int(value)        # mypy : Argument 1 to "int" has incompatible type "str | None"
```

```toml
[tool.mypy]
python_version = "3.11"
strict = true
warn_unused_configs = true

[[tool.mypy.overrides]]
module = ["tests.*"]
disallow_untyped_defs = false
```

```bash
pip install mypy types-requests     # les stubs de types pour requests
mypy ghreport.py
```

Commence par `mypy` sans `strict` sur un code existant, corrige, puis durcis progressivement. Sur un nouveau projet, pars directement en `strict`.

## Tout automatiser avec pre-commit et la CI

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/pre-commit/pre-commit-hooks
    rev: v5.0.0
    hooks:
      - id: trailing-whitespace
      - id: end-of-file-fixer
      - id: check-yaml
      - id: check-toml
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.8.0
    hooks:
      - id: ruff
        args: [--fix]
      - id: ruff-format
  - repo: https://github.com/pre-commit/mirrors-mypy
    rev: v1.13.0
    hooks:
      - id: mypy
        additional_dependencies: [types-requests]
```

```bash
pre-commit install
pre-commit autoupdate        # dernières versions des hooks
pre-commit run --all-files
```

Les tests restent hors de pre-commit (trop lents pour chaque commit) mais tournent en CI, avec les mêmes contrôles de lint :

```yaml
# extrait d'un job GitHub Actions
- run: pip install -r requirements-dev.txt
- run: ruff check . && ruff format --check .
- run: mypy .
- run: pytest --cov --cov-fail-under=80
```

> [!IMPORTANT]
> L'ordre compte : d'abord les contrôles rapides (format, lint, types), ensuite les tests. Une PR qui échoue en vingt secondes sur un import inutilisé ne monopolise pas un runner pendant dix minutes de tests.

## À retenir

- pytest : `assert` simple, `parametrize` pour les cas limites, fixtures injectées par leur nom.
- `tmp_path`, `monkeypatch`, `capsys`, `caplog` isolent les tests du disque, de l'environnement et des sorties.
- Pas de réseau dans les tests unitaires : injection de dépendance ou interception.
- La couverture montre ce qui n'est jamais exécuté ; un seuil raisonnable vaut mieux que 100 % de façade.
- Ruff (lint, format), mypy (types) et pre-commit en local, les mêmes contrôles plus les tests en CI.
