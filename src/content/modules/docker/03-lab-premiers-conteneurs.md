---
title: "Lab — Premiers conteneurs : lancer, observer, limiter"
description: "Prendre en main le cycle de vie complet d'un conteneur : run, ps, logs, exec, inspect, ports, variables d'environnement, politiques de redémarrage et limites CPU et mémoire."
track: docker
order: 3
kind: lab
level: fondamental
duration: 60
objectives:
  - "Lancer un conteneur en avant-plan, en arrière-plan et en mode interactif"
  - "Publier un port et passer des variables d'environnement"
  - "Inspecter un conteneur avec logs, exec, inspect et stats"
  - "Configurer une politique de redémarrage et des limites de ressources"
  - "Nettoyer proprement conteneurs et images"
prerequisites:
  - "docker/02-architecture-docker"
environment:
  name: "Docker local (Engine ou Desktop) ou Play with Docker"
  url: "https://labs.play-with-docker.com/"
  note: "Gratuit. Sur Play with Docker, clique sur « Add new instance » ; les ports publiés apparaissent en lien en haut de la page."
tasks:
  - title: "Lancer hello-world puis un conteneur interactif alpine"
  - title: "Démarrer nginx en arrière-plan avec un port publié et le tester avec curl"
  - title: "Lire les logs, entrer dans le conteneur avec exec et l'inspecter"
  - title: "Passer des variables d'environnement à un conteneur"
  - title: "Observer une politique de redémarrage on-failure"
  - title: "Limiter mémoire et CPU puis vérifier avec docker stats"
  - title: "Tout nettoyer"
quiz:
  - q: "Quelle est la différence entre docker stop et docker kill ?"
    options: ["Aucune", "stop envoie SIGTERM puis SIGKILL après un délai ; kill envoie SIGKILL immédiatement par défaut", "kill supprime le conteneur", "stop met le conteneur en pause"]
    answer: 1
    explain: "docker stop laisse 10 secondes par défaut (option -t) au processus pour s'arrêter proprement. docker kill envoie SIGKILL, ou le signal choisi avec -s."
  - q: "Que signifie -p 127.0.0.1:8080:80 ?"
    options: ["Le conteneur écoute sur 8080, l'hôte sur 80", "Le port 80 du conteneur est joignable sur le port 8080 de l'hôte, uniquement en local", "Le conteneur est joignable depuis Internet sur 80", "C'est une syntaxe invalide"]
    answer: 1
    explain: "Le format est [ip_hôte:]port_hôte:port_conteneur. Préciser 127.0.0.1 évite d'exposer le service sur toutes les interfaces."
  - q: "Un conteneur avec --restart unless-stopped a été arrêté avec docker stop. Que se passe-t-il au redémarrage du démon ?"
    options: ["Il redémarre", "Il reste arrêté", "Il est supprimé", "Il passe en état paused"]
    answer: 1
    explain: "unless-stopped respecte un arrêt manuel, même après un redémarrage du démon. Avec always, il serait relancé au redémarrage du démon."
  - q: "Quel code de sortie signale typiquement un processus tué par l'OOM killer ?"
    options: ["0", "1", "127", "137"]
    answer: 3
    explain: "137 = 128 + 9 (SIGKILL). docker inspect indique en plus State.OOMKilled à true si c'est bien la limite mémoire qui a été atteinte."
sources:
  - title: "La CLI Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/cli/"
    author: "Stéphane Robert"
  - title: "Docker Docs — docker container run"
    url: "https://docs.docker.com/reference/cli/docker/container/run/"
  - title: "Docker Docs — Resource constraints"
    url: "https://docs.docker.com/engine/containers/resource_constraints/"
  - title: "Docker Docs — Start containers automatically"
    url: "https://docs.docker.com/engine/containers/start-containers-automatically/"
videos:
  - title: "Docker : les commandes de base (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+docker+commandes+run+exec+logs"
    channel: "Xavki"
    lang: fr
  - title: "Docker tutorial for beginners (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+docker+tutorial+for+beginners"
    channel: "TechWorld with Nana"
    lang: en
---

## Contexte

Avant d'écrire la moindre image, il faut être à l'aise avec le **cycle de vie** d'un conteneur : le créer, le regarder vivre, entrer dedans, le limiter, le redémarrer et le supprimer. Ce sont les commandes que tu taperas tous les jours, y compris en incident à trois heures du matin. Compte une heure. Tu n'as besoin que d'un moteur Docker fonctionnel (`docker version` doit afficher une partie *Server*).

```text
            docker create          docker start
  image ───────────────▶ created ──────────────▶ running ◀──┐
                                                  │   │      │ docker unpause
                                    docker stop   │   │ pause│
                                    docker kill   ▼   ▼      │
                                               exited   paused
                                                  │
                                       docker rm  ▼
                                               (supprimé)
```

`docker run` = `docker create` + `docker start` (+ `pull` si l'image manque).

## Étape 1 — Premier contact

```bash
docker run hello-world
```

Lis le texte affiché : il décrit exactement la chaîne vue dans la leçon précédente (client, démon, pull, création, sortie). Le conteneur s'est arrêté dès que son processus a terminé.

```bash
docker ps          # rien : seuls les conteneurs en cours d'exécution
docker ps -a       # hello-world est là, en état Exited (0)
```

Maintenant un conteneur interactif :

```bash
docker run -it --rm --name bac-a-sable alpine:3.20 sh
# Dans le conteneur :
cat /etc/os-release
hostname           # l'identifiant court du conteneur
ps                 # sh est le PID 1
whoami             # root
exit
```

- `-i` garde stdin ouvert, `-t` alloue un pseudo-terminal : ensemble, un shell utilisable.
- `--rm` supprime le conteneur à sa sortie : indispensable pour les essais.
- `--name` évite les noms aléatoires du type `quirky_turing`.

## Étape 2 — Un service en arrière-plan avec un port

```bash
docker run -d --name web -p 8080:80 nginx:alpine
docker ps
curl -I http://localhost:8080
# HTTP/1.1 200 OK
# Server: nginx/...
docker port web
# 80/tcp -> 0.0.0.0:8080
```

`-d` (*detached*) rend la main et affiche l'ID du conteneur. `-p hôte:conteneur` publie le port. Sur Play with Docker, un lien `8080` apparaît en haut de la page.

> [!TIP]
> Sur une machine exposée, publie en local seulement : `-p 127.0.0.1:8080:80`. Sinon, le port est ouvert sur toutes les interfaces, et Docker contourne au passage les règles `ufw` (on verra pourquoi dans la leçon réseau).

## Étape 3 — Observer et entrer

Les logs sont ce que le processus écrit sur stdout et stderr :

```bash
curl -s http://localhost:8080 > /dev/null
docker logs web
docker logs -f --tail 5 --timestamps web    # Ctrl+C pour quitter le suivi
```

Lance une commande dans le conteneur qui tourne :

```bash
docker exec web nginx -v
docker exec -it web sh
# Dans le conteneur :
ls /usr/share/nginx/html
echo '<h1>Bonjour depuis le conteneur</h1>' > /usr/share/nginx/html/index.html
exit
curl http://localhost:8080
```

La modification est dans la couche inscriptible du conteneur : elle disparaîtra avec lui. Vérifie ce qui a changé par rapport à l'image :

```bash
docker diff web
# C /usr/share/nginx/html
# C /usr/share/nginx/html/index.html
# ...
```

`docker inspect` renvoie tout ce que le démon sait du conteneur, en JSON. Utilise `--format` (modèles Go) ou `jq` pour extraire un champ :

```bash
docker inspect web | less
docker inspect -f '{{.State.Status}} pid={{.State.Pid}} started={{.State.StartedAt}}' web
docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' web
docker inspect web | jq '.[0].Config.Cmd, .[0].HostConfig.PortBindings'
docker top web                 # processus du conteneur vus depuis l'hôte
```

## Étape 4 — Variables d'environnement

```bash
docker run --rm -e APP_ENV=lab -e GREETING="salut" alpine:3.20 \
  sh -c 'echo "$GREETING depuis $APP_ENV"; env | sort'
```

Avec un fichier :

```bash
cat > lab.env <<'EOF'
APP_ENV=lab
LOG_LEVEL=debug
EOF
docker run --rm --env-file lab.env alpine:3.20 env | grep -E 'APP_ENV|LOG_LEVEL'
```

Note les guillemets simples autour de `sh -c '...'` : les variables sont développées **dans** le conteneur, pas par ton shell local. Note aussi que l'image définit déjà ses propres variables (`PATH`, et pour nginx `NGINX_VERSION`) : `docker inspect -f '{{.Config.Env}}' web`.

> [!WARNING]
> Une variable passée avec `-e` est lisible par quiconque peut lancer `docker inspect`. Pour des secrets réels, on verra de meilleures options dans la leçon sécurité.

## Étape 5 — Politiques de redémarrage

| Politique | Comportement |
|---|---|
| `no` (défaut) | Jamais relancé |
| `on-failure[:N]` | Relancé si le code de sortie est non nul, au plus N fois |
| `always` | Toujours relancé ; un arrêt manuel tient jusqu'au prochain redémarrage du démon |
| `unless-stopped` | Comme `always`, mais un arrêt manuel tient aussi après redémarrage du démon |

Observe `on-failure` sur un processus qui plante :

```bash
docker run -d --name crash --restart on-failure:3 alpine:3.20 sh -c 'echo "boum $(date +%T)"; exit 1'
sleep 15
docker logs crash                                  # quatre lignes « boum » : 1 exécution + 3 relances
docker inspect -f 'restarts={{.RestartCount}} exit={{.State.ExitCode}} status={{.State.Status}}' crash
# restarts=3 exit=1 status=exited
```

Docker espace les relances (délai qui double à chaque échec) pour ne pas saturer la machine. Change la politique d'un conteneur existant sans le recréer :

```bash
docker update --restart unless-stopped web
docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' web
```

## Étape 6 — Limiter les ressources

Sans limite, un conteneur peut consommer toute la RAM et tous les CPU de l'hôte.

```bash
docker run -d --name limited --memory 64m --memory-swap 64m --cpus 0.5 --pids-limit 100 nginx:alpine
docker stats --no-stream limited
# NAME      CPU %   MEM USAGE / LIMIT   ...
# limited   0.00%   3MiB / 64MiB        ...
docker inspect -f 'mem={{.HostConfig.Memory}} nanocpus={{.HostConfig.NanoCpus}}' limited
```

Provoque un dépassement de mémoire :

```bash
docker run --name gourmand --memory 32m --memory-swap 32m python:3.12-alpine \
  python -c "x = 'a' * (200 * 1024 * 1024)"
echo "code de sortie : $?"
docker inspect -f 'OOMKilled={{.State.OOMKilled}} exit={{.State.ExitCode}}' gourmand
# OOMKilled=true exit=137
```

`--memory-swap` égal à `--memory` interdit le swap : sans cela, le conteneur pourrait utiliser autant de swap que de RAM et ralentir au lieu d'être tué.

Mesure l'effet de `--cpus` :

```bash
docker run -d --name brule --cpus 0.5 alpine:3.20 sh -c 'while :; do :; done'
docker stats --no-stream brule       # plafonne autour de 50 %
docker rm -f brule
```

## Étape 7 — Nettoyer

```bash
docker stop web                      # SIGTERM, puis SIGKILL après 10 s
docker rm web crash gourmand
docker rm -f limited                 # stop + rm en une commande
docker ps -a
docker container prune               # supprime tous les conteneurs arrêtés (confirmation demandée)
docker image ls
docker image rm hello-world
docker system df
```

## Vérification

Ces commandes doivent donner le résultat attendu avant que tu passes à la suite :

```bash
docker run --rm -d --name check -p 127.0.0.1:8081:80 --memory 64m nginx:alpine
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081     # 200
docker inspect -f '{{.HostConfig.Memory}}' check                    # 67108864
docker exec check sh -c 'cat /sys/fs/cgroup/memory.max'             # 67108864 (cgroups v2)
docker stop check && docker ps -a --filter name=check -q | wc -l    # 0 grâce à --rm
```

<details>
<summary>Solution : retrouver la limite mémoire depuis l'intérieur du conteneur</summary>

Avec les cgroups v2, le conteneur voit son propre cgroup à la racine de `/sys/fs/cgroup` (namespace cgroup). Le fichier `memory.max` contient la limite en octets : 64 × 1024 × 1024 = 67108864. Sur un hôte encore en cgroups v1, le fichier s'appelle `/sys/fs/cgroup/memory/memory.limit_in_bytes`.

</details>

<details>
<summary>Dépannage : « port is already allocated »</summary>

Un autre conteneur ou un service de l'hôte utilise déjà ce port. Trouve-le :

```bash
docker ps --filter publish=8080
sudo ss -ltnp | grep ':8080'
```

Choisis un autre port côté hôte (`-p 8082:80`) ou arrête l'occupant.

</details>

<details>
<summary>Dépannage : « Conflict. The container name "/web" is already in use »</summary>

Un conteneur arrêté porte encore ce nom. `docker ps -a --filter name=web` le montre ; supprime-le avec `docker rm web`, ou utilise `--rm` pour les conteneurs jetables.

</details>

<details>
<summary>Dépannage : OOMKilled reste à false</summary>

Sur certaines configurations (Docker Desktop ancien, swap mal géré), le processus peut être tué avant que l'événement soit rattaché au conteneur, ou utiliser le swap. Vérifie que `--memory-swap` est bien égal à `--memory` et regarde `docker events --since 5m --filter event=oom`.

</details>

## Pour aller plus loin

- Lance `docker events` dans un second terminal pendant que tu refais les étapes : tu vois passer create, start, die, oom, destroy.
- Essaie `docker run --init` avec un processus qui ignore SIGTERM, et compare le temps de `docker stop`.
- Lis la sortie complète de `docker inspect` d'un conteneur et repère : `Mounts`, `NetworkSettings`, `HostConfig.LogConfig`.
- Note dans ton dépôt `devops-journey` un aide-mémoire personnel des commandes de ce lab.
