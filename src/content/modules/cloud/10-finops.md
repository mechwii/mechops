---
title: "FinOps : comprendre et maîtriser les coûts du cloud"
description: "Lire une facture cloud et agir dessus : modèle de coût, tagging et allocation, rightsizing, réservations, savings plans et spot, pièges de l'egress, showback et chargeback, et le cadre de la FinOps Foundation."
track: cloud
order: 10
kind: lesson
level: avance
duration: 40
objectives:
  - "Décomposer une facture cloud en postes (calcul, stockage, réseau, services managés) et repérer les anomalies"
  - "Mettre en place une stratégie de tags imposée par le code et vérifiée en CI"
  - "Choisir entre à la demande, engagement et spot selon le profil de charge"
  - "Expliquer les phases Inform, Optimize, Operate du FinOps Framework et le rôle du showback"
prerequisites:
  - cloud/05-compute-stockage-bdd
  - cloud/07-kubernetes-manage
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "FinOps Foundation — FinOps Framework"
    url: "https://www.finops.org/framework/"
  - title: "AWS Well-Architected — Cost Optimization pillar"
    url: "https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/welcome.html"
  - title: "FOCUS — FinOps Open Cost and Usage Specification"
    url: "https://focus.finops.org/"
videos:
  - title: "FinOps expliqué (recherche)"
    url: "https://www.youtube.com/results?search_query=finops+cloud+co%C3%BBts+explication"
    lang: fr
  - title: "What is FinOps (search)"
    url: "https://www.youtube.com/results?search_query=finops+foundation+what+is+finops"
    lang: en
quiz:
  - q: "Une charge de base tourne 24 h sur 24 depuis un an avec un profil stable. Quel levier est le plus adapté ?"
    options: ["Instances spot", "Un engagement (savings plan, réservation, committed use discount) sur la partie stable", "Passer en serverless", "Changer de région chaque mois"]
    answer: 1
    explain: "Un engagement d'un ou trois ans sur une consommation stable donne des remises importantes. Le spot convient aux charges interruptibles, pas à une base continue critique."
  - q: "Quelle est la différence entre showback et chargeback ?"
    options: ["Aucune", "Le showback montre à chaque équipe ce qu'elle coûte ; le chargeback lui refacture réellement ce montant dans son budget", "Le showback est réservé à AWS", "Le chargeback est une remise du fournisseur"]
    answer: 1
    explain: "Le showback crée la visibilité et la responsabilisation ; le chargeback ajoute une conséquence budgétaire. On commence généralement par le showback."
  - q: "Pourquoi l'egress mérite-t-il une attention particulière dans une architecture ?"
    options: ["Il est gratuit", "Le trafic sortant vers Internet, entre régions et parfois entre zones est facturé au Go, et grossit avec le succès de l'application", "Il ralentit les VM", "Il n'existe qu'en IPv6"]
    answer: 1
    explain: "L'entrée est généralement gratuite, la sortie payante. Un CDN, la compression, des endpoints privés et des données placées près de leurs consommateurs réduisent ce poste."
  - q: "Quel est le premier prérequis pour attribuer les coûts aux équipes ?"
    options: ["Acheter un outil FinOps", "Une stratégie de tags (ou de comptes/projets) appliquée systématiquement, idéalement imposée par le code", "Passer en multi-cloud", "Supprimer les environnements de dev"]
    answer: 1
    explain: "Sans métadonnées fiables, une facture n'est qu'une liste de ressources anonymes. Tags obligatoires, comptes par équipe et contrôles en CI rendent l'allocation possible."
---

## Le problème : la facture arrive après la fête

Dans un datacenter, on achète du matériel une fois, après validation budgétaire. Dans le cloud, **chaque ingénieur peut engager de la dépense** par un `terraform apply`, et la facture arrive un mois plus tard, sans indiquer qui a créé quoi ni pourquoi. Le **FinOps** est la discipline qui rapproche ingénierie, finance et métier pour que chacun prenne des décisions en connaissant leur coût. Ce n'est pas « dépenser moins » à tout prix, c'est **dépenser en connaissance de cause**, pour maximiser la valeur produite.

## Le modèle de coût du cloud

Une facture se décompose en quelques grandes familles :

| Poste | Unité | Exemples de pièges |
|---|---|---|
| Calcul | Seconde ou heure × taille | Instances surdimensionnées, environnements de dev allumés la nuit |
| Stockage | Go-mois, par classe | Snapshots et versions jamais purgés, volumes orphelins |
| Réseau | Go transféré, heures de passerelle | Egress, NAT Gateway, trafic inter-zones et inter-régions |
| Services managés | Heure d'instance, requêtes, Go ingérés | Bases multi-AZ en dev, logs sans rétention |
| Licences et support | Pourcentage ou forfait | Support premium, systèmes d'exploitation sous licence |

Deux idées structurantes :

- **Le coût suit l'usage, mais aussi l'existence** : une ressource allumée et inutilisée coûte autant qu'une ressource utile.
- **Le coût unitaire compte plus que le total** : « coût par 1 000 requêtes » ou « coût par client actif » dit si l'architecture passe à l'échelle sainement. Une facture qui double avec un trafic qui triple est une bonne nouvelle.

## Inform : rendre les coûts visibles

### Le tagging

Sans métadonnées, impossible de savoir à qui appartient une dépense. Définis un petit jeu de tags **obligatoires** :

| Tag | Exemple | Sert à |
|---|---|---|
| `project` | `relay` | Allocation par produit |
| `environment` | `prod`, `staging`, `dev` | Distinguer production et hors production |
| `owner` / `team` | `team-platform` | Savoir qui appeler |
| `cost-center` | `CC-1234` | Refacturation |
| `expires` (hors prod) | `2026-12-31` | Nettoyage automatique |

Impose-les **par le code** plutôt que par une note de wiki :

```hcl
provider "aws" {
  default_tags {
    tags = {
      project     = var.project
      environment = var.environment
      team        = var.team
      cost-center = var.cost_center
    }
  }
}

variable "environment" {
  type = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment : dev, staging ou prod."
  }
}
```

Complète par des contrôles : règles tflint ou Checkov sur la présence des tags en CI, **tag policies** et SCP au niveau de l'organisation AWS, **contraintes d'organisation** sur GCP, **Azure Policy**. Active les tags comme *cost allocation tags* dans la console de facturation AWS, sinon ils n'apparaissent pas dans les rapports.

Certaines ressources ne se taguent pas ou mal (trafic réseau, support) : une **structure de comptes ou de projets** par équipe et par environnement reste le moyen d'allocation le plus fiable.

### Les outils

- **Explorateurs de coûts natifs** : AWS Cost Explorer, GCP Billing reports, Azure Cost Management, tableaux de bord de facturation Scaleway et OVHcloud.
- **Exports détaillés** (AWS CUR / Data Exports, export BigQuery de GCP) à analyser en SQL. La spécification **FOCUS** de la FinOps Foundation normalise le format de ces exports entre fournisseurs.
- **Détection d'anomalies** (AWS Cost Anomaly Detection, alertes de budget) pour repérer un emballement en jours et non en mois.
- **Infracost** dans les PR Terraform pour voir le coût **avant** l'apply.
- **OpenCost / Kubecost** pour répartir le coût d'un cluster Kubernetes par namespace et par workload.

### Showback et chargeback

Le **showback** montre à chaque équipe ce qu'elle consomme (tableau de bord mensuel, rapport par tag). Le **chargeback** refacture réellement ces montants dans le budget de l'équipe. Commence par le showback : la simple visibilité modifie les comportements.

## Optimize : réduire le gaspillage

### Éteindre et supprimer

Le levier le plus rentable et le plus sous-estimé :

- environnements de **dev et de test arrêtés la nuit et le week-end** (un environnement allumé 50 heures par semaine au lieu de 168 coûte environ 70 % de moins) ;
- **ressources orphelines** : volumes non attachés, IP publiques inutilisées, snapshots anciens, load balancers sans cible ;
- **environnements éphémères** par PR, détruits automatiquement à la fermeture.

```bash
# Volumes EBS non attachés et snapshots de plus de 90 jours (à revoir avant suppression)
aws ec2 describe-volumes --filters Name=status,Values=available \
  --query 'Volumes[].[VolumeId,Size,CreateTime]' --output table
aws ec2 describe-snapshots --owner-ids self \
  --query "Snapshots[?StartTime<='$(date -u -d '-90 days' +%Y-%m-%d 2>/dev/null || date -u -v-90d +%Y-%m-%d)'].[SnapshotId,VolumeSize,StartTime]" --output table
```

### Rightsizing

Comparer la taille allouée à l'usage réel (CPU, mémoire, IOPS) sur plusieurs semaines, puis réduire. Les recommandations natives (AWS Compute Optimizer, recommandations GCP et Azure Advisor) donnent un point de départ. En Kubernetes, le rightsizing passe par les **requests** des pods : des requests gonflées réservent des nœuds entiers pour rien.

Leviers voisins : processeurs **ARM** (souvent 20 % moins chers à performance comparable), générations récentes d'instances, classes de stockage adaptées (`gp3` plutôt que `gp2` sur AWS, cycle de vie vers l'archive pour le stockage objet).

### Les modèles d'achat

| Modèle | Remise typique | Contrepartie | Pour |
|---|---|---|---|
| À la demande | Aucune | Aucune | Charges variables, nouveaux projets |
| **Engagement** (Savings Plans, Reserved Instances, Committed Use Discounts, réservations Azure) | Importante, croissante avec la durée (1 ou 3 ans) | Tu paies l'engagement même sans l'utiliser | Socle stable et prévisible |
| **Spot / préemptible** | Très importante | Interruption avec un court préavis (de l'ordre de 30 secondes à 2 minutes selon le fournisseur) | CI, batch, workers sans état, nœuds Kubernetes tolérants |

La bonne stratégie empile les trois : engagement sur le socle mesuré (jamais sur une estimation), à la demande pour la variation, spot pour tout ce qui tolère l'interruption.

> [!WARNING]
> Un engagement sur trois ans pris trop tôt, sur une architecture qui change ensuite (passage à ARM, à Kubernetes, à une autre région), devient une dépense fixe inutile. Engage-toi sur ce qui est **stable depuis des mois**, et préfère les formules flexibles (Savings Plans de calcul) aux réservations très spécifiques.

### L'egress et le réseau

- Un **CDN** devant le contenu statique réduit l'egress depuis l'origine.
- Les **endpoints privés** (gateway endpoints S3 gratuits sur AWS) évitent de faire passer le trafic vers les services cloud par une NAT Gateway facturée au Go.
- Garder les échanges intensifs **dans une même zone** quand la résilience le permet ; le trafic inter-zones est facturé chez certains fournisseurs.
- **Compresser** les réponses et les transferts.
- Méfie-toi des architectures multi-cloud ou multi-régions « par principe » : chaque Go qui traverse la frontière se paie.

## Operate : en faire une routine

Le **FinOps Framework** de la FinOps Foundation organise la pratique en trois phases qui tournent en boucle :

```text
   ┌──────────▶ INFORM ──────────┐
   │  visibilité, allocation,     │
   │  budgets, prévisions         ▼
 OPERATE                       OPTIMIZE
 gouvernance, rituels,  ◀───── rightsizing, engagements,
 objectifs, automatisation      spot, suppression du gaspillage
```

Il définit aussi des **principes** (les équipes sont responsables de leur consommation, les décisions sont guidées par la valeur métier, les données de coût sont accessibles et à jour) et des **personas** (ingénierie, finance, achats, direction, équipe FinOps centrale) qui collaborent.

Concrètement, pour une équipe DevOps :

- une **revue mensuelle** des coûts par service avec les équipes, centrée sur les écarts et le coût unitaire ;
- des **budgets et alertes** par compte ou projet ;
- **Infracost** dans les PR et des **politiques** qui bloquent les ressources non taguées ;
- des **arrêts planifiés** et des environnements éphémères automatisés ;
- un **indicateur de coût unitaire** affiché à côté des métriques de performance.

> [!TIP]
> En entretien, une phrase comme « j'ai réduit la facture de 30 % en arrêtant les environnements hors prod la nuit et en passant les nœuds CI en spot » vaut mieux que n'importe quelle certification. Mesure tes gains dans tes projets.

## À retenir

- Le coût suit l'existence des ressources autant que leur usage ; le coût unitaire est l'indicateur qui compte.
- Pas d'allocation sans tags obligatoires imposés par le code et une structure de comptes par équipe et environnement.
- Les gains les plus rapides : éteindre le hors-prod, supprimer les orphelins, rightsizer (y compris les requests Kubernetes).
- Engagement sur le socle stable, à la demande pour la variation, spot pour l'interruptible ; surveille l'egress.
- FinOps Framework : Inform, Optimize, Operate en boucle, avec showback puis éventuellement chargeback.
