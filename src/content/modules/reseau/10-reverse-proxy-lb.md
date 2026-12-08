---
title: "Reverse proxy et load balancing : L4, L7, algorithmes et health checks"
description: "À quoi sert un reverse proxy, différence entre équilibrage L4 et L7, algorithmes de répartition, health checks actifs et passifs, sessions persistantes, et comparaison de Nginx, HAProxy et Traefik."
track: reseau
order: 10
kind: lesson
level: avance
duration: 45
objectives:
  - "Expliquer les rôles d'un reverse proxy : terminaison TLS, routage, cache, protection"
  - "Choisir entre équilibrage L4 et L7 selon le besoin"
  - "Choisir un algorithme de répartition et configurer des health checks"
  - "Comparer Nginx, HAProxy et Traefik pour un cas d'usage donné"
prerequisites:
  - "reseau/07-http-tls"
sources:
  - title: "HAProxy"
    url: "https://www.stephane-robert.info/docs/services/reseau/haproxy/"
    author: "Stéphane Robert"
  - title: "Services web : le parcours"
    url: "https://www.stephane-robert.info/docs/services/web/parcours/"
    author: "Stéphane Robert"
  - title: "Nginx — Using nginx as HTTP load balancer"
    url: "https://nginx.org/en/docs/http/load_balancing.html"
  - title: "HAProxy — Configuration Manual"
    url: "https://docs.haproxy.org/"
  - title: "Traefik — documentation"
    url: "https://doc.traefik.io/traefik/"
videos:
  - title: "HAProxy load balancer (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+haproxy"
    channel: "Xavki"
    lang: fr
  - title: "Load balancing explained L4 vs L7 (search)"
    url: "https://www.youtube.com/results?search_query=layer+4+vs+layer+7+load+balancing+explained"
    lang: en
quiz:
  - q: "Tu dois router `/api` vers un pool et `/` vers un autre, selon l'URL. Quel type d'équilibrage faut-il ?"
    options: ["L4 (TCP)", "L7 (HTTP)", "DNS round robin", "ECMP"]
    answer: 1
    explain: "Seul un équilibreur L7 lit la requête HTTP (chemin, Host, en-têtes). Un équilibreur L4 ne voit que des IP et des ports."
  - q: "Quel algorithme convient le mieux à des requêtes de durées très variables (exports, rapports) ?"
    options: ["Round robin", "Least connections", "Hash de l'IP source", "Aléatoire pur"]
    answer: 1
    explain: "Least connections envoie la requête au serveur qui a le moins de connexions en cours, ce qui compense les requêtes longues. Round robin suppose des requêtes de coût similaire."
  - q: "Quelle est la différence entre un health check actif et un health check passif ?"
    options: ["Aucune", "L'actif envoie des requêtes de test périodiques ; le passif observe les erreurs sur le trafic réel", "Le passif est payant", "L'actif ne marche qu'en L4"]
    answer: 1
    explain: "Nginx open source ne fait que du passif (max_fails, fail_timeout) ; HAProxy et Traefik font de l'actif (check, healthCheck). Les deux se combinent bien."
  - q: "Quel est le principal inconvénient des sessions persistantes (sticky sessions) ?"
    options: ["Elles cassent TLS", "La charge se répartit mal et la perte d'un serveur fait perdre les sessions qu'il portait", "Elles empêchent HTTP/2", "Elles imposent du L4"]
    answer: 1
    explain: "Mieux vaut des applications sans état, avec les sessions dans Redis ou une base. Le sticky est un compromis pour les applications héritées."
---

## Le problème de départ

L'API `relay` tourne sur un serveur. Le trafic augmente, il en faut trois. Comment répartir les requêtes, retirer automatiquement un serveur en panne, déployer une nouvelle version sans coupure, et ne gérer qu'un seul certificat TLS ? La réponse est un composant que tu retrouveras partout, du serveur unique à Kubernetes : le **reverse proxy**, souvent doublé d'un **load balancer**.

## Le reverse proxy

Un *proxy* classique (proxy sortant) agit pour des clients. Un **reverse proxy** agit pour des serveurs : les clients s'y connectent en croyant parler à l'application.

```text
                         ┌──────────────────────────┐      ┌──────────┐
 client ── HTTPS ──────▶ │ reverse proxy            │ ───▶ │ relay #1 │
                         │ - termine TLS            │ ───▶ │ relay #2 │
                         │ - route selon Host/URL   │ ───▶ │ relay #3 │
                         │ - répartit, vérifie      │      └──────────┘
                         │ - limite, met en cache   │ ───▶  statique
                         └──────────────────────────┘
```

Ses rôles :

- **Terminaison TLS** : un seul endroit pour les certificats et la configuration TLS ; les backends parlent HTTP en interne (ou TLS si le réseau n'est pas de confiance).
- **Routage** : par nom (`Host`), par chemin, par en-tête, vers différents services.
- **Répartition de charge** et **retrait des serveurs défaillants**.
- **Protection** : limitation de débit, taille maximale des requêtes, timeouts, masquage de l'architecture interne.
- **Performance** : compression, cache, maintien de connexions vers les backends.
- **Observabilité** : un point unique où journaliser toutes les requêtes avec leur durée.

Le proxy doit transmettre l'identité du client à l'application, qui ne voit sinon que l'IP du proxy :

```text
X-Forwarded-For: 203.0.113.50
X-Forwarded-Proto: https
X-Forwarded-Host: relay.exemple.com
```

En L4, où les en-têtes HTTP n'existent pas, on utilise le **PROXY protocol** (HAProxy) pour transmettre l'IP d'origine.

## L4 ou L7

| | L4 (transport) | L7 (application) |
|---|---|---|
| Voit | IP, ports TCP/UDP | requête HTTP complète : méthode, chemin, Host, en-têtes, cookies |
| Décide par | connexion | requête |
| TLS | transmis tel quel (passthrough) ou terminé | terminé (doit déchiffrer pour lire) |
| Fonctions | répartition, health checks TCP | routage par URL, réécriture, en-têtes, cache, WAF, retries, sticky par cookie |
| Coût | très faible | plus élevé (analyse, chiffrement) |
| Protocoles | tout ce qui est TCP/UDP : PostgreSQL, Redis, MQTT, gRPC brut | HTTP/1.1, HTTP/2, gRPC, WebSocket |
| Exemples | HAProxy `mode tcp`, Nginx `stream`, AWS NLB, IPVS | HAProxy `mode http`, Nginx `http`, Traefik, AWS ALB, Envoy |

Point subtil : avec HTTP/2 ou gRPC, un client ouvre **une seule** connexion longue et y multiplexe toutes ses requêtes. Un équilibreur L4 enverra alors tout ce client vers un seul backend. Pour répartir requête par requête, il faut du L7.

## Les algorithmes de répartition

| Algorithme | Principe | Quand l'utiliser |
|---|---|---|
| Round robin | chacun son tour | requêtes homogènes, serveurs identiques (défaut presque partout) |
| Pondéré | round robin avec des poids | serveurs de tailles différentes, déploiement canari (90/10) |
| Least connections | le serveur le moins occupé | requêtes de durées variables, connexions longues (WebSocket) |
| Hash de l'IP source | même client, même serveur | affinité simple sans cookie |
| Hash cohérent (URI, clé) | même ressource, même serveur | caches : maximise le taux de succès, peu de redistribution si un nœud change |
| Random two choices | tirer deux serveurs, prendre le moins chargé | grands pools, plusieurs équilibreurs en parallèle |

## Health checks

Un load balancer qui envoie du trafic à un serveur mort produit des erreurs. Deux mécanismes complémentaires :

- **Passif** : le proxy observe le trafic réel ; après N échecs, il écarte le serveur pendant un temps. Nginx open source : `max_fails=3 fail_timeout=30s`.
- **Actif** : le proxy interroge lui-même chaque serveur à intervalle régulier (`GET /healthz` toutes les 2 secondes, par exemple), le retire après N échecs consécutifs et le réintègre après M succès. HAProxy : `option httpchk` et `check inter 2s fall 3 rise 2`.

Bonnes pratiques :

- Un endpoint dédié et léger : `/healthz` pour « le processus vit », `/readyz` pour « prêt à recevoir du trafic » (base joignable, cache chaud). C'est ce que fournit `relay`, et c'est la même distinction que les sondes liveness et readiness de Kubernetes.
- Le check de readiness ne doit pas dépendre de services **partagés** par tous les backends : si la base tombe, tous les backends échouent leur check en même temps et le load balancer n'a plus personne. Parfois mieux vaut servir des erreurs explicites.
- Combine avec des **retries** sur une autre instance pour les requêtes idempotentes (`proxy_next_upstream` dans Nginx, `retry-on` dans HAProxy).

### Drainage et déploiements

Pour retirer un serveur proprement (maintenance, déploiement), on le passe en mode **drain** : plus de nouvelles connexions, mais les connexions en cours se terminent. Côté application, il faut gérer `SIGTERM` : arrêter d'accepter, finir les requêtes en cours, puis quitter. C'est la base du déploiement progressif (*rolling update*) sans erreur.

## Sessions persistantes

Certaines applications gardent la session utilisateur en mémoire locale. Si la requête suivante arrive sur un autre serveur, l'utilisateur est déconnecté. Les **sticky sessions** renvoient un client vers le même serveur :

- par **cookie** inséré par le load balancer (L7, le plus fiable) ;
- par **hash de l'IP** (L4 ou L7 ; fragile derrière un NAT d'entreprise où des milliers d'utilisateurs partagent une IP).

C'est un pansement : la répartition se déséquilibre et la perte d'un serveur détruit ses sessions. La bonne solution est une application **sans état**, avec les sessions dans Redis ou en base, ou des jetons signés côté client.

## Nginx, HAProxy, Traefik

| | Nginx | HAProxy | Traefik |
|---|---|---|---|
| Nature | serveur web + reverse proxy | load balancer spécialisé | proxy « cloud native » |
| Configuration | fichiers, rechargement à chaud | fichier, rechargement sans coupure, API runtime | dynamique : labels Docker, CRD Kubernetes, fichiers |
| Health checks actifs | version commerciale (Plus) ; passifs en open source | oui, très riches | oui |
| L4 | module `stream` | `mode tcp` | routeurs TCP/UDP |
| Fichiers statiques | excellent | non | non |
| Observabilité | logs, `stub_status` | page de stats, métriques Prometheus intégrées | tableau de bord, métriques Prometheus, traces |
| Let's Encrypt | via certbot | via outils externes | intégré |
| Point fort | polyvalence, statique, cache | performance, finesse du load balancing, ACL | découverte automatique des services |

Exemples équivalents d'un pool de trois instances `relay` :

```text
# Nginx
upstream relay {
    least_conn;
    server 10.0.1.11:8080 max_fails=3 fail_timeout=30s;
    server 10.0.1.12:8080 max_fails=3 fail_timeout=30s;
    server 10.0.1.13:8080 backup;
    keepalive 32;
}
server {
    listen 443 ssl;
    http2 on;
    server_name relay.exemple.com;
    ssl_certificate     /etc/ssl/relay/fullchain.crt;
    ssl_certificate_key /etc/ssl/relay/server.key;
    location / {
        proxy_pass http://relay;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_next_upstream error timeout http_502 http_503;
    }
}
```

```text
# HAProxy
frontend fe_https
    bind :443 ssl crt /etc/haproxy/certs/relay.pem alpn h2,http/1.1
    default_backend be_relay

backend be_relay
    balance leastconn
    option httpchk GET /readyz
    http-check expect status 200
    default-server inter 2s fall 3 rise 2
    server relay1 10.0.1.11:8080 check
    server relay2 10.0.1.12:8080 check
    server relay3 10.0.1.13:8080 check backup
```

```yaml
# Traefik : labels Docker Compose sur le service relay
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.relay.rule=Host(`relay.exemple.com`)"
  - "traefik.http.routers.relay.tls.certresolver=letsencrypt"
  - "traefik.http.services.relay.loadbalancer.server.port=8080"
  - "traefik.http.services.relay.loadbalancer.healthcheck.path=/healthz"
  - "traefik.http.services.relay.loadbalancer.healthcheck.interval=5s"
```

La directive `http2 on;` existe depuis Nginx 1.25.1 ; sur les versions plus anciennes, on écrit `listen 443 ssl http2;`. Dans HAProxy, `crt` attend un fichier PEM contenant le certificat, la chaîne et la clé concaténés.

> [!TIP]
> En pratique : **Traefik** quand les services apparaissent et disparaissent souvent (Docker, Kubernetes) ; **HAProxy** pour un équilibreur dédié, performant et finement observable ; **Nginx** quand il faut aussi servir des fichiers statiques ou mettre en cache. Dans Kubernetes, ces rôles sont tenus par un *ingress controller* ou la *Gateway API*, souvent implémentés avec ces mêmes logiciels.

## Haute disponibilité du load balancer

Un load balancer unique est un point de défaillance unique. Les solutions : deux instances avec une **IP virtuelle** qui bascule (keepalived et VRRP), plusieurs instances derrière un DNS ou de l'**anycast**, ou un load balancer managé du cloud, lui-même redondant.

## À retenir

- Le reverse proxy centralise TLS, routage, répartition, protection et logs ; il transmet l'IP client par `X-Forwarded-For` ou le PROXY protocol.
- L4 répartit des connexions, L7 des requêtes HTTP ; HTTP/2 et gRPC demandent du L7 pour bien répartir.
- Round robin par défaut, least connections pour des durées variables, hash cohérent pour les caches.
- Health checks actifs et passifs, endpoints `/healthz` et `/readyz`, drainage et `SIGTERM` pour déployer sans erreur.
- Évite le sticky : rends l'application sans état. Choisis Nginx, HAProxy ou Traefik selon le contexte.
