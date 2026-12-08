---
title: "RBAC : qui a le droit de faire quoi dans le cluster"
description: "Authentification et autorisation, utilisateurs, groupes et ServiceAccounts, Role, ClusterRole et leurs bindings, jetons projetés, kubectl auth can-i et les permissions qui mènent à l'escalade."
track: kubernetes
order: 16
kind: lesson
level: avance
duration: 45
objectives:
  - "Distinguer authentification, autorisation et admission dans le traitement d'une requête"
  - "Écrire Role, ClusterRole, RoleBinding et ClusterRoleBinding au moindre privilège"
  - "Configurer un ServiceAccount et ses jetons pour une application ou une CI"
  - "Vérifier des permissions avec kubectl auth can-i et l'impersonation"
  - "Repérer les permissions qui permettent une escalade de privilèges"
prerequisites:
  - kubernetes/14-namespaces-quotas
sources:
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Using RBAC Authorization"
    url: "https://kubernetes.io/docs/reference/access-authn-authz/rbac/"
  - title: "Kubernetes Docs — Service Accounts"
    url: "https://kubernetes.io/docs/concepts/security/service-accounts/"
  - title: "Kubernetes Docs — RBAC Good Practices"
    url: "https://kubernetes.io/docs/concepts/security/rbac-good-practices/"
  - title: "Kubernetes Docs — Certificates and Certificate Signing Requests"
    url: "https://kubernetes.io/docs/reference/access-authn-authz/certificate-signing-requests/"
videos:
  - title: "Kubernetes RBAC (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+rbac+role+rolebinding"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes RBAC explained (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+rbac+explained+serviceaccount+role"
    lang: en
quiz:
  - q: "Un RoleBinding dans le namespace `relay` référence le ClusterRole `view`. Quelle est la portée des droits accordés ?"
    options: ["Tout le cluster", "Uniquement le namespace relay", "Aucun droit : il faut un ClusterRoleBinding", "Les namespaces relay et default"]
    answer: 1
    explain: "C'est le binding qui fixe la portée. Un RoleBinding vers un ClusterRole réutilise la liste de règles, mais seulement dans son namespace."
  - q: "Comment Kubernetes stocke-t-il les utilisateurs humains ?"
    options: ["Dans des objets User", "Il ne les stocke pas : l'identité vient d'un certificat, d'un jeton OIDC ou d'un webhook", "Dans etcd sous /users", "Dans le kubeconfig du control plane"]
    answer: 1
    explain: "Il n'existe pas d'objet User. Le nom et les groupes sont extraits de l'authentification (CN et O d'un certificat, claims OIDC). Seuls les ServiceAccounts sont des objets."
  - q: "Laquelle de ces permissions, donnée dans un namespace, permet de lire tous les Secrets de ce namespace même sans `get secrets` ?"
    options: ["list configmaps", "create pods", "get services", "watch events"]
    answer: 1
    explain: "Qui peut créer un pod peut y monter n'importe quel Secret du namespace, ou utiliser n'importe quel ServiceAccount, et donc hériter de ses droits."
  - q: "Depuis Kubernetes 1.24, comment un pod obtient-il son jeton de ServiceAccount ?"
    options: ["Via un Secret créé automatiquement et sans expiration", "Via un jeton projeté, à durée limitée et lié au pod, renouvelé par le kubelet", "Il n'en a plus", "Via le kubeconfig du nœud"]
    answer: 1
    explain: "Les Secrets de jeton permanents ne sont plus créés automatiquement. Le kubelet monte un jeton obtenu par l'API TokenRequest, avec audience et expiration, invalidé à la suppression du pod."
---

## Le problème : tout le monde est cluster-admin

Sur un cluster neuf, le kubeconfig que tu utilises est **cluster-admin** : il peut tout faire, y compris supprimer `kube-system`. Si ce fichier est partagé avec l'équipe, copié dans la CI et monté dans un pod d'outillage, une seule fuite donne le cluster entier. Et une application compromise qui tourne avec un ServiceAccount trop large devient un point d'entrée vers tous les Secrets. Le contrôle d'accès basé sur les rôles (**RBAC**) permet de donner à chacun exactement ce dont il a besoin.

## Le trajet d'une requête

```text
requête ─▶ 1. Authentification  « qui es-tu ? »          ─▶ user + groupes
          2. Autorisation       « en as-tu le droit ? »    ─▶ RBAC (+ Node authorizer, webhooks)
          3. Admission          « l'objet est-il acceptable ? » ─▶ quotas, Pod Security, Kyverno
          4. Persistance etcd
```

Une erreur `401 Unauthorized` est un échec d'**authentification** (certificat expiré, jeton invalide). Une erreur `403 Forbidden` est un refus d'**autorisation** : tu es reconnu, mais sans le droit.

## L'authentification

Kubernetes ne stocke **aucun utilisateur humain**. L'identité provient de :

| Méthode | Identité extraite | Usage |
|---|---|---|
| Certificat client X.509 | `CN` = nom, `O` = groupes | Administrateurs, composants, kubeconfig de kind et kubeadm |
| Jeton OIDC | Claims (`email`, `groups`) | Humains via un fournisseur d'identité (Keycloak, Entra ID, Google, Dex) |
| Jeton de ServiceAccount | `system:serviceaccount:<ns>:<nom>` | Pods, CI, outils |
| Webhook | Ce que renvoie le service | Intégrations des clouds (IAM) |

```bash
kubectl auth whoami      # qui suis-je pour l'API ?
```

> [!WARNING]
> Un certificat client ne peut pas être révoqué individuellement par Kubernetes : tant qu'il n'expire pas et que la CA est valide, il fonctionne. Pour les humains, préfère OIDC (jetons courts, désactivation centralisée). Le kubeconfig d'administration de kubeadm (groupe `kubeadm:cluster-admins`) doit rester un accès de secours.

Pour l'examen CKA, sache créer un utilisateur par certificat :

```bash
openssl genrsa -out alice.key 2048
openssl req -new -key alice.key -out alice.csr -subj "/CN=alice/O=team-relay"
cat <<EOF | kubectl apply -f -
apiVersion: certificates.k8s.io/v1
kind: CertificateSigningRequest
metadata:
  name: alice
spec:
  request: $(base64 < alice.csr | tr -d '\n')
  signerName: kubernetes.io/kube-apiserver-client
  expirationSeconds: 86400
  usages: ["client auth"]
EOF
kubectl certificate approve alice
kubectl get csr alice -o jsonpath='{.status.certificate}' | base64 -d > alice.crt
kubectl config set-credentials alice --client-key=alice.key --client-certificate=alice.crt --embed-certs
kubectl config set-context alice@mechops --cluster=kind-mechops --user=alice --namespace=relay
```

## Les quatre objets RBAC

| Objet | Portée | Contient |
|---|---|---|
| `Role` | Un namespace | Des règles (groupes d'API, ressources, verbes) |
| `ClusterRole` | Cluster | Les mêmes règles, réutilisables partout, plus les ressources de niveau cluster |
| `RoleBinding` | Un namespace | Lie un Role **ou un ClusterRole** à des sujets, **dans ce namespace** |
| `ClusterRoleBinding` | Cluster | Lie un ClusterRole à des sujets **dans tous les namespaces** |

RBAC est **additif** : il n'existe pas de règle de refus. Sans règle qui l'autorise, une action est interdite.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: relay-deployer
  namespace: relay
rules:
  - apiGroups: ["apps"]
    resources: ["deployments"]
    verbs: ["get", "list", "watch", "update", "patch"]
  - apiGroups: ["apps"]
    resources: ["deployments/scale"]            # sous-ressource
    verbs: ["update", "patch"]
  - apiGroups: [""]                             # "" = groupe core
    resources: ["pods", "pods/log"]
    verbs: ["get", "list", "watch"]
  - apiGroups: [""]
    resources: ["configmaps"]
    resourceNames: ["relay-config"]             # un objet précis
    verbs: ["get", "update", "patch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: relay-deployer
  namespace: relay
subjects:
  - kind: Group
    name: team-relay
    apiGroup: rbac.authorization.k8s.io
  - kind: ServiceAccount
    name: ci-deployer
    namespace: relay
roleRef:
  kind: Role
  name: relay-deployer
  apiGroup: rbac.authorization.k8s.io
```

Les verbes : `get`, `list`, `watch`, `create`, `update`, `patch`, `delete`, `deletecollection`, plus des verbes spéciaux (`bind`, `escalate`, `impersonate`, `use`). Les sous-ressources s'écrivent `pods/log`, `pods/exec`, `pods/portforward`, `deployments/scale`.

> [!NOTE]
> Le `roleRef` d'un binding est **immuable**. Pour changer de rôle, supprime et recrée le binding. `kubectl create rolebinding ... --dry-run=client -o yaml` génère le squelette.

### Les ClusterRoles prêts à l'emploi

`cluster-admin` (tout), `admin` (tout dans un namespace, y compris RBAC du namespace), `edit` (lecture-écriture sans RBAC), `view` (lecture sans Secrets). Le motif le plus courant : un **RoleBinding** vers `edit` ou `view` pour le groupe d'une équipe dans ses namespaces.

```bash
kubectl create rolebinding team-relay-edit --clusterrole=edit --group=team-relay -n relay
```

Les ClusterRoles agrégés (`aggregationRule`) permettent d'étendre `view`, `edit` ou `admin` : une CRD installée par un operator peut ajouter ses ressources aux rôles standards via un label `rbac.authorization.k8s.io/aggregate-to-edit: "true"`.

## ServiceAccounts

Un **ServiceAccount** est l'identité d'un processus : un pod, un pipeline, un operator. Chaque namespace a un ServiceAccount `default`, utilisé par les pods qui n'en précisent pas.

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: relay
  namespace: relay
automountServiceAccountToken: false      # relay n'appelle pas l'API Kubernetes
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  namespace: relay
spec:
  # ...
  template:
    spec:
      serviceAccountName: relay
      automountServiceAccountToken: false
```

> [!TIP]
> La plupart des applications n'appellent jamais l'API Kubernetes. Pour elles, un ServiceAccount dédié sans aucun binding et sans jeton monté est le bon choix : une compromission du pod ne donne alors aucun accès à l'API.

### Les jetons

Depuis Kubernetes 1.24, aucun Secret de jeton permanent n'est créé automatiquement. Le kubelet monte dans `/var/run/secrets/kubernetes.io/serviceaccount/token` un **jeton projeté** : signé par l'API server, avec une audience, une expiration (une heure par défaut côté kubelet, renouvelé automatiquement) et lié au pod (invalide dès que le pod est supprimé).

```bash
kubectl create token ci-deployer -n relay --duration=1h      # jeton court pour un test ou une CI
```

Pour une CI externe, préfère la **fédération d'identité** (OIDC de GitHub Actions ou GitLab vers l'IAM du cloud) à un jeton longue durée. Un jeton permanent ne se crée plus qu'explicitement, via un Secret de type `kubernetes.io/service-account-token` annoté du nom du ServiceAccount : à réserver aux cas sans alternative.

## Vérifier les droits

```bash
kubectl auth can-i create deployments -n relay
kubectl auth can-i '*' '*'                                      # suis-je admin ?
kubectl auth can-i --list -n relay                              # tout ce que je peux faire
kubectl auth can-i get secrets -n relay --as alice
kubectl auth can-i get secrets -n relay --as alice --as-group team-relay
kubectl auth can-i patch deployments -n relay \
  --as system:serviceaccount:relay:ci-deployer
kubectl get pods -n relay --as system:serviceaccount:relay:relay   # tester pour de vrai
```

`--as` utilise l'**impersonation** : tu dois toi-même avoir le verbe `impersonate`, ce qui est le cas de cluster-admin.

## Les permissions dangereuses

Certaines permissions, en apparence anodines, permettent de devenir administrateur :

| Permission | Pourquoi c'est dangereux |
|---|---|
| `create pods` (ou Deployments, Jobs…) | Monter n'importe quel Secret, utiliser n'importe quel ServiceAccount du namespace, voire un `hostPath` sans Pod Security |
| `get`/`list`/`watch secrets` | Lire les jetons et mots de passe ; `list` suffit à obtenir le contenu |
| `bind`, `escalate` sur les rôles | Accorder des droits qu'on n'a pas |
| `impersonate` | Agir en tant que n'importe qui, y compris un admin |
| `create` sur `serviceaccounts/token` | Fabriquer des jetons pour d'autres identités |
| `update nodes`, `nodes/proxy` | Agir sur les kubelets |
| `*` sur `*` | cluster-admin déguisé |
| Webhooks d'admission (`mutatingwebhookconfigurations`) | Modifier tous les objets créés dans le cluster |

Règles pratiques :

1. Lier des **groupes**, pas des individus : les arrivées et départs se gèrent dans l'annuaire.
2. Préférer `RoleBinding` à `ClusterRoleBinding`.
3. Jamais de jokers `*` sur les ressources ou les verbes en dehors des rôles d'administration.
4. Un ServiceAccount par application, sans jeton monté si inutile.
5. Auditer régulièrement : `kubectl get clusterrolebindings -o wide | grep cluster-admin`, et des outils comme `rbac-tool` ou `kubectl-who-can`.

## À retenir

- 401 = authentification, 403 = autorisation ; les humains viennent de certificats ou d'OIDC, seuls les ServiceAccounts sont des objets.
- Role/ClusterRole décrivent des règles, les bindings en fixent la portée ; un RoleBinding vers un ClusterRole reste limité à son namespace.
- RBAC est additif, sans refus explicite ; commence à zéro et ajoute.
- Jetons projetés à durée limitée ; `automountServiceAccountToken: false` pour les applications qui n'appellent pas l'API.
- `create pods`, `list secrets`, `bind`, `escalate` et `impersonate` sont des chemins d'escalade : à surveiller de près.
