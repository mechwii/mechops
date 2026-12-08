---
title: "Pipeline CI/CD complet pour relay"
description: "Une chaîne GitHub Actions de bout en bout pour relay : lint, tests, build, scan, publication sur GHCR, versionnement automatique avec release-please et environnement de prévisualisation par pull request."
order: 3
level: intermediaire
duration: "2 semaines"
repo: "relay-cicd"
tracks: ["cicd", "git"]
stack: ["GitHub Actions", "GHCR", "Docker Buildx", "ruff", "pytest", "hadolint", "Trivy", "release-please", "Conventional Commits", "kind"]
deliverables:
  - "Un workflow ci.yml (pull requests) : lint Python et Dockerfile, tests avec couverture, build de l'image, scan Trivy"
  - "Un workflow release.yml (main) : release-please, build multi-tag et push sur ghcr.io/<pseudo>/relay"
  - "Un workflow preview.yml : déploiement éphémère de l'image de la PR dans kind sur le runner, tests de fumée et commentaire automatique sur la PR"
  - "Une action composite ou un workflow réutilisable pour les étapes communes"
  - "Des règles de protection de branche (CI obligatoire, revue, historique linéaire) documentées"
  - "Un README avec schéma du pipeline, badges et mesure des temps d'exécution avant/après cache"
acceptance:
  - "Une PR qui casse un test ou introduit une erreur ruff est bloquée (check rouge, fusion impossible)"
  - "Une PR qui ajoute une vulnérabilité CRITICAL corrigeable dans l'image fait échouer le scan"
  - "Fusionner un commit feat: ouvre ou met à jour une PR de release ; la fusionner crée un tag semver, un changelog et une release GitHub"
  - "Chaque release publie l'image sur GHCR avec les tags vX.Y.Z et sha-<commit>, et l'image démarre avec APP_VERSION égal à la version"
  - "Le workflow preview commente la PR avec le résultat de curl /healthz et /api/notes sur l'image de la PR"
  - "Aucun secret personnel : la publication utilise GITHUB_TOKEN avec des permissions minimales déclarées par job"
  - "Le temps total de la CI sur une PR sans changement de dépendances est réduit grâce au cache (chiffres dans le README)"
stretch:
  - "Déployer la preview sur un PaaS gratuit et la détruire automatiquement à la fermeture de la PR"
  - "Mesurer les métriques DORA du dépôt (fréquence de déploiement, lead time) avec un script sur l'API GitHub"
  - "Porter le même pipeline sur GitLab CI et comparer dans un ADR"
  - "Ajouter des tests d'intégration avec un service PostgreSQL dans le job"
---

## Contexte

L'équipe de `relay` livre maintenant des conteneurs, mais la mise en production reste artisanale : quelqu'un construit l'image sur son portable, la pousse « quand il y pense », et personne ne sait quelle version tourne. Une régression est passée en production la semaine dernière parce que les tests n'avaient pas été lancés. Ton objectif : que **chaque changement soit vérifié automatiquement**, que **chaque version soit traçable** et que les relecteurs puissent **voir la PR tourner** avant de la fusionner.

## Ce que tu vas construire

```text
 Pull request ─────────────────────────────────────────────────────────────┐
   ├─ ci.yml       ruff ─ hadolint ─ pytest (couverture) ─ build ─ Trivy   │ checks obligatoires
   └─ preview.yml  build ─ kind load ─ déploiement ─ smoke tests ─ commentaire PR
                                                                           │
 Fusion sur main ◀─────────────────────────────────────────────────────────┘
   └─ release.yml  release-please ── (PR de release fusionnée) ──┐
                                                                 ▼
                                   tag vX.Y.Z + CHANGELOG + GitHub Release
                                                                 │
                                   buildx ─ push ghcr.io/<pseudo>/relay:vX.Y.Z
                                                                 :sha-abc1234
```

## Étapes guidées

1. **Préparer le dépôt.** Pars de ton projet `relay-docker` (projet 2) ou d'une copie de relay. Adopte les Conventional Commits et active la protection de `main`.
2. **Premier workflow.** Avec [/parcours/cicd/04-lab-premier-workflow/](/parcours/cicd/04-lab-premier-workflow/), crée `ci.yml` déclenché sur `pull_request` : checkout, setup Python avec cache pip, `ruff check`, `pytest --cov`. Rends ce check obligatoire.
3. **Build, scan et push.** Avec [/parcours/cicd/06-lab-build-push-ghcr/](/parcours/cicd/06-lab-build-push-ghcr/), ajoute le build Buildx avec cache GitHub Actions (`cache-from`/`cache-to` de type `gha`), le scan Trivy en mode bloquant sur CRITICAL, puis le push sur GHCR uniquement depuis `main`. Utilise `docker/metadata-action` pour générer les tags.
4. **Versionnement automatique.** Avec [/parcours/cicd/11-lab-release-auto/](/parcours/cicd/11-lab-release-auto/), configure release-please : il lit tes commits, ouvre une PR de release, et à sa fusion crée le tag et la release. Déclenche le build de l'image versionnée sur cet événement et injecte `APP_VERSION`.
5. **Environnement de prévisualisation.** Dans `preview.yml`, crée un cluster kind sur le runner (`helm/kind-action`), charge l'image de la PR (`kind load docker-image`), applique un manifeste minimal, attends le rollout, lance les tests de fumée et publie le résultat en commentaire de la PR.
6. **Durcir le pipeline.** Suis [/parcours/cicd/12-securiser-ci/](/parcours/cicd/12-securiser-ci/) : `permissions:` minimales par job, actions épinglées par SHA, pas de `pull_request_target` sur du code non fiable, Dependabot pour les actions.
7. **Factoriser.** Extrais le setup commun dans une action composite (`.github/actions/setup/`) ou un workflow réutilisable.
8. **Mesurer et documenter.** Compare les durées avec et sans cache, ajoute le schéma, les badges et un ADR sur la stratégie de tags.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Garde-fous | Lint, tests et scan bloquants sur PR, protection de branche active |
| Traçabilité | Chaque image liée à un tag semver et à un commit, changelog généré |
| Sécurité du pipeline | Permissions minimales, actions épinglées, aucun secret long terme |
| Performance | Cache de dépendances et de couches mesuré |
| Preview | Résultat visible dans la PR sans intervention manuelle |
| Lisibilité | Workflows commentés, logique commune factorisée |

## Présenter ton projet

- **README** : le schéma ci-dessus, un tableau des workflows (déclencheur, jobs, durée moyenne), les captures d'une PR bloquée par un test cassé et d'une release générée.
- **Démo** : un GIF de l'onglet Actions sur une PR, puis le commentaire de preview, puis la page Releases.
- **En entretien** : explique la différence entre livraison et déploiement continus, pourquoi tu épingles les actions par SHA, comment release-please décide entre patch, minor et major, et ce que tu changerais pour cinquante dépôts (workflows réutilisables, runners).

## Pour aller plus loin

- Preview hébergée sur un PaaS gratuit, détruite à la fermeture de la PR.
- Calcul des métriques DORA du dépôt via l'API GitHub.
- Le même pipeline sur GitLab CI, avec un ADR comparatif.
