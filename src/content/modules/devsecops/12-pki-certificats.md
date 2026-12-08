---
title: "PKI et certificats : CA interne, ACME, cert-manager, Vault et mTLS"
description: "Comprendre et opérer une PKI : chaîne de confiance, CA interne, protocole ACME, cert-manager avec Issuers et Certificates, moteur PKI de Vault, TLS mutuel entre services et rotation automatique."
track: devsecops
order: 12
kind: lesson
level: avance
duration: 45
objectives:
  - "Expliquer la chaîne de confiance d'un certificat X.509 et le rôle des CA racine et intermédiaires"
  - "Créer une CA interne et émettre un certificat avec openssl"
  - "Automatiser l'émission et le renouvellement avec ACME et cert-manager"
  - "Utiliser le moteur PKI de Vault pour des certificats de courte durée"
  - "Mettre en place du TLS mutuel et une stratégie de rotation"
prerequisites:
  - devsecops/04-gestion-secrets
sources:
  - title: "Vault PKI"
    url: "https://www.stephane-robert.info/docs/securiser/secrets/hashicorp-vault/pki/"
    author: "Stéphane Robert"
  - title: "cert-manager — Documentation"
    url: "https://cert-manager.io/docs/"
  - title: "Vault — PKI secrets engine"
    url: "https://developer.hashicorp.com/vault/docs/secrets/pki"
  - title: "Let's Encrypt — How it works"
    url: "https://letsencrypt.org/how-it-works/"
videos:
  - title: "cert-manager Let's Encrypt Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+cert-manager"
    channel: "Xavki"
    lang: fr
  - title: "PKI and certificates explained (search)"
    url: "https://www.youtube.com/results?search_query=pki+certificate+chain+explained+root+intermediate"
    lang: en
quiz:
  - q: "Pourquoi garde-t-on la CA racine hors ligne et signe-t-on avec une CA intermédiaire ?"
    options: ["Pour aller plus vite", "Si l'intermédiaire est compromise, on la révoque et on en crée une nouvelle sans changer la racine distribuée partout ; la racine hors ligne est difficile à voler", "Parce que la racine ne sait pas signer", "C'est imposé par Kubernetes"]
    answer: 1
    explain: "Remplacer une racine implique de mettre à jour tous les magasins de confiance. Une intermédiaire se remplace beaucoup plus facilement."
  - q: "Quel défi ACME faut-il pour obtenir un certificat wildcard *.exemple.fr chez Let's Encrypt ?"
    options: ["HTTP-01", "DNS-01", "TLS-ALPN-01", "Aucun"]
    answer: 1
    explain: "Les certificats wildcard exigent le défi DNS-01 : prouver le contrôle du domaine en publiant un enregistrement TXT _acme-challenge."
  - q: "Dans cert-manager, quelle est la différence entre un Issuer et un ClusterIssuer ?"
    options: ["Aucune", "L'Issuer n'est utilisable que dans son namespace, le ClusterIssuer dans tout le cluster", "Le ClusterIssuer est réservé à Let's Encrypt", "L'Issuer est déprécié"]
    answer: 1
    explain: "Un ClusterIssuer centralise une autorité pour tous les namespaces ; un Issuer permet à une équipe d'avoir sa propre autorité, isolée."
  - q: "Qu'apporte le TLS mutuel (mTLS) par rapport au TLS classique ?"
    options: ["Un chiffrement plus fort", "Le client présente aussi un certificat : chaque partie authentifie l'autre, ce qui permet d'autoriser un service par son identité", "Il supprime les certificats", "Il remplace DNS"]
    answer: 1
    explain: "En TLS classique, seul le serveur prouve son identité. En mTLS, le serveur vérifie aussi le certificat du client, base du zero trust entre services."
---

## Le problème : le certificat expiré du dimanche matin

Un certificat expire. Les clients refusent la connexion, l'application est hors service, et personne ne savait qu'il existait : il avait été créé à la main il y a deux ans, par quelqu'un qui a quitté l'équipe. Ce scénario reste une cause classique de panne, jusque dans de grandes entreprises. La durée de vie maximale des certificats publics diminue d'ailleurs progressivement (le CA/Browser Forum a voté une réduction par paliers jusqu'à 47 jours vers 2029) : **l'automatisation n'est plus une option**.

## Les bases : X.509 et chaîne de confiance

Un certificat X.509 associe une **clé publique** à une **identité** (nom de domaine, nom de service), le tout **signé** par une autorité de certification (CA). Il contient notamment :

- le sujet et les **SAN** (*Subject Alternative Names*) : les noms pour lesquels il est valide. Les navigateurs ignorent le CN, seuls les SAN comptent ;
- l'émetteur, les dates `notBefore` et `notAfter`, le numéro de série ;
- les usages autorisés (`serverAuth`, `clientAuth`) et les contraintes (`CA:TRUE` ou non).

```text
 CA racine (auto-signée, hors ligne, durée longue)        ◀── présente dans le magasin de confiance
   └── CA intermédiaire (signée par la racine)            ◀── envoyée par le serveur avec son certificat
         └── certificat serveur relay.exemple.fr          ◀── signé par l'intermédiaire
```

Le client remonte la chaîne jusqu'à une racine qu'il connaît déjà. D'où l'erreur classique : un serveur qui n'envoie pas l'intermédiaire fonctionne dans certains navigateurs (qui la connaissent en cache) et échoue avec `curl` ou une application.

```bash
openssl s_client -connect exemple.fr:443 -servername exemple.fr -showcerts </dev/null
openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName
```

## PKI publique ou interne ?

| Usage | Autorité |
|---|---|
| Site ou API exposés sur Internet | CA publique, via ACME (Let's Encrypt, ZeroSSL...) |
| Communication entre services internes, mTLS | CA interne (cert-manager, Vault, step-ca) |
| Postes, VPN, identités machines | CA interne, souvent rattachée à l'annuaire |

Une CA interne n'est reconnue que par les clients à qui tu as distribué sa racine. Elle permet de nommer librement les services (`relay.relay.svc.cluster.local`) et d'émettre des certificats très courts.

## Une CA interne avec openssl, pour comprendre

```bash
# CA racine
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out root.key
openssl req -x509 -new -key root.key -sha256 -days 3650 -subj "/CN=Lab Root CA" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out root.crt

# Clé et demande de certificat (CSR) pour relay
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out relay.key
openssl req -new -key relay.key -subj "/CN=relay" -out relay.csr

# Signature par la CA, avec SAN et usage serveur
cat > relay.ext <<'EOF'
subjectAltName = DNS:relay, DNS:relay.relay.svc.cluster.local, DNS:localhost
extendedKeyUsage = serverAuth
basicConstraints = CA:FALSE
EOF
openssl x509 -req -in relay.csr -CA root.crt -CAkey root.key -CAcreateserial \
  -days 30 -sha256 -extfile relay.ext -out relay.crt

openssl verify -CAfile root.crt relay.crt          # relay.crt: OK
```

C'est formateur, mais ingérable à l'échelle : pas de suivi, pas de renouvellement, clé racine sur un disque. En production, on automatise.

## ACME : l'automatisation des certificats publics

Le protocole **ACME** (RFC 8555), popularisé par Let's Encrypt, automatise l'émission : le client prouve qu'il contrôle le domaine, puis obtient un certificat (90 jours chez Let's Encrypt, renouvelé vers les deux tiers de sa durée).

| Défi | Preuve | Usage |
|---|---|---|
| **HTTP-01** | Fichier servi sur `http://<domaine>/.well-known/acme-challenge/` | Le plus simple, port 80 joignable depuis Internet |
| **DNS-01** | Enregistrement TXT `_acme-challenge.<domaine>` | Wildcards, services non exposés, nécessite l'API du fournisseur DNS |
| **TLS-ALPN-01** | Certificat spécial sur le port 443 | Cas particuliers |

> [!TIP]
> Teste toujours sur l'environnement **staging** de Let's Encrypt : ses limites de débit sont bien plus larges. Les certificats obtenus ne sont pas reconnus par les navigateurs, mais le processus est identique.

## cert-manager sur Kubernetes

**cert-manager** (CNCF, diplômé) est le standard pour gérer les certificats dans Kubernetes. Il introduit des ressources :

- **Issuer** / **ClusterIssuer** : une autorité (ACME, CA interne, Vault, auto-signée, Venafi...) ;
- **Certificate** : le certificat désiré (noms, durée, renouvellement), stocké dans un Secret ;
- **CertificateRequest**, **Order**, **Challenge** : objets intermédiaires utiles au dépannage.

```bash
helm repo add jetstack https://charts.jetstack.io
helm install cert-manager jetstack/cert-manager -n cert-manager --create-namespace \
  --set crds.enabled=true
```

Une CA interne complète, amorcée par cert-manager lui-même :

```yaml
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: selfsigned-bootstrap
spec:
  selfSigned: {}
---
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: internal-root-ca
  namespace: cert-manager
spec:
  isCA: true
  commonName: MechOps Internal Root CA
  secretName: internal-root-ca
  duration: 87600h          # 10 ans
  privateKey:
    algorithm: ECDSA
    size: 256
  issuerRef:
    name: selfsigned-bootstrap
    kind: ClusterIssuer
---
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: internal-ca
spec:
  ca:
    secretName: internal-root-ca   # pour un ClusterIssuer, cherché dans le namespace de cert-manager
```

Puis un certificat pour `relay`, renouvelé automatiquement :

```yaml
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: relay-tls
  namespace: relay
spec:
  secretName: relay-tls
  duration: 720h            # 30 jours
  renewBefore: 240h         # renouvelé 10 jours avant l'expiration
  dnsNames:
    - relay
    - relay.relay.svc.cluster.local
  usages: [server auth, client auth]
  privateKey:
    algorithm: ECDSA
    size: 256
    rotationPolicy: Always  # nouvelle clé à chaque renouvellement
  issuerRef:
    name: internal-ca
    kind: ClusterIssuer
```

Pour un site public, un ClusterIssuer ACME et une simple annotation sur l'Ingress suffisent :

```yaml
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-staging
spec:
  acme:
    server: https://acme-staging-v02.api.letsencrypt.org/directory
    email: toi@exemple.fr
    privateKeySecretRef:
      name: letsencrypt-staging-account
    solvers:
      - http01:
          ingress:
            ingressClassName: nginx
```

```yaml
metadata:
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-staging
spec:
  tls:
    - hosts: [relay.exemple.fr]
      secretName: relay-public-tls
```

Dépannage : `kubectl describe certificate relay-tls -n relay`, puis la `CertificateRequest`, l'`Order` et le `Challenge` associés. L'outil en ligne de commande `cmctl` aide aussi (`cmctl status certificate relay-tls -n relay`, `cmctl renew`).

## Le moteur PKI de Vault

Vault peut jouer le rôle d'autorité intermédiaire et émettre des certificats **à la demande**, avec des durées de vie de quelques heures :

```bash
vault secrets enable -path=pki_int pki
vault secrets tune -max-lease-ttl=43800h pki_int
# (génération de la CSR intermédiaire, signature par la racine hors ligne, import : voir la doc)

vault write pki_int/roles/relay \
  allowed_domains="relay.svc.cluster.local" allow_subdomains=true \
  max_ttl=24h key_type=ec key_bits=256

vault write pki_int/issue/relay common_name="relay.relay.svc.cluster.local" ttl=12h
```

Avec des certificats de 12 ou 24 heures, la révocation devient presque inutile : un certificat compromis expire avant qu'on ait fini de rédiger la CRL. cert-manager peut utiliser Vault comme Issuer (`spec.vault`), ce qui combine la politique centralisée de Vault et l'automatisation Kubernetes.

> [!IMPORTANT]
> La clé de la CA racine est le secret le plus précieux de ta PKI. Génère-la hors ligne (ou dans un HSM), sauvegarde-la chiffrée en plusieurs exemplaires, et n'utilise-la que pour signer des intermédiaires. Ne la laisse jamais dans un Secret Kubernetes en production : la CA auto-amorcée ci-dessus convient pour un lab ou un environnement interne peu sensible.

## TLS mutuel (mTLS)

En TLS classique, seul le serveur s'authentifie. En **mTLS**, le client présente aussi un certificat, que le serveur vérifie avec la CA interne. Chaque service a ainsi une **identité cryptographique**, base d'une approche zero trust : on autorise `relay` à appeler `postgres` parce que son certificat le prouve, pas parce qu'il est dans le bon sous-réseau.

Exemple avec nginx en frontal de `relay` :

```text
server {
    listen 8443 ssl;
    ssl_certificate         /tls/tls.crt;
    ssl_certificate_key     /tls/tls.key;
    ssl_client_certificate  /tls/ca.crt;     # CA qui a émis les certificats clients
    ssl_verify_client       on;
    location / { proxy_pass http://127.0.0.1:8080; }
}
```

```bash
curl --cacert ca.crt --cert client.crt --key client.key https://relay:8443/healthz
```

À l'échelle, un **service mesh** (Istio, Linkerd, Cilium) automatise le mTLS entre tous les pods : émission, rotation et vérification sont transparentes pour l'application. Le standard **SPIFFE/SPIRE** fournit des identités de charge de travail portables (`spiffe://exemple.fr/ns/relay/sa/relay`).

## Rotation et supervision

- **Automatiser** l'émission et le renouvellement (cert-manager, ACME, Vault) et viser des durées courtes.
- **Recharger** : l'application doit relire le certificat renouvelé (rechargement à chaud, ou redémarrage progressif déclenché par un outil comme Reloader).
- **Superviser** l'expiration : `certmanager_certificate_expiration_timestamp_seconds` exposé par cert-manager, `probe_ssl_earliest_cert_expiry` du blackbox exporter, avec une alerte à J-14.
- **Inventorier** : la transparence des certificats (crt.sh) liste les certificats publics émis pour tes domaines, y compris ceux que tu n'as pas demandés.

## À retenir

- Un certificat lie une clé publique à des noms (SAN) ; la confiance remonte jusqu'à une racine connue.
- Racine hors ligne, intermédiaires pour signer ; toujours servir la chaîne complète.
- ACME automatise les certificats publics (HTTP-01, DNS-01 pour les wildcards).
- cert-manager gère Issuers et Certificates dans Kubernetes ; Vault PKI émet des certificats très courts.
- mTLS donne une identité à chaque service ; rotation automatique et alerte d'expiration sont indispensables.
