---
title: "Lab — Déboguer HTTP et TLS avec curl et openssl, et monter sa propre PKI"
description: "Décortiquer une requête avec curl -v, mesurer chaque phase avec -w, inspecter certificats et chaînes avec openssl s_client, créer une CA racine et intermédiaire locale, puis mettre en place du TLS mutuel."
track: reseau
order: 8
kind: lab
level: avance
duration: 110
objectives:
  - "Interpréter la sortie de curl -v et mesurer DNS, connexion, TLS et temps serveur avec -w"
  - "Inspecter un certificat, sa chaîne et sa date d'expiration avec openssl"
  - "Créer une CA racine, une CA intermédiaire et des certificats serveur et client avec les bonnes extensions"
  - "Reproduire les erreurs TLS classiques puis configurer et tester du TLS mutuel"
prerequisites:
  - "reseau/07-http-tls"
environment:
  name: "Killercoda Ubuntu, WSL2 ou Linux (OpenSSL 1.1.1 ou 3.x)"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Aucun coût. Sur macOS, le curl système utilise une autre bibliothèque TLS : installe brew install curl openssl@3 et utilise leurs chemins complets, ou fais le lab sur Killercoda."
tasks:
  - title: "Lire une requête HTTPS complète avec curl -v"
  - title: "Mesurer les phases d'une requête avec curl -w"
  - title: "Inspecter certificats et chaînes avec openssl s_client et reproduire les erreurs avec badssl.com"
  - title: "Créer une PKI locale : racine, intermédiaire, certificat serveur"
  - title: "Servir le certificat et provoquer l'erreur de chaîne incomplète puis de nom"
  - title: "Mettre en place et tester du TLS mutuel avec un certificat client"
  - title: "Écrire un script de contrôle d'expiration"
quiz:
  - q: "Avec curl -w, comment obtenir la durée du seul handshake TLS ?"
    options: ["time_total", "time_appconnect - time_connect", "time_starttransfer - time_appconnect", "time_namelookup"]
    answer: 1
    explain: "Les compteurs sont cumulés depuis le début : time_connect marque la fin du handshake TCP et time_appconnect la fin du handshake TLS. La différence est le coût TLS."
  - q: "`openssl s_client` affiche `Verify return code: 21 (unable to verify the first certificate)`. Que faut-il corriger ?"
    options: ["La clé privée", "Le serveur doit envoyer le certificat intermédiaire avec le sien (fullchain)", "Le DNS", "La version de TLS"]
    answer: 1
    explain: "Le client n'a que la racine : sans l'intermédiaire, il ne peut pas relier le certificat du serveur à une autorité de confiance."
  - q: "Quelle extension distingue un certificat utilisable par un client mTLS d'un certificat serveur ?"
    options: ["basicConstraints", "extendedKeyUsage = clientAuth", "subjectAltName", "pathlen"]
    answer: 1
    explain: "extendedKeyUsage restreint l'usage : serverAuth pour un serveur TLS, clientAuth pour un client. Les implémentations strictes refusent un certificat utilisé hors de son usage déclaré."
  - q: "Pourquoi `pathlen:0` sur la CA intermédiaire ?"
    options: ["Pour la rendre plus rapide", "Elle peut signer des certificats finaux mais pas d'autres CA, ce qui limite l'impact si sa clé est compromise", "Pour qu'elle expire plus vite", "C'est obligatoire pour ECDSA"]
    answer: 1
    explain: "pathlen fixe le nombre maximal de CA intermédiaires sous ce certificat. Avec 0, toute CA qu'elle tenterait de signer serait rejetée à la validation."
sources:
  - title: "Services web : le parcours"
    url: "https://www.stephane-robert.info/docs/services/web/parcours/"
    author: "Stéphane Robert"
  - title: "curl — Everything curl (livre gratuit)"
    url: "https://everything.curl.dev/"
  - title: "OpenSSL — documentation des commandes"
    url: "https://docs.openssl.org/master/man1/"
  - title: "badssl.com — cas de test TLS"
    url: "https://badssl.com/"
videos:
  - title: "Créer une autorité de certification avec OpenSSL (recherche)"
    url: "https://www.youtube.com/results?search_query=cr%C3%A9er+autorit%C3%A9+de+certification+openssl"
    lang: fr
  - title: "mTLS explained (search)"
    url: "https://www.youtube.com/results?search_query=mutual+tls+mtls+explained+openssl"
    lang: en
---

## Contexte

Quand une connexion HTTPS échoue, deux outils suffisent presque toujours : `curl` pour voir l'échange côté client, `openssl` pour inspecter la partie TLS et les certificats. Tu vas les maîtriser sur des sites publics, puis construire ta propre infrastructure de clés (PKI) comme celle qu'une entreprise utilise pour ses services internes, et finir par du **TLS mutuel**, où le client aussi prouve son identité. C'est le mécanisme qu'utilisent les service mesh et les API entre systèmes.

```bash
sudo apt-get update -qq && sudo apt-get install -y -qq curl openssl dnsutils
openssl version        # 1.1.1 ou 3.x
mkdir -p ~/labs/tls && cd ~/labs/tls
```

## Étape 1 — Lire curl -v

```bash
curl -v https://example.com -o /dev/null
```

Repère dans la sortie :

| Préfixe | Contenu |
|---|---|
| `*` | informations de curl : résolution, connexion TCP, handshake TLS, certificat, ALPN |
| `>` | requête envoyée (méthode, `Host`, en-têtes) |
| `<` | réponse reçue (statut, en-têtes) |

Tu dois identifier : l'IP utilisée, la version TLS et la suite négociées, le protocole choisi par ALPN (`h2` ou `http/1.1`), le sujet et l'émetteur du certificat, puis le code HTTP. Quelques variantes utiles :

```bash
curl -sI https://example.com                         # en-têtes seulement (HEAD)
curl -sL -o /dev/null -w '%{url_effective} %{http_code}\n' http://github.com   # suivre les redirections
curl -s --http1.1 -o /dev/null -w '%{http_version}\n' https://www.wikipedia.org/
curl -s -H 'Accept: application/json' https://api.github.com/zen
# Tester un serveur précis sans toucher au DNS : --resolve nom:port:ip
curl -sv --resolve example.com:443:"$(dig +short example.com | head -1)" https://example.com -o /dev/null 2>&1 | grep -E 'Connected|subject'
```

`--resolve` est l'outil idéal pour tester un nouveau serveur ou un backend précis derrière un load balancer **avant** de basculer le DNS, avec le bon `Host` et le bon SNI.

## Étape 2 — Mesurer chaque phase

```bash
cat > curl-format.txt <<'EOF'
       dns : %{time_namelookup}s\n
       tcp : %{time_connect}s\n
       tls : %{time_appconnect}s\n
      ttfb : %{time_starttransfer}s\n
     total : %{time_total}s\n
      code : %{http_code} (HTTP %{http_version}), %{size_download} octets\n
EOF
curl -s -o /dev/null -w @curl-format.txt https://www.wikipedia.org/
```

Les valeurs sont **cumulées**. Calcule pour trois sites différents :

- durée TCP = `tcp - dns` (environ un RTT) ;
- durée TLS = `tls - tcp` ;
- temps serveur = `ttfb - tls` (le temps que le serveur met à produire la première réponse).

<details>
<summary>Interprétation</summary>

Si `dns` est élevé (plus de 100 ms), le résolveur est lent ou le cache vide : relance, la seconde mesure doit chuter. Si `tcp - dns` est grand, le serveur est loin (latence réseau). Si `tls - tcp` vaut environ deux fois `tcp - dns`, la négociation est en TLS 1.2 ; en TLS 1.3, elle coûte environ un RTT. Si `ttfb - tls` domine, c'est le serveur ou l'application qui est lent : le réseau n'y est pour rien. Cette décomposition tranche la plupart des débats « c'est le réseau ou c'est l'appli ? ».

</details>

## Étape 3 — Inspecter un certificat avec openssl

```bash
# Le handshake complet, le certificat et la vérification
openssl s_client -connect www.wikipedia.org:443 -servername www.wikipedia.org </dev/null

# Juste l'essentiel du certificat présenté
echo | openssl s_client -connect www.wikipedia.org:443 -servername www.wikipedia.org 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName

# Toute la chaîne envoyée par le serveur
echo | openssl s_client -connect www.wikipedia.org:443 -servername www.wikipedia.org -showcerts 2>/dev/null \
  | grep -E '^ *[0-9] s:|^ *i:'

# Versions et ALPN
echo | openssl s_client -connect www.wikipedia.org:443 -tls1_3 -alpn h2 2>/dev/null | grep -E 'Protocol|ALPN'

# Expire dans moins de 30 jours ? (code de sortie 1 si oui)
echo | openssl s_client -connect www.wikipedia.org:443 -servername www.wikipedia.org 2>/dev/null \
  | openssl x509 -noout -checkend $((30*24*3600)) && echo "OK pour 30 jours"
```

> [!NOTE]
> L'option `-servername` envoie le SNI. Sans elle, un serveur qui héberge plusieurs domaines peut présenter un certificat par défaut qui ne correspond pas au nom voulu. Les versions récentes d'OpenSSL l'ajoutent automatiquement à partir de `-connect` quand c'est un nom.

Reproduis maintenant les erreurs classiques sur badssl.com, un site conçu pour ça :

```bash
for h in expired wrong.host self-signed untrusted-root incomplete-chain; do
  msg=$(curl -sS -o /dev/null "https://$h.badssl.com/" 2>&1); code=$?
  printf '%-18s code=%-3s %s\n' "$h" "$code" "${msg:-OK}"
done
```

Note le code de sortie de curl pour chaque cas (60 = certificat non vérifiable ; certaines versions renvoient 51 pour un nom qui ne correspond pas) et relie chaque message aux erreurs du tableau de la leçon. Selon la version de curl et le magasin de certificats, `incomplete-chain` peut réussir : certaines bibliothèques complètent la chaîne elles-mêmes. Vérifie alors avec `openssl s_client -connect incomplete-chain.badssl.com:443 </dev/null | grep 'Verify return'`.

> [!CAUTION]
> `curl -k` (ou `--insecure`) désactive toute vérification. Il sert à **diagnostiquer**, jamais à « réparer » un script ou une configuration : un `-k` en production annule l'intérêt de TLS.

## Étape 4 — Créer une PKI locale

Tu vas créer une racine (hors ligne en vrai), une intermédiaire (qui signe au quotidien), puis un certificat serveur pour `relay.lab.internal`. Les extensions sont décrites dans des fichiers séparés pour être explicites et compatibles OpenSSL 1.1.1 et 3.

```bash
mkdir -p ~/labs/tls/pki && cd ~/labs/tls/pki

cat > root.ext <<'EOF'
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
EOF

cat > inter.ext <<'EOF'
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
EOF

cat > server.ext <<'EOF'
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = DNS:relay.lab.internal, DNS:localhost, IP:127.0.0.1
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
EOF

newkey() { openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$1.key"; chmod 600 "$1.key"; }

# 1. Racine auto-signée, 10 ans
newkey root
openssl req -new -key root.key -subj "/CN=MechOps Lab Root CA" -out root.csr
openssl x509 -req -in root.csr -signkey root.key -days 3650 -extfile root.ext -out root.crt

# 2. Intermédiaire signée par la racine, 5 ans
newkey inter
openssl req -new -key inter.key -subj "/CN=MechOps Lab Intermediate CA" -out inter.csr
openssl x509 -req -in inter.csr -CA root.crt -CAkey root.key -CAcreateserial -days 1825 -extfile inter.ext -out inter.crt

# 3. Certificat serveur signé par l'intermédiaire, 90 jours
newkey server
openssl req -new -key server.key -subj "/CN=relay.lab.internal" -out server.csr
openssl x509 -req -in server.csr -CA inter.crt -CAkey inter.key -CAcreateserial -days 90 -extfile server.ext -out server.crt

cat server.crt inter.crt > fullchain.crt
openssl verify -CAfile root.crt -untrusted inter.crt server.crt     # server.crt: OK
openssl x509 -in server.crt -noout -text | grep -A1 -E 'Issuer:|Not After|Alternative Name|Extended Key Usage|CA:'
```

Pourquoi ces choix :

- **ECDSA P-256** : clés courtes, signatures rapides, largement supportées.
- **`CA:FALSE`** sur le certificat serveur : il ne peut pas signer d'autres certificats.
- **SAN** : c'est lui, et non le CN, que les clients vérifient. Oublier le SAN est l'erreur la plus fréquente sur les certificats faits main.
- **90 jours** : une durée courte force l'automatisation du renouvellement, comme avec Let's Encrypt.

## Étape 5 — Servir le certificat et provoquer les erreurs

`openssl s_server` est un serveur TLS minimal, parfait pour tester. Lance-le dans un second terminal (onglet « + » sur Killercoda) :

```bash
cd ~/labs/tls/pki
openssl s_server -accept 8443 -cert server.crt -key server.key -cert_chain inter.crt -www
```

Dans le premier terminal :

```bash
cd ~/labs/tls/pki
curl -sS https://localhost:8443/ -o /dev/null                       # échec : CA inconnue du système
curl -sS --cacert root.crt https://localhost:8443/ -o /dev/null && echo "OK avec notre racine"
curl -sS --cacert root.crt --resolve relay.lab.internal:8443:127.0.0.1 https://relay.lab.internal:8443/ -o /dev/null && echo "OK par nom"
curl -sS --cacert root.crt --resolve autre.lab.internal:8443:127.0.0.1 https://autre.lab.internal:8443/ -o /dev/null   # échec : nom absent des SAN
openssl s_client -connect localhost:8443 -CAfile root.crt -showcerts </dev/null 2>/dev/null | grep -E '^ *[0-9] s:|Verify return'
```

Arrête le serveur (`Ctrl+C`) et relance-le **sans** `-cert_chain inter.crt`. Rejoue `curl --cacert root.crt` et `openssl s_client` : tu obtiens l'erreur de chaîne incomplète (`unable to get local issuer certificate`, ou le code 21 dans s_client). Relance-le ensuite avec la chaîne.

<details>
<summary>Faire confiance à la racine dans tout le système (facultatif)</summary>

```bash
sudo cp root.crt /usr/local/share/ca-certificates/mechops-lab-root.crt
sudo update-ca-certificates
curl -sS https://localhost:8443/ -o /dev/null && echo "racine reconnue par le système"
# retirer :
sudo rm /usr/local/share/ca-certificates/mechops-lab-root.crt && sudo update-ca-certificates --fresh
```

Le fichier doit porter l'extension `.crt`. Python `requests` n'utilise pas forcément ce magasin : il faut alors `REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt`.

</details>

## Étape 6 — TLS mutuel

En mTLS, le serveur exige un certificat client signé par une CA qu'il reconnaît. Crée un certificat client pour un robot de CI :

```bash
cat > client.ext <<'EOF'
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = clientAuth
EOF
newkey client
openssl req -new -key client.key -subj "/CN=ci-runner" -out client.csr
openssl x509 -req -in client.csr -CA inter.crt -CAkey inter.key -CAcreateserial -days 30 -extfile client.ext -out client.crt
cat inter.crt root.crt > ca-chain.crt
```

Si `newkey` n'existe plus dans ce terminal, redéfinis-la (étape 4). Dans le second terminal, lance un serveur qui **exige** un certificat client (`-Verify 1`) :

```bash
openssl s_server -accept 9443 -cert server.crt -key server.key -cert_chain inter.crt \
  -CAfile ca-chain.crt -Verify 1 -www
```

Puis teste :

```bash
curl -sS --cacert root.crt https://localhost:9443/ -o /dev/null
# échec : alert certificate required (TLS 1.3) ou handshake failure

curl -sS --cacert root.crt --cert client.crt --key client.key https://localhost:9443/ | grep -i -m3 -E 'cipher|protocol|subject'
```

Le second appel réussit et la page de `s_server` décrit la session. Dans le terminal du serveur, la ligne `depth=0 CN = ci-runner` montre que le serveur a bien vérifié l'identité du client.

<details>
<summary>Aller au bout : un certificat client d'une autre CA</summary>

Crée une seconde racine « pirate » et un certificat client signé par elle, puis essaie de te connecter :

```bash
newkey evil && openssl req -new -x509 -key evil.key -subj "/CN=Evil CA" -days 30 -out evil.crt
newkey intrus && openssl req -new -key intrus.key -subj "/CN=intrus" -out intrus.csr
openssl x509 -req -in intrus.csr -CA evil.crt -CAkey evil.key -CAcreateserial -days 30 -extfile client.ext -out intrus.crt
curl -sS --cacert root.crt --cert intrus.crt --key intrus.key https://localhost:9443/ -o /dev/null
```

Le serveur refuse (`unknown ca` côté client, `unable to get local issuer certificate` dans les logs du serveur). La confiance repose entièrement sur le contenu de `-CAfile` côté serveur : n'y mets que les CA qui doivent pouvoir authentifier des clients.

</details>

## Étape 7 — Script de contrôle d'expiration

Écris `check-cert.sh` qui prend une liste `hôte:port` et sort en erreur si un certificat expire dans moins de N jours :

```bash
cat > ~/labs/tls/check-cert.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
days="${DAYS:-21}"
rc=0
for target in "$@"; do
  host="${target%:*}"; port="${target##*:}"
  end=$(echo | timeout 10 openssl s_client -connect "$host:$port" -servername "$host" 2>/dev/null \
        | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2) || true
  if [[ -z "$end" ]]; then
    echo "ERREUR  $target : pas de certificat récupéré"; rc=1; continue
  fi
  left=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
  if (( left < days )); then
    echo "ALERTE  $target : expire dans $left jours ($end)"; rc=1
  else
    echo "OK      $target : $left jours restants"
  fi
done
exit "$rc"
EOF
chmod +x ~/labs/tls/check-cert.sh
~/labs/tls/check-cert.sh www.wikipedia.org:443 github.com:443 localhost:8443 expired.badssl.com:443; echo "code=$?"
DAYS=100 ~/labs/tls/check-cert.sh localhost:8443; echo "code=$?"      # notre certificat de 90 jours déclenche l'alerte
```

`date -d` est propre à GNU : sur macOS, utilise `gdate` (coreutils).

## Vérification

```bash
cd ~/labs/tls/pki
openssl verify -CAfile root.crt -untrusted inter.crt server.crt client.crt             # deux OK
openssl x509 -in server.crt -noout -ext subjectAltName | grep -c relay.lab.internal     # 1
openssl x509 -in inter.crt -noout -ext basicConstraints | grep -o 'pathlen:0'           # pathlen:0
curl -s --cacert root.crt --cert client.crt --key client.key -o /dev/null -w '%{http_code}\n' https://localhost:9443/   # 200
```

<details>
<summary>Dépannage</summary>

- **`unable to load certificate`** : le fichier n'est pas au format PEM, ou tu as inversé `.key` et `.crt`. Un PEM commence par `-----BEGIN`.
- **`Error ... -extfile` ou extension inconnue** : une faute de frappe dans un fichier `.ext` ; OpenSSL indique la ligne.
- **`key values mismatch`** au démarrage de s_server : clé et certificat ne vont pas ensemble. Compare `openssl x509 -noout -pubkey -in server.crt | sha256sum` et `openssl pkey -pubout -in server.key | sha256sum`.
- **`Address already in use`** : un ancien s_server tourne encore. `pkill -f 's_server -accept'`.
- **Sur macOS, curl ignore `--cacert`** : le curl système n'utilise pas OpenSSL. Utilise `$(brew --prefix curl)/bin/curl`.

</details>

## Pour aller plus loin

- Remplace la PKI faite main par `step-ca` (Smallstep), une CA interne qui parle ACME : tes services obtiennent leurs certificats comme avec Let's Encrypt.
- Ajoute une liste de révocation (CRL) et révoque le certificat client : `openssl ca` devient nécessaire.
- Mets `server.crt` et `fullchain.crt` derrière Nginx (`ssl_certificate`, `ssl_client_certificate`, `ssl_verify_client on`) : c'est l'objet du lab load balancer.
- Lis la sortie de `openssl s_client -connect ... -status` pour voir l'agrafage OCSP d'un site public.
