---
title: "Comptes cloud gratuits sans mauvaise surprise : free tiers, budgets et hygiène"
description: "Ouvrir et sécuriser un compte AWS, GCP, Azure ou Oracle Cloud pour apprendre sans payer : ce que couvrent vraiment les offres gratuites, MFA sur le compte racine, budgets et alertes, discipline de nettoyage."
track: cloud
order: 2
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Comparer les offres gratuites d'AWS, GCP, Azure et Oracle Cloud et leurs limites"
  - "Sécuriser un nouveau compte : MFA sur le root, utilisateur d'administration séparé, aucune clé root"
  - "Créer un budget avec alertes en console et en Terraform"
  - "Appliquer une routine de nettoyage et retrouver une ressource oubliée"
prerequisites:
  - cloud/01-cloud-fondamentaux
sources:
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "AWS Free Tier"
    url: "https://aws.amazon.com/free/"
  - title: "Google Cloud Free Program"
    url: "https://cloud.google.com/free"
  - title: "Oracle Cloud Free Tier"
    url: "https://www.oracle.com/cloud/free/"
  - title: "AWS Budgets — documentation"
    url: "https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html"
videos:
  - title: "Créer un compte AWS gratuit et sécurisé (recherche)"
    url: "https://www.youtube.com/results?search_query=compte+aws+free+tier+budget+alerte+mfa"
    lang: fr
  - title: "AWS free tier, avoid surprise bills (search)"
    url: "https://www.youtube.com/results?search_query=aws+free+tier+avoid+surprise+bill+budget+alert"
    lang: en
quiz:
  - q: "Un budget AWS avec alerte à 80 % empêche-t-il de dépasser le montant fixé ?"
    options: ["Oui, les ressources s'arrêtent automatiquement", "Non, il alerte seulement ; il faut agir (ou configurer des actions de budget) pour limiter la dépense", "Oui, mais uniquement en free tier", "Non, et il ne prévient pas"]
    answer: 1
    explain: "Un budget est un système d'alerte, pas un plafond. Les budget actions peuvent appliquer une politique IAM restrictive ou arrêter des instances, mais rien ne coupe automatiquement toutes les dépenses."
  - q: "Quelle est la bonne pratique pour le compte root d'un nouveau compte AWS ?"
    options: ["L'utiliser au quotidien car il a tous les droits", "Activer la MFA, ne créer aucune clé d'accès, et l'utiliser seulement pour les rares tâches qui l'exigent", "Partager son mot de passe avec l'équipe", "Créer des clés d'accès pour Terraform"]
    answer: 1
    explain: "Le root ne peut pas être restreint par IAM. On le protège par MFA, on n'en crée aucune clé et on travaille avec un utilisateur ou un accès SSO d'administration séparé."
  - q: "Sur GCP, quel est le moyen le plus sûr de supprimer d'un coup toutes les ressources d'un lab ?"
    options: ["Supprimer chaque VM à la main", "Créer le lab dans un projet dédié et supprimer le projet", "Désactiver la facturation pendant une heure", "Changer de région"]
    answer: 1
    explain: "Supprimer un projet GCP arrête et programme la suppression de toutes ses ressources. Un projet par lab est donc une excellente hygiène."
  - q: "Quelle affirmation sur les offres gratuites est vraie ?"
    options: ["Elles sont illimitées", "Ce sont des quotas et des crédits limités dans le temps ou le volume ; au-delà, la consommation est facturée selon les conditions du compte", "Toutes les régions et tous les types d'instances sont gratuits", "Une carte bancaire n'est jamais demandée"]
    answer: 1
    explain: "Chaque offre combine crédits temporaires, quotas mensuels et services toujours gratuits, avec des conditions précises (types d'instances, régions). Tout ce qui sort de ce cadre est facturé."
---

## Le problème : la facture de 300 euros d'un lab oublié

Chaque année, des étudiants découvrent une facture parce qu'une NAT Gateway, un cluster Kubernetes ou une instance GPU est resté allumé un mois. Pire : une clé d'accès poussée sur GitHub par erreur est exploitée en quelques minutes par des robots qui lancent du minage de cryptomonnaie. Apprendre le cloud gratuitement est possible, mais demande **une méthode** : bien choisir son offre, sécuriser le compte dès la première minute, poser des alertes de coût et nettoyer systématiquement.

> [!CAUTION]
> Une offre gratuite ne te protège pas contre une **erreur de configuration** ni contre une **compromission**. Les deux sont de ta responsabilité, et les deux peuvent coûter cher. Lis la suite avant de créer ta première ressource.

## Ce que couvrent les offres gratuites

Les offres combinent trois mécanismes : des **crédits** à durée limitée, des **quotas mensuels** sur certains services, et des services **toujours gratuits** dans une limite d'usage.

| Fournisseur | Crédits de départ | Toujours gratuit (exemples) | Pièges principaux |
|---|---|---|---|
| **AWS** | Les comptes créés depuis mi-2025 reçoivent des crédits et un « free plan » limité dans le temps ; les comptes plus anciens relèvent de l'ancienne offre de 12 mois | Quotas mensuels Lambda, DynamoDB, CloudWatch… | IPv4 publiques, NAT Gateway, types d'instances non éligibles, régions |
| **Google Cloud** | Crédit d'essai (de l'ordre de 300 USD sur 90 jours) | Une petite VM `e2-micro` dans certaines régions des États-Unis, un peu de stockage objet, quotas Cloud Run | Régions non éligibles, egress, disques SSD |
| **Azure** | Crédit sur 30 jours + certains services gratuits 12 mois | Une liste de services toujours gratuits dans une limite d'usage | Ressources qui continuent après la fin des crédits si tu passes en paiement à l'usage |
| **Oracle Cloud** | Crédit d'essai sur 30 jours | Offre « Always Free » généreuse : petites VM AMD, instances ARM Ampere dans une limite de cœurs et de mémoire, stockage bloc et objet | Disponibilité de capacité ARM variable, récupération possible d'instances inactives |

> [!WARNING]
> Ces conditions **changent régulièrement** (AWS a profondément remanié son offre en 2025). Avant de créer un compte, lis la page officielle du fournisseur : aws.amazon.com/free, cloud.google.com/free, azure.microsoft.com/free, oracle.com/cloud/free. Ce tableau donne des ordres de grandeur, pas un contrat.

Côté européen, Scaleway, OVHcloud ou Infomaniak n'ont pas de « free tier » comparable, mais proposent des services peu chers ou gratuits (par exemple un plan de contrôle Kubernetes sans frais, des quotas serverless) et une facturation à la minute ou à l'heure : un lab d'une heure y coûte quelques centimes, à condition de tout détruire.

### Quelle offre pour suivre MechOps ?

- **La plupart des labs n'ont besoin d'aucun cloud** : Docker, kind, LocalStack.
- Pour un vrai cloud, **un seul compte** suffit. AWS reste le plus demandé dans les offres d'emploi en France et en Suisse, GCP et Azure ont des crédits d'essai confortables, et Oracle permet de garder une petite VM gratuitement sur la durée.
- Utilise une **adresse e-mail dédiée** (un alias suffit) et note la date de fin des crédits dans ton agenda.

## Sécuriser le compte dès la première minute

### Le compte racine

L'identité créée à l'inscription (le **root** chez AWS, le compte propriétaire ailleurs) a tous les droits, y compris fermer le compte, et ne peut pas être limitée par IAM.

1. **Mot de passe long et unique**, dans un gestionnaire de mots de passe.
2. **MFA immédiatement** : clé de sécurité FIDO2 ou passkey de préférence, application TOTP à défaut. AWS l'impose désormais progressivement sur les comptes root.
3. **Aucune clé d'accès** pour le root. S'il en existe une, supprime-la.
4. Renseigne les **contacts de sécurité et de facturation** pour recevoir les alertes.

### Une identité de travail séparée

Crée une identité d'administration pour le quotidien, puis déconnecte-toi du root :

- AWS : **IAM Identity Center** (accès SSO avec identifiants temporaires), ou à défaut un utilisateur IAM avec MFA ;
- GCP : ton compte Google avec MFA, rôles attribués au niveau du projet ;
- Azure : un compte Entra ID avec MFA et un rôle sur l'abonnement.

```bash
# AWS : configurer un profil SSO et vérifier l'identité utilisée
aws configure sso --profile lab
aws sso login --profile lab
aws sts get-caller-identity --profile lab
```

> [!IMPORTANT]
> Si tu dois créer une clé d'accès (pour un lab), ne la mets **jamais** dans un dépôt Git, même privé. Active un scanner de secrets (`gitleaks`, GitHub secret scanning) et supprime la clé dès la fin du lab.

## Budgets et alertes : avant la première ressource

Un budget **n'arrête rien** : il **prévient**. C'est déjà énorme, à condition de le créer avant de commencer.

### AWS

Dans la console : **Billing and Cost Management → Budgets → Create budget**. Le modèle *Zero spend budget* t'alerte dès le premier centime ; le modèle *Monthly cost budget* avec un seuil de quelques dollars convient aussi. Active en plus **Billing preferences → Free Tier usage alerts** quand l'option existe pour ton compte.

En CLI :

```bash
cat > budget.json <<'EOF'
{
  "BudgetName": "lab-mensuel",
  "BudgetLimit": { "Amount": "5", "Unit": "USD" },
  "TimeUnit": "MONTHLY",
  "BudgetType": "COST"
}
EOF
cat > notifications.json <<'EOF'
[
  {
    "Notification": { "NotificationType": "ACTUAL", "ComparisonOperator": "GREATER_THAN", "Threshold": 50, "ThresholdType": "PERCENTAGE" },
    "Subscribers": [ { "SubscriptionType": "EMAIL", "Address": "toi@exemple.com" } ]
  },
  {
    "Notification": { "NotificationType": "FORECASTED", "ComparisonOperator": "GREATER_THAN", "Threshold": 100, "ThresholdType": "PERCENTAGE" },
    "Subscribers": [ { "SubscriptionType": "EMAIL", "Address": "toi@exemple.com" } ]
  }
]
EOF
aws budgets create-budget \
  --account-id "$(aws sts get-caller-identity --query Account --output text)" \
  --budget file://budget.json \
  --notifications-with-subscribers file://notifications.json
```

Et en Terraform, pour qu'il fasse partie de ton code :

```hcl
resource "aws_budgets_budget" "lab" {
  name         = "lab-mensuel"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 50
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }
}
```

Les alertes **prévisionnelles** (*forecasted*) préviennent avant le dépassement, en extrapolant la consommation du mois.

### GCP et Azure

- **GCP** : *Billing → Budgets & alerts → Create budget*, seuils à 50, 90 et 100 %. Le budget peut publier sur un sujet Pub/Sub qu'une fonction utilise pour désactiver la facturation du projet : c'est la seule façon d'obtenir un vrai plafond, à mettre en place en connaissance de cause (tout s'arrête).
- **Azure** : *Cost Management → Budgets*. Les comptes gratuits Azure ont une **limite de dépense** activée par défaut qui suspend les ressources à la fin des crédits ; ne la retire pas sans raison.

> [!NOTE]
> Les données de facturation ont plusieurs heures de retard. Une alerte reçue le soir peut concerner une ressource créée le matin : réagis vite.

## La discipline de nettoyage

Une routine simple, à appliquer à la fin de **chaque** session :

1. **Tout créer en code** (Terraform) dans une **seule région** de lab, avec des tags `project`, `owner` et `expires`.
2. `terraform destroy` puis vérifier que `terraform state list` est vide.
3. Vérifier la console : **Billing → Bills** par service et par région pour le mois en cours.
4. Chercher les orphelins par tag ou dans toutes les régions.

```bash
# AWS : toutes les ressources taguées project=mechops, dans la région courante
aws resourcegroupstaggingapi get-resources --tag-filters Key=project,Values=mechops \
  --query 'ResourceTagMappingList[].ResourceARN'

# AWS : instances EC2 encore présentes dans toutes les régions
for r in $(aws ec2 describe-regions --query 'Regions[].RegionName' --output text); do
  echo "== $r"; aws ec2 describe-instances --region "$r" \
    --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output text
done

# AWS : IP élastiques et volumes non attachés (facturés)
aws ec2 describe-addresses --query 'Addresses[?AssociationId==null].PublicIp'
aws ec2 describe-volumes --filters Name=status,Values=available --query 'Volumes[].VolumeId'

# GCP : un projet par lab, supprimé à la fin
gcloud projects delete mechops-lab-01
```

AWS Resource Explorer et l'éditeur de tags (*Tag Editor*) permettent aussi une recherche multi-régions depuis la console.

> [!TIP]
> Ajoute dans ton agenda un rappel hebdomadaire de cinq minutes : ouvrir la page de facturation de chaque compte cloud. C'est l'habitude qui évite 100 % des mauvaises surprises.

## Si tu reçois une facture inattendue ou une alerte de sécurité

1. Identifie la ressource (facturation par service et région) et **supprime-la**.
2. En cas de doute sur une compromission : désactive toutes les clés d'accès, change les mots de passe, vérifie IAM (utilisateurs et rôles inconnus) et CloudTrail ou l'équivalent.
3. **Contacte le support de facturation** : les fournisseurs accordent souvent un geste commercial pour une première erreur de bonne foi, surtout si tu montres que tu as nettoyé et sécurisé le compte.

## À retenir

- Les offres gratuites sont des crédits et des quotas, aux conditions changeantes : lis la page officielle le jour de l'inscription.
- Root : MFA, aucune clé d'accès, usage exceptionnel. Travaille avec une identité séparée, idéalement en SSO.
- Budget avec alertes réelles et prévisionnelles **avant** la première ressource ; il prévient mais ne coupe pas.
- Fin de session : `terraform destroy`, vérification de la facture, recherche d'orphelins par tag et par région.
- Une clé dans Git est une clé compromise : scanner de secrets et rotation immédiate.
