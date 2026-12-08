---
title: "Services et DNS : donner une adresse stable à des pods éphémères"
description: "ClusterIP, NodePort, LoadBalancer, headless et ExternalName, EndpointSlices, noms DNS servis par CoreDNS et modes de kube-proxy : comment le trafic trouve réellement un pod."
track: kubernetes
order: 7
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Choisir le bon type de Service selon le besoin d'exposition"
  - "Relier un Service à ses pods via le sélecteur et les EndpointSlices"
  - "Construire le nom DNS complet d'un Service et d'un pod de StatefulSet"
  - "Expliquer ce que fait kube-proxy en mode iptables, IPVS ou nftables"
  - "Obtenir une IP de LoadBalancer en local avec cloud-provider-kind ou MetalLB"
prerequisites:
  - kubernetes/05-deployments
sources:
  - title: "Kubernetes : les Services"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/services/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Service"
    url: "https://kubernetes.io/fr/docs/concepts/services-networking/service/"
  - title: "Kubernetes Docs — DNS for Services and Pods"
    url: "https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/"
  - title: "kind — LoadBalancer (cloud-provider-kind)"
    url: "https://kind.sigs.k8s.io/docs/user/loadbalancer/"
  - title: "Kubernetes Docs — Virtual IPs and Service Proxies"
    url: "https://kubernetes.io/docs/reference/networking/virtual-ips/"
videos:
  - title: "Kubernetes : les Services (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+service+clusterip+nodeport"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes Services explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+kubernetes+services+explained"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Un pod du namespace `front` doit joindre le Service `relay` du namespace `relay`. Quel nom fonctionne à coup sûr ?"
    options: ["relay", "relay.relay", "relay.front.svc.cluster.local", "relay-svc"]
    answer: 1
    explain: "Un nom court ne résout que dans le namespace du client. relay.relay (service.namespace) ou le FQDN relay.relay.svc.cluster.local fonctionnent depuis n'importe quel namespace."
  - q: "Un Service a un sélecteur, mais aucune adresse dans ses EndpointSlices. Cause la plus probable ?"
    options: ["CoreDNS est en panne", "Les labels des pods ne correspondent pas au sélecteur, ou aucun pod n'est Ready", "Le Service est de type ClusterIP", "kube-proxy est en mode IPVS"]
    answer: 1
    explain: "Le contrôleur EndpointSlice n'inscrit que les pods dont les labels correspondent au sélecteur et qui sont Ready. Compare `kubectl get pods --show-labels` au sélecteur du Service."
  - q: "Que renvoie une requête DNS sur un Service headless (clusterIP: None) avec sélecteur ?"
    options: ["Une IP virtuelle unique", "Les IP des pods Ready directement", "NXDOMAIN", "L'IP du nœud"]
    answer: 1
    explain: "Sans IP virtuelle, CoreDNS renvoie un enregistrement A par pod Ready. C'est ce qu'utilisent les StatefulSets et les clients qui veulent choisir eux-mêmes leur cible."
  - q: "Un Service LoadBalancer reste en EXTERNAL-IP `<pending>` dans kind. Pourquoi ?"
    options: ["Le Service est mal écrit", "Aucun contrôleur ne sait provisionner de load balancer : il faut cloud-provider-kind ou MetalLB", "Il faut attendre 10 minutes", "Les LoadBalancer sont interdits en local"]
    answer: 1
    explain: "Le type LoadBalancer délègue la création d'une IP externe à un contrôleur (cloud-controller-manager chez un fournisseur). Sans lui, rien ne se passe ; le Service fonctionne quand même en NodePort."
---

## Le problème : les pods sont jetables

Un pod a une IP, mais elle change à chaque recréation. Un Deployment de 3 réplicas, c'est trois IP qui bougent au fil des rollouts. Si le front de `relay` devait connaître ces IP, tout casserait au premier redéploiement. Il faut une **adresse stable** qui répartit le trafic vers les pods **prêts** du moment : c'est le **Service**.

## Le modèle : sélecteur → EndpointSlices → IP virtuelle

```yaml
apiVersion: v1
kind: Service
metadata:
  name: relay
  namespace: relay
spec:
  type: ClusterIP                   # défaut
  selector:
    app.kubernetes.io/name: relay   # pods ciblés
  ports:
    - name: http
      port: 80                      # port du Service
      targetPort: http              # port nommé du conteneur (ou 8080)
      protocol: TCP
```

Trois mécanismes travaillent ensemble :

1. Le **contrôleur EndpointSlice** surveille les pods correspondant au sélecteur et publie leurs IP dans des objets `EndpointSlice` (avec, pour chacune, `ready`, `serving` et `terminating`).
2. L'API server attribue au Service une **ClusterIP** prise dans une plage dédiée (`--service-cluster-ip-range`, souvent `10.96.0.0/12`).
3. **kube-proxy**, sur chaque nœud, programme le noyau pour que tout paquet vers `ClusterIP:80` soit redirigé vers `IP_d_un_pod:8080`.

```bash
kubectl get svc relay -o wide
kubectl get endpointslices -l kubernetes.io/service-name=relay -o wide
kubectl describe svc relay | grep -E 'Selector|Endpoints|TargetPort'
```

> [!NOTE]
> L'ancien objet `Endpoints` (une seule liste par Service) existe toujours pour compatibilité mais est déprécié au profit des **EndpointSlices**, découpées en tranches de 100 adresses par défaut : sur un Service de 5 000 pods, une modification ne renvoie plus tout le monde à tous les nœuds.

La ClusterIP est **virtuelle** : aucune interface ne la porte, elle ne répond pas au ping. Seuls les ports déclarés sont traduits.

## Les types de Service

| Type | Accessible depuis | Usage |
|---|---|---|
| `ClusterIP` | L'intérieur du cluster | Communication entre services (cas par défaut) |
| `NodePort` | `IP_de_n_importe_quel_nœud:30000-32767` | Tests, intégration avec un LB externe maison |
| `LoadBalancer` | Une IP externe fournie par un contrôleur | Exposer un service TCP/UDP chez un cloud |
| `ExternalName` | Alias DNS (CNAME) vers un nom externe | Pointer `db` vers `db.prod.example.com` |
| Headless (`clusterIP: None`) | DNS direct vers les pods | StatefulSets, clients qui répartissent eux-mêmes |

Chaque type englobe le précédent : un `LoadBalancer` a aussi un NodePort et une ClusterIP.

```yaml
spec:
  type: NodePort
  ports:
    - port: 80
      targetPort: 8080
      nodePort: 30080          # facultatif, sinon tiré au hasard dans la plage
```

### LoadBalancer en local

Chez un fournisseur cloud, le cloud-controller-manager crée un vrai load balancer. Dans kind, rien ne le fait et le Service reste `EXTERNAL-IP <pending>`. Deux solutions gratuites :

- **cloud-provider-kind** : un petit programme qui tourne sur ton poste, surveille les Services `LoadBalancer` et crée pour chacun un conteneur proxy avec une IP sur le réseau Docker `kind`.

```bash
go install sigs.k8s.io/cloud-provider-kind@latest   # ou binaire depuis les releases GitHub
sudo cloud-provider-kind                              # laisse tourner dans un terminal
kubectl expose deployment relay --name relay-lb --type LoadBalancer --port 80 --target-port 8080 -n relay
kubectl get svc relay-lb -n relay -w
```

- **MetalLB** : un contrôleur dans le cluster qui annonce des IP d'un pool (mode L2/ARP ou BGP). C'est ce qu'on utilise sur du bare metal et dans les homelabs.

```yaml
apiVersion: metallb.io/v1beta1
kind: IPAddressPool
metadata:
  name: kind-pool
  namespace: metallb-system
spec:
  addresses:
    - 172.18.255.200-172.18.255.250   # une plage libre du réseau docker "kind"
---
apiVersion: metallb.io/v1beta1
kind: L2Advertisement
metadata:
  name: kind-l2
  namespace: metallb-system
```

> [!TIP]
> Sous macOS et Windows, le réseau Docker n'est pas routé depuis le poste : les IP de MetalLB ne sont joignables que depuis un conteneur. cloud-provider-kind gère ce cas en publiant aussi un port sur l'hôte. Pour le HTTP, l'Ingress ou Gateway API (leçon suivante) reste la méthode la plus pratique.

Pour le HTTP, on n'utilise d'ailleurs pas un LoadBalancer par service : on met **un** point d'entrée (Ingress ou Gateway) devant tous.

## DNS : CoreDNS

CoreDNS tourne dans `kube-system` derrière le Service `kube-dns`. Le kubelet configure le `/etc/resolv.conf` de chaque pod pour l'utiliser :

```bash
kubectl run dns --image=busybox:1.36 --restart=Never --rm -it -n relay -- cat /etc/resolv.conf
# nameserver 10.96.0.10
# search relay.svc.cluster.local svc.cluster.local cluster.local
# options ndots:5
```

Les noms disponibles :

| Nom | Résout vers |
|---|---|
| `relay` | Le Service `relay` **du namespace du client** (grâce à la liste `search`) |
| `relay.relay` | Le Service `relay` du namespace `relay` |
| `relay.relay.svc.cluster.local` | Nom complet (FQDN) |
| `postgres-0.postgres.relay.svc.cluster.local` | Le pod `postgres-0` derrière le Service headless `postgres` |
| `_http._tcp.relay.relay.svc.cluster.local` | Enregistrement SRV du port nommé `http` |

```bash
kubectl run dns --image=busybox:1.36 --restart=Never --rm -it -- nslookup relay.relay.svc.cluster.local
```

> [!WARNING]
> Avec `ndots:5`, un nom externe comme `api.github.com` (2 points) est d'abord essayé avec chaque suffixe de la liste `search` avant d'être résolu tel quel : jusqu'à 4 requêtes inutiles. Pour une application qui appelle beaucoup de domaines externes, termine les noms par un point (`api.github.com.`) ou abaisse `ndots` via `spec.dnsConfig`.

### Le Service headless

```yaml
apiVersion: v1
kind: Service
metadata:
  name: postgres
spec:
  clusterIP: None
  selector:
    app.kubernetes.io/name: postgres
  ports:
    - port: 5432
```

Pas d'IP virtuelle ni de kube-proxy : CoreDNS répond avec les IP des pods. Associé à un StatefulSet (champ `serviceName`), il donne à chaque pod un nom stable (`postgres-0.postgres`). Ajoute `publishNotReadyAddresses: true` si les pods doivent se découvrir avant d'être prêts (formation d'un cluster de base de données).

## kube-proxy : comment l'IP virtuelle devient un pod

| Mode | Principe | Remarques |
|---|---|---|
| `iptables` | Une chaîne de règles NAT par Service, choix aléatoire pondéré | Défaut historique, coût linéaire avec des milliers de Services |
| `ipvs` | Table de hachage du load balancer noyau IPVS | Plusieurs algorithmes (rr, lc…), en voie de dépréciation au profit de nftables |
| `nftables` | Réécriture moderne sur nftables | Plus performant ; mode recommandé à terme sur les noyaux récents |
| Sans kube-proxy | Le CNI (Cilium) fait tout en eBPF | Très performant, observabilité intégrée |

```bash
kubectl -n kube-system get configmap kube-proxy -o yaml | grep -E '^\s*mode'
docker exec mechops-worker iptables-save -t nat | grep relay | head
```

### Options utiles

- `sessionAffinity: ClientIP` : un client reste sur le même pod (à éviter si possible : rends ton application sans état).
- `externalTrafficPolicy: Local` (NodePort, LoadBalancer) : préserve l'IP source du client et évite un saut entre nœuds, mais un nœud sans pod ne reçoit plus de trafic.
- `internalTrafficPolicy: Local` : ne cibler que les pods du même nœud (agents de logs, caches locaux).
- Un Service **sans sélecteur** + une EndpointSlice écrite à la main pointe vers une IP hors cluster (une base managée, par exemple).

## Déboguer un Service en trois questions

```bash
# 1. Le Service a-t-il des endpoints ?
kubectl get endpointslices -l kubernetes.io/service-name=relay
# 2. Sinon : les labels des pods correspondent-ils au sélecteur, et les pods sont-ils Ready ?
kubectl get svc relay -o jsonpath='{.spec.selector}'; echo
kubectl get pods --show-labels
# 3. Si oui : le targetPort est-il le port réellement écouté ?
kubectl run t --image=curlimages/curl:8.10.1 --rm -it --restart=Never -- curl -sv http://relay.relay/healthz
```

## À retenir

- Un Service = un sélecteur, une IP virtuelle stable et des EndpointSlices tenues à jour avec les pods **Ready**.
- ClusterIP en interne, NodePort pour tester, LoadBalancer via un contrôleur (cloud, cloud-provider-kind, MetalLB).
- Nom court dans le même namespace, `service.namespace` ailleurs, FQDN en `svc.cluster.local`.
- Headless (`clusterIP: None`) donne les IP des pods et des noms stables aux StatefulSets.
- Sans endpoints, cherche d'abord un écart entre sélecteur et labels, puis des pods non prêts, puis un mauvais targetPort.
