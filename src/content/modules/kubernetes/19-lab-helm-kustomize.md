---
title: "Lab — Packager relay avec Helm puis avec Kustomize"
description: "Écrire un chart Helm complet pour relay (Deployment, Service, Ingress, HPA, configuration), le valider, l'installer en staging et en prod, le publier sur GHCR en OCI, puis refaire la même chose avec Kustomize."
track: kubernetes
order: 19
kind: lab
level: avance
duration: 120
objectives:
  - "Écrire un chart Helm paramétrable avec helpers, conditions et annotation de checksum"
  - "Valider un chart avec helm lint, helm template et un test helm"
  - "Installer deux releases dans deux namespaces avec des values différentes et faire un rollback"
  - "Publier le chart dans le registre OCI de GitHub et l'installer depuis celui-ci"
  - "Reproduire le même résultat avec une base et deux overlays Kustomize"
prerequisites:
  - kubernetes/09-lab-ingress
  - kubernetes/18-helm
environment:
  name: "Cluster kind `mechops` avec Traefik (labs 02 et 09) et un compte GitHub"
  url: "https://helm.sh/docs/intro/install/"
  note: "Gratuit. Le registre GHCR est gratuit pour les paquets publics. Le jeton GitHub ne doit avoir que le scope write:packages et une expiration courte."
tasks:
  - title: "Installer metrics-server et générer le squelette du chart relay"
  - title: "Écrire values.yaml, _helpers.tpl et les templates deployment, service, configmap, ingress, hpa"
  - title: "Valider avec helm lint et helm template, ajouter un test helm"
  - title: "Installer relay-staging et relay-prod avec deux fichiers de values"
  - title: "Faire un upgrade raté, observer le rollback automatique, puis un rollback manuel"
  - title: "Publier le chart sur oci://ghcr.io/<pseudo>/charts et réinstaller depuis le registre"
  - title: "Refaire le déploiement avec Kustomize : base et overlays staging/prod"
  - title: "Versionner chart et kustomize dans devops-journey"
quiz:
  - q: "Pourquoi le template Deployment omet-il `replicas` quand autoscaling.enabled vaut true ?"
    options: ["Parce que Helm l'interdit", "Pour que chaque helm upgrade n'écrase pas le nombre de réplicas choisi par le HPA", "Parce que le HPA crée son propre Deployment", "Pour économiser des ressources"]
    answer: 1
    explain: "Si le manifeste fixe replicas, chaque upgrade remet la valeur du chart et le HPA doit tout recommencer. Sans le champ, le HPA reste seul maître."
  - q: "À quoi sert l'annotation checksum/config dans le template du pod ?"
    options: ["À vérifier l'intégrité de l'image", "À déclencher un rolling update quand la ConfigMap change, car le template du pod change aussi", "À signer le chart", "À rien, c'est décoratif"]
    answer: 1
    explain: "Les pods ne relisent pas leurs variables d'environnement. Le hachage de la ConfigMap dans une annotation change le template, donc provoque un rollout."
  - q: "Quelle différence entre la `version` et l'`appVersion` d'un chart ?"
    options: ["Aucune", "version versionne le paquet Helm (à incrémenter à chaque changement du chart), appVersion indique la version de l'application déployée par défaut", "appVersion est obligatoire, version non", "version est la version de Helm requise"]
    answer: 1
    explain: "Un même chart 0.3.0 peut déployer relay 1.0.0 ou 1.1.0 via image.tag ; un changement de template impose une nouvelle version du chart."
sources:
  - title: "Helm : le parcours"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/outils/helm/parcours/"
    author: "Stéphane Robert"
  - title: "Helm Docs — Chart Best Practices"
    url: "https://helm.sh/docs/chart_best_practices/"
  - title: "Helm Docs — Use OCI-based registries"
    url: "https://helm.sh/docs/topics/registries/"
  - title: "Kustomize — documentation"
    url: "https://kustomize.io/"
  - title: "GitHub Docs — Working with the Container registry"
    url: "https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry"
videos:
  - title: "Helm : écrire un chart pas à pas (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+helm+creer+chart+template"
    channel: "Xavki"
    lang: fr
  - title: "Kustomize tutorial base overlays (search)"
    url: "https://www.youtube.com/results?search_query=kustomize+tutorial+base+overlays"
    lang: en
---

## Contexte

Tes manifestes `relay` sont écrits à la main pour un seul environnement. Tu vas les transformer en **chart Helm** réutilisable, l'installer en `staging` et en `prod` avec des réglages différents, le publier comme un artefact versionné sur GHCR, puis obtenir le même résultat avec **Kustomize** pour comparer les deux approches sur un cas réel.

| | staging | prod |
|---|---|---|
| Namespace | `relay-staging` | `relay-prod` |
| Hôte | `staging.relay.localhost` | `prod.relay.localhost` |
| Réplicas | 1 fixe | HPA 2 à 5 |
| LOG_LEVEL | debug | warning |
| Version | 1.1.0 | 1.0.0 puis 1.1.0 |

Prérequis : les images `ghcr.io/<pseudo>/relay:1.0.0` et `1.1.0` chargées dans kind (lab 06) et Traefik installé (lab 09).

```bash
kubectl config use-context kind-mechops
kubectl get ingressclass traefik
mkdir -p ~/code/devops-journey/kubernetes/helm && cd ~/code/devops-journey/kubernetes/helm
```

## Étape 1 — metrics-server et squelette

Le HPA a besoin de metrics-server, absent de kind :

```bash
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm upgrade --install metrics-server metrics-server/metrics-server -n kube-system \
  --set 'args={--kubelet-insecure-tls}'
kubectl -n kube-system rollout status deploy/metrics-server
kubectl top nodes            # peut demander une minute avant d'afficher des valeurs
```

Génère le squelette, puis vide les templates d'exemple pour écrire les tiens :

```bash
helm create relay
rm -rf relay/templates/*
mkdir -p relay/templates/tests
```

## Étape 2 — Chart.yaml et values.yaml

```yaml
# relay/Chart.yaml
apiVersion: v2
name: relay
description: API fil rouge du parcours MechOps
type: application
version: 0.1.0
appVersion: "1.1.0"
keywords: ["mechops", "relay", "flask"]
```

```yaml
# relay/values.yaml
replicaCount: 2

image:
  repository: ghcr.io/<pseudo>/relay
  tag: ""                       # vide = appVersion
  pullPolicy: IfNotPresent

config:                         # variables non sensibles, dans une ConfigMap
  LOG_LEVEL: info

database:
  existingSecret: ""            # nom d'un Secret contenant DATABASE_URL (facultatif)
  secretKey: DATABASE_URL

service:
  port: 80

resources:
  requests:
    cpu: 50m
    memory: 64Mi
  limits:
    memory: 128Mi

podSecurityContext:
  runAsNonRoot: true
  runAsUser: 10001
  runAsGroup: 10001
  seccompProfile:
    type: RuntimeDefault

securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities:
    drop: ["ALL"]

ingress:
  enabled: false
  className: traefik
  host: relay.localhost
  tls:
    enabled: false
    secretName: ""

autoscaling:
  enabled: false
  minReplicas: 2
  maxReplicas: 5
  targetCPUUtilizationPercentage: 70
```

## Étape 3 — Les templates

```text
{{/* relay/templates/_helpers.tpl */}}
{{- define "relay.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "relay.selectorLabels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "relay.version" -}}
{{- .Values.image.tag | default .Chart.AppVersion -}}
{{- end -}}

{{- define "relay.labels" -}}
{{ include "relay.selectorLabels" . }}
app.kubernetes.io/version: {{ include "relay.version" . | quote }}
app.kubernetes.io/part-of: mechops
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end -}}
```

```yaml
# relay/templates/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ include "relay.fullname" . }}
  labels:
    {{- include "relay.labels" . | nindent 4 }}
data:
  APP_VERSION: {{ include "relay.version" . | quote }}
  {{- range $key, $value := .Values.config }}
  {{ $key }}: {{ $value | quote }}
  {{- end }}
```

```yaml
# relay/templates/deployment.yaml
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
  revisionHistoryLimit: 5
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      {{- include "relay.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "relay.labels" . | nindent 8 }}
      annotations:
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . | sha256sum }}
    spec:
      automountServiceAccountToken: false
      securityContext:
        {{- toYaml .Values.podSecurityContext | nindent 8 }}
      containers:
        - name: relay
          image: "{{ .Values.image.repository }}:{{ include "relay.version" . }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
          ports:
            - name: http
              containerPort: 8080
          envFrom:
            - configMapRef:
                name: {{ include "relay.fullname" . }}
          {{- with .Values.database.existingSecret }}
          env:
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef:
                  name: {{ . }}
                  key: {{ $.Values.database.secretKey }}
          {{- end }}
          securityContext:
            {{- toYaml .Values.securityContext | nindent 12 }}
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
          startupProbe:
            httpGet: { path: /healthz, port: http }
            periodSeconds: 2
            failureThreshold: 15
          livenessProbe:
            httpGet: { path: /healthz, port: http }
            periodSeconds: 10
          readinessProbe:
            httpGet: { path: /readyz, port: http }
            periodSeconds: 5
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir:
            sizeLimit: 64Mi
```

```yaml
# relay/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: {{ include "relay.fullname" . }}
  labels:
    {{- include "relay.labels" . | nindent 4 }}
spec:
  selector:
    {{- include "relay.selectorLabels" . | nindent 4 }}
  ports:
    - name: http
      port: {{ .Values.service.port }}
      targetPort: http
```

```yaml
# relay/templates/ingress.yaml
{{- if .Values.ingress.enabled }}
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: {{ include "relay.fullname" . }}
  labels:
    {{- include "relay.labels" . | nindent 4 }}
spec:
  ingressClassName: {{ .Values.ingress.className }}
  {{- if .Values.ingress.tls.enabled }}
  tls:
    - hosts:
        - {{ .Values.ingress.host | quote }}
      secretName: {{ required "ingress.tls.secretName est obligatoire quand le TLS est activé" .Values.ingress.tls.secretName }}
  {{- end }}
  rules:
    - host: {{ .Values.ingress.host | quote }}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: {{ include "relay.fullname" . }}
                port:
                  name: http
{{- end }}
```

```yaml
# relay/templates/hpa.yaml
{{- if .Values.autoscaling.enabled }}
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: {{ include "relay.fullname" . }}
  labels:
    {{- include "relay.labels" . | nindent 4 }}
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: {{ include "relay.fullname" . }}
  minReplicas: {{ .Values.autoscaling.minReplicas }}
  maxReplicas: {{ .Values.autoscaling.maxReplicas }}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: {{ .Values.autoscaling.targetCPUUtilizationPercentage }}
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 120
{{- end }}
```

```yaml
# relay/templates/tests/test-connection.yaml
apiVersion: v1
kind: Pod
metadata:
  name: {{ include "relay.fullname" . }}-test
  labels:
    {{- include "relay.labels" . | nindent 4 }}
  annotations:
    helm.sh/hook: test
    helm.sh/hook-delete-policy: before-hook-creation,hook-succeeded
spec:
  restartPolicy: Never
  securityContext:
    {{- toYaml .Values.podSecurityContext | nindent 4 }}
  containers:
    - name: curl
      image: curlimages/curl:8.10.1
      args: ["-fsS", "http://{{ include "relay.fullname" . }}:{{ .Values.service.port }}/readyz"]
      securityContext:
        {{- toYaml .Values.securityContext | nindent 8 }}
```

Ajoute enfin un `relay/templates/NOTES.txt` :

```text
relay {{ include "relay.version" . }} installé dans {{ .Release.Namespace }}.
{{- if .Values.ingress.enabled }}
URL : http://{{ .Values.ingress.host }}/
{{- else }}
kubectl -n {{ .Release.Namespace }} port-forward svc/{{ include "relay.fullname" . }} 8080:{{ .Values.service.port }}
{{- end }}
```

## Étape 4 — Valider

```bash
helm lint ./relay
helm template demo ./relay | less
helm template demo ./relay --set ingress.enabled=true --set autoscaling.enabled=true \
  | grep -E '^kind:|replicas:'          # pas de replicas quand le HPA est actif
helm template demo ./relay --set ingress.enabled=true --set ingress.tls.enabled=true
# Error: ... ingress.tls.secretName est obligatoire quand le TLS est activé
helm template demo ./relay | kubectl apply --dry-run=server -f -   # validation par l'API
```

## Étape 5 — Deux environnements

```yaml
# values-staging.yaml
replicaCount: 1
config:
  LOG_LEVEL: debug
ingress:
  enabled: true
  host: staging.relay.localhost
```

```yaml
# values-prod.yaml
image:
  tag: "1.0.0"
config:
  LOG_LEVEL: warning
resources:
  requests:
    cpu: 100m
    memory: 96Mi
  limits:
    memory: 192Mi
ingress:
  enabled: true
  host: prod.relay.localhost
autoscaling:
  enabled: true
  minReplicas: 2
  maxReplicas: 5
```

```bash
for env in staging prod; do
  kubectl create namespace relay-$env --dry-run=client -o yaml | kubectl apply -f -
  kubectl label --overwrite ns relay-$env pod-security.kubernetes.io/enforce=restricted
  helm upgrade --install relay ./relay -n relay-$env -f values-$env.yaml --wait --timeout 3m
done

helm list -A
kubectl get deploy,hpa,ingress -n relay-staging
kubectl get deploy,hpa,ingress -n relay-prod
helm test relay -n relay-prod

curl -s http://staging.relay.localhost/ ; echo     # version 1.1.0
curl -s http://prod.relay.localhost/ ; echo        # version 1.0.0
```

> [!NOTE]
> Le nom de release `relay` contient le nom du chart : le helper `relay.fullname` produit donc `relay` et non `relay-relay`. Les deux releases ne se gênent pas, car elles vivent dans deux namespaces différents.

## Étape 6 — Upgrade, échec, rollback

Monte la prod en 1.1.0 :

```bash
helm upgrade relay ./relay -n relay-prod -f values-prod.yaml --set image.tag=1.1.0 --wait
helm history relay -n relay-prod
curl -s http://prod.relay.localhost/ ; echo
```

Change une valeur de config et constate le rollout déclenché par le checksum :

```bash
helm upgrade relay ./relay -n relay-prod -f values-prod.yaml --set image.tag=1.1.0 \
  --set config.LOG_LEVEL=info --wait
kubectl -n relay-prod rollout history deploy/relay
```

Provoque un échec avec une image inexistante et le retour automatique :

```bash
helm upgrade relay ./relay -n relay-prod -f values-prod.yaml --set image.tag=9.9.9 \
  --wait --timeout 90s --atomic      # Helm 4 : --rollback-on-failure
helm history relay -n relay-prod     # révision failed puis rollback automatique
```

Rollback manuel vers une révision précise :

```bash
helm rollback relay 1 -n relay-prod --wait
curl -s http://prod.relay.localhost/ ; echo        # retour en 1.0.0
```

## Étape 7 — Publier sur GHCR

Crée un jeton GitHub (*Settings → Developer settings → Personal access tokens → Tokens (classic)*) avec le seul scope `write:packages` et une expiration de 7 jours. Ne le colle jamais dans un fichier.

```bash
read -rs GHCR_TOKEN          # colle le jeton, rien ne s'affiche
echo "$GHCR_TOKEN" | helm registry login ghcr.io -u <pseudo> --password-stdin
unset GHCR_TOKEN

helm package ./relay                                    # relay-0.1.0.tgz
helm push relay-0.1.0.tgz oci://ghcr.io/<pseudo>/charts
helm show chart oci://ghcr.io/<pseudo>/charts/relay --version 0.1.0
```

Sur GitHub, ouvre l'onglet *Packages* de ton profil : le paquet `charts/relay` est apparu. Passe sa visibilité en *Public* si tu veux l'installer sans authentification. Réinstalle staging depuis le registre :

```bash
helm upgrade --install relay oci://ghcr.io/<pseudo>/charts/relay --version 0.1.0 \
  -n relay-staging -f values-staging.yaml --wait
helm list -n relay-staging      # CHART relay-0.1.0
helm registry logout ghcr.io
```

> [!IMPORTANT]
> Une version de chart publiée est immuable par convention : toute modification des templates impose d'incrémenter `version` dans `Chart.yaml` avant de republier. Ta CI peut automatiser ce package/push à chaque tag Git.

## Étape 8 — La même chose avec Kustomize

```bash
mkdir -p ~/code/devops-journey/kubernetes/kustomize/{base,overlays/staging,overlays/prod}
cd ~/code/devops-journey/kubernetes/kustomize
```

```yaml
# base/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
spec:
  replicas: 2
  revisionHistoryLimit: 5
  selector:
    matchLabels:
      app.kubernetes.io/name: relay
  template:
    metadata:
      labels:
        app.kubernetes.io/name: relay
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        runAsGroup: 10001
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:1.1.0
          ports:
            - name: http
              containerPort: 8080
          envFrom:
            - configMapRef:
                name: relay-config
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: ["ALL"] }
          resources:
            requests: { cpu: 50m, memory: 64Mi }
            limits: { memory: 128Mi }
          readinessProbe:
            httpGet: { path: /readyz, port: http }
          livenessProbe:
            httpGet: { path: /healthz, port: http }
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir: {}
```

```yaml
# base/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: relay
spec:
  selector:
    app.kubernetes.io/name: relay
  ports:
    - name: http
      port: 80
      targetPort: http
```

```yaml
# base/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: relay
spec:
  ingressClassName: traefik
  rules:
    - host: relay.localhost
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: relay
                port:
                  name: http
```

```yaml
# base/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
  - ingress.yaml
labels:
  - pairs:
      app.kubernetes.io/part-of: mechops
      app.kubernetes.io/managed-by: kustomize
configMapGenerator:
  - name: relay-config
    literals:
      - LOG_LEVEL=info
      - APP_VERSION=1.1.0
```

```yaml
# overlays/staging/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: relay-kz-staging
resources:
  - ../../base
replicas:
  - name: relay
    count: 1
configMapGenerator:
  - name: relay-config
    behavior: merge
    literals:
      - LOG_LEVEL=debug
patches:
  - target:
      kind: Ingress
      name: relay
    patch: |-
      - op: replace
        path: /spec/rules/0/host
        value: kz-staging.relay.localhost
```

```yaml
# overlays/prod/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: relay
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: relay
  minReplicas: 2
  maxReplicas: 5
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

```yaml
# overlays/prod/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: relay-kz-prod
resources:
  - ../../base
  - hpa.yaml
images:
  - name: ghcr.io/<pseudo>/relay
    newTag: 1.0.0
configMapGenerator:
  - name: relay-config
    behavior: merge
    literals:
      - LOG_LEVEL=warning
      - APP_VERSION=1.0.0
patches:
  - target:
      kind: Ingress
      name: relay
    patch: |-
      - op: replace
        path: /spec/rules/0/host
        value: kz-prod.relay.localhost
  - target:
      kind: Deployment
      name: relay
    patch: |-
      - op: remove
        path: /spec/replicas
```

```bash
kubectl kustomize overlays/prod | less      # observe relay-config-<hachage> et les références réécrites
for env in staging prod; do
  kubectl create namespace relay-kz-$env --dry-run=client -o yaml | kubectl apply -f -
  kubectl apply -k overlays/$env
  kubectl -n relay-kz-$env rollout status deploy/relay
done
curl -s http://kz-staging.relay.localhost/ ; echo
curl -s http://kz-prod.relay.localhost/ ; echo
```

Change `LOG_LEVEL` dans l'overlay prod, réapplique, et constate qu'une nouvelle ConfigMap suffixée apparaît et qu'un rollout a eu lieu :

```bash
kubectl -n relay-kz-prod get configmaps
kubectl -n relay-kz-prod rollout history deploy/relay
```

Versionne tout :

```bash
cd ~/code/devops-journey
echo "*.tgz" >> kubernetes/helm/.gitignore
git add kubernetes/helm kubernetes/kustomize
git commit -m "feat(k8s): relay Helm chart (OCI on GHCR) and Kustomize overlays"
git push
```

## Vérification

```bash
helm lint ~/code/devops-journey/kubernetes/helm/relay                          # 0 chart(s) failed
helm list -A | grep relay                                                     # relay-staging et relay-prod deployed
kubectl -n relay-prod get hpa relay                                           # TARGETS en %, pas <unknown>
kubectl -n relay-prod get deploy relay -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
helm show chart oci://ghcr.io/<pseudo>/charts/relay --version 0.1.0 | grep ^version
kubectl -n relay-kz-prod get cm -o name | grep relay-config-                  # nom suffixé par hachage
for h in staging prod kz-staging kz-prod; do curl -s http://$h.relay.localhost/; echo; done
```

<details>
<summary>Dépannage : erreurs de template et d'indentation</summary>

1. `error converting YAML to JSON: yaml: line N` : rends le template avec `helm template demo ./relay --debug` ; la sortie montre le YAML fautif. C'est presque toujours un `nindent` au mauvais niveau ou un `{{-` qui a mangé un retour à la ligne.
2. `nil pointer evaluating interface {}.enabled` : une clé parente manque dans values (par exemple `ingress:` absent d'un fichier qui remplace tout le bloc). Garde les valeurs par défaut complètes dans `values.yaml`.
3. Dans un `with` ou un `range`, `.Values` n'existe plus : utilise `$.Values`.

</details>

<details>
<summary>Dépannage : pods refusés par Pod Security ou en CreateContainerError</summary>

1. `kubectl -n relay-prod describe rs` montre `violates PodSecurity "restricted:latest"` : un champ de securityContext manque. Compare avec les values du chart.
2. `container has runAsNonRoot and image will run as root` : l'image n'a pas d'utilisateur non root ; `runAsUser: 10001` dans les values règle le cas.
3. L'application plante en écrivant un fichier : avec `readOnlyRootFilesystem`, seul `/tmp` est inscriptible. Ajoute un emptyDir au chemin concerné.

</details>

<details>
<summary>Dépannage : helm push refusé (denied ou unauthorized)</summary>

1. Le jeton doit avoir le scope `write:packages` ; un jeton à granularité fine doit avoir l'accès aux paquets.
2. Le nom du dépôt OCI doit être en minuscules : `oci://ghcr.io/<pseudo-en-minuscules>/charts`.
3. Si le paquet existe déjà et est lié à un dépôt, vérifie que ton compte a le rôle d'écriture sur ce paquet.

</details>

<details>
<summary>Solution : HPA en unknown</summary>

`kubectl -n relay-prod describe hpa relay` : si le message parle de `metrics.k8s.io`, metrics-server ne répond pas (`kubectl -n kube-system logs deploy/metrics-server`, l'option `--kubelet-insecure-tls` est indispensable dans kind). Si le message parle de requests manquantes, vérifie que `resources.requests.cpu` est bien rendu dans le Deployment.

</details>

## Pour aller plus loin

- Ajoute un `values.schema.json` qui impose `image.repository` et borne `replicaCount` ; `helm lint` le vérifie.
- Écris un workflow GitHub Actions qui fait `helm lint`, `helm template | kubeconform`, puis `helm push` sur chaque tag `chart-v*`.
- Décris les deux environnements dans un `helmfile.yaml` et compare avec ce que tu feras avec Argo CD dans la piste GitOps.
