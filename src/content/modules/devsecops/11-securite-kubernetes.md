---
title: "Sécurité Kubernetes : du modèle 4C à la détection runtime"
description: "Sécuriser un cluster de bout en bout : modèle 4C, audit CIS avec kube-bench, Pod Security Standards, RBAC, NetworkPolicies, chiffrement des Secrets, journaux d'audit, contrôle d'admission, détection runtime avec Falco et posture avec Kubescape."
track: devsecops
order: 11
kind: lesson
level: expert
duration: 45
objectives:
  - "Organiser la sécurité d'un cluster selon le modèle 4C"
  - "Auditer un cluster avec kube-bench et Kubescape et prioriser les constats"
  - "Appliquer Pod Security Standards, RBAC minimal et NetworkPolicies"
  - "Configurer le chiffrement des Secrets au repos et une politique d'audit de l'API"
  - "Détecter un comportement suspect à l'exécution avec Falco"
prerequisites:
  - devsecops/10-policy-as-code
sources:
  - title: "Kyverno"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/securiser/kyverno/"
    author: "Stéphane Robert"
  - title: "Kubernetes — Security"
    url: "https://kubernetes.io/docs/concepts/security/"
  - title: "Falco — Documentation"
    url: "https://falco.org/docs/"
  - title: "CIS Kubernetes Benchmark"
    url: "https://www.cisecurity.org/benchmark/kubernetes"
  - title: "kube-bench"
    url: "https://github.com/aquasecurity/kube-bench"
videos:
  - title: "Sécurité Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=s%C3%A9curit%C3%A9+kubernetes+falco+rbac"
    lang: fr
  - title: "Kubernetes security best practices (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+security+best+practices+falco+kube-bench"
    lang: en
quiz:
  - q: "Par défaut, comment les Secrets Kubernetes sont-ils stockés dans etcd ?"
    options: ["Chiffrés en AES-256", "Encodés en base64, donc lisibles par quiconque accède à etcd ou à ses sauvegardes, sauf si le chiffrement au repos est configuré", "Hachés", "Ils ne sont pas stockés dans etcd"]
    answer: 1
    explain: "Le base64 est un encodage, pas un chiffrement. Il faut une EncryptionConfiguration (idéalement avec un fournisseur KMS) pour chiffrer au repos."
  - q: "Quel est le rôle de Falco ?"
    options: ["Scanner les images avant le déploiement", "Détecter à l'exécution des comportements suspects (shell dans un conteneur, lecture de /etc/shadow, connexion inattendue) à partir des appels système", "Chiffrer le trafic entre pods", "Gérer le RBAC"]
    answer: 1
    explain: "Falco observe les appels système via eBPF et les compare à des règles. C'est du shield-right : il détecte ce que les contrôles préventifs n'ont pas empêché."
  - q: "Un namespace porte le label pod-security.kubernetes.io/enforce=restricted. Que se passe-t-il pour un pod qui demande privileged: true ?"
    options: ["Il démarre avec un avertissement", "Il est refusé à l'admission par le contrôleur Pod Security intégré", "Il démarre mais sans réseau", "Il est muté pour retirer privileged"]
    answer: 1
    explain: "Le contrôleur Pod Security Admission, intégré à Kubernetes, refuse les pods qui ne respectent pas le niveau imposé. Les modes warn et audit, eux, laissent passer."
  - q: "Sans aucune NetworkPolicy, quel trafic est autorisé entre pods ?"
    options: ["Aucun", "Tout le trafic, entre tous les pods de tous les namespaces", "Seulement au sein d'un namespace", "Seulement vers les Services"]
    answer: 1
    explain: "Le réseau Kubernetes est plat et ouvert par défaut. Une NetworkPolicy de refus par défaut, puis des ouvertures explicites, limitent les mouvements latéraux. Le plugin CNI doit les supporter."
---

## Le problème : un cluster ouvert par défaut

Un cluster Kubernetes fraîchement installé privilégie la facilité : tous les pods peuvent se parler, les conteneurs peuvent tourner en root, les Secrets sont stockés en base64, le jeton du ServiceAccount est monté dans chaque pod, et personne ne regarde ce qui s'exécute. Un attaquant qui compromet une application (par une dépendance vulnérable, par exemple) peut alors explorer le réseau interne, lire des Secrets et parfois s'échapper vers le nœud.

## Le modèle 4C

La documentation Kubernetes organise la sécurité en quatre couches concentriques. Chaque couche dépend de celle qui l'entoure :

```text
 ┌──────────────── Cloud (ou datacenter) ─────────────────┐
 │  IAM, réseau, accès à l'API, chiffrement des disques    │
 │  ┌──────────────── Cluster ─────────────────────────┐   │
 │  │ API server, etcd, RBAC, admission, audit, réseau  │   │
 │  │  ┌──────────── Container ─────────────────────┐   │   │
 │  │  │ image minimale signée, non-root, seccomp     │   │   │
 │  │  │  ┌──────── Code ─────────────────────┐       │   │   │
 │  │  │  │ SAST, dépendances, secrets, TLS     │       │   │   │
 │  │  │  └─────────────────────────────────────┘       │   │   │
 │  │  └───────────────────────────────────────────────┘   │   │
 │  └────────────────────────────────────────────────────┘   │
 └──────────────────────────────────────────────────────────┘
```

Une application parfaitement codée dans un cluster dont l'API est exposée sur Internet sans authentification n'est pas sûre. Le code et le conteneur ont été traités dans les leçons précédentes ; on se concentre ici sur le cluster.

## Auditer : kube-bench et Kubescape

**kube-bench** vérifie la configuration des composants (API server, kubelet, etcd, contrôleurs) par rapport au **CIS Kubernetes Benchmark**. Il tourne en Job sur les nœuds :

```bash
kubectl apply -f https://raw.githubusercontent.com/aquasecurity/kube-bench/main/job.yaml
kubectl wait --for=condition=complete job/kube-bench --timeout=120s
kubectl logs job/kube-bench | grep -E '^\[(FAIL|WARN)\]' | head -20
```

Sur un service managé (EKS, AKS, GKE, Kapsule), le plan de contrôle est géré par le fournisseur : utilise le profil de benchmark correspondant et concentre-toi sur les nœuds et la configuration des workloads.

**Kubescape** (CNCF) évalue la **posture** globale : configuration des workloads, RBAC, réseau, selon plusieurs référentiels (NSA-CISA, MITRE ATT&CK, CIS) :

```bash
kubescape scan framework nsa --exclude-namespaces kube-system
kubescape scan workload deployment/relay --namespace relay
kubescape scan k8s/                       # fonctionne aussi sur des manifests en CI
```

## Le cluster : API, RBAC, admission

### L'API server

- Jamais exposée publiquement sans nécessité ; sinon, liste d'IP autorisées.
- Authentification forte (OIDC pour les humains), aucun accès anonyme.
- Les kubeconfig administrateur ne circulent pas : accès nominatif, de courte durée.

### RBAC au moindre privilège

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: relay-deployer
  namespace: relay
rules:
  - apiGroups: ["apps"]
    resources: ["deployments"]
    verbs: ["get", "list", "patch", "update"]
  - apiGroups: [""]
    resources: ["pods", "pods/log"]
    verbs: ["get", "list"]
```

Signaux d'alerte : `cluster-admin` attribué à des comptes de service applicatifs, verbes `*`, accès en lecture aux `secrets` sur tout le cluster, droit `create` sur `pods/exec`. Vérifie avec :

```bash
kubectl auth can-i --list --as=system:serviceaccount:relay:default -n relay
kubectl get clusterrolebindings -o wide | grep cluster-admin
```

Désactive le montage automatique du jeton quand l'application n'appelle pas l'API : `automountServiceAccountToken: false` sur le ServiceAccount ou le pod.

### Pod Security Standards

Kubernetes intègre un contrôleur d'admission **Pod Security** qui applique trois niveaux : `privileged` (aucune restriction), `baseline` (bloque les escalades connues), `restricted` (bonnes pratiques strictes). On l'active par labels de namespace :

```bash
kubectl label namespace relay \
  pod-security.kubernetes.io/enforce=restricted \
  pod-security.kubernetes.io/warn=restricted \
  pod-security.kubernetes.io/audit=restricted
```

Un pod compatible `restricted` ressemble à ceci :

```yaml
securityContext:
  runAsNonRoot: true
  seccompProfile:
    type: RuntimeDefault
containers:
  - name: relay
    image: ghcr.io/<pseudo>/relay@sha256:...
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
```

Pour des règles plus fines (registres autorisés, signatures, labels obligatoires), on complète avec Kyverno ou Gatekeeper, vus dans la leçon précédente.

### NetworkPolicies

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: relay
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: relay-to-postgres
  namespace: relay
spec:
  podSelector:
    matchLabels: { app: postgres }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector:
            matchLabels: { app: relay }
      ports:
        - port: 5432
```

N'oublie pas d'autoriser l'egress DNS (port 53 vers kube-dns) quand tu refuses l'egress par défaut. Le plugin CNI doit appliquer les NetworkPolicies : Calico et Cilium le font, le CNI par défaut de kind (kindnet) les supporte dans les versions récentes, flannel seul non.

## Les Secrets

Les Secrets sont encodés en **base64** dans etcd, pas chiffrés. Configure le chiffrement au repos sur l'API server :

```yaml
# /etc/kubernetes/enc/encryption-config.yaml
apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources: [secrets]
    providers:
      - kms:                       # idéal : clé maîtresse dans un KMS externe
          apiVersion: v2
          name: vault-kms
          endpoint: unix:///var/run/kms/socket.sock
      - aescbc:                    # alternative : clé locale (moins bien)
          keys:
            - name: key1
              secret: <clé de 32 octets en base64>
      - identity: {}               # permet de lire les anciens Secrets non chiffrés
```

L'API server reçoit `--encryption-provider-config=/etc/kubernetes/enc/encryption-config.yaml`. Après activation, réécris les Secrets existants pour les chiffrer : `kubectl get secrets -A -o json | kubectl replace -f -`. Sur un service managé, active l'option équivalente du fournisseur.

Le reste relève de la gestion des secrets : RBAC strict sur `secrets`, pas de Secret en clair dans Git (SOPS, External Secrets, Vault), et protection des **sauvegardes d'etcd**, qui contiennent tout.

## Les journaux d'audit

L'API server peut journaliser chaque requête : qui, quoi, quand, avec quel résultat. C'est indispensable pour enquêter.

```yaml
# /etc/kubernetes/audit-policy.yaml
apiVersion: audit.k8s.io/v1
kind: Policy
omitStages: ["RequestReceived"]
rules:
  - level: None                     # bruit inutile
    users: ["system:kube-proxy"]
    verbs: ["watch"]
  - level: Metadata                 # jamais le contenu des Secrets dans les logs
    resources:
      - group: ""
        resources: ["secrets", "configmaps"]
  - level: RequestResponse          # actions sensibles en détail
    resources:
      - group: ""
        resources: ["pods/exec", "pods/attach", "pods/portforward"]
      - group: "rbac.authorization.k8s.io"
  - level: Metadata                 # tout le reste
```

Options de l'API server : `--audit-policy-file`, `--audit-log-path`, `--audit-log-maxage`, `--audit-log-maxbackup`. Envoie ces journaux vers un stockage central (Loki, SIEM) hors de portée des administrateurs du cluster.

## Détection à l'exécution avec Falco

Les contrôles préventifs finissent par être contournés. **Falco** (CNCF, diplômé) observe les **appels système** de chaque conteneur via eBPF, les enrichit avec le contexte Kubernetes (pod, namespace, image) et les compare à des règles.

```bash
helm repo add falcosecurity https://falcosecurity.github.io/charts
helm install falco falcosecurity/falco -n falco --create-namespace \
  --set driver.kind=modern_ebpf --set tty=true
```

Une règle :

```yaml
- rule: Shell dans un conteneur relay
  desc: Un shell interactif a été lancé dans un conteneur de relay
  condition: >
    spawned_process and container
    and k8s.ns.name = "relay"
    and proc.name in (sh, bash, ash, zsh)
    and proc.tty != 0
  output: >
    Shell dans relay (user=%user.name pod=%k8s.pod.name image=%container.image.repository
    cmd=%proc.cmdline)
  priority: WARNING
  tags: [container, shell, mitre_execution]
```

```bash
kubectl -n relay exec -it deploy/relay -- sh -c 'cat /etc/shadow'
kubectl -n falco logs -l app.kubernetes.io/name=falco | grep -iE 'shell|sensitive'
```

Les règles fournies couvrent déjà les cas classiques : shell dans un conteneur, lecture de fichiers sensibles, écriture sous `/etc` ou `/bin`, connexion sortante inattendue, montage du socket Docker. **Falcosidekick** relaie les alertes vers Slack, Loki, un webhook ou un SIEM. Comme pour toute alerte, ajuste les règles pour éviter la fatigue : exceptions par image ou par namespace, priorités réalistes.

## Une démarche réaliste

1. Auditer (kube-bench, Kubescape) pour connaître la situation.
2. Fermer l'API, activer RBAC minimal, audit et chiffrement des Secrets.
3. Pod Security `baseline` partout, `restricted` sur les namespaces applicatifs.
4. NetworkPolicies de refus par défaut, ouvertures explicites.
5. Admission : registres autorisés, images signées (Kyverno).
6. Détection runtime (Falco) reliée à l'astreinte sécurité.
7. Mises à jour régulières de Kubernetes : chaque version mineure n'est maintenue qu'environ quatorze mois.

## À retenir

- Le modèle 4C : Cloud, Cluster, Container, Code ; chaque couche dépend de celle qui l'entoure.
- kube-bench audite la configuration CIS, Kubescape la posture des workloads et du RBAC.
- Pod Security `restricted`, RBAC minimal et NetworkPolicies de refus par défaut ferment l'essentiel.
- Les Secrets ne sont que du base64 : chiffrement au repos (KMS) et sauvegardes etcd protégées.
- Audit de l'API et Falco donnent la visibilité nécessaire pour détecter et enquêter.
