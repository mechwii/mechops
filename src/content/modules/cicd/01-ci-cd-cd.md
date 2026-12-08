---
title: "CI, livraison continue, déploiement continu : bien poser les mots"
description: "Distinguer intégration continue, livraison continue et déploiement continu, comprendre les boucles de feedback, le trunk-based development et le pipeline as code."
track: cicd
order: 1
kind: lesson
level: fondamental
duration: 25
objectives:
  - "Définir précisément CI, livraison continue et déploiement continu"
  - "Expliquer pourquoi la vitesse du feedback conditionne la qualité"
  - "Comparer trunk-based development et branches longues"
  - "Justifier l'intérêt d'un pipeline décrit en code et versionné"
prerequisites:
  - "demarrer/01-culture-devops"
sources:
  - title: "Pipelines CI/CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/parcours/"
    author: "Stéphane Robert"
  - title: "Qu'est-ce qu'un pipeline CI/CD ?"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/definition/"
    author: "Stéphane Robert"
  - title: "DORA — Trunk-based development"
    url: "https://dora.dev/capabilities/trunk-based-development/"
  - title: "DORA — Continuous delivery"
    url: "https://dora.dev/capabilities/continuous-delivery/"
videos:
  - title: "CI/CD expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ci+cd+c%27est+quoi"
    channel: "Xavki"
    lang: fr
  - title: "CI/CD explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+ci+cd+explained"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Quelle est la différence entre livraison continue et déploiement continu ?"
    options: ["Aucune, ce sont deux traductions de la même chose", "La livraison continue s'arrête à un artefact prêt à déployer, la mise en prod reste une décision humaine ; le déploiement continu met en prod automatiquement chaque changement validé", "Le déploiement continu ne lance pas de tests", "La livraison continue ne concerne que les applications mobiles"]
    answer: 1
    explain: "Dans les deux cas, chaque commit validé produit un artefact déployable. Seul le déclenchement de la mise en production change : un clic humain (delivery) ou rien du tout (deployment)."
  - q: "Une équipe merge sur main une fois par mois des branches qui vivent trois semaines. Que fait-elle vraiment ?"
    options: ["De l'intégration continue, puisqu'elle a un serveur Jenkins", "De l'intégration différée : le serveur de build ne rend pas l'intégration continue", "Du déploiement continu", "Du trunk-based development"]
    answer: 1
    explain: "L'intégration continue est une pratique : intégrer au tronc commun au moins une fois par jour. Un outil de build sur des branches de trois semaines ne supprime pas l'enfer du merge."
  - q: "Pourquoi un test qui échoue en 3 minutes vaut-il mieux qu'un test qui échoue en 3 heures ?"
    options: ["Parce qu'il consomme moins de minutes de runner", "Parce que le développeur a encore le contexte en tête et corrige avant de passer à autre chose", "Parce que les tests longs sont toujours faux", "Ça ne change rien tant que le test finit par échouer"]
    answer: 1
    explain: "La valeur d'un feedback décroît avec le temps. Au-delà de 10 minutes, le développeur change de tâche, et chaque correction coûte un changement de contexte."
  - q: "Quel est l'intérêt principal du pipeline as code ?"
    options: ["Le pipeline tourne plus vite", "Le pipeline est versionné avec le code, relu en PR, reproductible et historisé", "On n'a plus besoin de runner", "Il remplace les tests unitaires"]
    answer: 1
    explain: "Un pipeline décrit dans un fichier du dépôt suit les mêmes règles que le code : revue, historique, retour arrière, et cohérence avec la version du code qu'il construit."
---

## Le problème de départ

Imagine une équipe de six développeurs. Chacun travaille deux ou trois semaines sur sa branche. Le vendredi de fin de sprint, tout le monde merge. Les conflits s'empilent, les tests (quand il y en a) cassent pour des raisons que personne ne comprend, et la mise en production est repoussée au mardi. Le mardi, un script manuel oublie une variable d'environnement. Retour arrière, réunion, post-mortem.

Ce scénario a un nom : **l'intégration tardive**. Plus on attend pour assembler le travail, plus l'assemblage coûte cher, et ce coût croît bien plus vite que linéairement. La CI/CD est la réponse : intégrer et livrer en **petits lots**, souvent, avec une machine qui vérifie tout à chaque fois.

## Trois pratiques, trois promesses

Les trois termes sont souvent confondus. Ils s'emboîtent :

| Pratique | Ce qui est automatisé | Ce qu'on obtient | Décision humaine |
|---|---|---|---|
| **Intégration continue (CI)** | Build + tests à chaque push, merge fréquent sur le tronc | Un tronc toujours vert | Le merge |
| **Livraison continue (Continuous Delivery)** | Tout ce qui précède + production d'un artefact versionné, déployable à tout moment, testé sur un environnement proche de la prod | Un bouton « déployer » sans risque | Le moment de la mise en prod |
| **Déploiement continu (Continuous Deployment)** | Tout ce qui précède + mise en production automatique | Chaque changement validé est en prod en quelques minutes | Aucune (sauf garde-fous) |

```text
 commit ─▶ build ─▶ tests ─▶ artefact ─▶ staging ─▶ [ prod ]
 └────── CI ──────┘                                 │
 └──────────────── livraison continue ─────────┘ clic humain
 └──────────────── déploiement continu ───────────────────┘ automatique
```

> [!IMPORTANT]
> L'intégration continue est d'abord une **pratique d'équipe**, pas un outil. Martin Fowler et Jez Humble la résument ainsi : chacun intègre son travail au tronc commun au moins une fois par jour, et un build cassé se répare en priorité. Avoir Jenkins ou GitHub Actions sur des branches qui vivent un mois, ce n'est pas de la CI.

Le choix entre livraison et déploiement continu dépend du contexte. Une API interne déployée derrière des feature flags peut partir en prod à chaque merge. Un logiciel embarqué, une application soumise à une validation réglementaire ou une app mobile qui passe par un store s'arrêtent naturellement à la livraison continue. Dans les deux cas, l'exigence technique est la même : **chaque commit sur le tronc doit pouvoir partir en production**.

## Les boucles de feedback

Un pipeline est avant tout une machine à produire du **feedback**. Chaque étape répond à une question, et l'ordre compte :

| Boucle | Question | Délai visé |
|---|---|---|
| Éditeur, pre-commit | Le code est-il bien formaté, sans erreur évidente ? | Secondes |
| Lint + tests unitaires en CI | Ai-je cassé un comportement ? | < 5 minutes |
| Tests d'intégration, build d'image, scans | Les composants fonctionnent-ils ensemble ? L'image est-elle saine ? | < 15 minutes |
| Déploiement en staging, tests de bout en bout | Le système complet fonctionne-t-il ? | < 30 minutes |
| Production : métriques, alertes, erreurs | Les utilisateurs vont-ils bien ? | Continu |

Deux règles en découlent :

1. **Les vérifications rapides et peu coûteuses passent en premier.** Inutile de construire une image de 300 Mo si une faute de frappe fait échouer le lint en 10 secondes. C'est le principe du *fail fast*.
2. **Un pipeline lent est un pipeline contourné.** Au-delà de dix minutes, les développeurs empilent les commits, lancent autre chose, et le feedback arrive trop tard pour être utile. Surveille la durée de ta CI comme une métrique de production.

> [!TIP]
> Les tests instables (*flaky tests*) sont un poison. Un test qui échoue une fois sur dix apprend à l'équipe à relancer sans lire. Mets-le en quarantaine, corrige-le, ou supprime-le, mais ne le laisse pas dans le chemin critique.

## Trunk-based development

La CI suppose un modèle de branches compatible. Deux familles s'opposent :

- **Branches longues** (GitFlow et ses variantes) : branches `develop`, `release/*`, `feature/*` qui vivent des jours ou des semaines. Le modèle est adapté aux logiciels livrés en versions numérotées, maintenus en parallèle (une 2.x et une 3.x par exemple). Il coûte cher en merges.
- **Trunk-based development** : tout le monde intègre sur `main` (le tronc). Les branches de travail vivent **moins d'un ou deux jours** et passent par une pull request courte. Le travail non terminé est caché derrière un **feature flag** plutôt que gardé sur une branche.

```text
GitFlow (branches longues)            Trunk-based
main    ●───────────────●             main  ●─●─●─●─●─●─●─●─●
develop  ●──●──●──●──●──●                    ╲╱ ╲╱  ╲╱ ╲╱
feature   ╲──●──●──●──╱  (3 semaines)        PR de quelques heures
```

Les recherches DORA associent le trunk-based development à de meilleures performances de livraison : moins de trois branches actives, des branches mergées au moins une fois par jour, pas de période de gel du code. C'est aussi ce que tu pratiqueras dans tous les labs MechOps : une branche courte, une PR, une CI verte, un merge.

> [!WARNING]
> Le trunk-based development sans tests automatisés, c'est casser `main` plusieurs fois par jour. Il exige une CI rapide et fiable, une protection de branche qui impose une CI verte avant merge, et l'habitude des petits commits.

## Pipeline as code

Pendant longtemps, les jobs se configuraient par clics dans une interface web (les jobs « freestyle » de Jenkins). Problèmes : aucune revue, aucun historique, configuration impossible à reproduire, et un pipeline qui ne correspond plus au code qu'il construit dès qu'on revient sur une ancienne version.

Aujourd'hui, le pipeline est un **fichier du dépôt** :

| Outil | Fichier |
|---|---|
| GitHub Actions | `.github/workflows/*.yml` |
| GitLab CI | `.gitlab-ci.yml` |
| Jenkins | `Jenkinsfile` |
| Forgejo / Gitea Actions | `.forgejo/workflows/*.yml` (syntaxe proche de GitHub) |

Voici un pipeline minimal, sans entrer dans la syntaxe (ce sera l'objet des leçons suivantes) :

```yaml
# .github/workflows/ci.yml
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install -r requirements.txt pytest
      - run: python -m pytest -q
```

Ce fichier apporte quatre garanties : il est **relu** en pull request comme le reste, il est **historisé** (on sait qui a désactivé un test et pourquoi), il est **cohérent** avec le code (checkout d'un vieux tag = vieux pipeline qui marche avec ce code), et il est **reproductible** (un nouveau dépôt peut copier le modèle).

## Ce qu'un bon pipeline garantit

Retiens ces propriétés, on les retrouvera dans tous les labs :

- **Construire une seule fois, déployer partout** : l'artefact (image, paquet) est construit une fois, identifié par une version ou un SHA, puis promu d'environnement en environnement. On ne reconstruit pas pour la prod.
- **Tout passe par le pipeline** : aucun déploiement manuel depuis un poste. Sinon la prod diverge de ce que dit Git.
- **Le pipeline est idempotent** : le relancer donne le même résultat.
- **Le pipeline est rapide et lisible** : un échec doit dire clairement quoi, où et pourquoi.

Dans la suite de la piste, tu vas appliquer tout cela à `relay` : lint et tests sur chaque PR, image publiée sur GHCR, version sémantique automatique, puis déploiement GitOps dans la piste suivante.

## À retenir

- CI = intégrer au tronc au moins une fois par jour avec build et tests automatiques ; c'est une pratique avant d'être un outil.
- Livraison continue = toujours prêt à déployer, mise en prod sur décision ; déploiement continu = mise en prod automatique.
- La valeur d'un pipeline tient à la vitesse de son feedback : le moins cher et le plus rapide d'abord.
- Le trunk-based development (branches de moins de deux jours, feature flags) va de pair avec la CI.
- Le pipeline est du code : versionné, relu, reproductible, et l'artefact est construit une seule fois.
