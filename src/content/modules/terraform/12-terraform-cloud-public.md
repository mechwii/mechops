---
title: "Terraform sur un vrai cloud : provider AWS, authentification et pièges du free tier"
description: "Passer de Docker au cloud public : configurer le provider AWS, s'authentifier proprement (profils, SSO, OIDC sans clé statique), comparer avec Scaleway et OVHcloud, et éviter les ressources qui facturent en silence."
track: terraform
order: 12
kind: lesson
level: avance
duration: 40
objectives:
  - "Configurer le provider AWS avec région, default_tags et contrainte de version"
  - "Choisir une méthode d'authentification sans clé statique pour le poste et pour la CI"
  - "Transposer le même raisonnement aux providers Scaleway et OVHcloud"
  - "Identifier les ressources qui facturent même en free tier et les garde-fous à poser"
prerequisites:
  - terraform/07-state
  - cloud/02-comptes-gratuits
sources:
  - title: "Terraform et AWS"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/aws/"
    author: "Stéphane Robert"
  - title: "Scaleway — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/scaleway/parcours/"
    author: "Stéphane Robert"
  - title: "Provider hashicorp/aws (registre)"
    url: "https://registry.terraform.io/providers/hashicorp/aws/latest/docs"
  - title: "AWS Free Tier"
    url: "https://aws.amazon.com/free/"
videos:
  - title: "Terraform AWS débutant (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+terraform+aws"
    channel: "Xavki"
    lang: fr
  - title: "Terraform AWS tutorial (search)"
    url: "https://www.youtube.com/results?search_query=terraform+aws+tutorial+beginners"
    lang: en
quiz:
  - q: "Quelle méthode d'authentification est recommandée pour un pipeline GitHub Actions qui applique du Terraform sur AWS ?"
    options: ["Des clés d'accès IAM stockées en secret GitHub", "Une fédération OIDC : le job échange un jeton GitHub contre des identifiants temporaires d'un rôle IAM", "Le compte root", "Un mot de passe console"]
    answer: 1
    explain: "Avec OIDC, aucune clé longue durée n'existe : le jeton signé de GitHub est échangé à chaque job contre des identifiants STS de courte durée, limités par la politique de confiance du rôle."
  - q: "Laquelle de ces ressources facture même si aucune instance ne tourne ?"
    options: ["Un groupe de sécurité", "Une table de routage", "Une NAT Gateway", "Un VPC vide"]
    answer: 2
    explain: "La NAT Gateway est facturée à l'heure dès sa création, plus le volume de données traité. VPC, tables de routage et groupes de sécurité sont gratuits."
  - q: "À quoi sert `default_tags` dans le bloc provider AWS ?"
    options: ["À chiffrer les ressources", "À appliquer automatiquement des tags à toutes les ressources taguables du provider", "À choisir la région", "À définir les droits IAM"]
    answer: 1
    explain: "default_tags ajoute des tags communs (projet, environnement, propriétaire) partout. C'est la base du suivi des coûts et du nettoyage."
  - q: "Quel est l'équivalent Scaleway des variables AWS_ACCESS_KEY_ID et AWS_SECRET_ACCESS_KEY pour le provider Terraform ?"
    options: ["SCW_ACCESS_KEY et SCW_SECRET_KEY (plus SCW_DEFAULT_PROJECT_ID)", "SCALEWAY_TOKEN", "OS_USERNAME et OS_PASSWORD", "Il n'y a pas de provider Scaleway"]
    answer: 0
    explain: "Le provider scaleway/scaleway lit SCW_ACCESS_KEY, SCW_SECRET_KEY, SCW_DEFAULT_PROJECT_ID et SCW_DEFAULT_REGION, ou le fichier de configuration de la CLI scw."
---

## Le problème : même langage, nouvelles conséquences

Avec Docker, une erreur coûte une minute. Sur un cloud public, elle peut coûter de l'argent, exposer des données ou laisser fuiter des identifiants. Le langage et le workflow ne changent pas ; ce qui change, ce sont **l'authentification**, la **facturation** et la **sécurité par défaut**. Cette leçon prépare le lab cloud de la piste Cloud et la CI de la leçon suivante.

## Le provider AWS

```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0" # majeure en cours : lis le guide de montée de version avant d'en changer
    }
  }
}

provider "aws" {
  region = "eu-west-3" # Paris

  default_tags {
    tags = {
      project     = "mechops"
      environment = "lab"
      owner       = "ton-pseudo"
      managed_by  = "terraform"
    }
  }
}
```

Quelques data sources que tu utiliseras partout :

```hcl
data "aws_caller_identity" "current" {}   # qui suis-je ? (compte, ARN)
data "aws_region" "current" {}

data "aws_availability_zones" "available" {
  state = "available"
}

# Dernière AMI Amazon Linux 2023, via un paramètre public publié par AWS
data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

output "account_id" {
  value = data.aws_caller_identity.current.account_id
}
```

> [!TIP]
> Lance toujours un premier `plan` avec seulement `aws_caller_identity` : si le compte affiché n'est pas celui attendu, tu le sais avant d'avoir créé quoi que ce soit.

## S'authentifier : du pire au meilleur

Le provider cherche ses identifiants dans cet ordre (simplifié) : arguments du bloc `provider`, variables d'environnement, fichiers `~/.aws/credentials` et `~/.aws/config` (profils), puis rôle attaché à la machine ou au conteneur.

| Méthode | Où | Verdict |
|---|---|---|
| `access_key` / `secret_key` dans le code | Nulle part | Interdit : fuite garantie dans Git |
| Clés d'un utilisateur IAM dans `~/.aws/credentials` | Poste | Acceptable pour un lab, avec MFA et rotation |
| **IAM Identity Center (SSO)** + `aws sso login` | Poste | Recommandé : identifiants temporaires |
| Rôle d'instance / de tâche | EC2, ECS, Lambda | Recommandé : aucune clé |
| **OIDC** GitHub Actions ou GitLab CI → `AssumeRoleWithWebIdentity` | CI | Recommandé : aucune clé stockée |
| Clés IAM en secret CI | CI | À éviter : longue durée, difficile à tourner |

### Sur ton poste : profils et SSO

```bash
aws configure sso                # crée un profil lié à IAM Identity Center
aws sso login --profile mechops-lab
export AWS_PROFILE=mechops-lab
aws sts get-caller-identity
terraform plan
```

Évite de coder le profil dans le provider (`profile = "..."`) : la CI n'aura pas ce profil. La variable `AWS_PROFILE` suffit.

### En CI : OIDC

Le principe : GitHub signe un jeton JWT décrivant le job (dépôt, branche, environnement). AWS fait confiance à cet émetteur et échange le jeton contre des identifiants temporaires d'un rôle, **si la condition de confiance correspond**.

```hcl
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:<pseudo>/devops-journey:environment:production"]
    }
  }
}

resource "aws_iam_role" "terraform_ci" {
  name               = "github-terraform-ci"
  assume_role_policy = data.aws_iam_policy_document.trust.json
}
```

```yaml
# extrait de workflow GitHub Actions
permissions:
  id-token: write
  contents: read
steps:
  - uses: aws-actions/configure-aws-credentials@v4
    with:
      role-to-assume: arn:aws:iam::123456789012:role/github-terraform-ci
      aws-region: eu-west-3
```

> [!CAUTION]
> La condition sur `sub` est ta seule barrière. Un `StringLike` sur `repo:*` autoriserait **n'importe quel dépôt GitHub** à assumer ton rôle. Restreins au dépôt, et idéalement à la branche ou à l'environnement.

## Même raisonnement chez Scaleway et OVHcloud

Les clouds européens ont des providers officiels ; seuls les noms changent.

```hcl
terraform {
  required_providers {
    scaleway = {
      source  = "scaleway/scaleway"
      version = "~> 2.0"
    }
  }
}

provider "scaleway" {
  region = "fr-par"
  zone   = "fr-par-1"
}

resource "scaleway_object_bucket" "lab" {
  name = "mechops-lab-${random_id.suffix.hex}"
}

resource "random_id" "suffix" {
  byte_length = 4
}
```

```bash
export SCW_ACCESS_KEY=...   SCW_SECRET_KEY=...   SCW_DEFAULT_PROJECT_ID=...
```

| Besoin | AWS | Scaleway | OVHcloud |
|---|---|---|---|
| Provider | `hashicorp/aws` | `scaleway/scaleway` | `ovh/ovh` (+ `terraform-provider-openstack` pour le Public Cloud) |
| Identifiants | Profils, SSO, rôles, OIDC | Clés d'API IAM (`SCW_*`) | Application key/secret + consumer key, ou OAuth2 |
| VM | `aws_instance` | `scaleway_instance_server` | `openstack_compute_instance_v2` |
| Objet | `aws_s3_bucket` | `scaleway_object_bucket` | `ovh_cloud_project_storage` ou S3 compatible |
| State distant | S3 | Object Storage (backend `s3`) | Object Storage (backend `s3`) |

Dans les clouds européens, la fédération OIDC depuis la CI est moins généralisée qu'AWS : on utilise souvent des clés d'API dédiées à la CI, à portée minimale, stockées en secret et tournées régulièrement. Vérifie la documentation actuelle de chaque fournisseur, ces fonctionnalités évoluent vite.

## Les pièges du free tier

Le free tier n'est pas un bac à sable gratuit : c'est un **quota** au-delà duquel tout est facturé. Les classiques :

| Piège | Pourquoi ça coûte |
|---|---|
| NAT Gateway | Facturée à l'heure dès création, plus les Go traités. Jamais dans un lab gratuit |
| Adresse IPv4 publique | AWS facture les IPv4 publiques à l'heure ; un quota gratuit limité s'applique selon l'offre de ton compte |
| Elastic IP non attachée | Facturée tant qu'elle existe |
| Load balancer | Facturé à l'heure, même sans trafic |
| Volumes EBS et snapshots orphelins | Survivent parfois à l'instance |
| Instance hors catalogue gratuit | Un type ou une région non éligible est facturé plein tarif |
| Trafic sortant (egress) | Gratuit en entrée, payant en sortie au-delà d'un quota |
| Logs CloudWatch sans rétention | S'accumulent indéfiniment |

> [!WARNING]
> Les conditions des offres gratuites changent : AWS a par exemple remanié la sienne en 2025 pour les nouveaux comptes (crédits et durée limitée plutôt que 12 mois). Lis la page officielle de **ton** fournisseur, à la date où tu crées ton compte.

Les garde-fous à poser **avant** le premier `apply` :

1. **Un budget avec alerte e-mail** (voir la piste Cloud), créé dans la console ou en Terraform (`aws_budgets_budget`).
2. **`default_tags`** avec `project` et `owner`, pour retrouver ce que tu as créé.
3. **`terraform destroy` en fin de session**, puis vérification dans la console (Billing → facture du mois en cours, et l'éditeur de tags).
4. **Infracost** ou au moins une lecture attentive du plan : toute `aws_nat_gateway`, `aws_lb` ou `aws_eip` doit te faire lever un sourcil.
5. Une **région unique** pour tes labs, pour ne rien oublier dans une autre.

## OpenTofu et les providers cloud

Les providers AWS, Scaleway et OVHcloud sont disponibles dans le registre OpenTofu. Remplace `terraform` par `tofu` : init, plan, apply et destroy fonctionnent à l'identique, et les mêmes variables d'environnement d'authentification sont lues par le provider (c'est le provider, pas l'outil, qui s'authentifie).

## À retenir

- Le provider AWS se configure avec une région, une contrainte de version et des `default_tags`.
- Pas de clé statique dans le code ; sur le poste, SSO ou profils ; en CI, OIDC avec une condition `sub` stricte.
- Scaleway et OVHcloud suivent la même logique avec leurs propres variables et ressources.
- Le free tier est un quota : NAT Gateway, IPv4 publiques, load balancers et volumes orphelins facturent en silence.
- Budget d'alerte avant le premier apply, destroy et vérification de la facture après.
