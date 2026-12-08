---
title: "Réseaux Docker : bridge, DNS, publication de ports et iptables"
description: "Comment les conteneurs communiquent : bridge par défaut et réseaux personnalisés avec DNS intégré, modes host et none, idée de l'overlay, publication de ports et règles iptables générées par Docker."
track: docker
order: 9
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Expliquer pourquoi deux conteneurs ne se résolvent pas par leur nom sur le bridge par défaut"
  - "Créer un réseau personnalisé et faire communiquer des conteneurs par DNS"
  - "Choisir entre les pilotes bridge, host, none, overlay et macvlan"
  - "Lire les règles NAT créées par la publication d'un port"
  - "Déboguer la connectivité avec netshoot"
prerequisites:
  - "docker/03-lab-premiers-conteneurs"
sources:
  - title: "Les réseaux Docker"
    url: "https://www.stephane-robert.info/docs/conteneurs/moteurs-conteneurs/docker/network/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Networking overview"
    url: "https://docs.docker.com/engine/network/"
  - title: "Docker Docs — Packet filtering and firewalls"
    url: "https://docs.docker.com/engine/network/packet-filtering-firewalls/"
  - title: "netshoot — boîte à outils réseau"
    url: "https://github.com/nicolaka/netshoot"
videos:
  - title: "Docker : les réseaux (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+docker+r%C3%A9seau+network"
    channel: "Xavki"
    lang: fr
  - title: "Docker networking explained (search)"
    url: "https://www.youtube.com/results?search_query=networkchuck+docker+networking"
    channel: "NetworkChuck"
    lang: en
quiz:
  - q: "Deux conteneurs api et db sont sur un réseau créé avec docker network create app. Comment api joint-il db ?"
    options: ["Par l'IP de l'hôte", "Par le nom db, résolu par le DNS intégré de Docker (127.0.0.11)", "Uniquement avec --link", "Il faut publier le port de db avec -p"]
    answer: 1
    explain: "Les réseaux personnalisés fournissent une résolution DNS par nom de conteneur et alias. Inutile de publier le port de db : la publication ne sert qu'à l'accès depuis l'extérieur."
  - q: "Pourquoi un port publié avec -p 5432:5432 reste-t-il joignable depuis Internet malgré ufw deny 5432 ?"
    options: ["ufw est cassé", "Docker fait un DNAT en PREROUTING : le trafic passe par la chaîne FORWARD, pas par INPUT où ufw filtre", "PostgreSQL ignore le pare-feu", "C'est faux, ufw bloque bien"]
    answer: 1
    explain: "Le trafic destiné à un conteneur est redirigé avant d'atteindre INPUT. Il faut publier sur 127.0.0.1 ou filtrer dans la chaîne DOCKER-USER."
  - q: "Que fait --network none ?"
    options: ["Utilise le réseau de l'hôte", "Ne donne au conteneur qu'une interface loopback", "Supprime le conteneur", "Crée un réseau overlay"]
    answer: 1
    explain: "Le conteneur a son namespace réseau avec seulement lo. Utile pour des traitements qui ne doivent rien envoyer ni recevoir."
  - q: "À quoi sert un réseau overlay ?"
    options: ["À relier des conteneurs répartis sur plusieurs hôtes Docker (Swarm) via un tunnel VXLAN", "À accélérer le bridge", "À chiffrer les volumes", "À remplacer le DNS"]
    answer: 0
    explain: "L'overlay encapsule le trafic entre hôtes en VXLAN. Il nécessite Swarm ; Kubernetes utilise ses propres plugins CNI pour le même besoin."
---

## Le problème de départ

Ton API tourne dans un conteneur, PostgreSQL dans un autre. Dans la config, tu mets `localhost:5432` : connexion refusée. Tu mets l'IP du conteneur base de données : ça marche, jusqu'au prochain redémarrage où l'IP change. Tu publies le port 5432 « pour que ça marche » et ta base se retrouve exposée sur Internet. Comprendre le réseau Docker évite ces trois erreurs.

## Le modèle mental

Chaque conteneur a son propre **namespace réseau** : ses interfaces, sa table de routage, son `localhost`. `localhost` dans un conteneur, c'est **le conteneur lui-même**, jamais l'hôte ni un autre conteneur. Pour relier ce namespace au monde, Docker crée une paire d'interfaces virtuelles (`veth`) : un bout dans le conteneur (`eth0`), l'autre branché sur un **bridge** Linux de l'hôte, un switch virtuel.

```text
                         Hôte
  ┌────────────────────────────────────────────────────────┐
  │   eth0 (192.168.1.10) ◀── NAT (iptables/nftables) ──┐  │
  │                                                     │  │
  │   docker0 (172.17.0.1/16)      br-xxxx (172.18.0.1) │  │
  │     ├── vethA ──▶ [web  eth0 172.17.0.2]            │  │
  │     └── vethB ──▶ [tmp  eth0 172.17.0.3]            │  │
  │                    br-xxxx ├── vethC ──▶ [api 172.18.0.2]
  │                            └── vethD ──▶ [db  172.18.0.3]
  └────────────────────────────────────────────────────────┘
```

```bash
ip link show type bridge             # docker0 et les br-xxxx des réseaux personnalisés
docker network ls
# NETWORK ID   NAME     DRIVER   SCOPE
# ...          bridge   bridge   local
# ...          host     host     local
# ...          none     null     local
```

## Les pilotes réseau

| Pilote | Isolation | DNS par nom | Usage |
|---|---|---|---|
| `bridge` par défaut (`docker0`) | Namespace propre, NAT | **Non** | Hérité, à éviter pour des applications multi-conteneurs |
| `bridge` personnalisé | Namespace propre, NAT, isolé des autres réseaux | **Oui** | Le cas normal sur un hôte |
| `host` | Aucune : partage la pile réseau de l'hôte | Sans objet | Performances, outils réseau ; Linux principalement |
| `none` | Seulement `lo` | Sans objet | Traitements isolés |
| `overlay` | Réseau virtuel multi-hôtes (VXLAN) | Oui | Docker Swarm |
| `macvlan` / `ipvlan` | Le conteneur reçoit une IP du LAN physique | Non | Intégration avec un réseau existant |

## Le bridge par défaut et ses limites

```bash
docker run -d --name a alpine:3.20 sleep 3600
docker run -d --name b alpine:3.20 sleep 3600
docker exec a ping -c1 b
# ping: bad address 'b'
docker exec a ping -c1 "$(docker inspect -f '{{.NetworkSettings.IPAddress}}' b)"   # fonctionne
docker rm -f a b
```

Sur le bridge par défaut, pas de résolution de noms. L'ancienne option `--link` est dépréciée : n'utilise pas ce réseau pour autre chose que des tests jetables.

## Les réseaux personnalisés : DNS intégré

```bash
docker network create app
docker run -d --name db --network app -e POSTGRES_PASSWORD=lab postgres:16-alpine
docker run --rm --network app alpine:3.20 sh -c 'cat /etc/resolv.conf; nslookup db'
# nameserver 127.0.0.11
# Name: db   Address: 172.18.0.2
```

Docker embarque un serveur DNS, joignable à `127.0.0.11` dans chaque conteneur d'un réseau personnalisé. Il résout les noms de conteneurs, les alias réseau et transmet le reste aux résolveurs de l'hôte. Les noms suivent le conteneur quand son IP change : on configure donc toujours **un nom**, jamais une IP.

```bash
# Un alias : plusieurs conteneurs peuvent porter le même, le DNS renvoie toutes leurs IP
docker run -d --name api1 --network app --network-alias api nginx:alpine
docker run -d --name api2 --network app --network-alias api nginx:alpine
docker run --rm --network app alpine:3.20 nslookup api       # deux adresses
```

Les réseaux personnalisés s'isolent aussi les uns des autres : un conteneur du réseau `front` ne joint pas un conteneur du réseau `back`, sauf s'il est connecté aux deux.

```bash
docker network create back
docker network connect back api1        # api1 a maintenant deux interfaces
docker exec api1 ip addr          # eth0 et eth1
docker network inspect app --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}'
docker network disconnect back api1
```

Un réseau créé avec `--internal` n'a pas de route vers l'extérieur : idéal pour une base de données qui n'a rien à télécharger.

## host et none

```bash
docker run -d --name hostweb --network host nginx:alpine   # nginx écoute directement sur le port 80 de l'hôte
curl -sI http://localhost:80 | head -1                      # Linux natif uniquement
docker rm -f hostweb
docker run --rm --network none alpine:3.20 ip addr          # uniquement lo
```

Avec `host`, aucune isolation réseau ni publication de port : `-p` est ignoré, et deux conteneurs ne peuvent pas écouter sur le même port. Sur Docker Desktop, le mode host vise la VM Linux et non ton Mac, sauf dans les versions récentes qui le proposent comme option à activer.

## Publier des ports

```bash
docker run -d --name web -p 8080:80 nginx:alpine            # toutes les interfaces
docker run -d --name web2 -p 127.0.0.1:8081:80 nginx:alpine # local uniquement
docker run -d --name web3 -P nginx:alpine                   # ports EXPOSE vers ports hôte aléatoires
docker port web3
```

Règle d'or : **on ne publie que ce qui doit être joint depuis l'extérieur de Docker**. Entre conteneurs du même réseau, tous les ports sont accessibles sans publication. Une base de données ne se publie pas, sauf temporairement et sur `127.0.0.1` pour un client local.

## Sous le capot : iptables

Sur Linux, la publication d'un port génère des règles NAT (iptables, ou nftables selon la configuration de Docker) :

```bash
sudo iptables -t nat -L DOCKER -n --line-numbers
# DNAT  tcp  --  0.0.0.0/0  0.0.0.0/0  tcp dpt:8080 to:172.17.0.2:80
sudo iptables -t nat -L POSTROUTING -n | grep MASQUERADE
# MASQUERADE  all  --  172.17.0.0/16  0.0.0.0/0   (sortie des conteneurs vers Internet)
sudo iptables -L DOCKER-USER -n
ps -ef | grep docker-proxy                         # proxy utilisateur pour le trafic local
```

Le parcours d'un paquet entrant sur le port 8080 :

```text
 paquet ─▶ PREROUTING (nat) ─ DNAT 8080 → 172.17.0.2:80 ─▶ FORWARD (filter) ─▶ docker0 ─▶ conteneur
                                                               ▲
                                              DOCKER-USER : tes règles ici
```

Le DNAT a lieu **avant** la chaîne `INPUT`, là où `ufw` et `firewalld` posent leurs règles. Résultat : un port publié contourne ton pare-feu hôte. Pour filtrer, insère des règles dans la chaîne `DOCKER-USER`, que Docker ne réécrit jamais :

```bash
# N'autoriser le port publié 5432 qu'au réseau d'administration
sudo iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 5432 ! -s 10.0.0.0/24 -j DROP
```

> [!CAUTION]
> Ne désactive pas la gestion iptables de Docker (`"iptables": false`) pour « reprendre la main » : tu casses la publication de ports et la sortie Internet des conteneurs. Publie sur `127.0.0.1` et utilise `DOCKER-USER`.

## L'overlay, en deux mots

Quand des conteneurs doivent communiquer **entre plusieurs hôtes**, un bridge local ne suffit plus. Avec Docker Swarm (`docker swarm init`), le pilote `overlay` crée un réseau virtuel qui encapsule le trafic en VXLAN (UDP 4789) entre les nœuds, avec DNS et répartition de charge intégrés. En pratique, ce besoin est aujourd'hui couvert par Kubernetes et ses plugins CNI (Calico, Cilium, Flannel) : retiens le concept, tu le retrouveras dans la piste Kubernetes.

## Déboguer la connectivité

netshoot contient tous les outils (dig, curl, tcpdump, ss, iperf) sans les installer dans tes images :

```bash
# Rejoindre le namespace réseau d'un conteneur existant
docker run --rm -it --network container:api1 nicolaka/netshoot
ss -ltnp                       # qui écoute, et sur quelle adresse ?
curl -sI http://localhost:80
dig api                        # résolution via 127.0.0.11
tcpdump -i eth0 -nn port 80
```

Méthode en cas de « connexion refusée » entre conteneurs :

1. Les deux sont-ils sur le même réseau ? `docker inspect -f '{{json .NetworkSettings.Networks}}' <c> | jq 'keys'`
2. Le nom se résout-il ? `nslookup` depuis le client.
3. Le serveur écoute-t-il sur `0.0.0.0` et le bon port ? `ss -ltn` dans son namespace.
4. Utilises-tu le port **du conteneur** (80) et non le port publié (8080) ?

```bash
docker rm -f db api1 api2 web web2 web3
docker network rm app back
```

## À retenir

- `localhost` dans un conteneur désigne le conteneur lui-même.
- Utilise toujours un réseau personnalisé : DNS intégré par nom et alias, isolation entre réseaux.
- On ne publie que ce qui doit être joint de l'extérieur, et sur `127.0.0.1` quand c'est possible.
- La publication repose sur du DNAT qui contourne `ufw` ; filtre dans `DOCKER-USER`.
- netshoot avec `--network container:<nom>` est l'outil de débogage réseau par excellence.
