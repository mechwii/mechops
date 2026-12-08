---
title: "DNS : de la résolution récursive au split DNS"
description: "Comprendre la chaîne de résolution DNS, les types d'enregistrements, les TTL et le cache, puis maîtriser la résolution sous Linux : /etc/hosts, nsswitch, resolv.conf, systemd-resolved et DNS interne."
track: reseau
order: 5
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Décrire le chemin d'une requête du résolveur local jusqu'aux serveurs faisant autorité"
  - "Choisir le bon type d'enregistrement (A, AAAA, CNAME, MX, TXT, NS, SRV, PTR, CAA)"
  - "Prévoir l'effet d'un TTL lors d'une migration"
  - "Diagnostiquer la résolution sous Linux avec getent, resolvectl et dig"
prerequisites:
  - "reseau/04-tcp-udp-ports"
sources:
  - title: "Réseau : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/reseaux/fondamentaux/parcours/"
    author: "Stéphane Robert"
  - title: "RFC 1034 — Domain Names, Concepts and Facilities"
    url: "https://www.rfc-editor.org/rfc/rfc1034"
  - title: "systemd-resolved — page de manuel"
    url: "https://www.freedesktop.org/software/systemd/man/latest/systemd-resolved.service.html"
  - title: "Cloudflare Learning — What is DNS?"
    url: "https://www.cloudflare.com/learning/dns/what-is-dns/"
videos:
  - title: "Comment fonctionne le DNS (recherche)"
    url: "https://www.youtube.com/results?search_query=comment+fonctionne+le+DNS+r%C3%A9solution"
    lang: fr
  - title: "DNS explained in detail (search)"
    url: "https://www.youtube.com/results?search_query=dns+explained+recursive+authoritative"
    lang: en
quiz:
  - q: "Pourquoi `dig app.exemple.com` peut-il réussir alors que `curl https://app.exemple.com` échoue sur la résolution ?"
    options: ["dig utilise TCP", "dig interroge directement un serveur DNS, alors que curl passe par la libc (nsswitch, /etc/hosts, systemd-resolved)", "curl ne sait pas résoudre", "dig ignore les CNAME"]
    answer: 1
    explain: "dig contourne la pile de résolution du système. Pour reproduire ce que voient les applications, utilise `getent hosts` ou `resolvectl query`."
  - q: "Tu migres un site vers une nouvelle IP et l'enregistrement A a un TTL de 86400. Que faire ?"
    options: ["Rien, le changement est immédiat", "Baisser le TTL à 300 au moins 24 h avant la migration, migrer, puis le remonter", "Supprimer l'enregistrement", "Redémarrer les serveurs DNS"]
    answer: 1
    explain: "Les résolveurs gardent la réponse en cache pendant le TTL. En baissant le TTL un TTL complet à l'avance, les caches seront rafraîchis rapidement au moment du changement."
  - q: "Quel enregistrement est interdit à l'apex d'une zone (exemple.com sans sous-domaine) ?"
    options: ["A", "MX", "CNAME", "TXT"]
    answer: 2
    explain: "Un CNAME ne peut pas coexister avec d'autres enregistrements, or l'apex porte obligatoirement SOA et NS. Les fournisseurs proposent des pseudo-enregistrements (ALIAS, ANAME, CNAME flattening) pour contourner."
  - q: "Sur Ubuntu, pourquoi /etc/resolv.conf contient-il `nameserver 127.0.0.53` ?"
    options: ["C'est une erreur", "C'est le stub resolver de systemd-resolved, qui relaie vers les vrais serveurs DNS et gère le cache et le split DNS", "C'est le DNS de Google", "C'est l'adresse de Docker"]
    answer: 1
    explain: "systemd-resolved écoute sur 127.0.0.53. Les serveurs réellement utilisés se voient avec `resolvectl status`."
---

## Le problème de départ

« It's always DNS. » La blague circule chez tous les Ops parce qu'elle est vraie : un certificat qui ne valide pas, un conteneur qui ne joint pas sa base, une migration qui « marche chez moi mais pas chez le client », un cluster Kubernetes lent… La cause est très souvent une résolution de noms mal comprise. Le DNS est simple en apparence et plein de couches de cache en pratique.

## La chaîne de résolution

```text
 Application (curl)
     │  getaddrinfo()  -> libc : /etc/nsswitch.conf
     ▼
 /etc/hosts  ─── trouvé ? fin
     │
     ▼
 Résolveur local (systemd-resolved 127.0.0.53, cache)
     │
     ▼
 Résolveur récursif (box, entreprise, 1.1.1.1, 9.9.9.9) ── cache ? fin
     │  sinon, itérativement :
     ├──▶ serveur racine « . »          -> « demande aux serveurs de .com »
     ├──▶ serveurs TLD « com. »         -> « demande aux serveurs d'exemple.com »
     └──▶ serveurs faisant autorité « exemple.com. » -> réponse : 93.184.215.14, TTL 3600
```

Deux rôles à ne pas confondre :

- **Résolveur récursif** : fait le travail pour le client et met en cache. Ton FAI, ton entreprise, Cloudflare (1.1.1.1), Quad9 (9.9.9.9).
- **Serveur faisant autorité** (*authoritative*) : détient la zone et donne la réponse officielle. Ce sont les serveurs listés dans les enregistrements NS du domaine (Route 53, Cloudflare DNS, OVH, ton BIND…).

Le DNS utilise UDP 53 pour les requêtes courantes et TCP 53 pour les grosses réponses et les transferts de zone. Un pare-feu qui bloque TCP 53 casse les réponses volumineuses (DNSSEC, nombreux enregistrements).

## Les enregistrements

| Type | Rôle | Exemple |
|---|---|---|
| `A` | nom → IPv4 | `app IN A 203.0.113.10` |
| `AAAA` | nom → IPv6 | `app IN AAAA 2001:db8::10` |
| `CNAME` | alias vers un autre nom | `www IN CNAME app.exemple.com.` |
| `MX` | serveurs de mail, avec priorité | `@ IN MX 10 mx1.exemple.com.` |
| `TXT` | texte libre : SPF, DKIM, vérification de domaine | `@ IN TXT "v=spf1 -all"` |
| `NS` | serveurs faisant autorité de la zone | `@ IN NS ns1.exemple.com.` |
| `SOA` | métadonnées de la zone (serial, timers) | un par zone |
| `SRV` | service, port et cible | `_ldap._tcp IN SRV 10 5 389 ldap.exemple.com.` |
| `PTR` | IP → nom (résolution inverse) | `10.113.0.203.in-addr.arpa. IN PTR app.exemple.com.` |
| `CAA` | autorités de certification autorisées | `@ IN CAA 0 issue "letsencrypt.org"` |

Pièges fréquents :

- Le **point final** compte dans un fichier de zone : `app.exemple.com.` est absolu ; sans point, le nom de la zone est ajouté (`app.exemple.com.exemple.com.`).
- Un **CNAME** ne peut cohabiter avec aucun autre enregistrement du même nom, donc pas à l'apex.
- Le **PTR** est géré par le propriétaire du bloc IP (ton hébergeur), pas par ton DNS. Il compte pour la délivrabilité des mails.

## TTL et caches

Chaque réponse porte un **TTL** (*time to live*) en secondes : la durée pendant laquelle un résolveur peut la garder en cache. Il existe aussi un cache **négatif** : une réponse NXDOMAIN est mise en cache selon le SOA de la zone.

| TTL | Usage |
|---|---|
| 60-300 | enregistrements qui changent (bascule, blue/green, migration) |
| 3600 | valeur courante |
| 86400 | enregistrements stables (NS, MX) |

> [!IMPORTANT]
> Planifie une migration DNS : baisse le TTL **au moins une durée de l'ancien TTL avant** la bascule, attends, change l'enregistrement, vérifie, puis remonte le TTL. Certains clients (JVM, navigateurs, bibliothèques) ont leur propre cache, parfois sans respecter le TTL.

## La résolution sous Linux

### nsswitch et /etc/hosts

`/etc/nsswitch.conf` dit à la libc où chercher, dans l'ordre :

```text
hosts: files mdns4_minimal [NOTFOUND=return] dns
```

`files` désigne `/etc/hosts`, consulté **avant** le DNS. Pratique pour tester (`203.0.113.10 app.exemple.com`), dangereux quand une vieille entrée oubliée masque le vrai DNS.

### resolv.conf

```text
nameserver 10.0.0.2
nameserver 10.0.0.3
search corp.exemple.com svc.cluster.local
options ndots:5 timeout:2 attempts:2
```

- `nameserver` : jusqu'à trois serveurs, essayés dans l'ordre.
- `search` : suffixes ajoutés aux noms courts. `curl http://db` essaiera `db.corp.exemple.com`.
- `ndots:N` : un nom avec moins de N points est d'abord essayé avec les suffixes. Kubernetes met `ndots:5`, ce qui multiplie les requêtes pour les noms externes ; écrire `api.github.com.` (point final) les évite.

### systemd-resolved

Sur Ubuntu, `/etc/resolv.conf` est un lien vers un fichier qui pointe sur le *stub resolver* local `127.0.0.53`. Les vrais serveurs sont configurés par interface (via DHCP, Netplan ou NetworkManager) :

```bash
ls -l /etc/resolv.conf
resolvectl status                  # serveurs et domaines par interface
resolvectl query relay.exemple.com # résolution comme le système, avec la source
resolvectl statistics              # taux de cache
sudo resolvectl flush-caches
```

## Split DNS

Le **split DNS** consiste à répondre différemment selon d'où vient la question, ou à envoyer certaines zones vers certains serveurs :

- **Split horizon** : `app.exemple.com` renvoie `10.0.1.10` aux clients internes et `203.0.113.10` aux clients externes. Les zones privées Route 53 ou les vues BIND font ça.
- **Routage par domaine** : sur un poste connecté en VPN, `*.corp.exemple.com` part vers le DNS de l'entreprise, le reste vers le DNS public. Avec systemd-resolved, c'est un domaine de routage préfixé par `~` :

```bash
sudo resolvectl dns wg0 10.8.0.1
sudo resolvectl domain wg0 '~corp.exemple.com'
resolvectl query intranet.corp.exemple.com    # passe par wg0
```

En Netplan, l'équivalent persistant est `nameservers: {addresses: [10.8.0.1], search: [corp.exemple.com]}` sur l'interface concernée.

> [!WARNING]
> Dans Docker, les conteneurs sur un réseau défini par l'utilisateur interrogent le DNS embarqué de Docker (`127.0.0.11`), qui résout les noms des autres conteneurs et relaie le reste vers les serveurs de l'hôte. Si l'hôte utilise `127.0.0.53`, Docker ne peut pas l'utiliser depuis le conteneur et se rabat sur les serveurs réels lus dans la configuration de systemd-resolved, ou sur des DNS publics. C'est une source classique de « le DNS interne ne marche pas dans le conteneur ».

## Outils de diagnostic

```bash
getent hosts relay.exemple.com      # comme une application (nsswitch complet)
dig relay.exemple.com               # requête DNS directe, sortie détaillée
dig +short relay.exemple.com A
dig @1.1.1.1 relay.exemple.com      # interroger un serveur précis
dig exemple.com NS +short           # qui fait autorité ?
dig @ns1.exemple.com relay.exemple.com +norecurse   # la vérité à la source
dig +trace relay.exemple.com        # refaire toute la chaîne depuis la racine
dig -x 203.0.113.10                 # résolution inverse
```

Les statuts à reconnaître dans la section `HEADER` de dig :

| Statut | Signification |
|---|---|
| `NOERROR` avec réponse | tout va bien |
| `NOERROR` sans réponse (NODATA) | le nom existe, mais pas ce type (pas d'AAAA par exemple) |
| `NXDOMAIN` | le nom n'existe pas |
| `SERVFAIL` | le résolveur n'a pas pu obtenir de réponse (serveurs autorité injoignables, DNSSEC invalide) |
| `REFUSED` | le serveur refuse de répondre (récursion non autorisée pour toi) |

Démarche : `getent` (ce que voit l'application) → `resolvectl query` (ce que voit le résolveur local) → `dig @résolveur` → `dig @serveur-autorité +norecurse`. Là où les réponses divergent, tu as trouvé la couche fautive.

## À retenir

- Résolveur récursif (cache) et serveur faisant autorité (vérité) sont deux rôles distincts.
- Choisis le bon type d'enregistrement ; pas de CNAME à l'apex ; attention au point final.
- Le TTL gouverne les migrations : baisse-le à l'avance.
- Sous Linux : nsswitch → /etc/hosts → systemd-resolved (127.0.0.53) → serveurs réels ; `resolvectl status` les montre.
- Diagnostique avec `getent`, puis `dig` à chaque étage, jusqu'au serveur faisant autorité.
