---
title: "Lab — Déployer relay sur Kubernetes et maîtriser le rollout"
description: "Charger l'image relay dans kind, la déployer en 3 réplicas avec probes et ressources, faire un rolling update sans coupure, provoquer une release cassée et revenir en arrière proprement."
track: kubernetes
order: 6
kind: lab
level: intermediaire
duration: 75
objectives:
  - "Construire l'image relay et la charger dans les nœuds kind"
  - "Écrire un Deployment complet : 3 réplicas, probes /healthz et /readyz, requests et limits"
  - "Vérifier l'absence de coupure pendant un rolling update"
  - "Diagnostiquer un rollout bloqué et faire un rollback vers une révision précise"
prerequisites:
  - kubernetes/02-lab-cluster-local
  - kubernetes/05-deployments
environment:
  name: "Cluster kind `mechops` du lab 02 (Docker local)"
  url: "https://kind.sigs.k8s.io/docs/user/quick-start/"
  note: "Gratuit. Sur Killercoda, remplace `kind load` par un push de l'image sur ghcr.io (public) ou utilise l'image publiée par ta CI."
tasks:
  - title: "Construire l'image relay en deux tags (1.0.0 et 1.1.0) et la charger dans kind"
  - title: "Créer le namespace `relay` et appliquer le Deployment et le Service"
  - title: "Vérifier 3 pods Ready répartis sur les workers et tester via port-forward"
  - title: "Faire un rolling update vers 1.1.0 en mesurant l'absence d'erreur"
  - title: "Déployer une version cassée, constater le blocage puis faire un rollback"
  - title: "Versionner les manifestes dans `devops-journey/kubernetes/relay/`"
quiz:
  - q: "Pourquoi l'image chargée avec `kind load` ne doit-elle pas utiliser le tag latest ?"
    options: ["kind refuse ce tag", "Avec latest, imagePullPolicy vaut Always par défaut et le kubelet tente de tirer l'image d'un registre où elle n'existe pas", "latest est réservé aux images officielles", "Ça désactive les probes"]
    answer: 1
    explain: "Pour un tag latest (ou sans tag), la politique par défaut est Always. Pour un tag explicite, c'est IfNotPresent : le kubelet utilise l'image déjà présente dans containerd."
  - q: "Pendant ton rollout vers une image inexistante avec maxUnavailable: 0, combien de pods de l'ancienne version restent en service ?"
    options: ["0", "1", "Les 3", "2"]
    answer: 2
    explain: "Le nouveau pod reste en ImagePullBackOff, n'est jamais Ready, donc aucun ancien pod n'est supprimé. Le service continue sur les 3 anciens pods."
  - q: "Que retourne `kubectl rollout status` quand progressDeadlineSeconds est dépassé ?"
    options: ["Code 0 et un avertissement", "Une erreur « exceeded its progress deadline » et un code de sortie non nul", "Il attend indéfiniment", "Il déclenche un rollback automatique"]
    answer: 1
    explain: "C'est ce qui permet à un pipeline de détecter l'échec et de lancer lui-même un rollout undo. Kubernetes ne fait jamais de rollback automatique."
sources:
  - title: "Kubernetes : les pods"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/pods/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Deployments"
    url: "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/"
  - title: "kind — Loading an Image Into Your Cluster"
    url: "https://kind.sigs.k8s.io/docs/user/quick-start/#loading-an-image-into-your-cluster"
  - title: "Kubernetes Docs — Images et imagePullPolicy"
    url: "https://kubernetes.io/docs/concepts/containers/images/"
videos:
  - title: "Déployer une application sur Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+deployment+rollback"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes rolling update and rollback (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+rolling+update+rollback+tutorial"
    lang: en
---

## Contexte

`relay` tourne déjà dans Docker. Tu vas maintenant le confier à Kubernetes : trois réplicas, des probes qui reflètent vraiment l'état de l'application, des ressources dimensionnées, puis un cycle complet de livraison : montée de version sans coupure, release ratée, retour arrière.

Rappel de l'application : `GET /` renvoie `{service, version, hostname}`, `/healthz` sert à la liveness, `/readyz` à la readiness, le port par défaut est 8080 et la version affichée vient de la variable `APP_VERSION`.

## Étape 1 — Construire et charger l'image

Si ta CI publie déjà `ghcr.io/<pseudo>/relay` (piste CI/CD), tu peux la tirer. Sinon, construis-la depuis le dépôt MechOps :

```bash
cd ~/code
git clone https://github.com/mechwii/mechops.git
cd mechops/workspace/relay

docker build -t ghcr.io/<pseudo>/relay:1.0.0 .
docker tag ghcr.io/<pseudo>/relay:1.0.0 ghcr.io/<pseudo>/relay:1.1.0
docker images | grep relay
```

> [!NOTE]
> Les deux tags pointent sur le même code : c'est la variable `APP_VERSION` que tu changeras avec le tag qui rendra la nouvelle version visible. Dans la vraie vie, la CI construit une nouvelle image par commit.

<details>
<summary>Pas de Dockerfile dans workspace/relay ? En voici un minimal</summary>

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd --uid 10001 --no-create-home relay
USER 10001
ENV PORT=8080
EXPOSE 8080
CMD ["python", "-m", "relay"]
```

</details>

Les nœuds kind ont leur propre containerd : ils ne voient pas les images de ton Docker local. Charge-les :

```bash
kind load docker-image ghcr.io/<pseudo>/relay:1.0.0 ghcr.io/<pseudo>/relay:1.1.0 --name mechops
docker exec mechops-worker crictl images | grep relay
```

## Étape 2 — Le namespace et les manifestes

```bash
mkdir -p ~/code/devops-journey/kubernetes/relay && cd ~/code/devops-journey/kubernetes/relay
kubectl create namespace relay
kubectl config set-context --current --namespace=relay
```

Crée `deployment.yaml` (remplace `<pseudo>` partout) :

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  namespace: relay
  labels:
    app.kubernetes.io/name: relay
    app.kubernetes.io/part-of: mechops
  annotations:
    kubernetes.io/change-cause: "relay 1.0.0 : premier déploiement"
spec:
  replicas: 3
  revisionHistoryLimit: 5
  progressDeadlineSeconds: 120
  minReadySeconds: 3
  selector:
    matchLabels:
      app.kubernetes.io/name: relay
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  template:
    metadata:
      labels:
        app.kubernetes.io/name: relay
        app.kubernetes.io/part-of: mechops
    spec:
      terminationGracePeriodSeconds: 20
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:1.0.0
          imagePullPolicy: IfNotPresent
          ports:
            - name: http
              containerPort: 8080
          env:
            - name: APP_VERSION
              value: "1.0.0"
            - name: LOG_LEVEL
              value: info
          resources:
            requests:
              cpu: 50m
              memory: 64Mi
            limits:
              memory: 128Mi
          startupProbe:
            httpGet: { path: /healthz, port: http }
            periodSeconds: 2
            failureThreshold: 15
          livenessProbe:
            httpGet: { path: /healthz, port: http }
            periodSeconds: 10
            timeoutSeconds: 2
            failureThreshold: 3
          readinessProbe:
            httpGet: { path: /readyz, port: http }
            periodSeconds: 5
            timeoutSeconds: 2
            failureThreshold: 2
          lifecycle:
            preStop:
              exec:
                command: ["sleep", "5"]   # laisse le temps au retrait des endpoints
```

Puis `service.yaml` (les Services sont détaillés dans la leçon suivante) :

```yaml
apiVersion: v1
kind: Service
metadata:
  name: relay
  namespace: relay
  labels:
    app.kubernetes.io/name: relay
spec:
  selector:
    app.kubernetes.io/name: relay
  ports:
    - name: http
      port: 80
      targetPort: http
```

> [!TIP]
> Le `preStop` avec `sleep 5` est une astuce classique : il retarde le SIGTERM de quelques secondes, le temps que kube-proxy et les contrôleurs Ingress retirent le pod de leurs cibles. Sans lui, quelques requêtes peuvent tomber sur un pod en train de s'arrêter. Il exige que l'image contienne `sleep` (c'est le cas de python:3.12-slim).

```bash
kubectl apply -f deployment.yaml -f service.yaml
kubectl rollout status deployment/relay
```

## Étape 3 — Vérifier le déploiement

```bash
kubectl get deploy,rs,pods,svc -o wide
kubectl get pods -o custom-columns='POD:.metadata.name,NODE:.spec.nodeName,QOS:.status.qosClass,READY:.status.containerStatuses[0].ready'
kubectl describe deploy relay | sed -n '/StrategyType/,/Pod Template/p'
kubectl get endpointslices -l kubernetes.io/service-name=relay
```

Tu dois voir 3 pods Ready, en QoS `Burstable`, répartis sur `mechops-worker` et `mechops-worker2`, et 3 adresses dans l'EndpointSlice.

Teste l'application à travers le Service :

```bash
kubectl port-forward svc/relay 8080:80 >/dev/null 2>&1 &
sleep 2
curl -s localhost:8080/ ; echo
curl -s -o /dev/null -w '%{http_code}\n' localhost:8080/readyz
kill %1
```

> [!NOTE]
> `port-forward` vers un Service choisit **un** pod et s'y tient : le hostname ne changera pas d'une requête à l'autre. Pour voir la répartition, interroge le Service depuis l'intérieur du cluster :

```bash
kubectl run curl --image=curlimages/curl:8.10.1 --restart=Never --rm -it -- \
  sh -c 'for i in $(seq 1 9); do curl -s http://relay/; echo; done'
```

Les trois hostnames doivent apparaître.

## Étape 4 — Rolling update sans coupure

Dans un **deuxième terminal**, lance une sonde qui interroge le Service en continu depuis le cluster et compte les erreurs :

```bash
kubectl run probe --image=curlimages/curl:8.10.1 --restart=Never -- \
  sh -c 'while true; do c=$(curl -s -o /dev/null -w "%{http_code}" --max-time 2 http://relay/); [ "$c" = 200 ] || echo "$(date +%T) ERREUR $c"; sleep 0.2; done'
kubectl logs -f probe
```

Dans le premier terminal, modifie `deployment.yaml` : image `ghcr.io/<pseudo>/relay:1.1.0`, `APP_VERSION` à `"1.1.0"`, et l'annotation `kubernetes.io/change-cause: "relay 1.1.0 : montée de version"`. Puis :

```bash
kubectl apply -f deployment.yaml
kubectl get rs -w            # observe le nouveau ReplicaSet monter et l'ancien descendre (Ctrl-C)
kubectl rollout status deployment/relay
kubectl rollout history deployment/relay
```

Les logs de `probe` ne doivent afficher **aucune** ligne `ERREUR`. Vérifie la version servie :

```bash
kubectl exec deploy/relay -- python -c "import urllib.request;print(urllib.request.urlopen('http://localhost:8080/').read().decode())"
```

## Étape 5 — Une release cassée

Simule une image qui n'existe pas :

```bash
kubectl set image deployment/relay relay=ghcr.io/<pseudo>/relay:9.9.9
kubectl annotate deployment/relay kubernetes.io/change-cause="relay 9.9.9 : release cassée" --overwrite
kubectl rollout status deployment/relay --timeout=150s; echo "code retour: $?"
```

Pendant l'attente, observe dans un autre terminal :

```bash
kubectl get pods
kubectl describe pod -l app.kubernetes.io/name=relay | grep -A5 "Events" | tail -8
kubectl get deploy relay -o jsonpath='{range .status.conditions[*]}{.type}={.status} {.reason}{"\n"}{end}'
```

Constate : un pod en `ErrImagePull` puis `ImagePullBackOff`, trois anciens pods toujours Ready, la sonde sans erreur, puis la condition `Progressing=False ProgressDeadlineExceeded` et un code retour non nul.

## Étape 6 — Rollback

```bash
kubectl rollout history deployment/relay
kubectl rollout undo deployment/relay
kubectl rollout status deployment/relay
kubectl get pods
```

Reviens ensuite volontairement à la toute première révision, puis remets la 1.1.0 :

```bash
kubectl rollout history deployment/relay          # repère le numéro de la révision 1.0.0
kubectl rollout undo deployment/relay --to-revision=1
kubectl rollout status deployment/relay
kubectl apply -f deployment.yaml                  # Git reste la source de vérité : retour en 1.1.0
```

> [!IMPORTANT]
> Un `rollout undo` crée un écart entre le cluster et tes fichiers. En production, le correctif durable est toujours un commit qui remet la bonne version dans le manifeste ; le undo n'est qu'un geste d'urgence.

Nettoie la sonde :

```bash
kubectl delete pod probe
```

## Étape 7 — Versionner

```bash
cd ~/code/devops-journey
git add kubernetes/relay/
git commit -m "feat(k8s): relay Deployment with probes, resources and rolling update"
git push
```

## Vérification

```bash
kubectl -n relay get deploy relay -o jsonpath='{.status.readyReplicas}/{.spec.replicas}{"\n"}'   # 3/3
kubectl -n relay get deploy relay -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'  # ...:1.1.0
kubectl -n relay rollout history deployment/relay | tail -4
kubectl -n relay get pods -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort | uniq -c
```

<details>
<summary>Dépannage : pods en ErrImagePull dès le premier déploiement</summary>

1. L'image n'est pas dans les nœuds : `docker exec mechops-worker crictl images | grep relay`. Relance `kind load docker-image ... --name mechops`.
2. Le nom dans le manifeste diffère d'un caractère de celui chargé (pseudo en majuscules : les noms d'images doivent être en minuscules).
3. `imagePullPolicy: Always` force un tirage depuis ghcr.io : repasse en `IfNotPresent`.

</details>

<details>
<summary>Dépannage : pods en CrashLoopBackOff ou jamais Ready</summary>

1. `kubectl logs deploy/relay --previous` : une erreur Python au démarrage (module manquant, port déjà pris) ?
2. Vérifie que l'application écoute bien sur 8080 : `kubectl exec deploy/relay -- env | grep PORT`.
3. Si `/readyz` répond 503, l'application croit qu'une base est configurée : vérifie qu'aucune variable `DATABASE_URL` n'est définie.
4. `kubectl describe pod` montre `Liveness probe failed` ou `Startup probe failed` : augmente `failureThreshold` de la startup probe.

</details>

<details>
<summary>Solution : pourquoi le rollback n'a provoqué aucune coupure</summary>

Avec `maxUnavailable: 0`, le contrôleur ne supprime jamais un ancien pod avant qu'un nouveau soit Ready depuis `minReadySeconds`. Le pod 9.9.9 n'est jamais devenu Ready, donc les trois pods 1.1.0 n'ont jamais été touchés. Le rollback a simplement remis le template 1.1.0 : le ReplicaSet correspondant avait déjà 3 pods, et le ReplicaSet cassé est redescendu à 0.

</details>

## Pour aller plus loin

- Remplace le tag par un digest (`image: ghcr.io/<pseudo>/relay@sha256:...`) et explique pourquoi c'est plus sûr.
- Teste `maxSurge: 0` / `maxUnavailable: 1` et compare la durée du rollout et la capacité disponible.
- Écris un script `deploy.sh` qui applique, attend `rollout status` et fait `rollout undo` en cas d'échec : c'est l'embryon de ton étape de déploiement CI.
