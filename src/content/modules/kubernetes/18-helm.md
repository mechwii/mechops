---
title: "Helm et Kustomize : packager et décliner ses manifestes"
description: "Structure d'un chart Helm, values, templates et helpers, cycle install, upgrade et rollback, dépendances, registres OCI et helmfile, puis Kustomize avec bases et overlays, et quand choisir l'un ou l'autre."
track: kubernetes
order: 18
kind: lesson
level: avance
duration: 45
objectives:
  - "Décrire la structure d'un chart et le rôle de Chart.yaml, values.yaml et _helpers.tpl"
  - "Écrire des templates avec conditions, boucles et fonctions de la bibliothèque Sprig"
  - "Gérer le cycle de vie d'une release : install, upgrade, rollback, uninstall"
  - "Publier et consommer un chart depuis un registre OCI"
  - "Comparer Helm et Kustomize et les combiner à bon escient"
prerequisites:
  - kubernetes/09-lab-ingress
sources:
  - title: "Helm : le parcours"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/outils/helm/parcours/"
    author: "Stéphane Robert"
  - title: "Helm Docs — Chart Template Guide"
    url: "https://helm.sh/docs/chart_template_guide/"
  - title: "Helm Docs — Use OCI-based registries"
    url: "https://helm.sh/docs/topics/registries/"
  - title: "Kustomize — documentation"
    url: "https://kustomize.io/"
  - title: "Kubernetes Docs — Gestion déclarative avec Kustomize"
    url: "https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/"
videos:
  - title: "Helm : créer son chart (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+helm+chart"
    channel: "Xavki"
    lang: fr
  - title: "Helm tutorial (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+helm+tutorial"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Où Helm stocke-t-il par défaut l'historique des releases ?"
    options: ["Dans un fichier local ~/.helm", "Dans des Secrets du namespace de la release", "Dans Tiller", "Dans le registre OCI"]
    answer: 1
    explain: "Chaque révision est un Secret de type helm.sh/release.v1 dans le namespace de la release. Tiller a disparu avec Helm 3."
  - q: "Quelle commande affiche les manifestes générés sans rien installer ni contacter le cluster ?"
    options: ["helm install --dry-run", "helm template", "helm get manifest", "helm status"]
    answer: 1
    explain: "helm template rend les templates localement. install --dry-run passe par le cluster ; get manifest lit une release déjà installée."
  - q: "Dans Kustomize, que fait configMapGenerator ?"
    options: ["Convertit des Secrets en ConfigMaps", "Crée une ConfigMap dont le nom est suffixé par un hachage du contenu et met à jour les références, ce qui déclenche un rollout à chaque changement", "Chiffre la configuration", "Génère un chart Helm"]
    answer: 1
    explain: "Le suffixe de hachage change à chaque modification du contenu ; Kustomize réécrit les références dans les Deployments, dont le template change, d'où un rolling update."
  - q: "Pourquoi utiliser `{{ include \"relay.labels\" . | nindent 4 }}` plutôt que `template` ?"
    options: ["include est plus rapide", "include renvoie une chaîne qu'on peut passer dans un pipeline (nindent, quote), template non", "template est déprécié", "Aucune différence"]
    answer: 1
    explain: "template écrit directement dans la sortie ; include renvoie une valeur, ce qui permet de corriger l'indentation avec nindent."
---

## Le problème : copier-coller des YAML ne passe pas à l'échelle

`relay` tient en cinq manifestes : Deployment, Service, Ingress, HPA, ConfigMap. Il te les faut en staging et en production, avec un nombre de réplicas, un nom d'hôte, des ressources et une image différents. Copier le dossier et modifier à la main, c'est la garantie que les deux divergeront. Et pour installer Traefik, cert-manager ou Prometheus, personne ne veut écrire 2 000 lignes de YAML. Deux outils dominent : **Helm** (templates + gestion de releases) et **Kustomize** (superposition de patchs, intégré à kubectl).

## Helm : le modèle

- Un **chart** est un paquet : des templates de manifestes, des valeurs par défaut, des métadonnées.
- Une **release** est une installation d'un chart dans un cluster, avec un nom et un historique de **révisions**.
- Un **dépôt** ou un **registre OCI** distribue les charts.

```bash
helm repo add traefik https://traefik.github.io/charts
helm search repo traefik
helm show values traefik/traefik > traefik-values-default.yaml
helm install traefik traefik/traefik -n traefik --create-namespace -f my-values.yaml
helm list -A
```

Helm 3 et ses successeurs fonctionnent **sans composant serveur** : le client rend les templates, les envoie à l'API avec tes droits RBAC, et enregistre chaque révision dans un **Secret** du namespace de la release (`sh.helm.release.v1.<release>.v<N>`).

## Structure d'un chart

```bash
helm create relay
```

```text
relay/
├── Chart.yaml            # nom, version du chart, appVersion, dépendances
├── values.yaml           # valeurs par défaut
├── values.schema.json    # facultatif : validation des values (JSON Schema)
├── templates/
│   ├── _helpers.tpl      # fonctions nommées (noms, labels)
│   ├── deployment.yaml
│   ├── service.yaml
│   ├── ingress.yaml
│   ├── hpa.yaml
│   ├── NOTES.txt         # message affiché après install
│   └── tests/            # pods lancés par helm test
└── charts/               # dépendances téléchargées
```

```yaml
# Chart.yaml
apiVersion: v2
name: relay
description: API fil rouge MechOps
type: application
version: 0.3.0          # version DU CHART (SemVer), à incrémenter à chaque changement
appVersion: "1.1.0"     # version de l'application déployée par défaut
```

## Templates et values

Les templates utilisent le langage de templates de Go, enrichi des fonctions **Sprig**. Les objets disponibles : `.Values`, `.Release` (`.Release.Name`, `.Release.Namespace`), `.Chart`, `.Capabilities` (version du cluster, API disponibles), `.Files`.

```yaml
# values.yaml
replicaCount: 2
image:
  repository: ghcr.io/<pseudo>/relay
  tag: ""                 # vide = appVersion du chart
  pullPolicy: IfNotPresent
env:
  LOG_LEVEL: info
resources:
  requests: { cpu: 50m, memory: 64Mi }
  limits: { memory: 128Mi }
ingress:
  enabled: false
  className: traefik
  host: relay.localhost
autoscaling:
  enabled: false
  minReplicas: 2
  maxReplicas: 6
  targetCPU: 70
```

```yaml
# templates/deployment.yaml (extrait)
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "relay.fullname" . }}
  labels:
    {{- include "relay.labels" . | nindent 4 }}
spec:
  {{- if not .Values.autoscaling.enabled }}
  replicas: {{ .Values.replicaCount }}
  {{- end }}
  selector:
    matchLabels:
      {{- include "relay.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "relay.selectorLabels" . | nindent 8 }}
      annotations:
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . | sha256sum }}
    spec:
      containers:
        - name: relay
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          env:
            - name: APP_VERSION
              value: {{ .Values.image.tag | default .Chart.AppVersion | quote }}
            {{- range $key, $value := .Values.env }}
            - name: {{ $key }}
              value: {{ $value | quote }}
            {{- end }}
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
```

Les points de syntaxe qui piègent tout le monde :

- `{{-` et `-}}` suppriment les espaces et retours à la ligne avant ou après : source n°1 des YAML mal indentés.
- `nindent N` ajoute un retour à la ligne puis indente de N espaces ; `toYaml` sérialise un sous-arbre de values.
- `quote` protège les chaînes (`"true"`, `"0755"`, `"1.10"` qui deviendraient booléen ou nombre).
- `default`, `required "message" .Values.x` (échec explicite si absent), `if`/`else`, `range`, `with`.
- Dans un `range`, `.` change de sens : utilise `$` pour revenir à la racine (`$.Release.Name`).

```text
{{/* templates/_helpers.tpl */}}
{{- define "relay.fullname" -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "relay.selectorLabels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "relay.labels" -}}
{{ include "relay.selectorLabels" . }}
app.kubernetes.io/version: {{ .Values.image.tag | default .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}
```

## Le cycle de vie d'une release

```bash
helm lint ./relay                                    # erreurs de structure et de template
helm template staging ./relay -f values-staging.yaml # rendu local, à relire ou valider
helm upgrade --install relay ./relay -n relay-staging --create-namespace \
  -f values-staging.yaml --set image.tag=1.1.0 \
  --wait --timeout 3m --atomic                       # attend la readiness, annule en cas d'échec
helm history relay -n relay-staging
helm get values relay -n relay-staging               # values effectivement appliquées
helm get manifest relay -n relay-staging
helm rollback relay 1 -n relay-staging
helm uninstall relay -n relay-staging
```

> [!NOTE]
> Helm 4 a renommé quelques options de Helm 3, notamment `--atomic` (devenu `--rollback-on-failure`). Vérifie avec `helm upgrade --help` selon ta version ; les concepts restent identiques.

Ordre de priorité des valeurs : `values.yaml` du chart < fichiers `-f` (dans l'ordre) < `--set`. En production, évite `--set` sauf pour le tag d'image injecté par la CI : tout le reste doit être dans des fichiers versionnés.

> [!TIP]
> Le plugin **helm-diff** (`helm diff upgrade relay ./relay -f values.yaml`) montre ce qu'un upgrade va changer, comme un `terraform plan`. Indispensable avant toute mise à jour en production.

> [!WARNING]
> Helm n'installe les CRD du dossier `crds/` qu'à la première installation et ne les met **jamais** à jour ni ne les supprime. Pour les charts qui embarquent des CRD (cert-manager, Prometheus Operator), lis leur procédure de mise à jour.

## Dépendances et registres OCI

```yaml
# Chart.yaml
dependencies:
  - name: postgresql
    version: "16.x.x"
    repository: oci://registry-1.docker.io/bitnamicharts
    condition: postgresql.enabled
```

```bash
helm dependency update ./relay      # télécharge dans charts/ et écrit Chart.lock
```

Les charts se publient désormais dans des **registres OCI**, comme les images :

```bash
echo "$GITHUB_TOKEN" | helm registry login ghcr.io -u <pseudo> --password-stdin
helm package ./relay                                  # relay-0.3.0.tgz
helm push relay-0.3.0.tgz oci://ghcr.io/<pseudo>/charts
helm install relay oci://ghcr.io/<pseudo>/charts/relay --version 0.3.0
helm show values oci://ghcr.io/<pseudo>/charts/relay --version 0.3.0
```

## helmfile : orchestrer plusieurs releases

Quand un environnement comprend dix releases (Traefik, cert-manager, metrics-server, relay…), **helmfile** les décrit dans un seul fichier déclaratif :

```yaml
# helmfile.yaml
repositories:
  - name: traefik
    url: https://traefik.github.io/charts
environments:
  staging: {}
  prod: {}
---
releases:
  - name: traefik
    namespace: traefik
    chart: traefik/traefik
    values: [values/traefik.yaml]
  - name: relay
    namespace: relay-{{ .Environment.Name }}
    chart: oci://ghcr.io/<pseudo>/charts/relay
    version: 0.3.0
    values: [values/relay-{{ .Environment.Name }}.yaml]
```

```bash
helmfile -e staging diff
helmfile -e staging apply
```

Argo CD et Flux savent aussi déployer des charts directement depuis Git ou un registre : c'est l'approche GitOps de la piste suivante.

## Kustomize : pas de templates, des superpositions

Kustomize part de **YAML valide** et applique des transformations. Il est intégré à kubectl (`kubectl apply -k`).

```text
kustomize/
├── base/
│   ├── kustomization.yaml
│   ├── deployment.yaml
│   └── service.yaml
└── overlays/
    ├── staging/kustomization.yaml
    └── prod/
        ├── kustomization.yaml
        └── patch-resources.yaml
```

```yaml
# base/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
labels:
  - pairs:
      app.kubernetes.io/part-of: mechops
configMapGenerator:
  - name: relay-config
    literals:
      - LOG_LEVEL=info
```

```yaml
# overlays/prod/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: relay-prod
resources:
  - ../../base
images:
  - name: ghcr.io/<pseudo>/relay
    newTag: 1.1.0
replicas:
  - name: relay
    count: 4
patches:
  - path: patch-resources.yaml
configMapGenerator:
  - name: relay-config
    behavior: merge
    literals:
      - LOG_LEVEL=warning
```

```bash
kubectl kustomize overlays/prod          # rendu
kubectl apply -k overlays/prod
kubectl diff -k overlays/prod
```

## Helm ou Kustomize ?

| Critère | Helm | Kustomize |
|---|---|---|
| Approche | Templates paramétrés | Patchs sur du YAML valide |
| Distribution | Paquets versionnés, registres OCI | Dossiers Git (références distantes possibles) |
| Gestion de release | Historique, rollback, hooks, tests | Aucune (kubectl, ou GitOps) |
| Lisibilité | Templates vite complexes | YAML lisible, mais patchs dispersés |
| Idéal pour | Distribuer un logiciel à d'autres, logiciels tiers | Décliner tes propres manifestes par environnement |

Les deux se combinent : Kustomize peut rendre un chart (`helmCharts:` avec `--enable-helm`) puis le patcher, et Argo CD gère les deux nativement. Un usage répandu : Helm pour les composants tiers, Kustomize ou un chart maison simple pour tes applications.

## À retenir

- Un chart = `Chart.yaml` + `values.yaml` + `templates/` ; `version` versionne le chart, `appVersion` l'application.
- `include ... | nindent`, `toYaml`, `quote`, `required` et le contrôle des espaces font 90 % des templates propres.
- `helm lint`, `helm template`, `helm diff`, puis `helm upgrade --install --atomic` ; `helm rollback` pour revenir.
- Les charts se publient dans des registres OCI ; helmfile décrit un environnement complet.
- Kustomize superpose des patchs à une base sans templates ; Helm distribue, Kustomize décline.
