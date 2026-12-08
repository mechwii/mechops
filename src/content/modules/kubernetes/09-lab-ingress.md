---
title: "Lab — Exposer relay en HTTPS avec un contrôleur Ingress"
description: "Installer Traefik dans le cluster kind, exposer relay sur relay.localhost, router par chemin vers deux services, terminer le TLS avec un certificat auto-signé puis avec cert-manager."
track: kubernetes
order: 9
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Installer et épingler un contrôleur Ingress sur le nœud qui reçoit les ports 80/443"
  - "Écrire un Ingress avec routage par hôte et par chemin vers deux Services"
  - "Générer un certificat auto-signé et terminer le TLS dans l'Ingress"
  - "Automatiser l'émission du certificat avec cert-manager et une CA interne"
  - "Diagnostiquer une route qui renvoie 404 ou 503"
prerequisites:
  - kubernetes/06-lab-deployer-relay
  - kubernetes/08-ingress-gateway
environment:
  name: "Cluster kind `mechops` du lab 02 (ports 80/443 mappés)"
  url: "https://kind.sigs.k8s.io/docs/user/ingress/"
  note: "Gratuit. Avec k3d, Traefik est déjà installé : saute l'étape 1 et utilise le port publié sur le load balancer k3d."
tasks:
  - title: "Installer Helm puis Traefik, épinglé sur mechops-control-plane avec hostPorts 80/443"
  - title: "Déployer un second service `whoami` à côté de relay"
  - title: "Créer l'Ingress relay.localhost : / vers relay, /whoami vers whoami"
  - title: "Générer un certificat auto-signé et activer le TLS sur l'Ingress"
  - title: "Remplacer le certificat manuel par cert-manager et une CA interne"
  - title: "Provoquer et diagnostiquer un 404 et un 503"
  - title: "Versionner les manifestes dans `devops-journey/kubernetes/ingress/`"
quiz:
  - q: "Pourquoi Traefik doit-il tolérer la taint du control-plane dans ce lab ?"
    options: ["Pour avoir plus de CPU", "Parce que seul le conteneur mechops-control-plane publie les ports 80/443 du poste, et ce nœud porte une taint NoSchedule", "Parce que Traefik est un composant système", "Ce n'est pas nécessaire"]
    answer: 1
    explain: "Le nodeSelector ingress-ready=true l'envoie sur le control plane, mais sans toleration le scheduler refuse de l'y placer : le pod resterait Pending."
  - q: "Traefik renvoie « 404 page not found » sur https://relay.localhost/. Quelle est la cause la plus probable ?"
    options: ["Le pod relay est en panne", "Aucune règle ne correspond à l'hôte ou au chemin : mauvais host, mauvais ingressClassName ou entrée TLS manquante", "Le certificat est expiré", "CoreDNS est en panne"]
    answer: 1
    explain: "Un 404 du contrôleur signifie qu'aucun routeur ne correspond. Un backend sans pod prêt donnerait plutôt un 503."
  - q: "Que fait cert-manager quand tu ajoutes l'annotation cert-manager.io/cluster-issuer sur un Ingress ?"
    options: ["Il modifie l'Ingress pour pointer vers Let's Encrypt", "Il crée un objet Certificate pour les hôtes de la section tls et écrit le Secret nommé dans secretName", "Il chiffre le trafic entre pods", "Rien sans redémarrage"]
    answer: 1
    explain: "Le composant ingress-shim de cert-manager lit la section tls, crée un Certificate correspondant, et l'émetteur remplit le Secret, qu'il renouvellera avant expiration."
sources:
  - title: "Kubernetes : les Services"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/services/"
    author: "Stéphane Robert"
  - title: "kind — Ingress"
    url: "https://kind.sigs.k8s.io/docs/user/ingress/"
  - title: "Traefik — Kubernetes Ingress provider"
    url: "https://doc.traefik.io/traefik/providers/kubernetes-ingress/"
  - title: "cert-manager — CA et SelfSigned issuers"
    url: "https://cert-manager.io/docs/configuration/selfsigned/"
  - title: "Kubernetes Docs — Ingress"
    url: "https://kubernetes.io/fr/docs/concepts/services-networking/ingress/"
videos:
  - title: "Traefik et Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+traefik+kubernetes+ingress"
    channel: "Xavki"
    lang: fr
  - title: "cert-manager tutorial (search)"
    url: "https://www.youtube.com/results?search_query=cert-manager+kubernetes+tutorial+tls"
    lang: en
---

## Contexte

`relay` tourne en 3 réplicas derrière un Service ClusterIP, mais il n'est joignable que par `port-forward`. Tu vas lui donner une vraie entrée HTTPS : `https://relay.localhost/`. Le trafic arrivera sur le port 443 de ton poste, passera par le mapping kind vers le conteneur `mechops-control-plane`, puis par un hostPort jusqu'au pod Traefik, qui routera vers les pods.

```text
curl https://relay.localhost
  └─▶ 127.0.0.1:443 (poste) ─▶ mechops-control-plane:443 (extraPortMappings)
        └─▶ pod Traefik (hostPort 443 → 8443) ─▶ pods relay / whoami
```

> [!NOTE]
> Les noms en `*.localhost` résolvent vers 127.0.0.1 dans les navigateurs et dans curl. Si ton outil ne le fait pas, ajoute `127.0.0.1 relay.localhost` dans `/etc/hosts`, ou utilise `curl --resolve relay.localhost:443:127.0.0.1`.

Vérifie le point de départ :

```bash
kubectl config use-context kind-mechops
kubectl -n relay get deploy relay svc relay
```

S'ils n'existent pas, réapplique les manifestes du lab 06.

## Étape 1 — Installer Traefik

Installe Helm (détaillé dans la leçon Helm) :

```bash
brew install helm        # macOS / Linuxbrew
# ou : curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
helm version
```

Prépare les valeurs adaptées à kind :

```bash
mkdir -p ~/code/devops-journey/kubernetes/ingress && cd ~/code/devops-journey/kubernetes/ingress
```

```yaml
# traefik-values.yaml
nodeSelector:
  ingress-ready: "true"
tolerations:
  - key: node-role.kubernetes.io/control-plane
    operator: Exists
    effect: NoSchedule
ports:
  web:
    hostPort: 80          # port 80 du nœud → port 8000 du conteneur
  websecure:
    hostPort: 443         # port 443 du nœud → port 8443 du conteneur
service:
  type: NodePort          # pas de LoadBalancer disponible dans kind
updateStrategy:
  type: RollingUpdate
  rollingUpdate:
    maxUnavailable: 1     # un seul nœud peut porter les hostPorts : pas de surge possible
    maxSurge: 0
ingressClass:
  enabled: true
  isDefaultClass: true
logs:
  access:
    enabled: true
```

```bash
helm repo add traefik https://traefik.github.io/charts
helm repo update
helm upgrade --install traefik traefik/traefik \
  --namespace traefik --create-namespace -f traefik-values.yaml
kubectl -n traefik rollout status deploy/traefik
kubectl -n traefik get pods -o wide        # NODE = mechops-control-plane
kubectl get ingressclass
curl -s http://localhost/                  # 404 page not found : Traefik répond, aucune route encore
```

> [!TIP]
> Le 404 de Traefik est une bonne nouvelle : la chaîne poste → kind → hostPort → Traefik fonctionne. Si curl répond « connection refused », le problème est avant Traefik.

## Étape 2 — Un second service : whoami

`traefik/whoami` renvoie les en-têtes reçus, quel que soit le chemin. Idéal pour voir ce que le contrôleur transmet.

```yaml
# whoami.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: whoami
  namespace: relay
  labels:
    app.kubernetes.io/name: whoami
spec:
  replicas: 2
  selector:
    matchLabels:
      app.kubernetes.io/name: whoami
  template:
    metadata:
      labels:
        app.kubernetes.io/name: whoami
    spec:
      containers:
        - name: whoami
          image: traefik/whoami:v1.10
          ports:
            - name: http
              containerPort: 80
          resources:
            requests: { cpu: 10m, memory: 16Mi }
            limits: { memory: 32Mi }
          readinessProbe:
            httpGet: { path: /health, port: http }
---
apiVersion: v1
kind: Service
metadata:
  name: whoami
  namespace: relay
spec:
  selector:
    app.kubernetes.io/name: whoami
  ports:
    - name: http
      port: 80
      targetPort: http
```

```bash
kubectl apply -f whoami.yaml
kubectl -n relay rollout status deploy/whoami
```

## Étape 3 — L'Ingress HTTP

```yaml
# ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: relay
  namespace: relay
spec:
  ingressClassName: traefik
  rules:
    - host: relay.localhost
      http:
        paths:
          - path: /whoami
            pathType: Prefix
            backend:
              service:
                name: whoami
                port:
                  name: http
          - path: /
            pathType: Prefix
            backend:
              service:
                name: relay
                port:
                  name: http
```

```bash
kubectl apply -f ingress.yaml
kubectl -n relay get ingress relay
kubectl -n relay describe ingress relay

curl -s http://relay.localhost/ ; echo                  # JSON de relay
curl -s http://relay.localhost/healthz ; echo
curl -s http://relay.localhost/whoami | head -15         # réponse de whoami
for i in $(seq 1 6); do curl -s http://relay.localhost/; echo; done   # hostnames qui tournent
```

Dans la réponse de whoami, repère les en-têtes `X-Forwarded-For`, `X-Forwarded-Host` et `X-Real-Ip` ajoutés par Traefik.

## Étape 4 — TLS avec un certificat auto-signé

```bash
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout relay.key -out relay.crt \
  -subj "/CN=relay.localhost" \
  -addext "subjectAltName=DNS:relay.localhost"

openssl x509 -in relay.crt -noout -subject -ext subjectAltName -enddate
kubectl -n relay create secret tls relay-tls --cert=relay.crt --key=relay.key
echo "relay.key" >> .gitignore      # une clé privée ne va jamais dans Git
```

Ajoute la section `tls` dans `ingress.yaml`, au même niveau que `rules` :

```yaml
spec:
  ingressClassName: traefik
  tls:
    - hosts:
        - relay.localhost
      secretName: relay-tls
  rules:
    # ... inchangé
```

```bash
kubectl apply -f ingress.yaml
curl -s https://relay.localhost/ ; echo                         # échoue : certificat inconnu
curl -sk https://relay.localhost/ ; echo                        # -k ignore la vérification
curl -s --cacert relay.crt https://relay.localhost/ ; echo      # vérification avec notre cert
curl -sv --cacert relay.crt https://relay.localhost/ 2>&1 | grep -E 'subject:|issuer:|SSL connection'
```

> [!CAUTION]
> `curl -k` désactive toute vérification TLS. Il sert à diagnostiquer, jamais dans un script ou une sonde de production : un attaquant en position intermédiaire passerait inaperçu.

## Étape 5 — cert-manager et une CA interne

Gérer des certificats à la main ne tient pas : ils expirent et personne n'y pense. cert-manager s'en charge.

```bash
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml
kubectl -n cert-manager rollout status deploy/cert-manager-webhook --timeout=180s
```

Crée une petite PKI : un émetteur auto-signé fabrique un certificat de CA, puis un émetteur CA signe les certificats des applications.

```yaml
# pki.yaml
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: selfsigned
spec:
  selfSigned: {}
---
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: mechops-ca
  namespace: cert-manager
spec:
  isCA: true
  commonName: MechOps Lab CA
  secretName: mechops-ca
  duration: 8760h
  privateKey:
    algorithm: ECDSA
    size: 256
  issuerRef:
    name: selfsigned
    kind: ClusterIssuer
---
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: mechops-ca
spec:
  ca:
    secretName: mechops-ca     # lu dans le namespace cert-manager pour un ClusterIssuer
```

```bash
kubectl apply -f pki.yaml
kubectl get clusterissuer
kubectl -n cert-manager get certificate mechops-ca
```

Remplace le Secret manuel par un Secret géré : supprime l'ancien, renomme le `secretName` en `relay-tls-cm` et ajoute l'annotation sur l'Ingress :

```yaml
metadata:
  name: relay
  namespace: relay
  annotations:
    cert-manager.io/cluster-issuer: mechops-ca
spec:
  ingressClassName: traefik
  tls:
    - hosts:
        - relay.localhost
      secretName: relay-tls-cm
```

```bash
kubectl -n relay delete secret relay-tls
kubectl apply -f ingress.yaml
kubectl -n relay get certificate -w           # READY=True au bout de quelques secondes (Ctrl-C)
kubectl -n relay describe certificate relay-tls-cm | tail -5

kubectl -n cert-manager get secret mechops-ca -o jsonpath='{.data.ca\.crt}' | base64 -d > mechops-ca.crt
curl -s --cacert mechops-ca.crt https://relay.localhost/ ; echo
```

Le certificat est maintenant signé par ta CA et sera renouvelé automatiquement avant expiration.

## Étape 6 — Provoquer des erreurs

```bash
# 404 : hôte inconnu
curl -sk -o /dev/null -w '%{http_code}\n' https://autre.localhost/

# 503 : backend sans pod prêt
kubectl -n relay scale deploy whoami --replicas=0
curl -sk -o /dev/null -w '%{http_code}\n' https://relay.localhost/whoami
kubectl -n relay get endpointslices -l kubernetes.io/service-name=whoami
kubectl -n relay scale deploy whoami --replicas=2

# Logs d'accès de Traefik
kubectl -n traefik logs deploy/traefik --tail=5
```

## Étape 7 — Versionner

```bash
cd ~/code/devops-journey
echo "*.key" >> kubernetes/ingress/.gitignore
git add kubernetes/ingress/
git commit -m "feat(k8s): Traefik ingress with TLS via cert-manager for relay"
git push
```

## Vérification

```bash
kubectl -n traefik get pods -o wide | grep control-plane
kubectl -n relay get ingress relay -o jsonpath='{.spec.tls[0].secretName}{"\n"}'            # relay-tls-cm
kubectl -n relay get certificate relay-tls-cm -o jsonpath='{.status.conditions[0].status}{"\n"}'   # True
curl -s --cacert ~/code/devops-journey/kubernetes/ingress/mechops-ca.crt https://relay.localhost/ ; echo
curl -s --cacert ~/code/devops-journey/kubernetes/ingress/mechops-ca.crt -o /dev/null -w '%{http_code}\n' https://relay.localhost/whoami   # 200
```

<details>
<summary>Dépannage : le pod Traefik reste Pending</summary>

1. `kubectl -n traefik describe pod -l app.kubernetes.io/name=traefik` et lis l'événement `FailedScheduling`.
2. `untolerated taint` : la toleration manque ou est mal indentée dans `traefik-values.yaml`.
3. `didn't have free ports` : un autre pod occupe déjà le hostPort 80 ou 443 sur ce nœud (un ancien contrôleur Ingress ?). Supprime-le.
4. `didn't match Pod's node affinity/selector` : vérifie le label avec `kubectl get nodes -l ingress-ready=true`.

</details>

<details>
<summary>Dépannage : curl « connection refused » ou « empty reply »</summary>

1. `docker port mechops-control-plane` doit lister 80 et 443. Sinon, le cluster a été créé sans le fichier du lab 02 : recrée-le.
2. Le pod Traefik tourne-t-il sur `mechops-control-plane` ? `kubectl -n traefik get pods -o wide`.
3. Les hostPorts sont-ils bien déclarés ? `kubectl -n traefik get deploy traefik -o yaml | grep -B2 -A2 hostPort`.

</details>

<details>
<summary>Dépannage : le Certificate reste READY=False</summary>

1. `kubectl -n relay describe certificate relay-tls-cm`, puis `kubectl -n relay get certificaterequest` et son `describe`.
2. `issuer not found` : le nom dans l'annotation ne correspond pas au ClusterIssuer (`kubectl get clusterissuer`).
3. Le ClusterIssuer `mechops-ca` n'est pas Ready tant que le Secret `mechops-ca` n'existe pas dans le namespace `cert-manager`.
4. Logs : `kubectl -n cert-manager logs deploy/cert-manager --tail=30`.

</details>

<details>
<summary>Solution : Ingress final complet</summary>

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: relay
  namespace: relay
  annotations:
    cert-manager.io/cluster-issuer: mechops-ca
spec:
  ingressClassName: traefik
  tls:
    - hosts:
        - relay.localhost
      secretName: relay-tls-cm
  rules:
    - host: relay.localhost
      http:
        paths:
          - path: /whoami
            pathType: Prefix
            backend:
              service:
                name: whoami
                port:
                  name: http
          - path: /
            pathType: Prefix
            backend:
              service:
                name: relay
                port:
                  name: http
```

</details>

## Pour aller plus loin

- Force la redirection HTTP vers HTTPS : dans `traefik-values.yaml`, ajoute `ports.web.redirections.entryPoint` vers `websecure` (consulte le `values.yaml` du chart, la syntaxe évolue entre versions), puis `helm upgrade`.
- Active le fournisseur Gateway API de Traefik (`providers.kubernetesGateway.enabled: true`), installe les CRD standard et réécris l'Ingress en Gateway + HTTPRoute avec un poids 90/10 entre `relay` et `whoami`.
- Importe `mechops-ca.crt` dans le magasin de certificats de ton navigateur et ouvre `https://relay.localhost` sans avertissement.
