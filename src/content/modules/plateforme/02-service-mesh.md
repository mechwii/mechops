---
title: "Service mesh : mTLS, routage fin et architectures sidecar, ambient, eBPF"
description: "Ce qu'apporte un service mesh, comment fonctionnent sidecars, mode ambient et eBPF, comment comparer Istio, Linkerd et Cilium, et surtout quand ne pas en installer."
track: plateforme
order: 2
kind: lesson
level: expert
duration: 40
objectives:
  - "Expliquer le plan de données et le plan de contrôle d'un service mesh"
  - "Comparer les architectures sidecar, ambient (ztunnel + waypoint) et eBPF par nœud"
  - "Mettre en place du mTLS strict et un découpage de trafic pondéré"
  - "Choisir entre Istio, Linkerd et Cilium selon un contexte donné"
  - "Argumenter quand un service mesh est une mauvaise idée"
prerequisites:
  - "plateforme/01-platform-engineering"
sources:
  - title: "Cilium sur Kubernetes"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/cilium/"
    author: "Stéphane Robert"
  - title: "Istio — Ambient mode overview"
    url: "https://istio.io/latest/docs/ambient/overview/"
  - title: "Linkerd — Documentation"
    url: "https://linkerd.io/2/overview/"
  - title: "Cilium — Service Mesh"
    url: "https://docs.cilium.io/en/stable/network/servicemesh/"
  - title: "Kubernetes — Gateway API"
    url: "https://kubernetes.io/docs/concepts/services-networking/gateway/"
videos:
  - title: "Istio ambient mesh explained (search)"
    url: "https://www.youtube.com/results?search_query=istio+ambient+mesh+ztunnel+waypoint+explained"
    lang: en
  - title: "Service mesh Istio Linkerd (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+service+mesh+istio+linkerd"
    channel: "Xavki"
    lang: fr
quiz:
  - q: "En mode ambient d'Istio, quel composant assure le mTLS et l'identité au niveau L4 ?"
    options: ["Un sidecar Envoy par pod", "ztunnel, un DaemonSet par nœud", "Le waypoint proxy", "kube-proxy"]
    answer: 1
    explain: "ztunnel tourne sur chaque nœud et gère le chiffrement mTLS (tunnel HBONE) et les politiques L4. Le waypoint, facultatif, ajoute le traitement L7 (routage HTTP, retries, autorisations par chemin)."
  - q: "Pourquoi la PeerAuthentication en mode PERMISSIVE est-elle une étape et non une cible ?"
    options: ["Elle désactive les métriques", "Elle accepte encore le trafic en clair, donc n'empêche pas un attaquant d'appeler le service sans identité", "Elle n'est pas supportée par Envoy", "Elle double la latence"]
    answer: 1
    explain: "PERMISSIVE accepte mTLS et texte clair pour faciliter la migration. Tant qu'on n'est pas passé en STRICT, un client hors mesh peut parler au service sans identité vérifiée."
  - q: "Dans quel cas un service mesh est-il le MOINS justifié ?"
    options: ["40 microservices polyglottes avec exigence de mTLS partout", "Une application monolithique et sa base de données sur un petit cluster", "Des déploiements canary fréquents sur plusieurs services", "Une exigence d'audit des flux est-ouest"]
    answer: 1
    explain: "Avec un monolithe et une base, il y a très peu de trafic est-ouest. Le mesh ajoute de la complexité, de la latence et des ressources pour un bénéfice quasi nul. Une NetworkPolicy et TLS côté base suffisent."
  - q: "Quelle ressource standard permet de pondérer le trafic entre deux versions de façon portable entre implémentations ?"
    options: ["Ingress avec annotation", "HTTPRoute de la Gateway API avec des backendRefs pondérés", "Service de type LoadBalancer", "EndpointSlice"]
    answer: 1
    explain: "HTTPRoute accepte plusieurs backendRefs avec un champ weight. Istio, Linkerd et Cilium la supportent, ce qui évite de s'enfermer dans une CRD propriétaire."
---

## Le problème

Dans un cluster avec des dizaines de services, chaque appel réseau entre services (trafic **est-ouest**) pose les mêmes questions :

- **Sécurité** : qui appelle qui ? Le trafic est-il chiffré ? L'appelant est-il bien celui qu'il prétend ?
- **Fiabilité** : que se passe-t-il si un service répond lentement ? Retries, timeouts, disjoncteurs ?
- **Observabilité** : quel est le taux d'erreur et la latence de chaque liaison ?
- **Livraison** : comment envoyer 5 % du trafic sur la nouvelle version ?

On peut coder tout ça dans chaque application, avec une bibliothèque par langage. Un **service mesh** sort ces responsabilités de l'application et les place dans l'infrastructure réseau, de façon uniforme.

## Plan de données, plan de contrôle

```text
           ┌───────────── plan de contrôle ─────────────┐
           │  istiod / linkerd-control-plane / cilium   │
           │  (certificats, config, découverte)         │
           └──────────────┬─────────────────────────────┘
                          │ config xDS, identités SPIFFE
        ┌─────────────────┼─────────────────┐
        ▼                 ▼                 ▼
   [proxy]──mTLS──▶[proxy]──mTLS──▶[proxy]      ← plan de données
   service A        service B        service C
```

Le **plan de données** intercepte et traite chaque connexion. Le **plan de contrôle** distribue la configuration et émet les certificats. L'identité d'une charge de travail est généralement dérivée de son ServiceAccount Kubernetes, au format SPIFFE : `spiffe://cluster.local/ns/relay/sa/relay`.

## Trois architectures de plan de données

### Sidecar

Un proxy est injecté dans **chaque pod** (Envoy pour Istio, `linkerd2-proxy` écrit en Rust pour Linkerd). Les règles iptables du pod redirigent tout le trafic vers lui.

- Avantages : isolation forte (un proxy par charge), modèle éprouvé, L7 partout.
- Inconvénients : coût mémoire et CPU multiplié par le nombre de pods, latence ajoutée à chaque saut, redémarrage des pods pour mettre à jour le proxy, problèmes d'ordre de démarrage (Jobs qui ne se terminent pas, conteneurs init qui n'ont pas encore de réseau). Les *native sidecars* de Kubernetes (conteneurs init avec `restartPolicy: Always`) règlent une partie de ces soucis.

### Ambient (Istio)

Istio sépare les couches :

- **ztunnel** : un DaemonSet par nœud, écrit en Rust, qui gère L4 : mTLS via le tunnel HBONE, identité, autorisations L4, télémétrie TCP.
- **waypoint proxy** : un Envoy déployé **par namespace ou par service**, uniquement si tu as besoin de L7 (routage HTTP, retries, politiques par chemin).

```bash
kubectl label namespace relay istio.io/dataplane-mode=ambient
istioctl waypoint apply -n relay --enroll-namespace
```

Pas d'injection, pas de redémarrage des pods, et on ne paie le L7 que là où il sert.

### eBPF par nœud (Cilium)

Cilium est d'abord un CNI. Il traite L3/L4 directement dans le noyau via eBPF, et délègue le L7 à **un Envoy par nœud** (pas par pod). Le chiffrement entre nœuds passe par WireGuard ou IPsec (*transparent encryption*), et Cilium propose une authentification mutuelle basée sur SPIFFE. Si tu utilises déjà Cilium comme CNI, ajouter des fonctions de mesh coûte peu.

> [!NOTE]
> Le chiffrement transparent WireGuard de Cilium chiffre le trafic **entre nœuds**, sur la base de l'identité du nœud. Ce n'est pas exactement la même garantie qu'un mTLS de bout en bout avec identité par charge de travail. Lis bien ce que ton exigence de conformité demande.

## mTLS strict avec Istio

La migration se fait en deux temps : d'abord `PERMISSIVE` (accepte clair et mTLS), on vérifie que tous les clients sont dans le mesh, puis `STRICT`.

```yaml
apiVersion: security.istio.io/v1
kind: PeerAuthentication
metadata:
  name: default
  namespace: relay
spec:
  mtls:
    mode: STRICT
---
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: relay-allow-frontend
  namespace: relay
spec:
  selector:
    matchLabels:
      app: relay
  action: ALLOW
  rules:
    - from:
        - source:
            principals: ["cluster.local/ns/frontend/sa/web"]
```

Avec Linkerd, le mTLS est actif **par défaut** dès qu'un pod est injecté (`linkerd.io/inject: enabled`), sans configuration. Les autorisations passent par les ressources `Server` et `AuthorizationPolicy` de Linkerd.

## Découpage de trafic portable

La **Gateway API** de Kubernetes est devenue le langage commun. Pour un canary 90/10 sur `relay` :

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: relay
  namespace: relay
spec:
  parentRefs:
    - group: ""
      kind: Service
      name: relay
  rules:
    - backendRefs:
        - name: relay-v1
          port: 8080
          weight: 90
        - name: relay-v2
          port: 8080
          weight: 10
```

Ici le `parentRef` est un **Service** : c'est le modèle GAMMA (Gateway API pour le mesh), qui s'applique au trafic est-ouest. Istio, Linkerd et Cilium le prennent en charge. Couplé à Argo Rollouts ou Flagger, le poids évolue automatiquement selon les métriques d'erreur.

## Comparaison

| Critère | Istio | Linkerd | Cilium Service Mesh |
|---|---|---|---|
| Plan de données | Sidecar Envoy ou ambient (ztunnel + waypoint) | Sidecar `linkerd2-proxy` (Rust) | eBPF + Envoy par nœud |
| mTLS | Oui, STRICT configurable | Oui, automatique | Auth mutuelle SPIFFE, chiffrement WireGuard/IPsec |
| Richesse L7 | Très élevée | Volontairement réduite | Correcte, via Envoy |
| Complexité opérationnelle | Élevée | Faible | Moyenne, liée au CNI |
| Point fort | Fonctionnalités, multi-cluster, écosystème | Simplicité, légèreté | Un seul composant réseau + mesh |

> [!WARNING]
> Vérifie le modèle de distribution avant de choisir. Depuis 2024, le projet Linkerd publie en open source des versions *edge* ; les versions *stable* sont distribuées par Buoyant avec des conditions propres. Ce genre de détail pèse lourd sur une plateforme maintenue cinq ans.

## Quand ne pas installer de mesh

Un service mesh est un système distribué de plus, sur le chemin critique de **chaque requête**. Évite-le si :

- tu as peu de services (moins d'une dizaine) ou un monolithe ;
- ton besoin réel se limite au chiffrement : TLS applicatif, cert-manager, ou le chiffrement WireGuard du CNI peuvent suffire ;
- ton besoin se limite à l'isolation : des **NetworkPolicies** font l'essentiel ;
- ton équipe n'a pas encore d'observabilité solide : tu ne sauras pas déboguer les 503 introduits par un proxy mal configuré ;
- tu veux du canary seulement à l'entrée : un Ingress controller ou une Gateway nord-sud suffit.

> [!TIP]
> Avant de déployer un mesh, écris les trois exigences précises qu'il doit satisfaire (ex. « mTLS STRICT entre tous les namespaces de prod pour l'audit », « canary automatisé sur 15 services »). Si tu n'en trouves pas trois, attends.

## À retenir

- Un mesh déplace sécurité, fiabilité et télémétrie du trafic est-ouest hors du code applicatif.
- Sidecar : isolation forte mais coûteux ; ambient : L4 par nœud et L7 à la demande ; Cilium : eBPF et Envoy par nœud.
- Passe de PERMISSIVE à STRICT une fois tous les clients dans le mesh, puis restreins avec des politiques d'autorisation.
- La Gateway API (HTTPRoute pondérée, modèle GAMMA) rend le découpage de trafic portable.
- Sans exigence précise et sans observabilité mature, un mesh ajoute plus de risques qu'il n'en retire.
