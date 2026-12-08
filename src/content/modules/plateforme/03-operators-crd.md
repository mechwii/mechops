---
title: "Operators et CRD : étendre Kubernetes avec sa propre API"
description: "Comprendre les Custom Resource Definitions, la boucle de réconciliation des contrôleurs et le pattern operator, puis écrire et évaluer un operator avec kubebuilder ou l'Operator SDK."
track: plateforme
order: 3
kind: lesson
level: expert
duration: 45
objectives:
  - "Décrire une CRD avec son schéma OpenAPI, ses versions et sa sous-ressource status"
  - "Expliquer la boucle de réconciliation déclarative et ses propriétés (idempotence, level-triggered)"
  - "Structurer un operator avec kubebuilder ou l'Operator SDK"
  - "Évaluer un operator existant (cert-manager, CloudNativePG, Prometheus Operator) avant de l'adopter"
prerequisites:
  - "plateforme/01-platform-engineering"
sources:
  - title: "Cloud native : le parcours"
    url: "https://www.stephane-robert.info/docs/conteneurs/cloud-native/parcours/"
    author: "Stéphane Robert"
  - title: "Kubernetes — Operator pattern"
    url: "https://kubernetes.io/docs/concepts/extend-kubernetes/operator/"
  - title: "Kubernetes — Custom Resources"
    url: "https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/"
  - title: "The Kubebuilder Book"
    url: "https://book.kubebuilder.io/"
  - title: "CloudNativePG — Documentation"
    url: "https://cloudnative-pg.io/documentation/current/"
videos:
  - title: "Kubernetes operators explained (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+operators+explained+techworld+with+nana"
    channel: "TechWorld with Nana"
    lang: en
  - title: "Kubebuilder tutorial (search)"
    url: "https://www.youtube.com/results?search_query=kubebuilder+operator+tutorial+golang"
    lang: en
quiz:
  - q: "Que signifie « level-triggered » pour un contrôleur Kubernetes ?"
    options: ["Il ne réagit qu'aux événements de création", "Il compare l'état désiré complet à l'état observé, sans dépendre de l'historique des événements", "Il a un niveau de priorité plus élevé que kube-scheduler", "Il ne fonctionne qu'avec des CRD de niveau cluster"]
    answer: 1
    explain: "Un contrôleur level-triggered recalcule à partir de l'état actuel. S'il rate un événement ou redémarre, la prochaine réconciliation corrige quand même. C'est ce qui rend le système robuste."
  - q: "Pourquoi activer la sous-ressource status sur une CRD ?"
    options: ["Pour chiffrer les données", "Pour séparer les écritures de spec (utilisateur) et de status (contrôleur), avec des droits RBAC distincts", "Pour que kubectl affiche des couleurs", "C'est obligatoire pour toute CRD"]
    answer: 1
    explain: "Avec la sous-ressource status, un update sur /status ne modifie pas spec et inversement. Le contrôleur reçoit le droit d'écrire le status, les utilisateurs le droit d'écrire la spec."
  - q: "Ton operator crée un Deployment pour chaque ressource Relay. Comment garantir que le Deployment est supprimé avec la ressource ?"
    options: ["Un CronJob de nettoyage", "Positionner une ownerReference vers la ressource Relay pour que le garbage collector s'en charge", "Supprimer le namespace", "Ajouter une annotation delete-me"]
    answer: 1
    explain: "Les ownerReferences laissent le garbage collector de Kubernetes supprimer les dépendants. Les finalizers servent quand il faut nettoyer des ressources externes au cluster (bucket, DNS)."
  - q: "Quel critère est le plus important avant d'adopter un operator de base de données en production ?"
    options: ["Le nombre d'étoiles GitHub", "Ses procédures documentées et testées de sauvegarde, restauration, montée de version et bascule", "Le langage dans lequel il est écrit", "La présence d'un logo"]
    answer: 1
    explain: "Un operator encode des connaissances d'exploitation. Ce qui compte, c'est qu'il gère correctement les jours difficiles : restauration, upgrade majeur, perte d'un nœud. Teste-les toi-même avant de lui confier des données."
---

## Le problème

Kubernetes sait gérer des Deployments, des Services, des PersistentVolumeClaims. Mais il ne sait pas ce qu'est « un cluster PostgreSQL avec un primaire, deux réplicas, une sauvegarde quotidienne vers S3 et une bascule automatique ». Cette connaissance vit habituellement dans la tête d'un DBA et dans des runbooks.

Le **pattern operator** propose de l'encoder en logiciel : on étend l'API Kubernetes avec un nouveau type (`Cluster`, `Certificate`, `Prometheus`), et un **contrôleur** applique en continu le savoir-faire d'exploitation pour que la réalité corresponde à la déclaration.

## Les Custom Resource Definitions

Une CRD enregistre un nouveau type de ressource auprès de l'API server. Il est alors stocké dans etcd, accessible par `kubectl`, soumis au RBAC, comme un type natif.

```yaml
apiVersion: apiextensions.k8s.io/v1
kind: CustomResourceDefinition
metadata:
  name: relays.apps.mechops.dev
spec:
  group: apps.mechops.dev
  scope: Namespaced
  names:
    kind: Relay
    plural: relays
    singular: relay
    shortNames: [rly]
  versions:
    - name: v1alpha1
      served: true
      storage: true
      subresources:
        status: {}
      additionalPrinterColumns:
        - name: Replicas
          type: integer
          jsonPath: .spec.replicas
        - name: Ready
          type: string
          jsonPath: .status.conditions[?(@.type=="Ready")].status
      schema:
        openAPIV3Schema:
          type: object
          properties:
            spec:
              type: object
              required: [version]
              properties:
                version:
                  type: string
                replicas:
                  type: integer
                  minimum: 1
                  maximum: 10
                  default: 2
            status:
              type: object
              x-kubernetes-preserve-unknown-fields: true
```

Points importants :

- Le **schéma OpenAPI** est validé par l'API server. Pour des règles plus fines, les **règles CEL** (`x-kubernetes-validations`) évitent d'écrire un webhook.
- Plusieurs **versions** peuvent être servies, une seule est la version de **stockage**. Faire évoluer un schéma entre versions demande un webhook de conversion : réfléchis à ton API avant de la publier.
- La sous-ressource **status** sépare ce que l'utilisateur demande (`spec`) de ce que le contrôleur observe (`status`).

Une ressource personnalisée se crée ensuite comme n'importe quel objet :

```yaml
apiVersion: apps.mechops.dev/v1alpha1
kind: Relay
metadata:
  name: relay-prod
  namespace: relay
spec:
  version: "1.4.0"
  replicas: 3
```

> [!NOTE]
> Une CRD seule ne fait **rien**. Elle stocke des données. C'est le contrôleur qui leur donne un comportement. Sans contrôleur, `kubectl apply` d'un `Relay` réussit et rien ne se passe.

## La boucle de réconciliation

Tout Kubernetes repose sur des contrôleurs : le contrôleur de ReplicaSet, celui des Deployments, celui des Jobs. Un operator est simplement un contrôleur de plus, qui suit le même modèle.

```text
      ┌──────────────────────────────────────────────┐
      │  watch : Relay, Deployments possédés, ...    │
      └──────────────┬───────────────────────────────┘
                     ▼
            file de travail (clé ns/nom)
                     ▼
   Reconcile(ns/nom):
     1. lire l'objet Relay (absent → rien à faire)
     2. calculer l'état désiré (Deployment, Service)
     3. créer ou mettre à jour ce qui diffère
     4. écrire status.conditions
     5. renvoyer : ok | erreur (retry avec backoff) | requeue après X
```

Les propriétés qui rendent ce modèle robuste :

- **Déclaratif et level-triggered** : la fonction `Reconcile` ne reçoit qu'une clé, pas l'événement. Elle relit l'état et converge. Un événement manqué ou un redémarrage n'ont pas d'importance.
- **Idempotence** : appeler `Reconcile` dix fois de suite doit donner le même résultat qu'une fois. Comme une tâche Ansible bien écrite.
- **Cache et informers** : le contrôleur lit dans un cache local alimenté par des *watch*, pas directement dans l'API server à chaque fois.
- **Ownership** : les objets créés portent une `ownerReference` vers la ressource parente. Le garbage collector les supprime avec elle.
- **Finalizers** : pour nettoyer une ressource **hors du cluster** (entrée DNS, bucket), on ajoute un finalizer ; l'objet n'est supprimé qu'une fois que le contrôleur l'a retiré.

## Écrire un operator

### kubebuilder et Operator SDK

**kubebuilder** (projet Kubernetes SIG) génère un projet Go basé sur `controller-runtime`. L'**Operator SDK** (Red Hat / Operator Framework) réutilise kubebuilder pour Go et ajoute des variantes **Helm** et **Ansible**, plus l'intégration avec OLM (*Operator Lifecycle Manager*).

```bash
kubebuilder init --domain mechops.dev --repo github.com/mon-pseudo/relay-operator
kubebuilder create api --group apps --version v1alpha1 --kind Relay
# édite api/v1alpha1/relay_types.go puis :
make manifests      # génère CRD et RBAC depuis les marqueurs
make install        # installe la CRD dans le cluster courant
make run            # lance le contrôleur en local contre le cluster
```

Le cœur est la méthode `Reconcile` :

```go
func (r *RelayReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
    var relay appsv1alpha1.Relay
    if err := r.Get(ctx, req.NamespacedName, &relay); err != nil {
        return ctrl.Result{}, client.IgnoreNotFound(err)
    }

    deploy := &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{
        Name: relay.Name, Namespace: relay.Namespace,
    }}
    _, err := controllerutil.CreateOrUpdate(ctx, r.Client, deploy, func() error {
        replicas := relay.Spec.Replicas
        deploy.Spec.Replicas = &replicas
        // ... sélecteurs, template de pod, image avec relay.Spec.Version
        return controllerutil.SetControllerReference(&relay, deploy, r.Scheme)
    })
    if err != nil {
        return ctrl.Result{}, err
    }

    meta.SetStatusCondition(&relay.Status.Conditions, metav1.Condition{
        Type: "Ready", Status: metav1.ConditionTrue, Reason: "Reconciled",
    })
    return ctrl.Result{}, r.Status().Update(ctx, &relay)
}
```

Les marqueurs `// +kubebuilder:rbac:...` au-dessus de la fonction génèrent le ClusterRole minimal.

> [!WARNING]
> Ne crée pas un operator pour ce qu'un chart Helm ou Kustomize fait déjà. Un operator se justifie quand il y a de la **logique d'exploitation continue** : bascule, sauvegarde, rotation, montée de version en plusieurs étapes. Sinon, tu ajoutes du code Go à maintenir pour rien.

## Operators de référence

| Operator | CRD principales | Ce qu'il automatise |
|---|---|---|
| cert-manager | `Issuer`, `ClusterIssuer`, `Certificate` | Émission et renouvellement de certificats (ACME, CA interne, Vault) |
| CloudNativePG | `Cluster`, `Backup`, `ScheduledBackup`, `Pooler` | PostgreSQL HA, réplication, bascule, sauvegardes vers stockage objet, PITR |
| Prometheus Operator | `Prometheus`, `ServiceMonitor`, `PodMonitor`, `PrometheusRule`, `Alertmanager` | Déploiement de Prometheus et génération de sa configuration de scrape |

Exemple CloudNativePG, pour donner une base à `relay` :

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: notes-db
  namespace: relay
spec:
  instances: 3
  storage:
    size: 5Gi
  backup:
    barmanObjectStore:
      destinationPath: s3://backups/notes-db
      s3Credentials:
        accessKeyId:
          name: backup-creds
          key: ACCESS_KEY_ID
        secretAccessKey:
          name: backup-creds
          key: ACCESS_SECRET_KEY
```

L'operator crée trois instances, configure la réplication en streaming, expose des Services `notes-db-rw` et `notes-db-ro`, et promeut un réplica si le primaire tombe.

> [!NOTE]
> Les versions récentes de CloudNativePG orientent les sauvegardes vers un plugin dédié (Barman Cloud). Vérifie la méthode recommandée par la documentation de la version que tu installes.

## Évaluer un operator avant de l'adopter

Un operator a des droits étendus et prend des décisions automatiques sur tes données. Avant la production :

1. **Maturité** : projet CNCF, fréquence des releases, réactivité aux CVE, mainteneurs multiples.
2. **Capacités** : le modèle de maturité de l'Operator Framework va de l'installation basique jusqu'au pilotage automatique. Vise au moins les niveaux qui couvrent upgrade, sauvegarde et restauration.
3. **RBAC** : lis le ClusterRole. Un operator qui demande `*` sur `*` est un risque.
4. **Test des jours difficiles** : supprime le primaire, restaure une sauvegarde sur un nouveau cluster, fais une montée de version majeure. Dans un cluster jetable.
5. **Désinstallation** : que deviennent tes données si tu retires la CRD ? Supprimer une CRD supprime **toutes** ses ressources.

> [!CAUTION]
> `kubectl delete crd clusters.postgresql.cnpg.io` supprime tous les objets `Cluster` du cluster, et par cascade les pods et éventuellement les PVC. Protège tes CRD critiques (RBAC, politiques d'admission) et sauvegarde-les avec Velero.

## À retenir

- Une CRD ajoute un type à l'API ; un contrôleur lui donne un comportement.
- La réconciliation est déclarative, level-triggered et idempotente : on relit l'état et on converge.
- ownerReferences pour les dépendants internes, finalizers pour le nettoyage externe.
- kubebuilder et Operator SDK génèrent l'ossature ; n'écris un operator que s'il y a une vraie logique d'exploitation.
- Avant d'adopter un operator, teste toi-même panne, restauration, upgrade et désinstallation.
