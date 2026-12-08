---
title: "Lab — relay et PostgreSQL : réseau dédié et volume persistant"
description: "Brancher relay sur une vraie base PostgreSQL avec uniquement la CLI Docker : réseau personnalisé, résolution DNS, volume nommé, readiness, puis test de persistance en détruisant les conteneurs."
track: docker
order: 10
kind: lab
level: intermediaire
duration: 60
objectives:
  - "Créer un réseau personnalisé et y connecter une application et sa base"
  - "Persister les données PostgreSQL dans un volume nommé"
  - "Configurer relay par variables d'environnement (DATABASE_URL)"
  - "Prouver la persistance en détruisant et recréant tous les conteneurs"
  - "Sauvegarder la base avec pg_dump"
prerequisites:
  - "docker/06-lab-conteneuriser-relay"
  - "docker/08-volumes"
  - "docker/09-reseaux"
environment:
  name: "Docker local (Engine ou Desktop) ou Play with Docker"
  url: "https://labs.play-with-docker.com/"
  note: "Gratuit. Il te faut l'image relay:dev construite au lab précédent (reconstruis-la si besoin)."
tasks:
  - title: "Créer le réseau relay-net et le volume relay-pgdata"
  - title: "Démarrer PostgreSQL sans publier son port et attendre qu'il soit prêt"
  - title: "Démarrer relay avec DATABASE_URL et vérifier /readyz"
  - title: "Créer des notes et les retrouver dans PostgreSQL avec psql"
  - title: "Détruire et recréer les deux conteneurs puis vérifier que les notes sont toujours là"
  - title: "Sauvegarder la base avec pg_dump"
quiz:
  - q: "Dans DATABASE_URL, pourquoi utiliser l'hôte db et pas localhost ?"
    options: ["localhost est interdit par PostgreSQL", "Dans le conteneur relay, localhost désigne relay lui-même ; db est résolu par le DNS du réseau personnalisé", "db est plus rapide", "Parce que le port est publié"]
    answer: 1
    explain: "Chaque conteneur a son propre namespace réseau. Le nom du conteneur db est résolu en son IP sur le réseau relay-net."
  - q: "Pourquoi ne pas publier le port 5432 de PostgreSQL ?"
    options: ["relay ne pourrait plus s'y connecter", "relay le joint par le réseau interne ; publier exposerait la base hors de Docker sans aucune nécessité", "PostgreSQL refuse les ports publiés", "C'est obligatoire de le publier"]
    answer: 1
    explain: "Entre conteneurs d'un même réseau, tous les ports sont accessibles. Publier ne sert qu'aux clients extérieurs, et contourne le pare-feu de l'hôte."
  - q: "Après docker rm -f db et recréation avec le même volume, POSTGRES_PASSWORD est changé. Que se passe-t-il ?"
    options: ["Le nouveau mot de passe est appliqué", "Rien : les variables POSTGRES_* ne servent qu'à l'initialisation d'un répertoire de données vide ; l'ancien mot de passe reste valable", "La base est effacée", "Le conteneur refuse de démarrer"]
    answer: 1
    explain: "Le script d'entrée de l'image n'initialise la base que si le volume est vide. Pour changer un mot de passe ensuite, il faut un ALTER USER."
sources:
  - title: "Les réseaux Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/network/"
    author: "Stéphane Robert"
  - title: "Image officielle postgres (Docker Hub)"
    url: "https://hub.docker.com/_/postgres"
  - title: "Docker Docs — Volumes"
    url: "https://docs.docker.com/engine/storage/volumes/"
  - title: "Docker Docs — Bridge network driver"
    url: "https://docs.docker.com/engine/network/drivers/bridge/"
videos:
  - title: "Docker PostgreSQL avec volume (recherche)"
    url: "https://www.youtube.com/results?search_query=docker+postgresql+volume+persistance+tutoriel"
    lang: fr
  - title: "Docker networks and volumes hands-on (search)"
    url: "https://www.youtube.com/results?search_query=docker+network+volume+postgres+hands+on"
    lang: en
---

## Contexte

Jusqu'ici, relay garde ses notes en mémoire : un redémarrage et tout disparaît. Dès que `DATABASE_URL` est défini, relay les stocke dans PostgreSQL et `GET /readyz` vérifie la connexion à la base. Tu vas assembler les deux conteneurs **à la main**, sans Compose, pour voir chaque brique : réseau, DNS, volume, variables d'environnement, ordre de démarrage. Le lab suivant sur Compose automatisera exactement ce que tu fais ici.

```text
  hôte :8080 ──▶ [ relay ]  ──── relay-net (DNS) ────▶ [ db : postgres:16-alpine ]
                 relay:dev                                  │
                                                            ▼
                                                   volume relay-pgdata
```

Vérifie que l'image est disponible :

```bash
docker image ls relay
# Si elle manque : cd ~/code/devops-journey/relay && docker build -t relay:dev .
```

## Étape 1 — Réseau et volume

```bash
docker network create relay-net
docker volume create relay-pgdata
docker network ls --filter name=relay-net
docker volume inspect relay-pgdata --format '{{.Mountpoint}}'
```

## Étape 2 — PostgreSQL

```bash
docker run -d --name db \
  --network relay-net \
  --restart unless-stopped \
  -e POSTGRES_USER=relay \
  -e POSTGRES_PASSWORD=relay-lab-pw \
  -e POSTGRES_DB=relay \
  -v relay-pgdata:/var/lib/postgresql/data \
  postgres:16-alpine
```

Aucun `-p` : la base n'est joignable que depuis `relay-net`. Au premier démarrage, l'image initialise le répertoire de données (vide) puis redémarre le serveur. Attends qu'il soit prêt :

```bash
until docker exec db pg_isready -U relay -d relay; do sleep 1; done
# /var/run/postgresql:5432 - accepting connections
docker logs db 2>&1 | tail -5
```

> [!NOTE]
> L'image est épinglée en version 16. À partir de la version 18, l'image officielle range les données dans un sous-dossier versionné et recommande de monter le volume sur `/var/lib/postgresql`. Si tu changes de version majeure, lis la documentation de l'image avant de monter un volume existant.

## Étape 3 — relay connecté à la base

```bash
docker run -d --name relay \
  --network relay-net \
  --restart unless-stopped \
  -p 8080:8080 \
  -e APP_VERSION=0.2.0 \
  -e DATABASE_URL=postgresql://relay:relay-lab-pw@db:5432/relay \
  relay:dev

docker logs relay
curl -s -w '\n%{http_code}\n' http://localhost:8080/readyz     # 200 : la base répond
curl -s http://localhost:8080/ | jq .
```

Vérifie la résolution DNS depuis le namespace réseau de relay :

```bash
docker run --rm --network container:relay nicolaka/netshoot dig +short db
docker run --rm --network container:relay nicolaka/netshoot nc -zv db 5432
```

## Étape 4 — Écrire et lire des notes

```bash
for t in "acheter du café" "relire la leçon réseau" "tester la persistance"; do
  curl -s -X POST http://localhost:8080/api/notes \
    -H 'Content-Type: application/json' \
    -d "{\"text\": \"$t\"}"
  echo
done
curl -s http://localhost:8080/api/notes | jq .
```

Regarde ce que relay a écrit dans PostgreSQL :

```bash
docker exec -it db psql -U relay -d relay -c '\dt'
docker exec -it db psql -U relay -d relay -c 'SELECT * FROM notes;'
```

Le nom exact de la table et des colonnes est défini par relay (consulte son README si `notes` n'existe pas : `\dt` liste les tables).

## Étape 5 — Le test de persistance

Détruis **tout** sauf le volume et le réseau :

```bash
docker rm -f relay db
docker ps -a --filter name=relay --filter name=db     # plus rien
docker volume ls --filter name=relay-pgdata          # toujours là
```

Recrée les deux conteneurs avec exactement les mêmes commandes qu'aux étapes 2 et 3 (flèche haut dans ton historique), attends `pg_isready`, puis :

```bash
curl -s http://localhost:8080/api/notes | jq 'length'     # 3 (ou plus)
docker logs db 2>&1 | grep -i "skipping initialization"
# PostgreSQL Database directory appears to contain a database; Skipping initialization
```

Ce message prouve que le volume a été réutilisé tel quel. Essaie maintenant de redémarrer relay **avant** la base pour observer la readiness :

```bash
docker stop db
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/readyz   # 503 (ou autre erreur) : base absente
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/healthz  # 200 : le processus est vivant
docker start db
until docker exec db pg_isready -U relay -d relay -q; do sleep 1; done
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/readyz   # 200
```

C'est toute la différence entre *liveness* (le processus tourne) et *readiness* (il peut servir du trafic), que Kubernetes exploitera plus tard.

## Étape 6 — Sauvegarde

```bash
mkdir -p ~/code/devops-journey/backups
docker exec db pg_dump -U relay -d relay -Fc > ~/code/devops-journey/backups/relay-$(date +%F).pgdump
ls -lh ~/code/devops-journey/backups/
# Contrôle : lister le contenu du dump
docker exec -i db pg_restore --list < ~/code/devops-journey/backups/relay-$(date +%F).pgdump | head
```

> [!WARNING]
> Ne committe pas les dumps : ajoute `backups/` à ton `.gitignore`. Une sauvegarde contient des données, parfois personnelles.

Consigne dans ton dépôt un script `relay/run-local.sh` qui contient les commandes des étapes 1 à 3 ; il servira de comparaison avec le fichier Compose du lab suivant.

## Vérification

```bash
docker network inspect relay-net --format '{{range .Containers}}{{.Name}} {{end}}'   # relay db
docker inspect -f '{{range .Mounts}}{{.Name}} -> {{.Destination}}{{end}}' db         # relay-pgdata -> /var/lib/postgresql/data
docker port db                                                                     # (vide : aucun port publié)
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/readyz              # 200
curl -s http://localhost:8080/api/notes | jq 'length'                              # >= 3 après recréation
```

<details>
<summary>Solution : script run-local.sh</summary>

```bash
#!/usr/bin/env bash
set -euo pipefail
docker network create relay-net 2>/dev/null || true
docker volume create relay-pgdata >/dev/null
docker run -d --name db --network relay-net --restart unless-stopped \
  -e POSTGRES_USER=relay -e POSTGRES_PASSWORD="${POSTGRES_PASSWORD:?définis POSTGRES_PASSWORD}" -e POSTGRES_DB=relay \
  -v relay-pgdata:/var/lib/postgresql/data postgres:16-alpine
until docker exec db pg_isready -U relay -d relay -q; do sleep 1; done
docker run -d --name relay --network relay-net --restart unless-stopped -p 8080:8080 \
  -e APP_VERSION=0.2.0 -e DATABASE_URL="postgresql://relay:${POSTGRES_PASSWORD}@db:5432/relay" relay:dev
```

Le mot de passe vient de l'environnement et n'est pas écrit dans le script versionné.

</details>

<details>
<summary>Dépannage : relay redémarre en boucle ou /readyz renvoie une erreur</summary>

1. `docker logs relay` : une erreur d'authentification indique un mot de passe différent de celui avec lequel le volume a été **initialisé** (les variables `POSTGRES_*` sont ignorées si le volume contient déjà une base).
2. `could not translate host name "db"` : relay n'est pas sur `relay-net`. Vérifie avec `docker inspect -f '{{json .NetworkSettings.Networks}}' relay | jq 'keys'`.
3. Pilote manquant (`No module named psycopg...`) : les dépendances PostgreSQL de relay ne sont pas dans l'image ; vérifie `requirements.txt` et reconstruis.
4. Pour repartir de zéro : `docker rm -f relay db && docker volume rm relay-pgdata`.

</details>

<details>
<summary>Dépannage : « network relay-net not found » ou « volume in use »</summary>

Un `docker network rm` ou `docker volume rm` échoue tant qu'un conteneur, même arrêté, les utilise. Liste-les avec `docker ps -a --filter network=relay-net` et `docker ps -a --filter volume=relay-pgdata`.

</details>

## Pour aller plus loin

- Ajoute `--internal` à un second réseau `relay-db` réservé à la base, et connecte relay aux deux réseaux : la base n'a alors plus aucun accès à Internet.
- Restaure ton dump dans un nouveau volume et une seconde instance `db2` avec `pg_restore`.
- Nettoie en fin de lab : `docker rm -f relay db && docker network rm relay-net` (garde le volume si tu veux réutiliser les données).
