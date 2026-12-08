---
title: "Serverless et conteneurs managés : Lambda, Cloud Run, Fargate, Scaleway"
description: "Fonctions (Lambda, Cloud Run functions) et conteneurs serverless (Cloud Run, Fargate, Container Apps, Scaleway) : limites, coûts, et quand les préférer à Kubernetes."
track: cloud
order: 8
kind: lesson
level: avance
duration: 40
objectives:
  - "Expliquer le modèle d'exécution serverless : événements, scale to zero, cold start, facturation à l'usage"
  - "Comparer fonctions, conteneurs serverless et Kubernetes selon la charge et les contraintes"
  - "Déployer relay sur un service de conteneurs serverless et en connaître les limites"
  - "Choisir la bonne plateforme pour un cas donné avec une grille de décision argumentée"
prerequisites:
  - cloud/07-kubernetes-manage
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "Scaleway — le parcours (serverless)"
    url: "https://www.stephane-robert.info/docs/cloud/scaleway/parcours/"
    author: "Stéphane Robert"
  - title: "Google Cloud Run — documentation"
    url: "https://cloud.google.com/run/docs"
  - title: "AWS Lambda — Developer guide"
    url: "https://docs.aws.amazon.com/lambda/latest/dg/welcome.html"
videos:
  - title: "Serverless expliqué : Lambda, Cloud Run (recherche)"
    url: "https://www.youtube.com/results?search_query=serverless+lambda+cloud+run+explication"
    lang: fr
  - title: "Cloud Run vs Lambda vs Fargate (search)"
    url: "https://www.youtube.com/results?search_query=cloud+run+vs+lambda+vs+fargate"
    lang: en
quiz:
  - q: "Qu'est-ce qu'un cold start ?"
    options: ["Un démarrage du datacenter", "La latence ajoutée quand la plateforme doit démarrer une nouvelle instance (téléchargement du code ou de l'image, initialisation) pour servir une requête", "Une erreur de configuration", "Le premier déploiement d'une application"]
    answer: 1
    explain: "Après une période sans trafic (scale to zero) ou lors d'un pic, une nouvelle instance doit démarrer. Une image légère, une initialisation rapide ou un minimum d'instances chaudes le réduisent."
  - q: "Quelle charge convient le MOINS bien à AWS Lambda ?"
    options: ["Redimensionner une image déposée dans S3", "Une API à trafic irrégulier", "Un traitement continu de 3 heures avec beaucoup d'état en mémoire", "Une tâche planifiée quotidienne de 30 secondes"]
    answer: 2
    explain: "Lambda limite la durée d'une invocation (15 minutes) et n'est pas fait pour garder un état long. Un conteneur Fargate, un job Batch ou un workload Kubernetes conviennent mieux."
  - q: "Quel est l'avantage principal de Cloud Run ou Scaleway Serverless Containers par rapport aux fonctions ?"
    options: ["Ils sont toujours gratuits", "Ils exécutent n'importe quelle image de conteneur HTTP, avec le langage et les dépendances de ton choix, sans réécrire l'app sous forme de fonction", "Ils n'ont pas de cold start", "Ils ne nécessitent pas d'image"]
    answer: 1
    explain: "Tu déploies l'image que tu as déjà (relay, par exemple). L'app reste portable vers Kubernetes ou une VM, ce qui limite l'enfermement."
  - q: "ECS Fargate scale-t-il à zéro par défaut quand il n'y a pas de trafic ?"
    options: ["Oui, comme Lambda", "Non : un service ECS garde le nombre de tâches désiré ; il faut une politique d'autoscaling ou un arrêt explicite", "Oui, après 15 minutes", "Fargate ne supporte pas l'autoscaling"]
    answer: 1
    explain: "Fargate supprime la gestion des serveurs, pas la facturation des tâches qui tournent. Un service avec deux tâches paie deux tâches 24 h sur 24."
---

## Le problème : payer des serveurs qui ne font rien

relay reçoit dix requêtes la nuit et mille à midi. Sur des VM ou un cluster Kubernetes, tu paies la capacité de pointe en permanence, plus le temps d'exploitation. Le **serverless** propose l'inverse : tu fournis du code ou une image, la plateforme démarre des instances à la demande, **jusqu'à zéro**, et tu paies à la requête ou à la seconde de calcul. Ce n'est pas magique : il y a des limites, des cold starts et des coûts qui s'inversent quand la charge devient continue.

## Le modèle d'exécution

```text
 événement (HTTP, fichier déposé, message, cron)
        │
        ▼
 ┌─── plateforme serverless ───┐
 │ instance chaude disponible ?│── oui ──▶ exécute (quelques ms)
 │            non              │
 │  démarre une instance       │── cold start (100 ms à plusieurs s)
 └─────────────────────────────┘
 plus de trafic ──▶ instances supprimées (scale to zero)
```

Caractéristiques communes :

- **Aucun serveur à gérer** : ni OS, ni correctifs, ni capacité.
- **Élasticité automatique**, y compris à zéro (selon le service).
- **Facturation à l'usage** : requêtes + durée × mémoire (ou vCPU).
- **Instances éphémères et sans état** : le disque local est temporaire, l'état va dans une base, un cache ou le stockage objet.
- **Limites imposées** : durée maximale, mémoire, taille du paquet, concurrence.

## Les familles d'offres

| Famille | AWS | GCP | Azure | Scaleway |
|---|---|---|---|---|
| Fonctions | Lambda | Cloud Run functions | Azure Functions | Serverless Functions |
| Conteneurs HTTP serverless | (App Runner, Lambda avec image) | **Cloud Run** | **Container Apps** | **Serverless Containers** |
| Conteneurs sans serveur à gérer, sans scale to zero natif | **ECS / EKS sur Fargate** | (GKE Autopilot) | (ACI) | (Kapsule) |
| Jobs batch serverless | AWS Batch sur Fargate | Cloud Run jobs | Container Apps jobs | Serverless Jobs |

### Les fonctions

Tu écris un **gestionnaire** appelé par la plateforme pour chaque événement :

```python
# handler.py : redimensionne une image déposée dans un bucket (pseudo-code)
def handler(event, context):
    for record in event["Records"]:
        bucket = record["s3"]["bucket"]["name"]
        key = record["s3"]["object"]["key"]
        # télécharger, traiter, déposer le résultat ailleurs
    return {"status": "ok"}
```

Points forts : intégration native aux événements du cloud (dépôt dans un bucket, message dans une file, changement en base, cron), coût quasi nul pour de faibles volumes (Lambda a un quota mensuel gratuit permanent). Limites : durée maximale par invocation (15 minutes pour Lambda), modèle de programmation propre au fournisseur, débogage local moins naturel, et une application web complète découpée en dizaines de fonctions devient difficile à maintenir.

### Les conteneurs serverless : Cloud Run et ses cousins

Tu déploies **une image de conteneur** qui écoute sur un port HTTP. La plateforme gère TLS, URL, scaling, révisions et répartition du trafic entre révisions.

```bash
# Cloud Run : déployer relay depuis une image publiée
gcloud run deploy relay \
  --image=europe-west9-docker.pkg.dev/mechops-lab/apps/relay:1.2.0 \
  --region=europe-west9 \
  --port=8080 \
  --set-env-vars=APP_VERSION=1.2.0,LOG_LEVEL=INFO \
  --min-instances=0 --max-instances=3 \
  --concurrency=40 \
  --allow-unauthenticated
```

```hcl
# Scaleway Serverless Containers, en Terraform
resource "scaleway_container_namespace" "relay" {
  name = "relay"
}

resource "scaleway_container" "relay" {
  name           = "relay"
  namespace_id   = scaleway_container_namespace.relay.id
  registry_image = "rg.fr-par.scw.cloud/mechops/relay:1.2.0"
  port           = 8080
  min_scale      = 0
  max_scale      = 3
  cpu_limit      = 250
  memory_limit   = 256
  privacy        = "public"
  deploy         = true
  environment_variables = {
    APP_VERSION = "1.2.0"
  }
  secret_environment_variables = {
    DATABASE_URL = var.database_url
  }
}
```

Avantages décisifs :

- **Aucune réécriture** : l'image de relay est la même que sur Docker ou Kubernetes. L'app reste **portable**.
- **Concurrence par instance** : une instance Cloud Run traite plusieurs requêtes simultanées (contrairement au modèle historique de Lambda, une requête par instance), d'où moins de cold starts et un meilleur coût.
- **Révisions et trafic progressif** : envoyer 10 % du trafic à la nouvelle version, puis 100 %.

Contraintes : l'application doit démarrer vite, écouter sur le port fourni (`PORT`), ne rien garder en local, et tolérer d'être arrêtée à tout moment. relay, avec son état en PostgreSQL et sa configuration par variables d'environnement, coche toutes les cases : c'est l'intérêt d'une app conçue selon les principes *twelve-factor*.

### ECS Fargate : le conteneur sans serveur, mais toujours allumé

Avec Fargate, tu décris une **tâche** (image, CPU, mémoire, rôle IAM) et un **service** (nombre de tâches, load balancer). AWS fournit la capacité, sans nœuds à gérer. Mais un service garde son nombre de tâches désiré : **pas de scale to zero natif**, et un Application Load Balancer facturé à l'heure devant. C'est un excellent choix pour des services continus sur AWS, pas pour économiser sur un trafic quasi nul.

## Les coûts : quand le serverless cesse d'être rentable

```text
 coût
  │                                   ╱  serverless (à l'usage)
  │                                 ╱
  │                               ╱
  │ ─────────────────────────────╳──────────── VM / nœuds réservés (fixe)
  │                           ╱
  │                         ╱
  │                       ╱
  └──────────────────────────────────────────▶ charge continue
          faible, irrégulière        élevée, constante
```

- **Charge faible ou en pointes** : serverless imbattable (souvent dans les quotas gratuits).
- **Charge élevée et constante** : des VM ou des nœuds réservés reviennent moins cher, souvent nettement.
- **Coûts annexes** : passerelle API, NAT pour accéder à un VPC privé, logs ingérés, trafic sortant.

> [!TIP]
> Fais le calcul avec tes chiffres : requêtes par mois, durée moyenne, mémoire, et compare avec le coût d'une petite VM ou d'un nœud. Les calculateurs de prix officiels suffisent pour une estimation.

## Les pièges

> [!WARNING]
> - **Connexions à la base** : 500 instances qui ouvrent chacune 5 connexions saturent PostgreSQL. Utilise un pooler (PgBouncer, RDS Proxy) et limite `max-instances`.
> - **Récursion** : une fonction déclenchée par un dépôt dans un bucket qui écrit dans **ce même bucket** s'appelle à l'infini, et la facture suit.
> - **Accès à un VPC privé** : souvent possible via un connecteur ou une configuration réseau dédiée, qui peut ajouter des coûts (NAT).
> - **Observabilité** : logs et traces distribuées deviennent indispensables, ajoute OpenTelemetry dès le début.
> - **Enfermement** : déclencheurs, IAM et configuration restent propres au fournisseur, même si l'image est portable.

## La grille de décision

| Critère | Fonctions | Conteneurs serverless | Fargate / ECS | Kubernetes managé |
|---|---|---|---|---|
| Unité déployée | Code | Image HTTP | Image | Image + manifestes |
| Scale to zero | Oui | Oui | Non (natif) | Non (sauf KEDA, Knative) |
| Durée de traitement longue | Non | Limitée | Oui | Oui |
| Protocoles non HTTP, TCP brut | Limité | Limité | Oui | Oui |
| Effort d'exploitation | Minimal | Minimal | Faible | Élevé |
| Portabilité | Faible | Bonne | Moyenne | Bonne |
| Coût à charge continue | Élevé | Moyen | Moyen | Le plus bas à grande échelle |

En pratique :

- **Glue événementielle** (fichier déposé, message, webhook, cron) → fonctions.
- **API ou site HTTP**, petite équipe, trafic variable → conteneurs serverless (Cloud Run, Container Apps, Scaleway Serverless Containers).
- **Services continus sur AWS** sans envie d'opérer Kubernetes → ECS Fargate.
- **Plateforme multi-services**, besoins réseau avancés, équipe plateforme → Kubernetes.

Beaucoup d'organisations combinent : Kubernetes pour le cœur, fonctions pour la glue, conteneurs serverless pour les outils internes.

## À retenir

- Serverless = pas de serveur à gérer, élasticité jusqu'à zéro, facturation à l'usage ; en contrepartie, limites et cold starts.
- Les fonctions excellent pour la glue événementielle ; les conteneurs serverless exécutent ton image existante sans réécriture.
- Fargate supprime la gestion des nœuds mais pas la facturation des tâches allumées.
- Le serverless est rentable pour une charge faible ou irrégulière ; à charge continue, VM et nœuds reprennent l'avantage.
- Une app sans état, configurée par variables d'environnement, comme relay, se déplace facilement entre ces plateformes.
