---
title: "Anatomie d'un pipeline : déclencheurs, jobs, runners, artefacts"
description: "Le vocabulaire commun à tous les outils CI : déclencheurs, stages, jobs, steps, runners, artefacts et cache, environnements, fail fast et idempotence."
track: cicd
order: 2
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Décomposer un pipeline en déclencheurs, stages, jobs et steps"
  - "Expliquer le rôle d'un runner et l'isolation entre jobs"
  - "Distinguer un artefact d'un cache et choisir le bon"
  - "Concevoir un pipeline fail fast et idempotent"
prerequisites:
  - "cicd/01-ci-cd-cd"
sources:
  - title: "Qu'est-ce qu'un pipeline CI/CD ?"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/definition/"
    author: "Stéphane Robert"
  - title: "Les artefacts dans un pipeline"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/fondamentaux/artefacts/"
    author: "Stéphane Robert"
  - title: "GitHub Docs — Understanding GitHub Actions"
    url: "https://docs.github.com/en/actions/about-github-actions/understanding-github-actions"
  - title: "GitLab Docs — CI/CD pipelines"
    url: "https://docs.gitlab.com/ci/pipelines/"
videos:
  - title: "Pipeline CI/CD : les concepts (recherche)"
    url: "https://www.youtube.com/results?search_query=pipeline+ci+cd+concepts+runner+artefact"
    lang: fr
  - title: "CI/CD pipeline concepts (search)"
    url: "https://www.youtube.com/results?search_query=ci+cd+pipeline+stages+jobs+runners+explained"
    lang: en
quiz:
  - q: "Un job de test a besoin du dossier dist/ produit par le job de build. Que faut-il utiliser ?"
    options: ["Un cache, car c'est plus rapide", "Un artefact : une sortie du pipeline transmise de façon garantie au job suivant", "Une variable d'environnement", "Rien, les jobs partagent le même disque"]
    answer: 1
    explain: "Les jobs tournent sur des machines isolées. Un artefact est garanti présent pour les jobs suivants. Un cache est une optimisation best effort qui peut manquer à tout moment."
  - q: "Quelle clé de cache est la plus pertinente pour les dépendances pip ?"
    options: ["La date du jour", "Le SHA du commit", "L'OS plus un hash du fichier requirements.txt", "Le nom de la branche seul"]
    answer: 2
    explain: "Le cache doit changer quand les dépendances changent, et seulement à ce moment. Un hash du fichier de dépendances (plus l'OS et la version de Python) remplit exactement ce rôle."
  - q: "Ton job de déploiement fait « kubectl create deployment relay ». Il échoue à la deuxième exécution. Quel principe est violé ?"
    options: ["Le fail fast", "L'idempotence", "Le pipeline as code", "Le cache"]
    answer: 1
    explain: "create échoue si la ressource existe. Un pipeline doit pouvoir être rejoué sans effet de bord : on préfère des opérations déclaratives comme kubectl apply."
  - q: "Pourquoi placer le lint avant le build d'image ?"
    options: ["Parce que le lint a besoin de l'image", "Pour échouer en quelques secondes au lieu de plusieurs minutes quand l'erreur est triviale", "Par convention, sans raison technique", "Pour réduire la taille de l'image"]
    answer: 1
    explain: "C'est le fail fast : les vérifications rapides et bon marché passent d'abord pour donner un feedback immédiat et économiser des minutes de runner."
---

## Le problème de départ

GitHub Actions, GitLab CI, Jenkins, Forgejo Actions, CircleCI : la syntaxe change d'un outil à l'autre, mais les concepts sont les mêmes partout. Si tu maîtrises le modèle mental, tu passes d'un outil à l'autre en une après-midi. Si tu ne connais que la syntaxe, chaque nouvel outil est un nouveau départ. Cette leçon pose ce modèle.

## La hiérarchie : pipeline, stage, job, step

```text
déclencheur (push, PR, tag, cron, manuel)
   └── pipeline / workflow
         ├── stage « test »      ── job lint    ── step: checkout, step: ruff
         │                       └─ job unit    ── step: checkout, step: pytest
         ├── stage « build »     ── job image   ── step: buildx build
         └── stage « deploy »    ── job staging ── step: kubectl apply
```

| Concept | Définition | GitHub Actions | GitLab CI |
|---|---|---|---|
| Pipeline | Une exécution complète déclenchée par un événement | *workflow run* | *pipeline* |
| Stage | Groupe logique de jobs, souvent séquentiel | implicite via `needs` | `stages:` |
| Job | Unité exécutée sur **un** runner, dans un environnement propre | `jobs.<id>` | chaque clé de premier niveau |
| Step | Commande ou action exécutée dans le job, dans l'ordre | `steps:` | lignes de `script:` |

Deux règles structurent tout le reste :

- **Les steps d'un même job partagent la machine** : un fichier écrit à la step 2 est lisible à la step 3.
- **Les jobs ne partagent rien** : chacun démarre sur un runner vierge (machine virtuelle ou conteneur neuf). Pour passer des fichiers d'un job à l'autre, il faut un mécanisme explicite.

Par défaut, les jobs d'un même niveau tournent **en parallèle**. On crée de l'ordre avec des dépendances (`needs`) : on obtient alors un graphe orienté acyclique (DAG), pas forcément une suite linéaire de stages.

## Les déclencheurs

Un pipeline démarre sur un événement :

| Déclencheur | Usage typique |
|---|---|
| Push sur une branche | CI sur `main` et sur les branches de travail |
| Pull / merge request | Valider avant merge (c'est là que la CI rend le plus de services) |
| Tag (`v1.4.0`) | Publier une release |
| Planifié (cron) | Scan de vulnérabilités nocturne, nettoyage |
| Manuel | Déploiement en production, tâche ponctuelle |
| Appel d'API / webhook | Pipeline déclenché par un autre système |

Filtre tes déclencheurs : inutile de lancer toute la CI quand seul `README.md` change. Les deux outils proposent des filtres par chemin (`paths` côté GitHub, `rules: changes` côté GitLab).

## Les runners

Un **runner** est la machine qui exécute les jobs. Il interroge le serveur CI, récupère un job, l'exécute et renvoie logs et statut.

| Type | Avantages | Limites |
|---|---|---|
| Hébergé par la plateforme (`ubuntu-latest`, runners partagés GitLab.com) | Zéro maintenance, machine neuve à chaque job, gratuit dans certaines limites | Quotas de minutes, pas d'accès à ton réseau privé |
| Auto-hébergé (*self-hosted*) | Accès au réseau interne, matériel spécifique (GPU, ARM), pas de quota | À maintenir, à sécuriser, risque de persistance entre jobs |

Un runner peut exécuter les jobs directement sur l'hôte (*shell executor*), dans un conteneur Docker, ou dans un pod Kubernetes. On y reviendra en détail dans le lab GitLab et dans la leçon sécurité.

> [!NOTE]
> Sur GitHub, les runners hébergés sont gratuits et sans limite de minutes pour les **dépôts publics**. C'est ce qui rend tous les labs de cette piste gratuits.

## Artefacts et cache : deux mécanismes différents

C'est la confusion la plus fréquente chez les débutants.

| | Artefact | Cache |
|---|---|---|
| Rôle | **Résultat** du pipeline à conserver ou transmettre | **Accélérer** les exécutions suivantes |
| Exemples | Rapport de tests JUnit, binaire, paquet wheel, SBOM | `~/.cache/pip`, `node_modules`, couches Docker |
| Garantie | Présent pour les jobs suivants du même pipeline | Best effort : peut être absent, expiré ou évincé |
| Durée | Fixée (jours, semaines), téléchargeable depuis l'interface | Variable, purgé selon l'espace |
| Clé | Liée au pipeline | Calculée, typiquement un hash du fichier de dépendances |

Règle simple : **si le job échoue quand la donnée manque, c'est un artefact**. Si le job est juste plus lent, c'est un cache.

Une bonne clé de cache change exactement quand le contenu doit changer :

```yaml
# GitHub Actions, avec actions/cache@v4
- uses: actions/cache@v4
  with:
    path: ~/.cache/pip
    key: pip-${{ runner.os }}-py3.12-${{ hashFiles('requirements*.txt') }}
    restore-keys: |
      pip-${{ runner.os }}-py3.12-
```

```yaml
# GitLab CI
cache:
  key:
    files: [requirements.txt]
  paths: [.cache/pip]
```

> [!WARNING]
> L'image Docker que tu publies n'est ni un artefact de pipeline ni un cache : c'est un **livrable**, poussé dans un registre (GHCR, GitLab Container Registry) avec un tag immuable. Les artefacts de pipeline expirent, le registre conserve.

## Variables, secrets et environnements

Un job reçoit sa configuration par variables d'environnement. On en distingue trois sortes :

- **Variables prédéfinies** fournies par la plateforme : SHA du commit, branche, numéro de pipeline (`GITHUB_SHA`, `CI_COMMIT_SHA`...).
- **Variables de configuration** non sensibles : région, nom d'image.
- **Secrets** : jetons, mots de passe. Stockés chiffrés par la plateforme, masqués dans les logs, jamais écrits dans le dépôt.

Un **environnement** (`staging`, `production`) regroupe une cible de déploiement, ses secrets propres et ses règles : approbation obligatoire, branches autorisées, délai d'attente. La plateforme garde l'historique de ce qui a été déployé, où et quand, ce qui sert directement à calculer les métriques DORA.

## Fail fast

Organise le pipeline pour échouer **tôt et pour pas cher** :

```text
 10 s       1 min        3 min         5 min          8 min
 lint ──▶ tests unit ──▶ build image ──▶ scan image ──▶ deploy staging
   ✗ arrêt immédiat : pas de minutes gaspillées, feedback en 10 secondes
```

- Le lint et le formatage d'abord, puis les tests unitaires, puis ce qui est lent (build, intégration, end-to-end).
- Annule les exécutions devenues obsolètes : si tu pousses deux commits d'affilée sur une PR, le premier pipeline ne sert plus à rien.
- Dans une matrice (plusieurs versions de Python, par exemple), l'arrêt de toute la matrice au premier échec est souvent le comportement par défaut. Désactive-le quand tu veux voir tous les échecs d'un coup.

## Idempotence et reproductibilité

Un job doit pouvoir être **rejoué** sans dommage et donner le même résultat :

| Non idempotent | Idempotent |
|---|---|
| `kubectl create -f deploy.yaml` | `kubectl apply -f deploy.yaml` |
| `mkdir build` | `mkdir -p build` |
| Image taguée `latest` uniquement | Image taguée par SHA du commit (`sha-3f9c2a1`) |
| `pip install flask` | `pip install -r requirements.txt` avec versions figées |
| `FROM python` | `FROM python:3.12-slim` (voire épinglé par digest) |

La reproductibilité vient de trois choses : versions figées (dépendances, images de base, actions), entrées explicites (pas de dépendance à l'état du runner), et artefacts identifiés de façon unique. Un tag `latest` déployé en production ne te dit pas *ce qui* tourne. Un tag `sha-3f9c2a1` te renvoie au commit exact.

## Lire un pipeline en échec

Quand ça casse, procède toujours dans le même ordre :

1. Quel **job** a échoué, et à quelle **step** ?
2. Lis les 30 dernières lignes du log, puis remonte à la première erreur (pas la dernière).
3. Reproduis en local avec les mêmes commandes, la même version d'outil, dans la même image si possible.
4. Si c'est intermittent, soupçonne un test instable, un réseau externe ou une dépendance non figée.

## À retenir

- Pipeline → jobs (isolés, sur un runner) → steps (partagent la machine du job) ; les `needs` dessinent un DAG.
- Un artefact est une sortie garantie à transmettre ; un cache est une accélération qui peut manquer.
- Les runners hébergés sont jetables et sans maintenance ; les runners auto-hébergés donnent accès au réseau interne mais exigent sécurité et entretien.
- Fail fast : le rapide et le bon marché d'abord, et annuler les exécutions obsolètes.
- Idempotence et reproductibilité : versions figées, opérations déclaratives, artefacts identifiés par SHA ou version.
