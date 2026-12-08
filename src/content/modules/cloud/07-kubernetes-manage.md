---
title: "Kubernetes managé : EKS, GKE, AKS, Kapsule et OVHcloud MKS"
description: "Ce que gère vraiment un Kubernetes managé : plan de contrôle, pools de nœuds, autoscaling, intégration IAM et réseau, mises à jour et coûts réels, comparés entre EKS, GKE, AKS, Scaleway Kapsule et OVHcloud MKS."
track: cloud
order: 7
kind: lesson
level: avance
duration: 40
objectives:
  - "Délimiter ce que gère le fournisseur et ce qui reste à ta charge dans un cluster managé"
  - "Concevoir des pools de nœuds et choisir entre cluster autoscaler, Karpenter et modes sans nœud"
  - "Relier les identités Kubernetes à l'IAM du cloud sans secret statique"
  - "Estimer le coût réel d'un cluster et comparer les offres AWS, GCP, Azure, Scaleway et OVHcloud"
prerequisites:
  - cloud/04-iam-cloud
  - cloud/05-compute-stockage-bdd
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "Scaleway — le parcours (Kapsule)"
    url: "https://www.stephane-robert.info/docs/cloud/scaleway/parcours/"
    author: "Stéphane Robert"
  - title: "Amazon EKS — User guide"
    url: "https://docs.aws.amazon.com/eks/latest/userguide/what-is-eks.html"
  - title: "Google Kubernetes Engine — overview"
    url: "https://cloud.google.com/kubernetes-engine/docs/concepts/kubernetes-engine-overview"
videos:
  - title: "Kubernetes managé EKS GKE AKS (recherche)"
    url: "https://www.youtube.com/results?search_query=kubernetes+manag%C3%A9+eks+gke+aks+comparatif"
    lang: fr
  - title: "EKS vs GKE vs AKS (search)"
    url: "https://www.youtube.com/results?search_query=eks+vs+gke+vs+aks+comparison"
    lang: en
quiz:
  - q: "Dans un cluster EKS standard, qui met à jour la version de Kubernetes des nœuds de travail ?"
    options: ["AWS, automatiquement et sans action", "Toi : tu déclenches la mise à jour du plan de contrôle puis celle des groupes de nœuds (nouvelle AMI, remplacement progressif)", "Personne, les nœuds ne se mettent jamais à jour", "Le cluster autoscaler"]
    answer: 1
    explain: "Le plan de contrôle est managé, mais les montées de version restent à déclencher et à planifier. Les nœuds suivent ensuite, en respectant l'écart de version supporté entre kubelet et API server."
  - q: "Comment un pod obtient-il des droits sur un bucket cloud sans clé stockée dans un Secret ?"
    options: ["En montant le fichier de clés du nœud", "Par une fédération d'identité : le service account Kubernetes est associé à un rôle IAM (Pod Identity, IRSA, Workload Identity)", "En utilisant le rôle du nœud pour tous les pods", "C'est impossible"]
    answer: 1
    explain: "Le service account reçoit un jeton projeté que le cloud échange contre des identifiants temporaires d'un rôle précis. Chaque application a ses propres droits, sans secret."
  - q: "Quel poste de coût oublie-t-on le plus souvent avec un cluster managé ?"
    options: ["Le fichier kubeconfig", "Les load balancers créés par chaque Service de type LoadBalancer, les volumes persistants et le trafic entre zones", "Les namespaces", "Les ConfigMaps"]
    answer: 1
    explain: "Chaque Service LoadBalancer crée un load balancer facturé à l'heure, les PVC créent des disques, et la réplication entre zones génère du trafic payant chez certains fournisseurs."
  - q: "Quel est l'intérêt de séparer un pool de nœuds « système » et des pools applicatifs ?"
    options: ["Aucun", "Isoler les composants critiques (DNS, CNI, ingress) des charges applicatives et dimensionner chaque pool selon son besoin, avec des taints et tolerations", "Payer moins de licences", "Obligatoire sur tous les fournisseurs"]
    answer: 1
    explain: "Un pic applicatif ne doit pas affamer CoreDNS ou le contrôleur d'ingress. Les pools séparés permettent aussi des types d'instances différents (spot, ARM, GPU)."
---

## Le problème : opérer etcd n'est pas ton métier

Monter un cluster Kubernetes à la main (piste Kubernetes, *Kubernetes the Hard Way*) apprend énormément. L'opérer en production est une autre histoire : etcd à sauvegarder, certificats à renouveler, API server à rendre hautement disponible, montées de version tous les quatre mois environ. Les offres **managées** prennent en charge le **plan de contrôle**. La question devient : que reste-t-il à faire, et combien ça coûte vraiment ?

## Qui gère quoi

```text
 ┌──────────── Plan de contrôle (managé par le fournisseur) ────────────┐
 │ API server (HA)   etcd (sauvegardé)   scheduler   controller-manager  │
 └───────────────────────────────┬──────────────────────────────────────┘
                                 │ API Kubernetes
 ┌──────────── Plan de données (à ta charge, plus ou moins) ────────────┐
 │ Pools de nœuds : VM, OS, kubelet, runtime     CNI, CSI, CoreDNS       │
 │ Tes workloads, ingress, certificats, observabilité, politiques réseau │
 └──────────────────────────────────────────────────────────────────────┘
```

| Fournisseur gère | Tu gères |
|---|---|
| Disponibilité et sauvegarde du plan de contrôle | Le déclenchement et la planification des montées de version |
| Correctifs du plan de contrôle | Les pools de nœuds : taille, type, mises à jour d'image |
| Intégration des add-ons de base (CNI, CSI, DNS) | Leur version et leur configuration |
| SLA sur l'API (souvent en option payante) | Tes workloads, l'ingress, le TLS, les sauvegardes applicatives |
| | RBAC, politiques réseau, admission, sécurité des images |

Certains modes vont plus loin et gèrent **aussi les nœuds** : GKE **Autopilot**, EKS **Auto Mode**, AKS **Automatic**, ou les pods sur **Fargate**. Tu ne vois plus de VM, tu paies les ressources demandées par tes pods, avec des contraintes (pas de DaemonSet arbitraire, pas d'accès au nœud).

## Les pools de nœuds

Un **pool de nœuds** (node group, node pool) est un ensemble de VM identiques gérées comme un groupe autoscalé.

Une organisation courante :

| Pool | Type | Particularités |
|---|---|---|
| `system` | Petites instances à la demande, 2 à 3 nœuds sur plusieurs zones | Taint `CriticalAddonsOnly`, héberge CoreDNS, ingress, agents |
| `apps` | Généralistes, à la demande | Charges applicatives standard |
| `spot` | Instances interruptibles | Charges tolérantes (CI, batch, workers), avec `PodDisruptionBudget` |
| `arm` / `gpu` | Graviton, Ampere, GPU | Sélection par `nodeSelector` ou affinité |

```yaml
# Un worker relay qui accepte les nœuds spot
spec:
  tolerations:
    - key: "spot"
      operator: "Equal"
      value: "true"
      effect: "NoSchedule"
  affinity:
    nodeAffinity:
      preferredDuringSchedulingIgnoredDuringExecution:
        - weight: 80
          preference:
            matchExpressions:
              - key: "node-pool"
                operator: "In"
                values: ["spot"]
```

### L'autoscaling des nœuds

- **Cluster Autoscaler** : ajoute un nœud au pool quand des pods sont en attente faute de place, retire les nœuds sous-utilisés. Universel.
- **Karpenter** (né chez AWS, aujourd'hui disponible pour d'autres fournisseurs) : choisit lui-même le type d'instance le plus adapté aux pods en attente, consolide les nœuds pour réduire le coût. Très efficace sur EKS.
- Les modes « sans nœud » (Autopilot, Auto Mode, Fargate) intègrent ce dimensionnement.

L'autoscaling des nœuds n'a de sens que si les pods déclarent des **requests** réalistes : c'est sur elles que se fondent le scheduling et le dimensionnement.

## L'intégration IAM

Deux sujets distincts : **qui accède à l'API Kubernetes**, et **quels droits cloud ont les pods**.

### Accès humain et CI au cluster

| Fournisseur | Mécanisme |
|---|---|
| EKS | *Access entries* : une identité IAM est associée à des droits Kubernetes (remplace l'ancien ConfigMap `aws-auth`) |
| GKE | Identités Google + IAM et RBAC Kubernetes |
| AKS | Entra ID + Azure RBAC pour Kubernetes ou RBAC natif |
| Kapsule, MKS | kubeconfig avec jeton, IAM du fournisseur selon l'offre |

```bash
aws eks update-kubeconfig --name relay-prod --region eu-west-3
gcloud container clusters get-credentials relay-prod --region europe-west9
az aks get-credentials --resource-group relay --name relay-prod
scw k8s kubeconfig install <cluster-id>
```

### Droits cloud des pods

Ne mets **jamais** de clé cloud dans un Secret Kubernetes, et ne donne pas au rôle des nœuds les droits de toutes les applications. Utilise la fédération :

| Fournisseur | Mécanisme |
|---|---|
| EKS | **EKS Pod Identity** (ou IRSA, l'ancienne méthode via OIDC) |
| GKE | **Workload Identity Federation for GKE** |
| AKS | **Microsoft Entra Workload ID** |

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: relay
  namespace: relay
  annotations:
    # IRSA : le service account est lié à un rôle IAM précis
    eks.amazonaws.com/role-arn: arn:aws:iam::123456789012:role/relay-s3-read
```

## Réseau et stockage

- **CNI** : sur EKS, le CNI VPC donne aux pods des **IP du VPC** (attention à l'épuisement des adresses dans des sous-réseaux trop petits) ; GKE utilise des plages secondaires (*VPC-native*) ; AKS propose Azure CNI (avec overlay) ou kubenet. Cilium est proposé ou utilisable chez la plupart des fournisseurs.
- **Ingress et load balancers** : chaque `Service` de type `LoadBalancer` crée un load balancer cloud **facturé**. Mutualise avec un contrôleur d'ingress (ou la Gateway API) derrière un seul load balancer.
- **Stockage** : les `PersistentVolumeClaim` créent des disques via le pilote CSI. Un disque est **zonal** : un pod avec volume est lié à la zone de son disque.
- **Cluster privé** : endpoint de l'API non exposé publiquement, nœuds sans IP publique. À privilégier en production.

## Les montées de version

Kubernetes publie environ trois versions mineures par an, et chaque fournisseur ne supporte une version que pendant une durée limitée. Au-delà, EKS facture un **support étendu** nettement plus cher, et d'autres fournisseurs forcent la mise à jour.

Méthode :

1. Lire les notes de version et vérifier les API dépréciées (outils *pluto*, *kubent* ou *kubepug*, et les insights de mise à jour fournis par la console EKS ou GKE).
2. Monter le plan de contrôle d'une version mineure (jamais deux d'un coup).
3. Mettre à jour les add-ons (CNI, CoreDNS, kube-proxy, CSI).
4. Remplacer progressivement les nœuds, avec des `PodDisruptionBudget` corrects.
5. Faire tout cela en **code** (Terraform) et d'abord en staging.

## Les coûts réels

| Offre | Plan de contrôle | Points d'attention |
|---|---|---|
| **EKS** | Facturé à l'heure par cluster (de l'ordre de 70 USD par mois), beaucoup plus cher en support étendu | NAT, load balancers, IP publiques, trafic inter-zones |
| **GKE** | Frais de gestion par cluster, compensés par un crédit mensuel qui couvre un cluster zonal ou Autopilot par compte de facturation | Autopilot facture les requests des pods |
| **AKS** | Niveau *Free* sans frais de plan de contrôle (sans SLA) ; niveaux payants avec SLA | Load balancers, disques managés |
| **Scaleway Kapsule** | Plan de contrôle mutualisé sans frais ; offre dédiée payante | Nœuds à l'heure, load balancers |
| **OVHcloud MKS** | Plan de contrôle gratuit dans l'offre de base (vérifie les nouvelles offres) | Nœuds à l'heure ou au mois |

> [!WARNING]
> Les prix et les offres évoluent souvent : vérifie toujours la page tarifaire du jour. Pour **apprendre**, aucun cluster managé n'est nécessaire : kind, k3d ou minikube sur ton poste, ou Killercoda, couvrent 95 % des compétences. Un cluster managé oublié un mois avec ses nœuds, sa NAT et deux load balancers dépasse facilement les 150 euros.

Le coût d'un cluster se décompose ainsi : plan de contrôle + nœuds (le gros de la facture) + load balancers + stockage + réseau (NAT, inter-zones, egress) + observabilité (logs ingérés). Les leviers : requests réalistes, consolidation (Karpenter), spot pour les charges tolérantes, ARM, et un seul load balancer partagé.

## Créer un cluster en code

```hcl
# Scaleway Kapsule, l'un des moyens les moins chers d'avoir un vrai cluster managé
resource "scaleway_k8s_cluster" "relay" {
  name                        = "relay-lab"
  version                     = "1.31" # choisis une version supportée
  cni                         = "cilium"
  private_network_id          = scaleway_vpc_private_network.lab.id
  delete_additional_resources = true # supprime volumes et LB créés par le cluster au destroy
}

resource "scaleway_k8s_pool" "apps" {
  cluster_id  = scaleway_k8s_cluster.relay.id
  name        = "apps"
  node_type   = "DEV1-M"
  size        = 2
  autoscaling = true
  min_size    = 1
  max_size    = 3
}
```

Pour EKS, le module communautaire `terraform-aws-modules/eks/aws` est la référence ; pour GKE et AKS, les ressources `google_container_cluster` et `azurerm_kubernetes_cluster`.

## À retenir

- Le managé prend le plan de contrôle ; tu gardes les nœuds (sauf modes Autopilot, Auto Mode, Fargate), les add-ons, les montées de version et tout ce qui tourne dessus.
- Pools séparés (système, applicatif, spot) et autoscaling des nœuds fondé sur des requests réalistes.
- Accès au cluster par l'IAM du fournisseur ; droits cloud des pods par fédération (Pod Identity, Workload Identity), jamais de clé dans un Secret.
- Planifie les montées de version : une version non supportée coûte cher ou est imposée.
- Le coût réel inclut load balancers, disques et réseau ; pour apprendre, un cluster local suffit.
