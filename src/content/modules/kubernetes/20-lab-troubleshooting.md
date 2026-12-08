---
title: "Lab — Dépanner un cluster : huit pannes à diagnostiquer"
description: "Huit manifestes cassés à réparer méthodiquement : CrashLoopBackOff, ImagePullBackOff, Pending par ressources et par taint, readiness en échec, sélecteur de Service, NetworkPolicy bloquante et RBAC forbidden."
track: kubernetes
order: 20
kind: lab
level: expert
duration: 120
objectives:
  - "Appliquer une méthode de diagnostic systématique, du statut aux événements puis aux logs"
  - "Lire les logs du conteneur précédent et les événements pour expliquer un redémarrage"
  - "Interpréter les messages FailedScheduling du scheduler"
  - "Déboguer un pod en cours d'exécution avec un conteneur éphémère et une copie modifiée"
  - "Diagnostiquer les pannes réseau (sélecteur, NetworkPolicy) et d'autorisation (RBAC)"
prerequisites:
  - kubernetes/17-securite-pods-reseau
  - kubernetes/16-rbac
environment:
  name: "Cluster kind `mechops` du lab 02, image relay chargée (lab 06)"
  url: "https://killercoda.com/playgrounds/scenario/kubernetes"
  note: "Gratuit. Sur Killercoda, remplace l'image relay par python:3.12-slim dans le scénario 1, et adapte les noms de nœuds du scénario 4 (kubectl get nodes)."
tasks:
  - title: "Mettre en place le namespace panne et appliquer les huit manifestes cassés"
  - title: "Scénarios 1 et 2 : CrashLoopBackOff et ImagePullBackOff"
  - title: "Scénarios 3 et 4 : pods Pending (ressources, taint)"
  - title: "Scénario 5 : readiness en échec, diagnostiquée avec un conteneur éphémère"
  - title: "Scénario 6 : Service sans endpoints"
  - title: "Scénario 7 : NetworkPolicy qui bloque le trafic"
  - title: "Scénario 8 : ServiceAccount en 403 Forbidden"
  - title: "Rédiger une fiche réflexe de dépannage dans devops-journey"
quiz:
  - q: "Un pod redémarre en boucle. Quelle commande montre la cause de son DERNIER arrêt ?"
    options: ["kubectl logs pod", "kubectl logs pod --previous, complété par lastState dans kubectl describe", "kubectl get events -A", "kubectl top pod"]
    answer: 1
    explain: "Les logs courants sont ceux du conteneur qui vient de redémarrer. --previous montre la sortie du conteneur mort, et lastState donne le code de sortie et la raison (Error, OOMKilled)."
  - q: "FailedScheduling indique `0/3 nodes are available: 1 node(s) had untolerated taint, 2 node(s) didn't match Pod's node affinity/selector`. Que comprends-tu ?"
    options: ["Le cluster manque de mémoire", "Le seul nœud qui correspond au nodeSelector porte une taint que le pod ne tolère pas", "L'image est introuvable", "Le scheduler est en panne"]
    answer: 1
    explain: "Le message liste, pour chaque nœud, la raison de son exclusion. Deux sont exclus par le sélecteur, le troisième par sa taint : il faut une toleration ou retirer la taint."
  - q: "Pourquoi utiliser `kubectl debug --copy-to` plutôt qu'un conteneur éphémère pour un pod en CrashLoopBackOff ?"
    options: ["C'est plus rapide", "Le conteneur principal meurt en continu ; une copie dont on remplace la commande par un shell reste en vie pour inspecter l'image", "Les conteneurs éphémères n'existent pas", "Pour garder les logs"]
    answer: 1
    explain: "Un conteneur éphémère s'attache à un pod existant, mais le conteneur cible redémarre sans cesse. Une copie avec une commande modifiée permet d'explorer l'image et de lancer l'application à la main."
  - q: "Un client reçoit 403 Forbidden en interrogeant l'API depuis un pod. Quelle commande confirme le diagnostic sans exécuter le pod ?"
    options: ["kubectl logs", "kubectl auth can-i list pods -n panne --as system:serviceaccount:panne:reporter", "kubectl describe sa reporter", "kubectl get rolebindings"]
    answer: 1
    explain: "auth can-i avec impersonation répond exactement à la question « ce ServiceAccount a-t-il ce droit ? ». describe et get montrent les objets, pas le résultat de l'évaluation."
sources:
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Préparer la certification CKA"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/certifications/cka/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Troubleshooting Applications"
    url: "https://kubernetes.io/docs/tasks/debug/debug-application/"
  - title: "Kubernetes Docs — Debug Running Pods (ephemeral containers)"
    url: "https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/"
  - title: "Linux Foundation — Certified Kubernetes Administrator (CKA)"
    url: "https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/"
videos:
  - title: "Debug Kubernetes : méthode de diagnostic (recherche)"
    url: "https://www.youtube.com/results?search_query=kubernetes+troubleshooting+crashloopbackoff+pending+fran%C3%A7ais"
    lang: fr
  - title: "CKA troubleshooting practice (search)"
    url: "https://www.youtube.com/results?search_query=kodekloud+cka+troubleshooting"
    channel: "KodeKloud"
    lang: en
---

## Contexte

Les pannes Kubernetes ressemblent toutes à « ça ne marche pas » vu de loin, et presque toutes se diagnostiquent avec les mêmes cinq commandes appliquées dans le bon ordre. Ce lab te donne huit manifestes cassés, chacun avec une panne réaliste. Pour chacun : observe le symptôme, formule une hypothèse **à partir d'une preuve** (un événement, une ligne de log), corrige, vérifie. Ne regarde la solution qu'après avoir trouvé, ou après 15 minutes de recherche honnête.

> [!IMPORTANT]
> C'est l'exercice qui pèse le plus à l'examen CKA (*Troubleshooting*, environ 30 % de la note). Chronomètre-toi : vise moins de 5 minutes par panne.

### La méthode

```text
1. Statut       kubectl get pods -o wide                 → quel état ? combien de redémarrages ? quel nœud ?
2. Détail       kubectl describe pod <pod>               → conditions, état des conteneurs, Events en bas
3. Événements   kubectl get events --sort-by=.lastTimestamp
4. Logs         kubectl logs <pod> [-c conteneur] [--previous]
5. Intérieur    kubectl exec / kubectl debug             → réseau, fichiers, processus
6. Dépendances  Service → EndpointSlices → NetworkPolicy → DNS → RBAC
```

| Symptôme | Regarde d'abord |
|---|---|
| `Pending` | Events `FailedScheduling` (ressources, taints, affinités, PVC) |
| `ErrImagePull`, `ImagePullBackOff` | Events `Failed to pull image` (nom, tag, authentification) |
| `CrashLoopBackOff`, `Error` | `logs --previous`, `lastState` (code de sortie, OOMKilled) |
| `CreateContainerConfigError` | ConfigMap ou Secret référencé manquant |
| `Running` mais `0/1` | Readiness probe dans les Events |
| Tout est Ready mais pas de réponse | EndpointSlices, sélecteur, targetPort, NetworkPolicy |
| `Forbidden` | `kubectl auth can-i ... --as` |

## Étape 0 — Mise en place

```bash
kubectl config use-context kind-mechops
kubectl create namespace panne
kubectl config set-context --current --namespace=panne
mkdir -p ~/code/devops-journey/kubernetes/troubleshooting && cd ~/code/devops-journey/kubernetes/troubleshooting

# Préparation du scénario 4 (nœud étiqueté ssd mais en maintenance)
kubectl label node mechops-worker2 disktype=ssd --overwrite
kubectl taint node mechops-worker2 maintenance=true:NoSchedule --overwrite
```

Crée les fichiers suivants (remplace `<pseudo>`), puis applique-les tous d'un coup. **Ne lis pas les manifestes en détail à l'avance** : pars des symptômes, comme en astreinte.

```yaml
# 01-crash.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: crash
spec:
  replicas: 1
  selector:
    matchLabels: { app: crash }
  template:
    metadata:
      labels: { app: crash }
    spec:
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:1.1.0
          command: ["python", "-m", "relai"]
```

```yaml
# 02-image.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: image
spec:
  replicas: 1
  selector:
    matchLabels: { app: image }
  template:
    metadata:
      labels: { app: image }
    spec:
      containers:
        - name: web
          image: nginx:1.27-alpne
```

```yaml
# 03-greedy.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: greedy
spec:
  replicas: 1
  selector:
    matchLabels: { app: greedy }
  template:
    metadata:
      labels: { app: greedy }
    spec:
      containers:
        - name: web
          image: nginx:alpine
          resources:
            requests:
              cpu: 250m
              memory: 64Gi
```

```yaml
# 04-ssd.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ssd
spec:
  replicas: 1
  selector:
    matchLabels: { app: ssd }
  template:
    metadata:
      labels: { app: ssd }
    spec:
      nodeSelector:
        disktype: ssd
      containers:
        - name: web
          image: nginx:alpine
```

```yaml
# 05-notready.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: notready
spec:
  replicas: 2
  selector:
    matchLabels: { app: notready }
  template:
    metadata:
      labels: { app: notready }
    spec:
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:1.1.0
          ports:
            - containerPort: 8080
          readinessProbe:
            httpGet: { path: /ready, port: 8080 }
            periodSeconds: 5
```

```yaml
# 06-selector.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 2
  selector:
    matchLabels: { app.kubernetes.io/name: api }
  template:
    metadata:
      labels: { app.kubernetes.io/name: api, tier: backend }
    spec:
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:1.1.0
          ports:
            - name: http
              containerPort: 8080
          readinessProbe:
            httpGet: { path: /readyz, port: http }
---
apiVersion: v1
kind: Service
metadata:
  name: api
spec:
  selector:
    app: api
  ports:
    - port: 80
      targetPort: http
```

```yaml
# 07-netpol.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: backend
spec:
  replicas: 1
  selector:
    matchLabels: { app: backend }
  template:
    metadata:
      labels: { app: backend }
    spec:
      containers:
        - name: web
          image: nginx:alpine
          ports:
            - containerPort: 80
---
apiVersion: v1
kind: Service
metadata:
  name: backend
spec:
  selector: { app: backend }
  ports:
    - port: 80
---
apiVersion: v1
kind: Pod
metadata:
  name: frontend
  labels: { app: frontend }
spec:
  containers:
    - name: client
      image: busybox:1.36
      command: ["sh", "-c", "while true; do wget -qO- -T 2 http://backend >/dev/null && echo OK || echo ECHEC; sleep 5; done"]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-ingress
spec:
  podSelector: {}
  policyTypes: ["Ingress"]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: backend-from-frontend
spec:
  podSelector:
    matchLabels: { app: backend }
  ingress:
    - from:
        - podSelector:
            matchLabels: { role: frontend }
      ports:
        - port: 80
```

```yaml
# 08-rbac.yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: reporter
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: pod-reader
rules:
  - apiGroups: [""]
    resources: ["pod"]
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: reporter-pod-reader
subjects:
  - kind: ServiceAccount
    name: reporter
    namespace: panne
roleRef:
  kind: Role
  name: pod-reader
  apiGroup: rbac.authorization.k8s.io
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: reporter
spec:
  replicas: 1
  selector:
    matchLabels: { app: reporter }
  template:
    metadata:
      labels: { app: reporter }
    spec:
      serviceAccountName: reporter
      containers:
        - name: client
          image: curlimages/curl:8.10.1
          command:
            - sh
            - -c
            - |
              SA=/var/run/secrets/kubernetes.io/serviceaccount
              while true; do
                code=$(curl -s -o /tmp/out -w '%{http_code}' --cacert $SA/ca.crt \
                  -H "Authorization: Bearer $(cat $SA/token)" \
                  https://kubernetes.default.svc/api/v1/namespaces/panne/pods)
                echo "$(date +%T) HTTP $code"; [ "$code" = 200 ] || head -c 300 /tmp/out; echo
                sleep 10
              done
```

```bash
kubectl apply -f .
kubectl get pods -o wide
```

> [!NOTE]
> Le scénario 7 suppose un CNI qui applique les NetworkPolicies. Les versions récentes de kind (kindnet) le font. Vérifie : si `frontend` affiche OK alors que la politique est en place, ton CNI les ignore ; recrée le cluster avec une version récente de kind ou installe Calico.

## Étape 1 — CrashLoopBackOff

```bash
kubectl get pods -l app=crash
kubectl describe pod -l app=crash | grep -A6 -E 'State:|Last State:'
kubectl logs deploy/crash --previous
```

Pour explorer l'image alors que le conteneur meurt en boucle, crée une copie du pod dont la commande est remplacée par un shell :

```bash
POD=$(kubectl get pod -l app=crash -o name | head -1)
kubectl debug $POD -it --copy-to=crash-debug --container=relay -- sh
# dans le conteneur :
python -c "import relay; print(relay.__file__)"
ls /app
exit
kubectl delete pod crash-debug
```

<details>
<summary>Solution 1</summary>

`lastState` montre `Terminated, Reason: Error, Exit Code: 1`, et `logs --previous` affiche `No module named relai`. La commande contient une faute de frappe.

```bash
kubectl patch deploy crash --type=json -p='[{"op":"replace","path":"/spec/template/spec/containers/0/command","value":["python","-m","relay"]}]'
kubectl rollout status deploy/crash
```

Corrige aussi `01-crash.yaml`. Autres causes fréquentes de CrashLoopBackOff : variable obligatoire absente, fichier de config introuvable, port déjà utilisé, `OOMKilled` (code 137) si la limit mémoire est trop basse, liveness probe trop agressive (les Events disent alors `Liveness probe failed` et `Container ... will be restarted`).

</details>

## Étape 2 — ImagePullBackOff

```bash
kubectl get pods -l app=image
kubectl describe pod -l app=image | tail -8
```

<details>
<summary>Solution 2</summary>

L'événement indique `failed to resolve reference "docker.io/library/nginx:1.27-alpne": not found`. Le tag contient une faute.

```bash
kubectl set image deploy/image web=nginx:1.27-alpine
kubectl rollout status deploy/image
```

Distingue les messages : `not found` (nom ou tag faux), `unauthorized` / `denied` (registre privé : il manque un `imagePullSecrets` ou le jeton est invalide), `i/o timeout` (le nœud n'a pas accès au registre : proxy, pare-feu, DNS), `toomanyrequests` (limite de tirage Docker Hub : utilise un miroir ou un compte).

</details>

## Étape 3 — Pending : ressources

```bash
kubectl get pods -l app=greedy
kubectl describe pod -l app=greedy | grep -A4 Events
kubectl describe node mechops-worker | grep -A6 'Allocatable'
```

<details>
<summary>Solution 3</summary>

`FailedScheduling: 0/3 nodes are available: ... Insufficient memory`. Aucun nœud n'a 64 Gio allouables. La request est une faute de frappe (64Mi voulu) :

```bash
kubectl set resources deploy/greedy -c web --requests=cpu=250m,memory=64Mi
kubectl rollout status deploy/greedy
```

Sur un vrai cluster, `Insufficient cpu/memory` peut aussi signifier que les nœuds sont pleins de requests surdimensionnées (`kubectl describe node`, section *Allocated resources*) ; c'est alors le Cluster Autoscaler qui devrait ajouter un nœud. Mentions voisines : `pod has unbound immediate PersistentVolumeClaims` (PVC non lié), `didn't have free ports` (hostPort occupé).

</details>

## Étape 4 — Pending : taint

```bash
kubectl get pods -l app=ssd
kubectl describe pod -l app=ssd | grep -A4 Events
kubectl get nodes -l disktype=ssd
kubectl describe node mechops-worker2 | grep Taints
```

<details>
<summary>Solution 4</summary>

`0/3 nodes are available: 1 node(s) had untolerated taint {maintenance: true}, 2 node(s) didn't match Pod's node affinity/selector`. Le seul nœud ssd est en maintenance. Deux corrections selon la situation réelle :

```bash
# La maintenance est finie : retirer la taint
kubectl taint node mechops-worker2 maintenance=true:NoSchedule-

# OU le pod doit tourner malgré la maintenance (rarement souhaitable) : ajouter une toleration
kubectl patch deploy ssd --type=merge -p '{"spec":{"template":{"spec":{"tolerations":[{"key":"maintenance","operator":"Equal","value":"true","effect":"NoSchedule"}]}}}}'
```

Choisis la première pour ce lab, puis vérifie que le pod est planifié sur `mechops-worker2`.

</details>

## Étape 5 — Running mais jamais Ready

```bash
kubectl get pods -l app=notready              # 0/1 Running, RESTARTS 0
kubectl describe pod -l app=notready | grep -i readiness
```

Vérifie de l'intérieur ce que l'application répond, avec un **conteneur éphémère** qui partage le réseau du pod :

```bash
POD=$(kubectl get pod -l app=notready -o name | head -1)
kubectl debug $POD -it --image=curlimages/curl:8.10.1 --target=relay -- sh
# dans le conteneur éphémère :
curl -s -o /dev/null -w '%{http_code}\n' localhost:8080/ready
curl -s -o /dev/null -w '%{http_code}\n' localhost:8080/readyz
exit
kubectl get pod ${POD#pod/} -o jsonpath='{.spec.ephemeralContainers[*].name}{"\n"}'
```

<details>
<summary>Solution 5</summary>

Les Events disent `Readiness probe failed: HTTP probe failed with statuscode: 404`. Le conteneur éphémère confirme : `/ready` répond 404, `/readyz` répond 200. Le chemin de la probe est faux.

```bash
kubectl patch deploy notready --type=json -p='[{"op":"replace","path":"/spec/template/spec/containers/0/readinessProbe/httpGet/path","value":"/readyz"}]'
kubectl rollout status deploy/notready
```

Une readiness en échec ne redémarre rien : le pod est juste retiré des endpoints. C'est ce qui rend ce symptôme sournois : tout semble « Running ». Les conteneurs éphémères ne peuvent pas être retirés d'un pod ; ils disparaissent avec lui (ici au rollout).

</details>

## Étape 6 — Service sans endpoints

```bash
kubectl get pods -l app.kubernetes.io/name=api        # 2/2 Ready
kubectl run t --image=curlimages/curl:8.10.1 --rm -it --restart=Never -- curl -s -m 3 http://api/
kubectl get endpointslices -l kubernetes.io/service-name=api
kubectl get svc api -o jsonpath='{.spec.selector}{"\n"}'
kubectl get pods --show-labels -l app.kubernetes.io/name=api
```

<details>
<summary>Solution 6</summary>

Les pods sont prêts, mais l'EndpointSlice ne contient aucune adresse : le Service sélectionne `app=api`, alors que les pods portent `app.kubernetes.io/name=api`.

```bash
kubectl patch svc api --type=json -p='[{"op":"replace","path":"/spec/selector","value":{"app.kubernetes.io/name":"api"}}]'
kubectl get endpointslices -l kubernetes.io/service-name=api
kubectl run t --image=curlimages/curl:8.10.1 --rm -it --restart=Never -- curl -s http://api/
```

On corrige le Service, pas les pods : le selector du Deployment est immuable. Autres causes d'un Service muet : `targetPort` qui ne correspond à aucun port écouté (endpoints présents mais connexion refusée), port nommé absent du conteneur, pods tous non prêts.

</details>

## Étape 7 — NetworkPolicy

```bash
kubectl logs frontend --tail=3                       # ECHEC
kubectl get endpointslices -l kubernetes.io/service-name=backend    # le backend a bien une adresse
kubectl get networkpolicy
kubectl describe networkpolicy backend-from-frontend
kubectl get pod frontend --show-labels
```

<details>
<summary>Solution 7</summary>

Le refus par défaut en ingress bloque tout ; la politique d'ouverture autorise les pods `role=frontend`, mais le pod client porte `app=frontend`. Corrige la politique pour qu'elle corresponde au label réel :

```bash
kubectl patch networkpolicy backend-from-frontend --type=json \
  -p='[{"op":"replace","path":"/spec/ingress/0/from/0/podSelector/matchLabels","value":{"app":"frontend"}}]'
sleep 6; kubectl logs frontend --tail=2              # OK
```

Méthode générale : trouver toutes les politiques qui sélectionnent le pod **destination** (en ingress) et le pod **source** (en egress), et vérifier que l'une d'elles autorise ce flux précis (labels, namespace, port du conteneur). Si un egress par défaut est refusé, n'oublie jamais le DNS.

</details>

## Étape 8 — RBAC Forbidden

```bash
kubectl logs deploy/reporter --tail=4                # HTTP 403 ... cannot list resource "pods"
kubectl auth can-i list pods -n panne --as system:serviceaccount:panne:reporter
kubectl describe role pod-reader
```

<details>
<summary>Solution 8</summary>

Deux erreurs dans le Role : la ressource s'écrit au pluriel (`pods`, pas `pod`), et lister exige le verbe `list` (`get` ne sert qu'à lire un objet nommé).

```bash
kubectl patch role pod-reader --type=json \
  -p='[{"op":"replace","path":"/rules/0","value":{"apiGroups":[""],"resources":["pods"],"verbs":["get","list"]}}]'
kubectl auth can-i list pods -n panne --as system:serviceaccount:panne:reporter   # yes
sleep 10; kubectl logs deploy/reporter --tail=2                                     # HTTP 200
```

Le message 403 de l'API dit toujours exactement ce qui manque : l'utilisateur, le verbe, la ressource, le groupe d'API et le namespace. Lis-le en entier avant de modifier quoi que ce soit.

</details>

## Étape 9 — Ta fiche réflexe

Écris dans `~/code/devops-journey/kubernetes/troubleshooting/RUNBOOK.md` ta propre méthode : pour chaque symptôme, la commande qui donne la preuve et les trois causes les plus probables. Committe-la avec les manifestes corrigés.

```bash
cd ~/code/devops-journey
git add kubernetes/troubleshooting/
git commit -m "docs(k8s): troubleshooting runbook and fixed manifests"
git push
```

## Vérification

```bash
kubectl get deploy -n panne                          # toutes les colonnes READY pleines
kubectl get pods -n panne | grep -vE 'Running|Completed' # seulement l'en-tête
kubectl get endpointslices -n panne -l kubernetes.io/service-name=api -o jsonpath='{.items[0].endpoints[*].addresses}{"\n"}'
kubectl logs -n panne frontend --tail=1              # OK
kubectl logs -n panne deploy/reporter --tail=1       # HTTP 200
kubectl auth can-i list pods -n panne --as system:serviceaccount:panne:reporter   # yes
```

<details>
<summary>Nettoyage</summary>

```bash
kubectl delete namespace panne
kubectl label node mechops-worker2 disktype-
kubectl taint node mechops-worker2 maintenance=true:NoSchedule- 2>/dev/null || true
kubectl config set-context --current --namespace=default
```

</details>

## Pour aller plus loin

- Pannes de niveau nœud, comme à l'examen : arrête le kubelet d'un nœud (`docker exec mechops-worker systemctl stop kubelet`), observe le nœud passer `NotReady` et les pods évincés après le délai de tolérance, diagnostique avec `journalctl -u kubelet`, puis redémarre-le.
- Inspecte un nœud sans SSH : `kubectl debug node/mechops-worker -it --image=busybox:1.36`, puis `chroot /host` pour retrouver le système du nœud.
- Demande à quelqu'un de casser ton cluster en secret (ou utilise les scénarios Killercoda de préparation CKA) et répare-le en chronométrant.
