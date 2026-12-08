---
title: "Adressage IP, CIDR, routage et NAT"
description: "Lire et découper des réseaux IPv4 et IPv6 en notation CIDR, connaître les plages privées, comprendre la table de routage, la passerelle par défaut et le NAT, avec les commandes ip de Linux."
track: reseau
order: 2
kind: lesson
level: fondamental
duration: 45
objectives:
  - "Calculer adresse réseau, broadcast, masque et nombre d'hôtes d'un bloc CIDR"
  - "Découper un bloc en sous-réseaux de tailles données"
  - "Lire une table de routage Linux et prédire la route choisie (plus long préfixe)"
  - "Expliquer le SNAT, le DNAT et le masquerading"
prerequisites:
  - "reseau/01-modeles-osi-tcpip"
sources:
  - title: "Réseau : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/reseaux/fondamentaux/parcours/"
    author: "Stéphane Robert"
  - title: "Configurer le réseau avec Netplan"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/reseau/netplan/"
    author: "Stéphane Robert"
  - title: "RFC 1918 — Address Allocation for Private Internets"
    url: "https://www.rfc-editor.org/rfc/rfc1918"
  - title: "RFC 4632 — Classless Inter-domain Routing (CIDR)"
    url: "https://www.rfc-editor.org/rfc/rfc4632"
videos:
  - title: "Calcul de sous-réseaux CIDR (recherche)"
    url: "https://www.youtube.com/results?search_query=calcul+sous+r%C3%A9seau+CIDR+masque"
    lang: fr
  - title: "Subnetting made easy (search)"
    url: "https://www.youtube.com/results?search_query=networkchuck+subnetting"
    channel: "NetworkChuck"
    lang: en
quiz:
  - q: "Combien d'adresses d'hôtes utilisables dans un /26 IPv4 ?"
    options: ["64", "62", "30", "126"]
    answer: 1
    explain: "Un /26 laisse 6 bits d'hôte : 2^6 = 64 adresses, moins l'adresse réseau et le broadcast, soit 62."
  - q: "La table contient `10.0.0.0/8 via 10.1.0.1` et `10.20.0.0/16 via 10.1.0.2`. Par où part un paquet vers 10.20.3.4 ?"
    options: ["10.1.0.1, première route de la table", "10.1.0.2, préfixe le plus long", "La route par défaut", "Les deux en alternance"]
    answer: 1
    explain: "Le routage choisit la route au préfixe le plus long (longest prefix match) parmi celles qui contiennent la destination. /16 est plus spécifique que /8."
  - q: "Laquelle de ces adresses n'est PAS une adresse privée RFC 1918 ?"
    options: ["10.255.0.1", "172.20.5.5", "172.32.0.1", "192.168.100.1"]
    answer: 2
    explain: "La plage privée 172.16.0.0/12 va de 172.16.0.0 à 172.31.255.255. 172.32.0.1 est une adresse publique."
  - q: "Qu'est-ce qui distingue le MASQUERADE d'un SNAT classique ?"
    options: ["Il traduit l'adresse de destination", "Il utilise automatiquement l'adresse IP actuelle de l'interface de sortie, utile quand elle est dynamique", "Il chiffre les paquets", "Il ne fonctionne qu'en IPv6"]
    answer: 1
    explain: "MASQUERADE est un SNAT dont l'adresse source est relue sur l'interface de sortie à chaque connexion, ce qui convient aux adresses attribuées par DHCP."
---

## Le problème de départ

On te demande de créer un VPC avec trois sous-réseaux publics et trois privés, de ne pas chevaucher le réseau de l'entreprise relié en VPN, et de laisser de la place pour Kubernetes, qui consomme beaucoup d'IP. Une erreur de découpage ici se paie pendant des années : on ne redimensionne pas un réseau en production facilement. Il faut savoir **calculer** sans hésiter.

## IPv4 en binaire

Une adresse IPv4 fait 32 bits, écrits en quatre octets décimaux. Le **préfixe** (`/24`) indique combien de bits de gauche identifient le réseau ; le reste identifie l'hôte.

```text
192.168.10.77/26
11000000.10101000.00001010.01 001101
<------- réseau : 26 bits ------>< hôte : 6 bits >

Masque       /26 = 255.255.255.192
Réseau        192.168.10.64      (bits d'hôte à 0)
Broadcast     192.168.10.127     (bits d'hôte à 1)
Hôtes         192.168.10.65 à 192.168.10.126   (62 adresses)
```

La méthode rapide sans binaire : regarde l'octet où se trouve la frontière. Avec /26, la frontière est dans le 4e octet, et la taille de bloc vaut `256 - 192 = 64`. Les réseaux commencent donc à 0, 64, 128, 192. L'adresse .77 tombe dans le bloc qui commence à 64.

| Préfixe | Masque | Adresses | Hôtes utilisables |
|---|---|---|---|
| /8 | 255.0.0.0 | 16 777 216 | 16 777 214 |
| /16 | 255.255.0.0 | 65 536 | 65 534 |
| /20 | 255.255.240.0 | 4 096 | 4 094 |
| /22 | 255.255.252.0 | 1 024 | 1 022 |
| /24 | 255.255.255.0 | 256 | 254 |
| /26 | 255.255.255.192 | 64 | 62 |
| /28 | 255.255.255.240 | 16 | 14 |
| /30 | 255.255.255.252 | 4 | 2 |
| /31 | 255.255.255.254 | 2 | 2 (liens point à point, RFC 3021) |
| /32 | 255.255.255.255 | 1 | une seule adresse (hôte) |

Formule : `2^(32 - préfixe)` adresses ; retire 2 pour les hôtes (réseau et broadcast). Chaque bit de préfixe en plus **divise par deux**.

> [!NOTE]
> Les clouds réservent plus d'adresses : AWS garde les 4 premières et la dernière de chaque sous-réseau (routeur, DNS, usage futur). Un /28 n'y offre que 11 adresses utilisables.

## Les plages à connaître

| Plage | Usage |
|---|---|
| `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` | privées (RFC 1918), non routées sur Internet |
| `100.64.0.0/10` | CGNAT des opérateurs (RFC 6598), parfois utilisée par Tailscale |
| `127.0.0.0/8` | boucle locale |
| `169.254.0.0/16` | lien local (pas de DHCP) ; `169.254.169.254` = service de métadonnées des clouds |
| `0.0.0.0/0` | toutes les adresses : la route par défaut |
| `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24` | réservées à la documentation |

> [!WARNING]
> Docker utilise par défaut `172.17.0.0/16` et pioche ensuite dans `172.18.0.0/16` et au-delà pour les réseaux Compose. Si ton VPN d'entreprise ou ton réseau de bureau utilise ces plages, les conteneurs ne les joindront plus. Prévois la plage Docker (`default-address-pools` dans `daemon.json`) dès le départ.

## Découper un réseau

On te donne `10.20.0.0/16` pour un environnement. Tu veux 3 sous-réseaux publics et 3 privés, un par zone de disponibilité, plus de la marge.

Démarche : choisis la taille selon le besoin (les privés hébergent des nœuds Kubernetes, donc beaucoup d'IP), puis aligne chaque bloc sur un multiple de sa taille.

```text
10.20.0.0/16
├── privés   /20 (4 094 hôtes chacun)
│   ├── 10.20.0.0/20     zone a   (10.20.0.0  - 10.20.15.255)
│   ├── 10.20.16.0/20    zone b   (10.20.16.0 - 10.20.31.255)
│   └── 10.20.32.0/20    zone c   (10.20.32.0 - 10.20.47.255)
├── publics  /24 (254 hôtes chacun, uniquement des load balancers et NAT)
│   ├── 10.20.48.0/24    zone a
│   ├── 10.20.49.0/24    zone b
│   └── 10.20.50.0/24    zone c
└── libre    10.20.51.0 - 10.20.255.255 pour plus tard
```

Un bloc /20 doit commencer sur un multiple de 16 dans le 3e octet (0, 16, 32…) ; un /24 sur n'importe quelle valeur du 3e octet. Place toujours **les gros blocs en premier** pour éviter la fragmentation de l'espace.

Vérifie tes calculs avec un outil, mais sache les faire à la main :

```bash
sudo apt install -y ipcalc
ipcalc 10.20.16.0/20
python3 -c "import ipaddress as i; n=i.ip_network('10.20.0.0/16'); print(list(n.subnets(new_prefix=20))[:3])"
python3 -c "import ipaddress as i; print(i.ip_address('10.20.17.5') in i.ip_network('10.20.16.0/20'))"
```

## IPv6 en bref

IPv6 utilise 128 bits, écrits en 8 groupes hexadécimaux. On compresse les zéros de tête et une seule suite de groupes nuls avec `::`.

```text
2001:0db8:0000:0000:0000:ff00:0042:8329  ->  2001:db8::ff00:42:8329
```

| Préfixe | Usage |
|---|---|
| `::1/128` | boucle locale |
| `fe80::/10` | lien local, présent sur toute interface IPv6 |
| `fc00::/7` (en pratique `fd00::/8`) | adresses uniques locales (ULA), l'équivalent du privé |
| `2000::/3` | adresses globales routables |
| `2001:db8::/32` | documentation |

Conventions : un sous-réseau fait **/64** (les 64 bits d'hôte permettent l'autoconfiguration SLAAC) ; un site reçoit souvent un /48 ou un /56. Il n'y a pas de broadcast (remplacé par le multicast) ni, en principe, de NAT : chaque machine a une adresse globale, et c'est le **pare-feu** qui protège.

## La table de routage

Chaque machine décide où envoyer un paquet en consultant sa table de routage :

```bash
ip route
# default via 192.168.1.1 dev eth0 proto dhcp src 192.168.1.42 metric 100
# 172.17.0.0/16 dev docker0 proto kernel scope link src 172.17.0.1
# 192.168.1.0/24 dev eth0 proto kernel scope link src 192.168.1.42
```

- Les routes `scope link` (créées par le noyau quand tu ajoutes une adresse) désignent les réseaux **directement connectés** : la destination est jointe directement, via ARP.
- `default via 192.168.1.1` est la **passerelle par défaut** : tout ce qui ne correspond à aucune autre route part vers elle. C'est `0.0.0.0/0`.
- Si plusieurs routes correspondent, la plus **spécifique** (préfixe le plus long) gagne ; à préfixe égal, la plus petite `metric`.

```bash
ip route get 8.8.8.8                       # la décision réelle du noyau
ip route get 172.17.0.5
sudo ip route add 10.50.0.0/16 via 192.168.1.254    # route statique (non persistante)
sudo ip route del 10.50.0.0/16
ip -6 route                                # la table IPv6
```

Les routes ajoutées avec `ip` disparaissent au redémarrage. Pour les rendre persistantes, on passe par la configuration du système : Netplan sur Ubuntu, NetworkManager (`nmcli`) sur RHEL, `systemd-networkd` ailleurs. Le lab suivant le fait avec Netplan.

Pour qu'une machine Linux **route** des paquets entre deux interfaces (devenir un routeur), il faut activer le forwarding, désactivé par défaut :

```bash
sysctl net.ipv4.ip_forward                  # 0 par défaut
sudo sysctl -w net.ipv4.ip_forward=1        # non persistant ; fichier dans /etc/sysctl.d/ pour le garder
```

## Le NAT

Le NAT (*Network Address Translation*) réécrit les adresses des paquets au passage d'un routeur. Il a permis à IPv4 de survivre à la pénurie d'adresses.

| Type | Réécrit | Cas d'usage |
|---|---|---|
| SNAT | l'adresse **source** | des machines privées sortent sur Internet avec l'IP publique du routeur |
| MASQUERADE | la source, avec l'IP courante de l'interface | idem, quand l'IP publique est dynamique (box, DHCP) |
| DNAT | l'adresse **destination** | exposer un service interne : port 443 public vers 10.0.1.10:8443 |

```text
PC 192.168.1.42:51000 --> [box : SNAT] --> 203.0.113.7:40001 --> serveur 93.184.215.14:443
                         table de suivi : 203.0.113.7:40001 <-> 192.168.1.42:51000
```

Le routeur garde une **table de suivi des connexions** (conntrack) pour retraduire les réponses. Conséquences pratiques :

- une machine derrière un NAT ne peut pas recevoir de connexion entrante sans DNAT (redirection de port) ;
- tous les clients derrière un même NAT apparaissent avec la même IP source, ce qui compte pour les limites de débit et les listes d'autorisation ;
- la table conntrack a une taille limitée : un serveur très chargé peut la saturer (`nf_conntrack: table full, dropping packet` dans `dmesg`).

C'est exactement ce que fait Docker : un `-p 8080:80` crée une règle DNAT, et les conteneurs sortent sur Internet par MASQUERADE. Dans le cloud, la *NAT gateway* joue ce rôle pour les sous-réseaux privés.

```bash
sudo iptables -t nat -L -n -v          # ou : sudo nft list ruleset
sudo conntrack -L 2>/dev/null | head   # paquet conntrack nécessaire
```

## À retenir

- `2^(32 - préfixe)` adresses par bloc IPv4, moins 2 pour les hôtes ; chaque bit de préfixe divise par deux.
- Plages privées : 10/8, 172.16/12, 192.168/16 ; attention aux chevauchements avec Docker et les VPN.
- Un sous-réseau IPv6 fait /64 ; IPv6 se protège par pare-feu, pas par NAT.
- Le routage choisit le préfixe le plus long, puis la plus petite métrique ; `ip route get` montre la décision.
- SNAT/MASQUERADE pour sortir, DNAT pour exposer ; conntrack garde l'état.
