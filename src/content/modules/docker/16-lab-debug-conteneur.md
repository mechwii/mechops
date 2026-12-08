---
title: "Lab — Déboguer des conteneurs en panne"
description: "Cinq conteneurs cassés à diagnostiquer avec méthode : commande introuvable, variable d'environnement manquante, permission refusée, port mal publié et OOMKilled. Logs, inspect, exec, events et netshoot."
track: docker
order: 16
kind: lab
level: avance
duration: 90
objectives:
  - "Appliquer une méthode de diagnostic systématique à un conteneur en échec"
  - "Interpréter les codes de sortie et les champs State de docker inspect"
  - "Suivre les événements du moteur avec docker events"
  - "Déboguer un conteneur qui ne démarre pas en surchargeant son entrypoint"
  - "Corriger durablement chaque panne dans le Dockerfile ou le compose.yaml"
prerequisites:
  - "docker/11-docker-compose"
  - "docker/13-securite-conteneurs"
environment:
  name: "Docker local (Engine ou Desktop, plugin compose v2) ou Play with Docker"
  url: "https://labs.play-with-docker.com/"
  note: "Gratuit. Le lab crée lui-même tous les fichiers cassés ; il te faut environ 500 Mo de disque pour les images de base."
tasks:
  - title: "Générer le projet debug-lab et lancer la stack cassée"
  - title: "Panne 1 — diagnostiquer et corriger la commande introuvable"
  - title: "Panne 2 — diagnostiquer la boucle de redémarrage due à une variable manquante"
  - title: "Panne 3 — corriger le Permission denied sans passer en root"
  - title: "Panne 4 — trouver pourquoi le port publié ne répond pas"
  - title: "Panne 5 — prouver un OOMKilled et dimensionner la limite"
  - title: "Relancer la stack et obtenir cinq services fonctionnels"
quiz:
  - q: "Un conteneur sort avec le code 127. Que faut-il suspecter en premier ?"
    options: ["Un manque de mémoire", "Une commande ou un exécutable introuvable", "Une erreur réseau", "Un arrêt propre"]
    answer: 1
    explain: "127 est le code « command not found » du shell. Un exécutable trouvé mais non exécutable donne 126. 137 correspond à SIGKILL (souvent OOM), 143 à SIGTERM."
  - q: "Comment déboguer un conteneur qui plante immédiatement au démarrage et ne permet donc pas docker exec ?"
    options: ["Impossible", "Relancer l'image avec --entrypoint sh (ou une commande sleep) pour inspecter le système de fichiers et l'environnement", "Supprimer l'image", "Utiliser docker pause"]
    answer: 1
    explain: "On remplace le processus qui plante par un shell ou un sleep : l'image, les variables et les montages sont identiques, et on peut reproduire la commande à la main."
  - q: "curl localhost:8080 renvoie « Connection reset by peer » alors que docker ps montre 0.0.0.0:8080->80/tcp. Que vérifier ?"
    options: ["La version de curl", "Que le processus écoute bien sur le port 80 du conteneur, et sur 0.0.0.0, avec ss ou netstat dans son namespace", "Le DNS de l'hôte", "Le nombre de couches de l'image"]
    answer: 1
    explain: "La publication pointe vers un port du conteneur. Si rien n'y écoute (mauvais port ou écoute limitée à 127.0.0.1), la connexion est rejetée."
  - q: "Quel événement docker events émet-il quand la limite mémoire d'un conteneur est dépassée ?"
    options: ["kill", "oom", "health_status", "destroy"]
    answer: 1
    explain: "L'événement oom précède die. docker inspect confirme ensuite State.OOMKilled=true et ExitCode=137."
sources:
  - title: "La CLI Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/cli/"
    author: "Stéphane Robert"
  - title: "Docker Docs — docker system events"
    url: "https://docs.docker.com/reference/cli/docker/system/events/"
  - title: "Docker Docs — docker container inspect"
    url: "https://docs.docker.com/reference/cli/docker/container/inspect/"
  - title: "netshoot — boîte à outils réseau"
    url: "https://github.com/nicolaka/netshoot"
videos:
  - title: "Déboguer un conteneur Docker (recherche)"
    url: "https://www.youtube.com/results?search_query=debug+conteneur+docker+logs+inspect"
    lang: fr
  - title: "Docker troubleshooting (search)"
    url: "https://www.youtube.com/results?search_query=docker+container+troubleshooting+debugging"
    lang: en
---

## Contexte

En incident, personne ne te dit ce qui est cassé. Ce lab te donne cinq services en panne, chacun représentatif d'une famille de problèmes que tu rencontreras réellement. L'objectif n'est pas seulement de les réparer, mais de **prouver** la cause avec des commandes avant de toucher quoi que ce soit.

La méthode à appliquer à chaque panne :

```text
 1. ÉTAT       docker compose ps -a / docker ps -a        → running, restarting, exited ? code ?
 2. LOGS       docker logs --tail 50 <c>                  → ce que dit l'application
 3. INSPECT    docker inspect -f '{{json .State}}' <c>    → ExitCode, Error, OOMKilled, Health
 4. ÉVÉNEMENTS docker events --since 10m --filter container=<c>  → die, oom, restart, health_status
 5. INTÉRIEUR  docker exec -it <c> sh  ou  docker run --entrypoint sh  → reproduire à la main
 6. HYPOTHÈSE  une seule cause, une seule correction, puis vérification
```

Codes de sortie à connaître :

| Code | Signification habituelle |
|---|---|
| 0 | Fin normale (mais un service ne devrait pas s'arrêter) |
| 1 | Erreur applicative générique (exception, configuration) |
| 126 | Fichier trouvé mais non exécutable (droits, mauvais format) |
| 127 | Commande introuvable |
| 137 | Tué par SIGKILL (128 + 9) : OOM, `docker kill`, ou fin du délai de `docker stop` |
| 139 | Segmentation fault (128 + 11) |
| 143 | Tué par SIGTERM (128 + 15) : arrêt propre demandé |

## Étape 1 — Générer le projet cassé

Copie ce bloc entier dans ton terminal. Il crée cinq services, chacun avec son Dockerfile, et un `compose.yaml`.

```bash
mkdir -p ~/debug-lab && cd ~/debug-lab
mkdir -p s1-cmd s2-env s3-perm s4-port s5-oom

# --- Panne 1 : commande introuvable
cat > s1-cmd/Dockerfile <<'EOF'
FROM python:3.12-alpine
WORKDIR /srv
RUN echo "service 1 OK" > index.html
CMD ["sh", "-c", "pyhton -m http.server 8000"]
EOF

# --- Panne 2 : variable d'environnement manquante
cat > s2-env/app.py <<'EOF'
import os, sys, time, json
token = os.environ["API_TOKEN"]
print(json.dumps({"msg": "démarré", "token_len": len(token)}), flush=True)
while True:
    time.sleep(30)
EOF
cat > s2-env/Dockerfile <<'EOF'
FROM python:3.12-alpine
COPY app.py /app.py
CMD ["python", "/app.py"]
EOF

# --- Panne 3 : permission refusée
cat > s3-perm/Dockerfile <<'EOF'
FROM alpine:3.20
RUN adduser -D -u 10001 app && mkdir /data
USER app
CMD ["sh", "-c", "date >> /data/heartbeat.log && echo écrit && sleep 86400"]
EOF

# --- Panne 4 : port mal publié
cat > s4-port/Dockerfile <<'EOF'
FROM python:3.12-alpine
WORKDIR /srv
RUN echo "service 4 OK" > index.html
EXPOSE 80
CMD ["python", "-m", "http.server", "8000", "--bind", "127.0.0.1"]
EOF

# --- Panne 5 : mémoire
cat > s5-oom/app.py <<'EOF'
import time
print("chargement du cache...", flush=True)
cache = "x" * (150 * 1024 * 1024)
print("cache chargé", flush=True)
while True:
    time.sleep(30)
EOF
cat > s5-oom/Dockerfile <<'EOF'
FROM python:3.12-alpine
COPY app.py /app.py
CMD ["python", "/app.py"]
EOF

cat > compose.yaml <<'EOF'
name: debuglab
services:
  s1-cmd:
    build: ./s1-cmd
    ports: ["127.0.0.1:8001:8000"]
  s2-env:
    build: ./s2-env
    restart: on-failure:5
  s3-perm:
    build: ./s3-perm
  s4-port:
    build: ./s4-port
    ports: ["127.0.0.1:8004:80"]
  s5-oom:
    build: ./s5-oom
    memswap_limit: 64M
    deploy:
      resources:
        limits:
          memory: 64M
EOF

docker compose build
```

Dans un **second terminal**, lance l'enregistrement des événements, puis démarre la stack dans le premier :

```bash
# Terminal 2
docker events --filter label=com.docker.compose.project=debuglab \
  --format '{{.Time}} {{.Actor.Attributes.name}} {{.Action}}'
```

```bash
# Terminal 1
docker compose up -d
sleep 20
docker compose ps -a
```

Note ce que tu observes pour chacun des cinq services avant de lire la suite.

## Étape 2 — Panne 1 : le service ne démarre pas

```bash
docker compose ps -a s1-cmd
docker compose logs s1-cmd
docker inspect -f 'status={{.State.Status}} exit={{.State.ExitCode}} error={{.State.Error}}' debuglab-s1-cmd-1
```

Tu dois obtenir un état `exited`, un code 127 et, dans les logs, `sh: pyhton: not found`. Ici le shell a démarré puis n'a pas trouvé la commande. Si le Dockerfile utilisait directement la forme exec (`CMD ["pyhton", ...]`), le processus n'existerait même pas : les logs seraient vides, `docker compose up` afficherait une erreur du runtime, et seul `docker inspect` (champ `State.Error` : `executable file not found in $PATH`) donnerait la cause. Vérifie la commande configurée :

```bash
docker inspect -f '{{json .Config.Cmd}} {{json .Config.Entrypoint}}' debuglab-s1-cmd-1
docker run --rm --entrypoint sh debuglab-s1-cmd -c 'which python pyhton'
```

<details>
<summary>Solution panne 1</summary>

Faute de frappe dans `CMD`. Corrige `s1-cmd/Dockerfile` :

```dockerfile
CMD ["python", "-m", "http.server", "8000"]
```

Profites-en pour passer en forme exec : sans `sh -c`, Python devient PID 1 et reçoit directement SIGTERM. Puis `docker compose up -d --build s1-cmd` et `curl -s http://127.0.0.1:8001/` doit afficher « service 1 OK ». Le port est bon : le serveur écoute sur 8000 dans le conteneur, publié sur 8001.

</details>

## Étape 3 — Panne 2 : la boucle de redémarrage

```bash
docker compose ps -a s2-env                 # Restarting, puis exited
docker compose logs --tail 20 s2-env
docker inspect -f 'exit={{.State.ExitCode}} restarts={{.RestartCount}}' debuglab-s2-env-1
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' debuglab-s2-env-1
```

Les logs montrent une trace Python se terminant par `KeyError: 'API_TOKEN'`, répétée à chaque relance. Le code de sortie est 1, le compteur de redémarrages monte jusqu'à 5. Dans le terminal 2, tu vois le cycle `start` puis `die` se répéter avec des écarts croissants.

<details>
<summary>Solution panne 2</summary>

La variable n'est pas fournie. Ajoute-la sans l'écrire en dur dans le fichier, par interpolation depuis un `.env` :

```yaml
  s2-env:
    build: ./s2-env
    restart: on-failure:5
    environment:
      API_TOKEN: ${API_TOKEN:?API_TOKEN doit être défini dans .env}
```

```bash
echo "API_TOKEN=$(openssl rand -hex 12)" > .env
docker compose up -d s2-env
docker compose logs s2-env      # {"msg": "démarré", "token_len": 24}
```

Le `:?` fait échouer `docker compose up` avec un message clair si la variable manque : l'erreur est détectée avant le démarrage, pas dans une boucle de redémarrage. Côté application, la bonne pratique est un message explicite (`API_TOKEN manquant`) plutôt qu'une trace brute.

</details>

## Étape 4 — Panne 3 : Permission denied

```bash
docker compose ps -a s3-perm
docker compose logs s3-perm
# sh: can't create /data/heartbeat.log: Permission denied
```

Le conteneur s'est arrêté, donc pas de `docker exec`. Reproduis dans un conteneur de débogage basé sur la même image :

```bash
docker run --rm --entrypoint sh debuglab-s3-perm -c 'id; ls -ld /data'
# uid=10001(app) gid=10001(app)
# drwxr-xr-x  2 root root  ... /data
```

Le répertoire appartient à root, l'application tourne en UID 10001.

<details>
<summary>Solution panne 3</summary>

Donne le répertoire à l'utilisateur dans l'image, avant `USER`, sans repasser l'application en root :

```dockerfile
FROM alpine:3.20
RUN adduser -D -u 10001 app && mkdir /data && chown app:app /data
USER app
CMD ["sh", "-c", "date >> /data/heartbeat.log && echo écrit && sleep 86400"]
```

```bash
docker compose up -d --build s3-perm
docker compose logs s3-perm                         # écrit
docker compose exec s3-perm cat /data/heartbeat.log
```

Si `/data` devient un volume nommé, la copie initiale du volume reprendra ces droits. Avec un bind mount, il faudrait aligner le propriétaire côté hôte (`chown 10001`). Les « solutions » `user: root` ou `chmod 777` sont à refuser.

</details>

## Étape 5 — Panne 4 : le port ne répond pas

```bash
docker compose ps s4-port                         # running, 127.0.0.1:8004->80/tcp
curl -sv http://127.0.0.1:8004/ 2>&1 | tail -3    # Connection reset / Empty reply
docker compose logs s4-port                       # Serving HTTP on 127.0.0.1 port 8000
```

Le conteneur tourne, sans erreur : c'est le cas le plus trompeur. Regarde ce qui écoute réellement dans son namespace réseau :

```bash
docker run --rm --network container:debuglab-s4-port-1 nicolaka/netshoot ss -ltnp
# LISTEN 0 5 127.0.0.1:8000 0.0.0.0:*
docker port debuglab-s4-port-1
# 80/tcp -> 127.0.0.1:8004
docker inspect -f '{{json .Config.ExposedPorts}}' debuglab-s4-port-1
```

<details>
<summary>Solution panne 4</summary>

Deux erreurs cumulées :

1. La publication vise le port 80 du conteneur alors que le serveur écoute sur 8000 (le `EXPOSE 80` est trompeur : il ne fait rien).
2. Le serveur écoute sur `127.0.0.1` **dans** le conteneur : le trafic publié, qui arrive par `eth0`, ne peut pas l'atteindre.

Corrige le Dockerfile :

```dockerfile
EXPOSE 8000
CMD ["python", "-m", "http.server", "8000", "--bind", "0.0.0.0"]
```

et la publication dans `compose.yaml` : `ports: ["127.0.0.1:8004:8000"]`. Après `docker compose up -d --build s4-port`, `curl -s http://127.0.0.1:8004/` affiche « service 4 OK ». Le `127.0.0.1` de la publication côté hôte, lui, est voulu : il limite l'accès à ta machine.

</details>

## Étape 6 — Panne 5 : OOMKilled

```bash
docker compose ps -a s5-oom
docker compose logs s5-oom                 # « chargement du cache... » puis plus rien
docker inspect -f 'exit={{.State.ExitCode}} oom={{.State.OOMKilled}}' debuglab-s5-oom-1
# exit=137 oom=true
docker events --since 15m --until "$(date +%s)" --filter container=debuglab-s5-oom-1 --filter event=oom
```

Le processus n'a laissé aucun message d'erreur : le noyau l'a tué net. Seuls le code 137 et `OOMKilled=true` le prouvent. Sur Linux natif, le noyau trace aussi l'événement : `sudo dmesg | grep -i -A2 "memory cgroup out of memory"`.

Mesure la consommation réelle avant de choisir une limite : lance l'image sans limite et observe.

```bash
docker run -d --name s5-mesure debuglab-s5-oom
sleep 5; docker stats --no-stream s5-mesure    # environ 160 Mo
docker rm -f s5-mesure
```

<details>
<summary>Solution panne 5</summary>

La limite de 64 Mo est inférieure au besoin réel (le cache seul fait 150 Mo, plus l'interpréteur). Deux options, à choisir selon le contexte :

- relever la limite avec une marge (`memory: 256M`) si la consommation est légitime ;
- réduire la consommation de l'application si elle ne l'est pas (charger le cache par morceaux, le mettre dans Redis).

```yaml
  s5-oom:
    build: ./s5-oom
    memswap_limit: 256M
    deploy:
      resources:
        limits:
          memory: 256M
```

`docker compose up -d s5-oom`, puis `docker stats --no-stream debuglab-s5-oom-1` doit montrer une utilisation stable sous la limite. Ne supprime jamais la limite pour « régler » un OOM : tu déplaces le problème vers l'hôte entier.

</details>

## Vérification

Une fois les cinq corrections appliquées :

```bash
cd ~/debug-lab
docker compose up -d --build
sleep 20
docker compose ps -a --format '{{.Service}} {{.State}} {{.ExitCode}}'
# s1-cmd running 0
# s2-env running 0
# s3-perm running 0
# s4-port running 0
# s5-oom running 0
curl -s http://127.0.0.1:8001/          # service 1 OK
curl -s http://127.0.0.1:8004/          # service 4 OK
docker compose exec s3-perm cat /data/heartbeat.log
docker inspect -f '{{.State.OOMKilled}} {{.RestartCount}}' debuglab-s5-oom-1 debuglab-s2-env-1   # false 0
```

<details>
<summary>Dépannage : OOMKilled reste à false sur Docker Desktop ou en cgroups v1</summary>

Selon la version et la configuration du swap, le processus peut utiliser le swap au lieu d'être tué (il ralentit), ou être tué sans que l'événement soit rattaché au conteneur. Vérifie que `memswap_limit` est bien égal à la limite mémoire (aucun swap autorisé), et vérifie `docker info --format '{{.CgroupVersion}}'`.

</details>

<details>
<summary>Dépannage : netshoot ne peut pas rejoindre le conteneur</summary>

`--network container:<nom>` exige un conteneur en cours d'exécution et le nom exact (`docker compose ps` le donne). Sans netshoot, le fichier `/proc/net/tcp` du conteneur suffit : `docker exec debuglab-s4-port-1 cat /proc/net/tcp`, où `0100007F:1F40` signifie 127.0.0.1:8000 (adresse et port en hexadécimal).

</details>

## Pour aller plus loin

- Rédige dans ton dépôt `devops-journey` une fiche `runbooks/debug-conteneur.md` qui reprend la méthode en six étapes et le tableau des codes de sortie.
- Ajoute un healthcheck à chaque service et observe les événements `health_status` dans `docker events`.
- Crée toi-même une sixième panne (DNS : un service qui appelle un autre par un nom erroné) et fais-la diagnostiquer par quelqu'un d'autre.
- Nettoie : `docker compose down --rmi local` dans `~/debug-lab`.
