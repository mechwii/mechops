---
title: "Architecture de Kubernetes : control plane, nœuds et réconciliation"
description: "Pourquoi un orchestrateur, ce que font l'API server, etcd, le scheduler, le controller-manager, le kubelet et kube-proxy, et comment la boucle de réconciliation fait converger le cluster."
track: kubernetes
order: 1
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Expliquer quels problèmes un orchestrateur résout par rapport à Docker seul"
  - "Décrire le rôle de chaque composant du control plane et des nœuds"
  - "Retracer le chemin d'un `kubectl apply` jusqu'au conteneur qui démarre"
  - "Situer les interfaces CRI, CNI et CSI et ce qu'elles rendent interchangeable"
sources:
  - title: "Kubernetes : le parcours"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/parcours/"
    author: "Stéphane Robert"
  - title: "Kubernetes : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/fondamentaux/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Composants de Kubernetes"
    url: "https://kubernetes.io/fr/docs/concepts/overview/components/"
  - title: "Kubernetes Docs — Cluster Architecture"
    url: "https://kubernetes.io/docs/concepts/architecture/"
  - title: "Kubernetes the Hard Way"
    url: "https://github.com/kelseyhightower/kubernetes-the-hard-way"
videos:
  - title: "Architecture Kubernetes expliquée (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+architecture"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes Architecture explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+kubernetes+architecture+explained"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Quel composant est le SEUL à lire et écrire directement dans etcd ?"
    options: ["Le scheduler", "Le kubelet", "L'API server", "Le controller-manager"]
    answer: 2
    explain: "Tous les composants passent par l'API server, qui valide, applique l'admission et persiste dans etcd. Le scheduler, les contrôleurs et les kubelets sont des clients de l'API."
  - q: "Le scheduler a choisi un nœud pour un pod. Qui démarre réellement les conteneurs ?"
    options: ["Le scheduler, via SSH", "Le kubelet du nœud, via le runtime CRI", "kube-proxy", "etcd"]
    answer: 1
    explain: "Le scheduler se contente d'écrire spec.nodeName dans l'objet Pod. Le kubelet du nœud concerné voit ce pod via un watch et demande au runtime (containerd, CRI-O) de créer les conteneurs."
  - q: "Tu supprimes à la main un pod géré par un Deployment de 3 réplicas. Que se passe-t-il ?"
    options: ["Le Deployment passe à 2 réplicas", "Rien, il faut relancer kubectl apply", "Le contrôleur ReplicaSet constate l'écart et recrée un pod", "Le kubelet redémarre le même pod"]
    answer: 2
    explain: "C'est la réconciliation : l'état désiré reste 3 réplicas, le contrôleur ReplicaSet observe 2 pods et en crée un nouveau, avec un nouveau nom et une nouvelle IP."
  - q: "Pourquoi un cluster etcd de production compte-t-il 3 ou 5 membres, et pas 4 ?"
    options: ["Parce que 4 n'est pas supporté", "Le quorum Raft exige une majorité : 4 membres tolèrent une seule panne, comme 3", "Pour des raisons de licence", "Pour équilibrer le CPU"]
    answer: 1
    explain: "Raft exige une majorité (n/2 + 1). Avec 3 membres on tolère 1 panne, avec 4 toujours 1 seule, avec 5 on en tolère 2. Un nombre pair ajoute du coût sans ajouter de tolérance."
---

## Le problème : Docker sur une machine, ça ne tient pas

Avec Docker et Compose, tu sais lancer `relay` et sa base sur **un** serveur. Passe à dix serveurs et cinquante services, et les questions s'empilent :

- Sur quelle machine placer ce conteneur, sachant qu'il lui faut 512 Mo de RAM ?
- Qui le relance quand le serveur meurt à 3 h du matin ?
- Comment déployer la version 2 sans couper le service, puis revenir en arrière ?
- Comment les conteneurs se trouvent-ils entre eux alors que leurs IP changent à chaque redémarrage ?
- Comment donner un secret à un conteneur sans l'écrire dans l'image ?

Un **orchestrateur** répond à tout ça. Tu ne lui dis plus *quoi faire* (« lance ce conteneur sur srv-03 ») mais *ce que tu veux obtenir* (« je veux 3 copies de relay v1.2, exposées sur le port 8080, avec 256 Mo chacune »). Kubernetes, issu de Borg chez Google et donné à la CNCF en 2015, est devenu le standard de fait.

> [!NOTE]
> Kubernetes n'exécute pas les conteneurs lui-même. Il décide **où** et **quand** ils tournent, puis délègue l'exécution à un runtime (containerd, CRI-O) sur chaque nœud.

## Vue d'ensemble

Un cluster se divise en deux : le **control plane**, le cerveau, et les **nœuds** (workers), les bras.

```text
                ┌──────────────────── CONTROL PLANE ───────────────────┐
 kubectl ──────▶│  kube-apiserver ◀──────▶ etcd (état du cluster)       │
   (HTTPS)      │      ▲    ▲    ▲                                      │
                │      │    │    └── kube-controller-manager (boucles)   │
                │      │    └─────── kube-scheduler (placement)         │
                │      │             cloud-controller-manager (option)  │
                └──────┼───────────────────────────────────────────────┘
                       │ watch / update (HTTPS)
        ┌──────────────┴───────────────┐
  ┌─────▼──────── NŒUD 1 ─────┐  ┌──────▼──────── NŒUD 2 ─────┐
  │ kubelet ──CRI──▶ containerd│  │ kubelet ──CRI──▶ containerd│
  │ kube-proxy (iptables/ipvs) │  │ kube-proxy                 │
  │ plugin CNI (réseau pods)   │  │ plugin CNI                 │
  │ [pod] [pod] [pod]          │  │ [pod] [pod]                │
  └────────────────────────────┘  └────────────────────────────┘
```

## Le control plane, composant par composant

### kube-apiserver : la porte unique

C'est une API REST sur HTTPS (port 6443 par défaut). **Tout** passe par elle : `kubectl`, les contrôleurs, les kubelets, tes pipelines CI. Pour chaque requête, elle enchaîne :

1. **Authentification** : qui es-tu ? (certificat client, jeton de ServiceAccount, OIDC)
2. **Autorisation** : as-tu le droit ? (RBAC, vu plus loin)
3. **Admission** : faut-il modifier ou refuser l'objet ? (valeurs par défaut, quotas, Pod Security, webhooks Kyverno)
4. **Validation** puis **persistance** dans etcd.

Elle est sans état : on en fait tourner plusieurs derrière un load balancer pour la haute disponibilité.

### etcd : la mémoire du cluster

Une base clé-valeur distribuée et fortement cohérente (algorithme de consensus **Raft**). Chaque objet Kubernetes y est stocké sous une clé du type `/registry/pods/default/relay-7c9f...`. Seul l'API server lui parle.

> [!CAUTION]
> Perdre etcd sans sauvegarde, c'est perdre la définition de tout le cluster. En production : 3 ou 5 membres, des disques rapides (etcd est très sensible à la latence d'écriture) et des `etcdctl snapshot save` réguliers. C'est un classique de l'examen CKA.

### kube-scheduler : le placement

Il surveille les pods qui n'ont pas encore de `spec.nodeName`. Pour chacun :

- **filtrage** : élimine les nœuds incompatibles (ressources insuffisantes, taints non tolérées, `nodeSelector`, affinités) ;
- **scoring** : note les nœuds restants (répartition, affinités préférées, images déjà présentes) ;
- **binding** : écrit le nom du nœud gagnant dans le pod.

Il ne démarre rien. Si aucun nœud ne passe le filtrage, le pod reste `Pending` avec un événement `FailedScheduling` qui explique pourquoi.

### kube-controller-manager : les boucles de contrôle

Un seul binaire qui embarque des dizaines de **contrôleurs** : Deployment, ReplicaSet, Node, Job, EndpointSlice, ServiceAccount, Namespace… Chacun suit le même schéma :

```text
loop:
  désiré  = lire la spec des objets que je gère (via l'API)
  observé = lire l'état réel (via l'API)
  si désiré != observé : agir pour réduire l'écart (créer, supprimer, mettre à jour)
```

Le **cloud-controller-manager** est la même idée pour les intégrations fournisseur : créer un load balancer chez le cloud quand tu déclares un Service `LoadBalancer`, gérer les routes, détecter la suppression d'une VM.

## Les nœuds

### kubelet : l'agent du nœud

Il tourne sur chaque nœud (y compris ceux du control plane dans la plupart des installations). Il :

- s'enregistre auprès de l'API server et publie la capacité du nœud (CPU, mémoire, pods max) ;
- regarde les pods affectés à son nœud et demande au runtime de les créer ;
- exécute les **probes** (liveness, readiness, startup) et remonte le statut ;
- monte les volumes, injecte les Secrets et ConfigMaps ;
- expulse des pods quand le nœud manque de mémoire ou de disque (*eviction*).

Le kubelet est un service systemd, pas un pod. Sur un nœud kubeadm, les composants du control plane sont des **static pods** que le kubelet lit dans `/etc/kubernetes/manifests/`.

### kube-proxy : les Services

Il traduit chaque Service (une IP virtuelle stable) en règles réseau sur le nœud : **iptables** (par défaut), **IPVS** ou **nftables** (mode plus récent). Quand tu contactes `10.96.12.34:80`, ces règles réécrivent la destination vers l'IP d'un des pods. Certains CNI comme Cilium remplacent complètement kube-proxy par de l'eBPF.

### Le runtime de conteneurs

containerd ou CRI-O. Docker Engine n'est plus supporté directement depuis Kubernetes 1.24 (suppression de *dockershim*), mais les **images** construites avec Docker restent parfaitement compatibles : c'est le format OCI.

## Le chemin d'un `kubectl apply`

Suis ce qui se passe quand tu appliques un Deployment de 3 réplicas :

1. `kubectl` envoie l'objet Deployment à l'API server, qui l'authentifie, l'autorise, le valide et l'écrit dans etcd.
2. Le **contrôleur Deployment** (qui *watch* les Deployments) voit le nouvel objet et crée un **ReplicaSet**.
3. Le **contrôleur ReplicaSet** voit le ReplicaSet qui veut 3 pods et en trouve 0 : il crée 3 objets Pod, sans nœud.
4. Le **scheduler** voit 3 pods sans `nodeName`, choisit un nœud pour chacun et l'écrit.
5. Le **kubelet** de chaque nœud choisi voit le pod qui lui est destiné, appelle le CNI pour lui donner une IP, puis le runtime pour tirer l'image et démarrer les conteneurs.
6. Le kubelet remonte le statut `Running` puis `Ready` ; le **contrôleur EndpointSlice** ajoute l'IP du pod derrière le Service correspondant.

Aucun composant n'appelle directement un autre : ils communiquent tous **par l'état stocké dans l'API**. C'est ce qui rend le système robuste. Si le scheduler redémarre au milieu, il reprend simplement les pods encore sans nœud.

```bash
# Observer cette chorégraphie en direct
kubectl get events --sort-by=.metadata.creationTimestamp -w
```

## Déclaratif et réconciliation

Le modèle mental central de Kubernetes tient en une phrase : **tu décris l'état désiré (`spec`), le cluster rapporte l'état observé (`status`), et des contrôleurs travaillent sans fin à faire converger l'un vers l'autre.**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
spec:            # ce que TU veux
  replicas: 3
  # ...
status:          # ce que le CLUSTER constate (écrit par les contrôleurs)
  replicas: 3
  readyReplicas: 2
```

Conséquences pratiques :

- tu supprimes un pod d'un Deployment : il revient, avec un autre nom ;
- un nœud tombe : ses pods sont recréés ailleurs (après un délai d'environ 5 minutes par défaut) ;
- tu modifies un objet à la main avec `kubectl edit` alors qu'il est géré par Git : l'outil GitOps le remettra comme dans Git.

> [!TIP]
> Ce modèle s'étend : un **operator** n'est rien d'autre qu'un contrôleur personnalisé qui réconcilie une ressource personnalisée (CRD), par exemple `PostgresCluster`. Tu en installeras plusieurs (cert-manager, Kyverno, Argo CD).

## Les interfaces : CRI, CNI, CSI

Kubernetes définit des contrats et laisse des plugins les implémenter :

| Interface | Rôle | Implémentations courantes |
|---|---|---|
| **CRI** (Container Runtime Interface) | Créer et gérer les conteneurs | containerd, CRI-O |
| **CNI** (Container Network Interface) | Donner une IP à chaque pod et les relier | Calico, Cilium, Flannel, kindnet |
| **CSI** (Container Storage Interface) | Provisionner et monter des volumes | EBS, Ceph RBD, Longhorn, local-path |

Le **modèle réseau** imposé est simple : chaque pod a sa propre IP, et tout pod peut joindre tout autre pod **sans NAT**, quel que soit le nœud. Le CNI choisit comment (routage, VXLAN, eBPF). Sans CNI installé, les nœuds restent `NotReady`.

## Distributions et façons d'installer

- **Local** : kind (nœuds = conteneurs Docker), k3d (k3s dans Docker), minikube.
- **Léger** : k3s, k0s, MicroK8s pour l'edge et les homelabs.
- **Vanilla** : kubeadm, le chemin de l'examen CKA.
- **Managé** : GKE, EKS, AKS, Scaleway Kapsule, OVHcloud. Le fournisseur gère le control plane, tu ne vois que les nœuds.

## À retenir

- Kubernetes est un système **déclaratif** : tu écris la `spec`, des contrôleurs font converger le `status`.
- L'API server est la seule porte d'entrée et le seul client d'etcd ; tous les composants se coordonnent via l'API.
- Le scheduler choisit un nœud, le kubelet démarre les conteneurs via le runtime CRI.
- etcd est la donnée la plus précieuse du cluster : quorum impair et sauvegardes.
- CRI, CNI et CSI rendent le runtime, le réseau et le stockage interchangeables.
