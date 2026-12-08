---
title: "GitHub Actions avancé : matrices, réutilisation, environnements et OIDC"
description: "Industrialiser ses workflows : matrices, cache, concurrency, workflows réutilisables, actions composites, environnements à approbation, secrets, vars et OIDC vers le cloud."
track: cicd
order: 5
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Paralléliser des tests avec une matrice et maîtriser le cache"
  - "Factoriser des pipelines avec workflows réutilisables et actions composites"
  - "Protéger un déploiement avec un environnement et une approbation"
  - "Remplacer les clés cloud longue durée par une fédération OIDC"
prerequisites:
  - "cicd/04-lab-premier-workflow"
sources:
  - title: "GitHub Actions — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/github/parcours/"
    author: "Stéphane Robert"
  - title: "GitHub Docs — Reusing workflows"
    url: "https://docs.github.com/en/actions/sharing-automations/reusing-workflows"
  - title: "GitHub Docs — Managing environments for deployment"
    url: "https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-deployments/managing-environments-for-deployment"
  - title: "GitHub Docs — About security hardening with OpenID Connect"
    url: "https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect"
videos:
  - title: "GitHub Actions matrix et reusable workflows (recherche)"
    url: "https://www.youtube.com/results?search_query=github+actions+reusable+workflows+matrix"
    lang: en
  - title: "GitHub Actions OIDC AWS (recherche)"
    url: "https://www.youtube.com/results?search_query=github+actions+oidc+aws+without+access+keys"
    lang: en
quiz:
  - q: "Quelle différence fondamentale entre un workflow réutilisable et une action composite ?"
    options: ["Aucune", "Le workflow réutilisable s'appelle au niveau d'un job et peut contenir plusieurs jobs et runners ; l'action composite s'appelle comme une step dans un job existant", "L'action composite ne peut pas lancer de commandes shell", "Le workflow réutilisable ne peut pas recevoir de secrets"]
    answer: 1
    explain: "Un workflow réutilisable (on: workflow_call) se place à la place d'un job avec uses:. Une action composite (runs: using: composite) est une suite de steps empaquetée, appelée dans les steps d'un job."
  - q: "Que permet la permission id-token: write ?"
    options: ["Écrire dans le dépôt", "Demander à GitHub un jeton OIDC signé que le cloud échange contre des identifiants temporaires", "Lire les secrets de l'organisation", "Créer des tokens personnels"]
    answer: 1
    explain: "Le job obtient un JWT signé par GitHub, décrivant le dépôt, la branche et l'environnement. Le fournisseur cloud vérifie ces claims et délivre des identifiants de courte durée."
  - q: "Avec « concurrency: group: deploy-prod, cancel-in-progress: false », que se passe-t-il si deux déploiements arrivent ?"
    options: ["Les deux tournent en parallèle", "Le second attend la fin du premier ; un éventuel troisième en attente remplace le second", "Le premier est annulé", "Le workflow échoue"]
    answer: 1
    explain: "Un seul run actif et un seul en attente par groupe. Pour un déploiement, on évite cancel-in-progress pour ne pas interrompre un déploiement en cours."
  - q: "Dans une trust policy AWS, pourquoi restreindre le claim sub ?"
    options: ["Pour accélérer l'authentification", "Sinon n'importe quel dépôt GitHub pourrait assumer le rôle", "C'est facultatif et sans effet", "Pour activer le cache"]
    answer: 1
    explain: "Sans condition sur sub (repo:proprio/dépôt:ref:refs/heads/main ou :environment:prod), tout workflow GitHub pouvant présenter un jeton signé serait accepté."
---

## Le problème de départ

Ton premier workflow fonctionne. Puis arrivent les vraies questions : tester sur trois versions de Python sans copier trois jobs, éviter que dix dépôts aient dix copies divergentes du même pipeline, exiger qu'un humain valide la mise en production, et surtout arrêter de stocker une clé AWS valable pour toujours dans les secrets. Cette leçon couvre ces mécanismes, dans l'ordre où tu en auras besoin.

## Matrices

Une matrice génère un job par combinaison de valeurs :

```yaml
jobs:
  test:
    runs-on: ${{ matrix.os }}
    strategy:
      fail-fast: false          # voir tous les échecs, pas seulement le premier
      max-parallel: 4
      matrix:
        os: [ubuntu-latest]
        python: ["3.11", "3.12", "3.13"]
        include:
          - os: macos-latest    # une combinaison en plus
            python: "3.12"
        exclude:
          - python: "3.11"
            os: macos-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: ${{ matrix.python }}
          cache: pip
      - run: pip install -r requirements.txt pytest && python -m pytest -q
```

`fail-fast` vaut `true` par défaut : le premier échec annule les autres combinaisons. Pratique pour économiser, gênant pour diagnostiquer. Chaque combinaison donne un check distinct, `test (ubuntu-latest, 3.12)` : pense à ta protection de branche. Une astuce courante consiste à ajouter un job final `tests-ok` avec `needs: test` et à rendre **ce seul job** obligatoire.

## Cache

Deux niveaux :

- Les actions `setup-*` (`setup-python`, `setup-node`, `setup-go`) ont un paramètre `cache:` qui gère tout, clé comprise.
- `actions/cache@v4` pour le reste, avec une clé exacte et des `restore-keys` de repli.

```yaml
- uses: actions/cache@v4
  with:
    path: .pytest_cache
    key: pytest-${{ runner.os }}-${{ github.sha }}
    restore-keys: pytest-${{ runner.os }}-
```

Le cache est limité en taille par dépôt (10 Go par défaut), les entrées non utilisées depuis 7 jours sont supprimées, et un cache créé sur une branche n'est visible que par cette branche et ses enfants : une PR peut lire le cache de `main`, l'inverse est faux. Pour les images Docker, on utilise le cache BuildKit `type=gha`, vu dans le lab suivant.

## Concurrency

```yaml
# CI : on annule le run obsolète
concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

```yaml
# Déploiement : on sérialise, sans jamais couper un déploiement en cours
jobs:
  deploy:
    concurrency:
      group: deploy-production
      cancel-in-progress: false
```

Un groupe autorise un run actif et un run en attente. Un nouveau run en attente remplace l'ancien : tu déploies la dernière version, pas toutes les versions intermédiaires.

## Workflows réutilisables

Un workflow devient réutilisable avec `on: workflow_call`. Il déclare ses entrées et ses secrets :

```yaml
# .github/workflows/python-ci.yml  (dans un dépôt « ci-templates »)
on:
  workflow_call:
    inputs:
      python-version:
        type: string
        default: "3.12"
    secrets:
      CODECOV_TOKEN:
        required: false

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: ${{ inputs.python-version }}
          cache: pip
      - run: pip install -r requirements.txt pytest && python -m pytest -q
```

L'appel se fait **au niveau d'un job**, pas d'une step :

```yaml
jobs:
  ci:
    uses: mon-org/ci-templates/.github/workflows/python-ci.yml@v1
    with:
      python-version: "3.13"
    secrets: inherit          # ou secrets: { CODECOV_TOKEN: ... } explicitement
```

Les permissions du job appelant plafonnent celles du workflow appelé. Les imbrications sont limitées (quelques niveaux), et le workflow appelé doit être accessible au dépôt appelant (public, ou partagé dans l'organisation).

## Actions composites

Quand tu répètes les mêmes trois steps dans plusieurs jobs, empaquette-les :

```yaml
# .github/actions/setup-relay/action.yml
name: setup-relay
description: "Installe Python et les dépendances de relay"
inputs:
  python-version:
    default: "3.12"
runs:
  using: composite
  steps:
    - uses: actions/setup-python@v5
      with:
        python-version: ${{ inputs.python-version }}
        cache: pip
    - run: pip install -r requirements.txt pytest ruff
      shell: bash               # obligatoire dans une action composite
```

```yaml
steps:
  - uses: actions/checkout@v4             # le checkout doit précéder une action locale
  - uses: ./.github/actions/setup-relay
  - run: python -m pytest -q
```

| | Workflow réutilisable | Action composite |
|---|---|---|
| S'appelle | À la place d'un job | Comme une step |
| Contient | Un ou plusieurs jobs, avec leurs `runs-on` | Des steps |
| Secrets | Déclarés ou `inherit` | Passés en `inputs` |
| Logs | Un job par job appelé | Une seule step dépliable |
| Usage type | Pipeline standard d'une organisation | Brique de setup répétée |

## Environnements, approbations, secrets et vars

Un **environnement** se crée dans *Settings → Environments*. Il porte :

- des **règles de protection** : relecteurs obligatoires (jusqu'à 6 personnes ou équipes), délai d'attente, branches ou tags autorisés à y déployer ;
- des **secrets et variables d'environnement** qui ne sont exposés qu'aux jobs ciblant cet environnement.

```yaml
jobs:
  deploy-prod:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: production
      url: https://relay.exemple.fr
    steps:
      - run: ./deploy.sh
        env:
          API_URL: ${{ vars.API_URL }}            # variable d'environnement GitHub (non sensible)
          DEPLOY_TOKEN: ${{ secrets.DEPLOY_TOKEN }} # secret de l'environnement production
```

Le job s'arrête en **attente d'approbation** avant même de démarrer un runner. L'historique des déploiements par environnement est visible sur la page d'accueil du dépôt.

> [!NOTE]
> Les relecteurs obligatoires sont disponibles gratuitement sur les dépôts publics. Sur un dépôt privé, ils dépendent de ton offre GitHub.

Hiérarchie des secrets : organisation, puis dépôt, puis environnement ; le plus spécifique gagne. Les `vars` suivent la même logique pour la configuration non sensible. Un secret ne doit jamais servir à stocker ce qui n'est pas secret : les valeurs masquées rendent les logs illisibles.

## OIDC : plus de clés cloud dans les secrets

Le schéma classique (une clé d'accès AWS ou un JSON de compte de service GCP stocké en secret) a trois défauts : la clé n'expire jamais, elle peut fuiter, et sa rotation est manuelle. Avec OIDC, le job prouve son identité à chaque exécution :

```text
 job (id-token: write) ──1. demande un JWT──▶ GitHub OIDC provider
        │                                    (token.actions.githubusercontent.com)
        │◀─────────2. JWT signé : repo, ref, environment, sha ──┘
        │──3. présente le JWT──▶ AWS STS / GCP / Azure
        │◀──4. identifiants temporaires (≈ 1 h) si les claims correspondent
```

Côté AWS, on déclare GitHub comme fournisseur d'identité OIDC dans IAM, puis un rôle dont la trust policy vérifie l'audience et le sujet :

```json
{
  "Effect": "Allow",
  "Principal": { "Federated": "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com" },
  "Action": "sts:AssumeRoleWithWebIdentity",
  "Condition": {
    "StringEquals": {
      "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
      "token.actions.githubusercontent.com:sub": "repo:mon-pseudo/relay:environment:production"
    }
  }
}
```

Côté workflow :

```yaml
permissions:
  id-token: write      # demander le JWT
  contents: read

jobs:
  deploy:
    environment: production
    runs-on: ubuntu-latest
    steps:
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::123456789012:role/relay-deployer
          aws-region: eu-west-3
      - run: aws sts get-caller-identity
```

Le même principe existe pour GCP (`google-github-actions/auth@v2` avec Workload Identity Federation), Azure (`azure/login@v2` avec des identifiants fédérés), et des outils comme Vault ou les registres de paquets (publication PyPI « trusted publishing »).

> [!CAUTION]
> Le claim `sub` est ta vraie barrière. Une condition trop large (`repo:mon-pseudo/*` ou un `StringLike` sur `*`) laisse n'importe quelle branche, voire n'importe quel dépôt, assumer le rôle. Lie le rôle de production à l'environnement `production`, lui-même protégé par une approbation.

## Assembler le tout

Un pipeline mature ressemble souvent à ceci : une action composite pour le setup, un workflow réutilisable partagé pour lint et tests (sur matrice), un job de build qui publie une image, puis des jobs de déploiement `staging` (automatique) et `production` (environnement protégé, OIDC, concurrency sérialisée). Chaque brique se teste et se versionne séparément.

## À retenir

- Matrice : un job par combinaison, `fail-fast: false` pour diagnostiquer, un job agrégateur pour la protection de branche.
- `concurrency` annule les runs de CI obsolètes et sérialise les déploiements sans les interrompre.
- Workflow réutilisable = au niveau job (pipeline partagé) ; action composite = au niveau step (brique de setup).
- Les environnements portent approbations, restrictions de branches et secrets dédiés.
- OIDC remplace les clés cloud longue durée ; restreins toujours le claim `sub`.
