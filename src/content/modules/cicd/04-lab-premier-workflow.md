---
title: "Lab — Premier workflow : lint et tests de relay sur chaque PR"
description: "Créer ton dépôt relay, écrire un workflow GitHub Actions qui lance ruff et pytest sur push et pull request, afficher un badge et protéger main par la CI."
track: cicd
order: 4
kind: lab
level: fondamental
duration: 60
objectives:
  - "Publier l'application relay dans ton propre dépôt GitHub"
  - "Écrire un workflow qui lance ruff et pytest sur push et pull request"
  - "Afficher l'état de la CI avec un badge dans le README"
  - "Interdire le merge sur main tant que la CI n'est pas verte"
prerequisites:
  - "demarrer/04-lab-poste-de-travail"
  - "cicd/03-github-actions"
environment:
  name: "GitHub (dépôt public) + ton terminal"
  url: "https://github.com/features/actions"
  note: "Les runners hébergés sont gratuits et illimités sur les dépôts publics. Installe la CLI gh pour aller plus vite (facultatif)."
tasks:
  - title: "Créer le dépôt public relay à partir de workspace/relay"
  - title: "Faire passer ruff et pytest en local"
  - title: "Écrire .github/workflows/ci.yml avec les jobs lint et test"
  - title: "Voir le workflow passer au vert dans l'onglet Actions"
  - title: "Ajouter le badge de statut dans le README"
  - title: "Protéger main : PR obligatoire et checks lint + test requis"
  - title: "Prouver la protection avec une PR volontairement cassée"
quiz:
  - q: "Pourquoi lancer « python -m pytest » plutôt que « pytest » ?"
    options: ["C'est plus rapide", "python -m ajoute le dossier courant au sys.path, donc le paquet relay est importable depuis les tests", "pytest seul ne lit pas les tests", "Pour utiliser Python 2"]
    answer: 1
    explain: "Lancé via python -m, le répertoire courant est ajouté au chemin d'import. Avec le binaire pytest seul, l'import du paquet peut échouer selon la structure du projet."
  - q: "Le check « test » n'apparaît pas dans la liste des status checks requis. Pourquoi ?"
    options: ["La protection de branche est payante", "GitHub ne propose que les checks qui ont déjà tourné récemment sur le dépôt", "Il faut renommer le job en status", "Les checks ne marchent qu'avec GitLab"]
    answer: 1
    explain: "La recherche ne propose que les checks vus récemment. Fais tourner le workflow au moins une fois, puis reviens dans la règle."
  - q: "Ton job s'appelle test mais a une matrice python-version 3.11 et 3.12. Quel nom de check faut-il rendre obligatoire ?"
    options: ["test", "test (3.11) et test (3.12)", "ci", "matrix"]
    answer: 1
    explain: "Chaque combinaison de matrice produit un check distinct dont le nom inclut les valeurs. C'est un piège classique qui bloque les merges."
sources:
  - title: "GitHub Actions — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/github/parcours/"
    author: "Stéphane Robert"
  - title: "GitHub Docs — Building and testing Python"
    url: "https://docs.github.com/en/actions/use-cases-and-examples/building-and-testing/building-and-testing-python"
  - title: "GitHub Docs — Adding a workflow status badge"
    url: "https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/monitoring-workflows/adding-a-workflow-status-badge"
  - title: "GitHub Docs — About protected branches"
    url: "https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches"
videos:
  - title: "GitHub Actions pour Python (recherche)"
    url: "https://www.youtube.com/results?search_query=github+actions+python+pytest+tutoriel"
    lang: fr
  - title: "GitHub Actions Python CI (search)"
    url: "https://www.youtube.com/results?search_query=github+actions+python+pytest+ruff"
    lang: en
---

## Contexte

`relay` vit pour l'instant dans le dépôt MechOps. Dans ce lab, tu lui donnes **son propre dépôt** et sa première CI : à chaque push et à chaque pull request, GitHub vérifie le style avec `ruff` et lance les tests avec `pytest`. Ensuite, tu verrouilles `main` pour que plus rien n'y entre sans CI verte. C'est le socle sur lequel les labs suivants ajoutent image, release et déploiement.

Le dépôt `relay` sera réutilisé dans toute la piste. Garde-le public : c'est ce qui rend les minutes Actions gratuites.

## Étape 1 — Créer le dépôt relay

Récupère le code de l'application depuis MechOps et fais-en un dépôt indépendant :

```bash
mkdir -p ~/code && cd ~/code
git clone --depth 1 https://github.com/mechwii/mechops.git /tmp/mechops
cp -r /tmp/mechops/workspace/relay ./relay
cd relay
ls        # tu dois voir relay/, tests/, requirements.txt
git init -b main
git add .
git commit -m "chore: import relay"
```

Crée ensuite le dépôt **public** `relay` sur GitHub (sans README, sans .gitignore) et pousse :

```bash
# Avec la CLI gh :
gh repo create relay --public --source=. --push
# Sans gh : crée le dépôt dans l'interface, puis
git remote add origin git@github.com:<ton-pseudo>/relay.git
git push -u origin main
```

> [!NOTE]
> Si tu as déjà un dépôt `relay` issu de la piste Docker ou Dev, utilise-le tel quel et passe à l'étape 2.

## Étape 2 — Faire passer les vérifications en local

Une CI ne doit jamais être le premier endroit où tu lances tes tests. Crée un environnement virtuel :

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt ruff pytest
echo ".venv/" >> .gitignore
```

Lance les trois vérifications que la CI exécutera :

```bash
ruff check .            # erreurs de code (imports inutilisés, noms non définis...)
ruff format --check .   # le formatage est-il conforme ?
python -m pytest -q     # les tests
```

Si `ruff format --check` signale des fichiers, formate-les puis commite :

```bash
ruff format .
git add -A && git commit -m "style: apply ruff format"
```

Ajoute une configuration minimale pour que local et CI utilisent les mêmes règles. Crée `ruff.toml` à la racine :

```toml
target-version = "py312"
line-length = 100

[lint]
select = ["E", "F", "I", "B", "UP"]   # pycodestyle, pyflakes, imports triés, bugbear, pyupgrade
```

Relance `ruff check .`. Corrige ce qui remonte (`ruff check --fix .` règle automatiquement la plupart des imports), puis commite.

## Étape 3 — Écrire le workflow

Crée `.github/workflows/ci.yml` :

```yaml
name: ci

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  lint:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install ruff
      - name: ruff check
        run: ruff check --output-format=github .
      - name: ruff format
        run: ruff format --check .

  test:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: pip
          cache-dependency-path: requirements.txt
      - run: pip install -r requirements.txt pytest
      - name: pytest
        run: python -m pytest -q --junitxml=junit.xml
      - name: Conserver le rapport de tests
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: junit
          path: junit.xml
          retention-days: 7
```

Ce qu'il faut comprendre :

- `on.push.branches: [main]` + `pull_request` : la CI tourne sur chaque PR et après chaque merge, sans doublon sur les branches de travail.
- `concurrency` annule un run en cours quand tu pousses un nouveau commit sur la même branche.
- `--output-format=github` fait apparaître les erreurs ruff **en annotations** directement sur les lignes de la PR.
- `cache: pip` réutilise les paquets téléchargés entre deux runs, avec une clé basée sur `requirements.txt`.
- `if: always()` conserve le rapport même quand les tests échouent, c'est justement là qu'il sert.

Pousse :

```bash
git add ruff.toml .gitignore .github/workflows/ci.yml
git commit -m "ci: add lint and test workflow"
git push
```

## Étape 4 — Lire le résultat

Ouvre l'onglet **Actions** du dépôt, ou suis le run depuis le terminal :

```bash
gh run list --limit 3
gh run watch            # choisis le run en cours
```

Les deux jobs doivent passer au vert. Clique sur un job pour lire les logs de chaque step, et sur le résumé du run pour télécharger l'artefact `junit`.

## Étape 5 — Le badge de statut

Ajoute en tête de `README.md` (remplace `<ton-pseudo>`) :

```markdown
[![ci](https://github.com/<ton-pseudo>/relay/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/<ton-pseudo>/relay/actions/workflows/ci.yml)
```

Le paramètre `?branch=main` affiche l'état de `main`, et non du dernier run toutes branches confondues. Commite et pousse.

## Étape 6 — Protéger main

Dans le dépôt : **Settings → Branches → Add branch protection rule** (ou **Settings → Rules → Rulesets → New branch ruleset**, l'interface plus récente, qui fait la même chose ici).

- *Branch name pattern* : `main`
- Coche **Require a pull request before merging** (tu peux laisser 0 approbation si tu travailles seul).
- Coche **Require status checks to pass before merging**, puis **Require branches to be up to date before merging**.
- Dans la recherche des checks, ajoute `lint` et `test`.
- Coche **Do not allow bypassing the above settings** (sinon, en tant qu'admin, tu passes outre sans t'en rendre compte).

> [!TIP]
> Si `lint` et `test` n'apparaissent pas dans la recherche, c'est que GitHub ne les a pas encore vus tourner. Lance le workflow (`gh workflow run ci.yml`) et reviens.

## Étape 7 — Prouver que la protection marche

Crée une branche avec une erreur volontaire :

```bash
git switch -c test/ci-rouge
echo "import os" >> relay/__init__.py      # import inutilisé : ruff F401
git commit -am "test: break lint on purpose"
git push -u origin test/ci-rouge
gh pr create --fill
```

Sur la PR : le check `lint` échoue, l'annotation pointe la ligne fautive, et le bouton de merge est bloqué. Corrige, pousse, et observe le passage au vert :

```bash
git revert --no-edit HEAD
git push
```

Une fois la PR verte, ferme-la sans merger (ou merge-la, le revert la rend neutre), puis supprime la branche.

## Vérification

```bash
# 1. Le dernier run de main est un succès
gh run list --branch main --workflow ci.yml --limit 1 --json conclusion -q '.[0].conclusion'
# attendu : success

# 2. Un push direct sur main est refusé
git switch main && git pull
git commit --allow-empty -m "test: direct push"
git push        # attendu : remote rejected / protected branch
git reset --hard origin/main

# 3. Les checks requis sont bien lint et test
gh api repos/<ton-pseudo>/relay/branches/main/protection/required_status_checks -q '.contexts'
# attendu : ["lint","test"]  (si tu as utilisé une règle classique ; avec un ruleset, vérifie dans l'interface)
```

Et le badge du README affiche **passing**.

<details>
<summary>Dépannage : « ModuleNotFoundError: No module named 'relay' » dans pytest</summary>

Lance les tests avec `python -m pytest` depuis la racine du dépôt, pas `pytest` seul. Vérifie aussi que le dossier `relay/` contient un `__init__.py`. Si ton projet a une structure `src/relay`, ajoute dans `pyproject.toml` :

```toml
[tool.pytest.ini_options]
pythonpath = ["src"]
```

</details>

<details>
<summary>Dépannage : le workflow ne se déclenche pas du tout</summary>

1. Le fichier doit être exactement dans `.github/workflows/` (avec le point, au pluriel) et finir par `.yml` ou `.yaml`.
2. Une erreur de YAML empêche tout déclenchement : l'onglet Actions affiche alors le fichier en erreur. Vérifie avec `actionlint` ou `python -c "import yaml,sys; yaml.safe_load(open(sys.argv[1]))" .github/workflows/ci.yml`.
3. Sur un fork, les Actions sont désactivées par défaut : active-les dans l'onglet Actions.

</details>

<details>
<summary>Solution : workflow complet et règle attendue</summary>

Le workflow de l'étape 3 est la solution de référence. Pour aller plus vite, tu peux fusionner `lint` et `test` dans un seul job, mais tu perds le parallélisme et la lisibilité des checks dans la PR. La règle attendue : PR obligatoire sur `main`, checks `lint` et `test` requis, branche à jour exigée, contournement interdit.

</details>

## Pour aller plus loin

- Ajoute `pre-commit` avec le hook `ruff-pre-commit` pour bloquer les erreurs avant même le push.
- Fais tourner les tests sur une matrice Python 3.11, 3.12 et 3.13 (leçon suivante), et ajuste les checks requis en conséquence.
- Ajoute un fichier `CODEOWNERS` qui impose ta revue sur `.github/workflows/`.
