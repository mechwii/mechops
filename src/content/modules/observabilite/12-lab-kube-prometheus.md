---
title: "Lab — kube-prometheus-stack, ServiceMonitor et alerte SLO sur kind"
description: "Installer kube-prometheus-stack avec Helm sur un cluster kind, faire découvrir relay par un ServiceMonitor, déclarer des règles SLO en PrometheusRule, provisionner un dashboard et déclencher une alerte de burn rate."
track: observabilite
order: 12
kind: lab
level: expert
duration: 120
objectives:
  - "Installer et configurer kube-prometheus-stack avec un fichier de values"
  - "Exposer les métriques d'une application via un ServiceMonitor"
  - "Déclarer recording rules et alertes de burn rate dans une PrometheusRule"
  - "Provisionner un dashboard Grafana par ConfigMap"
  - "Provoquer une panne et suivre l'alerte jusqu'à Alertmanager"
prerequisites:
  - observabilite/10-slo-error-budgets
  - observabilite/05-lab-prometheus-grafana
environment:
  name: "kind (Kubernetes in Docker) sur ton poste"
  url: "https://kind.sigs.k8s.io/"
  note: "Gratuit. Il faut Docker, kind, kubectl et Helm, et au moins 4 Go de RAM disponibles pour Docker."
tasks:
  - title: "Créer un cluster kind et installer kube-prometheus-stack avec Helm"
  - title: "Déployer relay et sa base dans le namespace relay"
  - title: "Créer un ServiceMonitor et vérifier la cible dans Prometheus"
  - title: "Déclarer les règles SLO dans une PrometheusRule"
  - title: "Provisionner le dashboard SLO dans Grafana par ConfigMap"
  - title: "Générer du trafic, provoquer la panne et voir l'alerte dans Alertmanager"
  - title: "Versionner les manifests dans devops-journey"
quiz:
  - q: "Pourquoi régler serviceMonitorSelectorNilUsesHelmValues à false ?"
    options: ["Pour désactiver les ServiceMonitors", "Pour que Prometheus sélectionne tous les ServiceMonitors du cluster, et pas seulement ceux portant le label release du chart", "Pour accélérer le scrape", "Pour utiliser des fichiers statiques"]
    answer: 1
    explain: "Par défaut, le Prometheus du chart ne prend que les ServiceMonitors étiquetés release=<nom-du-release>. Avec false, le sélecteur devient vide et accepte tout."
  - q: "Dans un ServiceMonitor, le champ endpoints[].port fait référence à..."
    options: ["Un numéro de port du conteneur", "Le nom d'un port déclaré dans le Service sélectionné", "Le port de Prometheus", "Un port du nœud"]
    answer: 1
    explain: "Le ServiceMonitor sélectionne des Services par labels, puis vise un port nommé de ces Services. D'où l'importance de nommer les ports."
  - q: "Pendant la panne, pourquoi la readiness probe de relay vise-t-elle /healthz dans ce lab plutôt que /readyz ?"
    options: ["/readyz n'existe pas", "Pour que les pods restent dans le Service et que les erreurs soient comptées par relay ; avec /readyz, les requêtes échoueraient avant d'atteindre l'application, donc invisibles dans ses métriques", "Pour économiser du CPU", "Parce que Kubernetes l'impose"]
    answer: 1
    explain: "C'est la limite des SLI mesurés dans l'application : une requête jamais reçue n'est jamais comptée. En production, on mesure aussi au niveau de l'ingress ou du load balancer."
sources:
  - title: "SLI, SLO et SLA"
    url: "https://www.stephane-robert.info/docs/observabilite/fondamentaux/sli-slo-sla/"
    author: "Stéphane Robert"
  - title: "kube-prometheus-stack (chart Helm)"
    url: "https://github.com/prometheus-community/helm-charts/tree/main/charts/kube-prometheus-stack"
  - title: "Prometheus Operator — API reference"
    url: "https://prometheus-operator.dev/docs/api-reference/api/"
  - title: "Google SRE Workbook — Alerting on SLOs"
    url: "https://sre.google/workbook/alerting-on-slos/"
videos:
  - title: "kube-prometheus-stack Helm (recherche)"
    url: "https://www.youtube.com/results?search_query=kube-prometheus-stack+helm+servicemonitor+tutorial"
    lang: en
  - title: "Prometheus sur Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+prometheus+kubernetes+operator"
    channel: "Xavki"
    lang: fr
---

## Contexte

Sur Kubernetes, on n'écrit plus `prometheus.yml` à la main. Le **Prometheus Operator** introduit des ressources personnalisées (CRD) qui décrivent la supervision comme le reste de l'application :

| CRD | Rôle |
|---|---|
| `Prometheus`, `Alertmanager` | Les instances elles-mêmes, gérées par l'opérateur |
| `ServiceMonitor`, `PodMonitor` | Quoi scraper, à partir de sélecteurs de labels |
| `PrometheusRule` | Recording rules et alertes |
| `AlertmanagerConfig` | Routage d'alertes par namespace |

Le chart **kube-prometheus-stack** installe l'opérateur, Prometheus, Alertmanager, Grafana, node-exporter, kube-state-metrics et des dizaines de dashboards et d'alertes prêts à l'emploi. Tu vas y brancher `relay` avec son SLO.

```text
 namespace relay                              namespace monitoring
 ┌───────────────────────────┐               ┌─────────────────────────────────────┐
 │ Deployment relay (2 pods) │◀── scrape ────│ Prometheus (opérateur)              │
 │ Service relay (port http) │               │   ▲ lit ServiceMonitor, PrometheusRule
 │ ServiceMonitor relay      │──────────────▶│ Alertmanager ◀── alertes            │
 │ PrometheusRule relay-slo  │               │ Grafana ◀── ConfigMap dashboard     │
 │ postgres                  │               └─────────────────────────────────────┘
 └───────────────────────────┘
```

## Étape 1 — Cluster et installation

Installe les outils si nécessaire (voir la piste Kubernetes), puis :

```bash
mkdir -p ~/code/devops-journey/k8s-obs && cd ~/code/devops-journey/k8s-obs
kind create cluster --name obs
kubectl cluster-info --context kind-obs

helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
```

Le fichier de values adapté à kind :

```yaml
# values-kps.yaml
prometheus:
  prometheusSpec:
    # Sélectionner tous les ServiceMonitors / PodMonitors / règles du cluster
    serviceMonitorSelectorNilUsesHelmValues: false
    podMonitorSelectorNilUsesHelmValues: false
    ruleSelectorNilUsesHelmValues: false
    retention: 2d
    evaluationInterval: 30s
    resources:
      requests:
        memory: 400Mi

grafana:
  adminPassword: admin-lab-only
  sidecar:
    dashboards:
      enabled: true
      label: grafana_dashboard
      labelValue: "1"
      searchNamespace: ALL

# Composants du plan de contrôle non exposés dans kind : on évite des cibles DOWN inutiles
kubeEtcd:
  enabled: false
kubeControllerManager:
  enabled: false
kubeScheduler:
  enabled: false
kubeProxy:
  enabled: false
```

```bash
helm upgrade --install kps prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  -f values-kps.yaml --wait --timeout 10m

kubectl -n monitoring get pods
kubectl get crd | grep monitoring.coreos.com
```

Attends que tous les pods soient `Running`. Tu dois voir au moins l'opérateur, `prometheus-kps-...-0`, `alertmanager-kps-...-0`, Grafana, kube-state-metrics et un node-exporter.

> [!NOTE]
> Le mot de passe Grafana en clair dans les values ne convient qu'à un lab local. En production, référence un Secret existant (`grafana.admin.existingSecret`).

## Étape 2 — Déployer relay

Construis l'image (Dockerfile du lab Prometheus ou de la piste Docker) et charge-la dans kind, qui ne voit pas les images de ton Docker local :

```bash
git clone --depth 1 https://github.com/mechwii/mechops.git /tmp/mechops 2>/dev/null || true
cp -r /tmp/mechops/workspace/relay ./relay
# ajoute relay/Dockerfile si besoin (voir le lab Prometheus + Grafana)
docker build -t relay:lab ./relay
kind load docker-image relay:lab --name obs
```

```yaml
# relay.yaml
apiVersion: v1
kind: Namespace
metadata:
  name: relay
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: postgres
  namespace: relay
spec:
  replicas: 1
  selector:
    matchLabels: { app: postgres }
  template:
    metadata:
      labels: { app: postgres }
    spec:
      containers:
        - name: postgres
          image: postgres:16-alpine
          env:
            - { name: POSTGRES_USER, value: relay }
            - { name: POSTGRES_PASSWORD, value: relay-lab-only }
            - { name: POSTGRES_DB, value: relay }
          ports:
            - containerPort: 5432
---
apiVersion: v1
kind: Service
metadata:
  name: postgres
  namespace: relay
spec:
  selector: { app: postgres }
  ports:
    - port: 5432
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  namespace: relay
  labels: { app: relay }
spec:
  replicas: 2
  selector:
    matchLabels: { app: relay }
  template:
    metadata:
      labels: { app: relay }
    spec:
      containers:
        - name: relay
          image: relay:lab
          imagePullPolicy: IfNotPresent
          env:
            - { name: APP_VERSION, value: k8s-lab }
            - { name: DATABASE_URL, value: "postgresql://relay:relay-lab-only@postgres:5432/relay" }
          ports:
            - name: http
              containerPort: 8080
          readinessProbe:
            httpGet: { path: /healthz, port: http }   # voir le quiz : choix volontaire pour ce lab
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /healthz, port: http }
            periodSeconds: 10
          resources:
            requests: { cpu: 50m, memory: 64Mi }
            limits: { memory: 256Mi }
---
apiVersion: v1
kind: Service
metadata:
  name: relay
  namespace: relay
  labels: { app: relay }        # le ServiceMonitor sélectionne ce label
spec:
  selector: { app: relay }
  ports:
    - name: http                # le ServiceMonitor vise ce nom de port
      port: 8080
      targetPort: http
```

```bash
kubectl apply -f relay.yaml
kubectl -n relay rollout status deploy/relay
kubectl -n relay run curl --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s http://relay:8080/metrics | grep '^relay_' | head -5
```

> [!IMPORTANT]
> Comme dans les labs précédents, les requêtes supposent les labels `route` et `status`. Adapte-les si la sortie de `/metrics` montre d'autres noms.

## Étape 3 — Le ServiceMonitor

```yaml
# servicemonitor.yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: relay
  namespace: relay
spec:
  selector:
    matchLabels:
      app: relay
  namespaceSelector:
    matchNames: [relay]
  endpoints:
    - port: http
      path: /metrics
      interval: 15s
```

```bash
kubectl apply -f servicemonitor.yaml
kubectl -n monitoring port-forward svc/prometheus-operated 9090:9090 &
sleep 60
curl -s 'http://localhost:9090/api/v1/targets?state=active' | grep -o '"job":"relay"' | wc -l
```

Le résultat doit valoir **2** (une cible par pod). Dans l'interface (http://localhost:9090/targets), la cible apparaît sous le nom `serviceMonitor/relay/relay/0`. L'opérateur a généré la configuration de scrape avec le relabeling Kubernetes vu dans la leçon Prometheus, et ajouté les labels `namespace`, `pod` et `service`.

## Étape 4 — Les règles SLO

SLO choisi : **99 % des requêtes `/api/notes` sans erreur 5xx sur 30 jours**. Un objectif volontairement modeste pour un lab, ce qui donne un budget de 1 %.

```yaml
# prometheusrule.yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: relay-slo
  namespace: relay
spec:
  groups:
    - name: relay-slo-recording
      rules:
        - record: relay:sli_errors:ratio_rate5m
          expr: |
            sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*", status=~"5.."}[5m]))
            / sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*"}[5m]))
        - record: relay:sli_errors:ratio_rate30m
          expr: |
            sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*", status=~"5.."}[30m]))
            / sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*"}[30m]))
        - record: relay:sli_errors:ratio_rate1h
          expr: |
            sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*", status=~"5.."}[1h]))
            / sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*"}[1h]))
        - record: relay:sli_errors:ratio_rate6h
          expr: |
            sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*", status=~"5.."}[6h]))
            / sum(rate(relay_http_requests_total{namespace="relay", route=~"/api/notes.*"}[6h]))
    - name: relay-slo-alerts
      rules:
        - alert: RelaySLOFastBurn
          expr: |
            relay:sli_errors:ratio_rate1h > (14.4 * 0.01)
            and relay:sli_errors:ratio_rate5m > (14.4 * 0.01)
          for: 2m
          labels:
            severity: critical
            slo: relay-notes-availability
          annotations:
            summary: "relay brûle son error budget à plus de 14,4x"
            description: "Taux d'erreurs sur 1 h : {{ $value | humanizePercentage }}. 2 % du budget mensuel consommé en une heure."
            runbook_url: "https://github.com/<ton-pseudo>/devops-journey/blob/main/runbooks/relay-slo.md"
        - alert: RelaySLOSlowBurn
          expr: |
            relay:sli_errors:ratio_rate6h > (6 * 0.01)
            and relay:sli_errors:ratio_rate30m > (6 * 0.01)
          for: 15m
          labels:
            severity: warning
            slo: relay-notes-availability
          annotations:
            summary: "relay consomme son error budget à plus de 6x"
```

```bash
kubectl apply -f prometheusrule.yaml
sleep 60
curl -s http://localhost:9090/api/v1/rules | grep -o '"name":"RelaySLO[A-Za-z]*"'
```

> [!TIP]
> Les seuils valent `burn rate × (1 − SLO)`. Avec un SLO de 99 %, le seuil rapide est 14,4 × 0,01 = 14,4 % d'erreurs. En production, des outils comme Sloth ou Pyrra génèrent ces règles à partir d'une spécification de quelques lignes.

## Étape 5 — Le dashboard SLO

```json
{
  "uid": "relay-slo",
  "title": "relay — SLO disponibilité",
  "schemaVersion": 39,
  "refresh": "30s",
  "time": { "from": "now-1h", "to": "now" },
  "panels": [
    {
      "id": 1, "type": "timeseries", "title": "Taux d'erreurs (5m, 1h) vs seuil fast burn",
      "gridPos": { "h": 9, "w": 16, "x": 0, "y": 0 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": { "defaults": { "unit": "percentunit", "min": 0 }, "overrides": [] },
      "targets": [
        { "refId": "A", "legendFormat": "erreurs 5m", "expr": "relay:sli_errors:ratio_rate5m" },
        { "refId": "B", "legendFormat": "erreurs 1h", "expr": "relay:sli_errors:ratio_rate1h" },
        { "refId": "C", "legendFormat": "seuil 14,4x", "expr": "vector(0.144)" }
      ]
    },
    {
      "id": 2, "type": "stat", "title": "Burn rate (1h)",
      "gridPos": { "h": 9, "w": 8, "x": 16, "y": 0 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": {
        "defaults": {
          "decimals": 1,
          "thresholds": { "mode": "absolute", "steps": [
            { "color": "green", "value": null }, { "color": "orange", "value": 6 }, { "color": "red", "value": 14.4 } ] }
        },
        "overrides": []
      },
      "options": { "colorMode": "background", "reduceOptions": { "calcs": ["lastNotNull"] } },
      "targets": [ { "refId": "A", "expr": "relay:sli_errors:ratio_rate1h / 0.01" } ]
    },
    {
      "id": 3, "type": "timeseries", "title": "Requêtes/s par statut",
      "gridPos": { "h": 8, "w": 24, "x": 0, "y": 9 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": { "defaults": { "unit": "reqps" }, "overrides": [] },
      "targets": [
        { "refId": "A", "legendFormat": "{{status}}",
          "expr": "sum by (status) (rate(relay_http_requests_total{namespace=\"relay\"}[$__rate_interval]))" }
      ]
    }
  ]
}
```

Enregistre-le dans `relay-slo.json`, puis crée une ConfigMap portant le label surveillé par le sidecar de Grafana :

```bash
kubectl -n monitoring create configmap relay-slo-dashboard --from-file=relay-slo.json \
  --dry-run=client -o yaml > dashboard-configmap.yaml
kubectl label --local -f dashboard-configmap.yaml grafana_dashboard=1 -o yaml > dashboard-cm.yaml
kubectl apply -f dashboard-cm.yaml

kubectl -n monitoring port-forward svc/kps-grafana 3000:80 &
```

Ouvre http://localhost:3000 (`admin` / `admin-lab-only`) et cherche *relay — SLO disponibilité*. Profites-en pour parcourir les dashboards livrés avec le chart (*Kubernetes / Compute Resources / Namespace (Pods)*, *Node Exporter / Nodes*).

> [!NOTE]
> Si le service Grafana porte un autre nom, liste-les avec `kubectl -n monitoring get svc`. La datasource Prometheus du chart a l'uid `prometheus`, référencé dans le JSON.

## Étape 6 — Trafic, panne et alerte

Lance un générateur de charge dans le cluster :

```bash
kubectl -n relay run load --image=curlimages/curl --restart=Never -- sh -c \
  'while true; do curl -s -o /dev/null http://relay:8080/api/notes;
   curl -s -o /dev/null -X POST -H "Content-Type: application/json" -d "{\"text\":\"k8s\"}" http://relay:8080/api/notes;
   sleep 0.1; done'
```

Attends cinq minutes que le taux d'erreurs se stabilise à zéro dans le dashboard. Puis provoque la panne en supprimant la base :

```bash
kubectl -n relay scale deploy/postgres --replicas=0
```

Suis la progression :

1. Dashboard : le taux d'erreurs 5 min monte en une à deux minutes, la courbe 1 h suit plus lentement.
2. Prometheus, page *Alerts* (http://localhost:9090/alerts) : `RelaySLOFastBurn` passe en **pending**, puis **firing** après 2 minutes.
3. Alertmanager :

```bash
kubectl -n monitoring port-forward svc/alertmanager-operated 9093:9093 &
curl -s http://localhost:9093/api/v2/alerts | grep -o '"alertname":"[^"]*"' | sort -u
```

Rétablis ensuite la base (`kubectl -n relay scale deploy/postgres --replicas=1`) et observe la résolution : grâce à la fenêtre de 5 minutes, l'alerte se résout bien avant que la moyenne sur 1 h redescende.

## Vérification

```bash
kubectl -n relay get servicemonitor,prometheusrule
# relay et relay-slo listés

curl -s 'http://localhost:9090/api/v1/query?query=up{namespace="relay"}' | grep -o '"value":\[[^]]*\]'
# deux valeurs à "1"

curl -s 'http://localhost:9090/api/v1/query?query=relay:sli_errors:ratio_rate5m' | grep -o '"value":\[[^]]*\]'
# une valeur (0 hors panne)

curl -s -u admin:admin-lab-only 'http://localhost:3000/api/search?query=relay' | grep -o '"title":"[^"]*"'
# "relay — SLO disponibilité"
```

Versionne les manifests (sans mot de passe réel, il n'y en a pas ici) :

```bash
cd ~/code/devops-journey
git add k8s-obs/*.yaml k8s-obs/relay-slo.json
git commit -m "obs: kube-prometheus-stack, servicemonitor and SLO rules for relay" && git push
```

<details>
<summary>Dépannage : la cible relay n'apparaît pas dans Prometheus</summary>

1. Le Service a-t-il bien le label `app: relay` et un port **nommé** `http` ? `kubectl -n relay get svc relay -o yaml`.
2. Le Service a-t-il des endpoints ? `kubectl -n relay get endpointslices`. Sinon, les pods ne sont pas prêts.
3. Le Prometheus du chart sélectionne-t-il tous les ServiceMonitors ? `kubectl -n monitoring get prometheus -o yaml | grep -A3 serviceMonitorSelector` doit afficher `{}`. Sinon, ajoute le label `release: kps` au ServiceMonitor ou corrige les values.
4. Logs de l'opérateur : `kubectl -n monitoring logs deploy/kps-kube-prometheus-operator` (adapte le nom avec `kubectl -n monitoring get deploy`).

</details>

<details>
<summary>Dépannage : l'alerte ne se déclenche pas</summary>

- Interroge `relay:sli_errors:ratio_rate1h` : s'il est vide, la recording rule ne trouve pas de séries (labels `route` ou `status` différents).
- Si les pods relay redémarrent en boucle pendant la panne, c'est qu'ils échouent au démarrage sans base : les requêtes ne sont plus servies, donc plus comptées. Regarde `kubectl -n relay get pods` et les logs.
- Si les POST renvoient 500 même avec la base, ta version de `relay` attend peut-être un schéma : consulte son README.

</details>

<details>
<summary>Solution : router les alertes critical vers un webhook de test</summary>

```yaml
# alertmanagerconfig.yaml
apiVersion: monitoring.coreos.com/v1alpha1
kind: AlertmanagerConfig
metadata:
  name: relay-routing
  namespace: relay
spec:
  route:
    receiver: webhook-test
    matchers:
      - name: severity
        value: critical
        matchType: "="
    groupBy: [alertname]
  receivers:
    - name: webhook-test
      webhookConfigs:
        - url: http://webhook-echo.relay.svc:8080/
```

Déploie un récepteur qui affiche les requêtes reçues (`mendhak/http-https-echo`, port 8080) sous le nom de service `webhook-echo`, puis lis ses logs pendant la panne. Selon la version du chart, il faut aussi régler `alertmanager.alertmanagerSpec.alertmanagerConfigSelector` pour que cet objet soit pris en compte.

</details>

## Pour aller plus loin

- Ajoute un SLO de latence (bucket `le="0.3"`) et ses alertes.
- Génère les règles avec **Sloth** (`sloth generate`) et compare avec les tiennes.
- Installe Loki et Tempo dans le cluster avec leurs charts Helm, et relie-les à ce Grafana.
- Gère tout le dossier en GitOps avec Argo CD ou Flux, comme dans la piste GitOps.
- Nettoyage : `kind delete cluster --name obs`.
