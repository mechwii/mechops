---
title: "Sécuriser pods et réseau : securityContext, Pod Security et NetworkPolicies"
description: "Durcir les conteneurs avec securityContext, appliquer les niveaux Pod Security Admission par namespace, cloisonner le trafic avec des NetworkPolicies en refus par défaut et contrôler les images admises."
track: kubernetes
order: 17
kind: lesson
level: avance
duration: 45
objectives:
  - "Écrire un securityContext conforme au profil restricted"
  - "Activer Pod Security Admission en mode warn, audit puis enforce sur un namespace"
  - "Mettre en place une NetworkPolicy de refus par défaut et des ouvertures explicites, DNS compris"
  - "Restreindre les images admises par politique (registres, digests, signatures)"
prerequisites:
  - kubernetes/16-rbac
sources:
  - title: "Kubernetes : les Network Policies"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/network-policies/"
    author: "Stéphane Robert"
  - title: "Kyverno sur Kubernetes"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/securiser/kyverno/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Pod Security Standards"
    url: "https://kubernetes.io/docs/concepts/security/pod-security-standards/"
  - title: "Kubernetes Docs — Network Policies"
    url: "https://kubernetes.io/fr/docs/concepts/services-networking/network-policies/"
  - title: "Kubernetes Docs — Configure a Security Context"
    url: "https://kubernetes.io/docs/tasks/configure-pod-container/security-context/"
videos:
  - title: "Kubernetes Network Policies (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+network+policy"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes Pod Security Admission (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+pod+security+admission+restricted+baseline"
    lang: en
quiz:
  - q: "Tu appliques une NetworkPolicy de refus par défaut en egress dans `relay`. relay ne joint plus postgres par son nom, même avec une règle vers postgres:5432. Pourquoi ?"
    options: ["Le Service headless est incompatible", "La résolution DNS vers CoreDNS (port 53 dans kube-system) est aussi bloquée", "Il faut redémarrer kube-proxy", "Les NetworkPolicies ne gèrent pas TCP"]
    answer: 1
    explain: "Un refus egress bloque tout, y compris le DNS. Il faut toujours ajouter une règle egress vers les pods CoreDNS en UDP et TCP 53."
  - q: "Quel label applique le profil restricted en refus sur un namespace ?"
    options: ["pod-security.kubernetes.io/enforce: restricted", "security.kubernetes.io/profile: restricted", "psp.kubernetes.io/policy: restricted", "pod-security.kubernetes.io/warn: restricted"]
    answer: 0
    explain: "enforce refuse les pods non conformes ; warn et audit se contentent d'avertir le client ou d'écrire dans le journal d'audit."
  - q: "Deux NetworkPolicies sélectionnent le même pod : l'une autorise l'ingress depuis le front, l'autre depuis Prometheus. Quel est le résultat ?"
    options: ["La plus récente gagne", "L'union : front et Prometheus sont autorisés", "L'intersection : rien n'est autorisé", "Une erreur de conflit"]
    answer: 1
    explain: "Les NetworkPolicies sont additives. Dès qu'un pod est sélectionné par au moins une politique pour une direction, seul ce qu'autorise l'union des politiques passe."
  - q: "Pourquoi `readOnlyRootFilesystem: true` casse-t-il parfois une application, et comment le corriger ?"
    options: ["Il bloque le réseau ; il faut une NetworkPolicy", "L'application écrit dans /tmp ou un cache ; on monte un emptyDir à ces emplacements", "Il désactive les logs ; il faut un sidecar", "Il est incompatible avec Python"]
    answer: 1
    explain: "Le système de fichiers de l'image devient non modifiable. On ajoute des volumes emptyDir sur les seuls chemins où l'application doit écrire."
---

## Le problème : par défaut, tout est permis

Sans configuration, un conteneur Kubernetes tourne souvent en **root**, avec les capacités Linux par défaut du runtime, un système de fichiers inscriptible, et peut joindre **n'importe quel pod du cluster**. Une faille dans `relay` (exécution de code via une dépendance vulnérable) donne alors à l'attaquant un shell root, la possibilité de télécharger des outils, et un accès réseau direct à PostgreSQL et à tous les services internes. La sécurité des pods consiste à **réduire le rayon d'explosion** : même compromis, le conteneur ne peut presque rien faire.

## Durcir le conteneur : securityContext

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  namespace: relay
spec:
  # ...
  template:
    spec:
      automountServiceAccountToken: false
      securityContext:                       # niveau pod
        runAsNonRoot: true
        runAsUser: 10001
        runAsGroup: 10001
        fsGroup: 10001
        seccompProfile:
          type: RuntimeDefault               # filtre d'appels système du runtime
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:1.1.0
          securityContext:                   # niveau conteneur
            allowPrivilegeEscalation: false  # pas de setuid/sudo
            readOnlyRootFilesystem: true
            privileged: false
            capabilities:
              drop: ["ALL"]
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir:
            sizeLimit: 64Mi
```

| Champ | Effet |
|---|---|
| `runAsNonRoot: true` | Le kubelet refuse de démarrer un conteneur dont l'utilisateur effectif est 0 |
| `runAsUser` / `runAsGroup` | Fixe l'UID et le GID, indépendamment du `USER` de l'image |
| `allowPrivilegeEscalation: false` | Active `no_new_privs` : un binaire setuid ne donne pas plus de droits |
| `capabilities.drop: ["ALL"]` | Retire toutes les capacités (`NET_RAW`, `CHOWN`…) ; ajoute seulement `NET_BIND_SERVICE` si l'application écoute sous 1024 |
| `readOnlyRootFilesystem: true` | Impossible de modifier l'image ou d'y déposer un outil ; `emptyDir` pour les chemins à écrire |
| `seccompProfile: RuntimeDefault` | Bloque les appels système rarement utiles et souvent exploités |
| `privileged: true` | À proscrire : accès complet au nœud |

> [!TIP]
> Avec `runAsNonRoot: true` et une image dont le `USER` est un **nom** (`USER app`) plutôt qu'un UID, le kubelet ne peut pas vérifier que ce n'est pas root et refuse le pod. Utilise un UID numérique dans le Dockerfile (`USER 10001`) ou `runAsUser`.

## Pod Security Admission

Les **Pod Security Standards** définissent trois profils :

| Profil | Pour qui | Ce qu'il interdit notamment |
|---|---|---|
| `privileged` | Composants système (CNI, CSI, agents) | Rien |
| `baseline` | Charges ordinaires, migration facile | `privileged`, `hostNetwork`/`hostPID`/`hostIPC`, `hostPath`, hostPorts, capacités ajoutées hors liste |
| `restricted` | Cible pour toutes les applications | Tout ce que baseline interdit, plus : `runAsNonRoot` obligatoire, `allowPrivilegeEscalation: false`, `drop: ALL`, seccomp `RuntimeDefault` ou `Localhost`, types de volumes limités |

Le contrôleur d'admission **Pod Security Admission**, intégré à l'API server (il remplace les PodSecurityPolicies supprimées en 1.25), applique ces profils selon des **labels de namespace**, avec trois modes :

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: relay
  labels:
    pod-security.kubernetes.io/enforce: restricted       # refuse les pods non conformes
    pod-security.kubernetes.io/enforce-version: latest
    pod-security.kubernetes.io/warn: restricted          # avertit le client (kubectl)
    pod-security.kubernetes.io/audit: restricted         # annote le journal d'audit
```

Démarche de migration sans casse :

```bash
# 1. Que se passerait-il ? (dry-run côté serveur, aucun changement)
kubectl label --dry-run=server --overwrite ns relay pod-security.kubernetes.io/enforce=restricted
# Warning: existing pods in namespace "relay" violate the new PodSecurity enforce level...

# 2. Avertir d'abord
kubectl label --overwrite ns relay pod-security.kubernetes.io/warn=restricted

# 3. Corriger les manifestes, puis appliquer
kubectl label --overwrite ns relay pod-security.kubernetes.io/enforce=restricted
```

> [!WARNING]
> PSA vérifie les **pods**. Un Deployment non conforme est accepté (avec un avertissement en mode warn), mais son ReplicaSet n'arrivera pas à créer les pods : l'erreur `violates PodSecurity "restricted:latest"` apparaît dans `kubectl describe rs`, pas dans `kubectl apply`.

## NetworkPolicies : cloisonner le trafic

Par défaut, le réseau des pods est **plat** : tout pod joint tout pod. Une **NetworkPolicy** (`networking.k8s.io/v1`) sélectionne des pods et liste ce qui leur est autorisé en entrée (`ingress`) et en sortie (`egress`).

Les règles du jeu :

- Un pod non sélectionné par aucune politique accepte tout.
- Dès qu'une politique le sélectionne pour une direction, **tout ce qui n'est pas explicitement autorisé** dans cette direction est refusé.
- Les politiques sont **additives** : l'union des autorisations s'applique.
- Elles sont appliquées par le **CNI** : Calico, Cilium, Antrea, et kindnet dans les versions récentes de kind. Flannel seul ne les applique pas : la politique est acceptée mais sans effet.

### Refus par défaut

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: relay
spec:
  podSelector: {}               # tous les pods du namespace
  policyTypes: ["Ingress", "Egress"]
```

### Rouvrir le DNS

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-dns
  namespace: relay
spec:
  podSelector: {}
  policyTypes: ["Egress"]
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
          podSelector:
            matchLabels:
              k8s-app: kube-dns
      ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
```

### Ouvrir les flux de l'application

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: relay-ingress-from-traefik
  namespace: relay
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: relay
  policyTypes: ["Ingress"]
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: traefik
      ports:
        - protocol: TCP
          port: 8080            # port du CONTENEUR, pas du Service
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: relay-to-postgres
  namespace: relay
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: relay
  policyTypes: ["Egress"]
  egress:
    - to:
        - podSelector:
            matchLabels:
              app.kubernetes.io/name: postgres
      ports:
        - protocol: TCP
          port: 5432
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: postgres-from-relay
  namespace: relay
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: postgres
  policyTypes: ["Ingress"]
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app.kubernetes.io/name: relay
        - podSelector:
            matchLabels:
              app.kubernetes.io/name: pg-backup
      ports:
        - protocol: TCP
          port: 5432
```

> [!CAUTION]
> Piège classique de YAML : dans `from`, deux éléments de liste (`- namespaceSelector` puis `- podSelector`) font un **OU** ; un seul élément contenant les deux sélecteurs fait un **ET**. La politique `allow-dns` ci-dessus utilise le ET : « les pods kube-dns DU namespace kube-system ». Un tiret de trop ouvre l'accès à tout kube-system ou à tous les pods kube-dns de n'importe quel namespace.

Tester :

```bash
kubectl get networkpolicy -n relay
kubectl run t --image=busybox:1.36 --rm -it --restart=Never -n relay -- \
  sh -c 'nc -zv -w 2 postgres 5432; wget -qO- -T 2 http://relay/healthz'
```

Le pod `t` n'a aucun label autorisé : la connexion vers postgres doit échouer.

Les NetworkPolicies standard s'arrêtent aux couches 3 et 4 (IP, ports). Les CNI avancés proposent leurs propres CRD : `CiliumNetworkPolicy` (règles HTTP, noms DNS en egress), `GlobalNetworkPolicy` de Calico (politiques de niveau cluster). Le projet Kubernetes travaille aussi sur les **AdminNetworkPolicy**, posées par les administrateurs au-dessus des politiques des équipes.

## Contrôler les images admises

Un cluster durci n'exécute que des images de confiance :

- **Registres autorisés** : uniquement `ghcr.io/<organisation>/` et un miroir interne.
- **Références immuables** : interdire `latest`, exiger un digest `@sha256:`.
- **Signatures** : n'admettre que les images signées par ta CI (cosign, Sigstore) et accompagnées d'un SBOM ou d'une attestation de provenance.
- **Vulnérabilités** : bloquer au pipeline (Trivy, Grype) plutôt qu'à l'admission.

Kubernetes fournit nativement **ValidatingAdmissionPolicy** (règles en CEL, stable depuis 1.30) pour les vérifications simples. Pour les signatures et les mutations, on installe un moteur de politiques : **Kyverno** (politiques en YAML) ou **OPA Gatekeeper** (Rego).

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: restrict-image-registries
spec:
  validationFailureAction: Enforce
  background: true
  rules:
    - name: allowed-registries
      match:
        any:
          - resources:
              kinds: ["Pod"]
              namespaces: ["relay"]
      validate:
        message: "Images autorisées : ghcr.io/<pseudo>/ uniquement, sans tag latest."
        pattern:
          spec:
            containers:
              - image: "ghcr.io/<pseudo>/* & !*:latest"
```

La piste DevSecOps détaille Kyverno, la vérification de signatures cosign et la chaîne d'approvisionnement.

## À retenir

- Le securityContext type : non-root avec UID numérique, `allowPrivilegeEscalation: false`, `drop: ALL`, rootfs en lecture seule, seccomp `RuntimeDefault`.
- Pod Security Admission s'active par labels de namespace ; passe par `warn` et un dry-run serveur avant `enforce: restricted`.
- NetworkPolicy : refus par défaut, puis ouvertures explicites, sans oublier le DNS ; elles exigent un CNI qui les applique.
- Dans `from`/`to`, un tiret de plus transforme un ET en OU.
- Les images admises se contrôlent par politique : registres, digests, signatures (ValidatingAdmissionPolicy, Kyverno, Gatekeeper).
