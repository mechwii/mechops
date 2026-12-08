---
title: "Sécuriser sa CI/CD : jetons, actions tierces, runners et fuites"
description: "Le pipeline est une cible : moindre privilège, actions épinglées par SHA, Dependabot et Renovate, pièges de pull_request_target, fuites de secrets, runners auto-hébergés et harden-runner."
track: cicd
order: 12
kind: lesson
level: avance
duration: 40
objectives:
  - "Identifier les principales surfaces d'attaque d'un pipeline CI/CD"
  - "Épingler les actions par SHA et les maintenir à jour automatiquement"
  - "Repérer un workflow vulnérable à une « pwn request » ou à une injection"
  - "Limiter l'impact d'un job compromis : permissions, OIDC, runners éphémères, filtrage réseau"
prerequisites:
  - "cicd/05-github-actions-avance"
  - "cicd/11-lab-release-auto"
sources:
  - title: "Sécuriser ses pipelines CI/CD"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/securiser/"
    author: "Stéphane Robert"
  - title: "GitHub Docs — Security hardening for GitHub Actions"
    url: "https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions"
  - title: "OWASP Top 10 CI/CD Security Risks"
    url: "https://owasp.org/www-project-top-10-ci-cd-security-risks/"
  - title: "GitHub Security Lab — Preventing pwn requests"
    url: "https://securitylab.github.com/resources/github-actions-preventing-pwn-requests/"
  - title: "GitLab Docs — Pipeline security"
    url: "https://docs.gitlab.com/ci/pipeline_security/"
videos:
  - title: "Sécurité GitHub Actions (recherche)"
    url: "https://www.youtube.com/results?search_query=s%C3%A9curit%C3%A9+github+actions+supply+chain"
    lang: fr
  - title: "GitHub Actions security best practices (search)"
    url: "https://www.youtube.com/results?search_query=github+actions+security+best+practices+pin+sha+pull_request_target"
    lang: en
quiz:
  - q: "Pourquoi épingler une action par SHA plutôt que par tag (@v4) ?"
    options: ["Le SHA est plus court", "Un tag peut être déplacé vers un autre commit par le mainteneur ou un attaquant ; un SHA de commit désigne un contenu immuable", "Les tags ne fonctionnent pas sur les runners hébergés", "C'est plus rapide à télécharger"]
    answer: 1
    explain: "En mars 2025, les tags de tj-actions/changed-files ont été redirigés vers un commit malveillant qui affichait les secrets dans les logs. Les workflows épinglés par SHA n'ont pas été touchés."
  - q: "Un workflow « on: pull_request_target » fait un checkout de github.event.pull_request.head.sha puis lance « npm install ». Quel est le risque ?"
    options: ["Aucun, pull_request_target est fait pour ça", "Du code contrôlé par l'auteur d'une PR depuis un fork s'exécute avec les secrets et un token en écriture du dépôt cible", "Le cache sera plus gros", "La PR ne pourra pas être mergée"]
    answer: 1
    explain: "C'est la « pwn request ». pull_request_target s'exécute dans le contexte du dépôt cible, avec ses secrets. Un script postinstall dans la PR suffit à les exfiltrer."
  - q: "Un secret encodé en base64 par une commande apparaît dans les logs. Pourquoi n'est-il pas masqué ?"
    options: ["Le masquage ne fonctionne que sur GitLab", "Le masquage remplace les valeurs exactes connues ; une transformation produit une autre chaîne, inconnue du runner", "base64 n'est pas affichable", "Le secret a expiré"]
    answer: 1
    explain: "Le masquage est une protection de dernier recours. Toute valeur dérivée doit être masquée explicitement avec ::add-mask:: ou, mieux, ne jamais être affichée."
  - q: "Pourquoi un runner auto-hébergé attaché à un dépôt public est-il dangereux ?"
    options: ["Il coûte cher", "N'importe qui peut ouvrir une PR depuis un fork et faire exécuter du code sur ta machine, potentiellement persistant entre jobs", "Il est plus lent", "GitHub l'interdit"]
    answer: 1
    explain: "Le code d'une PR de fork peut s'exécuter sur le runner (selon les réglages d'approbation). Sur une machine non éphémère, l'attaquant peut s'y installer et attendre les jobs privilégiés suivants."
---

## Le problème de départ

Ton pipeline a accès à tout ce qui compte : le code source, les secrets de déploiement, le registre d'images, parfois le cloud de production. Il exécute du code venu de dizaines de sources (actions tierces, dépendances, images de base, contributions externes). Pour un attaquant, compromettre un pipeline revient souvent à compromettre la production, et parfois tous les utilisateurs d'un logiciel. Les incidents récents (Codecov en 2021, la porte dérobée de xz en 2024, tj-actions/changed-files en 2025) l'ont montré : **la CI fait partie de la surface d'attaque**.

## Cartographier les risques

| Vecteur | Exemple | Contre-mesure principale |
|---|---|---|
| Jeton trop puissant | `GITHUB_TOKEN` en écriture sur tout le dépôt pour un simple test | `permissions` minimales par job |
| Action ou dépendance compromise | Tag d'action redirigé vers du code malveillant | Épinglage par SHA, mises à jour relues |
| Code non fiable exécuté avec des secrets | `pull_request_target` + checkout de la PR | Séparer code non fiable et secrets |
| Injection de script | `${{ github.event.issue.title }}` dans un `run` | Passer par `env:` |
| Fuite de secrets | Secret affiché en clair, artefact contenant un `.env` | Secrets de courte durée, OIDC, scans |
| Runner compromis | Runner persistant partagé entre projets | Runners éphémères et isolés |
| Exfiltration réseau | `curl` vers un domaine inconnu pendant le build | Filtrage des sorties (harden-runner) |

L'OWASP a formalisé ces risques dans son *Top 10 CI/CD Security Risks* : contrôle de flux insuffisant, gestion d'identités trop permissive, empoisonnement du pipeline (*poisoned pipeline execution*), hygiène des identifiants, entre autres. C'est une bonne grille d'audit.

## Moindre privilège pour les jetons

Commence chaque workflow par :

```yaml
permissions: {}
```

puis accorde à chaque job uniquement ce qu'il lui faut (`contents: read` pour un test, `packages: write` pour publier). Ajoute :

- `persist-credentials: false` sur `actions/checkout` quand le job n'a pas besoin de pousser : sinon le jeton reste écrit dans `.git/config` et lisible par toutes les steps suivantes ;
- **OIDC** au lieu de clés cloud stockées (leçon GitHub Actions avancé) ;
- des **environnements protégés** pour les secrets de production, accessibles seulement depuis `main` et après approbation ;
- côté GitLab : variables **protégées** (exposées seulement aux branches et tags protégés) et **masquées**, et une liste d'autorisation restreinte pour le `CI_JOB_TOKEN`.

## Épingler les actions par SHA

`uses: actions/checkout@v4` désigne un **tag**, et un tag Git se déplace. Si le dépôt de l'action est compromis, ou si son mainteneur se trompe, ton workflow exécute un autre code dès le prochain run. C'est exactement ce qui s'est produit en mars 2025 avec `tj-actions/changed-files` (CVE-2025-30066) : les tags ont été redirigés vers un commit qui affichait les secrets des runners dans les logs, publics pour les dépôts publics.

Un SHA de commit, lui, désigne un contenu immuable :

```yaml
steps:
  - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
    with:
      persist-credentials: false
```

Le commentaire `# v4.2.2` garde la lisibilité, et les outils de mise à jour s'en servent. Pour trouver le SHA d'une version :

```bash
git ls-remote --tags https://github.com/actions/checkout | grep 'refs/tags/v4.2.2'
# pour un tag annoté, prends la ligne qui finit par ^{} (le commit pointé)
```

Règle pragmatique : épingle **systématiquement** les actions tierces ; pour les actions officielles (`actions/*`, `docker/*`, `github/*`), l'épinglage reste recommandé et ne coûte rien une fois automatisé. GitHub permet d'ailleurs aux organisations d'imposer une liste d'actions autorisées et l'épinglage par SHA dans *Settings → Actions → General*. Le même raisonnement vaut ailleurs : `include: project` GitLab épinglé sur un tag ou un SHA, images de base épinglées par digest (`python:3.12-slim@sha256:...`).

> [!WARNING]
> Une action peut elle-même appeler d'autres actions ou télécharger des binaires à l'exécution. L'épinglage protège ton premier niveau, pas toute la chaîne. Lis le code des actions tierces avant de les adopter, et préfère des actions populaires et maintenues, ou un simple `run:` quand c'est possible.

## Maintenir à jour : Dependabot et Renovate

Épingler sans mettre à jour, c'est accumuler les failles. Automatise :

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    groups:
      actions:
        patterns: ["*"]
  - package-ecosystem: pip
    directory: /
    schedule:
      interval: weekly
  - package-ecosystem: docker
    directory: /
    schedule:
      interval: weekly
```

Dependabot met à jour le SHA **et** le commentaire de version dans une PR, que ta CI valide. **Renovate** fait la même chose avec plus de finesse (préréglage `helpers:pinGitHubActionDigests` pour convertir automatiquement les tags en SHA, regroupement, fusion automatique des mises à jour mineures testées, support de GitLab). Dans les deux cas, une mise à jour se **relit** : c'est le moment où un changement malveillant peut entrer.

## pull_request_target et les « pwn requests »

`pull_request` exécuté depuis un fork n'a ni secrets ni jeton en écriture : c'est sûr. `pull_request_target`, lui, s'exécute **dans le contexte de la branche cible**, avec ses secrets et un jeton potentiellement en écriture. Il a été conçu pour des tâches qui n'exécutent pas le code de la PR (étiqueter, commenter).

```yaml
# VULNÉRABLE : ne fais jamais ça
on: pull_request_target
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.head.sha }}   # code de l'attaquant
      - run: npm install && npm test                       # postinstall malveillant = secrets volés
        env:
          NPM_TOKEN: ${{ secrets.NPM_TOKEN }}
```

Règles :

- Ne fais **jamais** de checkout du code de la PR dans un workflow `pull_request_target` ou `workflow_run` qui a accès à des secrets.
- Si tu as besoin de résultats calculés sur du code non fiable (couverture, rapport), découpe : un workflow `pull_request` sans secrets produit un artefact, un second workflow privilégié le consomme **comme une donnée**, sans l'exécuter.
- Les déclencheurs `issue_comment` et `workflow_run` posent les mêmes questions.
- Dans *Settings → Actions → General*, exige une approbation pour les workflows des contributeurs extérieurs.

## Injections de script

Rappel de la leçon GitHub Actions : toute donnée contrôlable par un tiers (titre et corps de PR ou d'issue, nom de branche, message de commit) ne doit jamais être interpolée avec `${{ }}` dans un `run`. Passe-la par `env:`. Les outils **actionlint** et **zizmor** détectent ces motifs, ainsi que les déclencheurs dangereux et les permissions excessives. Fais-les tourner en CI sur `.github/workflows/`.

## Fuites de secrets dans les logs

Les plateformes masquent les valeurs **exactes** des secrets déclarés. Ce masquage est une protection de dernier recours :

- une valeur transformée (base64, découpée, JSON) n'est pas reconnue ;
- les secrets **structurés** (un JSON de compte de service) se masquent mal ;
- `set -x`, un mode verbeux ou un `env` affichent tout ;
- un artefact ou une couche d'image peut contenir un fichier `.env`.

Bonnes pratiques : ne jamais afficher un secret, masquer explicitement toute valeur dérivée (`echo "::add-mask::$TOKEN_DERIVE"`), préférer des jetons de courte durée (OIDC) dont la fuite est peu exploitable, utiliser des **secrets de build** BuildKit (`--secret`) plutôt que des `ARG`, et activer le **secret scanning** et la *push protection* de GitHub (gratuits sur les dépôts publics), ou gitleaks en pre-commit et en CI. En cas de fuite : **révoque d'abord**, enquête ensuite.

## Runners auto-hébergés

Un runner auto-hébergé exécute du code arbitraire sur ta machine. Les risques : persistance d'un job à l'autre (un job malveillant installe une porte dérobée qui attend les jobs suivants), accès au réseau interne, vol des identifiants présents sur l'hôte.

- **Jamais** de runner auto-hébergé sur un dépôt public sans contrôle strict : n'importe quel fork peut proposer du code.
- Runners **éphémères** : une machine ou un pod neuf par job (option `--ephemeral` de l'agent GitHub, Actions Runner Controller sur Kubernetes, executors autoscalés de GitLab).
- Isolation par niveau de confiance : un pool pour les dépôts sensibles, un autre pour le reste ; jamais de mode privilégié partagé.
- Pas d'identifiants permanents sur l'hôte ; OIDC ou secrets injectés par job.

## Filtrer le réseau avec harden-runner

`step-security/harden-runner` surveille (et peut bloquer) les connexions sortantes, les processus et les fichiers modifiés pendant un job. On le place en **première step** :

```yaml
steps:
  - uses: step-security/harden-runner@<SHA> # v2.x
    with:
      egress-policy: audit        # observer d'abord
  - uses: actions/checkout@<SHA> # v4.x
```

Après quelques runs en `audit`, le rapport liste les domaines réellement contactés. Passe en `egress-policy: block` avec `allowed-endpoints` (par exemple `github.com:443`, `pypi.org:443`, `files.pythonhosted.org:443`, `ghcr.io:443`). Un code malveillant qui tente d'exfiltrer vers un domaine inconnu est alors bloqué et signalé.

## Une checklist pour tes dépôts

1. `permissions: {}` en tête, permissions par job, `persist-credentials: false`.
2. Actions épinglées par SHA, Dependabot ou Renovate configuré pour `github-actions`.
3. Aucun `pull_request_target` qui exécute du code de PR ; `actionlint` et `zizmor` en CI.
4. OIDC pour le cloud, environnements protégés pour la production.
5. Secret scanning et push protection activés.
6. `CODEOWNERS` sur `.github/workflows/` et protection de branche.
7. Runners hébergés ou auto-hébergés éphémères ; harden-runner en audit puis en blocage.

## À retenir

- La CI a les clés de la production : moindre privilège pour chaque job et chaque jeton.
- Épingle les actions par SHA et laisse Dependabot ou Renovate proposer les mises à jour, que tu relis.
- `pull_request_target` + checkout du code de la PR = secrets offerts ; sépare code non fiable et privilèges.
- Le masquage des logs est un filet, pas une stratégie : jetons courts, OIDC, secret scanning.
- Runners auto-hébergés : éphémères, isolés, jamais sur un dépôt public ouvert.
