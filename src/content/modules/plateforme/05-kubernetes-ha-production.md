---
title: "Kubernetes en production : haute disponibilité, sauvegardes et mises à jour"
description: "Opérer un cluster sur la durée : control plane HA avec kubeadm, quorum etcd, sauvegarde et restauration d'etcd, mises à jour sans coupure, maintenance des nœuds, Velero et planification de capacité."
track: plateforme
order: 5
kind: lesson
level: expert
duration: 45
objectives:
  - "Concevoir un control plane hautement disponible avec kubeadm et un endpoint d'API stable"
  - "Sauvegarder et restaurer etcd, et expliquer la notion de quorum"
  - "Mettre à jour un cluster kubeadm version mineure par version mineure, nœud par nœud"
  - "Protéger les applications avec Velero et des PodDisruptionBudgets lors des maintenances"
  - "Dimensionner un cluster à partir des requests, de l'allocatable et d'une marge N+1"
prerequisites:
  - "plateforme/04-chaos-engineering"
sources:
  - title: "Kubernetes : installer un cluster avec kubeadm"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/kubeadm/"
    author: "Stéphane Robert"
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Kubernetes — Creating Highly Available Clusters with kubeadm"
    url: "https://kubernetes.io/docs/setup/production-environment/tools/kubeadm/high-availability/"
  - title: "Kubernetes — Operating etcd clusters for Kubernetes"
    url: "https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/"
  - title: "Velero — Documentation"
    url: "https://velero.io/docs/"
videos:
  - title: "Kubernetes haute disponibilité kubeadm (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+kubeadm+haute+disponibilit%C3%A9"
    channel: "Xavki"
    lang: fr
  - title: "etcd backup and restore, cluster upgrade (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+etcd+backup+restore+kubeadm+upgrade+cka"
    channel: "KodeKloud"
    lang: en
quiz:
  - q: "Un cluster etcd de 3 membres en perd 2. Que se passe-t-il ?"
    options: ["Rien, il reste un membre", "Le quorum (2 sur 3) est perdu : etcd n'accepte plus d'écritures, l'API Kubernetes ne peut plus modifier l'état", "Les pods sont supprimés", "etcd bascule en lecture-écriture sur le dernier membre"]
    answer: 1
    explain: "etcd exige une majorité (n/2 + 1) pour écrire. 3 membres tolèrent 1 panne, 5 en tolèrent 2. Les workloads existants continuent de tourner, mais plus rien ne peut changer."
  - q: "Ton cluster est en 1.30. Peux-tu passer directement en 1.32 avec kubeadm ?"
    options: ["Oui, avec --force", "Non : kubeadm met à jour une version mineure à la fois, il faut passer par 1.31", "Oui, si les nœuds sont drainés", "Seulement sans etcd"]
    answer: 1
    explain: "Le saut de versions mineures n'est pas supporté. On enchaîne 1.30 → 1.31 → 1.32, en commençant à chaque fois par le control plane."
  - q: "kubectl drain reste bloqué sur un pod. Cause la plus fréquente ?"
    options: ["Le nœud est éteint", "Un PodDisruptionBudget interdit l'éviction parce que le minimum de réplicas disponibles serait violé", "kubectl n'a pas les droits de lecture", "Le pod est un DaemonSet"]
    answer: 1
    explain: "L'éviction respecte les PDB. Un PDB minAvailable égal au nombre de réplicas bloque toute maintenance. Les DaemonSets, eux, demandent --ignore-daemonsets."
  - q: "Pourquoi une sauvegarde Velero ne remplace-t-elle pas un snapshot etcd, et inversement ?"
    options: ["Ce sont deux noms pour la même chose", "etcd restaure tout l'état du cluster d'un coup ; Velero sauvegarde et restaure sélectivement des ressources et des volumes, y compris vers un autre cluster", "Velero ne sauvegarde que les secrets", "etcd sauvegarde aussi les volumes persistants"]
    answer: 1
    explain: "Le snapshot etcd est l'outil de reprise du cluster lui-même (sans les données des volumes). Velero travaille au niveau des objets et des volumes, par namespace, et sert aussi à migrer."
---

## Le problème : le cluster qui ne doit pas tomber

Installer un cluster prend une heure. L'opérer pendant trois ans est un autre métier : un nœud du control plane meurt, une mise à jour mineure sort tous les quatre mois environ et chaque version n'est supportée qu'environ un an, les certificats expirent, un développeur supprime un namespace en production, la capacité arrive à saturation un vendredi soir. Cette leçon couvre les gestes d'exploitation qu'on attend d'un ingénieur plateforme, ceux qui font aussi le cœur de la certification CKA.

## Un control plane hautement disponible

Un control plane unique est un point de défaillance : s'il tombe, les pods continuent de tourner, mais plus aucun déploiement, scaling ou réparation n'est possible. En production, on vise **trois nœuds de control plane**, derrière un **endpoint d'API stable**.

```text
                 k8s-api.lab:6443  (VIP kube-vip ou HAProxy + keepalived)
                          │
         ┌────────────────┼────────────────┐
         ▼                ▼                ▼
   cp1 apiserver     cp2 apiserver     cp3 apiserver
       etcd              etcd              etcd        ← topologie « stacked »
   scheduler, controller-manager (un leader élu, les autres en attente)
         │                │                │
         └──────── workers (kubelet) ──────┘
```

Deux topologies :

| | etcd « stacked » | etcd externe |
|---|---|---|
| Où tourne etcd | Sur chaque nœud de control plane | Sur des machines dédiées |
| Machines minimum | 3 | 6 (3 control plane + 3 etcd) |
| Simplicité | Grande, gérée par kubeadm | Plus d'opérations |
| Risque | Perdre un nœud = perdre un membre etcd et un apiserver | Pannes découplées |

```bash
# Sur cp1
sudo kubeadm init \
  --control-plane-endpoint "k8s-api.lab:6443" \
  --upload-certs \
  --pod-network-cidr 10.244.0.0/16

# Sur cp2 et cp3 (commande affichée par init)
sudo kubeadm join k8s-api.lab:6443 --token <token> \
  --discovery-token-ca-cert-hash sha256:<hash> \
  --control-plane --certificate-key <clé>
```

`--control-plane-endpoint` est le point clé : il doit pointer vers la VIP ou le load balancer **dès l'init**. On ne peut pas facilement transformer après coup un cluster mono-control-plane initialisé sur l'IP d'un nœud. `--upload-certs` dépose temporairement les certificats chiffrés dans le cluster pour que les autres control planes les récupèrent.

Pour la VIP, **kube-vip** (en pod statique, en ARP ou BGP) évite de gérer des machines de load balancing à part.

## etcd : le cœur à protéger

etcd contient **tout** l'état du cluster. Il utilise le consensus Raft, qui exige une majorité pour écrire :

| Membres | Quorum | Pannes tolérées |
|---|---|---|
| 1 | 1 | 0 |
| 3 | 2 | 1 |
| 5 | 3 | 2 |

Un nombre pair n'apporte rien (4 membres tolèrent toujours 1 panne) et augmente le coût du consensus. etcd est très sensible à la **latence disque** : place-le sur SSD, et surveille la métrique `etcd_disk_wal_fsync_duration_seconds` (le p99 doit rester de l'ordre de 10 ms). Le quota de la base est de 2 Go par défaut ; au-delà, etcd passe en alarme et refuse les écritures, d'où l'importance de la compaction (automatique dans Kubernetes) et d'une défragmentation occasionnelle.

### Sauvegarder

```bash
sudo ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  snapshot save /var/backups/etcd-$(date +%F-%H%M).db

sudo etcdutl snapshot status /var/backups/etcd-*.db -w table
```

Automatise ce snapshot (timer systemd ou CronJob sur un control plane), **copie-le hors du cluster** et chiffre-le : il contient tous les Secrets. Avec k3s en etcd embarqué, `k3s etcd-snapshot save` fait la même chose et peut pousser vers un stockage S3.

### Restaurer (cas d'un control plane unique)

```bash
# 1. Arrêter l'apiserver et etcd : déplacer leurs manifestes de pods statiques
sudo mv /etc/kubernetes/manifests/{kube-apiserver,etcd}.yaml /root/
# 2. Restaurer dans un nouveau répertoire
sudo etcdutl snapshot restore /var/backups/etcd-2026-12-01-0200.db --data-dir /var/lib/etcd-restore
# 3. Faire pointer le volume hostPath du manifeste etcd vers /var/lib/etcd-restore, puis remettre les manifestes
sudo mv /root/{etcd,kube-apiserver}.yaml /etc/kubernetes/manifests/
```

En multi-membres, chaque membre est restauré avec son `--name`, `--initial-cluster` et `--initial-advertise-peer-urls`, à partir du **même** snapshot. Entraîne-toi sur un cluster de test : une restauration jamais répétée ne fonctionnera pas le jour J.

> [!CAUTION]
> Restaurer etcd ramène tout le cluster dans le passé : les objets créés depuis le snapshot disparaissent, et les contrôleurs vont réconcilier vers cet ancien état. C'est l'outil de la catastrophe, pas celui de l'erreur de manipulation sur un namespace (pour ça, Velero).

## Mettre à jour le cluster

Règles de base :

- **Une version mineure à la fois** (1.31 → 1.32 → 1.33).
- **Control plane d'abord**, puis les workers.
- Décalage de versions toléré : le kubelet peut avoir jusqu'à trois versions mineures de retard sur l'apiserver dans les versions récentes, jamais d'avance. `kubectl` à plus ou moins une version.
- Lire les notes de version : les API dépréciées puis **supprimées** cassent les manifestes. `kubent` ou `pluto` détectent les objets concernés.

Avec kubeadm, sur Debian ou Ubuntu (dépôts `pkgs.k8s.io`, un dépôt par version mineure : il faut d'abord changer la version dans la source apt) :

```bash
# Premier control plane
sudo apt-mark unhold kubeadm && sudo apt-get update && sudo apt-get install -y kubeadm='1.33.*' && sudo apt-mark hold kubeadm
sudo kubeadm upgrade plan
sudo kubeadm upgrade apply v1.33.x          # version exacte proposée par plan

# Autres control planes
sudo kubeadm upgrade node

# Puis, nœud par nœud (control planes puis workers)
kubectl drain <nœud> --ignore-daemonsets --delete-emptydir-data
sudo apt-mark unhold kubelet kubectl && sudo apt-get install -y kubelet='1.33.*' kubectl='1.33.*' && sudo apt-mark hold kubelet kubectl
sudo systemctl daemon-reload && sudo systemctl restart kubelet
kubectl uncordon <nœud>
```

`kubeadm upgrade` renouvelle aussi les certificats du control plane. Si tu ne mets jamais à jour, ils expirent au bout d'un an : vérifie avec `kubeadm certs check-expiration`.

## Maintenance des nœuds

```bash
kubectl cordon node2                   # plus de nouveaux pods
kubectl drain node2 --ignore-daemonsets --delete-emptydir-data --timeout=10m
# ... maintenance : noyau, firmware, redémarrage ...
kubectl uncordon node2
```

`drain` **évince** les pods en respectant les PodDisruptionBudgets :

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: relay
  namespace: relay
spec:
  maxUnavailable: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: relay
```

Un PDB n'a de sens qu'avec plusieurs réplicas **répartis sur plusieurs nœuds** (`topologySpreadConstraints` ou anti-affinité). Évite `minAvailable` égal au nombre de réplicas : la maintenance devient impossible. Pour automatiser les redémarrages après mise à jour du noyau, **kured** draine et redémarre les nœuds un par un.

## Velero : sauvegarder les applications

Velero sauvegarde des **ressources Kubernetes** (sélection par namespace, label, type) vers un stockage objet compatible S3, ainsi que les **volumes**, soit par snapshots CSI, soit par copie de fichiers (node-agent avec Kopia).

```bash
velero install \
  --provider aws \
  --plugins velero/velero-plugin-for-aws:<version> \
  --bucket velero \
  --secret-file ./credentials-velero \
  --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.lab:9000 \
  --use-node-agent

velero backup create relay-avant-migration --include-namespaces relay --default-volumes-to-fs-backup
velero schedule create quotidien --schedule="0 2 * * *" --ttl 168h0m0s
velero backup describe relay-avant-migration --details
velero restore create --from-backup relay-avant-migration
```

Les usages : retour arrière après une erreur humaine, migration vers un nouveau cluster (sauvegarde sur l'ancien, restauration sur le nouveau), clonage d'un environnement. Une sauvegarde non testée ne vaut rien : planifie une restauration régulière dans un namespace ou un cluster de test.

> [!TIP]
> En GitOps, les manifestes sont déjà dans Git. Velero reste indispensable pour les **données** (volumes, bases) et pour ce qui a été créé hors Git (secrets générés, objets créés par les operators).

## Planifier la capacité

Le scheduler place les pods selon leurs **requests**, pas leur consommation réelle. Les chiffres à suivre :

- **Allocatable** d'un nœud = capacité − `kube-reserved` − `system-reserved` − seuil d'éviction. `kubectl describe node` montre l'allocatable et la somme des requests (« Allocated resources »).
- **Ratio requests / allocatable** par nœud et pour le cluster : au-delà de 80 %, les nouveaux déploiements commencent à rester en `Pending`.
- **Écart requests / usage** réel (Prometheus, `kubectl top`) : des requests surévaluées gaspillent, sous-évaluées provoquent des évictions et des OOM.
- **Marge N+1** : le cluster doit absorber la perte du plus gros nœud. Avec 4 workers, ne dépasse pas environ 75 % de requests globales.
- Limites structurelles : 110 pods par nœud par défaut, taille du CIDR des pods, nombre d'IP par sous-réseau en cloud.

```text
# Requests CPU / allocatable par nœud (kube-state-metrics)
sum by (node) (kube_pod_container_resource_requests{resource="cpu"})
  /
sum by (node) (kube_node_status_allocatable{resource="cpu"})
```

En cloud, le Cluster Autoscaler ou Karpenter ajoutent des nœuds quand des pods sont en attente. En homelab ou on-premise, la capacité se planifie à l'avance, avec ces métriques en tendance sur plusieurs semaines.

## À retenir

- Control plane HA : trois nœuds, un endpoint d'API stable fixé dès `kubeadm init`.
- etcd tolère (n − 1) / 2 pannes ; snapshot automatisé, chiffré, stocké hors du cluster, restauration répétée.
- Mises à jour : une mineure à la fois, control plane d'abord, nœuds drainés un par un, API supprimées vérifiées avant.
- `cordon`/`drain`/`uncordon` + PDB raisonnables + réplicas répartis = maintenance sans coupure.
- Velero pour les applications et leurs volumes ; capacité pilotée par requests, allocatable et marge N+1.
