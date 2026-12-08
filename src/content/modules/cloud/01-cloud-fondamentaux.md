---
title: "Les fondamentaux du cloud : modèles de service, régions et responsabilité partagée"
description: "Comprendre ce qu'est vraiment le cloud : IaaS, PaaS, CaaS, FaaS et SaaS, régions et zones de disponibilité, modèle de responsabilité partagée, et table de correspondance AWS, GCP, Azure et Scaleway."
track: cloud
order: 1
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Classer un service dans le bon modèle (IaaS, PaaS, CaaS, FaaS, SaaS) et en déduire ce que tu gères"
  - "Expliquer région, zone de disponibilité et point de présence, et leur impact sur la résilience"
  - "Appliquer le modèle de responsabilité partagée à un cas concret"
  - "Traduire un service d'un fournisseur vers son équivalent chez AWS, GCP, Azure et Scaleway"
prerequisites:
  - demarrer/01-culture-devops
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "Scaleway — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/scaleway/parcours/"
    author: "Stéphane Robert"
  - title: "AWS — Shared Responsibility Model"
    url: "https://aws.amazon.com/compliance/shared-responsibility-model/"
  - title: "NIST SP 800-145 — The NIST Definition of Cloud Computing"
    url: "https://csrc.nist.gov/pubs/sp/800/145/final"
videos:
  - title: "Le cloud computing expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=cloud+computing+iaas+paas+saas+expliqu%C3%A9"
    lang: fr
  - title: "Cloud computing explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+cloud+computing+explained"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Tu déploies une base PostgreSQL managée (RDS, Cloud SQL). Qui applique les correctifs du moteur PostgreSQL ?"
    options: ["Toi, toujours", "Le fournisseur, dans une fenêtre de maintenance que tu configures", "Personne", "L'éditeur de PostgreSQL"]
    answer: 1
    explain: "Avec un service PaaS, le fournisseur gère OS et moteur. Tu restes responsable des données, des accès, de la configuration réseau et du choix de la fenêtre de maintenance."
  - q: "Pourquoi répartir une application sur plusieurs zones de disponibilité d'une même région ?"
    options: ["Pour réduire la latence vers l'utilisateur", "Pour survivre à la panne d'un datacenter, les zones étant physiquement séparées mais reliées par un réseau à faible latence", "Pour payer moins cher", "Pour respecter le RGPD"]
    answer: 1
    explain: "Une zone est un ou plusieurs datacenters isolés (alimentation, réseau, refroidissement). Le multi-AZ protège contre la perte d'une zone, avec une latence assez faible pour répliquer de façon synchrone."
  - q: "Dans le modèle de responsabilité partagée, qu'est-ce qui reste TOUJOURS ta responsabilité, quel que soit le modèle de service ?"
    options: ["La sécurité physique des datacenters", "Le patch de l'hyperviseur", "Tes données et la gestion des identités et des accès", "Le réseau entre les régions"]
    answer: 2
    explain: "Même en SaaS, tu choisis qui a accès à quoi et tu es responsable de ce que tu stockes. La majorité des incidents cloud viennent d'erreurs de configuration côté client, pas du fournisseur."
  - q: "Quel est l'équivalent Azure d'un VPC AWS ?"
    options: ["Resource Group", "Virtual Network (VNet)", "Availability Set", "Subscription"]
    answer: 1
    explain: "Le VNet est le réseau privé virtuel d'Azure. Un Resource Group est un conteneur logique de ressources, une Subscription est l'unité de facturation."
---

## Le problème : « le cloud, c'est l'ordinateur de quelqu'un d'autre »

La formule est drôle mais trompeuse. Le cloud n'est pas seulement de l'hébergement : c'est un **modèle d'accès** à des ressources informatiques. Le NIST en donne cinq caractéristiques essentielles :

1. **Libre-service à la demande** : tu crées une VM par API, sans ticket ni délai d'achat.
2. **Accès réseau large** : tout se pilote à distance, par API, CLI ou console.
3. **Mutualisation** : les ressources physiques sont partagées entre clients, isolées logiquement.
4. **Élasticité rapide** : on ajoute ou retire de la capacité en minutes.
5. **Service mesuré** : tu paies ce que tu consommes, à la seconde, à l'heure ou à la requête.

La conséquence pour un ingénieur DevOps : **tout est API**, donc tout s'automatise avec Terraform, et **tout est facturé**, donc chaque ressource oubliée coûte.

## Les modèles de service

Le bon critère de classement : **jusqu'où va ce que tu gères toi-même ?**

```text
                 On-premise  IaaS     CaaS     PaaS     FaaS     SaaS
 Application        TOI      TOI      TOI      TOI      TOI*     fournisseur
 Données            TOI      TOI      TOI      TOI      TOI      TOI
 Runtime            TOI      TOI      TOI      fourn.   fourn.   fournisseur
 Conteneurs/orch.   TOI      TOI      fourn.   fourn.   fourn.   fournisseur
 OS                 TOI      TOI      fourn.   fourn.   fourn.   fournisseur
 Virtualisation     TOI      fourn.   fourn.   fourn.   fourn.   fournisseur
 Matériel, DC       TOI      fourn.   fourn.   fourn.   fourn.   fournisseur
                                                       * le code de la fonction
```

| Modèle | Tu fournis | Exemples | Quand le choisir |
|---|---|---|---|
| **IaaS** (*Infrastructure*) | VM, OS, middleware, app | EC2, Compute Engine, Azure VM, Scaleway Instances | Contrôle total, logiciel exigeant un OS précis |
| **CaaS** (*Containers*) | Images de conteneurs, manifestes | EKS, GKE, AKS, Kapsule, ECS | Applications conteneurisées, plusieurs services |
| **PaaS** (*Platform*) | Code ou données | RDS, Cloud SQL, App Engine, Azure App Service | Ne pas opérer de base ni de runtime |
| **FaaS** (*Functions*) | Une fonction | Lambda, Cloud Run functions, Azure Functions | Traitement événementiel, charge irrégulière |
| **SaaS** (*Software*) | Configuration et données | GitHub, Microsoft 365, Datadog | Besoin standard, pas un métier différenciant |

> [!TIP]
> Plus tu montes dans la pile, moins tu opères, mais plus tu dépends du fournisseur (*lock-in*) et moins tu contrôles finement. Un bon choix d'architecture commence par la question : « est-ce que gérer cette couche nous apporte un avantage ? ».

## Régions, zones et points de présence

```text
 Région eu-west-3 (Paris)
 ┌───────────────────────────────────────────────────────┐
 │  AZ eu-west-3a       AZ eu-west-3b       AZ eu-west-3c │
 │  ┌────────────┐      ┌────────────┐      ┌───────────┐ │
 │  │ datacenter │◀────▶│ datacenter │◀────▶│datacenter │ │
 │  └────────────┘      └────────────┘      └───────────┘ │
 │     liens à faible latence (de l'ordre de la ms)       │
 └───────────────────────────────────────────────────────┘
          Points de présence (CDN, DNS) au plus près des utilisateurs
```

- **Région** : une zone géographique (Paris, Francfort, Zurich, Genève…) regroupant plusieurs zones. Les données y restent sauf si tu les répliques ailleurs : c'est donc aussi un choix **juridique** (RGPD, nLPD suisse).
- **Zone de disponibilité (AZ)** : un ou plusieurs datacenters isolés (énergie, refroidissement, réseau) d'une région. La panne d'une AZ ne doit pas affecter les autres.
- **Point de présence (PoP)** : site en périphérie pour le CDN et le DNS, beaucoup plus nombreux que les régions.

Toutes les ressources n'ont pas la même portée : une VM ou un disque est **zonal**, un bucket ou une base multi-AZ est **régional**, IAM et DNS sont souvent **globaux**. Chez GCP, un VPC est même global, alors qu'il est régional chez AWS.

Comment choisir une région ? Dans l'ordre : contraintes légales et de souveraineté, latence vers les utilisateurs, disponibilité des services voulus (tous ne sont pas partout), puis prix (il varie d'une région à l'autre).

## La responsabilité partagée

Le fournisseur est responsable de la **sécurité *du* cloud** ; tu es responsable de la **sécurité *dans* le cloud**.

| Couche | IaaS (VM) | PaaS (base managée) | SaaS |
|---|---|---|---|
| Datacenter, matériel, hyperviseur | Fournisseur | Fournisseur | Fournisseur |
| OS : correctifs, durcissement | **Toi** | Fournisseur | Fournisseur |
| Moteur, runtime | **Toi** | Fournisseur (fenêtre choisie par toi) | Fournisseur |
| Réseau : pare-feu, exposition publique | **Toi** | **Toi** | Partagé |
| Chiffrement : activation, gestion des clés | **Toi** | **Toi** | Partagé |
| Identités, droits, MFA | **Toi** | **Toi** | **Toi** |
| Données et sauvegardes logiques | **Toi** | **Toi** | **Toi** |

> [!IMPORTANT]
> Les fuites de données cloud les plus célèbres ne viennent pas d'une faille du fournisseur, mais d'un bucket rendu public, d'une clé d'accès poussée sur GitHub ou d'un rôle trop large. C'est exactement ta part du contrat.

## Le vocabulaire commun : table de correspondance

Les fournisseurs nomment différemment les mêmes concepts. Cette table te servira tout au long de la piste :

| Concept | AWS | GCP | Azure | Scaleway |
|---|---|---|---|---|
| Unité de facturation / isolement | Account (+ Organizations) | Project (+ Organization, Folders) | Subscription (+ Management Groups) | Project (+ Organization) |
| Réseau privé | VPC | VPC (global) | Virtual Network (VNet) | VPC + Private Networks |
| Pare-feu d'instance | Security Group | Firewall rules (VPC) | Network Security Group | Security Group |
| Machine virtuelle | EC2 | Compute Engine | Virtual Machines | Instances |
| Groupe autoscalé | Auto Scaling Group | Managed Instance Group | VM Scale Sets | (Instances + autoscaling Kapsule) |
| Stockage objet | S3 | Cloud Storage | Blob Storage | Object Storage (API S3) |
| Disque bloc | EBS | Persistent Disk | Managed Disks | Block Storage |
| Fichiers partagés | EFS | Filestore | Azure Files | File Storage |
| Base relationnelle managée | RDS / Aurora | Cloud SQL / AlloyDB | Azure Database for PostgreSQL | Managed Database |
| Kubernetes managé | EKS | GKE | AKS | Kapsule / Kosmos |
| Conteneurs serverless | Fargate (ECS) | Cloud Run | Container Apps | Serverless Containers |
| Fonctions | Lambda | Cloud Run functions | Azure Functions | Serverless Functions |
| Registre d'images | ECR | Artifact Registry | ACR | Container Registry |
| Identités et accès | IAM (+ Identity Center) | Cloud IAM | Entra ID + Azure RBAC | IAM |
| Secrets | Secrets Manager | Secret Manager | Key Vault | Secret Manager |
| DNS | Route 53 | Cloud DNS | Azure DNS | Domains and DNS |
| Load balancer | ELB (ALB, NLB) | Cloud Load Balancing | Load Balancer / Application Gateway | Load Balancer |
| Supervision | CloudWatch | Cloud Monitoring / Logging | Azure Monitor | Cockpit |
| Infrastructure as Code native | CloudFormation | Infrastructure Manager | Bicep / ARM | (Terraform officiel) |

> [!NOTE]
> Terraform et OpenTofu ont un provider officiel pour chacun de ces fournisseurs : le même workflow sert partout, seuls les noms de ressources changent.

## Le modèle économique en une minute

- **Paiement à l'usage** : à la seconde, à l'heure, au Go-mois stocké, à la requête.
- **Entrant gratuit, sortant payant** : faire entrer des données ne coûte presque rien, les faire sortir vers Internet (egress) se paie.
- **Remises contre engagement** (réservations, *savings plans*) et **capacité interruptible** (spot) très moins chère.
- **Services « gratuits » qui ne le sont pas** : IP publiques, NAT, load balancers et snapshots facturent même sans trafic.

Tu approfondiras dans la leçon FinOps. Retiens dès maintenant le réflexe : **toute ressource a un propriétaire, des tags et une date de fin**.

## À retenir

- Le cloud = libre-service par API, élasticité et facturation à l'usage : tout s'automatise et tout se paie.
- IaaS, CaaS, PaaS, FaaS, SaaS : plus on monte, moins on opère, plus on dépend du fournisseur.
- Région = choix juridique et de latence ; zones de disponibilité = résilience à la panne d'un datacenter.
- Responsabilité partagée : identités, données et configuration restent toujours de ton côté.
- Les mêmes concepts existent partout sous des noms différents : garde la table de correspondance sous la main.
