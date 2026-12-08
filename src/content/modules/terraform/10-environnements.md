---
title: "Gérer plusieurs environnements : workspaces, dossiers, tfvars et Terragrunt"
description: "Comparer workspaces et répertoire par environnement, organiser tfvars et backends par environnement, éliminer la répétition avec Terragrunt et promouvoir un changement de dev vers la production."
track: terraform
order: 10
kind: lesson
level: avance
duration: 40
objectives:
  - "Expliquer les limites des workspaces CLI pour séparer dev et production"
  - "Organiser un dépôt en répertoire par environnement avec modules versionnés et backends séparés"
  - "Factoriser backend et entrées communes avec Terragrunt"
  - "Décrire un flux de promotion d'un changement de dev à prod"
prerequisites:
  - terraform/09-lab-module
sources:
  - title: "Terraform — gérer les environnements"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/environnements/"
    author: "Stéphane Robert"
  - title: "Terragrunt"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terragrunt/"
    author: "Stéphane Robert"
  - title: "Terraform — Workspaces"
    url: "https://developer.hashicorp.com/terraform/language/state/workspaces"
  - title: "Terragrunt — documentation"
    url: "https://terragrunt.gruntwork.io/docs/"
videos:
  - title: "Terragrunt (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+terragrunt"
    channel: "Xavki"
    lang: fr
  - title: "Terraform multiple environments (search)"
    url: "https://www.youtube.com/results?search_query=terraform+multiple+environments+workspaces+vs+directories"
    lang: en
quiz:
  - q: "Pourquoi les workspaces CLI sont-ils déconseillés pour isoler dev et prod ?"
    options: ["Ils n'existent plus", "Ils partagent le même code, le même backend et les mêmes identifiants : rien n'empêche d'appliquer en prod en se trompant de workspace", "Ils sont payants", "Ils ne supportent pas les modules"]
    answer: 1
    explain: "Les workspaces séparent seulement le state. Pas de différence d'identifiants, de version de module ni de garde-fou visible : une erreur de terraform workspace select suffit."
  - q: "Dans une organisation par dossiers, comment promouvoir le module relay_stack v1.4.0 de staging vers prod ?"
    options: ["Copier le state de staging", "Changer ?ref=v1.4.0 dans envs/prod après validation en staging, via une PR dont le plan est relu", "Lancer terraform workspace select prod", "Modifier directement la prod à la main"]
    answer: 1
    explain: "Chaque environnement épingle sa version de module. La promotion est un changement de référence, revu en PR avec son plan, appliqué après validation en amont."
  - q: "Que génère typiquement le bloc `remote_state` de Terragrunt ?"
    options: ["Le code des modules", "Un fichier backend.tf avec une clé de state calculée à partir du chemin du dossier", "Les tfvars", "Un pipeline CI"]
    answer: 1
    explain: "Terragrunt écrit le bloc backend à ta place, avec par exemple key = path_relative_to_include(). Chaque dossier obtient ainsi un state distinct sans copier-coller."
---

## Le problème : dev, staging, prod… et la tentation du copier-coller

Tu as un module `relay_stack`. Il faut maintenant trois environnements, avec des tailles différentes, des comptes ou projets cloud différents, et une règle d'or : **un changement passe par dev et staging avant la prod**. Trois questions se posent : où vit le state de chaque environnement, où vivent ses valeurs, et comment éviter de recopier la même configuration trois fois ?

## Option 1 : les workspaces CLI

```bash
terraform workspace new dev
terraform workspace new prod
terraform workspace list
terraform workspace select dev
terraform apply -var-file=dev.tfvars
```

Chaque workspace a son propre state (`env:/dev/…` dans un backend S3). Dans le code, `terraform.workspace` donne le nom courant :

```hcl
locals {
  replicas = terraform.workspace == "prod" ? 3 : 1
}
```

Les limites sont sérieuses pour séparer de vrais environnements :

- **même code, même version de modules** : impossible de tester `v1.4.0` en dev pendant que la prod reste en `v1.3.0` ;
- **même backend, mêmes identifiants** : la CI qui peut écrire le state de dev peut écrire celui de prod ;
- **erreur invisible** : rien dans le répertoire n'indique le workspace actif, un `apply` dans le mauvais est vite arrivé ;
- les conditions sur `terraform.workspace` se multiplient et rendent le code illisible.

> [!NOTE]
> Les workspaces restent utiles pour des **copies éphémères** identiques (un environnement par branche de fonctionnalité, par exemple). Et attention au vocabulaire : un *workspace* HCP Terraform est un autre concept, plus proche d'un « dossier avec son state, ses variables et ses droits ».

## Option 2 : un répertoire par environnement

C'est l'approche la plus répandue en production :

```text
infra/
├── modules/                 # ou des dépôts de modules séparés, versionnés
└── envs/
    ├── dev/
    │   ├── backend.tf       # key = "relay/dev/terraform.tfstate"
    │   ├── main.tf          # module "relay" { source = "...?ref=v1.4.0" }
    │   ├── terraform.tfvars
    │   └── .terraform.lock.hcl
    ├── staging/
    └── prod/
        ├── backend.tf       # autre bucket, autre compte
        ├── main.tf          # module "relay" { source = "...?ref=v1.3.0" }
        └── terraform.tfvars
```

```hcl
# envs/prod/main.tf
module "relay" {
  source    = "git::https://github.com/acme/terraform-docker-relay-stack.git?ref=v1.3.0"
  name      = "prod"
  replicas  = var.replicas
  base_port = 8300
}
```

```hcl
# envs/prod/terraform.tfvars
replicas = 3
```

Avantages : isolation totale (state, identifiants, version de module), lecture évidente (`cd envs/prod` dit où tu es), droits CI différents par dossier. Inconvénient : les fichiers `backend.tf`, `versions.tf` et `provider` sont **répétés** dans chaque dossier, et le nombre de dossiers explose quand on découpe aussi par composant (réseau, base, app) et par région.

> [!TIP]
> Garde les dossiers d'environnement **minces** : ils appellent des modules et fixent des valeurs, rien de plus. Toute la logique est dans les modules.

## Les tfvars par environnement

Variante intermédiaire : un seul dossier, un fichier de valeurs et une configuration de backend par environnement.

```text
relay/
├── main.tf  variables.tf  outputs.tf
├── env/dev.tfvars          env/prod.tfvars
└── env/dev.backend.hcl     env/prod.backend.hcl
```

```bash
terraform init -reconfigure -backend-config=env/prod.backend.hcl
terraform plan -var-file=env/prod.tfvars -out=tfplan
```

C'est simple et sans outil supplémentaire, mais on retrouve un défaut des workspaces : un seul code, une seule version de module pour tous. L'oubli de `-reconfigure` peut aussi faire pointer la prod vers le state de dev. Si tu choisis ce modèle, **enveloppe ces commandes dans un `Makefile` ou un script** qui prend l'environnement en argument.

## Terragrunt : le DRY par-dessus Terraform

**Terragrunt** (Gruntwork) est une surcouche qui appelle `terraform` ou `tofu` et génère ce qui se répète. On garde un dossier par environnement et par composant, mais chaque dossier ne contient qu'un petit `terragrunt.hcl`.

```text
live/
├── root.hcl                     # configuration commune : backend, provider
├── dev/
│   ├── env.hcl                  # locals { env = "dev" }
│   ├── network/terragrunt.hcl
│   └── relay/terragrunt.hcl
└── prod/
    ├── env.hcl
    ├── network/terragrunt.hcl
    └── relay/terragrunt.hcl
```

```hcl
# live/root.hcl
remote_state {
  backend = "s3"
  generate = {
    path      = "backend.tf"
    if_exists = "overwrite_terragrunt"
  }
  config = {
    bucket       = "acme-tfstate"
    key          = "${path_relative_to_include()}/terraform.tfstate"
    region       = "eu-west-3"
    encrypt      = true
    use_lockfile = true
  }
}

generate "provider" {
  path      = "provider.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    provider "docker" {}
  EOF
}
```

```hcl
# live/prod/relay/terragrunt.hcl
include "root" {
  path = find_in_parent_folders("root.hcl")
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals.env
}

terraform {
  source = "git::https://github.com/acme/terraform-docker-relay-stack.git?ref=v1.3.0"
}

dependency "network" {
  config_path = "../network"
}

inputs = {
  name         = local.env
  replicas     = 3
  base_port    = 8300
  network_name = dependency.network.outputs.name
}
```

```bash
cd live/prod/relay
terragrunt plan
terragrunt apply

cd live/prod
terragrunt run --all plan      # toutes les unités, dans l'ordre des dépendances
# anciennes versions de Terragrunt : terragrunt run-all plan
```

Terragrunt sait piloter OpenTofu : il utilise `tofu` s'il est installé, et on peut forcer le binaire avec la variable `TG_TF_PATH` (ou l'option équivalente selon la version).

> [!WARNING]
> Terragrunt ajoute une couche à apprendre et à déboguer. Il devient rentable quand tu as **beaucoup** d'unités (composants × environnements × régions). Pour trois environnements et un composant, des dossiers simples suffisent. Les commandes ont évolué entre versions (`run-all` → `run --all`) : vérifie la doc de la version installée.

## Comparatif

| Critère | Workspaces | tfvars + backend-config | Dossier par env | Terragrunt |
|---|---|---|---|---|
| Isolation du state | Oui | Oui | Oui | Oui |
| Version de module par env | Non | Non | Oui | Oui |
| Identifiants séparés | Difficile | Possible | Naturel | Naturel |
| Répétition | Faible | Faible | Élevée | Faible |
| Risque d'erreur d'environnement | Élevé | Moyen | Faible | Faible |
| Outil en plus | Non | Non | Non | Oui |

## La promotion entre environnements

Le modèle sain ressemble à un pipeline applicatif :

```text
 PR sur le module ──▶ tests ──▶ tag v1.4.0
                                   │
     PR « dev: relay_stack v1.4.0 » ─▶ plan relu ─▶ apply dev ─▶ tests de fumée
     PR « staging: v1.4.0 »         ─▶ plan relu ─▶ apply staging ─▶ validation
     PR « prod: v1.4.0 »            ─▶ plan relu ─▶ approbation ─▶ apply prod
```

Règles pratiques :

1. **On promeut une version, pas une copie de code.** La différence entre `envs/staging` et `envs/prod` est un `ref` et quelques valeurs.
2. **Chaque environnement a son pipeline et ses identifiants** ; celui de prod exige une approbation humaine (environnements protégés GitHub, règles GitLab).
3. **Les différences entre environnements sont des valeurs** (taille, nombre de réplicas), jamais des branches de code `if prod`.
4. Un **plan de drift** planifié par environnement détecte les modifications manuelles.

## À retenir

- Les workspaces CLI isolent le state, mais pas le code ni les identifiants : réserve-les aux copies éphémères.
- Le répertoire par environnement est le standard : isolation, version de module par env, droits séparés.
- Terragrunt supprime la répétition (backend généré, dépendances entre unités) au prix d'un outil de plus.
- La promotion est une suite de PR qui changent la version de module épinglée, de dev à prod.
