---
title: "Lab — Calculer des sous-réseaux et construire un réseau routé"
description: "S'entraîner au calcul CIDR avec corrigés, puis simuler deux hôtes et un routeur avec des namespaces réseau Linux, et rendre une configuration IP persistante avec Netplan."
track: reseau
order: 3
kind: lab
level: intermediaire
duration: 100
objectives:
  - "Résoudre des exercices de découpage CIDR et VLSM sans calculatrice"
  - "Créer des namespaces, des paires veth, des adresses et des routes avec la commande ip"
  - "Transformer une machine Linux en routeur et observer le trafic avec tcpdump"
  - "Appliquer une configuration Netplan en sécurité avec netplan try"
prerequisites:
  - "reseau/02-ip-cidr-routage"
environment:
  name: "Killercoda Ubuntu (namespaces) et VM Multipass Ubuntu (Netplan)"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Aucun coût. Les étapes 2 à 5 marchent sur tout Linux avec les droits root, y compris WSL2. L'étape 6 (Netplan) se fait de préférence dans une VM jetable : multipass launch --name netlab."
tasks:
  - title: "Résoudre les 8 exercices de calcul CIDR"
  - title: "Créer trois namespaces et les relier par des paires veth"
  - title: "Adresser les interfaces et constater l'absence de route"
  - title: "Ajouter les routes, activer le forwarding et faire passer un ping de bout en bout"
  - title: "Observer ARP et ICMP avec tcpdump dans le routeur"
  - title: "Ajouter une adresse et une route persistantes avec Netplan"
  - title: "Tout nettoyer"
quiz:
  - q: "Après avoir adressé h1 en 10.0.1.10/24, pourquoi `ping 10.0.2.10` répond-il « Network is unreachable » ?"
    options: ["Le pare-feu bloque", "h1 ne connaît que son réseau directement connecté et n'a pas de route par défaut", "Le routeur est éteint", "L'adresse est invalide"]
    answer: 1
    explain: "Le noyau cherche une route vers la destination avant même d'émettre. Sans route correspondante, l'erreur est immédiate et locale."
  - q: "Les routes sont en place mais le ping de h1 vers h2 n'obtient aucune réponse. Quelle est la cause la plus probable ?"
    options: ["Le DNS", "net.ipv4.ip_forward vaut 0 dans le namespace routeur", "La MTU", "L'interface lo de h2"]
    answer: 1
    explain: "Par défaut, Linux ne transmet pas les paquets d'une interface à une autre. Le paquet arrive au routeur et y meurt, sans message d'erreur."
  - q: "Pourquoi utiliser `netplan try` plutôt que `netplan apply` sur une machine distante ?"
    options: ["C'est plus rapide", "Il annule automatiquement la configuration si tu ne confirmes pas avant le délai, ce qui évite de perdre l'accès SSH", "Il valide seulement la syntaxe", "Il redémarre la machine"]
    answer: 1
    explain: "netplan try applique, puis attend une confirmation (Entrée). Sans confirmation, par exemple parce que la session SSH est coupée, il revient à l'ancienne configuration après 120 secondes par défaut."
sources:
  - title: "Configurer le réseau avec Netplan"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/reseau/netplan/"
    author: "Stéphane Robert"
  - title: "Réseau : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/reseaux/fondamentaux/parcours/"
    author: "Stéphane Robert"
  - title: "ip-netns(8) — page de manuel"
    url: "https://man7.org/linux/man-pages/man8/ip-netns.8.html"
  - title: "Netplan — documentation de référence"
    url: "https://netplan.readthedocs.io/en/stable/"
videos:
  - title: "Network namespaces Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=linux+network+namespace+veth+tutoriel"
    lang: fr
  - title: "Network namespaces explained (search)"
    url: "https://www.youtube.com/results?search_query=kodekloud+network+namespaces"
    channel: "KodeKloud"
    lang: en
---

## Contexte

Avant de concevoir un VPC ou de déboguer un réseau Kubernetes, il faut deux réflexes : **calculer** un découpage sans se tromper, et **voir** comment un paquet traverse des interfaces et des routes. Les namespaces réseau de Linux sont parfaits pour ça : chacun possède ses propres interfaces, adresses, routes et règles de pare-feu. C'est la brique qu'utilisent Docker et Kubernetes pour isoler les conteneurs.

Topologie cible :

```text
   ns h1                    ns r (routeur)                    ns h2
┌──────────────┐      ┌──────────────────────────┐      ┌──────────────┐
│ h1-eth0      │──────│ r-eth1          r-eth2   │──────│ h2-eth0      │
│ 10.0.1.10/24 │ veth │ 10.0.1.1/24  10.0.2.1/24 │ veth │ 10.0.2.10/24 │
└──────────────┘      └──────────────────────────┘      └──────────────┘
  défaut via 10.0.1.1        ip_forward = 1               défaut via 10.0.2.1
```

## Étape 1 — Exercices de calcul

Fais-les sur papier, puis vérifie avec Python (commande en fin d'étape).

1. Pour `172.16.45.200/21` : masque, adresse réseau, broadcast, première et dernière adresse utilisable, nombre d'hôtes.
2. `10.1.130.5` appartient-il à `10.1.128.0/18` ?
3. Quel est le plus petit préfixe IPv4 qui contient 500 hôtes ?
4. Découpe `192.168.50.0/24` (VLSM) pour : A = 100 hôtes, B = 50 hôtes, C = 25 hôtes, D = lien point à point.
5. Les réseaux `10.0.0.0/14` et `10.3.128.0/17` se chevauchent-ils ?
6. Résume `192.168.4.0/24`, `192.168.5.0/24`, `192.168.6.0/24` et `192.168.7.0/24` en une seule route.
7. Combien de sous-réseaux /64 dans un /56 IPv6 ? Écris `2001:0db8:0000:0042:0000:0000:0000:0001` sous forme compressée.
8. Avec la table ci-dessous, par quelle passerelle partent les paquets vers `10.20.3.4`, vers `10.20.3.40` et vers `10.99.0.1` ?

```text
0.0.0.0/0       via A
10.0.0.0/8      via B
10.20.0.0/16    via C
10.20.3.0/28    via D
```

<details>
<summary>Corrigé</summary>

1. /21 → masque `255.255.248.0`, taille de bloc 8 dans le 3e octet. 45 tombe dans le bloc 40-47. Réseau `172.16.40.0`, broadcast `172.16.47.255`, hôtes de `172.16.40.1` à `172.16.47.254`, soit 2 046 hôtes.
2. Oui : /18 donne des blocs de 64 dans le 3e octet (0, 64, 128, 192). Le bloc 128 couvre 128 à 191, et 130 y est.
3. /23 : 2^9 - 2 = 510 hôtes. Un /24 (254) ne suffit pas.
4. Les plus gros d'abord : A `192.168.50.0/25` (.1 à .126), B `192.168.50.128/26` (.129 à .190), C `192.168.50.192/27` (.193 à .222), D `192.168.50.224/30` (.225 et .226). Il reste `.228` à `.255` de libre.
5. Oui : `10.0.0.0/14` va de `10.0.0.0` à `10.3.255.255`, et contient donc `10.3.128.0/17`.
6. `192.168.4.0/22` : 4 réseaux /24 contigus, alignés sur un multiple de 4.
7. 2^(64-56) = 256 sous-réseaux. Forme compressée : `2001:db8:0:42::1`.
8. `10.20.3.4` → D (le /28 couvre .0 à .15, préfixe le plus long) ; `10.20.3.40` → C ; `10.99.0.1` → B.

```bash
python3 - <<'EOF'
import ipaddress as i
n = i.ip_interface("172.16.45.200/21").network
print(n, n.netmask, n.broadcast_address, n.num_addresses - 2)
print(i.ip_address("10.1.130.5") in i.ip_network("10.1.128.0/18"))
print(i.ip_network("10.0.0.0/14").overlaps(i.ip_network("10.3.128.0/17")))
print(list(i.collapse_addresses(i.ip_network(f"192.168.{k}.0/24") for k in range(4, 8))))
print(i.ip_address("2001:0db8:0000:0042:0000:0000:0000:0001"))
EOF
```

</details>

## Étape 2 — Créer les namespaces et les câbles

Ouvre le playground Killercoda Ubuntu (tu y es root) ou une VM. Sur une machine personnelle, préfixe les commandes par `sudo`.

```bash
apt-get update -qq && apt-get install -y -qq iproute2 iputils-ping iputils-tracepath tcpdump curl python3

ip netns add h1
ip netns add r
ip netns add h2
ip netns list

# Une paire veth = un câble virtuel avec deux extrémités
ip link add h1-eth0 type veth peer name r-eth1
ip link add h2-eth0 type veth peer name r-eth2

# On branche chaque extrémité dans son namespace
ip link set h1-eth0 netns h1
ip link set r-eth1  netns r
ip link set r-eth2  netns r
ip link set h2-eth0 netns h2

ip -n r -br link          # r-eth1 et r-eth2 sont DOWN, sans adresse
```

`ip -n NOM` est un raccourci pour `ip netns exec NOM ip`.

## Étape 3 — Adresser les interfaces

```bash
ip -n h1 addr add 10.0.1.10/24 dev h1-eth0
ip -n r  addr add 10.0.1.1/24  dev r-eth1
ip -n r  addr add 10.0.2.1/24  dev r-eth2
ip -n h2 addr add 10.0.2.10/24 dev h2-eth0

for ns in h1 r h2; do
  ip -n "$ns" link set lo up
  for ifc in $(ip -n "$ns" -br link | awk '$1 != "lo" {sub(/@.*/, "", $1); print $1}'); do
    ip -n "$ns" link set "$ifc" up
  done
done

ip -n h1 -br addr
ip -n h1 route                                   # uniquement 10.0.1.0/24, créé par le noyau
ip netns exec h1 ping -c 2 10.0.1.1              # OK : réseau directement connecté
ip netns exec h1 ping -c 2 10.0.2.10             # « Network is unreachable »
```

Prends le temps de lire la table de `h1` : sans route vers `10.0.2.0/24` ni route par défaut, le noyau refuse d'émettre.

## Étape 4 — Router

```bash
ip -n h1 route add default via 10.0.1.1
ip -n h2 route add default via 10.0.2.1
ip netns exec h1 ip route get 10.0.2.10          # via 10.0.1.1 dev h1-eth0

ip netns exec h1 ping -c 2 -W 1 10.0.2.10        # toujours aucune réponse...
ip netns exec r sysctl net.ipv4.ip_forward       # = 0

ip netns exec r sysctl -w net.ipv4.ip_forward=1
ip netns exec h1 ping -c 3 10.0.2.10             # réponses, ttl=63
ip netns exec h1 tracepath -n 10.0.2.10          # deux sauts : 10.0.1.1 puis 10.0.2.10
```

Le `ttl=63` prouve que le paquet a traversé un routeur : h2 répond avec un TTL de 64, décrémenté de 1 par `r`.

<details>
<summary>Pourquoi le ping échouait-il sans message d'erreur ?</summary>

Avec `ip_forward=0`, le routeur reçoit le paquet destiné à `10.0.2.10`, constate qu'il ne lui est pas adressé et le jette silencieusement : il ne se comporte pas en routeur. Côté h1, on ne voit qu'un timeout. C'est un cas typique où *timeout* signifie « paquet perdu en route », et non « personne n'écoute ».

</details>

## Étape 5 — Observer avec tcpdump

Ouvre un second terminal (onglet « + » sur Killercoda) et capture sur l'interface du routeur côté h2 :

```bash
ip netns exec r tcpdump -ni r-eth2 -e 'arp or icmp'
```

Dans le premier terminal, vide le cache ARP du routeur puis relance un ping :

```bash
ip -n r neigh flush all
ip netns exec h1 ping -c 2 10.0.2.10
ip -n r neigh                                    # 10.0.1.10 et 10.0.2.10 avec leurs MAC
```

Dans la capture, tu dois voir successivement :

1. `ARP, Request who-has 10.0.2.10 tell 10.0.2.1` : le routeur cherche la MAC de h2 ;
2. `ARP, Reply 10.0.2.10 is-at ...` ;
3. `ICMP echo request` puis `echo reply`.

Avec `-e`, compare les adresses MAC : sur `r-eth2`, la MAC source de la requête est celle de `r-eth2`, pas celle de h1. Les IP restent `10.0.1.10 > 10.0.2.10` de bout en bout. C'est l'encapsulation de la leçon 1, sous tes yeux.

Bonus : mets un service sur h2 et appelle-le depuis h1.

```bash
ip netns exec h2 python3 -m http.server 8000 --bind 10.0.2.10 &
sleep 1
ip netns exec h1 curl -s -o /dev/null -w '%{http_code}\n' http://10.0.2.10:8000/   # 200
kill %1
```

## Étape 6 — Configuration persistante avec Netplan

Tout ce que tu as fait avec `ip` disparaît au redémarrage. Sur Ubuntu Server, la configuration persistante passe par Netplan, qui génère la configuration de `systemd-networkd` ou NetworkManager.

Fais cette étape dans une VM jetable (`multipass launch --name netlab` puis `multipass shell netlab`) : une erreur sur la carte principale peut couper l'accès.

```bash
ls /etc/netplan/
sudo cat /etc/netplan/*.yaml
ip -br addr
```

Repère l'**identifiant** de l'interface dans le fichier existant (la clé sous `ethernets:`, souvent `ens3`, `enp0s1` ou `default`). Netplan fusionne les fichiers par ordre alphabétique : un fichier `60-*.yaml` qui reprend le même identifiant **complète** la définition existante.

```bash
IFACE_ID=default      # remplace par l'identifiant lu dans le fichier
sudo tee /etc/netplan/60-lab.yaml >/dev/null <<EOF
network:
  version: 2
  ethernets:
    ${IFACE_ID}:
      addresses:
        - 10.99.0.10/24
      routes:
        - to: 10.98.0.0/16
          via: 10.99.0.1
EOF
sudo chmod 600 /etc/netplan/60-lab.yaml
sudo netplan generate          # valide la syntaxe
sudo netplan try               # applique ; appuie sur Entrée pour confirmer avant la fin du délai
```

Vérifie :

```bash
ip -br addr | grep 10.99.0.10
ip route | grep 10.98.0.0
ip route get 10.98.4.4         # via 10.99.0.1
sudo reboot                    # puis multipass shell netlab : la configuration est toujours là
```

> [!CAUTION]
> L'indentation YAML compte, et Netplan refuse les tabulations. Si `netplan try` affiche une erreur, il ne change rien. S'il applique une configuration qui coupe ta session, ne fais rien : le retour arrière est automatique.

## Étape 7 — Nettoyer

```bash
# Namespaces : supprimer un namespace détruit ses interfaces et donc les paires veth
ip netns del h1; ip netns del r; ip netns del h2
ip netns list                  # vide

# Netplan (dans la VM)
sudo rm /etc/netplan/60-lab.yaml && sudo netplan apply
sudo ip addr del 10.99.0.10/24 dev "$(ip -br addr | awk '/10.99.0.10/ {print $1}')" 2>/dev/null || true
# ou plus simplement : multipass delete --purge netlab
```

## Vérification

À lancer avant le nettoyage de l'étape 7 :

```bash
ip netns exec h1 ping -c 1 -W 1 10.0.2.10 | grep -o 'ttl=63'          # ttl=63
ip netns exec r sysctl -n net.ipv4.ip_forward                         # 1
ip netns exec h2 ip route | grep '^default via 10.0.2.1'              # présent
ip route get 10.98.4.4 | grep -o 'via 10.99.0.1'                      # dans la VM Netplan
```

<details>
<summary>Dépannage</summary>

- **`Cannot find device "h1-eth0"`** : l'interface a déjà été déplacée dans son namespace. Utilise `ip -n h1 link`.
- **`RTNETLINK answers: File exists`** : l'adresse ou la route existe déjà ; c'est sans conséquence si tu relances une étape.
- **Ping en timeout malgré le forwarding** : vérifie que toutes les interfaces sont `UP` (`ip -n r -br link`) et que **les deux** hôtes ont une route de retour. Un aller sans retour est un grand classique.
- **Sur ta machine personnelle, rien ne passe** : un pare-feu (ufw, Docker) peut avoir une politique `FORWARD DROP` dans le namespace racine, mais il ne s'applique pas aux namespaces créés ici. Vérifie plutôt tes commandes.
- **`netplan: command not found`** : ta distribution n'utilise pas Netplan (Debian, RHEL). Utilise `nmcli` ou fais cette étape dans une VM Ubuntu Server.

</details>

## Pour aller plus loin

- Donne Internet à h1 : relie `r` au namespace racine par une troisième paire veth, ajoute une route par défaut dans `r` et un `MASQUERADE` avec nftables. Tu viens de recréer le réseau bridge de Docker.
- Ajoute de l'IPv6 : `fd00:1::/64` et `fd00:2::/64`, avec `net.ipv6.conf.all.forwarding=1`.
- Remplace les veth du routeur par un bridge (`ip link add br0 type bridge`) pour connecter trois hôtes sur le même segment.
- Réduis la MTU de `r-eth2` à 1400 et observe `ping -M do -s 1472` depuis h1.
