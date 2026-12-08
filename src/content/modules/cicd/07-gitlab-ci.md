---
title: "GitLab CI/CD : stages, rules, DAG et réutilisation"
description: "Écrire un .gitlab-ci.yml solide : stages, rules, needs en DAG, include et extends, artefacts et cache, services, et choix entre runners partagés et auto-hébergés."
track: cicd
order: 7
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Structurer un .gitlab-ci.yml en stages et jobs pilotés par rules"
  - "Accélérer un pipeline avec needs (DAG), cache et artefacts"
  - "Factoriser la configuration avec include, extends et !reference"
  - "Choisir entre runners partagés et auto-hébergés"
prerequisites:
  - "cicd/02-anatomie-pipeline"
sources:
  - title: "GitLab CI/CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/gitlab/parcours/"
    author: "Stéphane Robert"
  - title: "GitLab Docs — CI/CD YAML syntax reference"
    url: "https://docs.gitlab.com/ci/yaml/"
  - title: "GitLab Docs — Specify when jobs run with rules"
    url: "https://docs.gitlab.com/ci/jobs/job_rules/"
  - title: "GitLab Docs — Predefined CI/CD variables"
    url: "https://docs.gitlab.com/ci/variables/predefined_variables/"
videos:
  - title: "GitLab CI tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+gitlab+ci"
    channel: "Xavki"
    lang: fr
  - title: "GitLab CI/CD full course (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+gitlab+ci+cd"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Que change « needs: [unit] » sur un job du stage build ?"
    options: ["Rien, les stages imposent déjà l'ordre", "Le job démarre dès que unit est terminé, sans attendre la fin des autres jobs du stage test", "Le job ne s'exécute qu'en cas d'échec de unit", "Il télécharge le cache de unit"]
    answer: 1
    explain: "needs transforme le pipeline en DAG : le job ne dépend plus du stage précédent entier mais seulement des jobs listés. Il ne télécharge aussi que leurs artefacts."
  - q: "Pourquoi ajouter un bloc workflow: rules en tête de fichier ?"
    options: ["Pour définir l'image Docker", "Pour décider si un pipeline est créé du tout, et éviter par exemple deux pipelines (branche et merge request) pour le même push", "Pour définir les stages", "C'est obligatoire"]
    answer: 1
    explain: "Sans workflow:rules, un push sur une branche ayant une MR ouverte peut créer un pipeline de branche et un pipeline de MR. Les rules de workflow choisissent lequel garder."
  - q: "Quelle est la différence entre extends et include ?"
    options: ["Aucune", "include importe des fichiers YAML dans la configuration ; extends fait hériter un job des clés d'un autre job (souvent caché, préfixé par un point)", "extends sert aux images, include aux scripts", "include ne fonctionne qu'en version payante"]
    answer: 1
    explain: "include agit au niveau des fichiers (local, project, remote, template, component). extends agit au niveau des jobs, avec une fusion profonde des clés."
  - q: "Un job de test a besoin d'un PostgreSQL. Quelle clé utiliser ?"
    options: ["image: postgres:16", "services: avec postgres:16, joignable par son alias", "needs: postgres", "cache: postgres"]
    answer: 1
    explain: "services démarre des conteneurs annexes reliés au conteneur du job. L'image du job reste python ; PostgreSQL est joignable par son nom d'hôte (alias)."
---

## Le problème de départ

Beaucoup d'entreprises françaises et suisses hébergent leur code sur un GitLab auto-hébergé, souvent pour des raisons de souveraineté. Tu dois donc savoir lire et écrire un `.gitlab-ci.yml` aussi bien qu'un workflow GitHub. Les concepts sont ceux de la leçon sur l'anatomie d'un pipeline ; la syntaxe et quelques mécanismes diffèrent.

## Un fichier, des stages, des jobs

Tout tient dans un fichier `.gitlab-ci.yml` à la racine. Toute clé de premier niveau qui n'est pas un mot réservé (`stages`, `default`, `variables`, `workflow`, `include`...) est un **job**.

```yaml
stages: [lint, test, build]

default:
  image: python:3.12-slim
  interruptible: true          # annulable si un commit plus récent arrive

variables:
  PIP_CACHE_DIR: "$CI_PROJECT_DIR/.cache/pip"

ruff:
  stage: lint
  script:
    - pip install ruff
    - ruff check .
    - ruff format --check .

pytest:
  stage: test
  cache:
    key:
      files: [requirements.txt]
    paths: [.cache/pip]
  script:
    - pip install -r requirements.txt pytest
    - python -m pytest -q --junitxml=junit.xml
  artifacts:
    when: always
    reports:
      junit: junit.xml
    expire_in: 1 week
```

Les jobs d'un même stage tournent en parallèle ; un stage ne démarre que si le précédent a réussi. Chaque job s'exécute dans un conteneur créé à partir de `image`, le dépôt déjà cloné dans `$CI_PROJECT_DIR`.

| GitHub Actions | GitLab CI |
|---|---|
| `on:` | `workflow: rules` + `rules` par job |
| `runs-on:` | `tags:` (sélection de runner) + `image:` |
| `steps: - run:` | `script:` (plus `before_script`, `after_script`) |
| `needs:` | `needs:` |
| `actions/upload-artifact` | `artifacts:` |
| `secrets.X`, `vars.X` | Variables CI/CD (*Settings → CI/CD → Variables*), protégées et masquées |
| `environment:` | `environment:` |

## Variables prédéfinies

Les plus utiles, à connaître par cœur :

| Variable | Contenu |
|---|---|
| `CI_COMMIT_SHA`, `CI_COMMIT_SHORT_SHA` | SHA complet et court |
| `CI_COMMIT_BRANCH` | Branche (absente dans un pipeline de tag ou de MR) |
| `CI_COMMIT_TAG` | Tag (seulement dans un pipeline de tag) |
| `CI_DEFAULT_BRANCH` | Branche par défaut du projet |
| `CI_PIPELINE_SOURCE` | `push`, `merge_request_event`, `schedule`, `web`, `api`... |
| `CI_REGISTRY`, `CI_REGISTRY_IMAGE` | Registre du projet et chemin d'image |
| `CI_REGISTRY_USER`, `CI_REGISTRY_PASSWORD` | Identifiants éphémères du job pour le registre |
| `CI_JOB_TOKEN` | Jeton du job pour l'API et les autres projets autorisés |

## rules : quand un job s'exécute

`rules` remplace les anciens `only`/`except`. Les règles sont évaluées **dans l'ordre**, la première qui correspond gagne ; si aucune ne correspond, le job n'est pas créé.

```yaml
deploy-staging:
  stage: deploy
  script: ./deploy.sh staging
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      changes: [relay/**/*, Dockerfile]
    - when: never

deploy-prod:
  stage: deploy
  script: ./deploy.sh production
  environment: production
  rules:
    - if: $CI_COMMIT_TAG =~ /^v\d+\.\d+\.\d+$/
      when: manual            # bouton à cliquer dans l'interface
```

Le bloc `workflow` décide si le pipeline lui-même est créé. Ce modèle, recommandé par la documentation, évite les pipelines en double :

```yaml
workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS
      when: never                 # une MR est ouverte : on laisse le pipeline de MR
    - if: $CI_COMMIT_BRANCH
    - if: $CI_COMMIT_TAG
```

## needs : du pipeline en stages au DAG

Par défaut, `build` attend la fin de **tout** le stage `test`. Avec `needs`, un job démarre dès que ses dépendances directes sont terminées :

```yaml
build-image:
  stage: build
  needs: [pytest]          # n'attend pas les autres jobs de test
  # ...

docs:
  stage: build
  needs: []                # démarre immédiatement, dès la création du pipeline
  script: mkdocs build
```

`needs` limite aussi les artefacts téléchargés à ceux des jobs listés (`needs: [{job: pytest, artifacts: false}]` pour n'en télécharger aucun). L'onglet *Pipeline → Job dependencies* affiche le graphe.

## Artefacts et cache

- `artifacts:paths` conserve des fichiers et les transmet aux jobs suivants ; `expire_in` règle la durée ; `when: always` les garde même en échec.
- `artifacts:reports` alimente l'interface : `junit` (tests dans la MR), `coverage_report`, `codequality`, `sast`, `dotenv` (passer des variables à un job suivant).
- `cache` accélère : la clé `files: [requirements.txt]` change quand les dépendances changent. Le cache est **local au runner** par défaut (ou stocké dans un objet S3 si le runner est configuré ainsi) : deux runners différents ne le partagent pas.

```yaml
version:
  stage: .pre                     # stage implicite qui tourne avant tous les autres
  script:
    - echo "APP_VERSION=$(cat version.txt)" >> build.env
  artifacts:
    reports:
      dotenv: build.env           # APP_VERSION devient une variable des jobs suivants
```

## Services

Un service est un conteneur annexe lancé à côté du job, par exemple une base pour les tests d'intégration :

```yaml
integration:
  stage: test
  services:
    - name: postgres:16
      alias: db
  variables:
    POSTGRES_DB: relay
    POSTGRES_USER: relay
    POSTGRES_PASSWORD: relay-test       # valeur de test, jamais un vrai mot de passe
    DATABASE_URL: "postgresql://relay:relay-test@db:5432/relay"
  script:
    - pip install -r requirements.txt pytest
    - python -m pytest -q
```

Le même mécanisme lance `docker:dind` pour construire des images, comme tu le verras dans le lab.

## include, extends et !reference

Pour éviter de copier-coller :

```yaml
include:
  - local: ci/python.yml                       # fichier du même dépôt
  - project: mon-groupe/ci-templates           # autre projet
    ref: v1.2.0
    file: /templates/docker.yml
  - template: Jobs/SAST.gitlab-ci.yml          # modèle fourni par GitLab
  - component: $CI_SERVER_FQDN/mon-groupe/composants/python-lint@1.0.0
    inputs:
      python_version: "3.12"

.python-base:                                   # job caché (préfixe point), jamais exécuté seul
  image: python:3.12-slim
  before_script:
    - pip install -r requirements.txt

pytest:
  extends: .python-base
  script:
    - python -m pytest -q

lint:
  extends: .python-base
  before_script:
    - !reference [.python-base, before_script]   # réutiliser un morceau précis
    - pip install ruff
  script:
    - ruff check .
```

Les **CI/CD components**, publiés dans le *CI/CD Catalog*, sont l'évolution moderne des templates : versionnés, avec des `inputs` typés. Épingle toujours un `include: project` ou un composant sur un tag ou un SHA, jamais sur une branche.

## Runners partagés et auto-hébergés

Sur GitLab.com, les **runners d'instance** (hébergés par GitLab) sont disponibles dans la limite des minutes de calcul de ton offre ; l'offre gratuite inclut un quota mensuel, et GitLab peut demander de valider ton compte avant de les utiliser. Sur un GitLab auto-hébergé, c'est ton équipe qui fournit les runners.

Un runner auto-hébergé s'installe (binaire, conteneur ou chart Helm), puis s'enregistre avec un jeton d'authentification (`glrt-...`) créé dans l'interface. Son **executor** définit comment il exécute les jobs :

| Executor | Comportement | Usage |
|---|---|---|
| `docker` | Un conteneur neuf par job | Le plus courant |
| `kubernetes` | Un pod par job dans un cluster | Plateformes à grande échelle, autoscaling |
| `shell` | Directement sur l'hôte | Cas particuliers, à éviter (pas d'isolation) |
| `docker-autoscaler`, `instance` | VMs créées à la demande | Isolation forte, autoscaling cloud |

Les jobs choisissent un runner par ses **tags** (`tags: [docker, arm64]`). Côté sécurité : un runner `privileged` (nécessaire pour `docker:dind`) donne un accès root à l'hôte ; ne le partage pas entre projets de confiance différente, et préfère des runners éphémères.

> [!TIP]
> Le *Pipeline editor* de GitLab (*Build → Pipeline editor*) valide la syntaxe, affiche la configuration fusionnée après `include` et `extends`, et dessine le graphe. Utilise-le avant chaque commit sur le fichier.

## À retenir

- `.gitlab-ci.yml` : stages séquentiels, jobs parallèles dans un stage, un conteneur `image` par job.
- `workflow: rules` décide si un pipeline existe ; `rules` par job décide si le job existe, première règle gagnante.
- `needs` transforme les stages en DAG et réduit les artefacts téléchargés.
- `include`, `extends`, `!reference` et les composants factorisent la configuration ; épingle toujours une version.
- Runner : executor `docker` ou `kubernetes` par défaut ; un runner privilégié est un risque à isoler.
