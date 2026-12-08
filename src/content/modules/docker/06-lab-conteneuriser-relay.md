---
title: "Lab — Conteneuriser l'application relay"
description: "Écrire pas à pas le Dockerfile de relay : base slim, cache des dépendances, utilisateur non root, healthcheck sans curl, puis construire, lancer, vérifier et passer le tout au linter hadolint."
track: docker
order: 6
kind: lab
level: intermediaire
duration: 75
objectives:
  - "Écrire un Dockerfile fonctionnel et lisible pour une API Flask"
  - "Ordonner les instructions pour tirer parti du cache de build"
  - "Faire tourner l'application sous un utilisateur non root"
  - "Déclarer et vérifier un healthcheck"
  - "Corriger les avertissements de hadolint"
prerequisites:
  - "docker/05-dockerfile"
environment:
  name: "Docker local (Engine ou Desktop) ou Play with Docker"
  url: "https://labs.play-with-docker.com/"
  note: "Gratuit. git et curl sont nécessaires ; ils sont présents sur Play with Docker."
tasks:
  - title: "Récupérer le code de relay dans ton dépôt devops-journey"
  - title: "Écrire un .dockerignore et un premier Dockerfile"
  - title: "Construire l'image et observer le cache de build"
  - title: "Lancer relay et appeler /, /healthz et /metrics"
  - title: "Passer en utilisateur non root et ajouter un HEALTHCHECK"
  - title: "Analyser le Dockerfile avec hadolint et corriger les alertes"
  - title: "Committer le Dockerfile et pousser sur GitHub"
quiz:
  - q: "Pourquoi copier requirements.txt et lancer pip install AVANT de copier le code ?"
    options: ["Parce que pip a besoin du code", "Pour que les modifications du code n'invalident pas la couche des dépendances en cache", "Parce que COPY . . est interdit", "Pour réduire le nombre de couches"]
    answer: 1
    explain: "Le cache est invalidé à la première instruction dont les entrées changent, et toutes les suivantes sont rejouées. Les dépendances changent rarement, le code souvent."
  - q: "L'application démarre mais curl localhost:8080 renvoie « Connection reset by peer ». Cause la plus probable ?"
    options: ["Le HEALTHCHECK est mal écrit", "L'application écoute sur 127.0.0.1 à l'intérieur du conteneur au lieu de 0.0.0.0", "L'image est trop grosse", "Il manque EXPOSE"]
    answer: 1
    explain: "Le localhost du conteneur n'est pas celui de l'hôte. Le trafic publié arrive par l'interface eth0 du conteneur : l'application doit écouter sur 0.0.0.0."
  - q: "Que vérifie la règle hadolint DL3008 ?"
    options: ["L'absence de USER", "Que les paquets installés avec apt-get ont une version épinglée", "Que l'image fait moins de 100 Mo", "Que le HEALTHCHECK existe"]
    answer: 1
    explain: "DL3008 signale apt-get install sans version. On l'épingle, ou on l'ignore en connaissance de cause dans .hadolint.yaml."
sources:
  - title: "Écrire un Dockerfile"
    url: "https://www.stephane-robert.info/docs/conteneurs/images-conteneurs/ecrire-dockerfile/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Containerize a Python application"
    url: "https://docs.docker.com/guides/python/containerize/"
  - title: "hadolint — Dockerfile linter"
    url: "https://github.com/hadolint/hadolint"
  - title: "Docker Docs — HEALTHCHECK"
    url: "https://docs.docker.com/reference/dockerfile/#healthcheck"
videos:
  - title: "Dockeriser une application Python Flask (recherche)"
    url: "https://www.youtube.com/results?search_query=dockeriser+application+python+flask"
    lang: fr
  - title: "Docker Python Flask tutorial (search)"
    url: "https://www.youtube.com/results?search_query=dockerize+python+flask+app+tutorial"
    lang: en
---

## Contexte

`relay` est l'API fil rouge de MechOps : une petite application Flask qui expose `GET /` (service, version, hostname), `GET /healthz`, `GET /readyz`, `GET|POST /api/notes` et `GET /metrics`. Elle écoute sur la variable `PORT` (8080 par défaut), écrit ses logs en JSON sur stdout, et garde les notes en mémoire tant que `DATABASE_URL` n'est pas défini.

Ton objectif : une image `relay` qui démarre en une commande, tourne en non root, signale sa santé à Docker et passe le linter. Ce Dockerfile servira dans tous les labs suivants (base de données, Compose, CI, Kubernetes).

## Étape 1 — Récupérer le code

Le code de référence est dans le dépôt MechOps. Copie-le dans ton dépôt de travail :

```bash
cd ~/code
git clone --depth 1 https://github.com/mechwii/mechops.git /tmp/mechops
cp -r /tmp/mechops/workspace/relay ~/code/devops-journey/relay
cd ~/code/devops-journey/relay
ls -la
cat requirements.txt
```

Tu dois voir au minimum `requirements.txt`, le paquet Python `relay/` et le dossier `tests/`. Lis le README de l'application s'il existe : il précise le format exact des notes.

> [!NOTE]
> Sur Play with Docker, il n'y a pas de dépôt `devops-journey` : travaille dans `~/relay` et récupère ton Dockerfile à la fin (copie-colle) pour le committer depuis ton poste.

## Étape 2 — .dockerignore et premier Dockerfile

Tout ce qui est dans le dossier part au builder. Exclus ce qui n'a rien à faire dans l'image :

```bash
cat > .dockerignore <<'EOF'
.git
.gitignore
.venv
venv
__pycache__
*.pyc
.pytest_cache
.coverage
.env
*.md
Dockerfile
.dockerignore
EOF
```

Premier jet, volontairement simple :

```dockerfile
# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY relay/ ./relay/

ENV PORT=8080
EXPOSE 8080

CMD ["python", "-m", "relay"]
```

Enregistre-le sous `Dockerfile`. `PYTHONUNBUFFERED=1` envoie les logs immédiatement sur stdout (sinon `docker logs` reste vide un moment) ; `PYTHONDONTWRITEBYTECODE=1` évite d'écrire des `.pyc` dans la couche du conteneur.

## Étape 3 — Construire et observer le cache

```bash
docker build -t relay:dev .
docker image ls relay
docker history relay:dev
```

Modifie maintenant un fichier de code (ajoute un commentaire dans un `.py` du dossier `relay/`) et reconstruis :

```bash
docker build -t relay:dev . 2>&1 | grep -E 'CACHED|RUN|COPY'
# => CACHED [3/5] COPY requirements.txt .
# => CACHED [4/5] RUN pip install --no-cache-dir -r requirements.txt
# => [5/5] COPY relay/ ./relay/
```

L'installation des dépendances vient du cache : seul le `COPY` du code est rejoué. Inverse l'ordre (`COPY . .` avant `pip install`) pour constater la différence, puis remets l'ordre correct.

## Étape 4 — Lancer et tester

```bash
docker run -d --name relay -p 8080:8080 -e APP_VERSION=0.1.0 relay:dev
docker logs relay
curl -s http://localhost:8080/ | jq .
# { "service": "relay", "version": "0.1.0", "hostname": "<id du conteneur>" }
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/healthz   # 200
curl -s http://localhost:8080/metrics | grep relay_http_requests_total
```

Le champ `hostname` contient l'ID court du conteneur : c'est le namespace UTS à l'œuvre. Crée une note (en mémoire pour l'instant) :

```bash
curl -s -X POST http://localhost:8080/api/notes \
  -H 'Content-Type: application/json' \
  -d '{"text": "première note depuis Docker"}' | jq .
curl -s http://localhost:8080/api/notes | jq .
```

Mesure le temps d'arrêt, puis supprime le conteneur :

```bash
time docker stop relay      # doit être nettement inférieur à 10 s
docker rm relay
```

## Étape 5 — Non root et healthcheck

Vérifie d'abord le problème :

```bash
docker run --rm relay:dev id
# uid=0(root) gid=0(root) groups=0(root)
```

Version finale du Dockerfile :

```dockerfile
# syntax=docker/dockerfile:1
FROM python:3.12-slim

LABEL org.opencontainers.image.title="relay" \
      org.opencontainers.image.source="https://github.com/<ton-pseudo>/devops-journey"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PORT=8080

RUN groupadd --system --gid 10001 relay \
 && useradd --system --uid 10001 --gid relay --no-create-home --shell /usr/sbin/nologin relay

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=relay:relay relay/ ./relay/

USER 10001:10001

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2)"]

CMD ["python", "-m", "relay"]
```

Points clés :

- L'utilisateur est créé **avant** l'installation, mais `USER` vient **après** : pip installe en root dans le site-packages système, puis l'application tourne en `10001`.
- `USER 10001:10001` sous forme numérique : Kubernetes peut vérifier `runAsNonRoot` sans lire `/etc/passwd`.
- Le healthcheck utilise Python, déjà présent : `urlopen` lève une exception (code de sortie 1) sur un refus de connexion ou une réponse HTTP d'erreur.
- Le healthcheck vise le port 8080 en dur : la forme exec ne développe pas `$PORT`. Si tu changes `PORT`, adapte-le.

```bash
docker build -t relay:dev .
docker run -d --name relay -p 8080:8080 relay:dev
docker exec relay id                       # uid=10001(relay) gid=10001(relay)
watch -n 2 docker ps --filter name=relay   # (health: starting) puis (healthy) ; Ctrl+C
docker inspect -f '{{json .State.Health}}' relay | jq '.Status, .Log[-1]'
```

Provoque un état malade pour voir le mécanisme : gèle le processus de l'application depuis l'hôte.

```bash
docker kill --signal SIGSTOP relay
sleep 40; docker ps --filter name=relay              # (unhealthy)
docker kill --signal SIGCONT relay
sleep 15; docker ps --filter name=relay              # de nouveau (healthy)
docker rm -f relay
```

`SIGSTOP` gèle le PID 1 : le port reste ouvert (le noyau accepte encore les connexions) mais plus rien ne répond, les sondes expirent. Le signal doit venir de l'hôte : depuis l'intérieur du conteneur, le noyau ignore les signaux envoyés au PID 1 pour lesquels il n'a pas installé de gestionnaire. Note enfin que Docker se contente d'afficher `unhealthy` sans redémarrer le conteneur.

## Étape 6 — hadolint

hadolint analyse le Dockerfile selon des règles `DLxxxx` et vérifie aussi les scripts `RUN` avec ShellCheck (`SCxxxx`).

```bash
docker run --rm -i hadolint/hadolint < Dockerfile
```

Sur le Dockerfile final, la sortie devrait être vide ou presque. Pour voir des alertes, teste ce mauvais exemple :

```bash
cat > Dockerfile.bad <<'EOF'
FROM python:latest
RUN apt-get update
RUN apt-get install -y curl
RUN cd /app && pip install flask
ADD . /app
CMD python -m relay
EOF
docker run --rm -i hadolint/hadolint < Dockerfile.bad
```

Tu dois voir entre autres : `DL3007` (`latest`), `DL3008` (version apt non épinglée), `DL3009` (listes apt non supprimées), `DL3015` (`--no-install-recommends`), `DL3003` (`cd` au lieu de `WORKDIR`), `DL3013` et `DL3042` (pip non épinglé, cache pip), `DL3020` (`ADD` au lieu de `COPY`), `DL3025` (forme shell pour `CMD`). Supprime `Dockerfile.bad` ensuite.

Pour ajuster les règles au projet, crée `.hadolint.yaml` :

```yaml
failure-threshold: warning
ignored:
  - DL3008
trustedRegistries:
  - docker.io
  - ghcr.io
```

## Étape 7 — Committer

```bash
cd ~/code/devops-journey
git add relay/Dockerfile relay/.dockerignore relay/.hadolint.yaml relay/
git commit -m "feat(relay): add production-ready Dockerfile"
git push
```

## Vérification

```bash
docker run -d --name relay-check -p 8080:8080 -e APP_VERSION=0.1.0 relay:dev
sleep 15
docker inspect -f '{{.State.Health.Status}}' relay-check          # healthy
docker exec relay-check id -u                                     # 10001
curl -s http://localhost:8080/ | jq -r .version                   # 0.1.0
time docker stop relay-check                                      # bien moins de 10 s
docker run --rm -i hadolint/hadolint < Dockerfile && echo "lint OK"
docker rm relay-check
```

<details>
<summary>Solution : .dockerignore et ordre des instructions</summary>

L'ordre gagnant pour une application Python : base, variables d'environnement, création de l'utilisateur, `WORKDIR`, `COPY requirements.txt`, `RUN pip install`, `COPY` du code, `USER`, `EXPOSE`, `HEALTHCHECK`, `CMD`. Ce qui change le moins souvent est en haut. Le `.dockerignore` doit au minimum exclure `.git`, les environnements virtuels, les caches Python et tout fichier `.env`.

</details>

<details>
<summary>Dépannage : « Connection reset by peer » ou « Empty reply from server »</summary>

L'application écoute probablement sur `127.0.0.1` dans le conteneur. Vérifie :

```bash
docker exec relay python -c "print(open('/proc/net/tcp').read())"
# 0100007F:1F90 = 127.0.0.1:8080 (problème) ; 00000000:1F90 = 0.0.0.0:8080 (correct)
```

relay écoute sur toutes les interfaces par défaut ; si tu as modifié le code ou lancé Flask avec `flask run`, ajoute `--host 0.0.0.0`.

</details>

<details>
<summary>Dépannage : « ModuleNotFoundError: No module named relay »</summary>

Le paquet n'a pas été copié au bon endroit, ou `.dockerignore` l'exclut. Inspecte l'image : `docker run --rm --entrypoint ls relay:dev -R /app | head`. Le dossier `/app/relay/` doit contenir `__init__.py` et `__main__.py`.

</details>

<details>
<summary>Dépannage : le healthcheck reste en « starting » puis « unhealthy »</summary>

Lance la commande de healthcheck à la main pour voir l'erreur : `docker exec relay python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz').status)"`. Une erreur `Connection refused` indique un port différent de 8080 (variable `PORT` modifiée).

</details>

## Pour aller plus loin

- Remplace le serveur de développement par un serveur WSGI de production (gunicorn) si relay le propose dans ses dépendances, et compare le temps d'arrêt.
- Lance les tests dans un conteneur : `docker run --rm -v "$PWD":/src -w /src python:3.12-slim sh -c "pip install -q -r requirements.txt pytest && pytest -q"`.
- Mesure la taille de l'image (`docker image ls relay`) : la leçon suivante va la réduire nettement.
