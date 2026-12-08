---
title: "ConfigMaps et Secrets : sortir la configuration des images"
description: "Créer ConfigMaps et Secrets, les injecter en variables ou en fichiers, les rendre immuables, comprendre pourquoi base64 n'est pas du chiffrement, chiffrer etcd au repos et recharger une configuration."
track: kubernetes
order: 10
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Créer ConfigMaps et Secrets depuis des littéraux, des fichiers et des manifestes"
  - "Choisir entre injection en variables d'environnement et montage en volume"
  - "Expliquer ce que protège réellement un Secret et activer le chiffrement au repos"
  - "Mettre en place un mécanisme de rechargement après changement de configuration"
prerequisites:
  - kubernetes/06-lab-deployer-relay
sources:
  - title: "Kubernetes : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/fondamentaux/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — ConfigMaps"
    url: "https://kubernetes.io/fr/docs/concepts/configuration/configmap/"
  - title: "Kubernetes Docs — Secrets"
    url: "https://kubernetes.io/docs/concepts/configuration/secret/"
  - title: "Kubernetes Docs — Encrypting Confidential Data at Rest"
    url: "https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/"
  - title: "Kubernetes Docs — Good practices for Kubernetes Secrets"
    url: "https://kubernetes.io/docs/concepts/security/secrets-good-practices/"
videos:
  - title: "Kubernetes ConfigMap et Secret (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+configmap+secret"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes ConfigMap and Secret explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+configmap+secret"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Tu modifies une ConfigMap injectée via envFrom. Que voient les pods déjà lancés ?"
    options: ["La nouvelle valeur sous une minute", "Toujours l'ancienne valeur : les variables sont fixées au démarrage du conteneur", "Une erreur", "La nouvelle valeur après un kubectl apply"]
    answer: 1
    explain: "Les variables d'environnement sont lues une fois au démarrage. Seuls les volumes (hors subPath) sont mis à jour à chaud par le kubelet ; pour les variables, il faut redémarrer les pods."
  - q: "Qui peut lire la valeur d'un Secret non chiffré au repos ?"
    options: ["Personne, il est chiffré en base64", "Quiconque a get sur les secrets du namespace, crée des pods dans ce namespace, ou accède à etcd ou à ses sauvegardes", "Seulement cluster-admin", "Seulement le pod qui le monte"]
    answer: 1
    explain: "base64 est un encodage réversible. Le vrai contrôle repose sur RBAC (get/list/watch secrets, création de pods qui montent le Secret) et sur le chiffrement d'etcd."
  - q: "Quel est l'intérêt de `immutable: true` sur une ConfigMap ?"
    options: ["Chiffrer son contenu", "Empêcher les modifications accidentelles et soulager l'API server, qui n'a plus besoin de la surveiller", "La rendre visible dans tous les namespaces", "Accélérer le démarrage des pods"]
    answer: 1
    explain: "Une ConfigMap ou un Secret immuable ne peut plus être modifié (il faut le recréer), et les kubelets cessent de le surveiller, ce qui réduit la charge sur de gros clusters."
---

## Le problème : une image par environnement, c'est non

Si l'URL de la base ou le niveau de log est écrit dans l'image, il te faut une image pour la dev, une pour la recette, une pour la prod. Et si un mot de passe est dans l'image, il est dans ton registre, dans tes caches et dans chaque `docker history`. Le principe des **12 facteurs** s'applique : **une seule image, configurée par l'environnement**. Kubernetes fournit deux objets pour ça : la **ConfigMap** pour la configuration ordinaire, le **Secret** pour les données sensibles.

## Créer une ConfigMap

```bash
# Depuis des littéraux
kubectl create configmap relay-config \
  --from-literal=LOG_LEVEL=info \
  --from-literal=APP_VERSION=1.1.0

# Depuis un fichier (la clé = nom du fichier) ou un fichier .env
kubectl create configmap relay-files --from-file=logging.yaml
kubectl create configmap relay-env --from-env-file=relay.env

# Toujours préférer générer un manifeste versionnable
kubectl create configmap relay-config --from-literal=LOG_LEVEL=info --dry-run=client -o yaml
```

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: relay-config
  namespace: relay
data:
  LOG_LEVEL: info
  PORT: "8080"                  # toujours des chaînes : guillemets obligatoires pour les nombres
  logging.yaml: |
    version: 1
    root:
      level: INFO
```

Une ConfigMap est limitée à 1 Mio. Au-delà, ce n'est plus de la configuration : utilise un volume ou un stockage objet.

## Créer un Secret

```bash
kubectl create secret generic relay-db \
  --from-literal=DATABASE_URL='postgresql://relay:S3cret@postgres:5432/relay'
kubectl create secret tls relay-tls --cert=tls.crt --key=tls.key
kubectl create secret docker-registry ghcr-pull \
  --docker-server=ghcr.io --docker-username=<pseudo> --docker-password="$GHCR_TOKEN"
```

Les types principaux : `Opaque` (générique), `kubernetes.io/tls`, `kubernetes.io/dockerconfigjson` (référencé dans `imagePullSecrets`), `kubernetes.io/service-account-token`, `kubernetes.io/basic-auth`.

Dans un manifeste, `data` attend du base64, `stringData` accepte du texte clair (converti par l'API) :

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: relay-db
  namespace: relay
type: Opaque
stringData:
  DATABASE_URL: "postgresql://relay:S3cret@postgres:5432/relay"
```

## base64 n'est pas du chiffrement

```bash
kubectl get secret relay-db -o jsonpath='{.data.DATABASE_URL}' | base64 -d
```

Une ligne suffit pour lire le mot de passe. L'encodage base64 sert uniquement à transporter des octets arbitraires dans du JSON. Ce qui distingue vraiment un Secret d'une ConfigMap :

- RBAC permet de donner `get` sur les ConfigMaps sans le donner sur les Secrets ;
- le kubelet monte les Secrets en **tmpfs** (mémoire), jamais sur le disque du nœud ;
- un Secret n'est envoyé qu'aux nœuds qui exécutent un pod qui l'utilise ;
- l'API server peut les **chiffrer au repos** dans etcd.

> [!CAUTION]
> Ne versionne jamais un manifeste de Secret en clair dans Git, même dans un dépôt privé. Utilise **SOPS** ou **Sealed Secrets** (fichier chiffré versionnable), ou l'**External Secrets Operator** qui synchronise depuis Vault, OpenBao ou un gestionnaire de secrets cloud. La piste GitOps y revient en détail.

> [!WARNING]
> Toute personne qui peut **créer un pod** dans un namespace peut lire tous les Secrets de ce namespace (il suffit de les monter). La permission `create pods` est donc aussi sensible que `get secrets`.

### Chiffrement au repos

Par défaut, etcd stocke les Secrets en clair. Sur un cluster kubeadm, on passe à l'API server un fichier de configuration :

```yaml
# /etc/kubernetes/enc/encryption-config.yaml
apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources:
      - secrets
    providers:
      - aescbc:
          keys:
            - name: key1
              secret: <32 octets aléatoires encodés en base64>   # head -c 32 /dev/urandom | base64
      - identity: {}          # permet de lire les données écrites avant le chiffrement
```

On ajoute `--encryption-provider-config=/etc/kubernetes/enc/encryption-config.yaml` au manifeste statique de l'API server (et le montage du dossier), puis on réécrit tous les Secrets existants pour qu'ils soient chiffrés :

```bash
kubectl get secrets -A -o json | kubectl replace -f -
```

En production, préfère le fournisseur **KMS v2**, qui délègue la clé maître à un service externe (Vault, KMS cloud) : la clé ne réside plus sur le disque du control plane. Les clusters managés proposent souvent cette option en un clic.

## Injecter dans un pod

### En variables d'environnement

```yaml
spec:
  containers:
    - name: relay
      image: ghcr.io/<pseudo>/relay:1.1.0
      envFrom:
        - configMapRef:
            name: relay-config          # toutes les clés deviennent des variables
      env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: relay-db
              key: DATABASE_URL
        - name: POD_NAME                # API downward : infos sur le pod lui-même
          valueFrom:
            fieldRef:
              fieldPath: metadata.name
```

Simple et compatible avec toutes les applications. Mais les valeurs sont **figées au démarrage**, visibles dans `/proc/<pid>/environ` et risquent de fuiter dans un dump de crash ou un log de debug.

### En fichiers

```yaml
spec:
  containers:
    - name: relay
      volumeMounts:
        - name: config
          mountPath: /etc/relay          # un fichier par clé
          readOnly: true
        - name: db
          mountPath: /var/run/secrets/relay
          readOnly: true
  volumes:
    - name: config
      configMap:
        name: relay-config
        items:                           # facultatif : ne monter que certaines clés
          - key: logging.yaml
            path: logging.yaml
    - name: db
      secret:
        secretName: relay-db
        defaultMode: 0400
```

Le kubelet **met à jour** les fichiers montés quand l'objet change (avec un délai d'environ une minute, lié à son cache). La mise à jour est atomique, via un lien symbolique `..data` qu'on bascule.

> [!WARNING]
> Un montage avec `subPath` n'est **jamais** mis à jour. Et un montage sur un dossier **remplace** tout son contenu : monter sur `/etc` effacerait les fichiers de l'image.

### Références facultatives et ordre de démarrage

Si une ConfigMap ou un Secret référencé n'existe pas, le pod reste en `CreateContainerConfigError`. Ajoute `optional: true` à la référence pour un paramètre réellement facultatif.

## Immutabilité

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: relay-config-v3
immutable: true
data:
  LOG_LEVEL: info
```

Une ConfigMap ou un Secret immuable ne peut plus être modifié, seulement supprimé et recréé. Les kubelets arrêtent de le surveiller, ce qui soulage l'API server sur les gros clusters. Combiné à un **suffixe de version dans le nom**, c'est le motif le plus robuste : chaque changement crée un nouvel objet, le template du Deployment change de référence, donc un rollout a lieu, avec rollback possible vers l'ancienne configuration. Kustomize le fait automatiquement avec `configMapGenerator`, qui ajoute un hachage du contenu au nom.

## Recharger après un changement

| Méthode | Principe |
|---|---|
| `kubectl rollout restart deployment/relay` | Manuel, simple, progressif |
| Hachage dans une annotation du template | Helm : `checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . \| sha256sum }}` |
| Nom suffixé par hachage | Kustomize `configMapGenerator` / `secretGenerator` |
| Contrôleur dédié | Reloader (Stakater) redémarre les Deployments annotés quand leurs ConfigMaps changent |
| Rechargement à chaud | L'application surveille ses fichiers montés (inotify) ou reçoit un SIGHUP |

Le hachage dans le template est la solution la plus courante : la moindre modification de la config change le template, donc provoque un rolling update normal.

## À retenir

- Une image unique, configurée par ConfigMaps et Secrets ; les valeurs sont toujours des chaînes.
- base64 n'est pas du chiffrement : protège les Secrets par RBAC (y compris `create pods`), chiffrement au repos (KMS v2) et jamais en clair dans Git.
- Variables : figées au démarrage. Volumes : mis à jour à chaud, sauf avec `subPath`.
- `immutable: true` plus un nom versionné rend les changements de config traçables et réversibles.
- Pour appliquer une nouvelle config, provoque un rollout : `rollout restart`, annotation de hachage ou générateur Kustomize.
