---
title: "Lab — Écrire et versionner le module relay_stack"
description: "Extraire la stack relay et PostgreSQL dans un module réutilisable hébergé dans son propre dépôt Git, le publier avec des tags sémantiques, puis le consommer depuis un module racine pour deux environnements."
track: terraform
order: 9
kind: lab
level: avance
duration: 120
objectives:
  - "Écrire un module avec un contrat clair : variables validées, outputs utiles, required_providers sans bloc provider"
  - "Héberger le module dans un dépôt Git dédié et le publier avec un tag v1.0.0"
  - "Consommer le module deux fois depuis un module racine via une source Git épinglée"
  - "Publier une version mineure compatible et monter de version côté appelant sans changement d'infrastructure"
prerequisites:
  - terraform/08-modules
  - terraform/06-lab-for-each
environment:
  name: "Ton poste avec Docker + un compte GitHub"
  note: "Aucun coût. Le dépôt du module doit être public (ou accessible en SSH) pour que terraform init puisse le cloner."
tasks:
  - title: "Créer le dépôt terraform-docker-relay-stack sur GitHub"
  - title: "Écrire versions.tf, variables.tf, main.tf et outputs.tf du module"
  - title: "Ajouter un exemple examples/basic et le tester en local"
  - title: "Publier le tag v1.0.0"
  - title: "Consommer le module pour dev et staging depuis devops-journey"
  - title: "Publier v1.1.0 (variable extra_env avec défaut) et monter la version côté racine"
  - title: "Vérifier, détruire et committer"
quiz:
  - q: "Pourquoi le module ne contient-il pas de bloc `provider \"docker\" {}` ?"
    options: ["Par oubli", "La configuration des providers appartient au module racine ; un module enfant qui en configure un ne peut plus être utilisé avec for_each et se supprime mal", "Docker n'a pas besoin de provider", "Pour accélérer init"]
    answer: 1
    explain: "Un module réutilisable déclare required_providers et hérite de la configuration de la racine. C'est ce qui permet de l'appeler plusieurs fois ou avec un autre hôte Docker."
  - q: "Ajouter la variable `extra_env` avec `default = {}` justifie quelle version ?"
    options: ["2.0.0", "1.1.0", "1.0.1", "Aucune"]
    answer: 1
    explain: "C'est un ajout compatible : les appelants existants n'ont rien à changer. Version mineure."
  - q: "Après avoir changé `?ref=v1.0.0` en `?ref=v1.1.0`, quelle commande est obligatoire avant le plan ?"
    options: ["terraform fmt", "terraform init (ou init -upgrade) pour télécharger la nouvelle version du module", "terraform state pull", "Aucune"]
    answer: 1
    explain: "Les modules sont copiés dans .terraform/modules au moment de init. Sans un nouvel init, Terraform signale que le module n'est pas installé dans la bonne version."
sources:
  - title: "Terraform — les modules"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/modules/"
    author: "Stéphane Robert"
  - title: "Terraform — Creating modules"
    url: "https://developer.hashicorp.com/terraform/language/modules/develop"
  - title: "Terraform — Module sources (Git)"
    url: "https://developer.hashicorp.com/terraform/language/modules/sources#generic-git-repository"
  - title: "OpenTofu — Modules"
    url: "https://opentofu.org/docs/language/modules/"
videos:
  - title: "Créer un module Terraform (recherche)"
    url: "https://www.youtube.com/results?search_query=cr%C3%A9er+module+terraform+tutoriel"
    lang: fr
  - title: "Build reusable Terraform modules (search)"
    url: "https://www.youtube.com/results?search_query=build+reusable+terraform+modules+git+versioning"
    lang: en
---

## Contexte

Le code du lab précédent fonctionne, mais il est enfermé dans un seul dossier. Tu vas l'extraire dans un **module** `relay_stack` : réseau dédié, PostgreSQL optionnel avec volume et mot de passe généré, N instances de relay. Le module vit dans **son propre dépôt**, versionné par tags. Ton dépôt `devops-journey` le consomme pour deux environnements.

```text
github.com/<pseudo>/terraform-docker-relay-stack   (le module, tags v1.0.0, v1.1.0)
                        ▲ ?ref=v1.1.0
github.com/<pseudo>/devops-journey/terraform/09-module   (module racine)
        module "dev"      ─▶ dev-net, dev-db, dev-relay-0          :8100
        module "staging"  ─▶ staging-net, staging-db, staging-relay-0..1 :8200-8201
```

Prérequis : l'image `relay:local` construite au lab précédent (`docker image ls relay`).

## Étape 1 — Le dépôt du module

Crée sur GitHub un dépôt **public** vide `terraform-docker-relay-stack`, puis :

```bash
cd ~/code
git clone git@github.com:<pseudo>/terraform-docker-relay-stack.git
cd terraform-docker-relay-stack
printf '.terraform/\n*.tfstate\n*.tfstate.*\n.terraform.lock.hcl\n' > .gitignore
```

> [!NOTE]
> On ignore `.terraform.lock.hcl` **dans un module** : ce sont les modules racines qui verrouillent les versions de providers.

## Étape 2 — Le code du module

`versions.tf` : contraintes larges, aucun bloc `provider`.

```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = ">= 3.0"
    }
    random = {
      source  = "hashicorp/random"
      version = ">= 3.5"
    }
  }
}
```

`variables.tf` :

```hcl
variable "name" {
  description = "Préfixe de toutes les ressources (ex. dev, staging)"
  type        = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,15}$", var.name))
    error_message = "name : minuscules, chiffres, tirets, 2 à 16 caractères."
  }
}

variable "image" {
  description = "Image de relay"
  type        = string
  default     = "relay:local"
}

variable "replicas" {
  description = "Nombre d'instances de relay"
  type        = number
  default     = 1
  validation {
    condition     = var.replicas >= 1 && var.replicas <= 5
    error_message = "replicas doit être compris entre 1 et 5."
  }
}

variable "base_port" {
  description = "Port hôte de la première instance ; les suivantes prennent base_port + index"
  type        = number
}

variable "app_version" {
  description = "Valeur de APP_VERSION"
  type        = string
  default     = "1.0.0"
}

variable "log_level" {
  description = "Niveau de log de relay"
  type        = string
  default     = "INFO"
  validation {
    condition     = contains(["DEBUG", "INFO", "WARNING", "ERROR"], var.log_level)
    error_message = "log_level : DEBUG, INFO, WARNING ou ERROR."
  }
}

variable "enable_database" {
  description = "Déployer PostgreSQL ; sinon relay stocke les notes en mémoire"
  type        = bool
  default     = true
}
```

`main.tf` :

```hcl
locals {
  db_host      = "${var.name}-db"
  database_url = var.enable_database ? "postgresql://relay:${random_password.db[0].result}@${local.db_host}:5432/relay" : null
  base_env = [
    "PORT=8080",
    "APP_VERSION=${var.app_version}",
    "LOG_LEVEL=${var.log_level}",
  ]
}

resource "docker_network" "this" {
  name = "${var.name}-net"
}

# --- Base de données (optionnelle) ---------------------------------------

resource "random_password" "db" {
  count   = var.enable_database ? 1 : 0
  length  = 24
  special = false
}

resource "docker_image" "postgres" {
  count        = var.enable_database ? 1 : 0
  name         = "postgres:16-alpine"
  keep_locally = true
}

resource "docker_volume" "pgdata" {
  count = var.enable_database ? 1 : 0
  name  = "${var.name}-pgdata"
}

resource "docker_container" "db" {
  count = var.enable_database ? 1 : 0
  name  = local.db_host
  image = docker_image.postgres[0].image_id

  env = [
    "POSTGRES_USER=relay",
    "POSTGRES_DB=relay",
    "POSTGRES_PASSWORD=${random_password.db[0].result}",
  ]

  networks_advanced {
    name = docker_network.this.name
  }

  volumes {
    volume_name    = docker_volume.pgdata[0].name
    container_path = "/var/lib/postgresql/data"
  }

  healthcheck {
    test     = ["CMD-SHELL", "pg_isready -U relay -d relay"]
    interval = "5s"
    timeout  = "3s"
    retries  = 10
  }

  wait         = true
  wait_timeout = 90
}

# --- relay ---------------------------------------------------------------

resource "docker_image" "relay" {
  name         = var.image
  keep_locally = true
}

resource "docker_container" "relay" {
  count = var.replicas
  name  = "${var.name}-relay-${count.index}"
  image = docker_image.relay.image_id

  env = concat(
    local.base_env,
    var.enable_database ? ["DATABASE_URL=${local.database_url}"] : [],
  )

  ports {
    internal = 8080
    external = var.base_port + count.index
  }

  networks_advanced {
    name = docker_network.this.name
  }

  restart    = "unless-stopped"
  depends_on = [docker_container.db]
}
```

Ici `count` convient : les replicas sont **identiques et interchangeables**, retirer la dernière ne pose aucun problème d'identité.

`outputs.tf` :

```hcl
output "urls" {
  description = "URL de chaque instance de relay"
  value       = [for c in docker_container.relay : "http://localhost:${c.ports[0].external}"]
}

output "network_name" {
  description = "Nom du réseau Docker de la stack"
  value       = docker_network.this.name
}

output "database_url" {
  description = "Chaîne de connexion PostgreSQL (null si base désactivée)"
  value       = local.database_url
  sensitive   = true
}
```

## Étape 3 — Un exemple qui fonctionne

`examples/basic/main.tf` : c'est un module racine, il configure donc le provider.

```hcl
terraform {
  required_providers {
    docker = { source = "kreuzwerker/docker", version = "~> 3.0" }
  }
}

provider "docker" {}

module "relay" {
  source          = "../.."
  name            = "example"
  base_port       = 8900
  enable_database = false
}

output "urls" {
  value = module.relay.urls
}
```

```bash
terraform fmt -recursive
cd examples/basic
terraform init && terraform apply -auto-approve
curl -fsS "$(terraform output -json urls | jq -r '.[0]')/healthz"
terraform destroy -auto-approve
cd ../..
```

Ajoute un `README.md` minimal (but, exemple d'appel, tableau des entrées et sorties ; `terraform-docs` peut le générer si tu l'as installé).

## Étape 4 — Publier v1.0.0

```bash
git add .
git commit -m "feat: relay_stack module (network, optional postgres, relay replicas)"
git push -u origin main
git tag -a v1.0.0 -m "v1.0.0"
git push origin v1.0.0
git ls-remote --tags origin
```

## Étape 5 — Consommer le module

```bash
mkdir -p ~/code/devops-journey/terraform/09-module && cd $_
printf '.terraform/\n*.tfstate\n*.tfstate.*\ntfplan\n' > .gitignore
```

`main.tf` :

```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    docker = { source = "kreuzwerker/docker", version = "~> 3.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

provider "docker" {}

module "dev" {
  source    = "git::https://github.com/<pseudo>/terraform-docker-relay-stack.git?ref=v1.0.0"
  name      = "dev"
  base_port = 8100
  log_level = "DEBUG"
}

module "staging" {
  source      = "git::https://github.com/<pseudo>/terraform-docker-relay-stack.git?ref=v1.0.0"
  name        = "staging"
  base_port   = 8200
  replicas    = 2
  app_version = "1.1.0"
}

output "urls" {
  value = {
    dev     = module.dev.urls
    staging = module.staging.urls
  }
}
```

```bash
terraform init          # clone le module dans .terraform/modules/
ls .terraform/modules/
terraform plan -out=tfplan
terraform apply tfplan
terraform output urls
```

## Étape 6 — Publier une version mineure

Dans le dépôt du module, ajoute une entrée **compatible** :

```hcl
# variables.tf
variable "extra_env" {
  description = "Variables d'environnement supplémentaires pour relay"
  type        = map(string)
  default     = {}
}
```

```hcl
# main.tf, dans docker_container.relay
  env = concat(
    local.base_env,
    var.enable_database ? ["DATABASE_URL=${local.database_url}"] : [],
    [for k, v in var.extra_env : "${k}=${v}"],
  )
```

```bash
cd ~/code/terraform-docker-relay-stack
terraform fmt -recursive
git commit -am "feat: add optional extra_env"
git push
git tag -a v1.1.0 -m "v1.1.0" && git push origin v1.1.0
```

Côté racine, remplace `?ref=v1.0.0` par `?ref=v1.1.0` dans **les deux** appels, puis :

```bash
cd ~/code/devops-journey/terraform/09-module
terraform init -upgrade
terraform plan      # attendu : No changes. Le défaut {} ne change rien.
```

Utilise maintenant la nouvelle entrée pour `staging` uniquement (`extra_env = { FEATURE_FLAG = "on" }`), lance un plan : seuls les conteneurs de `staging` sont remplacés.

## Vérification

```bash
terraform plan -detailed-exitcode >/dev/null; echo "exit=$?"     # 0 après le dernier apply
for u in $(terraform output -json urls | jq -r '.[][]'); do curl -fsS "$u/readyz" -o /dev/null -w "$u %{http_code}\n"; done
docker network ls --filter name=-net --format '{{.Name}}'           # dev-net, staging-net
docker inspect staging-relay-0 --format '{{range .Config.Env}}{{println .}}{{end}}' | grep FEATURE_FLAG
grep -o 'ref=v[0-9.]*' main.tf | sort -u                            # ref=v1.1.0
```

Puis nettoie et committe :

```bash
terraform destroy
git -C ~/code/devops-journey add terraform/09-module
git -C ~/code/devops-journey commit -m "terraform: consume relay_stack module v1.1.0"
git -C ~/code/devops-journey push
```

<details>
<summary>Solution : contrôle des points clés</summary>

- Le module n'a **pas** de bloc `provider`, pas de lock file committé, des contraintes `>=`.
- La racine a un bloc `provider "docker" {}`, des contraintes `~>` et committe `.terraform.lock.hcl`.
- `v1.0.0` → `v1.1.0` : plan vide tant que `extra_env` n'est pas utilisé.
- Les deux environnements ont des noms de ressources préfixés (`dev-`, `staging-`), donc aucun conflit.

</details>

<details>
<summary>Dépannage</summary>

- **`Module not installed` ou `Module version requirements have changed`** : relance `terraform init -upgrade` après tout changement de `source`.
- **`could not read Username for 'https://github.com'`** : le dépôt du module est privé. Rends-le public ou passe en `git::ssh://git@github.com/<pseudo>/terraform-docker-relay-stack.git?ref=v1.1.0`.
- **`Conflict. The container name "/dev-db" is already in use`** : un reste d'un essai précédent. `docker rm -f dev-db` puis réapplique, ou importe-le.
- **Le tag n'est pas trouvé** : tu as créé le tag sans le pousser. `git push origin v1.1.0`.

</details>

## Pour aller plus loin

- Ajoute `tests/basic.tftest.hcl` au module (leçon suivante sur la qualité) et une CI qui le lance à chaque PR.
- Remplace `count` par une variable `instances = map(object)` et publie une **v2.0.0** avec les blocs `moved` qui évitent la recréation.
- Publie le module dans le registre public Terraform (le dépôt doit suivre la convention `terraform-<provider>-<nom>` et avoir des tags `vX.Y.Z`).
