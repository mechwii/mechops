---
title: "Lab — relay sur GitLab CI : tests, image et runner local"
description: "Pousser relay sur GitLab.com, écrire le pipeline équivalent (lint, tests, image dans le registre GitLab) et faire tourner les jobs sur ton propre runner Docker."
track: cicd
order: 8
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Publier relay sur GitLab.com en plus de GitHub"
  - "Écrire un .gitlab-ci.yml avec workflow rules, cache, rapports JUnit et needs"
  - "Construire et pousser l'image dans le registre GitLab avec docker:dind"
  - "Installer et enregistrer un runner GitLab local dans Docker"
prerequisites:
  - "cicd/04-lab-premier-workflow"
  - "cicd/07-gitlab-ci"
environment:
  name: "GitLab.com (offre gratuite) + Docker en local"
  url: "https://gitlab.com/users/sign_up"
  note: "Les runners partagés consomment le quota gratuit de minutes et peuvent exiger une validation du compte. Le runner local de l'étape 5 fonctionne sans quota."
tasks:
  - title: "Créer le projet relay sur GitLab.com et y pousser le code"
  - title: "Écrire le pipeline lint + test avec rapport JUnit"
  - title: "Ajouter le job de build d'image vers le registre GitLab"
  - title: "Lancer un runner GitLab dans Docker et l'enregistrer"
  - title: "Faire tourner les jobs sur le runner local via un tag"
  - title: "Vérifier l'image dans le registre et la tirer en local"
quiz:
  - q: "Pourquoi le job de build utilise-t-il un service docker:27-dind ?"
    options: ["Pour accélérer pip", "Le conteneur du job n'a pas de démon Docker ; dind en fournit un, joignable via DOCKER_HOST", "Pour accéder à GitHub", "Pour lancer les tests"]
    answer: 1
    explain: "L'image docker:27 contient le client. Le service docker:27-dind lance un démon (en mode privilégié) auquel le client se connecte en TLS grâce à DOCKER_TLS_CERTDIR."
  - q: "D'où viennent CI_REGISTRY_USER et CI_REGISTRY_PASSWORD ?"
    options: ["Tu dois les créer dans Settings → CI/CD → Variables", "GitLab les injecte automatiquement dans chaque job, avec des droits limités au projet et à la durée du job", "Ce sont ton identifiant et ton mot de passe GitLab", "Ils viennent du runner"]
    answer: 1
    explain: "Ce sont des variables prédéfinies, liées au CI_JOB_TOKEN. Tu n'as aucun secret à créer pour pousser dans le registre du projet."
  - q: "Ton job a « tags: [local] » mais reste « pending » indéfiniment. Cause la plus probable ?"
    options: ["Le Dockerfile est faux", "Aucun runner actif ne porte le tag local, ou le runner n'accepte pas ce projet", "Le cache est plein", "Il manque un stage"]
    answer: 1
    explain: "Un job taggé ne peut être pris que par un runner portant tous ses tags. Vérifie dans Settings → CI/CD → Runners que ton runner est en ligne et porte le tag."
sources:
  - title: "GitLab CI/CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/gitlab/parcours/"
    author: "Stéphane Robert"
  - title: "GitLab Docs — Use Docker to build Docker images"
    url: "https://docs.gitlab.com/ci/docker/using_docker_build/"
  - title: "GitLab Docs — Run GitLab Runner in a container"
    url: "https://docs.gitlab.com/runner/install/docker/"
  - title: "GitLab Docs — Registering runners"
    url: "https://docs.gitlab.com/runner/register/"
videos:
  - title: "GitLab runner Docker (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+gitlab+runner+docker"
    channel: "Xavki"
    lang: fr
  - title: "GitLab CI build Docker image dind (search)"
    url: "https://www.youtube.com/results?search_query=gitlab+ci+build+docker+image+dind+registry"
    lang: en
---

## Contexte

Tu vas faire tourner `relay` sur la deuxième plateforme CI du marché. Objectif : un pipeline GitLab qui fait la même chose que tes workflows GitHub (lint, tests, image publiée), puis un **runner à toi**, dans un conteneur Docker sur ton poste. C'est exactement ce que font les équipes qui hébergent leur GitLab : elles fournissent leurs propres runners.

Le dépôt GitHub reste la référence ; GitLab reçoit une copie via un second remote.

## Étape 1 — Le projet GitLab

1. Crée un compte sur GitLab.com si besoin et ajoute ta clé SSH publique (*Preferences → SSH Keys*).
2. *New project → Create blank project* : nom `relay`, visibilité **Public**, **décoche** « Initialize repository with a README ».
3. Ajoute GitLab comme second remote et pousse :

```bash
cd ~/code/relay
git remote add gitlab git@gitlab.com:<ton-pseudo-gitlab>/relay.git
git push gitlab main
git push gitlab --tags
```

Pour pousser vers les deux plateformes d'un seul `git push`, ajoute GitLab comme URL de push supplémentaire d'`origin` :

```bash
git remote set-url --add --push origin git@github.com:<ton-pseudo>/relay.git
git remote set-url --add --push origin git@gitlab.com:<ton-pseudo-gitlab>/relay.git
git remote -v
```

> [!NOTE]
> Le *pull mirroring* (GitLab qui tire depuis GitHub) et la fonction « CI/CD for external repository » relèvent des offres payantes. Le double remote est la solution gratuite et explicite.

## Étape 2 — Pipeline lint et tests

Crée `.gitlab-ci.yml` :

```yaml
workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS
      when: never
    - if: $CI_COMMIT_BRANCH
    - if: $CI_COMMIT_TAG

stages: [lint, test, build]

default:
  image: python:3.12-slim
  interruptible: true

variables:
  PIP_CACHE_DIR: "$CI_PROJECT_DIR/.cache/pip"

.python-cache:
  cache:
    key:
      files: [requirements.txt]
    paths: [.cache/pip]

ruff:
  stage: lint
  extends: .python-cache
  script:
    - pip install ruff
    - ruff check --output-format=gitlab . > gl-code-quality.json || true   # rapport pour l'interface
    - ruff check .                                                          # sortie lisible, fait échouer le job
    - ruff format --check .
  artifacts:
    when: always
    reports:
      codequality: gl-code-quality.json

pytest:
  stage: test
  extends: .python-cache
  needs: [ruff]
  script:
    - pip install -r requirements.txt pytest
    - python -m pytest -q --junitxml=junit.xml
  artifacts:
    when: always
    expire_in: 1 week
    reports:
      junit: junit.xml
```

Ce qu'apporte chaque bloc :

- `workflow: rules` : un seul pipeline par push, même quand une merge request est ouverte.
- `--output-format=gitlab` : ruff produit un rapport *Code Quality* que GitLab affiche dans les MR.
- `reports: junit` : le nombre de tests et les échecs apparaissent dans l'onglet *Tests* du pipeline.
- `.python-cache` + `extends` : la configuration du cache est écrite une seule fois.

```bash
git add .gitlab-ci.yml
git commit -m "ci: add GitLab pipeline (lint, test)"
git push gitlab main
```

Ouvre *Build → Pipelines* dans le projet. Si les runners partagés sont disponibles pour ton compte, le pipeline passe. Sinon, il reste en attente : c'est le moment idéal pour l'étape 4, puis revenir.

## Étape 3 — Construire et pousser l'image

Ajoute ce job à la fin du fichier :

```yaml
build-image:
  stage: build
  image: docker:27
  services:
    - docker:27-dind
  needs: [pytest]
  variables:
    DOCKER_TLS_CERTDIR: "/certs"
  before_script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
  script:
    - VERSION="${CI_COMMIT_TAG#v}"
    - VERSION="${VERSION:-$CI_COMMIT_SHORT_SHA}"
    - docker pull "$CI_REGISTRY_IMAGE:latest" || true
    - >
      docker build
      --cache-from "$CI_REGISTRY_IMAGE:latest"
      --build-arg BUILDKIT_INLINE_CACHE=1
      --build-arg APP_VERSION="$VERSION"
      -t "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHORT_SHA"
      -t "$CI_REGISTRY_IMAGE:$VERSION"
      .
    - docker push "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHORT_SHA"
    - docker push "$CI_REGISTRY_IMAGE:$VERSION"
    - |
      if [ "$CI_COMMIT_BRANCH" = "$CI_DEFAULT_BRANCH" ]; then
        docker tag "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHORT_SHA" "$CI_REGISTRY_IMAGE:latest"
        docker push "$CI_REGISTRY_IMAGE:latest"
      fi
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
    - if: $CI_COMMIT_TAG =~ /^v\d+\.\d+\.\d+$/
```

Points clés :

- `docker:27` fournit le client, le service `docker:27-dind` fournit le démon ; `DOCKER_TLS_CERTDIR` active la connexion TLS entre les deux.
- `CI_REGISTRY_USER` et `CI_REGISTRY_PASSWORD` sont injectés automatiquement : aucun secret à créer.
- `--cache-from` avec `BUILDKIT_INLINE_CACHE=1` réutilise les couches de la dernière image `latest`.
- `${CI_COMMIT_TAG#v}` retire le `v` du tag Git : `v0.1.0` donne l'image `0.1.0`.

Commite et pousse. Après un pipeline vert sur `main`, ouvre *Deploy → Container Registry* : l'image `relay` y figure avec les tags `latest` et le SHA court.

## Étape 4 — Un runner local dans Docker

Lance GitLab Runner dans un conteneur, avec un volume pour sa configuration et l'accès au démon Docker de ton poste :

```bash
docker volume create gitlab-runner-config
docker run -d --name gitlab-runner --restart always \
  -v gitlab-runner-config:/etc/gitlab-runner \
  -v /var/run/docker.sock:/var/run/docker.sock \
  gitlab/gitlab-runner:latest
docker logs gitlab-runner | tail -n 3
```

Crée ensuite le runner côté GitLab : *Settings → CI/CD → Runners → New project runner*.

- *Tags* : `local`
- Laisse **décochée** l'option *Run untagged jobs* : seuls les jobs qui demandent explicitement `local` iront dessus.
- Valide : GitLab affiche une commande contenant un jeton `glrt-...`. Ce jeton est un secret : ne le commite nulle part.

Enregistre le runner (colle ton jeton à la place de `<JETON>`) :

```bash
docker exec -it gitlab-runner gitlab-runner register \
  --non-interactive \
  --url https://gitlab.com \
  --token <JETON> \
  --executor docker \
  --docker-image python:3.12-slim \
  --docker-privileged \
  --description "runner-local-$(hostname)"
```

`--docker-privileged` est nécessaire pour que le service `docker:dind` fonctionne sur ce runner. Rafraîchis la page *Runners* : ton runner apparaît avec une pastille verte.

> [!CAUTION]
> Un runner privilégié donne aux jobs un accès root à ta machine. C'est acceptable pour **ton** projet sur **ton** poste. Ne l'attache jamais à un projet qui accepte du code de contributeurs inconnus.

## Étape 5 — Envoyer les jobs sur le runner local

Ajoute un tag au niveau `default`, pour que tous les jobs le demandent :

```yaml
default:
  image: python:3.12-slim
  interruptible: true
  tags: [local]
```

Pour vérifier que c'est bien ton runner qui travaille, désactive les runners d'instance : *Settings → CI/CD → Runners → Instance runners* → désactive « Enable instance runners for this project ». Pousse le changement et suis le pipeline :

```bash
git commit -am "ci: run jobs on local runner"
git push gitlab main
docker logs -f gitlab-runner        # tu vois les jobs être pris et exécutés
```

Pendant un job, `docker ps` montre les conteneurs créés par le runner (`runner-...-project-...`).

## Vérification

```bash
# 1. Le runner est enregistré et vérifie sa connexion
docker exec gitlab-runner gitlab-runner verify
# attendu : ... is valid

# 2. L'image est dans le registre GitLab et tourne
docker pull registry.gitlab.com/<ton-pseudo-gitlab>/relay:latest
docker run --rm -d -p 8080:8080 --name relay-gl registry.gitlab.com/<ton-pseudo-gitlab>/relay:latest
curl -s localhost:8080/healthz && curl -s localhost:8080/
docker rm -f relay-gl
```

Dans l'interface : le dernier pipeline de `main` est vert, chaque job indique ton runner (`runner-local-...`) dans son en-tête, et l'onglet *Tests* affiche le nombre de tests passés.

<details>
<summary>Dépannage : « Cannot connect to the Docker daemon at tcp://docker:2376 »</summary>

1. Le runner doit être enregistré avec `--docker-privileged` (vérifie `privileged = true` dans `/etc/gitlab-runner/config.toml` : `docker exec gitlab-runner cat /etc/gitlab-runner/config.toml`).
2. Avec `DOCKER_TLS_CERTDIR: "/certs"`, le runner doit monter `/certs/client` : ajoute `volumes = ["/certs/client", "/cache"]` dans la section `[runners.docker]` du `config.toml`, puis `docker restart gitlab-runner`.
3. Laisse quelques secondes au démon dind pour démarrer ; un `docker info` en début de script permet de le vérifier.

</details>

<details>
<summary>Dépannage : les jobs restent « pending »</summary>

- Le runner est-il en ligne (pastille verte) ? Sinon : `docker logs gitlab-runner`.
- Le job demande-t-il un tag que le runner porte ? Les tags se règlent dans l'interface (*Edit* sur le runner).
- Les runners d'instance sont désactivés et aucun runner de projet ne correspond : réactive-les ou corrige les tags.

</details>

<details>
<summary>Solution : le .gitlab-ci.yml complet</summary>

C'est l'assemblage des étapes 2, 3 et 5 : bloc `workflow`, trois stages, `default` avec `image`, `interruptible` et `tags: [local]`, le job caché `.python-cache`, puis `ruff`, `pytest` (`needs: [ruff]`) et `build-image` (`needs: [pytest]`, règles `main` et tags semver). Le pipeline editor (*Build → Pipeline editor → Full configuration*) affiche la version fusionnée pour comparer.

</details>

## Pour aller plus loin

- Remplace `docker:dind` par Buildah ou BuildKit sans démon (`moby/buildkit` en mode rootless) pour éviter le mode privilégié.
- Ajoute le template `Jobs/Container-Scanning.gitlab-ci.yml` via `include` pour scanner l'image.
- Nettoie : `docker rm -f gitlab-runner`, supprime le runner dans l'interface, et réactive les runners d'instance si besoin.
