---
title: "HCL : ressources, data sources, variables, outputs et locals"
description: "Les briques du langage HCL : ressources et data sources, variables typées avec validation et sensibilité, outputs, locals, fichiers tfvars et l'ordre de priorité des valeurs."
track: terraform
order: 4
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Distinguer une ressource gérée d'une data source et les référencer correctement"
  - "Déclarer des variables typées avec valeur par défaut, validation et marquage sensitive"
  - "Exposer des outputs et factoriser des expressions avec des locals"
  - "Prédire quelle valeur gagne entre défaut, tfvars, TF_VAR_ et -var"
prerequisites:
  - terraform/03-lab-provider-docker
sources:
  - title: "HCL — le parcours"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/hcl/parcours/"
    author: "Stéphane Robert"
  - title: "Terraform — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/parcours/"
    author: "Stéphane Robert"
  - title: "Terraform — Input variables"
    url: "https://developer.hashicorp.com/terraform/language/values/variables"
  - title: "OpenTofu — Input variables"
    url: "https://opentofu.org/docs/language/values/variables/"
videos:
  - title: "Terraform variables et outputs (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+terraform+variables+outputs"
    channel: "Xavki"
    lang: fr
  - title: "Terraform variables explained (search)"
    url: "https://www.youtube.com/results?search_query=kodekloud+terraform+variables"
    channel: "KodeKloud"
    lang: en
quiz:
  - q: "La variable `port` vaut 8080 par défaut, 9000 dans `terraform.tfvars`, 9100 via `TF_VAR_port` et 9200 via `-var=\"port=9200\"`. Quelle valeur est utilisée ?"
    options: ["8080", "9000", "9100", "9200"]
    answer: 3
    explain: "L'option -var (ou -var-file) en ligne de commande l'emporte sur les fichiers *.auto.tfvars, terraform.tfvars, les variables d'environnement TF_VAR_ et la valeur par défaut."
  - q: "Que garantit `sensitive = true` sur une variable ?"
    options: ["La valeur est chiffrée dans le state", "La valeur est masquée dans la sortie du plan et des logs, mais reste en clair dans le state", "La valeur n'est jamais envoyée au provider", "La variable devient obligatoire"]
    answer: 1
    explain: "sensitive masque l'affichage (sensitive value). Le state contient toujours la valeur en clair : il faut protéger le backend (chiffrement, accès restreint)."
  - q: "Quelle est la différence entre `resource \"docker_image\"` et `data \"docker_image\"` ?"
    options: ["Aucune", "La ressource est créée et gérée par Terraform, la data source lit seulement un objet existant", "La data source est plus rapide", "La data source n'est pas stockée dans le state"]
    answer: 1
    explain: "Une data source interroge l'API en lecture seule ; Terraform ne la créera ni ne la détruira jamais. Elle apparaît dans le state mais sans cycle de vie."
  - q: "À quoi sert un bloc `locals` ?"
    options: ["À déclarer des valeurs que l'utilisateur doit fournir", "À nommer une expression calculée réutilisée dans le module, non modifiable de l'extérieur", "À stocker des secrets", "À définir les providers"]
    answer: 1
    explain: "Les locals sont des constantes internes au module : ils évitent de répéter une expression (préfixe de nommage, tags communs). Contrairement aux variables, on ne peut pas les surcharger de l'extérieur."
---

## Le problème : du code en dur

Dans le lab précédent, le port, le nom et le contenu de la page étaient écrits en dur. Pour un deuxième environnement, il faudrait copier-coller tout le fichier. HCL fournit des **entrées** (variables), des **sorties** (outputs) et des **valeurs intermédiaires** (locals) pour écrire un code paramétrable, à la manière d'une fonction.

```text
  variables (entrées) ─▶ [ locals + resources + data ] ─▶ outputs (sorties)
```

## La syntaxe HCL en deux minutes

HCL (*HashiCorp Configuration Language*) est fait de **blocs**, d'**arguments** et d'**expressions** :

```hcl
# type de bloc  étiquettes
resource "docker_container" "web" {
  name  = "relay"                  # argument = expression
  image = docker_image.relay.image_id

  ports {                          # bloc imbriqué
    internal = 8080
    external = 8080
  }
}
```

Tous les fichiers `.tf` d'un répertoire forment **un seul module** : leur découpage (`main.tf`, `variables.tf`, `outputs.tf`, `versions.tf`) est une convention, pas une obligation. L'ordre des blocs n'a aucune importance, Terraform construit un graphe.

## Ressources et data sources

Une **ressource** est un objet dont Terraform gère le cycle de vie : il la crée, la modifie et la détruit. Son adresse est `<type>.<nom>`, et ses attributs se lisent avec `docker_container.web.id`.

Une **data source** lit un objet existant **sans le gérer** :

```hcl
data "docker_network" "bridge" {
  name = "bridge"
}

output "bridge_subnet" {
  value = data.docker_network.bridge.ipam_config
}
```

Sur un cloud, c'est indispensable : récupérer l'ID de l'image Ubuntu la plus récente, la liste des zones de disponibilité ou un VPC créé par une autre équipe.

> [!TIP]
> Règle simple : si ton code doit créer l'objet, c'est une `resource`. S'il existe déjà et appartient à quelqu'un d'autre, c'est un `data`.

## Variables

```hcl
variable "app_port" {
  description = "Port exposé sur l'hôte pour relay"
  type        = number
  default     = 8080

  validation {
    condition     = var.app_port > 1024 && var.app_port < 65536
    error_message = "app_port doit être compris entre 1025 et 65535."
  }
}

variable "environment" {
  description = "Nom de l'environnement"
  type        = string

  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment doit valoir dev, staging ou prod."
  }
}

variable "db_password" {
  description = "Mot de passe PostgreSQL"
  type        = string
  sensitive   = true
}
```

Une variable **sans `default`** est obligatoire : Terraform la demande interactivement, ou échoue en CI. Toujours écrire une `description` : c'est la documentation de ton module.

### Les types

| Type | Exemple | Usage |
|---|---|---|
| `string`, `number`, `bool` | `"dev"`, `3`, `true` | Valeurs simples |
| `list(string)` | `["a", "b"]` | Collection ordonnée, doublons permis |
| `set(string)` | `toset(["a", "b"])` | Collection sans ordre ni doublon |
| `map(string)` | `{ team = "ops" }` | Clés libres, valeurs de même type |
| `object({...})` | `{ name = "relay", replicas = 2 }` | Structure à attributs typés |
| `tuple([...])` | `["a", 1]` | Rare |

Les objets acceptent des attributs **facultatifs** avec valeur par défaut :

```hcl
variable "services" {
  type = map(object({
    image    = string
    replicas = optional(number, 1)
    env      = optional(map(string), {})
  }))
}
```

### Sensitive : ce que ça fait vraiment

`sensitive = true` remplace la valeur par `(sensitive value)` dans le plan et les sorties. **Elle reste en clair dans le state.** Tu verras dans la leçon sur le state comment protéger celui-ci. Une valeur dérivée d'une variable sensible est elle-même marquée sensible.

> [!CAUTION]
> Ne mets jamais de `default` à un secret, et ne committe jamais un `.tfvars` qui en contient. Passe-le par `TF_VAR_db_password` ou par un gestionnaire de secrets.

## Fournir les valeurs : tfvars et priorités

```hcl
# dev.tfvars
environment = "dev"
app_port    = 8080
```

```bash
terraform plan -var-file=dev.tfvars
export TF_VAR_db_password='change-me'
terraform plan -var-file=dev.tfvars -var="app_port=9090"
```

Ordre de priorité, **du plus faible au plus fort** :

1. `default` dans le bloc `variable`
2. variables d'environnement `TF_VAR_<nom>`
3. `terraform.tfvars` (et `terraform.tfvars.json`), chargé automatiquement
4. fichiers `*.auto.tfvars`, chargés automatiquement par ordre alphabétique
5. `-var` et `-var-file` en ligne de commande, dans l'ordre où ils apparaissent

> [!WARNING]
> Le piège fréquent : un `terraform.tfvars` oublié dans le répertoire écrase silencieusement tes `TF_VAR_`. En cas de doute, regarde la valeur réellement utilisée avec `terraform console` puis `var.app_port`.

## Outputs

Les outputs exposent des valeurs : à l'écran après un apply, à un autre module, ou à un script.

```hcl
output "relay_url" {
  description = "URL publique de relay"
  value       = "http://localhost:${var.app_port}"
}

output "database_url" {
  value     = local.database_url
  sensitive = true
}
```

```bash
terraform output                 # tous
terraform output -raw relay_url  # valeur brute, pratique dans un script
terraform output -json | jq .    # format machine
curl "$(terraform output -raw relay_url)/healthz"
```

## Locals

Les **locals** nomment une expression calculée une fois et réutilisée :

```hcl
locals {
  name_prefix = "relay-${var.environment}"

  common_labels = {
    project     = "mechops"
    environment = var.environment
    managed_by  = "terraform"
  }

  database_url = "postgresql://relay:${var.db_password}@${local.name_prefix}-db:5432/relay"
}

resource "docker_container" "relay" {
  name  = "${local.name_prefix}-api"
  image = docker_image.relay.image_id
  env = [
    "APP_VERSION=1.0.0",
    "DATABASE_URL=${local.database_url}",
  ]

  dynamic "labels" {
    for_each = local.common_labels
    content {
      label = labels.key
      value = labels.value
    }
  }
}
```

Variable ou local ? Si l'**utilisateur du module** doit pouvoir le changer, c'est une variable. Si c'est une conséquence d'autres valeurs, c'est un local. (Le bloc `dynamic` est détaillé dans la leçon suivante.)

## Tester ses expressions : terraform console

```bash
terraform console -var-file=dev.tfvars
> local.name_prefix
"relay-dev"
> upper(var.environment)
"DEV"
> cidrsubnet("10.0.0.0/16", 8, 2)
"10.0.2.0/24"
```

`tofu console` fonctionne à l'identique. C'est l'outil le plus sous-estimé pour apprendre HCL.

## À retenir

- `resource` = géré par Terraform ; `data` = lu seulement.
- Variables typées, décrites, validées ; pas de `default` pour un secret.
- `sensitive` masque l'affichage mais **pas** le state.
- Priorité : défaut < `TF_VAR_` < `terraform.tfvars` < `*.auto.tfvars` < `-var`/`-var-file`.
- Outputs pour exposer, locals pour factoriser, `terraform console` pour expérimenter.
