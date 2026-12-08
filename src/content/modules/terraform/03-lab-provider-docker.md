---
title: "Lab — Premier projet Terraform avec le provider Docker"
description: "Créer en local, sans compte cloud, une image, un réseau et un conteneur nginx avec Terraform ou OpenTofu, modifier la configuration, lire le plan, puis tout détruire proprement."
track: terraform
order: 3
kind: lab
level: fondamental
duration: 60
objectives:
  - "Initialiser un projet Terraform avec le provider kreuzwerker/docker"
  - "Créer une image, un réseau et un conteneur nginx accessibles sur localhost"
  - "Modifier la configuration et interpréter un plan de modification et de remplacement"
  - "Constater l'idempotence et le drift, puis détruire toutes les ressources"
prerequisites:
  - terraform/02-terraform-workflow
environment:
  name: "Ton poste avec Docker (Docker Desktop, Docker Engine, Colima ou OrbStack)"
  note: "Aucun coût, aucun compte cloud. Fonctionne aussi dans GitHub Codespaces, qui fournit Docker."
tasks:
  - title: "Vérifier Docker et Terraform (ou OpenTofu)"
    detail: "docker info et terraform version (ou tofu version) répondent sans erreur."
  - title: "Écrire versions.tf et main.tf puis lancer init"
  - title: "Appliquer le plan et ouvrir http://localhost:8080"
  - title: "Relancer un plan et constater « No changes »"
  - title: "Modifier la page et le port, lire le plan de remplacement, appliquer"
  - title: "Provoquer un drift avec docker rm et le corriger avec Terraform"
  - title: "Détruire avec destroy et vérifier qu'il ne reste rien"
quiz:
  - q: "Pourquoi référencer `docker_image.nginx.image_id` plutôt que d'écrire `nginx:1.27-alpine` en dur dans le conteneur ?"
    options: ["C'est obligatoire syntaxiquement", "Cela crée une dépendance implicite et le conteneur est recréé si l'image change", "Cela accélère le téléchargement", "Cela évite d'utiliser un réseau"]
    answer: 1
    explain: "Une référence entre ressources construit le graphe : Terraform crée l'image avant le conteneur et sait qu'un nouvel identifiant d'image impose de recréer le conteneur."
  - q: "Tu supprimes le conteneur avec `docker rm -f`. Que propose le plan suivant ?"
    options: ["Rien, le state dit qu'il existe", "Une erreur bloquante", "De recréer le conteneur, car le rafraîchissement constate qu'il a disparu", "De supprimer le réseau"]
    answer: 2
    explain: "Le plan rafraîchit l'état réel. La ressource absente est retirée du state et Terraform propose de la recréer : c'est la correction du drift."
  - q: "Changer le port externe d'un `docker_container` produit…"
    options: ["Une modification en place", "Un remplacement (-/+), car Docker ne permet pas de changer les ports d'un conteneur existant", "Aucun changement", "La destruction du réseau"]
    answer: 1
    explain: "Les ports d'un conteneur sont fixés à sa création. Le provider marque l'attribut « forces replacement » : le conteneur est détruit puis recréé."
sources:
  - title: "Terraform — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/parcours/"
    author: "Stéphane Robert"
  - title: "Provider kreuzwerker/docker (registre)"
    url: "https://registry.terraform.io/providers/kreuzwerker/docker/latest/docs"
  - title: "Terraform — Get started with Docker"
    url: "https://developer.hashicorp.com/terraform/tutorials/docker-get-started"
videos:
  - title: "Terraform et Docker en local (recherche)"
    url: "https://www.youtube.com/results?search_query=terraform+provider+docker+tutoriel"
    lang: fr
  - title: "Terraform Docker provider tutorial (search)"
    url: "https://www.youtube.com/results?search_query=terraform+docker+provider+tutorial"
    lang: en
---

## Contexte

Avant de provisionner du cloud, tu vas apprendre le workflow sur **ton propre Docker**. Le provider `kreuzwerker/docker` parle à l'API Docker exactement comme le provider AWS parle à l'API AWS : même langage, même cycle `init → plan → apply → destroy`, même state. Sauf qu'ici, une erreur ne coûte rien.

Objectif : un nginx qui sert une page personnalisée sur `http://localhost:8080`, branché sur un réseau dédié, entièrement géré en code.

> [!NOTE]
> Partout où tu lis `terraform`, tu peux taper `tofu` : les fichiers sont identiques.

## Étape 1 — Vérifier l'outillage

```bash
docker info --format '{{.ServerVersion}}'
terraform version      # ou : tofu version
mkdir -p ~/code/devops-journey/terraform/03-docker && cd $_
git -C ~/code/devops-journey status >/dev/null && echo "dépôt OK"
```

Si `docker info` échoue, démarre Docker Desktop (ou `colima start`). Si tu utilises Colima ou Podman, exporte la socket pour que le provider la trouve :

```bash
# Colima
export DOCKER_HOST="unix://$HOME/.colima/default/docker.sock"
```

## Étape 2 — Déclarer le provider

Crée `versions.tf` :

```hcl
terraform {
  required_version = ">= 1.6"

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 3.0"
    }
  }
}

provider "docker" {
  # Sans argument, le provider utilise DOCKER_HOST ou la socket par défaut.
}
```

Puis le `.gitignore` :

```bash
cat > .gitignore <<'EOF'
.terraform/
*.tfstate
*.tfstate.*
tfplan
EOF
```

## Étape 3 — Décrire l'image, le réseau et le conteneur

Crée `main.tf` :

```hcl
resource "docker_image" "nginx" {
  name         = "nginx:1.27-alpine"
  keep_locally = true # ne supprime pas l'image locale au destroy
}

resource "docker_network" "web" {
  name = "mechops-web"
}

resource "docker_container" "web" {
  name  = "mechops-nginx"
  image = docker_image.nginx.image_id

  ports {
    internal = 80
    external = 8080
  }

  networks_advanced {
    name = docker_network.web.name
  }

  upload {
    file    = "/usr/share/nginx/html/index.html"
    content = "<h1>Bonjour depuis Terraform</h1>\n"
  }

  restart = "unless-stopped"
}
```

Et `outputs.tf` :

```hcl
output "url" {
  value = "http://localhost:${docker_container.web.ports[0].external}"
}

output "container_id" {
  value = docker_container.web.id
}
```

> [!TIP]
> Le tag `1.27-alpine` est un exemple. N'utilise jamais `latest` en IaC : le résultat changerait sans que ton code change.

## Étape 4 — init, plan, apply

```bash
terraform init
terraform fmt
terraform validate
terraform plan -out=tfplan
```

Lis le plan : tu dois voir `Plan: 3 to add, 0 to change, 0 to destroy.` et trois blocs `+`. Puis :

```bash
terraform apply tfplan
terraform output url
curl -s http://localhost:8080
```

Le `curl` doit renvoyer `<h1>Bonjour depuis Terraform</h1>`. Regarde aussi ce que Terraform a mémorisé :

```bash
terraform state list
terraform state show docker_container.web | head -30
ls -l terraform.tfstate
```

## Étape 5 — Idempotence

```bash
terraform plan
```

Résultat attendu : `No changes. Your infrastructure matches the configuration.` Le code et la réalité sont alignés, donc rien à faire.

## Étape 6 — Modifier et relire le plan

Change le contenu de la page et le port externe dans `main.tf` :

```hcl
  ports {
    internal = 80
    external = 8081
  }

  upload {
    file    = "/usr/share/nginx/html/index.html"
    content = "<h1>Version 2, gérée en code</h1>\n"
  }
```

Ajoute aussi un label sur le réseau :

```hcl
resource "docker_network" "web" {
  name = "mechops-web"

  labels {
    label = "managed-by"
    value = "terraform"
  }
}
```

```bash
terraform plan -out=tfplan
```

Observe : le conteneur est marqué `-/+ must be replaced` avec `# forces replacement` sur les attributs modifiés. Le réseau aussi, car les labels d'un réseau Docker ne sont pas modifiables après création. Applique :

```bash
terraform apply tfplan
curl -s http://localhost:8081
```

> [!IMPORTANT]
> Prends l'habitude de te demander, devant chaque `-/+` : « si c'était une base de données, perdrais-je des données ? ». Ici, nginx est sans état, donc le remplacement est sans danger.

## Étape 7 — Provoquer et corriger un drift

Simule un collègue qui supprime le conteneur à la main :

```bash
docker rm -f mechops-nginx
terraform plan
```

Le plan détecte l'absence et propose de recréer le conteneur (`+ create`). Corrige :

```bash
terraform apply -auto-approve
curl -s http://localhost:8081
```

## Étape 8 — Détruire

```bash
terraform plan -destroy
terraform destroy
docker ps -a --filter name=mechops-nginx
docker network ls --filter name=mechops-web
terraform state list
```

Les deux commandes `docker` ne doivent plus rien afficher et `state list` doit être vide. Committe ton code (pas le state) :

```bash
git -C ~/code/devops-journey add terraform/03-docker
git -C ~/code/devops-journey commit -m "terraform: first docker provider project"
git -C ~/code/devops-journey push
```

## Vérification

Avant le destroy final, ces commandes prouvent la réussite :

```bash
terraform plan -detailed-exitcode; echo "exit=$?"   # exit=0 : aucun changement
curl -fsS http://localhost:8081 | grep -q "Version 2" && echo "page OK"
docker inspect mechops-nginx --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}'   # mechops-web
```

`-detailed-exitcode` renvoie 0 si rien ne change, 2 s'il y a des changements, 1 en cas d'erreur. C'est l'option utilisée en CI pour détecter le drift.

<details>
<summary>Solution : main.tf final</summary>

```hcl
resource "docker_image" "nginx" {
  name         = "nginx:1.27-alpine"
  keep_locally = true
}

resource "docker_network" "web" {
  name = "mechops-web"

  labels {
    label = "managed-by"
    value = "terraform"
  }
}

resource "docker_container" "web" {
  name  = "mechops-nginx"
  image = docker_image.nginx.image_id

  ports {
    internal = 80
    external = 8081
  }

  networks_advanced {
    name = docker_network.web.name
  }

  upload {
    file    = "/usr/share/nginx/html/index.html"
    content = "<h1>Version 2, gérée en code</h1>\n"
  }

  restart = "unless-stopped"
}
```

</details>

<details>
<summary>Dépannage</summary>

- **`Error pinging Docker server` / `Cannot connect to the Docker daemon`** : Docker n'est pas démarré, ou la socket n'est pas au chemin par défaut. Exporte `DOCKER_HOST` (voir étape 1) ou indique `host = "unix:///chemin/docker.sock"` dans le bloc `provider`.
- **`port is already allocated`** : un autre processus occupe le port. Choisis un autre `external` ou trouve le coupable avec `lsof -i :8080`.
- **`Failed to query available provider packages`** : pas d'accès Internet ou proxy. Vérifie `curl -I https://registry.terraform.io` (ou `registry.opentofu.org` pour OpenTofu).
- **Plan qui veut toujours recréer le conteneur** : un attribut calculé diffère à chaque fois (par exemple une image en `latest` qui bouge). Épingle les tags.

</details>

## Pour aller plus loin

- Ajoute un `docker_volume` monté dans le conteneur et constate qu'il survit au remplacement du conteneur.
- Remplace le bloc `upload` par une variable `page_content` (sujet de la leçon suivante).
- Teste `terraform graph | dot -Tpng > graph.png` (Graphviz requis) pour visualiser les dépendances.
- Refais tout le lab avec `tofu` et compare le lock file généré.
