---
title: "Lab — Stack complète avec Compose : relay, PostgreSQL, Redis et Nginx"
description: "Monter avec Compose relay derrière un reverse proxy Nginx, avec PostgreSQL et Redis sur un réseau interne, des healthchecks partout, des secrets dans .env, plusieurs instances et une publication sur GitHub."
track: docker
order: 12
kind: lab
level: avance
duration: 90
objectives:
  - "Écrire un compose.yaml multi-services avec healthchecks et dépendances conditionnelles"
  - "Placer un reverse proxy Nginx devant l'application et ne publier que lui"
  - "Séparer réseau public et réseau interne"
  - "Gérer la configuration par .env sans committer de secret"
  - "Multiplier les instances de relay et observer la répartition de charge"
prerequisites:
  - "docker/11-docker-compose"
environment:
  name: "Docker local (Engine ou Desktop, plugin compose v2) ou Play with Docker"
  url: "https://labs.play-with-docker.com/"
  note: "Gratuit. Vérifie que docker compose version répond. Sur Play with Docker, le port 8080 apparaît en lien en haut de la page."
tasks:
  - title: "Préparer l'arborescence du projet stack/ et le fichier .env"
  - title: "Écrire la configuration Nginx de reverse proxy"
  - title: "Écrire compose.yaml avec quatre services, deux réseaux et deux volumes"
  - title: "Démarrer la stack et attendre que tout soit healthy"
  - title: "Tester notes, compteur Redis et métriques à travers Nginx"
  - title: "Passer relay à trois instances et observer la répartition"
  - title: "Pousser compose.yaml, nginx.conf et .env.example sur GitHub"
quiz:
  - q: "Pourquoi seul le service nginx publie-t-il un port ?"
    options: ["Compose n'autorise qu'un port publié", "C'est le seul point d'entrée voulu ; relay, PostgreSQL et Redis restent joignables uniquement sur les réseaux internes", "Nginx est plus rapide", "Pour économiser des ports"]
    answer: 1
    explain: "Réduire la surface exposée : un seul port publié, derrière lequel on peut ajouter TLS, limites de débit et en-têtes de sécurité."
  - q: "Après docker compose up -d --scale relay=3, Nginx n'envoie toujours le trafic qu'à une seule instance. Pourquoi ?"
    options: ["Le DNS de Docker ne gère pas plusieurs instances", "Nginx a résolu le nom relay au démarrage ; il faut le recharger pour qu'il prenne en compte les nouvelles adresses", "Il faut un réseau overlay", "Redis bloque la répartition"]
    answer: 1
    explain: "Un upstream nommé est résolu au chargement de la configuration. Après un nginx -s reload, les trois adresses renvoyées par le DNS sont utilisées en round-robin."
  - q: "Que doit contenir le dépôt Git parmi ces fichiers ?"
    options: [".env avec les vrais mots de passe", "compose.yaml, nginx.conf et .env.example ; .env est listé dans .gitignore", "Le dossier du volume PostgreSQL", "Rien, Compose ne se versionne pas"]
    answer: 1
    explain: "La description de l'infrastructure se versionne. Les valeurs secrètes restent hors du dépôt ; .env.example documente les variables attendues."
sources:
  - title: "Docker Compose"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/docker-compose/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Compose file reference"
    url: "https://docs.docker.com/reference/compose-file/"
  - title: "Nginx — Reverse proxy (documentation officielle)"
    url: "https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/"
  - title: "Image officielle redis (Docker Hub)"
    url: "https://hub.docker.com/_/redis"
videos:
  - title: "Docker Compose stack complète avec Nginx (recherche)"
    url: "https://www.youtube.com/results?search_query=docker+compose+nginx+reverse+proxy+postgres+redis"
    lang: fr
  - title: "Docker Compose full stack tutorial (search)"
    url: "https://www.youtube.com/results?search_query=docker+compose+full+stack+nginx+postgres+redis+tutorial"
    lang: en
---

## Contexte

Tu vas monter la version « production miniature » de relay :

```text
                    ┌──────────────── réseau frontend ───────────────┐
 navigateur ──:8080─▶ nginx (reverse proxy) ──▶ relay (×1 puis ×3)    │
                    └─────────────────────────────┬──────────────────┘
                                ┌──── réseau backend (internal) ────┐
                                │   relay ──▶ db (PostgreSQL)       │
                                │   relay ──▶ redis (compteur)      │
                                └───────────────────────────────────┘
                     volumes : pgdata, redisdata
```

Règles de conception : un seul port publié (Nginx), base et cache sur un réseau `internal` sans accès Internet, un healthcheck sur chaque service, et un démarrage ordonné par les conditions de santé. Compte une heure et demie.

## Étape 1 — Arborescence et .env

Le projet vit dans ton dépôt, à côté du code de relay :

```bash
cd ~/code/devops-journey
mkdir -p stack/nginx
cd stack
```

Variables du projet. Génère un vrai mot de passe plutôt que d'en inventer un :

```bash
cat > .env.example <<'EOF'
# Copier en .env puis remplir. Ne jamais committer .env.
COMPOSE_PROJECT_NAME=relay
TAG=0.3.0
POSTGRES_USER=relay
POSTGRES_DB=relay
POSTGRES_PASSWORD=
HTTP_PORT=8080
EOF

cp .env.example .env
sed -i.bak "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 16)|" .env && rm .env.bak
grep POSTGRES_PASSWORD .env | cut -c1-25

printf '.env\n*.bak\n' >> ../.gitignore
```

## Étape 2 — Le reverse proxy Nginx

```bash
cat > nginx/default.conf <<'EOF'
upstream relay_upstream {
    server relay:8080;
    keepalive 16;
}

server {
    listen 80;
    server_name _;

    # Santé de Nginx lui-même, sans dépendre de relay
    location = /nginx-health {
        access_log off;
        return 200 "ok\n";
    }

    location / {
        proxy_pass http://relay_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 2s;
        proxy_read_timeout 10s;
    }
}
EOF
```

Le nom `relay` est résolu par le DNS de Docker quand Nginx charge sa configuration. S'il est introuvable à ce moment-là, Nginx refuse de démarrer : d'où la dépendance sur la santé de relay à l'étape suivante.

## Étape 3 — compose.yaml

```bash
cat > compose.yaml <<'EOF'
name: ${COMPOSE_PROJECT_NAME:-relay}

x-restart: &restart
  restart: unless-stopped

services:
  db:
    <<: *restart
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-relay}
      POSTGRES_DB: ${POSTGRES_DB:-relay}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?définis POSTGRES_PASSWORD dans .env}
    volumes:
      - pgdata:/var/lib/postgresql/data
    networks: [backend]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 5s
      timeout: 3s
      retries: 10
      start_period: 15s

  redis:
    <<: *restart
    image: redis:7-alpine
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - redisdata:/data
    networks: [backend]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 10

  relay:
    <<: *restart
    build:
      context: ../relay
    image: relay:${TAG:-dev}
    environment:
      APP_VERSION: ${TAG:-dev}
      DATABASE_URL: postgresql://${POSTGRES_USER:-relay}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB:-relay}
      REDIS_URL: redis://redis:6379/0
      LOG_LEVEL: info
    networks: [backend, frontend]
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/readyz', timeout=2)"]
      interval: 10s
      timeout: 3s
      retries: 3
      start_period: 15s
    deploy:
      resources:
        limits:
          memory: 256M
          cpus: "0.50"

  nginx:
    <<: *restart
    image: nginx:1.27-alpine
    ports:
      - "${HTTP_PORT:-8080}:80"
    volumes:
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
    networks: [frontend]
    depends_on:
      relay:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1/nginx-health"]
      interval: 10s
      timeout: 3s
      retries: 3

volumes:
  pgdata:
  redisdata:

networks:
  frontend:
  backend:
    internal: true
EOF
```

Points à comprendre avant de lancer :

- `$${POSTGRES_USER}` : le double `$` empêche Compose d'interpoler ; c'est le shell **du conteneur** qui développe la variable.
- Le healthcheck de relay vise `/readyz` : relay n'est déclaré sain que si la base répond, et Nginx n'est démarré qu'à ce moment-là.
- `backend` est `internal` : ni la base ni Redis ne peuvent sortir sur Internet. relay est sur les deux réseaux, Nginx seulement sur `frontend` : il ne peut pas joindre la base.
- `build` et `image` ensemble : Compose construit l'image depuis `../relay` et la tague `relay:0.3.0`.

```bash
docker compose config --quiet && echo "compose.yaml valide"
docker compose config | grep -A3 'DATABASE_URL' | head -3     # vérifie l'interpolation (attention, affiche le secret)
```

## Étape 4 — Démarrer

```bash
docker compose up -d --build
docker compose ps
# NAME             SERVICE  STATUS                    PORTS
# relay-db-1       db       Up 20 seconds (healthy)
# relay-redis-1    redis    Up 20 seconds (healthy)
# relay-relay-1    relay    Up 12 seconds (healthy)
# relay-nginx-1    nginx    Up 2 seconds (health: starting)   0.0.0.0:8080->80/tcp
```

Observe l'ordre de démarrage dans les événements, depuis un second terminal, en relançant la stack :

```bash
docker compose down && docker compose up -d
docker compose events --json | jq -r '[.time, .service, .action] | @tsv'
```

## Étape 5 — Tester à travers le proxy

```bash
curl -s http://localhost:8080/ | jq .
curl -s http://localhost:8080/nginx-health
curl -s -X POST http://localhost:8080/api/notes -H 'Content-Type: application/json' -d '{"text": "via nginx"}'
curl -s http://localhost:8080/api/notes | jq .
for i in 1 2 3; do curl -s http://localhost:8080/ > /dev/null; done
docker compose exec redis redis-cli --scan        # clés écrites par relay (compteur de visites)
curl -s http://localhost:8080/metrics | grep -E '^relay_http_requests_total' | head
docker compose logs --tail 5 nginx relay
```

Vérifie l'isolation réseau :

```bash
docker compose exec nginx wget -qO- -T 2 http://db:5432 2>&1 | head -1   # « bad address 'db' » : nginx ne voit pas le backend
docker compose exec db wget -qO- -T 3 https://example.com 2>&1 | head -1 # échec : backend est internal
```

## Étape 6 — Trois instances de relay

```bash
docker compose up -d --scale relay=3
docker compose ps relay
docker compose exec nginx nslookup relay 127.0.0.11      # trois adresses
for i in $(seq 6); do curl -s http://localhost:8080/ | jq -r .hostname; done
```

Si un seul hostname revient, c'est que Nginx a résolu `relay` au démarrage, quand il n'y avait qu'une instance. Recharge sa configuration :

```bash
docker compose exec nginx nginx -s reload
for i in $(seq 6); do curl -s http://localhost:8080/ | jq -r .hostname; done   # les trois alternent
```

Tue brutalement une instance et vérifie que le service continue :

```bash
docker kill relay-relay-2
for i in $(seq 6); do curl -s -o /dev/null -w '%{http_code} ' http://localhost:8080/; done; echo
# 200 partout : Nginx bascule sur une autre instance quand la connexion échoue (proxy_next_upstream)
docker compose ps -a relay                 # relay-relay-2 est « exited » : un kill manuel n'est pas relancé
docker compose up -d --scale relay=3       # Compose recrée l'état voulu
docker compose up -d --scale relay=1
```

## Étape 7 — Publier sur GitHub

```bash
cd ~/code/devops-journey
git status --short stack/          # .env ne doit PAS apparaître
git add stack/compose.yaml stack/nginx/default.conf stack/.env.example .gitignore
git commit -m "feat(stack): relay + postgres + redis behind nginx with compose"
git push
```

Ajoute un `stack/README.md` court : prérequis, `cp .env.example .env`, commande de démarrage, URL de test.

## Vérification

```bash
cd ~/code/devops-journey/stack
docker compose ps --format '{{.Service}} {{.Health}}'            # quatre lignes « healthy »
docker compose ps --format '{{.Service}} {{.Ports}}' | grep -c '8080->'  # 1 : seul nginx publie
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/readyz         # 200
docker compose down && docker compose up -d && sleep 30
curl -s http://localhost:8080/api/notes | jq 'length'                         # les notes ont survécu
git -C .. ls-files stack | grep -c '\.env$'                                   # 0
```

<details>
<summary>Solution : pourquoi « relay » reste unhealthy alors que / répond</summary>

Le healthcheck interroge `/readyz`, qui échoue si la base ou Redis ne répondent pas. Inspecte le détail :

```bash
docker inspect -f '{{json .State.Health.Log}}' relay-relay-1 | jq '.[-1]'
docker compose logs relay | tail -20
```

Cause fréquente : `.env` modifié après l'initialisation du volume `pgdata`. Le mot de passe stocké dans la base est celui du premier démarrage. Soit tu remets l'ancien, soit tu repars de zéro avec `docker compose down -v` (données perdues).

</details>

<details>
<summary>Dépannage : nginx « host not found in upstream relay »</summary>

Nginx a démarré avant que relay soit sur le réseau `frontend`, ou relay n'y est pas connecté. Vérifie `networks: [backend, frontend]` sur relay et la condition `service_healthy` dans `depends_on` de nginx. Alternative robuste en production : `resolver 127.0.0.11 valid=10s;` et une variable dans `proxy_pass` pour une résolution dynamique.

</details>

<details>
<summary>Dépannage : 502 Bad Gateway</summary>

Nginx répond mais n'arrive pas à joindre relay. `docker compose exec nginx wget -qO- http://relay:8080/healthz` isole le problème : nom introuvable (réseau), connexion refusée (relay arrêté ou mauvais port), ou délai dépassé (relay saturé : regarde `docker stats`).

</details>

## Pour aller plus loin

- Ajoute un profil `debug` avec Adminer sur `127.0.0.1:8081`, joignable seulement sur demande.
- Remplace le mot de passe en variable par un secret Compose (`POSTGRES_PASSWORD_FILE`).
- Ajoute TLS sur Nginx avec un certificat auto-signé généré par `openssl`, et une redirection HTTP vers HTTPS.
- Écris un `compose.prod.yaml` qui retire `build`, utilise `image: ghcr.io/<pseudo>/relay:${TAG}` et ajoute `read_only: true` à relay.
