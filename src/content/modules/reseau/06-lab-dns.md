---
title: "Lab — Monter et déboguer son propre DNS avec CoreDNS"
description: "Suivre une résolution avec dig +trace, faire tourner CoreDNS dans Docker avec une zone interne et un relais vers Internet, l'utiliser depuis des conteneurs et diagnostiquer quatre pannes DNS classiques."
track: reseau
order: 6
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Lire la sortie de dig et suivre une chaîne de résolution complète avec +trace"
  - "Écrire un fichier de zone valide (SOA, NS, A, CNAME, SRV, TXT) servi par CoreDNS"
  - "Configurer des conteneurs pour utiliser un DNS interne"
  - "Diagnostiquer NXDOMAIN, SERVFAIL, cache périmé et erreur de point final"
prerequisites:
  - "reseau/05-dns"
environment:
  name: "Killercoda Ubuntu (Docker inclus) ou Linux/WSL2/macOS avec Docker"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Aucun coût. Il faut Docker et dig (paquet dnsutils sur Ubuntu, bind sur macOS via Homebrew)."
tasks:
  - title: "Explorer la résolution de l'hôte et suivre dig +trace"
  - title: "Écrire le Corefile et la zone lab.internal"
  - title: "Lancer CoreDNS dans Docker et interroger chaque type d'enregistrement"
  - title: "Modifier la zone et comprendre le rôle du serial"
  - title: "Utiliser le DNS interne depuis un conteneur client"
  - title: "Diagnostiquer les quatre pannes proposées"
  - title: "Nettoyer l'environnement"
quiz:
  - q: "Tu modifies une IP dans le fichier de zone mais CoreDNS renvoie toujours l'ancienne. Que manque-t-il le plus probablement ?"
    options: ["Un redémarrage de Docker", "L'incrément du serial dans le SOA", "Un enregistrement NS", "Un TTL plus long"]
    answer: 1
    explain: "Le plugin file de CoreDNS (comme les secondaires BIND) ne recharge la zone que si le serial du SOA augmente. Convention : AAAAMMJJNN."
  - q: "Dans la sortie de dig, que signifie le drapeau `aa` ?"
    options: ["Answer available", "Authoritative answer : la réponse vient d'un serveur qui fait autorité pour la zone", "Anti-abuse", "Answer from cache"]
    answer: 1
    explain: "aa est positionné par un serveur faisant autorité. Une réponse issue du cache d'un résolveur récursif ne l'a pas, et son TTL décroît à chaque requête."
  - q: "`api IN CNAME relay.lab.internal` (sans point final) dans la zone lab.internal. Vers quoi pointe api ?"
    options: ["relay.lab.internal.", "relay.lab.internal.lab.internal.", "Erreur de syntaxe au chargement", "api.lab.internal."]
    answer: 1
    explain: "Un nom sans point final est relatif : l'origine de la zone est ajoutée. Le CNAME pointe donc vers un nom inexistant et la résolution échoue."
sources:
  - title: "Réseau : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/reseaux/fondamentaux/parcours/"
    author: "Stéphane Robert"
  - title: "CoreDNS — plugin file"
    url: "https://coredns.io/plugins/file/"
  - title: "CoreDNS — manuel"
    url: "https://coredns.io/manual/toc/"
  - title: "RFC 1035 — Domain Names, Implementation and Specification"
    url: "https://www.rfc-editor.org/rfc/rfc1035"
videos:
  - title: "Utiliser dig pour déboguer le DNS (recherche)"
    url: "https://www.youtube.com/results?search_query=commande+dig+dns+linux"
    lang: fr
  - title: "CoreDNS explained (search)"
    url: "https://www.youtube.com/results?search_query=coredns+explained+tutorial"
    lang: en
---

## Contexte

L'équipe veut des noms internes stables pour ses services (`relay.lab.internal`, `db.lab.internal`) au lieu d'IP en dur. Tu vas monter un serveur DNS avec **CoreDNS**, le serveur écrit en Go qui sert aussi de DNS à chaque cluster Kubernetes. Il fera autorité pour la zone `lab.internal` et relaiera tout le reste vers des résolveurs publics. Ensuite, tu casseras volontairement la configuration pour apprendre à diagnostiquer.

```text
 client (dig / conteneur)
          │  relay.lab.internal ?            google.com ?
          ▼                                       │
   ┌──────────────── CoreDNS ──────────────────┐  │
   │ zone lab.internal : fichier (autorité)    │  │
   │ .                 : forward 1.1.1.1 9.9.9.9 ◀─┘
   └───────────────────────────────────────────┘
```

> [!NOTE]
> `.internal` est réservé par l'ICANN pour les usages privés : il ne sera jamais délégué sur Internet. Évite `.local` (utilisé par mDNS) et les domaines publics que tu ne possèdes pas.

## Étape 1 — Explorer la résolution de l'hôte

```bash
sudo apt-get update -qq && sudo apt-get install -y -qq dnsutils
docker --version || sudo apt-get install -y -qq docker.io

ls -l /etc/resolv.conf && cat /etc/resolv.conf
resolvectl status 2>/dev/null | sed -n '1,25p'
getent hosts example.com
dig example.com
```

Lis la sortie de `dig` section par section : `HEADER` (statut, drapeaux `qr rd ra`), `QUESTION`, `ANSWER` (TTL), puis le pied (`SERVER` utilisé, `Query time`). Relance la même commande : le TTL a diminué et le temps de requête est presque nul, preuve que la réponse sort d'un cache.

Suis maintenant la chaîne complète :

```bash
dig +trace www.wikipedia.org
```

Tu dois voir quatre blocs : les serveurs racine (`.`), puis ceux de `org.`, puis ceux de `wikipedia.org.`, et enfin la réponse (souvent un CNAME puis une adresse). Chaque bloc se termine par `Received ... from <serveur>`.

<details>
<summary>dig +trace échoue avec des timeouts</summary>

Certains réseaux interdisent les requêtes DNS directes vers Internet et imposent leur résolveur. Dans ce cas, `+trace` ne peut pas joindre les serveurs racine. Passe à l'étape suivante : le reste du lab fonctionne avec le DNS local.

</details>

## Étape 2 — Écrire la configuration

```bash
mkdir -p ~/labs/dns && cd ~/labs/dns

cat > Corefile <<'EOF'
lab.internal:53 {
    file /etc/coredns/db.lab.internal {
        reload 10s
    }
    loadbalance
    log
    errors
}

.:53 {
    forward . 1.1.1.1 9.9.9.9
    cache 30
    log
    errors
}
EOF

cat > db.lab.internal <<'EOF'
$ORIGIN lab.internal.
$TTL 300
@       IN SOA  ns1.lab.internal. admin.lab.internal. (
                2025031001 ; serial AAAAMMJJNN
                3600       ; refresh
                600        ; retry
                604800     ; expire
                60 )       ; TTL négatif
@       IN NS   ns1.lab.internal.
ns1     IN A    172.30.0.53
relay   IN A    172.30.0.10
relay   IN A    172.30.0.11
api     IN CNAME relay.lab.internal.
db      IN A    172.30.0.20
_postgresql._tcp IN SRV 10 5 5432 db.lab.internal.
@       IN TXT  "env=lab owner=platform"
EOF
```

- Le premier bloc fait autorité sur `lab.internal` depuis le fichier ; `reload 10s` accélère le rechargement pour le lab (défaut : 1 minute).
- `loadbalance` mélange l'ordre des enregistrements A multiples : un équilibrage de charge rudimentaire par DNS.
- Le second bloc relaie tout le reste et met en cache 30 secondes.
- Dans le SOA, `admin.lab.internal.` représente l'adresse `admin@lab.internal`.

## Étape 3 — Lancer CoreDNS et l'interroger

On crée un réseau Docker dédié pour donner une IP fixe au serveur, et on publie le port 53 de CoreDNS sur le port **1053** de l'hôte, car le port 53 local est souvent déjà pris par systemd-resolved.

```bash
docker network create --subnet 172.30.0.0/24 labnet
docker run -d --name coredns --network labnet --ip 172.30.0.53 \
  -p 1053:53/udp -p 1053:53/tcp \
  -v "$PWD":/etc/coredns:ro \
  coredns/coredns -conf /etc/coredns/Corefile
docker logs coredns
```

Les logs doivent afficher `lab.internal.:53` et `.:53`, sans erreur. Interroge chaque enregistrement :

```bash
D="dig @127.0.0.1 -p 1053"
$D relay.lab.internal                       # deux A, drapeau aa
$D +short relay.lab.internal; $D +short relay.lab.internal    # l'ordre change
$D api.lab.internal                         # CNAME puis A
$D +short _postgresql._tcp.lab.internal SRV
$D +short lab.internal TXT
$D lab.internal SOA +multiline
$D nexiste.lab.internal                     # NXDOMAIN, SOA dans AUTHORITY
$D relay.lab.internal AAAA                  # NOERROR sans réponse : NODATA
$D +short example.com                       # relayé vers 1.1.1.1
$D +tcp relay.lab.internal                  # même chose en TCP
docker logs --tail 10 coredns               # une ligne de log par requête
```

<details>
<summary>Ce que tu dois observer</summary>

- `relay` : statut `NOERROR`, drapeaux `qr aa rd`, deux réponses avec un TTL de 300.
- `api` : la section ANSWER contient le CNAME **et** les A de `relay` : le serveur résout le CNAME dans sa propre zone.
- `nexiste` : `NXDOMAIN` et le SOA dans AUTHORITY, dont le dernier champ (60) fixe la durée du cache négatif.
- `AAAA` de relay : `NOERROR` avec `ANSWER: 0` : le nom existe mais pas ce type.
- `example.com` : pas de drapeau `aa`, car la réponse vient d'un relais et non d'un serveur faisant autorité.

</details>

## Étape 4 — Modifier la zone : le serial

Change l'IP de `db` **sans toucher au serial**, attends le délai de rechargement, et interroge :

```bash
sed -i 's/^db      IN A    172.30.0.20/db      IN A    172.30.0.21/' db.lab.internal
sleep 15
dig @127.0.0.1 -p 1053 +short db.lab.internal       # toujours 172.30.0.20
```

Incrémente maintenant le serial :

```bash
sed -i 's/2025031001 ; serial/2025031002 ; serial/' db.lab.internal
sleep 15
dig @127.0.0.1 -p 1053 +short db.lab.internal       # 172.30.0.21
docker logs coredns 2>&1 | grep -i -E 'reload|serial|transfer' | tail -3
```

Le serial est le numéro de version de la zone : les secondaires et le plugin `file` ne rechargent que s'il augmente. Le format `AAAAMMJJNN` permet 100 modifications par jour en restant croissant.

> [!NOTE]
> Sur macOS, `sed -i` exige un argument : utilise `sed -i ''` dans les deux commandes ci-dessus.

## Étape 5 — Utiliser le DNS depuis un conteneur

Lance un conteneur client sur le même réseau en lui imposant CoreDNS comme serveur :

```bash
docker run --rm --network labnet --dns 172.30.0.53 --dns-search lab.internal alpine sh -c '
  cat /etc/resolv.conf
  nslookup relay.lab.internal
  getent hosts db
  wget -qO- -T 3 http://example.com >/dev/null && echo "Internet OK"
'
```

Observe `/etc/resolv.conf` dans le conteneur : il pointe vers `127.0.0.11`, le DNS embarqué de Docker, qui relaie vers `172.30.0.53`. Grâce à `--dns-search`, le nom court `db` est complété en `db.lab.internal`. C'est le même mécanisme que `svc.cluster.local` dans Kubernetes.

## Étape 6 — Quatre pannes à diagnostiquer

Pour chaque scénario : applique la panne, observe les symptômes avec `dig` et les logs, trouve la cause sans lire la solution, répare. Après chaque modification de la zone, **incrémente le serial** (sauf si c'est justement la panne).

**Panne A — Le point final.** Remplace `relay.lab.internal.` par `relay.lab.internal` (sans point) dans la ligne `api`, incrémente le serial, attends 15 secondes, puis `dig @127.0.0.1 -p 1053 api.lab.internal`.

<details>
<summary>Solution A</summary>

La réponse contient `api.lab.internal. CNAME relay.lab.internal.lab.internal.`, et ce nom n'existe pas. Le nom relatif a été complété par `$ORIGIN`. Remets le point final et incrémente le serial. Réflexe : dans un fichier de zone, tout nom complet se termine par un point.

</details>

**Panne B — Relais injoignable.** Dans le `Corefile`, remplace `forward . 1.1.1.1 9.9.9.9` par `forward . 192.0.2.1`, puis `docker restart coredns`. Interroge `example.com` puis `relay.lab.internal`.

<details>
<summary>Solution B</summary>

`example.com` prend plusieurs secondes puis renvoie `SERVFAIL` ; les logs montrent des erreurs de type `i/o timeout` vers `192.0.2.1:53`. `relay.lab.internal` répond toujours instantanément : la zone locale ne dépend pas du relais. `192.0.2.1` appartient à une plage de documentation, jamais routée. SERVFAIL signifie « le serveur n'a pas pu obtenir de réponse », pas « le nom n'existe pas ». Remets les bons relais et redémarre.

</details>

**Panne C — /etc/hosts menteur.** Ajoute sur l'hôte une entrée qui masque un vrai nom, puis compare :

```bash
echo "10.66.66.66 example.com" | sudo tee -a /etc/hosts
dig +short example.com
getent hosts example.com
curl -s -m 3 -o /dev/null -w '%{http_code}\n' http://example.com/
```

<details>
<summary>Solution C</summary>

`dig` donne la vraie adresse, mais `getent` et `curl` utilisent `10.66.66.66` et échouent. dig interroge directement un serveur DNS ; les applications passent par nsswitch, qui lit `/etc/hosts` en premier. Supprime la ligne : `sudo sed -i '/^10.66.66.66 example.com$/d' /etc/hosts`. Pour diagnostiquer ce que voit une application, utilise toujours `getent hosts`.

</details>

**Panne D — Erreur de syntaxe.** Supprime la parenthèse fermante du SOA, incrémente le serial et attends 15 secondes. Interroge `relay.lab.internal`, puis lis les logs.

<details>
<summary>Solution D</summary>

CoreDNS signale une erreur d'analyse dans ses logs. Selon la version et le moment (démarrage ou rechargement), il continue à servir la dernière version valide de la zone, ou ne sert plus la zone du tout. Dans les deux cas, la modification n'est pas prise en compte. Corrige, incrémente le serial et vérifie les logs. En production, valide une zone avant de la déployer : `named-checkzone lab.internal db.lab.internal` (paquet `bind9-utils`) fait ce travail.

</details>

## Étape 7 — Nettoyer

```bash
docker rm -f coredns
docker network rm labnet
grep -n '10.66.66.66' /etc/hosts || echo "/etc/hosts propre"
```

## Vérification

À lancer avant le nettoyage :

```bash
dig @127.0.0.1 -p 1053 +short api.lab.internal | sort            # 172.30.0.10 et 172.30.0.11 (après le nom canonique)
dig @127.0.0.1 -p 1053 relay.lab.internal | grep -c 'flags: qr aa'   # 1
dig @127.0.0.1 -p 1053 nexiste.lab.internal | grep -o 'status: [A-Z]*'   # status: NXDOMAIN
docker run --rm --network labnet --dns 172.30.0.53 alpine nslookup db.lab.internal | grep -A1 'Name'
```

<details>
<summary>Dépannage</summary>

- **`docker: Error ... address already in use`** : le port 1053 est pris. Choisis un autre port (`-p 2053:53/udp`) et adapte les commandes.
- **`connection refused` ou timeout sur 1053** : le conteneur s'est arrêté. `docker logs coredns` montre l'erreur, souvent une faute dans le `Corefile`.
- **`plugin/file: open /etc/coredns/db.lab.internal: no such file`** : le volume ne pointe pas sur le bon dossier ; lance `docker run` depuis `~/labs/dns`.
- **`dig: command not found`** : `sudo apt-get install -y dnsutils` (Ubuntu) ou `brew install bind` (macOS).
- **Sous macOS, `nslookup` ou le navigateur ignorent `/etc/hosts`** : macOS a son propre cache, `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`.

</details>

## Pour aller plus loin

- Ajoute une zone inverse `0.30.172.in-addr.arpa` avec des PTR et teste `dig -x 172.30.0.10`.
- Configure le split DNS sur l'hôte : avec systemd-resolved, `resolvectl dns <interface> 127.0.0.1:1053` et `resolvectl domain <interface> '~lab.internal'` (ports dans `DNS=` pris en charge par les versions récentes de systemd).
- Remplace CoreDNS par `dnsmasq` (`address=/lab.internal/172.30.0.10`) et compare la simplicité et les possibilités.
- Lis le `Corefile` d'un cluster Kubernetes : `kubectl -n kube-system get configmap coredns -o yaml`.
