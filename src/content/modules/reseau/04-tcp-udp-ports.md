---
title: "TCP, UDP, ports et sockets : voir les connexions avec ss, nc et tcpdump"
description: "Comprendre le handshake et les états TCP, la différence avec UDP, ports et sockets, puis inspecter et tester les connexions d'un serveur avec ss, nc et tcpdump."
track: reseau
order: 4
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Décrire le handshake en trois temps, la fermeture et les principaux états TCP"
  - "Choisir entre TCP et UDP et expliquer ce qu'est un socket"
  - "Lister les ports en écoute et les connexions avec ss, et interpréter leurs états"
  - "Tester un port avec nc et capturer un échange avec tcpdump"
prerequisites:
  - "reseau/02-ip-cidr-routage"
sources:
  - title: "Réseau : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/reseaux/fondamentaux/parcours/"
    author: "Stéphane Robert"
  - title: "RFC 9293 — Transmission Control Protocol (TCP)"
    url: "https://www.rfc-editor.org/rfc/rfc9293"
  - title: "ss(8) — page de manuel"
    url: "https://man7.org/linux/man-pages/man8/ss.8.html"
  - title: "tcpdump — documentation et pcap-filter"
    url: "https://www.tcpdump.org/manpages/pcap-filter.7.html"
videos:
  - title: "TCP handshake et états TCP (recherche)"
    url: "https://www.youtube.com/results?search_query=tcp+three+way+handshake+explication"
    lang: fr
  - title: "tcpdump tutorial (search)"
    url: "https://www.youtube.com/results?search_query=tcpdump+tutorial+beginners"
    lang: en
quiz:
  - q: "Un serveur affiche des milliers de sockets en TIME_WAIT. Côté de quelle extrémité se trouve cet état ?"
    options: ["Celle qui a reçu le premier FIN", "Celle qui a fermé la connexion en premier", "Toujours le client", "Toujours le serveur"]
    answer: 1
    explain: "TIME_WAIT est tenu par l'extrémité qui ferme activement, pendant 2 × MSL (60 s sous Linux), pour absorber les segments retardataires. Beaucoup de TIME_WAIT côté serveur signifie que c'est lui qui ferme les connexions."
  - q: "Que signifie une valeur Recv-Q élevée et croissante sur une socket ESTAB ?"
    options: ["Le réseau est saturé", "L'application ne lit pas assez vite les données reçues", "Le pare-feu bloque", "La connexion est chiffrée"]
    answer: 1
    explain: "Recv-Q contient les octets reçus par le noyau mais pas encore lus par l'application. Sur une socket LISTEN, Recv-Q indique la file des connexions en attente d'accept()."
  - q: "Quelle commande liste les sockets TCP en écoute avec le processus associé, sans résolution de noms ?"
    options: ["ss -ua", "ss -tlnp", "netstat -r", "ss -s"]
    answer: 1
    explain: "-t TCP, -l en écoute, -n numérique, -p processus (root nécessaire pour voir ceux des autres utilisateurs)."
  - q: "Pourquoi `nc -vz host 53` ne suffit-il pas pour tester un serveur DNS ?"
    options: ["nc ne connaît pas le port 53", "Il teste TCP, alors que DNS répond d'abord en UDP ; et un test UDP avec nc ne prouve rien sans réponse applicative", "Il faut être root", "DNS n'utilise pas de port"]
    answer: 1
    explain: "UDP n'a pas de handshake : nc -u ne peut pas savoir si quelqu'un écoute. Pour DNS, on teste avec dig, qui envoie une vraie requête."
---

## Le problème de départ

Une API devient lente aux heures de pointe, puis refuse des connexions. Les métriques CPU sont normales. En regardant les sockets, tu découvres 28 000 connexions en `TIME_WAIT` et une file d'acceptation pleine. Sans comprendre TCP, ces chiffres ne disent rien. Avec, ils pointent directement vers la cause : un client qui ouvre une nouvelle connexion par requête, sans *keep-alive*.

## Ports et sockets

Une adresse IP désigne une machine ; un **port** (0 à 65535) désigne un service sur cette machine. Une connexion TCP est identifiée par un **quadruplet** :

```text
(IP source, port source, IP destination, port destination)
 192.168.1.42:51834  ->  93.184.215.14:443
```

C'est pour ça qu'un serveur peut avoir des milliers de connexions sur le même port 443 : chaque client a un couple IP/port source différent. Le port source est choisi par le noyau dans la plage éphémère :

```bash
sysctl net.ipv4.ip_local_port_range        # souvent 32768 60999
```

| Plage | Usage |
|---|---|
| 0-1023 | ports « système » : il faut des privilèges pour écouter dessus (ou la capability `CAP_NET_BIND_SERVICE`) |
| 1024-49151 | ports enregistrés (5432 PostgreSQL, 6379 Redis, 8080…) |
| 49152-65535 | ports dynamiques |

Un **socket** est le point de terminaison côté système : l'objet que l'application ouvre avec `socket()`, puis `bind()` + `listen()` + `accept()` côté serveur, ou `connect()` côté client. Écouter sur `0.0.0.0:8080` accepte les connexions sur toutes les interfaces IPv4 ; écouter sur `127.0.0.1:8080` ne les accepte que localement.

## TCP : fiable et orienté connexion

TCP garantit que les octets arrivent **tous, dans l'ordre, sans doublon**, grâce aux numéros de séquence, aux accusés de réception et aux retransmissions. Il régule aussi le débit (contrôle de flux et de congestion).

### Le handshake en trois temps

```text
Client                                   Serveur (LISTEN)
  │ ── SYN  seq=x ─────────────────────────▶ │   SYN_SENT / SYN_RECV
  │ ◀──────────────── SYN-ACK seq=y ack=x+1 ─│
  │ ── ACK  ack=y+1 ───────────────────────▶ │   ESTABLISHED des deux côtés
  │ ══════════ données ═════════════════════ │
```

Le handshake coûte **un aller-retour** (RTT) avant le premier octet utile. Avec TLS en plus, il faut un ou deux allers-retours supplémentaires. Entre Paris et la côte Est des États-Unis (environ 80 ms de RTT), ouvrir une connexion HTTPS neuve coûte facilement 160 à 240 ms avant même d'envoyer la requête. D'où l'intérêt de réutiliser les connexions (*keep-alive*, *pooling*).

### La fermeture

```text
Ferme en premier                          L'autre
  │ ── FIN ───────────────────────────────▶ │   FIN_WAIT_1 / CLOSE_WAIT
  │ ◀────────────────────────────── ACK ──  │   FIN_WAIT_2
  │ ◀────────────────────────────── FIN ──  │   LAST_ACK
  │ ── ACK ───────────────────────────────▶ │   TIME_WAIT (2 MSL) / CLOSED
```

Un **RST** coupe brutalement une connexion. C'est aussi la réponse d'un hôte à un SYN vers un port où personne n'écoute : côté client, cela donne `Connection refused`.

### Les états à reconnaître

| État | Signification | Si on en voit beaucoup |
|---|---|---|
| `LISTEN` | socket serveur en attente | normal, un par service |
| `SYN-SENT` | le client attend la réponse au SYN | destination injoignable ou filtrée |
| `SYN-RECV` | le serveur a répondu, attend l'ACK final | attaque SYN flood ou clients qui disparaissent |
| `ESTAB` | connexion établie | charge normale, ou fuite de connexions |
| `CLOSE-WAIT` | l'autre a fermé, **notre application** n'a pas encore fermé | **bug applicatif** : sockets jamais fermées |
| `TIME-WAIT` | on a fermé en premier, on attend 60 s | beaucoup de connexions courtes : activer le keep-alive |

> [!TIP]
> `CLOSE-WAIT` qui grimpe sans redescendre est presque toujours un bug dans le code : une connexion (HTTP, base de données) ouverte et jamais fermée. Ce n'est pas un réglage noyau qui le corrigera.

## UDP : simple et sans état

UDP envoie des datagrammes indépendants : pas de handshake, pas d'accusé de réception, pas de retransmission, pas d'ordre garanti. En échange : latence minimale et en-tête de 8 octets.

| | TCP | UDP |
|---|---|---|
| Connexion | oui (handshake) | non |
| Fiabilité et ordre | garantis | non |
| Contrôle de congestion | oui | à la charge de l'application |
| Usages | HTTP/1.1 et 2, SSH, bases de données, SMTP | DNS, NTP, syslog, VoIP, jeux, VXLAN, WireGuard, QUIC (HTTP/3) |

QUIC, la base de HTTP/3, reconstruit fiabilité, chiffrement et multiplexage **au-dessus d'UDP**, pour échapper aux limites de TCP.

## ss : l'état des sockets

`ss` remplace `netstat` (paquet `net-tools`, obsolète). Les options se combinent :

```bash
ss -tlnp                 # TCP en écoute, numérique, avec processus (sudo pour tout voir)
ss -ulnp                 # UDP en écoute
ss -tn                   # connexions TCP établies
ss -tan state time-wait | wc -l          # nombre de TIME_WAIT
ss -tn state established '( dport = :5432 )'   # connexions sortantes vers PostgreSQL
ss -tn src :443 | awk 'NR>1 {split($5,a,":"); print a[1]}' | sort | uniq -c | sort -rn | head
ss -s                    # résumé global
ss -tinp dst 10.0.0.5    # -i : RTT, fenêtre de congestion, retransmissions
```

Lecture d'une ligne :

```text
State   Recv-Q  Send-Q  Local Address:Port   Peer Address:Port  Process
LISTEN  0       4096    0.0.0.0:8080         0.0.0.0:*          users:(("python3",pid=812,fd=3))
ESTAB   0       0       10.0.0.4:8080        10.0.0.9:52344
```

- Sur `LISTEN`, `Send-Q` est la taille de la file d'acceptation (*backlog*), `Recv-Q` le nombre de connexions en attente d'`accept()`. Si `Recv-Q` atteint `Send-Q`, de nouvelles connexions sont perdues : l'application n'accepte pas assez vite.
- Sur `ESTAB`, `Recv-Q` = octets reçus non lus par l'application ; `Send-Q` = octets envoyés non encore acquittés par l'autre extrémité.

> [!NOTE]
> Premier réflexe quand « le service ne répond pas » : `ss -tlnp | grep :8080`. Rien ? Le service n'écoute pas. `127.0.0.1:8080` ? Il n'écoute qu'en local. `0.0.0.0:8080` ou `*:8080` ? Le problème est ailleurs (pare-feu, routage).

## nc : tester et bricoler

`nc` (netcat) ouvre des connexions TCP ou UDP brutes. Sur Ubuntu, le paquet par défaut est `netcat-openbsd`.

```bash
nc -vz -w 3 db.interne 5432                # le port TCP est-il ouvert ?
nc -vz 10.0.0.5 20-25                      # balayer une petite plage
nc -l 9000                                 # écouter (serveur jetable)
nc 127.0.0.1 9000                          # se connecter : ce que tu tapes passe de l'un à l'autre
printf 'GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n' | nc example.com 80
echo "test" | nc -u -w1 10.0.0.5 514       # envoyer un datagramme syslog
```

Si `nc` n'est pas installé (conteneur minimal), Bash sait ouvrir une connexion TCP : `timeout 3 bash -c '</dev/tcp/db.interne/5432' && echo ouvert`.

## tcpdump : voir les paquets

`tcpdump` capture le trafic d'une interface. Les filtres (syntaxe BPF) évitent d'être noyé :

```bash
sudo tcpdump -i any -nn port 8080                      # tout le trafic du port 8080
sudo tcpdump -i eth0 -nn host 10.0.0.9 and tcp         # un hôte, en TCP
sudo tcpdump -i any -nn 'tcp[tcpflags] & (tcp-syn|tcp-rst) != 0'   # SYN et RST seulement
sudo tcpdump -i any -nn -A port 80                     # contenu en ASCII (HTTP en clair)
sudo tcpdump -i any -nn udp port 53                    # requêtes DNS
sudo tcpdump -i eth0 -nn -c 200 -w capture.pcap port 443   # enregistrer pour Wireshark
```

Exemple de handshake puis requête :

```text
10:02:11.120 IP 10.0.0.9.52344 > 10.0.0.4.8080: Flags [S], seq 3127..., win 64240, options [mss 1460,...]
10:02:11.120 IP 10.0.0.4.8080 > 10.0.0.9.52344: Flags [S.], seq 9812..., ack 3127...
10:02:11.121 IP 10.0.0.9.52344 > 10.0.0.4.8080: Flags [.], ack 1
10:02:11.121 IP 10.0.0.9.52344 > 10.0.0.4.8080: Flags [P.], length 78: HTTP: GET /healthz HTTP/1.1
```

`[S]` = SYN, `[S.]` = SYN-ACK, `[.]` = ACK, `[P.]` = données poussées, `[F.]` = FIN, `[R]` = RST. Un SYN répété sans `[S.]` en retour signale un paquet filtré ; un `[R.]` immédiat, un port fermé.

> [!CAUTION]
> Une capture contient potentiellement des données sensibles (cookies, jetons, données personnelles si le trafic n'est pas chiffré). Ne la partage pas sans la filtrer, et supprime-la après analyse.

## À retenir

- Une connexion = quadruplet IP/port source et destination ; un serveur sert des milliers de clients sur un seul port.
- Handshake SYN, SYN-ACK, ACK : un RTT avant le premier octet ; réutilise les connexions.
- `CLOSE-WAIT` en hausse = bug applicatif ; beaucoup de `TIME-WAIT` = connexions courtes.
- `ss -tlnp` d'abord : le service écoute-t-il, et sur quelle adresse ?
- `nc -vz` pour tester un port TCP, `tcpdump -nn` avec un filtre pour voir ce qui circule vraiment.
