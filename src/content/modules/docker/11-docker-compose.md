---
title: "Docker Compose : décrire une stack en un fichier"
description: "La Compose Specification en pratique : services, build, réseaux et volumes, depends_on avec conditions de santé, profils, fichiers .env et env_file, surcharges, include et compose watch pour le développement."
track: docker
order: 11
kind: lesson
level: avance
duration: 45
objectives:
  - "Écrire un compose.yaml qui décrit services, réseaux, volumes et healthchecks"
  - "Ordonner le démarrage avec depends_on et ses conditions"
  - "Distinguer l'interpolation par .env des variables injectées par env_file"
  - "Adapter une stack par environnement avec des fichiers de surcharge et des profils"
  - "Accélérer la boucle de développement avec compose watch"
prerequisites:
  - "docker/10-lab-app-bdd"
sources:
  - title: "Docker Compose"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/docker-compose/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Compose file reference"
    url: "https://docs.docker.com/reference/compose-file/"
  - title: "Docker Docs — Control startup order"
    url: "https://docs.docker.com/compose/how-tos/startup-order/"
  - title: "Docker Docs — Use Compose Watch"
    url: "https://docs.docker.com/compose/how-tos/file-watch/"
videos:
  - title: "Docker Compose (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+docker+compose"
    channel: "Xavki"
    lang: fr
  - title: "Docker Compose tutorial (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+docker+compose+tutorial"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Avec depends_on: db: condition: service_started, relay attend-il que PostgreSQL accepte les connexions ?"
    options: ["Oui", "Non : il attend seulement que le conteneur db soit démarré ; il faut service_healthy et un healthcheck sur db", "Oui, si restart est défini", "Compose n'a pas de depends_on"]
    answer: 1
    explain: "Un conteneur démarré n'est pas un service prêt. service_healthy attend que le healthcheck de db passe à healthy."
  - q: "Un fichier .env à côté de compose.yaml contient TAG=1.2. Que se passe-t-il ?"
    options: ["TAG est injecté dans tous les conteneurs", "TAG sert à l'interpolation de ${TAG} dans compose.yaml, sans être injecté dans les conteneurs", "Rien, il faut --env-file", "Compose refuse de démarrer"]
    answer: 1
    explain: "Le .env du projet alimente l'interpolation. Pour injecter des variables dans un conteneur, utilise environment ou env_file dans le service."
  - q: "Que fait docker compose up quand un fichier compose.override.yaml existe ?"
    options: ["Il l'ignore", "Il le fusionne automatiquement par-dessus compose.yaml", "Il l'utilise à la place de compose.yaml", "Il demande confirmation"]
    answer: 1
    explain: "Sans option -f, Compose charge compose.yaml puis compose.override.yaml. Avec -f, seuls les fichiers indiqués sont chargés, dans l'ordre."
  - q: "Quelle commande affiche la configuration finale, après fusion et interpolation ?"
    options: ["docker compose ps", "docker compose config", "docker compose ls", "docker compose top"]
    answer: 1
    explain: "docker compose config valide le modèle et affiche le résultat normalisé. Indispensable pour vérifier une surcharge ou une variable manquante."
---

## Le problème de départ

Le lab précédent demandait une dizaine de commandes, dans un ordre précis, avec des options à recopier sans faute. Ajoute Redis, un reverse proxy et des variables par environnement, et le script devient ingérable. **Compose** décrit la stack de façon déclarative dans un fichier YAML versionné : `docker compose up -d` crée ce qui manque, met à jour ce qui a changé et laisse le reste tel quel.

## Compose aujourd'hui

- La commande est `docker compose` (plugin v2, écrit en Go). L'ancien `docker-compose` en Python est abandonné.
- Le format est la **Compose Specification**, ouverte. Le champ `version:` en tête de fichier est obsolète : supprime-le, il ne déclenche plus qu'un avertissement.
- Le fichier par défaut s'appelle `compose.yaml` (`docker-compose.yml` est encore accepté).
- Le **nom du projet** (par défaut le nom du dossier) préfixe tout ce qui est créé : `monprojet-db-1`, `monprojet_default`, `monprojet_pgdata`.

## Le modèle mental : un fichier, trois types de ressources

```yaml
name: relay

services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: relay
      POSTGRES_DB: relay
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?POSTGRES_PASSWORD manquant dans .env}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U relay -d relay"]
      interval: 5s
      timeout: 3s
      retries: 10
      start_period: 10s
    networks: [backend]
    restart: unless-stopped

  relay:
    build:
      context: ./relay
    image: ghcr.io/${GH_USER:-moi}/relay:${TAG:-dev}
    environment:
      APP_VERSION: ${TAG:-dev}
      DATABASE_URL: postgresql://relay:${POSTGRES_PASSWORD}@db:5432/relay
      LOG_LEVEL: info
    ports:
      - "127.0.0.1:8080:8080"
    depends_on:
      db:
        condition: service_healthy
        restart: true
    networks: [backend]
    restart: unless-stopped

volumes:
  pgdata:

networks:
  backend:
```

Ce fichier remplace intégralement le lab précédent. Compose crée un réseau personnalisé par projet (DNS par nom de **service** : `db` se résout), les volumes nommés déclarés, puis les conteneurs dans l'ordre des dépendances.

| Clé de service | Équivalent CLI |
|---|---|
| `image` | nom de l'image |
| `build` | `docker build` (contexte, `dockerfile`, `args`, `target`) |
| `ports` | `-p` |
| `environment`, `env_file` | `-e`, `--env-file` |
| `volumes` | `-v` / `--mount` |
| `networks` | `--network` (plusieurs possibles) |
| `restart` | `--restart` |
| `healthcheck` | `--health-*` (surcharge celui de l'image) |
| `deploy.resources.limits` | `--memory`, `--cpus` |
| `user`, `read_only`, `cap_drop` | `--user`, `--read-only`, `--cap-drop` |

## Les commandes du quotidien

```bash
docker compose config              # valide, fusionne et affiche le modèle final
docker compose up -d --build       # construit si besoin, crée et démarre
docker compose ps                  # état et santé des services
docker compose logs -f relay       # logs d'un service
docker compose exec db psql -U relay
docker compose run --rm relay python -m pytest   # conteneur ponctuel
docker compose restart relay
docker compose pull                # met à jour les images distantes
docker compose down                # supprime conteneurs et réseaux (garde les volumes)
docker compose down -v             # supprime AUSSI les volumes : données perdues
```

## depends_on : démarré n'est pas prêt

`depends_on` sous sa forme courte (`depends_on: [db]`) n'attend que la **création** du conteneur. PostgreSQL met plusieurs secondes à être prêt, et relay plante au démarrage. La forme longue accepte trois conditions :

| Condition | Attend que… |
|---|---|
| `service_started` | le conteneur soit démarré (défaut) |
| `service_healthy` | le healthcheck de la dépendance soit `healthy` |
| `service_completed_successfully` | la dépendance se termine avec le code 0 (migrations, initialisation) |

`restart: true` sous une dépendance redémarre le service dépendant quand Compose redémarre la dépendance (par exemple après une mise à jour de `db`). Pour une migration de schéma, un service dédié est un motif classique :

```yaml
  migrate:
    image: ghcr.io/${GH_USER:-moi}/relay:${TAG:-dev}
    command: ["python", "-m", "relay.migrate"]
    depends_on:
      db: { condition: service_healthy }
  relay:
    depends_on:
      migrate: { condition: service_completed_successfully }
```

> [!IMPORTANT]
> `depends_on` ne joue qu'au démarrage piloté par Compose. Si la base tombe plus tard, ton application doit savoir se reconnecter. Les conditions d'ordre ne remplacent pas une application résiliente.

## Variables : .env, environment, env_file

Deux mécanismes distincts, souvent confondus :

```text
 .env (projet) ──interpolation──▶ ${VAR} dans compose.yaml      (côté Compose)
 environment / env_file ─────────▶ variables DANS le conteneur   (côté application)
```

```bash
cat .env
# POSTGRES_PASSWORD=change-moi
# TAG=0.3.0
# GH_USER=mon-pseudo
docker compose config | grep -E 'image|APP_VERSION'
```

Syntaxes d'interpolation : `${VAR}`, `${VAR:-défaut}` (si vide ou absente), `${VAR:?message}` (erreur bloquante si absente), `$$` pour un `$` littéral. Ordre de priorité : variables de ton shell, puis `.env`, puis valeurs par défaut.

`env_file` charge un fichier dans le conteneur, pratique pour de nombreuses variables applicatives :

```yaml
    env_file:
      - path: ./relay.env
        required: false
```

Committe un `.env.example` documenté, jamais le `.env`. Pour des secrets plus sensibles, la clé `secrets` monte un fichier en lecture seule dans `/run/secrets/<nom>` au lieu d'une variable visible avec `docker inspect` :

```yaml
services:
  db:
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets: [db_password]
secrets:
  db_password:
    file: ./secrets/db_password.txt
```

L'image postgres sait lire les variables suffixées `_FILE`. Ton application doit, elle aussi, savoir lire un fichier.

## Profils : des services optionnels

```yaml
  adminer:
    image: adminer
    ports: ["127.0.0.1:8081:8080"]
    profiles: [debug]
```

Un service doté d'un profil n'est démarré que si le profil est activé : `docker compose --profile debug up -d` (ou `COMPOSE_PROFILES=debug`). Idéal pour les outils d'administration, les générateurs de charge ou les outils de test qu'on ne veut pas en permanence.

## Surcharges et environnements

Compose fusionne plusieurs fichiers : les valeurs scalaires sont remplacées, les listes comme `ports` sont combinées.

```text
 compose.yaml            ← base commune, versionnée
 compose.override.yaml   ← chargé automatiquement : confort de développement
 compose.prod.yaml       ← chargé explicitement avec -f
```

```yaml
# compose.override.yaml — développement
services:
  relay:
    environment:
      LOG_LEVEL: debug
    volumes:
      - ./relay/relay:/app/relay:ro
```

```bash
docker compose up -d                                         # base + override
docker compose -f compose.yaml -f compose.prod.yaml up -d    # base + prod, sans override
docker compose -f compose.yaml -f compose.prod.yaml config   # toujours vérifier le résultat
```

Pour factoriser, les champs d'extension `x-` combinés aux ancres YAML évitent la répétition :

```yaml
x-defaults: &defaults
  restart: unless-stopped
  logging:
    driver: json-file
    options: { max-size: "10m", max-file: "3" }

services:
  relay:
    <<: *defaults
    image: ghcr.io/moi/relay:dev
```

La clé de premier niveau `include` importe d'autres fichiers Compose complets, utile pour assembler des briques maintenues par des équipes différentes.

## compose watch : la boucle de développement

Plutôt qu'un bind mount, `develop.watch` synchronise les fichiers modifiés vers le conteneur, ou reconstruit l'image quand c'est nécessaire :

```yaml
  relay:
    build: ./relay
    develop:
      watch:
        - action: sync+restart
          path: ./relay/relay
          target: /app/relay
        - action: rebuild
          path: ./relay/requirements.txt
```

```bash
docker compose watch          # ou : docker compose up --watch
```

| Action | Effet |
|---|---|
| `sync` | Copie les fichiers dans le conteneur (rechargement à chaud géré par l'application) |
| `sync+restart` | Copie puis redémarre le conteneur |
| `rebuild` | Reconstruit l'image et recrée le conteneur |

## Les pièges classiques

- **`container_name` fixé** : empêche `--scale` et provoque des conflits entre projets. Laisse Compose nommer.
- **Ports publiés sur toutes les interfaces** en développement sur un portable connecté au Wi-Fi d'un café. Préfixe par `127.0.0.1:`.
- **Modifier `.env` sans relancer `up -d`** : Compose ne recrée que les services dont la configuration finale a changé, mais il faut relancer la commande.
- **YAML** : `ports: - 22:22` peut être interprété comme un nombre en base 60 par certains parseurs YAML 1.1. Mets toujours les ports entre guillemets.

## À retenir

- `compose.yaml` décrit services, réseaux et volumes ; `docker compose up -d` converge vers cet état.
- Utilise `depends_on` avec `condition: service_healthy` et un vrai healthcheck sur la dépendance.
- `.env` sert à l'interpolation du fichier ; `environment`, `env_file` et `secrets` alimentent le conteneur.
- Surcharges (`compose.override.yaml`, `-f`) et profils adaptent une même base à chaque environnement.
- `docker compose config` est ton meilleur ami pour vérifier ce qui sera réellement appliqué.
