---
title: "Ingress et Gateway API : exposer des services HTTP"
description: "La ressource Ingress et ses contrôleurs (Traefik, ingress-nginx et sa fin de vie), la terminaison TLS, puis Gateway API avec GatewayClass, Gateway et HTTPRoute, et comment migrer de l'un à l'autre."
track: kubernetes
order: 8
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Expliquer la séparation entre ressource Ingress, IngressClass et contrôleur"
  - "Écrire un Ingress avec routage par hôte, par chemin et terminaison TLS"
  - "Décrire les rôles de GatewayClass, Gateway et HTTPRoute et qui les gère"
  - "Écrire une HTTPRoute avec répartition pondérée du trafic"
  - "Planifier la migration d'Ingress vers Gateway API"
prerequisites:
  - kubernetes/07-services-dns
sources:
  - title: "Kubernetes : les Services"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/services/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Ingress"
    url: "https://kubernetes.io/docs/concepts/services-networking/ingress/"
  - title: "Gateway API — documentation officielle"
    url: "https://gateway-api.sigs.k8s.io/"
  - title: "Gateway API — Migrating from Ingress"
    url: "https://gateway-api.sigs.k8s.io/guides/migrating-from-ingress/"
  - title: "Kubernetes Docs — Gateway API"
    url: "https://kubernetes.io/docs/concepts/services-networking/gateway/"
videos:
  - title: "Kubernetes Ingress expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+ingress"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes Gateway API explained (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+gateway+api+explained+httproute"
    lang: en
quiz:
  - q: "Tu appliques un Ingress valide mais rien ne répond. Le cluster n'a aucun contrôleur Ingress. Que se passe-t-il ?"
    options: ["L'API refuse l'objet", "L'objet est stocké mais aucun composant ne le met en œuvre", "kube-proxy prend le relais", "CoreDNS route le trafic"]
    answer: 1
    explain: "Kubernetes ne fournit aucun contrôleur Ingress. La ressource n'est qu'une configuration : sans contrôleur qui la lit, il ne se passe rien."
  - q: "Dans Gateway API, quelle ressource un développeur d'application écrit-il typiquement ?"
    options: ["GatewayClass", "Gateway", "HTTPRoute", "IngressClass"]
    answer: 2
    explain: "Le fournisseur d'infrastructure livre la GatewayClass, l'équipe plateforme gère la Gateway (écouteurs, certificats, namespaces autorisés), les équipes applicatives attachent leurs HTTPRoutes."
  - q: "Avec un Ingress `pathType: Prefix` et `path: /api`, quelle requête n'est PAS routée par cette règle ?"
    options: ["/api", "/api/notes", "/apis", "/api/"]
    answer: 2
    explain: "Prefix compare des segments de chemin séparés par /. /apis ne correspond pas au segment api. Exact, à l'inverse, exige une égalité stricte."
  - q: "Comment une HTTPRoute référence-t-elle un Service d'un AUTRE namespace ?"
    options: ["Impossible", "Directement, sans condition", "Avec une ReferenceGrant créée dans le namespace du Service cible", "Avec une annotation"]
    answer: 2
    explain: "Gateway API exige le consentement du namespace cible : une ReferenceGrant y autorise explicitement les HTTPRoutes du namespace source à pointer vers ses Services."
---

## Le problème : un LoadBalancer par service, ça ne passe pas à l'échelle

Exposer chaque application avec un Service `LoadBalancer`, c'est une IP publique et un load balancer facturé par service, et aucune gestion commune du TLS, des noms d'hôte ou des chemins. Pour le HTTP, on veut **un seul point d'entrée** qui route selon l'hôte et le chemin : `relay.example.com/api` vers un service, `relay.example.com/` vers un autre, avec les certificats au même endroit. C'est le rôle de l'Ingress, puis de son successeur, Gateway API.

## Ingress : ressource et contrôleur

L'architecture repose sur trois pièces :

- la ressource **Ingress** (`networking.k8s.io/v1`) : des règles déclaratives ;
- un **contrôleur Ingress** : un reverse proxy (Traefik, HAProxy, NGINX, Envoy…) qui lit ces règles et se reconfigure ;
- une **IngressClass** qui relie les deux, pour faire cohabiter plusieurs contrôleurs.

```text
Client ──▶ LB / hostPort ──▶ Pod du contrôleur (Traefik) ──▶ Service relay ──▶ Pods relay
                                    ▲
                     lit les objets Ingress via l'API
```

Le contrôleur envoie généralement le trafic **directement aux IP des pods** (lues dans les EndpointSlices), sans repasser par la ClusterIP.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: relay
  namespace: relay
spec:
  ingressClassName: traefik
  tls:
    - hosts: ["relay.example.com"]
      secretName: relay-tls            # Secret de type kubernetes.io/tls dans le même namespace
  rules:
    - host: relay.example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: relay-api
                port:
                  name: http
          - path: /
            pathType: Prefix
            backend:
              service:
                name: relay-web
                port:
                  number: 80
```

Points importants :

- **pathType** : `Prefix` (correspondance par segments : `/api` couvre `/api/notes` mais pas `/apis`), `Exact`, ou `ImplementationSpecific` (laissé au contrôleur, à éviter).
- Le chemin le plus long gagne quand plusieurs règles correspondent.
- Sans `host`, la règle vaut pour tous les noms d'hôte.
- Une IngressClass peut être marquée par défaut avec l'annotation `ingressclass.kubernetes.io/is-default-class: "true"`.

### Les limites de l'Ingress

La spécification ne couvre que l'hôte, le chemin et le TLS. Tout le reste (redirections, réécriture d'URL, en-têtes, timeouts, canary, authentification) passe par des **annotations propres à chaque contrôleur** : `traefik.ingress.kubernetes.io/router.middlewares`, `nginx.ingress.kubernetes.io/rewrite-target`, etc. Changer de contrôleur, c'est réécrire toutes ces annotations. Et tout est dans un seul objet : impossible de déléguer proprement le TLS à l'équipe plateforme et les routes aux équipes applicatives.

> [!WARNING]
> **ingress-nginx**, le contrôleur communautaire le plus répandu, a été mis en retrait par le projet Kubernetes : maintenance au mieux jusqu'en mars 2026, puis plus aucune version ni correctif de sécurité. Ne le choisis pas pour un nouveau cluster. Ne le confonds pas avec le contrôleur NGINX de F5 (`nginx/kubernetes-ingress`), qui est un produit distinct. Pour les nouveaux projets : Traefik, HAProxy Ingress, Contour, ou directement une implémentation Gateway API. Les labs MechOps utilisent Traefik.

## Le TLS

Le certificat vit dans un Secret de type `kubernetes.io/tls` avec les clés `tls.crt` et `tls.key` :

```bash
kubectl create secret tls relay-tls --cert=relay.crt --key=relay.key -n relay
```

En production, personne ne gère ces Secrets à la main : **cert-manager** obtient et renouvelle les certificats (Let's Encrypt via ACME, une PKI interne, Vault) et écrit le Secret. Tu ajoutes une annotation `cert-manager.io/cluster-issuer: letsencrypt` sur l'Ingress, ou un objet `Certificate`.

## Gateway API : le successeur

Gateway API est un ensemble de CRD officielles (`gateway.networking.k8s.io/v1`), stables depuis la version 1.0. Elle découpe le problème **par rôle** :

| Ressource | Portée | Géré par | Contient |
|---|---|---|---|
| `GatewayClass` | Cluster | Fournisseur d'infrastructure | Quel contrôleur implémente les Gateways |
| `Gateway` | Namespace | Équipe plateforme | Écouteurs (ports, protocoles, noms d'hôte), certificats, namespaces autorisés |
| `HTTPRoute` | Namespace | Équipe applicative | Règles de routage vers des Services |
| `ReferenceGrant` | Namespace | Propriétaire de la cible | Autorisation de référence inter-namespace |

Les CRD ne sont pas installées par défaut :

```bash
# Remplace vX.Y.Z par la dernière version du canal standard (page Releases du projet)
kubectl apply --server-side -f https://github.com/kubernetes-sigs/gateway-api/releases/download/vX.Y.Z/standard-install.yaml
kubectl get crd | grep gateway.networking.k8s.io
```

Puis il faut une **implémentation** : Envoy Gateway, Traefik, Cilium, Istio, NGINX Gateway Fabric, Kong, Contour, ou les contrôleurs des clouds.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: public
  namespace: infra
spec:
  gatewayClassName: traefik
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: "*.example.com"
      tls:
        mode: Terminate
        certificateRefs:
          - name: wildcard-example-com
      allowedRoutes:
        namespaces:
          from: Selector
          selector:
            matchLabels:
              gateway-access: "true"
```

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: relay
  namespace: relay                    # namespace étiqueté gateway-access=true
spec:
  parentRefs:
    - name: public
      namespace: infra
      sectionName: https
  hostnames: ["relay.example.com"]
  rules:
    - matches:
        - path: { type: PathPrefix, value: /api }
      backendRefs:
        - name: relay-v1
          port: 80
          weight: 90
        - name: relay-v2
          port: 80
          weight: 10                  # canary : 10 % du trafic
      filters:
        - type: RequestHeaderModifier
          requestHeaderModifier:
            add:
              - name: X-Served-By
                value: gateway
    - matches:
        - path: { type: PathPrefix, value: / }
      backendRefs:
        - name: relay-web
          port: 80
```

Ce qui était des annotations devient de la **spec portable** : poids, correspondance sur en-têtes et paramètres de requête, réécriture d'URL (`URLRewrite`), redirections (`RequestRedirect`), miroir de trafic, timeouts. Les routes existent aussi pour gRPC (`GRPCRoute`, stable) et, dans les canaux expérimentaux, TCP, UDP et TLS passthrough.

```bash
kubectl get gateway -A
kubectl describe httproute relay -n relay     # conditions Accepted et ResolvedRefs dans Status.Parents
```

> [!TIP]
> Le premier réflexe de débogage Gateway API : lire `status.parents[].conditions` de la route. `Accepted=False` avec `NotAllowedByListeners` signifie que le namespace n'est pas autorisé par `allowedRoutes` ; `ResolvedRefs=False` signifie un Service introuvable ou une ReferenceGrant manquante.

## Ingress ou Gateway API ?

| Critère | Ingress | Gateway API |
|---|---|---|
| Maturité | Stable, figée (plus d'évolution de l'API) | Stable (v1), en évolution active |
| Portabilité | Faible dès qu'on sort de host/path/TLS | Forte, fonctionnalités dans la spec |
| Séparation des rôles | Aucune | Native (classe, gateway, routes) |
| Protocoles | HTTP(S) | HTTP, gRPC, TLS, TCP, UDP |
| Support outillage | Universel | Large et croissant |

## Migrer

1. Installer les CRD et une implémentation Gateway API **à côté** du contrôleur Ingress existant.
2. Convertir les Ingress avec l'outil **ingress2gateway**, qui traduit aussi une partie des annotations des contrôleurs connus, puis relire le résultat.
3. Créer une Gateway avec les mêmes certificats, tester avec `curl --resolve` sur la nouvelle IP.
4. Basculer le DNS progressivement, surveiller, puis supprimer les Ingress.

```bash
go install github.com/kubernetes-sigs/ingress2gateway@latest
ingress2gateway print --providers ingress-nginx --namespace relay
```

## À retenir

- Un Ingress n'est qu'une configuration : il faut un contrôleur, choisi via `ingressClassName`.
- `pathType: Prefix` compare par segments ; le TLS passe par un Secret `kubernetes.io/tls`, idéalement géré par cert-manager.
- ingress-nginx est en fin de vie : pour un nouveau cluster, choisis Traefik, HAProxy, Contour ou une implémentation Gateway API.
- Gateway API sépare les rôles (GatewayClass, Gateway, HTTPRoute) et met dans la spec ce qui était en annotations.
- Débogue une HTTPRoute par ses conditions `Accepted` et `ResolvedRefs`.
