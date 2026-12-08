---
title: "Lab — Load balancer Nginx puis HAProxy, health checks et bascule"
description: "Avec Docker Compose, placer deux backends derrière Nginx puis HAProxy, configurer health checks passifs et actifs, tuer un backend sous charge et mesurer la bascule, puis tester algorithmes et sessions persistantes."
track: reseau
order: 11
kind: lab
level: avance
duration: 120
objectives:
  - "Configurer un upstream Nginx avec retries et health checks passifs"
  - "Configurer un backend HAProxy avec health checks actifs et page de statistiques"
  - "Mesurer l'impact de la perte d'un backend sous charge avec chacun des deux proxys"
  - "Comparer round robin, least connections et sessions persistantes par cookie"
prerequisites:
  - "reseau/10-reverse-proxy-lb"
environment:
  name: "Killercoda Ubuntu (Docker inclus) ou poste avec Docker et Docker Compose"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Aucun coût. Les backends utilisent l'image publique traefik/whoami, qui renvoie son nom et expose un /health pilotable."
tasks:
  - title: "Démarrer deux backends whoami et vérifier qu'ils répondent"
  - title: "Mettre Nginx devant et observer la répartition round robin"
  - title: "Arrêter un backend sous charge et mesurer l'effet avec Nginx"
  - title: "Mettre HAProxy devant avec un health check actif et la page de stats"
  - title: "Rejouer la panne avec HAProxy et simuler un backend malade mais vivant"
  - title: "Tester least connections, poids et sessions persistantes"
  - title: "Nettoyer et consigner tes mesures dans devops-journey"
quiz:
  - q: "Le backend app1 répond 500 sur /health mais 200 sur /. Que fait Nginx open source ?"
    options: ["Il retire app1", "Rien : il ne fait que des checks passifs sur le trafic réel, qui réussit", "Il redémarre app1", "Il renvoie 503"]
    answer: 1
    explain: "Nginx open source ne sonde pas les backends. HAProxy, avec option httpchk GET /health, retire app1 au bout de fall échecs consécutifs."
  - q: "Avec `inter 2s fall 3`, combien de temps au maximum HAProxy met-il à détecter un backend tombé ?"
    options: ["2 s", "Environ 6 s (3 checks ratés à 2 s d'intervalle), plus le timeout du dernier check", "30 s", "Immédiatement"]
    answer: 1
    explain: "Il faut fall échecs consécutifs espacés de inter. Pendant cette fenêtre, retries et redispatch évitent les erreurs côté client."
  - q: "Pourquoi les IP des backends sont-elles fixées dans le réseau Compose de ce lab ?"
    options: ["Pour aller plus vite", "Nginx résout les noms de l'upstream au démarrage ; un conteneur redémarré peut changer d'IP et Nginx continuerait d'utiliser l'ancienne", "Docker l'exige", "Pour le TLS"]
    answer: 1
    explain: "Sans résolution dynamique, l'IP est figée au chargement de la configuration. En production on utilise des IP stables, un resolver avec résolution périodique, ou un proxy à découverte dynamique comme Traefik."
sources:
  - title: "HAProxy"
    url: "https://www.stephane-robert.info/docs/services/reseau/haproxy/"
    author: "Stéphane Robert"
  - title: "Services web : le parcours"
    url: "https://www.stephane-robert.info/docs/services/web/parcours/"
    author: "Stéphane Robert"
  - title: "Nginx — module ngx_http_upstream_module"
    url: "https://nginx.org/en/docs/http/ngx_http_upstream_module.html"
  - title: "HAProxy — Configuration Manual"
    url: "https://docs.haproxy.org/"
  - title: "traefik/whoami"
    url: "https://github.com/traefik/whoami"
videos:
  - title: "HAProxy load balancing avec Docker (recherche)"
    url: "https://www.youtube.com/results?search_query=haproxy+docker+load+balancing+tutoriel"
    lang: fr
  - title: "Nginx load balancer with Docker Compose (search)"
    url: "https://www.youtube.com/results?search_query=nginx+load+balancer+docker+compose"
    lang: en
---

## Contexte

Tu vas construire la brique d'entrée de toute plateforme web : un load balancer devant plusieurs instances d'une application. D'abord avec **Nginx**, qui ne fait que des health checks passifs dans sa version libre, puis avec **HAProxy**, qui sonde activement ses backends. Pour chacun, tu vas couper un backend **pendant** un trafic continu et compter les erreurs vues par les clients. C'est la seule façon honnête de savoir si une architecture est vraiment redondante.

```text
                     :8080 ┌───────┐
 curl (charge) ───────────▶│ Nginx │──┐      ┌────────────────────┐
                           └───────┘  ├────▶ │ app1 172.31.0.11   │
                     :8081 ┌─────────┐│      └────────────────────┘
 curl (charge) ───────────▶│ HAProxy │┤      ┌────────────────────┐
                     :8404 │ + stats │└────▶ │ app2 172.31.0.12   │
                           └─────────┘       └────────────────────┘
```

Les backends utilisent `traefik/whoami` : chaque réponse contient le nom de l'instance (`Name: app1`), et l'endpoint `/health` renvoie 200 par défaut, ou le code qu'on lui envoie en POST. C'est parfait pour simuler un service malade mais toujours vivant.

## Étape 1 — Les backends

```bash
mkdir -p ~/labs/lb && cd ~/labs/lb
docker compose version        # Compose v2 requis

cat > compose.yaml <<'EOF'
services:
  app1:
    image: traefik/whoami
    command: ["--name", "app1"]
    networks:
      lbnet:
        ipv4_address: 172.31.0.11
  app2:
    image: traefik/whoami
    command: ["--name", "app2"]
    networks:
      lbnet:
        ipv4_address: 172.31.0.12

networks:
  lbnet:
    ipam:
      config:
        - subnet: 172.31.0.0/24
EOF

docker compose up -d
docker compose ps
docker run --rm --network lb_lbnet curlimages/curl -s http://app1/ | head -3
docker run --rm --network lb_lbnet curlimages/curl -s http://app2/health; echo
```

Le réseau s'appelle `lb_lbnet` car Compose préfixe par le nom du dossier (`lb`). Les backends ne publient **aucun port** : ils ne sont joignables que par le load balancer, comme en production.

## Étape 2 — Nginx devant

```bash
cat > nginx.conf <<'EOF'
upstream backend {
    server app1:80 max_fails=2 fail_timeout=10s;
    server app2:80 max_fails=2 fail_timeout=10s;
    keepalive 16;
}

server {
    listen 80;

    location / {
        proxy_pass http://backend;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_connect_timeout 1s;
        proxy_read_timeout 5s;
        proxy_next_upstream error timeout http_502 http_503;
        add_header X-Upstream $upstream_addr always;
    }
}
EOF
```

Ajoute le service à la fin de la section `services:` de `compose.yaml` (avant `networks:` en tête de ligne) :

```yaml
  nginx:
    image: nginx:stable-alpine
    ports: ["8080:80"]
    volumes: ["./nginx.conf:/etc/nginx/conf.d/default.conf:ro"]
    depends_on: [app1, app2]
    networks: [lbnet]
```

```bash
docker compose up -d
docker compose exec nginx nginx -t
for i in $(seq 1 10); do curl -s localhost:8080/ | grep '^Name'; done | sort | uniq -c
curl -sI localhost:8080/ | grep -i x-upstream
```

Tu dois obtenir 5 réponses de chaque instance : round robin.

## Étape 3 — Panne d'un backend avec Nginx

Crée un petit générateur de charge qui affiche, pour chaque requête, le code et la durée :

```bash
cat > load.sh <<'EOF'
#!/usr/bin/env bash
# Usage : ./load.sh URL NOMBRE  -> une ligne "code durée" par requête
url="$1"; n="${2:-200}"
for _ in $(seq 1 "$n"); do
  curl -s -o /dev/null -m 10 -w '%{http_code} %{time_total}\n' "$url"
  sleep 0.05
done
EOF
chmod +x load.sh
```

Lance la charge en arrière-plan, arrête `app1` au milieu, puis analyse :

```bash
./load.sh http://localhost:8080/ 300 > nginx-run.txt &
sleep 4; docker compose stop app1
wait
awk '{print $1}' nginx-run.txt | sort | uniq -c                 # codes HTTP
awk '$2 > 0.5' nginx-run.txt | wc -l                             # requêtes lentes
sort -k2 -rn nginx-run.txt | head -5                             # les plus lentes
docker compose logs nginx | grep -E 'upstream|connect\(\)' | tail -5
```

<details>
<summary>Ce que tu dois observer et pourquoi</summary>

- **Peu ou pas d'erreurs 5xx** : quand la connexion vers app1 échoue, `proxy_next_upstream error timeout` rejoue la requête sur app2. Le client ne voit qu'une réponse **plus lente**.
- **Quelques requêtes autour de 1 s** : c'est `proxy_connect_timeout 1s` quand Nginx tente encore app1. Après `max_fails=2` échecs, app1 est écarté pendant `fail_timeout=10s`, puis Nginx retente une requête réelle, d'où une nouvelle requête lente toutes les dix secondes environ.
- Les logs d'erreur montrent `connect() failed` ou `upstream timed out` vers `172.31.0.11:80`.

C'est le principe du health check **passif** : ce sont des requêtes de vrais utilisateurs qui servent de sondes, et elles en paient le prix en latence.

</details>

Redémarre app1 et vérifie que la répartition revient :

```bash
docker compose start app1
sleep 11
for i in $(seq 1 10); do curl -s localhost:8080/ | grep '^Name'; done | sort | uniq -c
```

> [!NOTE]
> Nginx résout `app1` et `app2` une seule fois, au chargement de la configuration. Les IP fixes du réseau Compose garantissent qu'app1 retrouve la même adresse au redémarrage. Sans elles, un conteneur recréé peut changer d'IP et Nginx continuerait à viser l'ancienne jusqu'au prochain `nginx -s reload`. En production : IP stables, directive `resolver` avec résolution périodique, ou un proxy à découverte dynamique.

## Étape 4 — HAProxy avec health check actif

```bash
cat > haproxy.cfg <<'EOF'
global
    log stdout format raw local0 info

defaults
    mode http
    log global
    option httplog
    timeout connect 1s
    timeout client 30s
    timeout server 30s
    retries 2
    option redispatch

frontend fe_http
    bind :8080
    default_backend be_app
    http-response set-header X-Server %[srv_name]

backend be_app
    balance roundrobin
    option httpchk GET /health
    http-check expect status 200
    default-server inter 2s fall 3 rise 2
    server app1 app1:80 check
    server app2 app2:80 check

frontend stats
    bind :8404
    stats enable
    stats uri /stats
    stats refresh 5s
EOF
```

Ajoute le service dans `compose.yaml`, à côté de `nginx` :

```yaml
  haproxy:
    image: haproxy:3.0-alpine
    ports: ["8081:8080", "8404:8404"]
    volumes: ["./haproxy.cfg:/usr/local/etc/haproxy/haproxy.cfg:ro"]
    depends_on: [app1, app2]
    networks: [lbnet]
```

```bash
docker compose run --rm --no-deps haproxy haproxy -c -f /usr/local/etc/haproxy/haproxy.cfg   # Configuration file is valid
docker compose up -d
for i in $(seq 1 10); do curl -s -D - localhost:8081/ -o /dev/null | grep -i x-server; done | sort | uniq -c
```

Ouvre la page de statistiques : `http://localhost:8404/stats` (sur Killercoda, menu *Traffic / Ports* puis port 8404). Chaque serveur y apparaît en vert avec le résultat de son dernier check (`L7OK/200`).

> [!TIP]
> L'image officielle HAProxy tourne avec un utilisateur non privilégié : on écoute donc sur 8080 dans le conteneur, publié en 8081 sur l'hôte, plutôt que sur 80.

## Étape 5 — Pannes avec HAProxy

**Panne franche** : rejoue exactement le scénario de l'étape 3 sur le port 8081.

```bash
./load.sh http://localhost:8081/ 300 > haproxy-run.txt &
sleep 4; docker compose stop app1
wait
awk '{print $1}' haproxy-run.txt | sort | uniq -c
awk '$2 > 0.5' haproxy-run.txt | wc -l
docker compose logs haproxy | grep -E 'is DOWN|is UP' | tail -3
docker compose start app1
sleep 6; docker compose logs haproxy | grep -E 'is UP' | tail -1
```

**Service malade mais vivant** : app2 continue de répondre sur `/` mais déclare `/health` en erreur. Seul un check actif peut le voir.

```bash
docker run --rm --network lb_lbnet curlimages/curl -s -X POST -d '503' http://app2/health
sleep 8
docker compose logs haproxy | grep app2 | tail -2                         # app2 is DOWN ... L7STS/503
for i in $(seq 1 6); do curl -s localhost:8081/ | grep '^Name'; done | sort | uniq -c   # seulement app1
for i in $(seq 1 6); do curl -s localhost:8080/ | grep '^Name'; done | sort | uniq -c   # Nginx : toujours app1 et app2
docker run --rm --network lb_lbnet curlimages/curl -s -X POST -d '200' http://app2/health   # guérison
```

<details>
<summary>Bilan attendu de la comparaison</summary>

| Scénario | Nginx (passif) | HAProxy (actif) |
|---|---|---|
| Backend arrêté | pas d'erreur grâce aux retries, mais des requêtes lentes répétées toutes les `fail_timeout` | quelques requêtes lentes pendant la détection (environ 6 s), puis plus aucune tant que le serveur est DOWN |
| Backend malade, `/` OK | ne détecte rien | retire le serveur après 3 checks en échec |
| Retour du backend | réintégré à la première requête réussie après `fail_timeout` | réintégré après `rise 2` checks réussis |

Le check actif découple la détection du trafic utilisateur. Le check passif reste utile en complément : il réagit aux erreurs réelles entre deux sondes. Dans HAProxy, `observe layer7` combiné à `error-limit` et `on-error mark-down` apporte aussi cette couche passive.

</details>

## Étape 6 — Algorithmes et sessions persistantes

**Least connections et poids.** whoami sait simuler une requête lente : `/?wait=2s`. Modifie `be_app` pour comparer :

```text
backend be_app
    balance leastconn
    ...
    server app1 app1:80 check weight 100
    server app2 app2:80 check weight 100
```

```bash
docker compose restart haproxy
# 6 requêtes lentes en parallèle + des rapides : avec leastconn, les rapides vont vers le moins occupé
for i in $(seq 1 6); do curl -s "localhost:8081/?wait=3s" -o /dev/null & done
sleep 0.5; for i in $(seq 1 6); do curl -s -D - localhost:8081/ -o /dev/null | grep -i x-server; done | sort | uniq -c
wait
```

Passe ensuite `balance roundrobin` avec `weight 300` sur app1 et `weight 100` sur app2, redémarre et compte 40 requêtes : tu dois obtenir environ 30 contre 10. C'est le mécanisme d'un déploiement **canari**.

**Sessions persistantes par cookie.** Dans `be_app`, remets `balance roundrobin` et des poids égaux, puis ajoute :

```text
    cookie SRV insert indirect nocache
    server app1 app1:80 check cookie a1
    server app2 app2:80 check cookie a2
```

```bash
docker compose restart haproxy
curl -s -c jar.txt localhost:8081/ | grep '^Name'                   # premier passage : un cookie SRV est posé
for i in $(seq 1 5); do curl -s -b jar.txt localhost:8081/ | grep '^Name'; done   # toujours la même instance
grep SRV jar.txt
docker compose stop "$(grep -o 'a[12]$' jar.txt | sed 's/a/app/')"     # arrête l'instance « collante »
sleep 7; curl -s -b jar.txt localhost:8081/ | grep '^Name'           # redirigé vers l'autre : la session applicative serait perdue
docker compose start app1 app2
```

## Étape 7 — Nettoyer et consigner

```bash
cd ~/labs/lb
mkdir -p ~/code/devops-journey/reseau/load-balancer
cp compose.yaml nginx.conf haproxy.cfg load.sh ~/code/devops-journey/reseau/load-balancer/
{
  echo "# Mesures de bascule"
  echo "Nginx   : $(awk '{print $1}' nginx-run.txt | sort | uniq -c | tr '\n' ' ') ; lentes : $(awk '$2 > 0.5' nginx-run.txt | wc -l)"
  echo "HAProxy : $(awk '{print $1}' haproxy-run.txt | sort | uniq -c | tr '\n' ' ') ; lentes : $(awk '$2 > 0.5' haproxy-run.txt | wc -l)"
} > ~/code/devops-journey/reseau/load-balancer/RESULTATS.md
docker compose down
cd ~/code/devops-journey && git add reseau/load-balancer && git commit -m "reseau: lab load balancer nginx et haproxy" && git push
```

## Vérification

À lancer avant `docker compose down` :

```bash
docker compose ps --format '{{.Service}} {{.State}}'                        # 4 services running
for i in $(seq 1 10); do curl -s localhost:8080/ | grep '^Name'; done | sort | uniq -c   # app1 et app2
curl -s localhost:8404/stats\;csv | awk -F, '$1=="be_app" {print $2, $18}'   # app1 UP, app2 UP, BACKEND UP
grep -c '^200' haproxy-run.txt                                               # proche de 300
```

<details>
<summary>Dépannage</summary>

- **`host not found in upstream "app1:80"`** au démarrage de Nginx : un backend n'existe pas encore ou a été arrêté. Démarre `app1` et `app2`, puis `docker compose restart nginx`.
- **HAProxy : `cannot bind socket [0.0.0.0:80]`** : l'image tourne sans privilèges ; garde `bind :8080` dans le conteneur.
- **HAProxy refuse de démarrer, `could not resolve address 'app1'`** : même cause que pour Nginx. Pour qu'il démarre malgré tout, ajoute `init-addr last,libc,none` à `default-server`.
- **`Pool overlaps with other one on this address space`** : le sous-réseau `172.31.0.0/24` est déjà utilisé ; choisis-en un autre et adapte les IP.
- **Le cookie ne colle pas** : vérifie `-c` (écrire) au premier appel et `-b` (lire) ensuite, et que les lignes `server` portent bien `cookie a1` et `cookie a2`.
- **La page de stats ne s'ouvre pas sur Killercoda** : utilise l'accès par port du playground, ou `curl -s localhost:8404/stats\;csv`.

</details>

## Pour aller plus loin

- Remplace whoami par l'application `relay` construite depuis `workspace/relay` du dépôt MechOps, avec `option httpchk GET /readyz`.
- Ajoute la terminaison TLS dans HAProxy avec le certificat du lab openssl (`bind :8443 ssl crt /chemin/relay.pem`, fichier PEM contenant certificat, chaîne et clé).
- Ajoute Traefik avec les labels Docker de la leçon et compare la configuration nécessaire.
- Rends le load balancer lui-même redondant avec deux HAProxy et keepalived (IP virtuelle VRRP) dans des VM Multipass.
