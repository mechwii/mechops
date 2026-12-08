---
title: "Pare-feu Linux : netfilter, nftables, iptables, ufw et firewalld"
description: "Comprendre netfilter et le filtrage avec état, écrire une politique par défaut restrictive en nftables, la traduire en ufw ou firewalld, et éviter les pièges classiques avec Docker et SSH."
track: reseau
order: 9
kind: lesson
level: avance
duration: 45
objectives:
  - "Décrire les hooks netfilter et le chemin d'un paquet entrant, sortant ou routé"
  - "Écrire un jeu de règles nftables avec état et politique par défaut drop"
  - "Configurer la même politique avec ufw et avec firewalld"
  - "Éviter de se couper l'accès SSH et comprendre l'interaction avec Docker"
prerequisites:
  - "reseau/04-tcp-udp-ports"
sources:
  - title: "UFW : sécuriser un serveur"
    url: "https://www.stephane-robert.info/docs/securiser/reseaux/ufw/"
    author: "Stéphane Robert"
  - title: "Réseau : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/reseaux/fondamentaux/parcours/"
    author: "Stéphane Robert"
  - title: "nftables wiki"
    url: "https://wiki.nftables.org/wiki-nftables/index.php/Main_Page"
  - title: "Docker docs — Packet filtering and firewalls"
    url: "https://docs.docker.com/engine/network/packet-filtering-firewalls/"
videos:
  - title: "Pare-feu Linux nftables et ufw (recherche)"
    url: "https://www.youtube.com/results?search_query=pare-feu+linux+nftables+ufw+tutoriel"
    lang: fr
  - title: "nftables tutorial (search)"
    url: "https://www.youtube.com/results?search_query=nftables+tutorial+linux+firewall"
    lang: en
quiz:
  - q: "Pourquoi la règle `ct state established,related accept` est-elle placée en tête de la chaîne input ?"
    options: ["Elle est obligatoire syntaxiquement", "Elle laisse passer les réponses aux connexions déjà acceptées, qui représentent l'essentiel du trafic, sans réévaluer toutes les règles", "Elle bloque les attaques", "Elle active le NAT"]
    answer: 1
    explain: "C'est le cœur du filtrage avec état : seuls les nouveaux flux sont examinés en détail ; leurs paquets suivants et les réponses passent immédiatement grâce à conntrack."
  - q: "Tu publies un conteneur avec `docker run -p 5432:5432` sur un serveur protégé par ufw qui n'autorise que SSH. Le port 5432 est-il joignable depuis Internet ?"
    options: ["Non, ufw le bloque", "Oui : Docker insère ses propres règles de NAT et de forwarding, qui court-circuitent les règles input d'ufw", "Seulement en IPv6", "Seulement si le conteneur est privilégié"]
    answer: 1
    explain: "Le trafic vers un port publié est translaté (DNAT) puis passe par la chaîne FORWARD, pas INPUT. Il faut publier sur 127.0.0.1 (-p 127.0.0.1:5432:5432) ou filtrer dans la chaîne DOCKER-USER."
  - q: "Quelle est la différence entre `drop` et `reject` ?"
    options: ["Aucune", "drop jette silencieusement (le client attend un timeout) ; reject renvoie une erreur (RST ou ICMP), le client échoue immédiatement", "reject est plus sûr", "drop ne marche qu'en IPv6"]
    answer: 1
    explain: "drop ralentit les scans et ne révèle rien ; reject facilite le diagnostic sur un réseau interne. Les deux sont légitimes selon le contexte."
  - q: "Quelle précaution prendre avant d'activer une politique drop par SSH sur un serveur distant ?"
    options: ["Aucune", "Autoriser SSH d'abord et prévoir un retour arrière automatique (at, nft -c, console de secours)", "Désactiver IPv6", "Redémarrer le serveur"]
    answer: 1
    explain: "Une erreur de règle coupe la session et parfois tout accès. Valide la syntaxe, autorise SSH en premier et programme une restauration automatique tant que tu n'as pas confirmé."
---

## Le problème de départ

Un serveur fraîchement installé dans le cloud reçoit des tentatives de connexion SSH dans les minutes qui suivent son démarrage. Une base Redis ou PostgreSQL exposée par erreur sur Internet est trouvée et exploitée en quelques heures. Le pare-feu de l'hôte est la dernière ligne de défense : il doit appliquer une règle simple, **tout ce qui n'est pas explicitement autorisé est refusé**.

## netfilter : le moteur dans le noyau

Tous les outils de pare-feu Linux (iptables, nftables, ufw, firewalld, Docker, kube-proxy) programment le même moteur : **netfilter**, dans le noyau. Il offre des points d'accroche (*hooks*) sur le chemin des paquets :

```text
                    ┌──────────────── processus locaux ───────────────┐
                    │                                                 │
                  INPUT                                            OUTPUT
                    ▲                                                 │
  entrée ──▶ PREROUTING ──▶ décision de routage ──▶ FORWARD ──▶ POSTROUTING ──▶ sortie
           (DNAT ici)       (pour moi ou routé ?)              (SNAT ici)
```

- Un paquet **destiné à la machine** passe par PREROUTING puis INPUT.
- Un paquet **émis par la machine** passe par OUTPUT puis POSTROUTING.
- Un paquet **routé** (routeur, conteneurs, VM) passe par PREROUTING, FORWARD, POSTROUTING, et **jamais par INPUT**.

Ce dernier point explique la plupart des surprises avec Docker.

### Le filtrage avec état

Le module **conntrack** suit chaque flux et attribue un état à chaque paquet :

| État | Signification |
|---|---|
| `new` | premier paquet d'un flux (un SYN en TCP) |
| `established` | flux déjà vu dans les deux sens |
| `related` | flux lié à un existant (erreur ICMP, canal de données FTP) |
| `invalid` | paquet incohérent avec l'état connu |

Grâce à lui, on écrit des règles sur les **nouvelles** connexions seulement. Les réponses passent automatiquement : pas besoin d'ouvrir les ports éphémères pour que `apt update` reçoive ses réponses.

## nftables : l'outil actuel

nftables remplace iptables depuis le noyau 3.13 ; c'est le système par défaut sur Debian 10+, RHEL 8+ et Ubuntu 20.04+. Sur ces distributions, la commande `iptables` est souvent `iptables-nft`, une couche de compatibilité qui écrit des règles nftables.

Une politique restrictive complète pour un serveur web avec SSH :

```text
#!/usr/sbin/nft -f
# /etc/nftables.conf
flush ruleset

table inet filter {                       # inet = IPv4 et IPv6 ensemble
    set admin_v4 {
        type ipv4_addr
        flags interval
        elements = { 203.0.113.0/24, 198.51.100.7 }
    }

    chain input {
        type filter hook input priority filter; policy drop;

        ct state established,related accept
        ct state invalid drop
        iif "lo" accept

        # ICMP indispensable (PMTU, diagnostic) ; NDP obligatoire en IPv6
        ip protocol icmp icmp type { echo-request, destination-unreachable, time-exceeded } accept
        ip6 nexthdr icmpv6 icmpv6 type { echo-request, destination-unreachable, packet-too-big, time-exceeded, parameter-problem, nd-router-advert, nd-neighbor-solicit, nd-neighbor-advert } accept

        tcp dport 22 ip saddr @admin_v4 ct state new limit rate 10/minute accept
        tcp dport { 80, 443 } accept
        udp dport 443 accept                # HTTP/3

        limit rate 5/minute log prefix "nft-drop: " level info
        counter drop
    }

    chain forward {
        type filter hook forward priority filter; policy drop;
    }

    chain output {
        type filter hook output priority filter; policy accept;
    }
}
```

```bash
sudo nft -c -f /etc/nftables.conf       # vérifier sans appliquer
sudo nft -f /etc/nftables.conf          # appliquer de façon atomique
sudo nft list ruleset                   # tout afficher
sudo nft -a list chain inet filter input   # avec les numéros (handle) de règle
sudo nft add element inet filter admin_v4 '{ 192.0.2.10 }'     # modifier un set à chaud
sudo systemctl enable --now nftables    # recharger le fichier au démarrage
journalctl -k -g nft-drop               # paquets rejetés journalisés
```

Avantages par rapport à iptables : une seule table pour IPv4 et IPv6, des **sets** et des *maps* natifs (des milliers d'IP sans perte de performance), une syntaxe lisible et le chargement **atomique** d'un fichier complet.

## iptables : le legacy qu'on croise encore

Tu en rencontreras dans des scripts, des documentations et des outils anciens. La même logique s'écrit ainsi :

```bash
sudo iptables -P INPUT DROP
sudo iptables -A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
sudo iptables -A INPUT -i lo -j ACCEPT
sudo iptables -A INPUT -p tcp --dport 22 -j ACCEPT
sudo iptables -A INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT
sudo iptables -L -n -v --line-numbers
sudo iptables-save > /etc/iptables/rules.v4     # persistance (paquet iptables-persistent)
```

Il faut tout répéter avec `ip6tables` pour IPv6, et les règles sont évaluées une par une. **Ne mélange pas** des règles écrites avec `iptables-legacy` et avec nftables sur une même machine : les deux s'appliquent et l'ensemble devient incompréhensible. `iptables -V` indique `(nf_tables)` ou `(legacy)`.

## ufw : simple, pour Ubuntu

ufw (*Uncomplicated Firewall*) génère des règles pour toi. Idéal sur un serveur Ubuntu unique :

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from 203.0.113.0/24 to any port 22 proto tcp
sudo ufw limit 22/tcp                     # limite les tentatives répétées
sudo ufw allow 80,443/tcp
sudo ufw allow 443/udp
sudo ufw show added                       # vérifier avant d'activer
sudo ufw enable
sudo ufw status numbered
sudo ufw delete 3
```

> [!WARNING]
> Sur un serveur distant, ajoute la règle SSH **avant** `ufw enable`. ufw t'avertit que l'activation peut couper les connexions SSH existantes : lis cet avertissement.

## firewalld : zones et services, pour RHEL

firewalld (RHEL, Rocky, Fedora) raisonne en **zones** (niveau de confiance d'une interface ou d'une source) et en **services** (groupes de ports nommés). Il distingue la configuration courante et la configuration permanente :

```bash
sudo firewall-cmd --get-active-zones
sudo firewall-cmd --zone=public --list-all
sudo firewall-cmd --zone=public --add-service=https --permanent
sudo firewall-cmd --zone=public --remove-service=ssh --permanent
sudo firewall-cmd --zone=trusted --add-source=203.0.113.0/24 --permanent
sudo firewall-cmd --zone=trusted --add-service=ssh --permanent
sudo firewall-cmd --reload                # appliquer la configuration permanente
```

## Comparatif

| Outil | Pour qui | Points forts | Limites |
|---|---|---|---|
| nftables | tous, configuration as code | puissant, atomique, sets, IPv4/IPv6 unifiés | syntaxe à apprendre |
| iptables | legacy | omniprésent dans la doc | séparé IPv4/IPv6, lent avec beaucoup de règles |
| ufw | serveur Ubuntu simple | très simple | peu adapté aux cas complexes et routeurs |
| firewalld | RHEL et dérivés | zones, rechargement sans coupure, API D-Bus | modèle à comprendre |

Quel que soit l'outil, **un seul gestionnaire par machine**, et la configuration versionnée (fichier nftables déployé par Ansible, par exemple).

## Docker et les pare-feu

Docker écrit ses propres règles pour le NAT et le forwarding des conteneurs. Un port publié avec `-p 8080:80` est translaté en PREROUTING puis passe par FORWARD : les règles `input` de ufw ou firewalld **ne le voient pas**.

Solutions, de la plus simple à la plus fine :

1. Ne publier que sur la boucle locale ce qui ne doit pas être public : `-p 127.0.0.1:5432:5432`, et passer par un reverse proxy pour le reste.
2. Filtrer dans la chaîne **`DOCKER-USER`**, prévue pour ça et évaluée avant les règles de Docker.
3. Dans le cloud, ajouter un pare-feu réseau en amont (security group) : la défense en profondeur.

> [!CAUTION]
> Toute modification de pare-feu sur une machine distante doit prévoir un retour arrière. Exemple avec nftables : sauvegarde (`nft list ruleset > /root/nft.bak`), programme une restauration (`echo 'nft -f /root/nft.bak' | sudo at now + 5 minutes`), applique, vérifie depuis une **nouvelle** session SSH, puis annule le job (`atq`, `atrm`). Garde aussi l'accès à la console de secours de l'hébergeur.

## Tester sa politique

Un pare-feu se vérifie **depuis l'extérieur** :

```bash
nmap -Pn -p 22,80,443,5432,6379 <ip-du-serveur>      # depuis une autre machine
nc -vz -w 3 <ip-du-serveur> 5432
sudo nft list ruleset | grep -c counter               # les compteurs montrent ce qui matche
sudo ss -tlnp                                          # ce qui écoute, à comparer avec ce qui est ouvert
```

Le bon réflexe : un service qui ne doit être joint qu'en local écoute sur `127.0.0.1` **et** le pare-feu le bloque. Deux protections indépendantes valent mieux qu'une.

## À retenir

- Tous les outils pilotent netfilter ; le trafic routé (conteneurs) passe par FORWARD, jamais par INPUT.
- Politique par défaut `drop` en entrée, `ct state established,related accept` en tête, puis les ouvertures explicites.
- nftables est le standard actuel : fichier unique, atomique, sets, IPv4 et IPv6 ensemble.
- ufw pour un Ubuntu simple, firewalld sur RHEL ; un seul gestionnaire par machine.
- Docker contourne les règles input : publie sur 127.0.0.1 ou filtre dans DOCKER-USER, et teste depuis l'extérieur.
