---
title: "Modules Terraform : structure, versioning et composition"
description: "Écrire des modules réutilisables : structure de fichiers, contrat d'entrées et sorties, sources locales, Git et registre, versioning par tags, composition dans un module racine et bonnes pratiques."
track: terraform
order: 8
kind: lesson
level: avance
duration: 40
objectives:
  - "Organiser un module selon la structure standard et documenter son contrat"
  - "Appeler un module depuis une source locale, Git avec tag ou registre"
  - "Versionner un module avec le versioning sémantique et des tags Git"
  - "Composer plusieurs modules dans un module racine en passant les sorties de l'un à l'autre"
prerequisites:
  - terraform/07-state
sources:
  - title: "Terraform — les modules"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/modules/"
    author: "Stéphane Robert"
  - title: "Terraform — Modules overview"
    url: "https://developer.hashicorp.com/terraform/language/modules"
  - title: "Terraform — Module sources"
    url: "https://developer.hashicorp.com/terraform/language/modules/sources"
  - title: "Registre public Terraform — modules"
    url: "https://registry.terraform.io/browse/modules"
videos:
  - title: "Terraform modules (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+terraform+modules"
    channel: "Xavki"
    lang: fr
  - title: "Terraform modules explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+terraform+modules"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Comment épingler un module stocké sur Git à la version 1.2.0 ?"
    options: ["source = \"git::https://github.com/acme/tf-relay.git\" et version = \"1.2.0\"", "source = \"git::https://github.com/acme/tf-relay.git?ref=v1.2.0\"", "Impossible, il faut le registre", "En copiant le dossier"]
    answer: 1
    explain: "L'argument version ne s'applique qu'aux modules de registre. Pour Git, on épingle avec ?ref= sur un tag (ou un commit pour une immuabilité totale)."
  - q: "Où doit se trouver le bloc `provider \"docker\" { host = … }` ?"
    options: ["Dans chaque module enfant", "Dans le module racine ; les modules enfants déclarent seulement required_providers", "Dans un fichier provider.tfvars", "Nulle part"]
    answer: 1
    explain: "Les modules réutilisables déclarent leurs besoins (required_providers) mais ne configurent pas les providers. La configuration est faite à la racine et héritée, ou passée explicitement via providers = {…}."
  - q: "Tu ajoutes une variable obligatoire (sans défaut) à un module publié. Quel numéro de version ?"
    options: ["Patch (1.2.1)", "Mineure (1.3.0)", "Majeure (2.0.0), car les appelants existants vont casser", "Aucun changement"]
    answer: 2
    explain: "Une entrée obligatoire supplémentaire casse tous les appels existants : c'est un changement incompatible, donc une version majeure. Ajouter une variable avec défaut est une mineure."
  - q: "Quel est le principal danger d'un module « fourre-tout » qui expose 80 variables ?"
    options: ["Il est plus lent à télécharger", "Il ne cache plus aucune complexité : chaque appelant doit tout comprendre, et chaque modification risque de casser quelqu'un", "Terraform limite à 50 variables", "Il ne peut pas être versionné"]
    answer: 1
    explain: "Un bon module encapsule des choix (conventions, sécurité par défaut) et expose un petit contrat. Un module qui transmet tous les arguments n'apporte rien par rapport à la ressource brute."
---

## Le problème : le copier-coller d'infrastructure

Trois équipes déploient chacune « un relay avec sa base ». Chacune a copié le code de la première, puis l'a modifié. Le jour où il faut activer une option de sécurité partout, il y a trois versions à corriger, toutes un peu différentes. Le **module** est la réponse : une unité de code réutilisable, avec un contrat d'entrées et de sorties, versionnée comme une bibliothèque.

En réalité, tu fais déjà des modules : tout répertoire de fichiers `.tf` en est un. Celui où tu lances `terraform plan` s'appelle le **module racine** ; ceux qu'il appelle sont des **modules enfants**.

## La structure standard

```text
terraform-docker-relay-stack/
├── README.md            # usage, exemple, entrées et sorties (générées par terraform-docs)
├── main.tf              # ressources
├── variables.tf         # entrées
├── outputs.tf           # sorties
├── versions.tf          # required_version + required_providers
├── examples/
│   └── basic/main.tf    # un exemple d'appel qui fonctionne
└── tests/
    └── basic.tftest.hcl # tests (leçon qualité)
```

Le nom suit la convention du registre : `terraform-<PROVIDER>-<NOM>`. Le `README` et les tableaux d'entrées et sorties se génèrent avec **terraform-docs** :

```bash
terraform-docs markdown table --output-file README.md --output-mode inject .
```

## Le contrat : entrées et sorties

Un module est une **fonction** : il ne voit que ses variables et n'expose que ses outputs.

```hcl
# modules/relay_stack/variables.tf
variable "name" {
  description = "Préfixe de nommage de la stack"
  type        = string
}

variable "replicas" {
  description = "Nombre d'instances de relay"
  type        = number
  default     = 1
}

# modules/relay_stack/outputs.tf
output "urls" {
  description = "URL de chaque instance"
  value       = [for c in docker_container.relay : "http://localhost:${c.ports[0].external}"]
}

output "network_name" {
  value = docker_network.this.name
}
```

L'appel depuis le module racine :

```hcl
module "relay_dev" {
  source   = "./modules/relay_stack"
  name     = "dev"
  replicas = 2
}

output "dev_urls" {
  value = module.relay_dev.urls
}
```

Après avoir ajouté ou modifié un bloc `module`, relance `terraform init` : il copie ou télécharge le code dans `.terraform/modules/`.

> [!IMPORTANT]
> Un module enfant **déclare** ses providers dans `required_providers` mais ne contient **pas** de bloc `provider` configuré. La configuration (région, identifiants, hôte Docker) appartient à la racine. Un module avec un bloc `provider` ne peut plus être utilisé avec `count` ou `for_each`, et sa suppression devient très délicate.

Si un module a besoin d'une configuration de provider différente (une autre région, par exemple), passe-la explicitement :

```hcl
provider "aws" {
  alias  = "dr"
  region = "eu-central-1"
}

module "backup_bucket" {
  source    = "./modules/bucket"
  providers = { aws = aws.dr }
}
```

## Les sources de modules

| Source | Exemple | Versionnement |
|---|---|---|
| Local | `source = "./modules/relay_stack"` | Avec le dépôt appelant |
| Git HTTPS | `source = "git::https://github.com/acme/terraform-docker-relay-stack.git?ref=v1.2.0"` | Tag, branche ou commit via `ref` |
| Git SSH | `source = "git::ssh://git@github.com/acme/terraform-docker-relay-stack.git?ref=v1.2.0"` | Idem, utile pour un dépôt privé |
| Sous-dossier | `source = "git::https://github.com/acme/infra-modules.git//relay_stack?ref=v1.2.0"` | Le `//` sépare dépôt et chemin |
| Registre public | `source = "terraform-aws-modules/vpc/aws"` + `version = "~> 5.0"` | Argument `version` |
| Registre privé | `source = "app.terraform.io/acme/relay/docker"` | Argument `version` |

> [!WARNING]
> Une source Git sans `?ref=` suit la branche par défaut : le même code peut donner un plan différent demain. En production, épingle toujours un tag, voire un SHA de commit pour une immuabilité totale.

OpenTofu lit les mêmes sources. Les modules du registre public sont répliqués sur `registry.opentofu.org`.

## Versionner avec des tags Git

Applique le **versioning sémantique** `MAJEUR.MINEUR.CORRECTIF` :

| Changement | Exemple | Version |
|---|---|---|
| Correction sans effet sur l'interface | Fix d'une valeur de healthcheck | `1.2.0` → `1.2.1` |
| Ajout compatible | Nouvelle variable **avec** défaut, nouvel output | `1.2.1` → `1.3.0` |
| Changement incompatible | Variable obligatoire, renommage, ressource recréée | `1.3.0` → `2.0.0` |

```bash
git tag -a v1.3.0 -m "feat: add optional redis"
git push origin v1.3.0
```

Un changement d'adresse interne au module (renommage de ressource) doit s'accompagner de blocs `moved` **dans le module**, sinon les appelants verront leurs ressources détruites puis recréées à la montée de version. Tiens un `CHANGELOG.md`, et automatise la publication des tags avec un outil comme *release-please* ou *semantic-release* si le module est très partagé.

## Utiliser le registre public

Les modules communautaires (par exemple `terraform-aws-modules/vpc/aws`) font gagner beaucoup de temps et encodent de bonnes pratiques. Avant d'en adopter un :

- vérifie qu'il est maintenu (dernières versions, issues traitées) ;
- lis ce qu'il crée vraiment : un module « VPC » peut créer des NAT Gateways payantes ;
- épingle la version avec `~>` et lis le changelog avant chaque montée majeure.

## Composer des modules

Le module racine assemble des briques en reliant les sorties des unes aux entrées des autres :

```hcl
module "network" {
  source = "git::https://github.com/acme/terraform-docker-network.git?ref=v1.0.0"
  name   = "relay-prod"
}

module "database" {
  source       = "git::https://github.com/acme/terraform-docker-postgres.git?ref=v2.1.0"
  network_name = module.network.name
}

module "relay" {
  source       = "git::https://github.com/acme/terraform-docker-relay-stack.git?ref=v1.3.0"
  network_name = module.network.name
  database_url = module.database.connection_url
  replicas     = 3
}
```

Les dépendances sont déduites des références, comme entre ressources. Les modules s'utilisent aussi avec `for_each` :

```hcl
module "relay" {
  for_each = toset(["dev", "staging"])
  source   = "./modules/relay_stack"
  name     = each.key
}
```

## Bonnes pratiques

- **Un module, une responsabilité** : « réseau », « base », « service relay ». Pas « toute l'infra ».
- **Peu d'entrées, des défauts sûrs** : chiffrement activé, pas d'exposition publique par défaut.
- **Valider les entrées** avec des blocs `validation` pour échouer tôt, avec un message clair.
- **Pas de module enveloppe inutile** autour d'une seule ressource, sauf pour imposer des conventions.
- **Profondeur limitée** : un module racine qui appelle des modules, qui eux-mêmes en appellent d'autres sur trois niveaux, devient indébogable.
- **Exemples et tests** : un dossier `examples/` qui s'applique réellement en CI est la meilleure documentation.
- **Outputs généreux** : expose les identifiants et noms dont les appelants auront besoin, pour qu'ils n'aient pas à les deviner.

## À retenir

- Tout répertoire `.tf` est un module ; la racine configure les providers, les enfants les déclarent seulement.
- Le contrat d'un module, ce sont ses variables et ses outputs : garde-le petit et documenté.
- Épingle toujours : `?ref=vX.Y.Z` pour Git, `version = "~> X.Y"` pour un registre.
- Versioning sémantique : nouvelle entrée obligatoire ou ressource recréée = version majeure, et des blocs `moved` pour les renommages.
- Compose des modules simples dans la racine plutôt que d'écrire un module géant.
