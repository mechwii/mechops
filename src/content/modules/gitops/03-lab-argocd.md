---
title: "Lab — Déployer relay avec Argo CD sur un cluster kind"
description: "Créer un cluster kind, installer Argo CD, déployer relay depuis ton dépôt relay-gitops, changer le nombre de réplicas par un commit et observer le self-heal corriger la dérive."
track: gitops
order: 3
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Installer Argo CD sur un cluster kind local et s'y connecter (UI et CLI)"
  - "Structurer un dépôt relay-gitops avec Kustomize"
  - "Déclarer une Application avec synchronisation automatique, prune et selfHeal"
  - "Modifier la production par un commit et constater la correction de la dérive"
prerequisites:
  - "gitops/02-argocd"
  - "cicd/06-lab-build-push-ghcr"
environment:
  name: "Ton poste avec Docker + kind (cluster Kubernetes local)"
  url: "https://kind.sigs.k8s.io/"
  note: "Gratuit. Compte 4 Go de RAM libres pour Docker. Garde le cluster : il resservira au lab de promotion."
tasks:
  - title: "Installer kind, kubectl et la CLI argocd, créer le cluster mechops"
  - title: "Installer Argo CD et se connecter à l'interface"
  - title: "Créer le dépôt public relay-gitops avec base Kustomize"
  - title: "Déclarer l'Application relay et la voir Synced + Healthy"
  - title: "Passer à 3 réplicas par un commit"
  - title: "Provoquer une dérive (scale, suppression) et observer le self-heal"
  - title: "Supprimer une ressource de Git et vérifier le prune"
quiz:
  - q: "Tu commites replicas: 3 mais Argo CD affiche encore 2 réplicas une minute après. Pourquoi ?"
    options: ["Le commit est invalide", "Argo CD interroge Git toutes les trois minutes environ ; sans webhook, il faut attendre ou forcer un refresh", "Il faut redémarrer Argo CD", "Le self-heal bloque les changements"]
    answer: 1
    explain: "Le polling par défaut est d'environ trois minutes. argocd app get relay --refresh ou le bouton Refresh force la lecture de Git."
  - q: "Après « kubectl delete svc relay -n relay », que fait Argo CD avec selfHeal: true ?"
    options: ["Rien", "Il recrée le Service en quelques secondes, puisqu'il est décrit dans Git", "Il supprime l'Application", "Il retire le Service de Git"]
    answer: 1
    explain: "La ressource manquante est une dérive : l'application passe OutOfSync (Missing) puis le self-heal la recrée."
  - q: "Pourquoi le dépôt relay-gitops doit-il être public dans ce lab ?"
    options: ["Argo CD ne sait pas lire les dépôts privés", "Pour éviter de configurer des identifiants de dépôt dans Argo CD ; un dépôt privé fonctionne avec un jeton ou une clé de déploiement", "Les dépôts privés n'ont pas de commits", "kind l'exige"]
    answer: 1
    explain: "Un dépôt privé se déclare avec argocd repo add (jeton en lecture seule ou clé SSH de déploiement). Public, il n'y a rien à configurer."
sources:
  - title: "Argo CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/argocd/parcours/"
    author: "Stéphane Robert"
  - title: "Argo CD — Getting started"
    url: "https://argo-cd.readthedocs.io/en/stable/getting_started/"
  - title: "kind — Quick start"
    url: "https://kind.sigs.k8s.io/docs/user/quick-start/"
  - title: "Kustomize — référence kubectl"
    url: "https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/"
videos:
  - title: "Argo CD kind installation (recherche)"
    url: "https://www.youtube.com/results?search_query=argocd+kind+installation+tutoriel"
    lang: fr
  - title: "Argo CD getting started (search)"
    url: "https://www.youtube.com/results?search_query=argo+cd+getting+started+kind+self+heal"
    lang: en
---

## Contexte

Tu as une image `ghcr.io/<ton-pseudo>/relay` publiée par ta CI. Tu vas maintenant la faire tourner **en GitOps** : un cluster Kubernetes local (kind), Argo CD installé dedans, et un dépôt `relay-gitops` qui décrit l'état désiré. À partir de là, plus aucun `kubectl apply` de ta part : tout passe par des commits.

Dans tout le lab, remplace `<ton-pseudo>` par ton pseudo GitHub **en minuscules**, et `TAG` par la dernière version publiée de ton image (`0.2.0` si tu as fait le lab release-please, sinon `0.1.0`).

## Étape 1 — Les outils et le cluster

```bash
# macOS
brew install kind kubectl argocd

# Linux (amd64)
curl -Lo kind https://kind.sigs.k8s.io/dl/latest/kind-linux-amd64
curl -LO "https://dl.k8s.io/release/$(curl -Ls https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
curl -Lo argocd https://github.com/argoproj/argo-cd/releases/latest/download/argocd-linux-amd64
sudo install -m 0755 kind kubectl argocd /usr/local/bin/ && rm kind kubectl argocd
```

Vérifie puis crée le cluster :

```bash
kind version && kubectl version --client && argocd version --client
kind create cluster --name mechops
kubectl cluster-info --context kind-mechops
kubectl get nodes        # un nœud mechops-control-plane en Ready
```

## Étape 2 — Installer Argo CD

```bash
kubectl create namespace argocd
kubectl apply -n argocd --server-side --force-conflicts \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl -n argocd wait --for=condition=Available deployment --all --timeout=300s
kubectl -n argocd get pods
```

`--server-side` évite une erreur de taille d'annotation sur certains CRD volumineux d'Argo CD. Tous les pods doivent être `Running`.

Expose l'interface sur ton poste, **dans un second terminal** que tu laisses ouvert :

```bash
kubectl -n argocd port-forward svc/argocd-server 8443:443
```

Récupère le mot de passe initial et connecte la CLI :

```bash
argocd admin initial-password -n argocd
argocd login localhost:8443 --username admin --insecure
```

Ouvre <https://localhost:8443> (accepte le certificat auto-signé), connecte-toi en `admin`. L'interface est vide : aucune application.

> [!NOTE]
> `--insecure` et le certificat auto-signé sont acceptables sur un cluster local jetable. Sur un vrai cluster, Argo CD est exposé derrière un Ingress avec un certificat valide et un SSO.

## Étape 3 — Le dépôt relay-gitops

Crée la structure du dépôt de configuration :

```bash
mkdir -p ~/code/relay-gitops/apps/relay/base && cd ~/code/relay-gitops
git init -b main
```

`apps/relay/base/deployment.yaml` :

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  labels:
    app.kubernetes.io/name: relay
spec:
  replicas: 2
  selector:
    matchLabels:
      app.kubernetes.io/name: relay
  template:
    metadata:
      labels:
        app.kubernetes.io/name: relay
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: relay
          image: ghcr.io/<ton-pseudo>/relay
          ports:
            - name: http
              containerPort: 8080
          env:
            - name: LOG_LEVEL
              value: INFO
          readinessProbe:
            httpGet: { path: /readyz, port: http }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /healthz, port: http }
            periodSeconds: 10
          resources:
            requests: { cpu: 50m, memory: 64Mi }
            limits: { memory: 128Mi }
```

`apps/relay/base/service.yaml` :

```yaml
apiVersion: v1
kind: Service
metadata:
  name: relay
spec:
  selector:
    app.kubernetes.io/name: relay
  ports:
    - name: http
      port: 80
      targetPort: http
```

`apps/relay/base/kustomization.yaml` (c'est ici, et seulement ici, que vit le tag d'image) :

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
images:
  - name: ghcr.io/<ton-pseudo>/relay
    newTag: "TAG"
```

Vérifie le rendu en local avant de commiter, comme le fera Argo CD :

```bash
kubectl kustomize apps/relay/base | grep image:
# attendu : image: ghcr.io/<ton-pseudo>/relay:TAG
```

Crée le dépôt **public** `relay-gitops` sur GitHub et pousse :

```bash
git add . && git commit -m "feat: add relay base manifests"
gh repo create relay-gitops --public --source=. --push
```

> [!IMPORTANT]
> Le paquet GHCR `relay` doit être **public** (lab GHCR, étape 6), sinon le cluster ne peut pas tirer l'image. Vérifie : `docker logout ghcr.io; docker pull ghcr.io/<ton-pseudo>/relay:TAG`.

## Étape 4 — L'Application relay

Les Applications sont elles-mêmes du code. Crée `argocd/relay.yaml` dans `relay-gitops` :

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: relay
  namespace: argocd
  finalizers:
    - resources-finalizer.argocd.argoproj.io
spec:
  project: default
  source:
    repoURL: https://github.com/<ton-pseudo>/relay-gitops.git
    targetRevision: main
    path: apps/relay/base
  destination:
    server: https://kubernetes.default.svc
    namespace: relay
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true
```

Commite-la, puis applique-la **une seule fois** à la main (c'est l'amorçage ; le lab multi-environnements montre comment s'en passer avec une application racine) :

```bash
git add argocd/ && git commit -m "feat: declare relay Argo CD application" && git push
kubectl apply -f argocd/relay.yaml
argocd app wait relay --sync --health --timeout 180
argocd app get relay
```

Dans l'interface, clique sur `relay` : l'arbre montre Deployment, ReplicaSet, deux Pods et le Service, tous verts. Teste l'application :

```bash
kubectl -n relay port-forward svc/relay 8080:80 &
curl -s localhost:8080/ ; echo
kill %1
```

## Étape 5 — Changer la production par un commit

Passe à 3 réplicas dans `apps/relay/base/deployment.yaml` (`replicas: 3`), puis :

```bash
git commit -am "feat: scale relay to 3 replicas"
git push
argocd app get relay --refresh      # force la lecture de Git sans attendre le polling
kubectl -n relay get pods -w        # un troisième pod apparaît ; Ctrl+C pour sortir
```

Sans `--refresh`, Argo CD aurait détecté le commit au prochain cycle de polling (environ trois minutes). Regarde `argocd app history relay` : chaque révision Git déployée y figure.

## Étape 6 — La dérive et le self-heal

Joue le collègue pressé qui modifie le cluster à la main :

```bash
kubectl -n relay scale deployment relay --replicas=6
kubectl -n relay get deployment relay -w
```

En quelques secondes, le Deployment repasse à 3 : Argo CD a détecté l'écart avec Git et l'a corrigé. Dans l'interface, l'historique des événements de l'application montre la resynchronisation.

Plus brutal :

```bash
kubectl -n relay delete service relay
sleep 10
kubectl -n relay get service relay    # il est revenu
```

Et un changement d'image à la main :

```bash
kubectl -n relay set image deployment/relay relay=nginx:alpine
sleep 10
kubectl -n relay get deployment relay -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
# de nouveau ghcr.io/<ton-pseudo>/relay:TAG
```

## Étape 7 — Le prune

Ajoute une ressource, puis retire-la de Git. Crée `apps/relay/base/configmap.yaml` :

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: relay-extra
data:
  note: "ressource temporaire pour tester le prune"
```

Ajoute `- configmap.yaml` sous `resources:` dans le `kustomization.yaml`, commite, pousse, rafraîchis : la ConfigMap apparaît (`kubectl -n relay get cm relay-extra`). Retire ensuite la ligne et le fichier :

```bash
git rm apps/relay/base/configmap.yaml
sed -i.bak '/configmap.yaml/d' apps/relay/base/kustomization.yaml && rm apps/relay/base/kustomization.yaml.bak
git commit -am "chore: remove temporary configmap" && git push
argocd app get relay --refresh
kubectl -n relay get cm relay-extra    # NotFound : prune l'a supprimée
```

## Vérification

```bash
argocd app get relay -o json | jq -r '.status.sync.status + " / " + .status.health.status'
# attendu : Synced / Healthy

kubectl -n relay get deployment relay -o jsonpath='{.status.readyReplicas}{"\n"}'
# attendu : 3

argocd app history relay
# au moins 3 révisions : manifestes initiaux, passage à 3 réplicas, suppression de la ConfigMap

git -C ~/code/relay-gitops log --oneline
```

<details>
<summary>Dépannage : pods en ImagePullBackOff</summary>

1. `kubectl -n relay describe pod -l app.kubernetes.io/name=relay` : lis la section *Events*.
2. « unauthorized » ou « not found » : le paquet GHCR est privé, le nom n'est pas en minuscules, ou le tag n'existe pas.
3. « no match for platform in manifest » : ton poste est un Mac Apple Silicon (arm64) et l'image n'est construite que pour amd64. Deux solutions : construire l'image en multi-architecture dans la CI (`platforms: linux/amd64,linux/arm64`), ou la construire en local et la charger dans kind :

```bash
cd ~/code/relay
docker build -t ghcr.io/<ton-pseudo>/relay:TAG .
kind load docker-image ghcr.io/<ton-pseudo>/relay:TAG --name mechops
kubectl -n relay delete pod -l app.kubernetes.io/name=relay
```

Le tag n'étant pas `latest`, la politique de pull par défaut est `IfNotPresent` et le nœud utilise l'image chargée.

</details>

<details>
<summary>Dépannage : l'application reste OutOfSync ou en erreur « ComparisonError »</summary>

- `argocd app get relay` affiche le message exact. Une erreur de rendu Kustomize se reproduit en local avec `kubectl kustomize apps/relay/base`.
- `repository not found` : vérifie l'URL et que le dépôt est bien public.
- Le chemin `path` est relatif à la racine du dépôt, sans `/` initial.

</details>

<details>
<summary>Solution : arborescence finale de relay-gitops</summary>

```text
relay-gitops/
├── apps/relay/base/
│   ├── deployment.yaml      (replicas: 3)
│   ├── kustomization.yaml   (resources + images newTag)
│   └── service.yaml
└── argocd/
    └── relay.yaml           (Application, automated prune + selfHeal)
```

</details>

## Pour aller plus loin

- Ajoute un HorizontalPodAutoscaler et un `ignoreDifferences` sur `/spec/replicas` pour qu'Argo CD et le HPA cohabitent.
- Suspends l'auto-sync (`argocd app set relay --sync-policy none`), modifie le cluster à la main, observe `argocd app diff relay`, puis réactive.
- Garde le cluster `mechops` : le lab de promotion le réutilise. Pour tout supprimer : `kind delete cluster --name mechops`.
