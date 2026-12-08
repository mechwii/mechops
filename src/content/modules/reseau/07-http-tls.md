---
title: "HTTP et TLS : ce qui se passe vraiment entre le client et le serveur"
description: "Les versions HTTP/1.1, HTTP/2 et HTTP/3, méthodes, codes de statut et en-têtes utiles en exploitation, puis TLS : handshake, chaîne de certificats, SNI, et automatisation avec Let's Encrypt et ACME."
track: reseau
order: 7
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Lire une requête et une réponse HTTP brutes et interpréter les codes de statut"
  - "Comparer HTTP/1.1, HTTP/2 et HTTP/3 et leurs conséquences pour l'infrastructure"
  - "Décrire le handshake TLS 1.3 et la validation d'une chaîne de certificats"
  - "Expliquer le fonctionnement d'ACME et choisir entre les défis HTTP-01 et DNS-01"
prerequisites:
  - "reseau/05-dns"
sources:
  - title: "Services web : le parcours"
    url: "https://www.stephane-robert.info/docs/services/web/parcours/"
    author: "Stéphane Robert"
  - title: "MDN — HTTP"
    url: "https://developer.mozilla.org/fr/docs/Web/HTTP"
  - title: "RFC 8446 — TLS 1.3"
    url: "https://www.rfc-editor.org/rfc/rfc8446"
  - title: "Let's Encrypt — How It Works"
    url: "https://letsencrypt.org/how-it-works/"
videos:
  - title: "Comprendre HTTPS et TLS (recherche)"
    url: "https://www.youtube.com/results?search_query=comprendre+https+tls+certificat"
    lang: fr
  - title: "TLS handshake explained (search)"
    url: "https://www.youtube.com/results?search_query=tls+1.3+handshake+explained"
    lang: en
quiz:
  - q: "Un reverse proxy renvoie 502. Où chercher en premier ?"
    options: ["Le certificat du client", "Le backend : le proxy n'a pas obtenu de réponse valide (service arrêté, port faux, crash)", "Le DNS public", "Le navigateur"]
    answer: 1
    explain: "502 Bad Gateway signifie que l'intermédiaire a reçu une réponse invalide ou une erreur de connexion vers l'amont. 504 indique un délai dépassé vers l'amont."
  - q: "Quel est le rôle de l'extension SNI dans TLS ?"
    options: ["Chiffrer le nom de domaine", "Indiquer au serveur le nom demandé pour qu'il présente le bon certificat parmi plusieurs sur la même IP", "Compresser les en-têtes", "Signer les certificats"]
    answer: 1
    explain: "Sans SNI, un serveur qui héberge plusieurs domaines sur une IP ne saurait pas quel certificat présenter avant le chiffrement. Le SNI est envoyé en clair dans le ClientHello (ECH vise à le masquer)."
  - q: "Pourquoi un serveur doit-il envoyer le certificat intermédiaire avec le sien ?"
    options: ["Pour accélérer le chiffrement", "Le client n'a en général que les racines ; sans l'intermédiaire, il ne peut pas construire la chaîne jusqu'à une racine de confiance", "C'est facultatif dans tous les cas", "Pour le SNI"]
    answer: 1
    explain: "Les navigateurs compensent parfois (cache, téléchargement AIA), mais curl, les bibliothèques et les outils en ligne de commande échouent. On sert toujours la « fullchain »."
  - q: "Quel défi ACME faut-il pour obtenir un certificat wildcard `*.exemple.com` ?"
    options: ["HTTP-01", "DNS-01", "TLS-ALPN-01", "Aucun, les wildcards sont automatiques"]
    answer: 1
    explain: "Let's Encrypt n'émet des certificats wildcard qu'avec DNS-01 : il faut prouver le contrôle de la zone en créant un enregistrement TXT _acme-challenge."
---

## Le problème de départ

Une API répond 200 en local et 502 derrière le load balancer. Un client se plaint d'une erreur de certificat que tu ne reproduis pas dans ton navigateur. Le certificat de production expire dans trois jours et personne ne sait qui l'a installé. Ces trois incidents relèvent de HTTP et TLS, deux protocoles que tout Ops manipule chaque jour à travers Nginx, les ingress Kubernetes et les load balancers cloud.

## Anatomie d'un échange HTTP

HTTP est un protocole texte de requête-réponse (jusqu'à HTTP/1.1 ; HTTP/2 et 3 sont binaires mais gardent la même sémantique).

```text
GET /api/notes?limit=10 HTTP/1.1            <- méthode, chemin, version
Host: relay.exemple.com                     <- obligatoire en HTTP/1.1
User-Agent: curl/8.5.0
Accept: application/json
Authorization: Bearer eyJhbGciOi...
                                            <- ligne vide : fin des en-têtes
```

```text
HTTP/1.1 200 OK                             <- version, code, raison
Content-Type: application/json
Content-Length: 87
Cache-Control: no-store

{"notes": [...]}
```

L'en-tête `Host` permet d'héberger des centaines de sites sur une seule IP : c'est ce que regarde un reverse proxy pour choisir le *virtual host*.

### Méthodes

| Méthode | Usage | Sûre | Idempotente |
|---|---|---|---|
| `GET` | lire | oui | oui |
| `HEAD` | comme GET sans corps | oui | oui |
| `POST` | créer, déclencher une action | non | non |
| `PUT` | remplacer une ressource | non | oui |
| `PATCH` | modifier partiellement | non | non (en général) |
| `DELETE` | supprimer | non | oui |
| `OPTIONS` | capacités, préflight CORS | oui | oui |

L'idempotence compte pour l'exploitation : un proxy ou un client peut **rejouer** sans risque une requête idempotente après une erreur réseau, jamais un `POST`.

### Codes de statut

| Classe | Codes à connaître |
|---|---|
| 2xx succès | 200 OK, 201 Created, 204 No Content |
| 3xx redirection | 301 permanente, 302/307 temporaire, 308 permanente en gardant la méthode, 304 Not Modified (cache) |
| 4xx erreur client | 400 requête invalide, 401 non authentifié, 403 interdit, 404 introuvable, 405 méthode refusée, 408 délai, 413 corps trop gros, 429 trop de requêtes |
| 5xx erreur serveur | 500 erreur interne, 502 Bad Gateway, 503 Service Unavailable, 504 Gateway Timeout |

Pour un Ops, les 5xx racontent où est le problème : **500** vient de l'application elle-même ; **502** signifie que le proxy n'a pas pu parler correctement au backend (connexion refusée, réponse invalide) ; **503** que le service est volontairement indisponible ou sans backend sain ; **504** que le backend a mis trop de temps. Un **413** derrière Nginx vient souvent de `client_max_body_size`, réglé à 1 Mo par défaut.

### En-têtes utiles en exploitation

| En-tête | Rôle |
|---|---|
| `X-Forwarded-For`, `X-Forwarded-Proto`, `Forwarded` | IP et schéma d'origine du client, ajoutés par les proxys |
| `X-Request-ID` | identifiant de corrélation entre logs |
| `Cache-Control`, `ETag`, `Last-Modified` | politique de cache |
| `Strict-Transport-Security` | impose HTTPS au navigateur (HSTS) |
| `Content-Security-Policy`, `X-Content-Type-Options` | durcissement côté navigateur |
| `Retry-After` | avec 429 ou 503, quand réessayer |
| `Connection: keep-alive` | réutiliser la connexion TCP (défaut en HTTP/1.1) |

> [!WARNING]
> `X-Forwarded-For` est fourni par le client et peut être falsifié. Une application ne doit lui faire confiance que s'il est réécrit par un proxy de confiance (`real_ip` dans Nginx, `ProxyFix` dans Flask).

## HTTP/1.1, HTTP/2, HTTP/3

| | HTTP/1.1 | HTTP/2 | HTTP/3 |
|---|---|---|---|
| Transport | TCP | TCP | QUIC sur UDP |
| Format | texte | binaire, en-têtes compressés (HPACK) | binaire (QPACK) |
| Requêtes parallèles | une à la fois par connexion (les navigateurs ouvrent environ 6 connexions) | multiplexage de flux sur une connexion | multiplexage sans blocage entre flux |
| Blocage en tête de file | au niveau HTTP | au niveau TCP (un paquet perdu bloque tous les flux) | supprimé |
| Chiffrement | optionnel | obligatoire en pratique (navigateurs) | intégré, TLS 1.3 |
| Établissement | TCP + TLS | TCP + TLS | 1 RTT, 0-RTT en reprise |

Conséquences pour l'infrastructure : HTTP/2 est négocié pendant le handshake TLS grâce à **ALPN** ; HTTP/3 exige d'ouvrir **UDP 443** dans les pare-feu et est annoncé par l'en-tête `Alt-Svc`. Beaucoup de reverse proxys parlent HTTP/2 au client mais HTTP/1.1 aux backends, ce qui suffit le plus souvent.

## TLS : chiffrer et authentifier

TLS apporte trois garanties : **confidentialité** (chiffrement), **intégrité** (pas de modification en route) et **authentification du serveur** (c'est bien `relay.exemple.com`, prouvé par un certificat). Utilise TLS 1.2 ou 1.3 ; les versions antérieures sont dépréciées.

### Le handshake TLS 1.3

```text
Client                                              Serveur
  │ ClientHello : versions, suites, clé éphémère,      │
  │               SNI = relay.exemple.com, ALPN = h2   │
  │ ─────────────────────────────────────────────────▶ │
  │      ServerHello : suite choisie, clé éphémère     │
  │      { Certificate, CertificateVerify, Finished }  │  (déjà chiffré)
  │ ◀───────────────────────────────────────────────── │
  │ { Finished }  puis requête HTTP chiffrée           │
  │ ─────────────────────────────────────────────────▶ │
```

- L'échange de clés éphémères (ECDHE) donne une clé de session et la **confidentialité persistante** (*forward secrecy*) : voler plus tard la clé privée du serveur ne permet pas de déchiffrer les échanges passés.
- Le serveur prouve qu'il possède la clé privée correspondant au certificat en signant le handshake (`CertificateVerify`).
- TLS 1.3 ne coûte qu'**un aller-retour**, contre deux pour TLS 1.2.

### La chaîne de certificats

Un certificat X.509 lie une **clé publique** à des **noms** (dans l'extension *Subject Alternative Name*, SAN), pour une **période de validité**, avec la **signature** d'une autorité de certification (CA).

```text
ISRG Root X1                (racine : préinstallée dans le magasin du système)
   └── signe : R11 (intermédiaire)       <- envoyé par le serveur
          └── signe : relay.exemple.com  <- envoyé par le serveur
```

Le client valide : chaque signature de la chaîne jusqu'à une racine de confiance, les dates, le nom demandé présent dans les SAN (le champ CN n'est plus utilisé pour cela), et éventuellement la révocation. Les erreurs les plus fréquentes en production :

| Erreur | Cause |
|---|---|
| `certificate has expired` | renouvellement oublié |
| `unable to get local issuer certificate` | intermédiaire manquant : le serveur n'envoie pas la *fullchain* |
| `hostname mismatch` / `no alternative certificate subject name matches` | le nom appelé n'est pas dans les SAN |
| `self-signed certificate in certificate chain` | CA interne non installée côté client |

Les magasins de confiance : `/etc/ssl/certs/ca-certificates.crt` sur Debian/Ubuntu (mis à jour par `update-ca-certificates`), mais Python `requests`, Java ou Node.js peuvent avoir **leur propre** magasin, d'où des erreurs qui ne se reproduisent pas avec curl.

## Let's Encrypt et ACME

Let's Encrypt délivre gratuitement des certificats valables **90 jours**, grâce au protocole **ACME** (RFC 8555), qui automatise la preuve de contrôle du domaine.

1. Le client ACME (certbot, acme.sh, Caddy, Traefik, cert-manager) crée un compte et demande un certificat pour `relay.exemple.com`.
2. L'autorité propose un **défi**.
3. Le client le relève, l'autorité vérifie, puis signe le certificat (le client envoie une CSR).
4. Le client installe le certificat et le **renouvelle automatiquement** environ 30 jours avant expiration.

| Défi | Preuve | Avantages | Limites |
|---|---|---|---|
| HTTP-01 | servir un jeton sur `http://domaine/.well-known/acme-challenge/` | simple, aucun accès DNS | port 80 joignable depuis Internet, pas de wildcard |
| DNS-01 | créer un TXT `_acme-challenge.domaine` | wildcards, serveurs non exposés | nécessite une API DNS et ses identifiants |
| TLS-ALPN-01 | répondre sur le port 443 avec un certificat spécial | pas de port 80 | rarement supporté hors proxys intégrés |

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d relay.exemple.com          # obtient, configure Nginx, programme le renouvellement
sudo certbot renew --dry-run                        # tester le renouvellement
systemctl list-timers | grep certbot
```

> [!TIP]
> Utilise l'environnement **staging** de Let's Encrypt (`--staging` avec certbot) pendant tes tests : la production applique des limites de débit (nombre de certificats par domaine et par semaine), et les dépasser bloque les émissions pendant plusieurs jours.

> [!IMPORTANT]
> Un certificat qui expire est l'incident le plus évitable qui soit. Surveille la date d'expiration de chaque point d'entrée (le *blackbox exporter* de Prometheus expose `probe_ssl_earliest_cert_expiry`) et alerte à 21 jours. La piste observabilité le met en place.

## À retenir

- Une requête HTTP = méthode, chemin, en-têtes (dont `Host`), corps ; les 5xx localisent la panne (500 app, 502/504 amont, 503 indisponible).
- HTTP/2 multiplexe sur TCP et se négocie par ALPN ; HTTP/3 tourne sur QUIC et demande UDP 443.
- TLS 1.3 : un aller-retour, clés éphémères, authentification du serveur par certificat.
- Sers toujours la chaîne complète ; le nom doit figurer dans les SAN.
- ACME automatise des certificats de 90 jours : HTTP-01 pour le cas simple, DNS-01 pour les wildcards et les serveurs internes.
