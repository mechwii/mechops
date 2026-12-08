---
title: "Lab — Déployer N instances de relay et PostgreSQL avec for_each"
description: "Décrire dans une map le nombre d'instances de relay, les déployer avec for_each sur Docker derrière une base PostgreSQL au mot de passe généré, exposer leurs URL et faire évoluer la flotte sans casse."
track: terraform
order: 6
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Construire l'image relay et la référencer depuis Terraform"
  - "Déployer PostgreSQL avec volume, healthcheck et mot de passe généré par le provider random"
  - "Déployer N conteneurs relay depuis une map avec for_each et valider la map en entrée"
  - "Produire un output de type map contenant l'URL de chaque instance"
  - "Ajouter et retirer une instance en vérifiant que les autres ne sont pas touchées"
prerequisites:
  - terraform/05-expressions
environment:
  name: "Ton poste avec Docker"
  note: "Aucun coût. Environ 500 Mo d'images à télécharger (python, postgres)."
tasks:
  - title: "Construire l'image relay:local depuis workspace/relay"
  - title: "Écrire versions.tf, variables.tf avec une map validée et terraform.tfvars"
  - title: "Déployer réseau, volume et PostgreSQL avec un mot de passe random_password"
  - title: "Déployer les relays avec for_each et exposer la map relay_urls"
  - title: "Vérifier /healthz, /readyz et le partage des notes entre instances"
  - title: "Ajouter canary, retirer blue et constater que green n'est pas modifié"
  - title: "Détruire l'ensemble et committer le code"
quiz:
  - q: "Pourquoi le conteneur relay a-t-il un `depends_on` vers la base alors que d'habitude on l'évite ?"
    options: ["Par habitude", "Parce que l'URL de base utilise l'alias réseau db, une chaîne qui ne référence pas la ressource : la dépendance est invisible pour Terraform", "Parce que for_each l'exige", "Pour rendre la base optionnelle"]
    answer: 1
    explain: "Terraform déduit l'ordre des références entre ressources. Ici, relay joint la base par son alias DNS : aucune référence ne lie les deux blocs, d'où un depends_on explicite et justifié."
  - q: "Tu retires la clé blue de la map. Que montre le plan ?"
    options: ["Toutes les instances recréées", "Seulement la destruction de docker_container.relay[\"blue\"]", "Une erreur d'index", "La destruction de la base"]
    answer: 1
    explain: "for_each adresse chaque instance par sa clé : retirer une clé ne détruit que l'instance correspondante. Avec count, les instances suivantes auraient été décalées."
  - q: "Où se trouve le mot de passe généré par `random_password` ?"
    options: ["Nulle part, il est éphémère", "Dans le state, en clair, même s'il est masqué à l'affichage", "Uniquement dans le conteneur", "Dans le lock file"]
    answer: 1
    explain: "random_password est une ressource : son résultat est stocké dans le state pour rester stable entre les exécutions. Le state doit donc être protégé."
sources:
  - title: "Terraform — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/parcours/"
    author: "Stéphane Robert"
  - title: "Terraform — The for_each meta-argument"
    url: "https://developer.hashicorp.com/terraform/language/meta-arguments/for_each"
  - title: "Provider kreuzwerker/docker — docker_container"
    url: "https://registry.terraform.io/providers/kreuzwerker/docker/latest/docs/resources/container"
  - title: "Provider hashicorp/random — random_password"
    url: "https://registry.terraform.io/providers/hashicorp/random/latest/docs/resources/password"
videos:
  - title: "Terraform for_each en pratique (recherche)"
    url: "https://www.youtube.com/results?search_query=terraform+for_each+tutoriel+fran%C3%A7ais"
    lang: fr
  - title: "Terraform for_each tutorial (search)"
    url: "https://www.youtube.com/results?search_query=terraform+for_each+map+tutorial"
    lang: en
---

## Contexte

`relay` doit tourner en plusieurs exemplaires (par exemple une version stable et une version en test) partageant une même base PostgreSQL. La composition de la flotte doit tenir **dans une seule variable** : ajouter une instance, c'est ajouter une ligne.

```text
                 réseau docker « relay-net »
  ┌──────────────┐   ┌──────────────┐
  │ relay-blue   │   │ relay-green  │   … une instance par clé de la map
  │ :8081 → 8080 │   │ :8082 → 8080 │
  └──────┬───────┘   └──────┬───────┘
         └────────┬─────────┘
           ┌──────▼──────┐
           │ postgres    │  alias « db », volume relay-pgdata
           └─────────────┘
```

> [!NOTE]
> Toutes les commandes `terraform` fonctionnent avec `tofu`.

## Étape 1 — Construire l'image relay

```bash
mkdir -p ~/code && cd ~/code
git clone https://github.com/mechwii/mechops.git 2>/dev/null || git -C mechops pull
docker build -t relay:local mechops/workspace/relay
docker run --rm -d -p 18080:8080 --name relay-smoke relay:local
sleep 2 && curl -s http://localhost:18080/ && docker rm -f relay-smoke
```

Tu dois voir un JSON avec `service`, `version` et `hostname`. Si tu as déjà publié ton image (piste Docker), tu peux utiliser `ghcr.io/<pseudo>/relay:<tag>` à la place.

## Étape 2 — Projet et variables

```bash
mkdir -p ~/code/devops-journey/terraform/06-for-each && cd $_
printf '.terraform/\n*.tfstate\n*.tfstate.*\ntfplan\n' > .gitignore
```

`versions.tf` :

```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 3.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "docker" {}
```

`variables.tf` :

```hcl
variable "relay_image" {
  description = "Image de relay à déployer"
  type        = string
  default     = "relay:local"
}

variable "relays" {
  description = "Instances de relay : clé = nom, valeur = port hôte, version affichée, niveau de log"
  type = map(object({
    port      = number
    version   = string
    log_level = optional(string, "INFO")
  }))

  validation {
    condition     = length(distinct([for r in values(var.relays) : r.port])) == length(var.relays)
    error_message = "Chaque instance doit avoir un port hôte unique."
  }

  validation {
    condition     = alltrue([for k in keys(var.relays) : can(regex("^[a-z][a-z0-9-]{1,20}$", k))])
    error_message = "Les noms d'instances : minuscules, chiffres et tirets, 2 à 21 caractères."
  }
}
```

`terraform.tfvars` (pas de secret dedans, il peut être committé) :

```hcl
relays = {
  blue  = { port = 8081, version = "1.0.0" }
  green = { port = 8082, version = "1.1.0", log_level = "DEBUG" }
}
```

## Étape 3 — Réseau, volume et PostgreSQL

`database.tf` :

```hcl
resource "random_password" "db" {
  length  = 24
  special = false # évite d'avoir à encoder le mot de passe dans l'URL
}

resource "docker_network" "relay" {
  name = "relay-net"
}

resource "docker_volume" "pgdata" {
  name = "relay-pgdata"
}

resource "docker_image" "postgres" {
  name         = "postgres:16-alpine"
  keep_locally = true
}

resource "docker_container" "db" {
  name  = "relay-db"
  image = docker_image.postgres.image_id

  env = [
    "POSTGRES_USER=relay",
    "POSTGRES_DB=relay",
    "POSTGRES_PASSWORD=${random_password.db.result}",
  ]

  networks_advanced {
    name    = docker_network.relay.name
    aliases = ["db"]
  }

  volumes {
    volume_name    = docker_volume.pgdata.name
    container_path = "/var/lib/postgresql/data"
  }

  healthcheck {
    test     = ["CMD-SHELL", "pg_isready -U relay -d relay"]
    interval = "5s"
    timeout  = "3s"
    retries  = 10
  }

  wait         = true # attend l'état healthy avant de rendre la main
  wait_timeout = 90
}
```

Remarque : PostgreSQL n'expose **aucun port** sur l'hôte. Seuls les conteneurs du réseau `relay-net` le joignent.

## Étape 4 — Les relays avec for_each

`relay.tf` :

```hcl
resource "docker_image" "relay" {
  name         = var.relay_image
  keep_locally = true
}

locals {
  database_url = "postgresql://relay:${random_password.db.result}@db:5432/relay"
}

resource "docker_container" "relay" {
  for_each = var.relays

  name  = "relay-${each.key}"
  image = docker_image.relay.image_id

  env = [
    "PORT=8080",
    "APP_VERSION=${each.value.version}",
    "LOG_LEVEL=${each.value.log_level}",
    "DATABASE_URL=${local.database_url}",
  ]

  ports {
    internal = 8080
    external = each.value.port
  }

  networks_advanced {
    name = docker_network.relay.name
  }

  labels {
    label = "mechops.instance"
    value = each.key
  }

  restart = "unless-stopped"

  # Dépendance invisible : relay joint la base par l'alias DNS « db »
  depends_on = [docker_container.db]
}
```

`outputs.tf` :

```hcl
output "relay_urls" {
  description = "URL de chaque instance de relay"
  value       = { for name, c in docker_container.relay : name => "http://localhost:${c.ports[0].external}" }
}

output "database_url" {
  value     = local.database_url
  sensitive = true
}
```

## Étape 5 — Déployer

```bash
terraform init
terraform fmt && terraform validate
terraform plan -out=tfplan      # attendu : 7 to add
terraform apply tfplan
terraform output relay_urls
```

Le plan affiche le mot de passe sous la forme `(sensitive value)`. Pour le voir quand même (en local, jamais en CI) : `terraform output -raw database_url`.

## Étape 6 — Faire évoluer la flotte

Modifie `terraform.tfvars` : supprime `blue`, ajoute `canary`.

```hcl
relays = {
  green  = { port = 8082, version = "1.1.0", log_level = "DEBUG" }
  canary = { port = 8083, version = "2.0.0-rc1" }
}
```

```bash
terraform plan -out=tfplan
```

Le plan doit annoncer exactement `1 to add, 0 to change, 1 to destroy` : création de `docker_container.relay["canary"]`, destruction de `docker_container.relay["blue"]`. **`green` n'apparaît pas.** Applique :

```bash
terraform apply tfplan
```

Teste enfin la validation en mettant deux instances sur le même port : le plan doit échouer avec ton message d'erreur.

## Vérification

```bash
# toutes les instances répondent
for url in $(terraform output -json relay_urls | jq -r '.[]'); do
  echo "$url -> $(curl -fsS "$url/healthz") / $(curl -fsS -o /dev/null -w '%{http_code}' "$url/readyz")"
done

# une note écrite via green est lue via canary : la base est partagée
curl -fsS -X POST -H 'Content-Type: application/json' -d '{"text":"écrite via green"}' http://localhost:8082/api/notes
curl -fsS http://localhost:8083/api/notes | jq .

# aucun changement en attente
terraform plan -detailed-exitcode >/dev/null; echo "exit=$?"   # 0
```

`/readyz` doit répondre 200 (base joignable) et la note doit apparaître sur les deux instances.

Nettoyage, puis commit :

```bash
terraform destroy
docker volume ls --filter name=relay-pgdata   # vide
git -C ~/code/devops-journey add terraform/06-for-each
git -C ~/code/devops-journey commit -m "terraform: relay fleet with for_each and postgres"
git -C ~/code/devops-journey push
```

<details>
<summary>Solution : pourquoi pas count ?</summary>

Avec `count = length(local.names)` et `names = ["blue", "green"]`, retirer `blue` fait glisser `green` de l'index 1 à l'index 0. Terraform verrait `relay[0]` changer de nom et de port (donc remplacement) et `relay[1]` disparaître. Résultat : une coupure de `green` alors que tu ne voulais toucher qu'à `blue`. `for_each` indexe par la clé `"green"`, qui ne bouge pas.

</details>

<details>
<summary>Dépannage</summary>

- **`/readyz` renvoie 503** : relay ne joint pas la base. Vérifie `docker logs relay-green` (logs JSON) et `docker exec relay-db pg_isready -U relay`. Les deux conteneurs doivent être sur `relay-net`.
- **`container exited` ou `wait` en timeout** sur la base : un ancien volume `relay-pgdata` contient un autre mot de passe. Détruis tout, supprime le volume (`docker volume rm relay-pgdata`) et réapplique.
- **`Unable to find image 'relay:local'`** : l'étape 1 n'a pas été faite sur ce moteur Docker (attention si tu changes de contexte Docker).
- **`Invalid for_each argument`** : tu as passé une liste. `for_each` attend une map ou un set (`toset()`).

</details>

## Pour aller plus loin

- Ajoute une instance Redis optionnelle (`count = var.enable_redis ? 1 : 0`) et passe `REDIS_URL` aux relays seulement si elle existe.
- Ajoute `lifecycle { prevent_destroy = true }` sur le volume et observe l'erreur au `destroy`. Retire-le ensuite pour nettoyer.
- Mets un nginx devant les relays avec une configuration générée par `templatefile` qui boucle sur `var.relays`.
