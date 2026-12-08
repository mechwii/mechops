---
title: "Les secrets en GitOps : SOPS, Sealed Secrets, External Secrets et Vault"
description: "Gérer des secrets quand Git est la source de vérité : chiffrer avec SOPS et age ou Sealed Secrets, ou référencer un coffre avec External Secrets Operator et Vault. Forces et limites."
track: gitops
order: 6
kind: lesson
level: avance
duration: 40
objectives:
  - "Expliquer pourquoi un Secret Kubernetes ne doit jamais être commité en clair"
  - "Chiffrer un Secret avec SOPS et age et le faire déchiffrer par Flux ou Argo CD"
  - "Comparer Sealed Secrets, SOPS, External Secrets Operator et Vault"
  - "Choisir une approche selon la taille de l'équipe et les exigences de rotation"
prerequisites:
  - "gitops/05-flux"
sources:
  - title: "SOPS — gestion des secrets"
    url: "https://www.stephane-robert.info/docs/securiser/secrets/sops/"
    author: "Stéphane Robert"
  - title: "getsops/sops"
    url: "https://github.com/getsops/sops"
  - title: "Flux — Manage Kubernetes secrets with SOPS"
    url: "https://fluxcd.io/flux/guides/mozilla-sops/"
  - title: "Argo CD — Secret management"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/secret-management/"
  - title: "External Secrets Operator"
    url: "https://external-secrets.io/latest/"
videos:
  - title: "SOPS age Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+sops"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes secrets GitOps SOPS Sealed Secrets External Secrets (search)"
    url: "https://www.youtube.com/results?search_query=gitops+secrets+sops+sealed+secrets+external+secrets+operator"
    lang: en
quiz:
  - q: "Pourquoi un Secret Kubernetes en YAML ne doit-il pas être commité tel quel ?"
    options: ["Il est trop long", "Ses valeurs sont seulement encodées en base64, pas chiffrées : n'importe qui ayant accès au dépôt les lit", "Git refuse les fichiers Secret", "Argo CD ne sait pas les appliquer"]
    answer: 1
    explain: "base64 est un encodage réversible. Un secret commité en clair doit être considéré comme compromis, même après suppression : il reste dans l'historique."
  - q: "Avec SOPS et encrypted_regex '^(data|stringData)$', qu'est-ce qui reste lisible dans le fichier chiffré ?"
    options: ["Rien", "Les métadonnées (kind, nom, namespace) et les clés ; seules les valeurs de data et stringData sont chiffrées", "Uniquement les valeurs", "La clé privée age"]
    answer: 1
    explain: "SOPS chiffre valeur par valeur. Les diffs restent lisibles en revue (on voit quelle clé a changé) sans exposer les valeurs."
  - q: "Quelle approche ne stocke aucune valeur secrète, même chiffrée, dans Git ?"
    options: ["SOPS", "Sealed Secrets", "External Secrets Operator", "Un Secret en base64"]
    answer: 2
    explain: "ESO ne commite qu'une référence (ExternalSecret) ; la valeur vit dans un coffre externe (Vault, AWS Secrets Manager...) et l'opérateur crée le Secret dans le cluster."
  - q: "Avec Sealed Secrets, que se passe-t-il si tu perds la clé privée du contrôleur (cluster détruit sans sauvegarde) ?"
    options: ["Rien, les SealedSecrets se déchiffrent quand même", "Plus aucun SealedSecret du dépôt n'est déchiffrable : il faut re-sceller tous les secrets à partir des valeurs d'origine", "Git régénère la clé", "kubeseal les déchiffre localement sans clé"]
    answer: 1
    explain: "Les SealedSecrets sont chiffrés pour la clé publique du contrôleur. Sauvegarde ses clés (secrets étiquetés sealedsecrets.bitnami.com/sealed-secrets-key) ou garde une autre source des valeurs."
---

## Le problème de départ

Le GitOps dit : tout l'état désiré est dans Git. Mais `relay` a besoin d'un `DATABASE_URL` qui contient un mot de passe. Le commiter en clair est exclu, et un `Secret` Kubernetes ne protège rien :

```bash
echo 'cmVsYXk6UzNjcjN0' | base64 -d     # relay:S3cr3t
```

`base64` est un **encodage**, pas un chiffrement. Et un secret poussé dans Git, même supprimé au commit suivant, reste dans l'historique et dans chaque clone : il faut le considérer comme compromis et le changer. Il faut donc une stratégie. Il en existe deux familles : **chiffrer dans Git** (SOPS, Sealed Secrets) ou **référencer un coffre externe** (External Secrets Operator, intégrations Vault).

## SOPS + age : chiffrer les valeurs dans Git

**SOPS** (projet CNCF, `getsops/sops`) chiffre les **valeurs** d'un fichier YAML, JSON, ENV ou INI en laissant les clés lisibles. Il s'appuie sur des fournisseurs de clés : **age** (simple, moderne, recommandé pour démarrer), PGP, ou des KMS cloud (AWS KMS, GCP KMS, Azure Key Vault) et Vault Transit.

```bash
# Générer une paire de clés age
age-keygen -o age.agekey
# Public key: age1q...  (la clé publique s'affiche, elle est aussi dans le fichier)
```

Une règle à la racine du dépôt indique quoi chiffrer et pour qui :

```yaml
# .sops.yaml
creation_rules:
  - path_regex: .*/secrets/.*\.yaml$
    encrypted_regex: ^(data|stringData)$
    age: age1qexempledecleepubliquexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

```bash
kubectl create secret generic relay-db -n relay-dev \
  --from-literal=DATABASE_URL='postgresql://relay:S3cr3t@db:5432/relay' \
  --dry-run=client -o yaml > apps/relay/overlays/dev/secrets/relay-db.yaml

sops --encrypt --in-place apps/relay/overlays/dev/secrets/relay-db.yaml
cat apps/relay/overlays/dev/secrets/relay-db.yaml    # data.DATABASE_URL: ENC[AES256_GCM,data:...]
sops apps/relay/overlays/dev/secrets/relay-db.yaml   # ouvre l'éditeur sur la version déchiffrée
```

Le fichier chiffré se commite. Les métadonnées et les noms de clés restent lisibles, donc une revue de PR montre **quelle** clé a changé, sans révéler la valeur. Plusieurs destinataires sont possibles (la clé du cluster de dev, celle de la prod, celle d'un administrateur de secours), et `sops updatekeys` réécrit les fichiers quand la liste change.

> [!CAUTION]
> La clé privée `age.agekey` ne va **jamais** dans Git. Ajoute-la à `.gitignore` dès sa création, garde-en une copie dans un gestionnaire de mots de passe, et installe-la dans le cluster uniquement sous forme de Secret.

### Déchiffrement côté cluster

**Flux** déchiffre nativement :

```bash
kubectl create secret generic sops-age -n flux-system --from-file=age.agekey=./age.agekey
```

```yaml
# Kustomization Flux
spec:
  decryption:
    provider: sops
    secretRef:
      name: sops-age
```

**Argo CD** n'intègre pas SOPS. On passe par un plugin : **KSOPS** (générateur Kustomize) ou **helm-secrets**, installés dans le repo-server via un *Config Management Plugin*, avec la clé age montée dans le repo-server. C'est faisable, mais c'est de la configuration supplémentaire à maintenir, et la documentation d'Argo CD rappelle que les manifestes générés (donc les secrets déchiffrés) transitent par le cache du repo-server.

## Sealed Secrets : chiffrer pour le cluster

**Sealed Secrets** (Bitnami) installe un contrôleur qui détient une paire de clés. Tu chiffres avec sa clé publique grâce à `kubeseal`, et seul le contrôleur peut déchiffrer :

```bash
kubectl create secret generic relay-db -n relay-dev \
  --from-literal=DATABASE_URL='postgresql://relay:S3cr3t@db:5432/relay' \
  --dry-run=client -o yaml \
| kubeseal --format yaml > apps/relay/overlays/dev/relay-db-sealed.yaml
```

Le résultat est une ressource `SealedSecret` que l'on commite ; le contrôleur la transforme en `Secret` dans le cluster. Par défaut (portée *strict*), le chiffrement est lié au nom **et** au namespace : un SealedSecret copié dans un autre namespace ne se déchiffre pas, ce qui empêche un détournement.

Points d'attention : le contrôleur génère une nouvelle clé de scellement périodiquement (les anciennes restent pour déchiffrer), il faut **sauvegarder ses clés** sinon un cluster reconstruit ne lit plus rien, chaque cluster a ses propres clés (un secret par environnement à sceller), et l'éditer exige de repartir de la valeur en clair.

## External Secrets Operator : référencer un coffre

**External Secrets Operator** (ESO, projet CNCF) adopte l'approche inverse : Git ne contient **aucune valeur**, seulement une référence. Les valeurs vivent dans un gestionnaire de secrets (HashiCorp Vault, OpenBao, AWS Secrets Manager, GCP Secret Manager, Azure Key Vault, Scaleway, Infisical, Bitwarden, Doppler...).

```yaml
apiVersion: external-secrets.io/v1
kind: SecretStore
metadata:
  name: vault
  namespace: relay-prod
spec:
  provider:
    vault:
      server: https://vault.interne.exemple:8200
      path: secret
      version: v2
      auth:
        kubernetes:
          mountPath: kubernetes
          role: relay
---
apiVersion: external-secrets.io/v1
kind: ExternalSecret
metadata:
  name: relay-db
  namespace: relay-prod
spec:
  refreshInterval: 1h
  secretStoreRef:
    kind: SecretStore
    name: vault
  target:
    name: relay-db              # Secret Kubernetes créé par l'opérateur
  data:
    - secretKey: DATABASE_URL
      remoteRef:
        key: relay/prod
        property: database_url
```

La **rotation** devient simple : on change la valeur dans le coffre, ESO met à jour le Secret au prochain `refreshInterval`. L'audit (qui a lu quoi) est assuré par le coffre. En contrepartie, il faut opérer ou payer ce coffre, et le cluster en dépend pour démarrer. Un `ClusterSecretStore` partage une configuration de coffre entre namespaces.

> [!NOTE]
> Les ressources ESO sont passées en API `external-secrets.io/v1` dans les versions récentes ; d'anciens tutoriels utilisent encore `v1beta1`. Vérifie avec `kubectl api-resources --api-group=external-secrets.io`.

## Vault

**HashiCorp Vault** est le coffre de référence : secrets statiques versionnés, mais surtout **secrets dynamiques** (un identifiant PostgreSQL créé à la demande, valable une heure, révoqué automatiquement), chiffrement en tant que service (moteur Transit), PKI interne. Côté Kubernetes, trois intégrations :

- **External Secrets Operator** (ci-dessus), la plus neutre ;
- **Vault Agent Injector** : un sidecar injecté dans le pod écrit les secrets dans un volume partagé et les renouvelle ;
- **Vault Secrets Operator** et le **CSI provider** : synchronisation vers des Secrets ou montage direct en volume.

Depuis le passage de Vault sous licence BSL en 2023, **OpenBao**, son fork sous licence open source hébergé par la Linux Foundation, est une alternative compatible. Dans les deux cas, l'authentification du pod se fait par son ServiceAccount Kubernetes, jamais par un jeton stocké dans Git.

## Comparaison

| | SOPS + age | Sealed Secrets | External Secrets Operator | Vault (injecteur / CSI) |
|---|---|---|---|---|
| Valeur dans Git | Oui, chiffrée | Oui, chiffrée | Non, référence | Non |
| Composant à opérer | Aucun (Flux) ou plugin (Argo CD) | Contrôleur | Opérateur + coffre externe | Cluster Vault |
| Rotation | Re-chiffrer, commiter | Re-sceller, commiter | Dans le coffre, automatique | Dynamique, automatique |
| Diff lisible en revue | Oui (clés visibles) | Non (blob opaque) | Oui (références) | Sans objet |
| Multi-cluster | Plusieurs destinataires | Un scellement par cluster | Un store par cluster | Natif |
| Point faible | Gestion des clés privées | Sauvegarde de la clé du contrôleur | Dépendance au coffre | Complexité d'exploitation |
| Idéal pour | Petites équipes, Flux, homelab | Démarrage rapide, un cluster | Entreprises avec un coffre existant | Secrets dynamiques, forte conformité |

## Choisir

- Tu démarres, un ou deux clusters, Flux : **SOPS + age**.
- Tu démarres avec Argo CD et ne veux pas de plugin : **Sealed Secrets**, avec sauvegarde des clés dès le premier jour.
- Ton entreprise a déjà un coffre (cloud ou Vault) : **External Secrets Operator**, qui découple Kubernetes du fournisseur.
- Exigences fortes de rotation et d'audit, identifiants de base éphémères : **Vault ou OpenBao** avec secrets dynamiques.

Quelle que soit l'option : active la détection de secrets (gitleaks, secret scanning GitHub) sur le dépôt de configuration, limite qui peut lire les Secrets dans le cluster (RBAC), et active le chiffrement des Secrets au repos dans etcd sur les clusters que tu opères.

## À retenir

- Un Secret Kubernetes est encodé en base64, pas chiffré ; un secret commité en clair est compromis.
- SOPS chiffre les valeurs en gardant la structure lisible ; Flux le déchiffre nativement, Argo CD via plugin.
- Sealed Secrets chiffre pour la clé d'un contrôleur : simple, mais la sauvegarde de cette clé est vitale.
- External Secrets Operator ne met que des références dans Git et délègue valeurs, rotation et audit à un coffre.
- Vault et OpenBao apportent les secrets dynamiques, au prix d'une exploitation plus lourde.
