---
title: "OSI et TCP/IP : les couches comme méthode de diagnostic"
description: "Les modèles OSI et TCP/IP vus par un Ops : à quoi sert chaque couche, comment l'encapsulation fonctionne, ce qu'est la MTU, et comment déboguer une panne réseau couche par couche."
track: reseau
order: 1
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Associer chaque couche à ses protocoles, ses adresses et ses outils de diagnostic"
  - "Décrire l'encapsulation d'une requête HTTP jusqu'à la trame Ethernet"
  - "Expliquer la MTU, la fragmentation et diagnostiquer un problème de MTU"
  - "Appliquer une démarche de diagnostic de bas en haut"
sources:
  - title: "Réseau : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/reseaux/fondamentaux/parcours/"
    author: "Stéphane Robert"
  - title: "RFC 1122 — Requirements for Internet Hosts"
    url: "https://www.rfc-editor.org/rfc/rfc1122"
  - title: "RFC 8899 — Packetization Layer Path MTU Discovery"
    url: "https://www.rfc-editor.org/rfc/rfc8899"
  - title: "roadmap.sh — DevOps (networking)"
    url: "https://roadmap.sh/devops"
videos:
  - title: "Le modèle OSI expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=mod%C3%A8le+OSI+expliqu%C3%A9+r%C3%A9seau"
    lang: fr
  - title: "OSI model explained (search)"
    url: "https://www.youtube.com/results?search_query=networkchuck+osi+model"
    channel: "NetworkChuck"
    lang: en
quiz:
  - q: "Une application répond en local (`curl localhost:8080` OK) mais pas depuis une autre machine. Quelle couche vérifies-tu en premier ?"
    options: ["La couche physique", "Le socket d'écoute et le pare-feu (couches 3-4) : l'app écoute peut-être sur 127.0.0.1 seulement", "Le DNS", "Le certificat TLS"]
    answer: 1
    explain: "ss -tlnp montre l'adresse d'écoute. Une app liée à 127.0.0.1 n'accepte pas de connexion venant du réseau ; ensuite viennent le pare-feu et le routage."
  - q: "Quelle est la taille maximale d'un segment TCP (MSS) sur un lien Ethernet standard en IPv4 sans options ?"
    options: ["1500 octets", "1480 octets", "1460 octets", "9000 octets"]
    answer: 2
    explain: "MTU 1500 moins 20 octets d'en-tête IPv4 moins 20 octets d'en-tête TCP = 1460 octets de données."
  - q: "Pourquoi `ping -M do -s 1472 <ip>` est-il utile ?"
    options: ["Il teste le DNS", "Il envoie un paquet de 1500 octets avec l'interdiction de fragmenter, pour vérifier que la MTU du chemin atteint 1500", "Il mesure la bande passante", "Il force IPv6"]
    answer: 1
    explain: "1472 octets de données + 8 d'en-tête ICMP + 20 d'en-tête IP = 1500. Si un lien du chemin a une MTU plus petite, le paquet est refusé au lieu d'être fragmenté."
  - q: "À quelle couche du modèle TCP/IP appartient ARP ?"
    options: ["Application", "Transport", "Entre la couche réseau et la couche liaison : il traduit une IPv4 en adresse MAC sur le lien local", "Physique"]
    answer: 2
    explain: "ARP sert à trouver l'adresse MAC correspondant à une IPv4 sur le réseau local. En IPv6, ce rôle est tenu par NDP, qui repose sur ICMPv6."
---

## Le problème de départ

« L'application ne répond pas. » Cette phrase peut cacher un câble débranché, une route manquante, un pare-feu, un DNS qui renvoie une vieille adresse, un certificat expiré ou une API qui plante. Sans méthode, tu testes au hasard. Les modèles en couches donnent **un ordre de diagnostic** : chaque couche repose sur celle du dessous, donc on vérifie de bas en haut, ou on coupe le problème en deux.

## Deux modèles, un usage

Le modèle **OSI** (7 couches) est un modèle de référence ; le modèle **TCP/IP** (4 couches) décrit ce qui tourne réellement. En pratique, on utilise les numéros OSI dans le vocabulaire (« un load balancer L4 », « un problème de couche 2 ») et l'architecture TCP/IP dans les faits.

| OSI | TCP/IP | Unité | Adresse | Exemples | Outils de diagnostic |
|---|---|---|---|---|---|
| 7 Application | Application | message | URL, nom | HTTP, DNS, SSH, TLS* | `curl -v`, `dig`, `openssl s_client` |
| 6 Présentation | Application | | | encodage, TLS* | |
| 5 Session | Application | | | | |
| 4 Transport | Transport | segment / datagramme | port | TCP, UDP, QUIC | `ss`, `nc`, `tcpdump` |
| 3 Réseau | Internet | paquet | adresse IP | IPv4, IPv6, ICMP | `ip route`, `ping`, `traceroute`, `mtr` |
| 2 Liaison | Accès réseau | trame | adresse MAC | Ethernet, Wi-Fi, ARP, VLAN | `ip link`, `ip neigh`, `bridge` |
| 1 Physique | Accès réseau | bit | | câble, fibre, radio | `ethtool`, LED du switch |

*TLS est difficile à classer : il chiffre au-dessus de TCP et sous HTTP. Retiens simplement qu'il se situe entre le transport et l'application.

> [!NOTE]
> Les couches 5 et 6 n'ont presque pas d'existence propre dans la pile TCP/IP : leurs fonctions sont intégrées aux applications ou à TLS. Personne ne te demandera de déboguer « la couche session ».

## L'encapsulation

Quand `curl` envoie `GET /healthz`, chaque couche ajoute son en-tête autour des données de la couche supérieure :

```text
Application  :                                  [ GET /healthz HTTP/1.1 ... ]
Transport    :                    [ TCP 20 o  |  données HTTP              ]
Réseau       :          [ IP 20 o | TCP | données                          ]
Liaison      : [ Eth 14 o | IP | TCP | données                    | FCS 4 o ]
Physique     : 010110100101...
```

- L'en-tête **TCP** contient les ports source et destination, les numéros de séquence et les drapeaux (SYN, ACK, FIN, RST).
- L'en-tête **IP** contient les adresses IP source et destination, le TTL et le protocole transporté.
- L'en-tête **Ethernet** contient les adresses MAC source et destination : celle de la machine voisine sur le lien, pas celle de la destination finale.

Ce dernier point est essentiel : **les adresses IP restent les mêmes de bout en bout** (hors NAT), alors que **les adresses MAC changent à chaque saut** de routeur. Pour joindre une IP hors de ton sous-réseau, ta machine envoie la trame à la MAC de la **passerelle**, trouvée grâce à ARP.

À la réception, chaque couche retire son en-tête et passe le reste au-dessus : c'est la désencapsulation. Le champ « protocole » de l'en-tête IP (6 pour TCP, 17 pour UDP) et le port de destination indiquent à qui remettre les données.

## La MTU et ses pièges

La **MTU** (*Maximum Transmission Unit*) est la taille maximale d'un paquet IP sur un lien. Sur Ethernet, elle vaut 1500 octets par défaut.

```text
MTU Ethernet              1500
 - en-tête IPv4             20
 - en-tête TCP              20
 = MSS (données TCP)      1460
```

Les tunnels et l'encapsulation réduisent la MTU disponible : VPN (WireGuard, IPsec), VXLAN des réseaux Kubernetes (en-tête de 50 octets), PPPoE (1492). Si un paquet trop gros rencontre un lien plus petit :

- en IPv4, un routeur peut le **fragmenter**, sauf si le bit *Don't Fragment* (DF) est positionné, ce que fait TCP ; il renvoie alors un message ICMP « Fragmentation needed » ;
- en IPv6, les routeurs ne fragmentent jamais ; ils renvoient ICMPv6 « Packet Too Big ».

C'est le mécanisme de **Path MTU Discovery**. Le piège classique : un pare-feu qui bloque **tout** ICMP casse ce mécanisme. Symptôme typique : le handshake TCP et les petites requêtes passent, mais les grosses réponses (une page web, un `git clone`, un `docker pull`) restent bloquées indéfiniment. On parle de *trou noir PMTU*.

```bash
ip link show eth0 | grep -o 'mtu [0-9]*'       # MTU de l'interface
ping -M do -s 1472 -c 3 1.1.1.1                # 1472 + 8 ICMP + 20 IP = 1500, sans fragmentation (Linux)
ping -M do -s 1400 -c 3 1.1.1.1                # réduire jusqu'à ce que ça passe
tracepath 1.1.1.1                              # découvre la PMTU saut par saut
```

> [!WARNING]
> Ne bloque jamais tout ICMP « par sécurité ». Autorise au minimum les types *destination unreachable* (dont fragmentation needed) et, en IPv6, *packet too big* et la découverte de voisins, sinon IPv6 ne fonctionne tout simplement pas.

## Diagnostiquer couche par couche

Voici la démarche quand « ça ne marche pas » entre ta machine et `api.exemple.com:443` :

```bash
# Couche 1-2 : l'interface est-elle UP, avec un lien ?
ip -br link
ip neigh                                     # la passerelle a-t-elle une entrée MAC (REACHABLE/STALE) ?

# Couche 3 : ai-je une IP, une route, et la passerelle répond-elle ?
ip -br addr
ip route get 93.184.215.14                   # quelle interface et quelle passerelle seraient utilisées
ping -c 3 "$(ip route | awk '/default/ {print $3; exit}')"
mtr -rwc 10 api.exemple.com                  # où les paquets se perdent-ils ?

# Résolution de noms (application, mais à tester tôt)
dig +short api.exemple.com

# Couche 4 : le port est-il joignable ?
nc -vz -w 3 api.exemple.com 443

# Couche 7 : TLS et HTTP
curl -sv https://api.exemple.com/healthz -o /dev/null
```

Interprète les réponses :

| Symptôme | Couche probable |
|---|---|
| `ip link` montre `NO-CARRIER` ou `state DOWN` | 1-2 : câble, interface, VM |
| `ip neigh` : passerelle en `FAILED` | 2 : VLAN, switch, ARP |
| `Network is unreachable` | 3 : pas de route |
| `ping` passe, `nc` expire (timeout) | 4 : pare-feu qui jette les paquets |
| `nc` : `Connection refused` | 4 : rien n'écoute sur ce port (ou rejet explicite) |
| `nc` passe, `curl` échoue sur le certificat | TLS |
| `curl` renvoie 502 ou 503 | 7 : l'application ou son backend |

> [!TIP]
> *Refused* et *timeout* ne disent pas la même chose. *Connection refused* signifie qu'une machine a répondu par un RST : la route et le pare-feu sont bons, mais personne n'écoute. Un *timeout* signifie qu'aucune réponse n'est revenue : paquet jeté par un pare-feu, mauvaise route, ou machine éteinte.

Tu n'es pas obligé de tout tester dans l'ordre. Une technique efficace consiste à partir du milieu : si `nc -vz` réussit, les couches 1 à 4 sont bonnes et tu peux te concentrer sur TLS et HTTP.

## Ce qu'un Ops doit savoir citer

- Les ports courants : 22 SSH, 53 DNS, 80 HTTP, 443 HTTPS, 123 NTP, 5432 PostgreSQL, 6379 Redis, 6443 API Kubernetes.
- Les numéros de protocole IP : 1 ICMP, 6 TCP, 17 UDP.
- Les tailles : MTU 1500, MSS 1460, en-têtes IPv4 et TCP de 20 octets minimum, IPv6 de 40 octets.
- La différence entre un équipement L2 (switch : regarde les MAC), L3 (routeur : regarde les IP), L4 (load balancer TCP : regarde IP et ports) et L7 (reverse proxy : regarde l'URL, les en-têtes, les cookies).

## À retenir

- Les couches donnent un ordre de diagnostic : lien, adresse et route, port, puis TLS et application.
- Les IP restent identiques de bout en bout (hors NAT), les MAC changent à chaque saut.
- MTU 1500 et MSS 1460 sur Ethernet ; tunnels et overlays réduisent la MTU.
- Bloquer tout ICMP casse la découverte de MTU et IPv6.
- *Refused* = personne n'écoute ; *timeout* = paquet perdu ou filtré.
