---
title: "Qualité et tests du code Terraform : fmt, tflint, terraform test, Checkov, Trivy"
description: "Construire une chaîne qualité pour l'IaC : formatage, validation, linting avec tflint, tests natifs .tftest.hcl, scan de sécurité Checkov ou Trivy, hooks pre-commit et estimation des coûts avec Infracost."
track: terraform
order: 11
kind: lesson
level: avance
duration: 45
objectives:
  - "Mettre en place fmt, validate et tflint avec une configuration partagée"
  - "Écrire des tests natifs .tftest.hcl en mode plan et apply, avec mocks"
  - "Scanner une configuration avec Checkov ou Trivy et traiter un faux positif proprement"
  - "Automatiser ces contrôles avec pre-commit-terraform"
prerequisites:
  - terraform/09-lab-module
sources:
  - title: "Terraform — le parcours (qualité et tests)"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/parcours/"
    author: "Stéphane Robert"
  - title: "Terraform — Tests"
    url: "https://developer.hashicorp.com/terraform/language/tests"
  - title: "TFLint"
    url: "https://github.com/terraform-linters/tflint"
  - title: "Checkov"
    url: "https://www.checkov.io/"
  - title: "OpenTofu — Testing"
    url: "https://opentofu.org/docs/cli/commands/test/"
videos:
  - title: "Tester son code Terraform (recherche)"
    url: "https://www.youtube.com/results?search_query=terraform+test+tflint+checkov+tutoriel"
    lang: fr
  - title: "Terraform test framework (search)"
    url: "https://www.youtube.com/results?search_query=terraform+test+tftest.hcl+tutorial"
    lang: en
quiz:
  - q: "Quelle erreur `terraform validate` ne détecte PAS, mais tflint avec le plugin AWS oui ?"
    options: ["Une accolade manquante", "Une référence à une variable inexistante", "Un type d'instance EC2 qui n'existe pas, comme t3.mirco", "Un mauvais type de variable"]
    answer: 2
    explain: "validate vérifie la syntaxe et la cohérence interne. Les plugins tflint connaissent les valeurs valides des fournisseurs et détectent les fautes de frappe sur les types d'instance, régions, etc."
  - q: "Dans un fichier .tftest.hcl, que fait `command = plan` dans un bloc run ?"
    options: ["Il crée les ressources réelles", "Il exécute un plan et évalue les assertions sans rien créer", "Il lance terraform fmt", "Il désactive les assertions"]
    answer: 1
    explain: "En mode plan, les assertions portent sur les valeurs planifiées : rapide et sans effet. Le mode apply (défaut) crée réellement les ressources puis les détruit à la fin du fichier de test."
  - q: "Checkov signale qu'un bucket n'a pas de journalisation, mais c'est un bucket de logs volontairement sans logs. Que faire ?"
    options: ["Désactiver Checkov", "Ajouter un commentaire de suppression ciblé sur la ressource avec une justification", "Ignorer l'erreur en CI avec || true", "Supprimer le bucket"]
    answer: 1
    explain: "On supprime la règle sur cette ressource seulement (#checkov:skip=CKV_AWS_18:raison), ce qui reste visible et révisable en PR. Couper l'outil ou masquer l'échec fait perdre toute la valeur du scan."
  - q: "À quoi sert Infracost dans une PR Terraform ?"
    options: ["À appliquer le plan", "À estimer la variation de coût mensuel induite par le changement", "À chiffrer le state", "À formater le code"]
    answer: 1
    explain: "Infracost lit le plan, le confronte aux grilles tarifaires publiques et commente la PR avec l'impact estimé. C'est un garde-fou FinOps avant l'apply."
---

## Le problème : l'erreur découverte à l'apply

Une faute de frappe sur un type d'instance, un bucket public oublié, un module qui casse ses appelants : ces erreurs coûtent cher quand on les découvre à l'apply, ou pire, en production. Le code d'infrastructure mérite la même chaîne qualité que le code applicatif, du plus rapide au plus lent :

```text
 fmt ─▶ validate ─▶ tflint ─▶ scan sécurité ─▶ terraform test ─▶ plan relu ─▶ apply
 (ms)     (s)        (s)       (s)               (s à min)        (humain)
```

## fmt et validate : la base

```bash
terraform fmt -recursive -check -diff   # en CI : échoue si un fichier n'est pas formaté
terraform init -backend=false           # init sans backend, suffisant pour valider
terraform validate
```

`init -backend=false` permet de valider en CI sans accès au state. `tofu fmt` et `tofu validate` sont identiques.

## tflint : le linter

`validate` ne connaît que le langage. **tflint** ajoute des règles de style et, via des plugins, la connaissance des fournisseurs.

```bash
brew install tflint      # ou le script d'installation du dépôt GitHub
```

`.tflint.hcl` à la racine :

```hcl
plugin "terraform" {
  enabled = true
  preset  = "recommended"
}

plugin "aws" {
  enabled = true
  version = "0.38.0" # exemple : prends la dernière version publiée
  source  = "github.com/terraform-linters/tflint-ruleset-aws"
}

rule "terraform_naming_convention" {
  enabled = true
}

rule "terraform_documented_variables" {
  enabled = true
}
```

```bash
tflint --init            # télécharge les plugins
tflint --recursive       # analyse tous les sous-dossiers
```

Exemples de détections : variable déclarée mais inutilisée, contrainte de version de provider manquante, type d'instance inexistant, variable sans description.

## terraform test : les tests natifs

Depuis Terraform 1.6 (et dans OpenTofu), le framework de test est intégré. Les fichiers `*.tftest.hcl` se placent dans `tests/` ou à la racine du module.

```hcl
# tests/relay_stack.tftest.hcl

variables {
  name      = "test"
  base_port = 9500
}

run "nommage_et_ports" {
  command = plan

  assert {
    condition     = docker_container.relay[0].name == "test-relay-0"
    error_message = "Le nom du premier relay doit suivre le préfixe."
  }

  assert {
    condition     = docker_container.relay[0].ports[0].external == 9500
    error_message = "Le premier relay doit écouter sur base_port."
  }
}

run "sans_base" {
  command = plan

  variables {
    enable_database = false
  }

  assert {
    condition     = length(docker_container.db) == 0
    error_message = "Aucune base ne doit être créée quand enable_database = false."
  }
}

run "validation_replicas" {
  command = plan

  variables {
    replicas = 10
  }

  expect_failures = [var.replicas]
}
```

```bash
terraform init
terraform test                  # ou : tofu test
terraform test -filter=tests/relay_stack.tftest.hcl -verbose
```

Points clés :

- `command = plan` : rapide, rien n'est créé. `command = apply` (le défaut) crée réellement les ressources, puis **tout est détruit** à la fin du fichier de test. Avec le provider Docker, c'est gratuit et utile en CI.
- `expect_failures` teste qu'une validation rejette bien une mauvaise entrée.
- Les blocs `run` s'enchaînent et partagent le state ; on peut lire les sorties d'un run précédent avec `run.<nom>.<output>`.
- Un run peut charger un module d'aide avec `module { source = "./tests/setup" }` pour préparer un contexte.

### Mocks : tester sans API

À partir de Terraform 1.7 (et dans OpenTofu), `mock_provider` remplace un provider par des valeurs simulées. Idéal pour tester la logique d'un module AWS sans compte AWS :

```hcl
mock_provider "aws" {}

run "bucket_versionne" {
  command = apply # rien de réel : le provider est simulé

  assert {
    condition     = aws_s3_bucket_versioning.this.versioning_configuration[0].status == "Enabled"
    error_message = "Le versioning doit être activé."
  }
}
```

> [!TIP]
> Teste le **contrat** de ton module : conventions de nommage, valeurs par défaut sûres, validations, ressources optionnelles. Ne réécris pas en assertions ce que le provider garantit déjà.

## Scanner la sécurité : Checkov et Trivy

Les scanners de configuration détectent les mauvaises pratiques : bucket public, chiffrement absent, groupe de sécurité ouvert sur `0.0.0.0/0` en SSH, logs désactivés.

```bash
pipx install checkov
checkov -d . --framework terraform
checkov -d . --compact --quiet           # seulement les échecs
```

```bash
trivy config .                            # Trivy (Aqua) intègre les règles de l'ex-tfsec
trivy config --severity HIGH,CRITICAL .
```

Scanner le **plan** plutôt que le code donne des résultats plus précis (variables résolues, modules développés) :

```bash
terraform plan -out=tfplan
terraform show -json tfplan > tfplan.json
checkov -f tfplan.json
```

Pour un faux positif ou un écart assumé, supprime la règle **localement et avec une raison** :

```hcl
resource "aws_s3_bucket" "access_logs" {
  #checkov:skip=CKV_AWS_18:bucket de logs d'accès, journaliser ses propres accès créerait une boucle
  bucket = "acme-access-logs"
}
```

Trivy accepte de la même façon un commentaire `#trivy:ignore:<ID>` au-dessus de la ressource, ou un fichier `.trivyignore`.

> [!WARNING]
> `|| true` en CI pour « débloquer » un scan, c'est désactiver le contrôle sans le dire. Préfère une suppression ciblée, visible dans la PR, ou un seuil de sévérité explicite.

## pre-commit-terraform : tout avant le commit

Le projet `pre-commit-terraform` fournit des hooks prêts à l'emploi pour le framework `pre-commit` :

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/antonbabenko/pre-commit-terraform
    rev: v1.96.1 # exemple : prends la dernière version
    hooks:
      - id: terraform_fmt
      - id: terraform_validate
      - id: terraform_tflint
        args: ["--args=--config=__GIT_WORKING_DIR__/.tflint.hcl"]
      - id: terraform_docs
      - id: terraform_checkov
        args: ["--args=--quiet"]
```

```bash
pipx install pre-commit
pre-commit install          # active le hook git
pre-commit run --all-files  # première exécution sur tout le dépôt
```

Les hooks savent utiliser OpenTofu (option `--hook-config=--tf-path=tofu` selon la version). Le même fichier sert en CI : `pre-commit run --all-files` garantit que les contrôles locaux et distants sont identiques.

## Infracost : le coût dans la PR

**Infracost** lit un plan et estime la variation du coût mensuel. Intégré à la CI, il commente chaque PR (« +42 USD/mois : nouvelle NAT Gateway »). L'outil CLI est gratuit ; il nécessite une clé d'API gratuite pour accéder aux prix.

```bash
infracost breakdown --path .
infracost diff --path . --compare-to infracost-base.json
```

Ce n'est pas une facture exacte (le trafic et l'usage réel ne sont pas connus), mais c'est un excellent garde-fou contre les erreurs d'ordre de grandeur.

## Où lancer quoi

| Contrôle | Poste (pre-commit) | CI sur PR | Avant apply |
|---|---|---|---|
| fmt, validate | Oui | Oui | |
| tflint | Oui | Oui | |
| Checkov / Trivy | Optionnel (lent) | Oui | Sur le plan |
| terraform test (plan) | Optionnel | Oui | |
| terraform test (apply) | | Oui, si gratuit et isolé | |
| Infracost | | Oui | |
| Relecture humaine du plan | | Oui | Toujours |

## À retenir

- Empile les contrôles du plus rapide au plus lent : fmt, validate, tflint, scan, tests, plan relu.
- tflint et ses plugins attrapent ce que `validate` ignore (valeurs invalides, conventions).
- `terraform test` / `tofu test` teste le contrat d'un module ; `mock_provider` permet de tester sans cloud.
- Checkov et Trivy détectent les mauvaises configurations ; les exceptions se font par suppression ciblée et justifiée.
- pre-commit aligne le poste et la CI ; Infracost ajoute le coût à la revue.
