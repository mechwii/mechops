---
title: "Stockage : volumes, PersistentVolumes et StorageClasses"
description: "Volumes éphémères et emptyDir, couple PersistentVolume et PersistentVolumeClaim, StorageClass et provisionnement dynamique, modes d'accès, politique de récupération, CSI et snapshots de volumes."
track: kubernetes
order: 11
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Distinguer volumes éphémères et volumes persistants et choisir le bon type"
  - "Expliquer le cycle de liaison PV, PVC et StorageClass"
  - "Choisir un mode d'accès et une politique de récupération adaptés"
  - "Agrandir un volume et prendre un snapshot via CSI"
prerequisites:
  - kubernetes/10-configmaps-secrets
sources:
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Volumes persistants"
    url: "https://kubernetes.io/fr/docs/concepts/storage/persistent-volumes/"
  - title: "Kubernetes Docs — Storage Classes"
    url: "https://kubernetes.io/docs/concepts/storage/storage-classes/"
  - title: "Kubernetes Docs — Volume Snapshots"
    url: "https://kubernetes.io/docs/concepts/storage/volume-snapshots/"
videos:
  - title: "Kubernetes PV et PVC (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+persistent+volume+pvc"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes Volumes explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+kubernetes+volumes+pv+pvc+storageclass"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Un PVC reste Pending avec l'événement « waiting for first consumer to be created before binding ». Est-ce une erreur ?"
    options: ["Oui, la StorageClass est cassée", "Non : volumeBindingMode WaitForFirstConsumer attend qu'un pod utilise le PVC pour créer le volume sur le bon nœud ou la bonne zone", "Oui, il manque un PV", "Oui, le quota est atteint"]
    answer: 1
    explain: "Ce mode retarde le provisionnement jusqu'au scheduling du pod, pour que le volume soit créé là où le pod peut l'atteindre. C'est le comportement normal de local-path dans kind."
  - q: "Que signifie le mode d'accès ReadWriteOnce ?"
    options: ["Un seul pod peut écrire", "Le volume peut être monté en lecture-écriture par un seul NŒUD à la fois", "On ne peut écrire qu'une fois", "Lecture seule après la première écriture"]
    answer: 1
    explain: "RWO limite à un nœud, pas à un pod : plusieurs pods du même nœud peuvent le partager. ReadWriteOncePod restreint à un seul pod."
  - q: "Tu supprimes un PVC dont la StorageClass a reclaimPolicy: Delete. Que devient la donnée ?"
    options: ["Elle est conservée dans le PV", "Le PV et le disque sous-jacent sont supprimés", "Elle est archivée automatiquement", "Elle est déplacée dans un snapshot"]
    answer: 1
    explain: "Delete supprime le PV et le volume chez le fournisseur. Pour des données précieuses, utilise Retain (le PV passe en Released et le disque est gardé) et des sauvegardes."
  - q: "Pourquoi ne faut-il pas utiliser hostPath pour les données d'une application ?"
    options: ["C'est trop lent", "La donnée est liée à un nœud précis et le montage expose le système de fichiers de l'hôte", "Ce n'est pas supporté", "Ça consomme de la RAM"]
    answer: 1
    explain: "Si le pod est replanifié ailleurs, il ne retrouve pas ses données ; et un hostPath mal placé (/, /var/run/docker.sock) est une évasion de conteneur. Pod Security baseline l'interdit."
---

## Le problème : le système de fichiers d'un conteneur est jetable

Écris un fichier dans un conteneur, redémarre-le : le fichier a disparu. C'est voulu, la couche inscriptible du conteneur suit son cycle de vie. Pour une API sans état comme `relay` en mode mémoire, aucun souci. Pour PostgreSQL, c'est fatal. Il faut un stockage qui **survit au conteneur, au pod, et idéalement au nœud**, sans que le développeur ait à savoir s'il est sur un disque AWS, un volume Ceph ou un dossier local.

## Les volumes éphémères

Un volume est déclaré dans `spec.volumes` du pod et monté par chaque conteneur qui en a besoin.

| Type | Durée de vie | Usage |
|---|---|---|
| `emptyDir` | Celle du pod (survit aux redémarrages de conteneur) | Cache, fichiers partagés entre conteneurs, `/tmp` avec rootfs en lecture seule |
| `emptyDir.medium: Memory` | Idem, en tmpfs (compté dans la mémoire du pod) | Fichiers temporaires rapides |
| `configMap`, `secret`, `downwardAPI`, `projected` | Celle du pod | Configuration, jetons |
| Volume éphémère générique (`ephemeral`) | Celle du pod, mais provisionné par une StorageClass | Scratch volumineux |
| `hostPath` | Celle du nœud | Agents système (DaemonSets de logs, CNI) uniquement |

```yaml
spec:
  containers:
    - name: relay
      volumeMounts:
        - name: tmp
          mountPath: /tmp
  volumes:
    - name: tmp
      emptyDir:
        sizeLimit: 100Mi        # au-delà, le pod est évincé
```

> [!CAUTION]
> `hostPath` donne au pod un accès au système de fichiers du nœud. Monter `/`, `/etc` ou le socket du runtime revient à donner les clés du nœud. Pod Security Admission au niveau `baseline` l'interdit, et c'est très bien.

## Le modèle persistant : PV, PVC, StorageClass

Kubernetes sépare **qui fournit** le stockage de **qui le consomme** :

- le **PersistentVolume (PV)** est un volume réel (un disque, un partage NFS), objet de niveau cluster ;
- le **PersistentVolumeClaim (PVC)** est une **demande** dans un namespace : « il me faut 5 Gio en RWO de classe `fast` » ;
- la **StorageClass** décrit une catégorie de stockage et le **provisionneur** qui sait créer des PV à la demande.

```text
Pod ──▶ PVC data (5Gi, RWO, class standard) ──lié──▶ PV pvc-3f2a... ──▶ dossier/disque réel
                                    ▲
             StorageClass standard ─┘  (provisionneur rancher.io/local-path)
```

### Provisionnement dynamique

C'est le cas normal aujourd'hui : tu crées un PVC, le provisionneur de la StorageClass crée le PV correspondant.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
  namespace: relay
spec:
  accessModes: ["ReadWriteOnce"]
  storageClassName: standard      # absent = StorageClass par défaut
  resources:
    requests:
      storage: 1Gi
---
apiVersion: v1
kind: Pod
metadata:
  name: writer
  namespace: relay
spec:
  containers:
    - name: app
      image: busybox:1.36
      command: ["sh", "-c", "date >> /data/log.txt; sleep 3600"]
      volumeMounts:
        - name: data
          mountPath: /data
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: data
```

```bash
kubectl get storageclass
kubectl get pvc,pv -n relay
kubectl describe pvc data -n relay
```

Une StorageClass typique :

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: fast
  annotations:
    storageclass.kubernetes.io/is-default-class: "false"
provisioner: ebs.csi.aws.com          # le pilote CSI
parameters:
  type: gp3                           # propre au pilote
reclaimPolicy: Retain
allowVolumeExpansion: true
volumeBindingMode: WaitForFirstConsumer
```

**volumeBindingMode** :

- `Immediate` : le volume est créé dès le PVC, éventuellement dans une zone où le pod ne pourra pas être planifié ;
- `WaitForFirstConsumer` : on attend le scheduling du pod, puis on crée le volume dans sa zone ou sur son nœud. C'est ce que fait `standard` dans kind : un PVC seul reste `Pending`, c'est normal.

### Provisionnement statique

Pour un partage NFS existant, l'administrateur crée le PV à la main et le PVC s'y lie si la taille, le mode d'accès et la classe correspondent :

```yaml
apiVersion: v1
kind: PersistentVolume
metadata:
  name: nfs-share
spec:
  capacity:
    storage: 10Gi
  accessModes: ["ReadWriteMany"]
  persistentVolumeReclaimPolicy: Retain
  storageClassName: ""                # classe vide : liaison statique uniquement
  nfs:
    server: 10.0.0.20
    path: /exports/share
```

> [!TIP]
> À l'examen CKA, les exercices de PV statiques échouent souvent pour une raison bête : `storageClassName` différent entre le PV et le PVC, ou PVC qui demande plus que la capacité du PV. Compare les trois champs avant de chercher plus loin.

## Modes d'accès

| Mode | Abréviation | Signification |
|---|---|---|
| ReadWriteOnce | RWO | Lecture-écriture par **un nœud** à la fois |
| ReadOnlyMany | ROX | Lecture seule par plusieurs nœuds |
| ReadWriteMany | RWX | Lecture-écriture par plusieurs nœuds (NFS, CephFS, EFS, Azure Files) |
| ReadWriteOncePod | RWOP | Lecture-écriture par **un seul pod** dans tout le cluster |

Les disques bloc (EBS, Persistent Disk, Ceph RBD, local-path) ne font que du RWO. Un Deployment de 3 réplicas sur un PVC RWO ne fonctionne que si les trois pods tombent sur le même nœud, et un rolling update peut se bloquer en `Multi-Attach error`. D'où la stratégie `Recreate` ou, mieux, un StatefulSet avec un volume par pod.

## Cycle de vie et politique de récupération

Un PV passe par `Available` → `Bound` → (PVC supprimé) `Released`. Ensuite, selon `persistentVolumeReclaimPolicy` :

- **Delete** (défaut des classes dynamiques) : le PV et le volume réel sont supprimés.
- **Retain** : le PV reste `Released` avec ses données. Un administrateur doit récupérer les données, puis supprimer le PV (ou retirer son `claimRef` pour le réutiliser).

> [!IMPORTANT]
> Kubernetes protège les PVC utilisés : un `kubectl delete pvc` sur un volume monté reste en `Terminating` (finalizer `kubernetes.io/pvc-protection`) jusqu'à la suppression du pod. Ce n'est pas un bug.

## CSI : les pilotes de stockage

Le **Container Storage Interface** standardise le dialogue entre Kubernetes et les systèmes de stockage. Un pilote CSI comprend un **contrôleur** (création, suppression, attachement, snapshots) et un **DaemonSet** sur chaque nœud (montage). Exemples : `ebs.csi.aws.com`, `pd.csi.storage.gke.io`, `rbd.csi.ceph.com`, Longhorn, OpenEBS, et le provisionneur local-path utilisé par kind et k3s.

```bash
kubectl get csidrivers
kubectl get volumeattachments
```

### Agrandir un volume

Si la StorageClass a `allowVolumeExpansion: true`, il suffit d'augmenter la demande du PVC :

```bash
kubectl patch pvc data -n relay -p '{"spec":{"resources":{"requests":{"storage":"2Gi"}}}}'
kubectl get pvc data -n relay -w
```

On ne peut **jamais** réduire un PVC.

### Snapshots

Avec un pilote CSI qui les supporte et les CRD de snapshot installées :

```yaml
apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshot
metadata:
  name: data-before-migration
  namespace: relay
spec:
  volumeSnapshotClassName: csi-snapclass
  source:
    persistentVolumeClaimName: data
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data-restored
  namespace: relay
spec:
  accessModes: ["ReadWriteOnce"]
  storageClassName: fast
  resources:
    requests:
      storage: 1Gi
  dataSource:                         # restauration depuis le snapshot
    name: data-before-migration
    kind: VolumeSnapshot
    apiGroup: snapshot.storage.k8s.io
```

> [!WARNING]
> Un snapshot n'est pas une sauvegarde : il vit souvent sur le même système de stockage, et il est cohérent au niveau bloc, pas forcément au niveau applicatif. Pour une base de données, combine un dump logique (`pg_dump`) ou un outil dédié, et une copie hors du cluster (Velero, stockage objet).

## À retenir

- `emptyDir` pour le temporaire lié au pod, PVC pour tout ce qui doit survivre ; `hostPath` réservé aux agents système.
- Le PVC demande, la StorageClass provisionne, le PV est le volume réel ; `WaitForFirstConsumer` laisse le PVC `Pending` jusqu'au premier pod.
- RWO = un nœud, RWX = plusieurs nœuds (stockage fichier), RWOP = un seul pod.
- `Delete` détruit les données avec le PVC ; `Retain` pour les données précieuses.
- CSI apporte expansion et snapshots, mais une vraie sauvegarde sort du cluster.
