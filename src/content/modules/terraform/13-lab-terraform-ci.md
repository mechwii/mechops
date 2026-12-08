---
title: "Lab — Pipeline Terraform avec GitHub Actions : plan en commentaire, apply approuvé"
description: "Construire un pipeline GitHub Actions gratuit pour Terraform ou OpenTofu : fmt, validate et tflint sur chaque PR, plan publié en commentaire, apply sur main derrière un environnement protégé avec approbation."
track: terraform
order: 13
kind: lab
level: expert
duration: 120
objectives:
  - "Écrire un workflow qui contrôle fmt, validate et tflint sur chaque pull request"
  - "Publier le plan en commentaire de PR et le mettre à jour à chaque push"
  - "Appliquer automatiquement sur main uniquement après approbation d'un environnement protégé"
  - "Gérer les codes de sortie du plan, la concurrence et les permissions minimales du GITHUB_TOKEN"
  - "Expliquer ce qui change avec un backend distant et une infrastructure persistante"
prerequisites:
  - terraform/09-lab-module
  - terraform/11-tests-qualite
environment:
  name: "GitHub Actions sur ton dépôt public devops-journey"
  url: "https://github.com/features/actions"
  note: "Gratuit pour un dépôt public. Les règles de protection d'environnement (reviewers) sont disponibles gratuitement sur les dépôts publics ; sur un dépôt privé, elles exigent un plan payant. Tout tourne sur le runner avec le provider Docker : aucun cloud."
tasks:
  - title: "Créer le dossier terraform/13-ci avec la stack et .tflint.hcl"
  - title: "Créer l'environnement production avec toi comme reviewer obligatoire"
  - title: "Écrire le job quality (fmt, validate, tflint) déclenché sur pull request"
  - title: "Écrire le job plan qui publie ou met à jour un commentaire de PR"
  - title: "Écrire le job apply sur main, protégé par l'environnement, avec test de fumée"
  - title: "Ouvrir une PR, lire le plan commenté, merger et approuver le déploiement"
  - title: "Casser volontairement le formatage et constater le blocage de la PR"
quiz:
  - q: "Pourquoi utiliser `-detailed-exitcode` dans le job de plan ?"
    options: ["Pour un affichage coloré", "Pour distinguer 0 (aucun changement), 2 (changements) et 1 (erreur) au lieu de 0 pour tout plan réussi", "Pour sauvegarder le plan", "Pour désactiver le verrou"]
    answer: 1
    explain: "Sans cette option, un plan avec changements renvoie 0. Avec elle, on peut adapter le commentaire, détecter le drift dans un job planifié, et faire échouer le job seulement en cas d'erreur réelle (1)."
  - q: "Que garantit `environment: production` sur le job apply, une fois l'environnement configuré avec un reviewer requis ?"
    options: ["Que le job tourne sur un runner dédié", "Que le job attend l'approbation explicite d'un reviewer avant de démarrer", "Que les secrets sont chiffrés", "Que le plan est vide"]
    answer: 1
    explain: "Les règles de protection d'environnement suspendent le job jusqu'à l'approbation. Les secrets d'environnement ne sont exposés qu'après, ce qui en fait aussi une barrière de sécurité."
  - q: "Dans ce lab, le plan de la PR et l'apply sur main tournent sur deux runners différents avec un state local. Quelle conséquence en production réelle ?"
    options: ["Aucune", "Il faut un backend distant partagé et verrouillé, sinon chaque job repart d'un state vide et ne voit pas l'infrastructure existante", "Il faut committer le state", "Il faut utiliser des workspaces"]
    answer: 1
    explain: "Un runner est éphémère. En production, le state vit dans un backend distant (S3, GCS, GitLab, HCP Terraform) partagé par les jobs, avec verrouillage contre les applies concurrents."
  - q: "Pourquoi la clé `concurrency` est-elle importante sur le job apply ?"
    options: ["Elle accélère le job", "Elle empêche deux applies de tourner en parallèle sur le même environnement si deux merges se suivent", "Elle remplace le verrou du state", "Elle est obligatoire syntaxiquement"]
    answer: 1
    explain: "Deux merges rapprochés lanceraient deux applies simultanés. concurrency les sérialise, en complément (pas en remplacement) du verrou du backend."
sources:
  - title: "Terraform — le parcours"
    url: "https://www.stephane-robert.info/docs/infra-as-code/provisionnement/terraform/parcours/"
    author: "Stéphane Robert"
  - title: "Terraform — Automate Terraform with GitHub Actions"
    url: "https://developer.hashicorp.com/terraform/tutorials/automation/github-actions"
  - title: "GitHub Docs — Managing environments for deployment"
    url: "https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-deployments/managing-environments-for-deployment"
  - title: "TFLint — setup-tflint action"
    url: "https://github.com/terraform-linters/setup-tflint"
videos:
  - title: "Terraform GitHub Actions (recherche)"
    url: "https://www.youtube.com/results?search_query=terraform+github+actions+pipeline+tutoriel"
    lang: fr
  - title: "Terraform CI/CD with GitHub Actions (search)"
    url: "https://www.youtube.com/results?search_query=terraform+github+actions+plan+pull+request+comment"
    lang: en
---

## Contexte

Lancer Terraform depuis son poste ne passe pas à l'échelle d'une équipe : pas de trace, pas de revue, identifiants dispersés. Le modèle standard est le **GitOps pour l'infrastructure** :

```text
 branche ─▶ PR ─▶ quality (fmt, validate, tflint) ─▶ plan commenté ─▶ revue humaine
                                                                          │ merge
                                    main ─▶ apply (attend approbation) ─▶ test de fumée
```

Pour rester **100 % gratuit**, la stack cible est la stack relay sur le **provider Docker**, exécutée sur le runner GitHub (qui dispose de Docker). Le runner étant éphémère, le job d'apply se termine par un `destroy` : on valide la mécanique du pipeline, pas une infrastructure persistante. L'encadré final explique comment passer à un vrai backend.

> [!NOTE]
> Une variante OpenTofu est donnée en solution. Tout le reste est identique.

## Étape 1 — La stack à déployer

Dans ton dépôt `devops-journey` :

```bash
cd ~/code/devops-journey
git switch -c feat/terraform-ci
mkdir -p terraform/13-ci && cd terraform/13-ci
printf '.terraform/\n*.tfstate\n*.tfstate.*\ntfplan\nplan.txt\n' > .gitignore
```

`main.tf` (réutilise ton module du lab 9 ; remplace `<pseudo>`) :

```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    docker = { source = "kreuzwerker/docker", version = "~> 3.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

provider "docker" {}

variable "replicas" {
  description = "Nombre d'instances de relay"
  type        = number
  default     = 2
}

module "relay" {
  source    = "git::https://github.com/<pseudo>/terraform-docker-relay-stack.git?ref=v1.1.0"
  name      = "ci"
  base_port = 8400
  replicas  = var.replicas
}

output "urls" {
  description = "URL des instances"
  value       = module.relay.urls
}
```

`.tflint.hcl` :

```hcl
plugin "terraform" {
  enabled = true
  preset  = "recommended"
}
```

Génère le lock file pour la plateforme du runner, puis teste en local :

```bash
terraform init
terraform providers lock -platform=linux_amd64 -platform=darwin_arm64 -platform=darwin_amd64
terraform fmt -check && terraform validate && tflint --init && tflint
```

## Étape 2 — L'environnement protégé

Sur GitHub : **Settings → Environments → New environment** → nom `production`. Coche **Required reviewers** et ajoute-toi. Option utile : **Deployment branches and tags → Selected branches → `main`**.

Puis **Settings → Branches** (ou *Rules → Rulesets*) : protège `main`, exige une PR et les checks `quality` et `plan` au vert.

## Étape 3 — Le job quality

Crée `.github/workflows/terraform.yml` à la racine du dépôt :

```yaml
name: terraform

on:
  pull_request:
    paths:
      - "terraform/13-ci/**"
      - ".github/workflows/terraform.yml"
  push:
    branches: [main]
    paths:
      - "terraform/13-ci/**"
      - ".github/workflows/terraform.yml"

permissions:
  contents: read

env:
  TF_DIR: terraform/13-ci
  TF_IN_AUTOMATION: "true"
  TF_INPUT: "false"

jobs:
  quality:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: ${{ env.TF_DIR }}
    steps:
      - uses: actions/checkout@v4
      - uses: hashicorp/setup-terraform@v3
        with:
          terraform_wrapper: false
      - uses: terraform-linters/setup-tflint@v4
      - name: fmt
        run: terraform fmt -check -recursive -diff
      - name: init (sans backend)
        run: terraform init -backend=false
      - name: validate
        run: terraform validate
      - name: tflint
        run: |
          tflint --init
          tflint --format compact
```

`terraform_wrapper: false` évite que l'action enveloppe le binaire, ce qui perturbe les codes de sortie et les redirections.

## Étape 4 — Le job plan commenté

Ajoute sous `jobs:` :

```yaml
  plan:
    if: github.event_name == 'pull_request'
    needs: quality
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    defaults:
      run:
        working-directory: ${{ env.TF_DIR }}
    steps:
      - uses: actions/checkout@v4
      - uses: hashicorp/setup-terraform@v3
        with:
          terraform_wrapper: false

      - name: Construire l'image relay
        working-directory: ${{ runner.temp }}
        run: |
          git clone --depth 1 https://github.com/mechwii/mechops.git
          docker build -t relay:local mechops/workspace/relay

      - name: init
        run: terraform init

      - name: plan
        id: plan
        run: |
          set +e
          terraform plan -no-color -detailed-exitcode -out=tfplan > plan.txt 2>&1
          code=$?
          echo "exitcode=$code" >> "$GITHUB_OUTPUT"
          cat plan.txt
          if [ "$code" -eq 1 ]; then exit 1; fi
          exit 0

      - name: Commenter la PR
        uses: actions/github-script@v7
        env:
          EXITCODE: ${{ steps.plan.outputs.exitcode }}
        with:
          script: |
            const fs = require('fs');
            const marker = '<!-- terraform-plan:13-ci -->';
            let plan = fs.readFileSync(`${process.env.TF_DIR}/plan.txt`, 'utf8');
            if (plan.length > 60000) plan = plan.slice(-60000) + '\n… (tronqué)';
            const summary = (plan.match(/Plan: .*|No changes\..*/) || ['?'])[0];
            const body = [
              marker,
              `### Terraform plan — \`${process.env.TF_DIR}\``,
              `**${summary}** (exit code ${process.env.EXITCODE})`,
              '<details><summary>Voir le plan</summary>',
              '',
              '```text',
              plan,
              '```',
              '',
              '</details>',
              '',
              `_Commit ${context.sha.substring(0, 7)}, run ${context.runId}_`,
            ].join('\n');
            const { owner, repo } = context.repo;
            const issue_number = context.issue.number;
            const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number });
            const existing = comments.find(c => c.body && c.body.includes(marker));
            if (existing) {
              await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
            } else {
              await github.rest.issues.createComment({ owner, repo, issue_number, body });
            }
```

Le marqueur HTML invisible permet de **mettre à jour** le même commentaire à chaque push plutôt que d'en empiler dix.

> [!WARNING]
> Ne publie jamais un plan qui contient des secrets en clair. Les valeurs `sensitive` apparaissent masquées, mais un attribut non marqué (une variable d'environnement de conteneur, par exemple) peut fuiter. Relis ton premier commentaire avec cet œil-là. Ici, le `DATABASE_URL` est dérivé d'un `random_password` et donc masqué.

## Étape 5 — Le job apply protégé

```yaml
  apply:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: production
    concurrency:
      group: terraform-production
      cancel-in-progress: false
    defaults:
      run:
        working-directory: ${{ env.TF_DIR }}
    steps:
      - uses: actions/checkout@v4
      - uses: hashicorp/setup-terraform@v3
        with:
          terraform_wrapper: false

      - name: Construire l'image relay
        working-directory: ${{ runner.temp }}
        run: |
          git clone --depth 1 https://github.com/mechwii/mechops.git
          docker build -t relay:local mechops/workspace/relay

      - name: init
        run: terraform init

      - name: plan
        run: terraform plan -out=tfplan

      - name: apply
        run: terraform apply -auto-approve tfplan

      - name: Test de fumée
        run: |
          for url in $(terraform output -json urls | jq -r '.[]'); do
            for i in $(seq 1 10); do
              curl -fsS "$url/readyz" && break
              sleep 2
            done
            curl -fsS "$url/healthz"
          done

      - name: Nettoyage (runner éphémère)
        if: always()
        run: terraform destroy -auto-approve
```

`-auto-approve` est acceptable **ici** parce que l'humain a déjà approuvé à deux endroits : la revue de la PR (avec le plan) et l'approbation de l'environnement.

## Étape 6 — Le parcours complet

```bash
cd ~/code/devops-journey
git add .github/workflows/terraform.yml terraform/13-ci
git commit -m "ci: terraform pipeline with PR plan and protected apply"
git push -u origin feat/terraform-ci
```

1. Ouvre la PR. Les jobs `quality` puis `plan` tournent ; un commentaire apparaît avec `Plan: N to add`.
2. Change `default = 2` en `default = 3`, pousse : le **même** commentaire est mis à jour.
3. Merge. Dans l'onglet **Actions**, le job `apply` affiche *Waiting for review*. Clique **Review deployments → production → Approve**.
4. Suis les logs : apply, test de fumée, destroy.

## Étape 7 — Vérifier que les garde-fous bloquent

Sur une nouvelle branche, casse l'indentation d'un fichier `.tf` et ouvre une PR :

```bash
git switch -c test/bad-fmt
sed -i.bak 's/^  name      = "ci"/name = "ci"/' terraform/13-ci/main.tf && rm terraform/13-ci/main.tf.bak
git commit -am "test: unformatted code" && git push -u origin test/bad-fmt
```

Le job `quality` doit échouer sur `fmt`, `plan` ne doit pas tourner, et le bouton de merge doit rester bloqué. Ferme ensuite la PR sans merger.

## Vérification

```bash
gh run list --workflow terraform.yml --limit 5
gh pr view <numéro> --comments | grep -A2 "Terraform plan"
gh api repos/<pseudo>/devops-journey/environments/production --jq '.protection_rules[].type'   # required_reviewers
```

Tu as réussi si : la PR porte un commentaire de plan unique et à jour, le job `apply` a attendu ton approbation, le test de fumée est vert, et la PR mal formatée a été bloquée.

<details>
<summary>Solution : variante OpenTofu</summary>

Remplace l'action d'installation et le binaire dans les trois jobs :

```yaml
      - uses: opentofu/setup-opentofu@v1
        with:
          tofu_wrapper: false
      - run: tofu init
      - run: tofu plan -no-color -detailed-exitcode -out=tfplan > plan.txt 2>&1
```

`tofu fmt -check`, `tofu validate`, `tofu apply -auto-approve tfplan` et `tofu destroy -auto-approve` s'utilisent à l'identique. Pense à régénérer le lock file avec `tofu providers lock` : il référence alors `registry.opentofu.org`.

</details>

<details>
<summary>Solution : passer à une vraie infrastructure persistante</summary>

1. Ajoute un **backend distant** (S3, GCS, GitLab HTTP ou HCP Terraform) : PR et main partagent ainsi le même state, et le plan de PR reflète l'existant.
2. Supprime l'étape `destroy` du job apply.
3. Authentifie-toi par **OIDC** (`permissions: id-token: write` + `aws-actions/configure-aws-credentials`) avec un rôle en lecture pour le plan et un rôle en écriture réservé à l'environnement `production`.
4. Option avancée : publie `tfplan` comme artefact dans le job plan et applique **ce fichier** après merge, en vérifiant que le state n'a pas bougé entre-temps (sinon Terraform refuse un plan périmé : `Saved plan is stale`).
5. Ajoute un workflow planifié (`on: schedule`) qui lance `plan -detailed-exitcode` chaque nuit et ouvre une issue si le code vaut 2 : c'est ta détection de drift.

</details>

<details>
<summary>Dépannage</summary>

- **`Resource not accessible by integration`** sur le commentaire : la permission `pull-requests: write` manque au job, ou la PR vient d'un fork (le jeton y est en lecture seule, par sécurité).
- **`the cached package … does not match any of the checksums`** : le lock file ne contient pas les empreintes `linux_amd64`. Relance `terraform providers lock -platform=linux_amd64 …` et committe.
- **Le job apply ne démarre jamais** : il attend l'approbation (onglet Actions → *Review deployments*), ou l'environnement restreint les branches et tu as poussé ailleurs que `main`.
- **`could not read Username`** à l'init : le dépôt du module est privé. Rends-le public ou configure une clé de déploiement.
- **Le test de fumée échoue sur `/readyz`** : la base démarre encore ; la boucle de 10 essais couvre le cas normal, regarde `docker logs ci-relay-0` dans une étape de debug.

</details>

## Pour aller plus loin

- Ajoute Checkov ou Trivy (`trivy config --exit-code 1 --severity HIGH,CRITICAL terraform/13-ci`) au job `quality`.
- Lance `terraform test` du module dans le pipeline du **dépôt du module**, sur chaque PR.
- Remplace la stack Docker par une stack AWS simulée avec **LocalStack** en *service container* et un backend S3 pointant vers LocalStack.
- Ajoute **Infracost** en commentaire de PR pour une stack cloud réelle.
- Matrice d'environnements (`dev`, `staging`, `prod`) avec un environnement GitHub protégé par étage.
