---
title: "Makefile, Taskfile et just : un point d'entrée unique pour tes projets"
description: "Écrire un Makefile propre pour un projet DevOps (cibles phony, variables, cible help auto-documentée, shell strict) puis comparer avec Taskfile et just pour choisir le bon task runner."
track: dev
order: 7
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Expliquer le modèle cible, prérequis, recette de make"
  - "Écrire un Makefile avec cibles phony, variables surchargeables et cible help"
  - "Éviter les pièges classiques : tabulations, un shell par ligne, échappement du dollar"
  - "Comparer Make, Taskfile et just et choisir selon le contexte"
prerequisites:
  - dev/06-tests-qualite
sources:
  - title: "Développer pour les Ops"
    url: "https://www.stephane-robert.info/docs/developper/parcours/"
    author: "Stéphane Robert"
  - title: "GNU make — manuel officiel"
    url: "https://www.gnu.org/software/make/manual/make.html"
  - title: "Task — documentation"
    url: "https://taskfile.dev/"
  - title: "just — manuel"
    url: "https://just.systems/man/en/"
videos:
  - title: "Makefile tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=makefile+tutoriel+fran%C3%A7ais"
    lang: fr
  - title: "Makefile for DevOps projects (search)"
    url: "https://www.youtube.com/results?search_query=makefile+devops+docker+python+project"
    lang: en
quiz:
  - q: "make test répond « make: 'test' is up to date. » alors que tes tests n'ont pas tourné. Pourquoi ?"
    options: ["Les tests sont déjà passés", "Un dossier ou fichier nommé test existe : make le considère comme la cible à jour. Il faut déclarer .PHONY: test", "make met les résultats en cache", "La tabulation est mal placée"]
    answer: 1
    explain: "make raisonne en fichiers. Une cible qui ne produit pas de fichier doit être déclarée .PHONY, sinon un fichier du même nom la court-circuite."
  - q: "Dans une recette, pourquoi cd build puis ls sur deux lignes séparées ne liste-t-il pas build ?"
    options: ["ls est interdit dans make", "Chaque ligne de recette s'exécute dans un nouveau shell : le cd est perdu", "Il faut un point-virgule en fin de ligne", "make ignore cd"]
    answer: 1
    explain: "Une ligne = un shell. Écris cd build && ls sur une seule ligne, ou active .ONESHELL."
  - q: "Comment écrire la variable shell $HOME dans une recette de Makefile ?"
    options: ["$HOME", "$$HOME", "${HOME} uniquement", "\\$HOME"]
    answer: 1
    explain: "make interprète $ en premier. $$ produit un $ littéral transmis au shell. $(HOME) fonctionne aussi, mais c'est alors make qui lit la variable d'environnement."
  - q: "Avec IMAGE ?= relay, que donne make build IMAGE=ghcr.io/moi/relay ?"
    options: ["relay", "ghcr.io/moi/relay", "Une erreur", "relay puis ghcr.io/moi/relay"]
    answer: 1
    explain: "?= ne définit la valeur que si elle n'existe pas déjà. Une variable passée en ligne de commande l'emporte de toute façon sur les affectations du Makefile."
---

## Le problème de départ

Chaque projet a ses commandes : créer le venv, lancer les tests, construire l'image, la pousser, démarrer la stack Compose, appliquer le Terraform. Elles vivent dans la tête des anciens, dans un README périmé ou dans l'historique du shell. Résultat : un nouvel arrivant met une journée à lancer le projet, et la CI exécute des commandes légèrement différentes de celles du poste.

Un **task runner** donne un point d'entrée unique et documenté : `make test`, `make build`, `make up`. Les mêmes cibles servent en local et en CI, ce qui supprime une classe entière de « chez moi ça marche ».

## Le modèle de make

`make` existe depuis 1976 et il est installé presque partout. Son modèle est simple :

```make
cible: prérequis
	recette (commandes shell, indentées par une TABULATION)
```

À l'origine, make sert à **construire des fichiers** : il ne relance une recette que si la cible est plus ancienne qu'un de ses prérequis.

```make
report.html: report.md style.css
	pandoc report.md --css style.css -o report.html
```

`make report.html` ne fait rien si `report.html` est plus récent que ses deux sources. C'est très puissant pour du code compilé ; dans un projet DevOps, on utilise surtout make comme **lanceur de tâches**, ce qui demande quelques précautions.

## Un Makefile pour l'application relay

```make
# Makefile
SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help
MAKEFLAGS += --warn-undefined-variables --no-builtin-rules

# Variables surchargeables : make build IMAGE=ghcr.io/moi/relay VERSION=1.4.0
IMAGE   ?= relay
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
PORT    ?= 8080
VENV    := .venv
PY      := $(VENV)/bin/python

.PHONY: help install lint fmt test run build docker-run clean

help: ## Affiche cette aide
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-14s\033[0m %s\n", $$1, $$2}'

$(VENV)/.installed: requirements.txt requirements-dev.txt
	python3 -m venv $(VENV)
	$(PY) -m pip install -q -r requirements-dev.txt
	touch $@

install: $(VENV)/.installed ## Crée le venv et installe les dépendances

lint: install ## Vérifie le style et les erreurs (ruff)
	$(VENV)/bin/ruff check .
	$(VENV)/bin/ruff format --check .

fmt: install ## Formate le code
	$(VENV)/bin/ruff format .
	$(VENV)/bin/ruff check --fix .

test: install ## Lance les tests avec couverture
	$(VENV)/bin/pytest --cov=relay --cov-report=term-missing

run: install ## Lance relay en local
	PORT=$(PORT) APP_VERSION=$(VERSION) $(PY) -m relay

build: ## Construit l'image Docker
	docker build -t $(IMAGE):$(VERSION) .

docker-run: build ## Lance l'image construite
	docker run --rm -p $(PORT):8080 -e APP_VERSION=$(VERSION) $(IMAGE):$(VERSION)

clean: ## Supprime le venv et les caches
	rm -rf $(VENV) .pytest_cache .ruff_cache .coverage
	find . -type d -name __pycache__ -prune -exec rm -rf {} +
```

```bash
make                 # affiche l'aide, grâce à .DEFAULT_GOAL
make test
make build IMAGE=ghcr.io/moi/relay VERSION=1.4.0
make -n docker-run   # dry-run : affiche les commandes sans les exécuter
```

```text
help           Affiche cette aide
install        Crée le venv et installe les dépendances
lint           Vérifie le style et les erreurs (ruff)
...
```

Ce que fait chaque élément :

- **`.PHONY`** déclare les cibles qui ne produisent pas de fichier. Sans cela, un dossier `test/` ou un fichier `build` court-circuiterait la cible ;
- **`$(VENV)/.installed`** est une vraie cible fichier : le venv n'est recréé que si `requirements*.txt` change. C'est l'usage intelligent du modèle de make ;
- **`$@`** désigne la cible courante (ici `.venv/.installed`), `$<` le premier prérequis, `$^` tous les prérequis ;
- **`SHELL` et `.SHELLFLAGS`** donnent un bash strict : une commande qui échoue dans un pipe arrête la recette ;
- **la cible `help`** lit les commentaires `## ...` du Makefile : la documentation ne peut plus diverger du code.

## Les variables

| Affectation | Évaluation | Usage |
|---|---|---|
| `VAR = valeur` | Paresseuse, à chaque utilisation | Valeurs qui dépendent d'autres variables définies plus tard |
| `VAR := valeur` | Immédiate, une seule fois | Cas général, prévisible, plus rapide pour `$(shell ...)` |
| `VAR ?= valeur` | Seulement si `VAR` n'est pas déjà définie | Valeurs par défaut surchargeables |
| `VAR += valeur` | Ajout | Construire une liste d'options |

Une variable passée en ligne de commande (`make build VERSION=1.4.0`) l'emporte sur les affectations du Makefile. Une variable d'environnement est visible comme variable make, mais une affectation `=` ou `:=` du Makefile la remplace, contrairement à `?=`.

## Les pièges classiques

> [!WARNING]
> Les recettes doivent être indentées par une **tabulation**, pas par des espaces. L'erreur `Makefile:12: *** missing separator.  Stop.` vient presque toujours de là. Configure ton éditeur (VS Code le fait automatiquement pour les fichiers `Makefile`).

**Un shell par ligne.** Chaque ligne de recette tourne dans un nouveau shell :

```make
bad:
	cd terraform
	terraform plan          # s'exécute dans le dossier de départ !

good:
	cd terraform && terraform plan
```

Pour un bloc plus long, `.ONESHELL:` en tête de Makefile exécute toute la recette dans un seul shell. Ou mieux : déplace la logique dans un script versionné (`scripts/deploy.sh`) que la cible appelle.

**Le dollar.** make interprète `$` avant le shell. `$$` produit un `$` pour le shell :

```make
show:
	@echo "make : $(PORT), shell : $$HOME, pid : $$$$"
	@for f in *.py; do echo "$$f"; done
```

**L'écho des commandes.** make affiche chaque commande avant de l'exécuter. Le préfixe `@` la masque (utile pour `echo`), le préfixe `-` ignore l'échec d'une ligne (à utiliser avec parcimonie).

> [!NOTE]
> macOS fournit une version ancienne de GNU make (3.81). Le Makefile ci-dessus y fonctionne, mais certaines fonctionnalités récentes demandent `brew install make`, qui installe `gmake`.

## Taskfile : la même idée en YAML

Task (`go-task`) est un binaire Go unique qui lit un `Taskfile.yml`. Pas de tabulations obligatoires, des variables et des dépendances explicites, et une gestion du « à jour » par empreinte de fichiers :

```yaml
# Taskfile.yml
version: "3"

vars:
  IMAGE: '{{.IMAGE | default "relay"}}'
  VERSION:
    sh: git describe --tags --always --dirty 2>/dev/null || echo dev

tasks:
  default:
    cmds:
      - task --list

  install:
    desc: Crée le venv et installe les dépendances
    cmds:
      - python3 -m venv .venv
      - .venv/bin/pip install -q -r requirements-dev.txt
    sources:
      - requirements*.txt
    generates:
      - .venv/bin/python

  test:
    desc: Lance les tests
    deps: [install]
    cmds:
      - .venv/bin/pytest -q

  build:
    desc: Construit l'image
    cmds:
      - docker build -t {{.IMAGE}}:{{.VERSION}} .
```

```bash
task --list
task test
task build IMAGE=ghcr.io/moi/relay
```

## just : un lanceur de commandes, sans plus

`just` (binaire Rust) assume d'être un **lanceur de commandes** et rien d'autre : pas de notion de fichier à jour, donc pas besoin de `.PHONY`. La syntaxe ressemble à make, avec des arguments de recette et le chargement de `.env` :

```make
# justfile
set dotenv-load
image := env_var_or_default("IMAGE", "relay")

# Liste les recettes
default:
    @just --list

# Lance les tests
test *args:
    .venv/bin/pytest {{args}}

# Construit l'image avec une version donnée
build version="dev":
    docker build -t {{image}}:{{version}} .
```

```bash
just test -k healthz
just build 1.4.0
```

## Choisir

| Critère | make | Task | just |
|---|---|---|---|
| Disponibilité | Préinstallé presque partout | Binaire à installer | Binaire à installer |
| Syntaxe | Spécifique, tabulations, `$$` | YAML | Proche de make, plus simple |
| Reconstruction incrémentale | Oui, par date de fichier | Oui, par empreinte (`sources`) | Non |
| Arguments de tâche | Variables `VAR=...` | Variables `VAR=...` | Paramètres de recette |
| Multiplateforme (Windows natif) | Difficile | Bon | Bon |

En pratique : **make** quand tu veux zéro dépendance et que l'équipe le connaît (cas le plus courant dans les dépôts d'infrastructure), **Task** pour des workflows plus riches en YAML, **just** pour un simple catalogue de commandes lisible. Dans tous les cas, la CI appelle **les mêmes cibles** que les développeurs.

> [!TIP]
> Garde les recettes courtes. Dès qu'une cible dépasse cinq ou six lignes de shell, déplace la logique dans un script testé et versionné : le task runner reste une table des matières, pas un programme.

## À retenir

- Un task runner donne un point d'entrée unique, identique en local et en CI.
- make : `cible: prérequis` + recette indentée par tabulation, `.PHONY` pour les tâches, `?=` pour les valeurs surchargeables.
- Une ligne de recette = un shell ; `$$` pour le shell ; une cible `help` auto-documentée avec `##`.
- Task (YAML) et just (lanceur pur) sont des alternatives modernes et multiplateformes.
- Les recettes longues deviennent des scripts versionnés.
