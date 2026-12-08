---
title: "Lab — Monter un cluster Kubernetes local avec kind"
description: "Installer kubectl et kind, créer un cluster multi-nœud prêt pour l'Ingress (ports 80/443), jongler entre contextes kubeconfig, tester l'alternative k3d et piloter le tout avec k9s."
track: kubernetes
order: 2
kind: lab
level: fondamental
duration: 60
objectives:
  - "Installer kubectl, kind et k9s sur son poste"
  - "Créer un cluster kind de 3 nœuds à partir d'un fichier de configuration versionné"
  - "Exposer les ports 80 et 443 du poste vers le cluster pour les futurs labs Ingress"
  - "Lister, changer et nettoyer des contextes kubeconfig"
  - "Créer un cluster équivalent avec k3d et comparer"
prerequisites:
  - kubernetes/01-architecture
environment:
  name: "Ton poste avec Docker (Docker Desktop, Docker Engine sous Linux ou WSL2)"
  url: "https://killercoda.com/playgrounds/scenario/kubernetes"
  note: "Gratuit. Prévois 4 Go de RAM libres pour 3 nœuds. Sans Docker local, le playground Killercoda fournit un cluster kubeadm à 2 nœuds pendant 1 h : fais les étapes 1, 4 et 6 dessus."
tasks:
  - title: "Installer kubectl et vérifier la version cliente"
  - title: "Installer kind et créer le fichier `kind-mechops.yaml`"
    detail: "1 control plane étiqueté ingress-ready=true avec les ports 80/443 mappés, 2 workers."
  - title: "Créer le cluster `mechops` et vérifier 3 nœuds Ready"
  - title: "Manipuler les contextes : get-contexts, use-context, namespace par défaut"
  - title: "Installer k9s et naviguer dans les pods de kube-system"
  - title: "Créer un cluster k3d équivalent, comparer, puis le supprimer"
  - title: "Versionner la config du cluster dans `devops-journey/kubernetes/`"
quiz:
  - q: "Dans kind, que représente un « nœud » ?"
    options: ["Une machine virtuelle VirtualBox", "Un conteneur Docker qui fait tourner kubelet et containerd", "Un processus kubelet sur ton poste", "Un pod dans un autre cluster"]
    answer: 1
    explain: "kind = Kubernetes IN Docker. Chaque nœud est un conteneur Docker basé sur l'image kindest/node, qui embarque systemd, containerd et kubelet. Les pods tournent dans ces conteneurs."
  - q: "Pourquoi mapper les ports 80 et 443 uniquement sur le nœud control-plane ?"
    options: ["Parce que les workers ne peuvent pas recevoir de trafic", "Parce que le contrôleur Ingress sera épinglé sur ce nœud via le label ingress-ready=true et utilisera des hostPorts", "Parce que kind l'impose", "Pour la haute disponibilité"]
    answer: 1
    explain: "extraPortMappings relie un port de ton poste à un port du conteneur-nœud. On place le contrôleur Ingress sur ce nœud précis (nodeSelector sur le label) pour que le trafic arrive au bon endroit."
  - q: "Quelle commande change le namespace par défaut du contexte courant ?"
    options: ["kubectl namespace set dev", "kubectl config use-context dev", "kubectl config set-context --current --namespace=dev", "kubectl set namespace dev"]
    answer: 2
    explain: "Le namespace par défaut est un attribut du contexte. set-context --current le modifie dans le kubeconfig sans toucher au cluster."
sources:
  - title: "Kubernetes : le parcours"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/parcours/"
    author: "Stéphane Robert"
  - title: "kind — Quick Start et configuration"
    url: "https://kind.sigs.k8s.io/docs/user/quick-start/"
  - title: "k3d — documentation"
    url: "https://k3d.io/"
  - title: "Kubernetes Docs — Installer kubectl"
    url: "https://kubernetes.io/docs/tasks/tools/"
  - title: "Kubernetes Docs — Organiser l'accès avec kubeconfig"
    url: "https://kubernetes.io/fr/docs/concepts/configuration/organize-cluster-access-kubeconfig/"
videos:
  - title: "kind : Kubernetes dans Docker (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kind+kubernetes"
    channel: "Xavki"
    lang: fr
  - title: "k9s tutorial (search)"
    url: "https://www.youtube.com/results?search_query=k9s+kubernetes+tutorial"
    lang: en
---

## Contexte

Tous les labs Kubernetes de MechOps tournent sur **un cluster local gratuit**. On utilise **kind** (*Kubernetes IN Docker*) : chaque nœud est un conteneur Docker, le cluster démarre en une minute et se détruit sans laisser de trace. C'est l'outil utilisé par les mainteneurs de Kubernetes pour leurs propres tests.

Tu vas créer un cluster `mechops` de trois nœuds, déjà câblé pour recevoir du trafic HTTP sur `localhost:80` et `localhost:443`. Les labs 06, 09, 13, 19 et 20 le réutilisent.

> [!NOTE]
> Prérequis : Docker fonctionnel (`docker run --rm hello-world` doit marcher). Sous Windows, tout se fait dans WSL2 avec Docker Desktop intégré à WSL.

## Étape 1 — Installer kubectl

`kubectl` est le client en ligne de commande de l'API Kubernetes.

```bash
# macOS
brew install kubectl

# Linux / WSL2 (amd64 ; remplace amd64 par arm64 si besoin)
curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl
rm kubectl

kubectl version --client
```

Active l'autocomplétion et un alias court, tu vas taper `kubectl` des milliers de fois :

```bash
# bash (ajoute ces lignes à ~/.bashrc)
source <(kubectl completion bash)
alias k=kubectl
complete -o default -F __start_kubectl k

# zsh (ajoute ces lignes à ~/.zshrc)
source <(kubectl completion zsh)
alias k=kubectl
```

> [!TIP]
> L'alias `k` et l'autocomplétion sont autorisés et préconfigurés à l'examen CKA. Prends l'habitude dès maintenant.

## Étape 2 — Installer kind et écrire la configuration

```bash
# macOS
brew install kind

# Linux / WSL2 (amd64)
curl -Lo ./kind https://github.com/kubernetes-sigs/kind/releases/latest/download/kind-linux-amd64
chmod +x ./kind && sudo mv ./kind /usr/local/bin/kind

kind version
```

Crée ton dossier de travail et le fichier de configuration du cluster :

```bash
mkdir -p ~/code/devops-journey/kubernetes && cd ~/code/devops-journey/kubernetes
```

```yaml
# kind-mechops.yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
name: mechops
nodes:
  - role: control-plane
    # Le contrôleur Ingress sera épinglé sur ce nœud grâce à ce label
    labels:
      ingress-ready: "true"
    # Port du poste (hostPort) -> port du conteneur-nœud (containerPort)
    extraPortMappings:
      - containerPort: 80
        hostPort: 80
        protocol: TCP
      - containerPort: 443
        hostPort: 443
        protocol: TCP
  - role: worker
  - role: worker
```

> [!WARNING]
> Si un service occupe déjà le port 80 ou 443 de ton poste (Apache, un autre cluster, Skype sous Windows), la création échoue avec `address already in use`. Remplace alors `hostPort: 80` par `8080` et `443` par `8443`, et adapte les URLs des labs suivants.

## Étape 3 — Créer le cluster

```bash
kind create cluster --config kind-mechops.yaml
```

kind tire l'image `kindest/node`, démarre trois conteneurs, lance `kubeadm init` sur le premier et `kubeadm join` sur les deux autres, installe un CNI (kindnet) et un provisionneur de stockage (local-path). Il ajoute enfin un contexte `kind-mechops` à ton `~/.kube/config`.

```bash
kubectl cluster-info --context kind-mechops
kubectl get nodes -o wide
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Tu dois voir `mechops-control-plane`, `mechops-worker` et `mechops-worker2`, tous `Ready`, et le conteneur control-plane qui publie `0.0.0.0:80->80/tcp` et `0.0.0.0:443->443/tcp`.

Explore ce que kind a installé :

```bash
kubectl get pods -n kube-system -o wide
kubectl get storageclass
kubectl get nodes --show-labels | grep ingress-ready
kubectl describe node mechops-control-plane | grep -A3 Taints
```

Remarque que le control plane porte la taint `node-role.kubernetes.io/control-plane:NoSchedule` : tes pods iront sur les workers, sauf ceux qui tolèrent explicitement cette taint (comme le futur contrôleur Ingress).

Pour regarder « dans » un nœud, comme sur un vrai serveur :

```bash
docker exec -it mechops-worker bash
crictl ps            # conteneurs vus par containerd
systemctl status kubelet --no-pager
exit
```

## Étape 4 — Comprendre et manipuler kubeconfig

Le fichier `~/.kube/config` contient trois listes : des **clusters** (URL + CA), des **users** (certificats ou jetons) et des **contexts** qui associent un cluster, un user et un namespace par défaut.

```bash
kubectl config get-contexts
kubectl config current-context
kubectl config view --minify          # seulement le contexte courant, secrets masqués
```

Crée un namespace de travail et fais-en ton namespace par défaut :

```bash
kubectl create namespace lab
kubectl config set-context --current --namespace=lab
kubectl config get-contexts           # la colonne NAMESPACE affiche lab
kubectl run hello --image=nginx:alpine --restart=Never
kubectl get pods                      # le pod est dans lab sans préciser -n
kubectl delete pod hello
kubectl config set-context --current --namespace=default
```

> [!TIP]
> Avec plusieurs clusters, installe `kubectx` et `kubens` (`brew install kubectx`) : `kubectx kind-mechops` et `kubens lab` remplacent les commandes longues. À l'examen CKA, chaque question commence par une commande `kubectl config use-context` à copier : ne l'oublie jamais.

## Étape 5 — k9s, l'interface terminal

```bash
# macOS ou Linux avec Homebrew
brew install k9s
# Linux sans Homebrew : télécharge l'archive k9s_Linux_amd64.tar.gz depuis
# https://github.com/derailed/k9s/releases/latest, puis :
# tar xzf k9s_Linux_amd64.tar.gz k9s && sudo mv k9s /usr/local/bin/

k9s
```

Raccourcis essentiels dans k9s :

| Touche | Action |
|---|---|
| `:pods` / `:deploy` / `:svc` | Changer de type de ressource |
| `0` | Tous les namespaces |
| `/texte` | Filtrer |
| `d` | describe |
| `l` | logs |
| `s` | shell dans le conteneur |
| `y` | voir le YAML |
| `Ctrl-d` | supprimer (avec confirmation) |
| `:q` | quitter |

Ouvre `:pods`, tape `0`, filtre sur `/kube-system`, et affiche les logs du pod `kube-scheduler-mechops-control-plane`.

## Étape 6 — L'alternative k3d

k3d fait tourner **k3s** (distribution légère de Rancher) dans Docker. Il embarque Traefik comme contrôleur Ingress et un load balancer intégré.

```bash
# macOS
brew install k3d
# Linux / WSL2
curl -s https://raw.githubusercontent.com/k3d-io/k3d/main/install.sh | bash

# Ports 8081/8444 pour ne pas entrer en conflit avec le cluster kind
k3d cluster create mechops-k3d --agents 2 \
  -p "8081:80@loadbalancer" -p "8444:443@loadbalancer"

kubectl config get-contexts           # nouveau contexte k3d-mechops-k3d, devenu courant
kubectl get nodes
kubectl get pods -n kube-system       # traefik, coredns, local-path-provisioner, metrics-server
```

| | kind | k3d |
|---|---|---|
| Distribution | Kubernetes amont (kubeadm) | k3s (binaire unique, allégé) |
| Ingress fourni | Non | Traefik |
| metrics-server fourni | Non | Oui |
| Datastore | etcd | SQLite par défaut (etcd possible) |
| Proche de l'examen CKA | Oui | Moins |

Supprime-le et reviens sur kind :

```bash
k3d cluster delete mechops-k3d
kubectl config use-context kind-mechops
```

## Étape 7 — Versionner

```bash
cd ~/code/devops-journey
cat > kubernetes/README.md <<'EOF'
# Cluster local MechOps
kind create cluster --config kubernetes/kind-mechops.yaml
kind delete cluster --name mechops
EOF
git add kubernetes/
git commit -m "feat(k8s): kind cluster config for MechOps labs"
git push
```

## Vérification

```bash
kubectl config current-context                    # kind-mechops
kubectl get nodes                                 # 3 nœuds Ready
kubectl get nodes -l ingress-ready=true -o name   # node/mechops-control-plane
docker port mechops-control-plane                 # 80/tcp et 443/tcp publiés
kubectl get --raw='/readyz?verbose' | tail -1     # readyz check passed
```

<details>
<summary>Dépannage : nœuds NotReady ou création très lente</summary>

1. Les nœuds restent `NotReady` le temps que kindnet démarre : attends 30 à 60 secondes, ou utilise `kind create cluster --config kind-mechops.yaml --wait 2m`.
2. Vérifie la mémoire allouée à Docker Desktop (Settings → Resources) : 4 Go minimum pour 3 nœuds.
3. Sous Linux, une erreur `too many open files` vient des limites inotify : `sudo sysctl fs.inotify.max_user_watches=524288 fs.inotify.max_user_instances=512`.
4. Consulte les logs d'un nœud : `kind export logs ./kind-logs --name mechops`.

</details>

<details>
<summary>Dépannage : kubectl répond « connection refused » ou utilise le mauvais cluster</summary>

1. `kubectl config current-context` : es-tu sur `kind-mechops` ?
2. Après un redémarrage du poste, les conteneurs kind peuvent être arrêtés : `docker start mechops-control-plane mechops-worker mechops-worker2`.
3. Si le kubeconfig a été écrasé : `kind export kubeconfig --name mechops`.

</details>

<details>
<summary>Solution : nettoyer et recréer</summary>

```bash
kind get clusters
kind delete cluster --name mechops
kind create cluster --config ~/code/devops-journey/kubernetes/kind-mechops.yaml
```

Recréer un cluster kind prend moins d'une minute. N'hésite pas à repartir de zéro quand tu as trop expérimenté.

</details>

## Pour aller plus loin

- Ajoute un deuxième control plane dans le fichier kind (`role: control-plane` deux fois) et observe le conteneur `mechops-external-load-balancer` que kind crée devant les API servers.
- Fixe la version de Kubernetes avec `image: kindest/node:vX.Y.Z` (liste des images dans les notes de version de kind) pour coller à la version de l'examen CKA.
- Fais une installation kubeadm à la main sur deux VM Multipass en suivant le guide kubeadm de Stéphane Robert : c'est la meilleure préparation au CKA.
