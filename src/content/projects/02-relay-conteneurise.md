---
title: "relay conteneurisé"
description: "L'API relay empaquetée dans une image multi-stage minimale et non root, puis orchestrée avec Docker Compose derrière Nginx, avec PostgreSQL et Redis, healthchecks et données persistantes."
order: 2
level: intermediaire
duration: "1 à 2 semaines"
repo: "relay-docker"
tracks: ["dev", "docker"]
stack: ["Python", "Flask", "pytest", "Docker", "Docker Compose", "PostgreSQL", "Redis", "Nginx", "hadolint", "Trivy"]
deliverables:
  - "Le code de relay dans ton dépôt, avec ses tests pytest qui passent"
  - "Un Dockerfile multi-stage, utilisateur non root, avec HEALTHCHECK et .dockerignore"
  - "Un compose.yaml avec relay, PostgreSQL, Redis et Nginx en reverse proxy, réseaux séparés et volumes nommés"
  - "Un fichier .env.example documenté et aucun secret commité"
  - "Un Makefile (make up, make test, make logs, make down, make clean)"
  - "Un README avec schéma, comparatif de taille d'image avant/après et démonstration"
acceptance:
  - "make up démarre la stack et curl http://localhost/healthz renvoie 200 via Nginx"
  - "POST puis GET sur /api/notes montre que les notes survivent à un docker compose down suivi d'un up (volume PostgreSQL)"
  - "/readyz renvoie une erreur quand PostgreSQL est arrêté et redevient OK quand il redémarre"
  - "L'image finale tourne avec un utilisateur non root (docker run --rm <image> id ne renvoie pas uid=0) et pèse moins de 200 Mo"
  - "hadolint Dockerfile ne remonte aucune erreur et trivy image ne remonte aucune vulnérabilité CRITICAL corrigeable"
  - "PostgreSQL et Redis ne publient aucun port sur l'hôte : seul Nginx est exposé"
stretch:
  - "Ajouter un profil Compose observabilité (Prometheus qui scrape /metrics, Grafana)"
  - "Construire l'image pour amd64 et arm64 avec docker buildx"
  - "Comparer une image distroless et une image slim dans un ADR"
  - "Ajouter un service de sauvegarde pg_dump planifié avec restauration testée"
---

## Contexte

Une startup nantaise développe `relay`, un petit service de notes interne. Aujourd'hui, chaque développeur installe Python, PostgreSQL et Redis à la main, avec des versions différentes, et « ça marche sur ma machine » est devenu la phrase la plus prononcée de l'équipe. La CTO te demande de conteneuriser l'application et de fournir une stack locale qui démarre en une commande, proche de ce qui tournera ensuite en production.

## Ce que tu vas construire

```text
                    navigateur / curl
                           │ :80
                     ┌─────▼─────┐
  réseau "front"     │   Nginx   │  reverse proxy, en-têtes, gzip
                     └─────┬─────┘
                           │ :8080
                     ┌─────▼─────┐
  réseau "back"      │   relay   │  image multi-stage, non root, HEALTHCHECK
                     └──┬─────┬──┘
                        │     │
              ┌─────────▼┐   ┌▼────────┐
              │PostgreSQL│   │  Redis  │   aucun port publié sur l'hôte
              └────┬─────┘   └─────────┘
                   │
             volume pgdata
```

## Étapes guidées

1. **Faire tourner relay en local.** Suis [/parcours/dev/09-lab-app-relay/](/parcours/dev/09-lab-app-relay/) : récupère l'application depuis `workspace/relay/` du dépôt MechOps, installe les dépendances dans un venv, lance `python -m relay` et `pytest`. Note les variables d'environnement (`PORT`, `APP_VERSION`, `DATABASE_URL`, `REDIS_URL`, `LOG_LEVEL`).
2. **Première image.** Avec [/parcours/docker/06-lab-conteneuriser-relay/](/parcours/docker/06-lab-conteneuriser-relay/), écris un premier Dockerfile simple et mesure sa taille avec `docker image ls`. Garde ce chiffre pour le README.
3. **Image de production.** Applique [/parcours/docker/07-dockerfile-avance/](/parcours/docker/07-dockerfile-avance/) : build multi-stage (dépendances compilées dans un étage `builder`), image `python:*-slim` ou distroless, utilisateur dédié, `HEALTHCHECK` sur `/healthz`, labels OCI, `.dockerignore`. Vérifie avec hadolint et Trivy.
4. **Stack Compose.** Avec [/parcours/docker/12-lab-stack-compose/](/parcours/docker/12-lab-stack-compose/), ajoute PostgreSQL (avec healthcheck `pg_isready`), Redis et Nginx. Utilise `depends_on` avec `condition: service_healthy`, deux réseaux (`front`, `back`) et un volume nommé pour les données.
5. **Configuration et secrets.** Toutes les valeurs dans `.env` (ignoré par Git), un `.env.example` commenté, et le mot de passe PostgreSQL passé via un secret Compose ou une variable, jamais en dur.
6. **Makefile et vérifications.** Cibles `up`, `down`, `test` (lance pytest dans le conteneur), `logs`, `clean`. Écris un petit script `scripts/smoke.sh` qui enchaîne les vérifications des critères d'acceptation.
7. **Documentation.** README avec schéma, tableau des tailles d'image, commandes, et limites connues.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Image | Multi-stage, non root, petite, sans outils de build, scannée |
| Compose | Healthchecks, dépendances conditionnelles, réseaux isolés, volumes nommés |
| Persistance | Les données survivent à un redémarrage de la stack |
| Sécurité | Aucun secret dans Git ni dans l'image (`docker history` propre) |
| Expérience développeur | `make up` suffit, README clair |
| Tests | pytest passe dans le conteneur, smoke test reproductible |

## Présenter ton projet

- **README** : commence par le schéma et le tableau « image naïve vs image finale » (taille, nombre de couches, vulnérabilités). Les chiffres parlent d'eux-mêmes.
- **Démo** : un GIF qui montre `make up`, un `POST` puis un `GET` sur `/api/notes`, un `docker compose down && make up`, et les notes toujours là.
- **En entretien** : explique l'ordre des instructions pour le cache, pourquoi le conteneur ne tourne pas en root, et la différence entre `depends_on` simple et `service_healthy`. Prépare-toi à la question « et en production, tu utiliserais Compose ? ».

## Pour aller plus loin

- Image multi-architecture avec `docker buildx`.
- Profil Compose `observability` avec Prometheus et Grafana.
- Sauvegarde PostgreSQL planifiée et **test de restauration** documenté.
