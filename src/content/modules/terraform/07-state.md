---
title: "Le state Terraform : backends distants, verrouillage, import et refactoring"
description: "Comprendre le state, le stocker dans un backend distant verrouillé (S3 compatible, GCS, GitLab, HCP Terraform), le manipuler sans casse, importer l'existant et refactorer avec moved et removed."
track: terraform
order: 7
kind: lesson
level: avance
duration: 45
objectives:
  - "Expliquer ce que contient le state et pourquoi il est indispensable"
  - "Configurer un backend distant avec verrouillage et migrer un state local"
  - "Utiliser les commandes state list, show, mv, rm et pull à bon escient"
  - "Importer une ressource existante avec un bloc import et refactorer avec moved et removed"
  - "Protéger les secrets présents dans le state"
prerequisites:
  - terraform/06-lab-for-each
sources:
  - title: "Terraform — le state"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/state/"
    author: "Stéphane Robert"
  - title: "Terraform — Backends"
    url: "https://developer.hashicorp.com/terraform/language/backend"
  - title: "Terraform — Import"
    url: "https://developer.hashicorp.com/terraform/language/import"
  - title: "OpenTofu — State and plan encryption"
    url: "https://opentofu.org/docs/language/state/encryption/"
videos:
  - title: "Terraform state et backend distant (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+terraform+state+backend"
    channel: "Xavki"
    lang: fr
  - title: "Terraform state explained (search)"
    url: "https://www.youtube.com/results?search_query=terraform+remote+state+locking+explained"
    lang: en
quiz:
  - q: "Deux personnes lancent `terraform apply` en même temps sur le même state distant sans verrouillage. Quel risque ?"
    options: ["Aucun, Terraform fusionne", "Écritures concurrentes : le state peut perdre des ressources ou être corrompu, et des ressources être créées en double", "Le second apply est automatiquement annulé", "Le provider refuse"]
    answer: 1
    explain: "Le verrou garantit qu'une seule opération écrit le state à la fois. Sans lui, la dernière écriture gagne et des ressources réelles peuvent devenir orphelines."
  - q: "Tu renommes `docker_container.web` en `docker_container.frontend` dans le code. Comment éviter sa destruction et recréation ?"
    options: ["Ajouter prevent_destroy", "Ajouter un bloc moved { from = docker_container.web  to = docker_container.frontend }", "Supprimer le state", "Lancer terraform refresh"]
    answer: 1
    explain: "moved indique à Terraform que l'objet du state a seulement changé d'adresse. Le plan affiche « has moved to » sans aucune action sur la ressource réelle."
  - q: "Que fait `terraform state rm docker_container.web` ?"
    options: ["Détruit le conteneur", "Retire la ressource du state sans la détruire : Terraform l'oublie", "Déplace la ressource", "Supprime le fichier state"]
    answer: 1
    explain: "state rm (ou un bloc removed avec destroy = false) fait oublier la ressource. Elle continue d'exister et n'est plus gérée. Au prochain plan, si le bloc est toujours dans le code, Terraform voudra la recréer."
  - q: "Quelle affirmation sur les secrets dans le state est vraie ?"
    options: ["sensitive = true les chiffre", "Ils y sont en clair ; il faut chiffrer le backend et en restreindre l'accès, et OpenTofu propose un chiffrement natif du state", "Terraform ne stocke jamais de mot de passe", "Le lock file les protège"]
    answer: 1
    explain: "Le state contient tous les attributs, y compris les mots de passe générés. Chiffrement côté stockage, accès IAM minimal et, avec OpenTofu, le bloc encryption sont les parades."
---

## Le problème : comment Terraform sait-il ce qu'il gère ?

Ton code dit « un conteneur `relay-green` ». Le moteur Docker en contient cinquante. Comment Terraform sait-il lequel est le sien, et que `docker_container.relay["green"]` correspond à l'identifiant `3f1c…` ? Réponse : le **state**, un fichier JSON qui fait le lien entre les **adresses** de ton code et les **identifiants réels** chez le fournisseur.

```text
   code (.tf)                state (JSON)                    réalité (API)
 docker_container.     ──▶  address + id 3f1c…  ──▶   conteneur 3f1c… relay-green
   relay["green"]            + tous les attributs
```

Le state sert à trois choses : **mapper** code et réalité, **mémoriser les dépendances** (pour détruire dans le bon ordre même si le code a disparu) et **accélérer** les plans.

## Le state local et ses limites

Par défaut, il est écrit dans `terraform.tfstate`, à côté du code :

```bash
terraform show -json | jq '.values.root_module.resources[].address'
jq '.serial, .lineage' terraform.tfstate
```

- `serial` s'incrémente à chaque écriture ;
- `lineage` identifie un state de manière unique, pour éviter d'en écraser un autre.

En équipe, un fichier local pose trois problèmes : il n'est pas **partagé**, il n'est pas **verrouillé** et il contient des **secrets** qu'on ne doit pas committer. D'où les backends distants.

## Les backends distants

| Backend | Stockage | Verrouillage |
|---|---|---|
| `s3` | Bucket S3 ou compatible (Scaleway, OVHcloud, MinIO…) | Fichier `.tflock` natif (`use_lockfile`) ; DynamoDB dans les anciennes configs |
| `gcs` | Bucket Google Cloud Storage | Natif |
| `azurerm` | Azure Blob Storage | Bail (*lease*) natif |
| `http` | API HTTP, notamment GitLab | Selon le serveur (GitLab le gère) |
| `cloud` / `remote` | HCP Terraform (ex-Terraform Cloud) | Natif |
| `pg`, `kubernetes`, `consul` | Base, Secret Kubernetes, Consul | Natif |

### Exemple S3

```hcl
terraform {
  backend "s3" {
    bucket       = "acme-tfstate-prod"
    key          = "relay/network/terraform.tfstate"
    region       = "eu-west-3"
    encrypt      = true
    use_lockfile = true # verrou natif S3 (versions récentes de Terraform et OpenTofu)
  }
}
```

Le bucket du state se crée **une fois, à part** (console, script ou petit projet Terraform dédié), avec versioning, chiffrement et blocage de l'accès public. Le versioning est ton assurance : il permet de restaurer un state corrompu.

Pour un stockage S3 compatible hors AWS (Scaleway, OVHcloud, MinIO), on ajoute l'endpoint et on désactive les vérifications propres à AWS :

```hcl
terraform {
  backend "s3" {
    bucket                      = "acme-tfstate"
    key                         = "relay/terraform.tfstate"
    region                      = "fr-par"
    endpoints                   = { s3 = "https://s3.fr-par.scw.cloud" }
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    use_path_style              = true
  }
}
```

### Exemple GitLab (backend http)

GitLab héberge des states gratuitement dans chaque projet, avec verrouillage :

```hcl
terraform {
  backend "http" {}
}
```

```bash
PROJECT_ID=12345678
STATE=relay-dev
terraform init \
  -backend-config="address=https://gitlab.com/api/v4/projects/${PROJECT_ID}/terraform/state/${STATE}" \
  -backend-config="lock_address=https://gitlab.com/api/v4/projects/${PROJECT_ID}/terraform/state/${STATE}/lock" \
  -backend-config="unlock_address=https://gitlab.com/api/v4/projects/${PROJECT_ID}/terraform/state/${STATE}/lock" \
  -backend-config="username=<pseudo>" \
  -backend-config="password=${GITLAB_TOKEN}" \
  -backend-config="lock_method=POST" \
  -backend-config="unlock_method=DELETE"
```

> [!TIP]
> Les blocs `backend` n'acceptent **pas de variables**. On passe les valeurs qui changent (environnement, identifiants) avec `-backend-config`, en ligne ou via un fichier `backend-dev.hcl`.

### Migrer un state local vers un backend

Ajoute le bloc `backend`, puis :

```bash
terraform init -migrate-state
```

Terraform propose de copier le state existant. Vérifie avec `terraform state list` puis un `plan` qui doit être vide. Pour changer de configuration de backend sans copier, c'est `-reconfigure`.

## Le verrouillage

Pendant un `plan` ou un `apply`, Terraform pose un verrou. Une deuxième exécution échoue avec `Error acquiring the state lock` et l'identité du détenteur. Si un job CI a été tué en plein apply, le verrou peut rester :

```bash
terraform force-unlock <LOCK_ID>
```

> [!CAUTION]
> Ne force le déverrouillage qu'après avoir vérifié que **plus personne** n'exécute Terraform sur ce state. Sinon, tu ouvres la porte à deux écritures concurrentes.

## Les commandes state

| Commande | Usage |
|---|---|
| `terraform state list` | Lister les adresses gérées |
| `terraform state show <adresse>` | Voir les attributs d'une ressource |
| `terraform state mv <src> <dst>` | Changer l'adresse (préférer `moved`) |
| `terraform state rm <adresse>` | Oublier une ressource sans la détruire (préférer `removed`) |
| `terraform state pull > backup.tfstate` | Télécharger le state distant (sauvegarde avant opération risquée) |
| `terraform state push` | Écraser le state distant : à éviter sauf restauration |
| `terraform apply -refresh-only` | Aligner le state sur la réalité sans rien modifier |

Toutes existent à l'identique avec `tofu state …`.

## Refactorer sans détruire : moved et removed

Les commandes `state mv` et `state rm` agissent hors revue de code. Les blocs **déclaratifs** passent par une PR et un plan relisible.

```hcl
# Renommage ou passage dans un module
moved {
  from = docker_container.web
  to   = module.frontend.docker_container.this
}

# Passage de count à for_each
moved {
  from = docker_container.relay[0]
  to   = docker_container.relay["blue"]
}

# Arrêter de gérer une ressource sans la détruire (Terraform 1.7+, OpenTofu 1.7+)
removed {
  from = docker_volume.legacy
  lifecycle {
    destroy = false
  }
}
```

Le plan affiche `has moved to` ou `will no longer be managed by Terraform`, sans toucher la ressource. Une fois appliqués partout, ces blocs peuvent rester un moment comme historique, puis être supprimés.

## Importer l'existant : le bloc import

Une ressource a été créée à la main ? Fais-la entrer dans le code :

```hcl
import {
  to = docker_network.legacy
  id = "a1b2c3d4e5f6" # identifiant attendu par le provider (voir sa doc, section Import)
}
```

```bash
terraform plan -generate-config-out=generated.tf
```

Terraform écrit un bloc `resource` correspondant à l'objet réel dans `generated.tf`. Relis-le, nettoie-le (supprime les attributs calculés inutiles), déplace-le dans le bon fichier, puis lance un plan : il doit afficher `1 to import, 0 to add, 0 to change`. L'ancienne commande impérative `terraform import <adresse> <id>` existe toujours, mais elle ne passe pas par la revue.

## Les secrets dans le state

Le state contient **tous** les attributs, y compris mots de passe générés, clés privées et chaînes de connexion, en clair. Les règles :

1. Ne jamais committer un state. Jamais.
2. Backend chiffré au repos (`encrypt = true`, chiffrement du bucket, KMS si possible).
3. Accès au bucket limité à la CI et à quelques administrateurs, et journalisé.
4. Versioning activé pour pouvoir restaurer.
5. Préférer que les secrets soient **générés et stockés** par un gestionnaire (Vault, Secrets Manager) et lus au dernier moment par l'application, plutôt que transiter par Terraform.

OpenTofu propose un **chiffrement natif** du state et du plan, côté client :

```hcl
terraform {
  encryption {
    key_provider "pbkdf2" "main" {
      passphrase = var.state_passphrase
    }
    method "aes_gcm" "main" {
      keys = key_provider.pbkdf2.main
    }
    state {
      method = method.aes_gcm.main
    }
  }
}
```

C'est une différence fonctionnelle réelle avec Terraform. Des fournisseurs de clés KMS (AWS, GCP, OpenBao) sont aussi disponibles. Les versions récentes de Terraform et d'OpenTofu ajoutent par ailleurs des valeurs **éphémères** (*ephemeral*), jamais écrites dans le state.

## Découper ses states

Un state unique pour toute l'entreprise est lent et dangereux : chaque plan touche tout, chaque erreur peut tout casser. Découpe par **domaine** (réseau, données, applicatif) et par **environnement**. Pour lire les sorties d'un autre state, utilise la data source `terraform_remote_state` ou, mieux, publie les valeurs dans un registre neutre (paramètres SSM, DNS, tags) que l'autre projet lit avec une data source.

## À retenir

- Le state relie adresses du code et identifiants réels ; sans lui, Terraform est aveugle.
- En équipe : backend distant, chiffré, versionné et **verrouillé**. Jamais de state dans Git.
- `moved`, `removed` et `import` rendent le refactoring révisable en PR ; les commandes `state` restent l'outil d'urgence.
- `state pull` avant toute opération risquée ; `force-unlock` seulement quand personne ne tourne.
- Le state contient des secrets en clair : protège le stockage, et regarde le chiffrement natif d'OpenTofu.
