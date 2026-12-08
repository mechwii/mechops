---
title: "Le workflow Terraform : installer, init, plan, apply, destroy"
description: "Installer Terraform et OpenTofu avec tenv, comprendre les providers et le lock file, et maîtriser le cycle init, plan, apply, destroy en sachant lire un plan ligne à ligne."
track: terraform
order: 2
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Installer et épingler une version de Terraform et d'OpenTofu avec tenv"
  - "Déclarer un provider avec une contrainte de version et expliquer le rôle de .terraform.lock.hcl"
  - "Enchaîner init, plan, apply et destroy en connaissant l'effet de chaque commande"
  - "Lire un plan et repérer les symboles de création, modification, remplacement et destruction"
prerequisites:
  - terraform/01-iac-principes
sources:
  - title: "Terraform — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/parcours/"
    author: "Stéphane Robert"
  - title: "OpenTofu"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/opentofu/"
    author: "Stéphane Robert"
  - title: "Terraform CLI — Dependency lock file"
    url: "https://developer.hashicorp.com/terraform/language/files/dependency-lock"
  - title: "OpenTofu — Installation"
    url: "https://opentofu.org/docs/intro/install/"
videos:
  - title: "Terraform : init, plan, apply (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+terraform+init+plan+apply"
    channel: "Xavki"
    lang: fr
  - title: "Terraform course for beginners (search)"
    url: "https://www.youtube.com/results?search_query=freecodecamp+terraform+course+beginners"
    channel: "freeCodeCamp"
    lang: en
quiz:
  - q: "Que fait `terraform init` ?"
    options: ["Crée les ressources décrites", "Télécharge providers et modules, configure le backend et écrit le lock file", "Supprime le state", "Formate les fichiers .tf"]
    answer: 1
    explain: "init prépare le répertoire de travail : backend, téléchargement des providers dans .terraform/ et des modules, création ou vérification de .terraform.lock.hcl. Il ne touche à aucune ressource."
  - q: "Dans un plan, que signifie le symbole `-/+` ?"
    options: ["Modification en place", "Ressource lue (data source)", "Destruction puis recréation (remplacement)", "Ressource importée"]
    answer: 2
    explain: "-/+ indique un remplacement : un attribut marqué « forces replacement » ne peut pas être modifié en place. C'est le symbole à surveiller car il peut provoquer une coupure ou une perte de données."
  - q: "Faut-il committer `.terraform.lock.hcl` ?"
    options: ["Non, il contient des secrets", "Non, il est régénéré à chaque init", "Oui, il garantit que toute l'équipe et la CI utilisent exactement les mêmes versions de providers", "Seulement en production"]
    answer: 2
    explain: "Le lock file fixe la version exacte et les sommes de contrôle des providers. Il se committe, contrairement au dossier .terraform/ qui va dans .gitignore."
  - q: "Pourquoi appliquer un plan sauvegardé (`terraform apply tfplan`) plutôt que relancer `terraform apply` ?"
    options: ["C'est plus rapide à taper", "On applique exactement ce qui a été relu, sans recalcul qui pourrait inclure de nouveaux changements", "Le plan sauvegardé ignore le state", "Cela désactive le verrouillage"]
    answer: 1
    explain: "Un apply sans fichier recalcule un plan. Si quelque chose a changé entre-temps, tu appliquerais un plan que personne n'a relu. Le plan sauvegardé est la base de tout workflow CI sérieux."
---

## Le problème : « chez moi ça marche »

Deux personnes lancent le même code Terraform. L'une obtient un plan vide, l'autre un plan qui veut recréer une base de données. La cause : des versions différentes de Terraform ou du provider. Avant d'écrire la moindre ressource, il faut donc maîtriser **l'outillage et le cycle de travail**.

## Installer et épingler les versions

Plutôt qu'installer un binaire unique, utilise un **gestionnaire de versions**. `tfenv` ne gère que Terraform ; **tenv** gère Terraform, OpenTofu, Terragrunt et d'autres outils de l'écosystème avec une seule commande.

```bash
# macOS
brew install tenv
# Linux : télécharger le binaire ou le paquet depuis github.com/tofuutils/tenv/releases

tenv tf install latest        # Terraform
tenv tofu install latest      # OpenTofu
tenv tf list
terraform version
tofu version
```

Pour qu'une équipe partage la même version, ajoute un fichier à la racine du projet :

```bash
echo "1.9.8" > .terraform-version     # lu par tenv et tfenv
echo "1.8.5" > .opentofu-version      # lu par tenv pour tofu
```

> [!NOTE]
> Les numéros ci-dessus sont des exemples. Choisis une version récente stable et garde-la identique entre les postes et la CI.

Sans gestionnaire, les paquets officiels existent aussi (dépôt APT/RPM HashiCorp, `brew install opentofu`, script d'installation OpenTofu). L'extension VS Code **HashiCorp Terraform** apporte coloration et complétion, elle fonctionne aussi pour OpenTofu.

## Providers : les pilotes de Terraform

Terraform ne sait rien faire seul. Chaque API (AWS, Docker, Scaleway, GitHub, Kubernetes…) est pilotée par un **provider**, un plugin téléchargé depuis un registre : `registry.terraform.io` pour Terraform, `registry.opentofu.org` pour OpenTofu (qui réplique les providers publics).

```hcl
terraform {
  required_version = ">= 1.6"

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"   # <namespace>/<nom> dans le registre
      version = "~> 3.0"               # 3.x, jamais 4.0
    }
  }
}

provider "docker" {}
```

| Contrainte | Sens |
|---|---|
| `= 3.0.2` | Exactement cette version |
| `>= 3.0` | Au moins 3.0, y compris une future 4.0 cassante |
| `~> 3.0` | 3.x uniquement (opérateur « pessimiste ») |
| `~> 3.0.2` | 3.0.x à partir de 3.0.2 |

> [!TIP]
> Dans un **module réutilisable**, mets des contraintes larges (`>= 3.0`). Dans un **projet racine**, utilise `~>` : le lock file fera le reste.

## Le cycle de travail

```text
 write ─▶ init ─▶ fmt/validate ─▶ plan ─▶ apply ─▶ (… itérations …) ─▶ destroy
```

### init

```bash
terraform init        # ou : tofu init
```

`init` configure le backend (où est stocké le state), télécharge les providers dans `.terraform/providers/` et les modules dans `.terraform/modules/`, puis crée **`.terraform.lock.hcl`**. Il est sans risque : relance-le dès que tu ajoutes un provider ou un module. `terraform init -upgrade` autorise la montée de version des providers dans les limites de tes contraintes.

### Le lock file

```hcl
provider "registry.terraform.io/kreuzwerker/docker" {
  version     = "3.0.2"
  constraints = "~> 3.0"
  hashes = [
    "h1:…",
    "zh:…",
  ]
}
```

Il fixe la version exacte choisie et les **empreintes** des binaires. Il se committe. Si ton équipe utilise macOS ARM et que la CI tourne sur Linux, ajoute les empreintes des autres plateformes, sinon la CI refusera le binaire :

```bash
terraform providers lock -platform=linux_amd64 -platform=darwin_arm64 -platform=darwin_amd64
```

Le `.gitignore` minimal d'un projet :

```text
.terraform/
*.tfstate
*.tfstate.*
*.tfplan
tfplan
crash.log
*.auto.tfvars   # si tu y mets des valeurs locales sensibles
```

### fmt et validate

```bash
terraform fmt -recursive     # formate selon le style officiel
terraform validate           # vérifie syntaxe et cohérence (types, références)
```

`validate` ne contacte pas les API : il ne détecte pas qu'un nom de bucket est déjà pris, seulement les erreurs de code.

### plan

```bash
terraform plan -out=tfplan
```

Terraform rafraîchit l'état réel des ressources connues, le compare à ton code et affiche les actions prévues. `-out` sauvegarde ce plan dans un fichier binaire.

### apply

```bash
terraform apply tfplan       # applique exactement le plan relu
terraform apply              # recalcule un plan, demande « yes »
```

### destroy

```bash
terraform plan -destroy      # prévisualise la destruction
terraform destroy            # détruit tout ce que le state connaît
```

> [!CAUTION]
> `-auto-approve` supprime la confirmation. Ne l'utilise que dans une CI qui applique un plan déjà relu, jamais sur ton poste contre la production.

## Lire un plan

Voici un plan typique, raccourci :

```text
Terraform will perform the following actions:

  # docker_container.web will be created
  + resource "docker_container" "web" {
      + id    = (known after apply)
      + image = "sha256:…"
      + name  = "web"
    }

  # docker_network.app will be updated in-place
  ~ resource "docker_network" "app" {
      ~ labels = { … }
    }

  # docker_container.api must be replaced
-/+ resource "docker_container" "api" {
      ~ image = "sha256:aaa…" -> "sha256:bbb…" # forces replacement
    }

Plan: 2 to add, 1 to change, 1 to destroy.
```

| Symbole | Action | Ce qu'il faut vérifier |
|---|---|---|
| `+` | Création | Nom, taille, région attendus |
| `~` | Modification en place | Quels attributs changent |
| `-/+` | Destruction puis création | Le `# forces replacement` : coupure ? données perdues ? |
| `+/-` | Création puis destruction | Effet de `create_before_destroy` |
| `-` | Destruction | Toujours se demander pourquoi |
| `<=` | Lecture d'une data source | Rien n'est modifié |

La ligne de résumé **`Plan: X to add, Y to change, Z to destroy`** est la première chose à lire. Un « to destroy » inattendu doit t'arrêter net.

> [!WARNING]
> `(known after apply)` signifie que la valeur sera calculée par l'API. Ce n'est pas une erreur, mais une condition qui dépend d'une telle valeur ne peut pas être évaluée au plan.

Pour analyser un plan par script (en CI, par exemple), convertis-le en JSON :

```bash
terraform show -json tfplan | jq '.resource_changes[] | {address, actions: .change.actions}'
```

## Terraform et OpenTofu côte à côte

| Terraform | OpenTofu |
|---|---|
| `terraform init` | `tofu init` |
| `terraform plan -out=tfplan` | `tofu plan -out=tfplan` |
| `terraform apply tfplan` | `tofu apply tfplan` |
| `terraform destroy` | `tofu destroy` |
| `terraform providers lock` | `tofu providers lock` |

Attention : le lock file mentionne le registre (`registry.terraform.io` ou `registry.opentofu.org`). En passant d'un outil à l'autre, relance `init` ; ne mélange pas les deux binaires sur le même state au quotidien.

## À retenir

- Épingle les versions de l'outil (`.terraform-version`) et des providers (`~>` + lock file committé).
- `init` prépare, `plan` montre, `apply` agit, `destroy` nettoie : jamais d'apply sans plan relu.
- `plan -out` puis `apply tfplan` garantit que tu appliques ce que tu as validé.
- Dans un plan, surveille d'abord le résumé puis chaque `-/+` et `forces replacement`.
- Toute commande `terraform` a son équivalent `tofu` avec les mêmes fichiers.
