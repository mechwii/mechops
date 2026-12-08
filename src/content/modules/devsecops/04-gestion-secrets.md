---
title: "Gestion des secrets : Vault, SOPS et détection des fuites"
description: "Types de secrets et chemins de fuite, HashiCorp Vault (KV, secrets dynamiques, méthodes d'authentification), SOPS pour chiffrer dans Git, gestionnaires cloud, rotation et détection avec gitleaks et trufflehog."
track: devsecops
order: 4
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Identifier les types de secrets et les chemins par lesquels ils fuient"
  - "Expliquer le fonctionnement de Vault : KV, secrets dynamiques et méthodes d'authentification"
  - "Chiffrer un fichier de configuration dans Git avec SOPS et age"
  - "Choisir entre Vault, SOPS et un gestionnaire de secrets cloud"
  - "Mettre en place rotation et détection des secrets"
prerequisites:
  - devsecops/01-devsecops-intro
sources:
  - title: "Parcours gestion des secrets"
    url: "https://www.stephane-robert.info/docs/securiser/secrets/parcours/"
    author: "Stéphane Robert"
  - title: "SOPS"
    url: "https://www.stephane-robert.info/docs/securiser/secrets/sops/"
    author: "Stéphane Robert"
  - title: "HashiCorp Vault — Documentation"
    url: "https://developer.hashicorp.com/vault/docs"
  - title: "OWASP Secrets Management Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html"
  - title: "gitleaks"
    url: "https://github.com/gitleaks/gitleaks"
videos:
  - title: "HashiCorp Vault tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+vault+hashicorp"
    channel: "Xavki"
    lang: fr
  - title: "SOPS secrets in Git (search)"
    url: "https://www.youtube.com/results?search_query=sops+age+encrypt+secrets+git+tutorial"
    lang: en
quiz:
  - q: "Quel avantage principal apportent les secrets dynamiques de Vault pour une base de données ?"
    options: ["Ils sont plus longs", "Chaque application reçoit des identifiants uniques à durée de vie courte, révoqués automatiquement à l'expiration du bail", "Ils ne nécessitent pas de base de données", "Ils sont stockés en clair pour être plus rapides"]
    answer: 1
    explain: "Une fuite n'est utilisable que quelques minutes ou heures, et chaque identifiant est traçable jusqu'à son consommateur."
  - q: "Avec SOPS, qu'est-ce qui est chiffré dans un fichier YAML ?"
    options: ["Le fichier entier, illisible", "Les valeurs uniquement : les clés restent lisibles, ce qui permet les revues de code et les diffs", "Seulement les commentaires", "Rien, SOPS signe seulement le fichier"]
    answer: 1
    explain: "Les noms de clés en clair rendent le fichier relisable en pull request, tandis que les valeurs sensibles sont chiffrées avec AES-GCM."
  - q: "Un développeur a poussé une clé d'API dans un dépôt public il y a 10 minutes, puis a supprimé le commit. Quelle action est prioritaire ?"
    options: ["Réécrire l'historique Git", "Révoquer et remplacer la clé immédiatement", "Rendre le dépôt privé", "Ne rien faire puisque le commit est supprimé"]
    answer: 1
    explain: "Des robots scrutent GitHub en continu : il faut considérer la clé comme compromise. On révoque d'abord, on nettoie l'historique ensuite."
  - q: "Comment un pod Kubernetes s'authentifie-t-il de préférence auprès de Vault ?"
    options: ["Avec un token root dans une variable d'environnement", "Avec la méthode d'authentification kubernetes, en présentant le jeton de son ServiceAccount", "Avec le mot de passe de l'administrateur", "Sans authentification dans le cluster"]
    answer: 1
    explain: "Vault vérifie le jeton du ServiceAccount auprès de l'API Kubernetes et associe un rôle avec des politiques précises. Aucun secret initial n'est à distribuer."
---

## Le problème : le secret est partout

Un mot de passe de base de données vit dans un fichier `.env`, copié sur le poste de trois développeurs, collé dans une variable de CI, écrit en dur dans un `docker-compose.yml` et présent dans un ancien commit. Il n'a pas changé depuis quatre ans. Le jour où un portable est volé, personne ne sait où ce mot de passe est utilisé, ni comment le changer sans tout casser.

Les identifiants volés ou exposés figurent chaque année parmi les premiers vecteurs d'intrusion. Gérer les secrets, c'est répondre à quatre questions : **où sont-ils stockés, qui y accède, comment sont-ils distribués, et comment les change-t-on ?**

## Types de secrets

| Type | Exemples | Particularité |
|---|---|---|
| Identifiants | Mot de passe de base, compte de service | Souvent partagés, rarement changés |
| Clés d'API et jetons | Clé d'un service SaaS, jeton GitHub, jeton cloud | Portée parfois très large |
| Clés cryptographiques | Clés privées TLS, SSH, de signature | Compromission = usurpation |
| Secrets applicatifs | Clé de session, sel, clé de chiffrement de données | Leur rotation peut invalider des données |
| Fichiers de configuration | kubeconfig, `.npmrc`, `credentials` cloud | Contiennent des jetons en clair |

## Où les secrets fuient

- **Git** : commit d'un `.env`, d'une clé dans un test, d'un notebook. Supprimer le fichier dans un nouveau commit ne suffit pas, il reste dans l'historique.
- **Images de conteneur** : `COPY . .` qui embarque un `.env`, `ARG` ou `ENV` avec un mot de passe visible dans `docker history`.
- **Logs** : URL de connexion complète loguée au démarrage, en-tête `Authorization` dans une trace de debug.
- **CI/CD** : `echo` d'une variable, mode `set -x`, artefacts de build, journaux publics d'un projet open source.
- **Variables d'environnement** : visibles via `/proc/<pid>/environ`, `docker inspect`, dumps de crash.
- **Outils de collaboration** : tickets, messageries, wikis.

> [!IMPORTANT]
> Un secret exposé doit être considéré comme **compromis**, même si l'exposition a duré quelques secondes. L'ordre est toujours : révoquer et remplacer, puis nettoyer, puis analyser l'usage éventuel pendant la fenêtre d'exposition.

## Principes de base

1. **Jamais de secret dans le code ni dans Git en clair.**
2. **Moindre privilège** : chaque application a ses propres identifiants, limités à ce dont elle a besoin.
3. **Durée de vie courte** et **rotation** automatisée.
4. **Traçabilité** : qui a lu quel secret, quand.
5. **Injection à l'exécution**, pas à la construction de l'image.

## HashiCorp Vault

Vault est un gestionnaire de secrets centralisé. Il chiffre tout ce qu'il stocke, authentifie chaque client, applique des politiques et journalise chaque accès. Depuis 2023, Vault est sous licence BSL ; **OpenBao** est un fork communautaire sous licence open source (MPL 2.0), sous l'égide de la Linux Foundation, avec une API compatible.

### Les concepts

```text
 Client ──(1) auth method──▶ Vault ──(2) token + policies
        ──(3) lecture secret──▶ secrets engine (KV, database, pki, transit...)
                                  └─ (4) audit device : chaque requête journalisée
```

- **Auth methods** : comment un client prouve son identité. Pour les humains : OIDC, LDAP, userpass. Pour les machines : **AppRole**, **Kubernetes** (jeton de ServiceAccount), **JWT/OIDC** (jeton d'un job GitHub Actions ou GitLab CI), méthodes cloud (AWS IAM, Azure, GCP).
- **Policies** : règles HCL par chemin.
- **Secrets engines** : les moteurs qui stockent ou génèrent des secrets.
- **Seal/unseal** : au démarrage, Vault est scellé ; la clé maîtresse est reconstituée par des parts (Shamir) ou par un KMS (*auto-unseal*).

### KV : stocker des secrets statiques

```bash
vault server -dev &                       # mode dev : en mémoire, déjà descellé, JAMAIS en prod
export VAULT_ADDR=http://127.0.0.1:8200

vault kv put secret/relay/prod db_password='s3cr3t-de-demo'
vault kv get -field=db_password secret/relay/prod
vault kv metadata get secret/relay/prod   # le moteur KV v2 versionne chaque écriture
```

```hcl
# policy relay-read.hcl
path "secret/data/relay/prod" {
  capabilities = ["read"]
}
```

```bash
vault policy write relay-read relay-read.hcl
```

### Secrets dynamiques

Le moteur `database` crée **à la demande** un utilisateur PostgreSQL avec un bail (*lease*) :

```bash
vault secrets enable database
vault write database/config/relay-db plugin_name=postgresql-database-plugin \
  connection_url="postgresql://{{username}}:{{password}}@db:5432/relay" \
  allowed_roles=relay-app username=vault password='mot-de-passe-admin-de-demo'
vault write database/roles/relay-app db_name=relay-db default_ttl=1h max_ttl=24h \
  creation_statements="CREATE ROLE \"{{name}}\" WITH LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}'; GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA public TO \"{{name}}\";"

vault read database/creds/relay-app       # nouvel utilisateur, valable 1 h
```

Une fuite devient beaucoup moins grave : l'identifiant expire seul, et chaque identifiant est rattaché à un consommateur précis. Le même principe existe pour les clouds (AWS, Azure, GCP), SSH et les certificats (moteur `pki`, vu dans la leçon PKI).

### Distribuer les secrets aux applications

- **Vault Agent** ou le **Vault Secrets Operator** sur Kubernetes : s'authentifient, récupèrent et renouvellent les secrets, puis les écrivent dans un fichier ou un Secret Kubernetes.
- **External Secrets Operator** : synchronise Vault, AWS Secrets Manager, Azure Key Vault, GCP Secret Manager ou Scaleway vers des Secrets Kubernetes.
- **CI/CD** : le job s'authentifie avec son jeton OIDC (méthode `jwt`), sans aucun secret statique stocké dans la CI.

## SOPS : chiffrer dans Git

Pour un projet GitOps, il est pratique de garder la configuration chiffrée **dans le dépôt**. **SOPS** chiffre les valeurs d'un fichier YAML, JSON, ENV ou INI, en laissant les clés lisibles. Il s'appuie sur **age**, PGP, ou un KMS (AWS, GCP, Azure, Vault Transit).

```bash
age-keygen -o ~/.config/sops/age/keys.txt          # clé privée, à protéger
grep 'public key' ~/.config/sops/age/keys.txt

cat > .sops.yaml <<'EOF'
creation_rules:
  - path_regex: .*secrets.*\.ya?ml$
    encrypted_regex: ^(data|stringData|password|token)$
    age: age1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
EOF

sops --encrypt --in-place k8s/relay-secrets.yaml
sops k8s/relay-secrets.yaml                         # ouvre l'éditeur avec le contenu déchiffré
sops --decrypt k8s/relay-secrets.yaml | kubectl apply -f -
```

Résultat dans Git :

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: relay-db
stringData:
  password: ENC[AES256_GCM,data:Tr4x...,iv:...,tag:...,type:str]
sops:
  age:
    - recipient: age1xxxx...
```

Flux sait déchiffrer SOPS nativement, et Argo CD via un plugin. La limite : SOPS chiffre des secrets **statiques**. Leur rotation reste manuelle, et retirer l'accès à une personne impose de rechiffrer et de changer les secrets qu'elle a pu lire.

## Gestionnaires de secrets cloud

AWS Secrets Manager, Azure Key Vault, Google Secret Manager et Scaleway Secret Manager offrent un service managé intégré à l'IAM du fournisseur, avec rotation automatique pour certaines bases managées. Le bon choix si tu es sur un seul cloud. Vault (ou OpenBao) prend l'avantage en multi-cloud, sur site, et pour les secrets dynamiques avancés.

| Besoin | Choix raisonnable |
|---|---|
| Petit projet GitOps, peu de secrets | SOPS + age |
| Un seul cloud | Gestionnaire du fournisseur + External Secrets |
| Multi-cloud, on-premise, secrets dynamiques, PKI | Vault ou OpenBao |

## Rotation

Un secret qu'on ne sait pas changer est un risque permanent. Prévois dès la conception :

- deux identifiants valides simultanément pendant la bascule (ancien et nouveau) ;
- une application qui relit ses secrets sans redémarrer, ou un redémarrage progressif automatique ;
- une fréquence définie (90 jours pour un statique, quelques heures pour un dynamique) et un exercice de rotation d'urgence testé.

## Détecter les fuites

La détection agit à trois endroits :

```bash
# Sur le poste, avant le commit (hook pre-commit)
gitleaks git --staged        # anciennes versions : gitleaks protect --staged

# Sur tout l'historique d'un dépôt
gitleaks git -v .            # anciennes versions : gitleaks detect --source . -v

# trufflehog vérifie en plus si les secrets trouvés sont encore valides
trufflehog git file://. --results=verified
```

Côté plateforme, GitHub *secret scanning* et *push protection* bloquent la plupart des jetons connus avant qu'ils n'arrivent sur le dépôt, gratuitement sur les dépôts publics. Tu vas mettre tout cela en pratique dans le lab suivant.

> [!TIP]
> Ajoute `.env`, `*.pem`, `*.key` et `kubeconfig*` à ton `.gitignore` global (`git config --global core.excludesFile`), et fournis un `.env.example` sans valeur réelle.

## À retenir

- Un secret exposé est compromis : révoquer et remplacer d'abord, nettoyer ensuite.
- Vault authentifie chaque client, applique des politiques, journalise, et génère des secrets dynamiques à durée de vie courte.
- SOPS chiffre les valeurs dans Git et convient au GitOps, mais ne gère pas la rotation.
- Les gestionnaires cloud sont le choix simple sur un seul fournisseur.
- Détecte à trois niveaux : hook pre-commit, CI, et protection côté plateforme.
