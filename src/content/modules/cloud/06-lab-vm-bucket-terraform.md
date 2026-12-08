---
title: "Lab — VPC, instance relay et bucket S3 avec Terraform sur le free tier AWS"
description: "Déployer en Terraform ou OpenTofu, après une alerte budget, un VPC, une instance free tier lançant relay via cloud-init et un bucket S3 privé versionné, puis tout détruire. Variante LocalStack."
track: cloud
order: 6
kind: lab
level: intermediaire
duration: 120
objectives:
  - "Poser une alerte budget avant toute ressource payante"
  - "Décrire en Terraform un VPC public minimal avec un security group restreint à ton IP"
  - "Lancer relay sur une instance free tier via cloud-init, avec un rôle IAM et IMDSv2"
  - "Créer un bucket S3 privé, chiffré et versionné accessible uniquement par le rôle de l'instance"
  - "Détruire l'ensemble et prouver qu'il ne reste aucune ressource facturable"
prerequisites:
  - cloud/02-comptes-gratuits
  - cloud/05-compute-stockage-bdd
  - terraform/12-terraform-cloud-public
environment:
  name: "Compte AWS (offre gratuite) ou LocalStack en local"
  url: "https://aws.amazon.com/free/"
  note: "Coût attendu nul ou de quelques centimes si tu restes dans l'offre gratuite de ton compte ET si tu détruis tout le jour même. L'IPv4 publique de l'instance est facturée à l'heure hors quota gratuit. Sans compte AWS ou au moindre doute, fais la variante LocalStack, 100 % locale."
tasks:
  - title: "Créer le budget avec alerte e-mail et confirmer sa réception"
  - title: "Vérifier qu'un type d'instance est éligible au free tier dans ta région"
  - title: "Écrire le réseau : VPC, sous-réseau public, Internet Gateway, route, security group"
  - title: "Écrire l'instance avec rôle IAM, IMDSv2 et cloud-init qui lance relay"
  - title: "Écrire le bucket S3 privé, chiffré, versionné et la politique d'accès du rôle"
  - title: "Appliquer et vérifier /healthz, le versioning et le blocage public"
  - title: "Détruire avec terraform destroy et vérifier l'absence de ressources"
quiz:
  - q: "Pourquoi le budget est-il créé dans un projet Terraform séparé ?"
    options: ["C'est obligatoire chez AWS", "Pour qu'il survive au destroy du lab et continue de te protéger", "Pour qu'il soit gratuit", "Pour accélérer le plan"]
    answer: 1
    explain: "Le budget est un garde-fou permanent. S'il faisait partie du lab, le destroy final le supprimerait au moment où tu en as encore besoin."
  - q: "Pourquoi `force_destroy = true` sur le bucket est-il acceptable ici mais dangereux en production ?"
    options: ["Il désactive le chiffrement", "Il permet à destroy de supprimer le bucket même s'il contient des objets et des versions : pratique pour un lab, catastrophique sur des données réelles", "Il rend le bucket public", "Il n'a aucun effet"]
    answer: 1
    explain: "Sans force_destroy, un bucket non vide ne peut pas être supprimé. En production, on veut précisément ce blocage, renforcé par prevent_destroy."
  - q: "Comment administres-tu l'instance alors qu'aucun port SSH n'est ouvert ?"
    options: ["Impossible", "Avec AWS Systems Manager Session Manager, grâce au rôle IAM AmazonSSMManagedInstanceCore", "En ouvrant le port 22 à tous", "Par la console série uniquement"]
    answer: 1
    explain: "L'agent SSM, présent sur Amazon Linux, ouvre une connexion sortante vers le service. Les sessions sont authentifiées par IAM et journalisées, sans port entrant."
sources:
  - title: "Terraform et AWS"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/aws/"
    author: "Stéphane Robert"
  - title: "Le cloud de A à Z — le parcours"
    url: "https://www.stephane-robert.info/docs/cloud/parcours/"
    author: "Stéphane Robert"
  - title: "AWS Free Tier"
    url: "https://aws.amazon.com/free/"
  - title: "Provider hashicorp/aws (registre)"
    url: "https://registry.terraform.io/providers/hashicorp/aws/latest/docs"
  - title: "LocalStack — documentation"
    url: "https://docs.localstack.cloud/"
videos:
  - title: "Terraform AWS EC2 et S3 (recherche)"
    url: "https://www.youtube.com/results?search_query=terraform+aws+ec2+s3+vpc+tutoriel"
    lang: fr
  - title: "LocalStack with Terraform (search)"
    url: "https://www.youtube.com/results?search_query=localstack+terraform+tutorial"
    lang: en
---

## Contexte

Tu vas déployer relay sur un vrai cloud, en code, avec la discipline d'un professionnel : **garde-fou financier d'abord**, ressources minimales, accès restreints, et **destruction complète** à la fin.

```text
 Région eu-west-3
 VPC 10.30.0.0/16
 └── sous-réseau public 10.30.1.0/24 ── route 0.0.0.0/0 ──▶ Internet Gateway
      └── instance free tier (Amazon Linux 2023)
            cloud-init : docker + relay sur :8080   SG : 8080 depuis TON_IP/32 uniquement
            rôle IAM : SSM + lecture/écriture du bucket
 Bucket S3 relay-lab-xxxx : privé, chiffré, versionné
```

> [!CAUTION]
> Ce lab crée des ressources réelles. Il ne contient volontairement **ni NAT Gateway, ni load balancer, ni Elastic IP**. Ne les ajoute pas. Fais le lab d'une traite et lance le `destroy` le jour même. Si tu n'as pas de compte AWS, ou si tu n'es pas sûr de tes quotas, passe directement à la **variante LocalStack** en fin de lab.

Toutes les commandes `terraform` fonctionnent avec `tofu`.

## Étape 1 — Le budget d'abord (obligatoire)

Vérifie ton identité (profil SSO ou utilisateur d'administration, jamais le root) :

```bash
export AWS_PROFILE=lab
export AWS_REGION=eu-west-3
aws sts get-caller-identity
```

Crée un projet séparé, qui **ne sera pas détruit** :

```bash
mkdir -p ~/code/devops-journey/cloud/06-budget && cd $_
```

`main.tf` :

```hcl
terraform {
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
}

provider "aws" {}

variable "alert_email" {
  type = string
}

resource "aws_budgets_budget" "lab" {
  name         = "mechops-lab"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 1
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }
}
```

```bash
terraform init
terraform apply -var="alert_email=toi@exemple.com"
aws budgets describe-budgets --account-id "$(aws sts get-caller-identity --query Account --output text)" \
  --query 'Budgets[].BudgetName'
```

L'alerte à 1 % d'un budget de 5 USD te prévient dès le premier centime réel. Active aussi, si ton compte le propose, **Billing → Billing preferences → Free Tier usage alerts**.

## Étape 2 — Le projet du lab

```bash
mkdir -p ~/code/devops-journey/cloud/06-vm-bucket && cd $_
printf '.terraform/\n*.tfstate\n*.tfstate.*\ntfplan\n' > .gitignore

# Types d'instances éligibles au free tier pour TON compte dans cette région
aws ec2 describe-instance-types --filters Name=free-tier-eligible,Values=true \
  --query 'InstanceTypes[].InstanceType' --output text

# Ton IP publique, pour restreindre l'accès
curl -s https://checkip.amazonaws.com
```

Choisis un type x86 de la liste (souvent `t3.micro`). `versions.tf` :

```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

provider "aws" {
  default_tags {
    tags = {
      project = "mechops"
      lab     = "cloud-06"
      owner   = "ton-pseudo"
    }
  }
}
```

`variables.tf` :

```hcl
variable "my_ip" {
  description = "Ton IP publique (sans masque), seule autorisée à joindre relay"
  type        = string
  validation {
    condition     = can(cidrhost("${var.my_ip}/32", 0))
    error_message = "my_ip doit être une adresse IPv4."
  }
}

variable "instance_type" {
  description = "Type d'instance éligible au free tier de ton compte"
  type        = string
  default     = "t3.micro"
}

variable "ami_id" {
  description = "AMI à utiliser ; vide = dernière Amazon Linux 2023"
  type        = string
  default     = ""
}
```

## Étape 3 — Le réseau

`network.tf` :

```hcl
data "aws_availability_zones" "available" {
  state = "available"
}

resource "aws_vpc" "lab" {
  cidr_block           = "10.30.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "mechops-lab" }
}

resource "aws_internet_gateway" "lab" {
  vpc_id = aws_vpc.lab.id
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.lab.id
  cidr_block              = "10.30.1.0/24"
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = true
  tags                    = { Name = "mechops-lab-public" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.lab.id
}

resource "aws_route" "default" {
  route_table_id         = aws_route_table.public.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.lab.id
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "relay" {
  name        = "mechops-lab-relay"
  description = "relay 8080 depuis mon IP uniquement"
  vpc_id      = aws_vpc.lab.id
}

resource "aws_vpc_security_group_ingress_rule" "relay_from_me" {
  security_group_id = aws_security_group.relay.id
  cidr_ipv4         = "${var.my_ip}/32"
  ip_protocol       = "tcp"
  from_port         = 8080
  to_port           = 8080
}

resource "aws_vpc_security_group_egress_rule" "all_out" {
  security_group_id = aws_security_group.relay.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}
```

## Étape 4 — Le bucket S3

`bucket.tf` :

```hcl
resource "random_id" "suffix" {
  byte_length = 4
}

resource "aws_s3_bucket" "relay" {
  bucket        = "relay-lab-${random_id.suffix.hex}"
  force_destroy = true # LAB UNIQUEMENT : permet le destroy d'un bucket non vide
}

resource "aws_s3_bucket_public_access_block" "relay" {
  bucket                  = aws_s3_bucket.relay.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "relay" {
  bucket = aws_s3_bucket.relay.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "relay" {
  bucket = aws_s3_bucket.relay.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "relay" {
  bucket = aws_s3_bucket.relay.id
  rule {
    id     = "expire-old-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = 7
    }
  }
}
```

## Étape 5 — L'instance, son rôle et cloud-init

`iam.tf` :

```hcl
data "aws_iam_policy_document" "ec2_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "relay" {
  name               = "mechops-lab-relay"
  assume_role_policy = data.aws_iam_policy_document.ec2_trust.json
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.relay.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "bucket_rw" {
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.relay.arn]
  }
  statement {
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${aws_s3_bucket.relay.arn}/*"]
  }
}

resource "aws_iam_role_policy" "bucket_rw" {
  name   = "relay-bucket-rw"
  role   = aws_iam_role.relay.id
  policy = data.aws_iam_policy_document.bucket_rw.json
}

resource "aws_iam_instance_profile" "relay" {
  name = "mechops-lab-relay"
  role = aws_iam_role.relay.name
}
```

`cloud-init.yaml.tftpl` :

```yaml
#cloud-config
package_update: true
packages:
  - docker
  - git
runcmd:
  - systemctl enable --now docker
  - git clone --depth 1 https://github.com/mechwii/mechops.git /opt/mechops
  - docker build -t relay:local /opt/mechops/workspace/relay
  - >-
    docker run -d --name relay --restart unless-stopped -p 8080:8080
    -e APP_VERSION=${app_version} -e ASSETS_BUCKET=${bucket}
    relay:local
```

`instance.tf` :

```hcl
data "aws_ssm_parameter" "al2023" {
  count = var.ami_id == "" ? 1 : 0
  name  = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

resource "aws_instance" "relay" {
  ami                    = var.ami_id != "" ? var.ami_id : data.aws_ssm_parameter.al2023[0].value
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.relay.id]
  iam_instance_profile   = aws_iam_instance_profile.relay.name

  user_data = templatefile("${path.module}/cloud-init.yaml.tftpl", {
    app_version = "cloud-lab"
    bucket      = aws_s3_bucket.relay.bucket
  })
  user_data_replace_on_change = true

  metadata_options {
    http_tokens   = "required" # IMDSv2
    http_endpoint = "enabled"
  }

  root_block_device {
    volume_size = 8
    volume_type = "gp3"
    encrypted   = true
  }

  tags = { Name = "mechops-lab-relay" }
}
```

`outputs.tf` :

```hcl
output "relay_url" {
  value = "http://${aws_instance.relay.public_ip}:8080"
}

output "instance_id" {
  value = aws_instance.relay.id
}

output "bucket" {
  value = aws_s3_bucket.relay.bucket
}
```

## Étape 6 — Appliquer

```bash
terraform init
terraform fmt && terraform validate
terraform plan -out=tfplan -var="my_ip=$(curl -s https://checkip.amazonaws.com)"
```

**Relis le plan** : environ 18 ressources, aucune `aws_nat_gateway`, `aws_lb` ni `aws_eip`. Puis :

```bash
terraform apply tfplan
```

cloud-init installe Docker, clone et construit l'image : compte **3 à 5 minutes** après la fin de l'apply avant que relay réponde.

## Vérification

```bash
URL=$(terraform output -raw relay_url)
until curl -fsS "$URL/healthz"; do echo "attente de cloud-init…"; sleep 15; done
curl -fsS "$URL/" | jq .

B=$(terraform output -raw bucket)
aws s3api get-bucket-versioning --bucket "$B"                 # "Status": "Enabled"
aws s3api get-public-access-block --bucket "$B"               # quatre true
echo v1 > note.txt && aws s3 cp note.txt "s3://$B/note.txt"
echo v2 > note.txt && aws s3 cp note.txt "s3://$B/note.txt"
aws s3api list-object-versions --bucket "$B" --prefix note.txt --query 'Versions[].VersionId'   # deux versions

# Depuis l'instance, via Session Manager (plugin session-manager requis sur ton poste) :
aws ssm start-session --target "$(terraform output -raw instance_id)"
#   sh-5.2$ aws s3 ls s3://<bucket>/      → le rôle de l'instance lit le bucket
#   sh-5.2$ curl -s http://169.254.169.254/latest/meta-data/   → 401 : IMDSv2 exige un jeton
```

Depuis un autre réseau (partage de connexion du téléphone, par exemple), `curl $URL/healthz` doit **échouer** : seul ton IP est autorisée.

## Étape 7 — Détruire (obligatoire)

```bash
terraform destroy -var="my_ip=$(curl -s https://checkip.amazonaws.com)"
terraform state list                                    # vide

aws ec2 describe-instances --filters Name=tag:project,Values=mechops \
  Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId'
aws ec2 describe-vpcs --filters Name=tag:project,Values=mechops --query 'Vpcs[].VpcId'
aws ec2 describe-volumes --filters Name=status,Values=available --query 'Volumes[].VolumeId'
aws s3 ls | grep relay-lab || echo "aucun bucket relay-lab"
```

Toutes les listes doivent être vides. Le lendemain, ouvre **Billing → Bills** : le mois en cours doit être à 0 ou à quelques centimes. Garde le projet `06-budget` : le budget est gratuit et continue de te protéger.

```bash
git -C ~/code/devops-journey add cloud/06-budget cloud/06-vm-bucket
git -C ~/code/devops-journey commit -m "cloud: vpc + ec2 relay + private s3 bucket with terraform"
git -C ~/code/devops-journey push
```

## Variante LocalStack (zéro risque, zéro compte)

LocalStack émule les API AWS dans un conteneur. EC2 y est **simulé** (aucune VM ne démarre réellement, donc relay ne répondra pas), mais VPC, IAM, S3 et le workflow Terraform complet sont fidèles.

```bash
docker run -d --name localstack -p 4566:4566 localstack/localstack
pipx install terraform-local awscli-local     # fournit tflocal et awslocal
curl -s http://localhost:4566/_localstack/health | jq .services.s3
```

> [!NOTE]
> Selon la version de LocalStack, l'image peut exiger un compte gratuit et un jeton d'authentification (`LOCALSTACK_AUTH_TOKEN`). Consulte docs.localstack.cloud pour la version que tu installes.

Dans le dossier du lab (sans le budget, inutile ici) :

```bash
AMI=$(awslocal ec2 describe-images --query 'Images[0].ImageId' --output text)
tflocal init
tflocal apply -var="my_ip=203.0.113.10" -var="ami_id=$AMI"
# OpenTofu : TF_CMD=tofu tflocal apply …

B=$(tflocal output -raw bucket)
awslocal s3api get-bucket-versioning --bucket "$B"
awslocal ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name]'
tflocal destroy -var="my_ip=203.0.113.10" -var="ami_id=$AMI"
docker rm -f localstack
```

`tflocal` génère un fichier d'override qui redirige chaque service du provider AWS vers `localhost:4566` avec des identifiants factices. Tes fichiers `.tf` restent strictement identiques à la version cloud.

<details>
<summary>Solution : points de contrôle</summary>

- Budget dans un projet séparé, appliqué **avant** le lab, avec une alerte réelle et une prévisionnelle.
- Aucune NAT, aucun load balancer, aucune EIP ; un seul sous-réseau public.
- Security group : une seule règle entrante, port 8080 depuis `TON_IP/32`.
- Instance : rôle IAM (SSM + bucket), IMDSv2 requis, disque chiffré, pas de paire de clés SSH.
- Bucket : blocage public, chiffrement, versioning, cycle de vie des versions, `force_destroy` uniquement parce que c'est un lab.
- `terraform state list` vide après destroy et aucune ressource taguée `project=mechops` restante.

</details>

<details>
<summary>Dépannage</summary>

- **`InvalidParameterCombination` / type non éligible** : le type choisi n'est pas éligible pour ton compte dans cette région. Reprends la liste de l'étape 2.
- **relay ne répond pas après 10 minutes** : connecte-toi via `aws ssm start-session` puis `sudo tail -n 50 /var/log/cloud-init-output.log` et `sudo docker ps -a`. Une instance avec 1 Go de RAM peut être lente à construire l'image : patiente ou choisis un type plus grand éligible.
- **`curl` bloque (timeout)** : ton IP publique a changé (box, VPN). Relance `plan` et `apply` avec la nouvelle valeur de `my_ip`.
- **`BucketAlreadyExists`** : nom déjà pris dans le monde entier. Le suffixe aléatoire l'évite ; ne le retire pas.
- **`TargetNotConnected` avec SSM** : l'agent n'a pas encore enregistré l'instance, ou l'instance n'a pas d'accès sortant. Attends deux minutes.
- **Le destroy échoue sur le VPC (`DependencyViolation`)** : une ressource créée hors Terraform (une interface réseau, un SG) y est rattachée. Supprime-la dans la console, puis relance le destroy.

</details>

## Pour aller plus loin

- Stocke le state du lab dans un bucket S3 dédié avec `use_lockfile = true` (et détruis-le aussi à la fin).
- Remplace l'instance unique par un launch template et un Auto Scaling Group sur deux sous-réseaux, **sans** load balancer pour rester gratuit, puis compare avec ce qu'apporterait un ALB.
- Refais le lab sur **GCP** : `google_compute_network`, `google_compute_instance` en `e2-micro` dans une région éligible, `google_storage_bucket` avec `versioning` et `uniform_bucket_level_access`, dans un **projet dédié** que tu supprimes à la fin.
- Ajoute `checkov -d .` et corrige les remarques pertinentes (logs d'accès du bucket, VPC flow logs).
