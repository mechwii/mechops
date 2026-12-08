---
title: "Hooks Git, pre-commit, commitlint et commits signés"
description: "Automatiser la qualité avant chaque commit avec les hooks Git et le framework pre-commit, valider les messages, détecter les secrets et signer ses commits avec une clé SSH vérifiée par GitHub."
track: git
order: 10
kind: lesson
level: avance
duration: 45
objectives:
  - "Écrire un hook Git natif et le partager avec core.hooksPath"
  - "Configurer le framework pre-commit avec des hooks de format, de lint et de détection de secrets"
  - "Valider les messages de commit au format Conventional Commits"
  - "Signer commits et tags avec une clé SSH et obtenir le badge Verified"
prerequisites:
  - git/07-conventions-semver
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "pre-commit — documentation officielle"
    url: "https://pre-commit.com/"
  - title: "Pro Git — Crochets Git"
    url: "https://git-scm.com/book/fr/v2/Personnalisation-de-Git-Crochets-Git"
  - title: "GitHub Docs — About commit signature verification"
    url: "https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification"
  - title: "commitlint"
    url: "https://commitlint.js.org/"
videos:
  - title: "pre-commit hooks tutorial (search)"
    url: "https://www.youtube.com/results?search_query=pre-commit+framework+git+hooks+tutorial"
    lang: en
  - title: "Signer ses commits Git avec SSH (recherche)"
    url: "https://www.youtube.com/results?search_query=signer+commits+git+cl%C3%A9+ssh+github+verified"
    lang: fr
quiz:
  - q: "Pourquoi un hook pre-commit local ne suffit-il pas à garantir la qualité d'un dépôt ?"
    options: ["Parce qu'il est lent", "Parce que les hooks ne sont pas clonés et qu'on peut les contourner avec --no-verify : la CI doit rejouer les mêmes contrôles", "Parce que GitHub les désactive", "Parce qu'ils ne fonctionnent qu'en Python"]
    answer: 1
    explain: "Les hooks sont un confort pour le développeur, pas une barrière. La même configuration pre-commit doit tourner en CI, où personne ne peut la contourner."
  - q: "Quel hook faut-il installer pour valider le message de commit ?"
    options: ["pre-commit", "commit-msg", "pre-push", "post-commit"]
    answer: 1
    explain: "commit-msg reçoit le chemin du fichier contenant le message et peut refuser le commit. Avec le framework pre-commit : pre-commit install --hook-type commit-msg."
  - q: "Ton commit est signé en SSH mais GitHub affiche Unverified. Cause la plus probable ?"
    options: ["La clé est en ed25519", "La clé n'est pas ajoutée comme Signing Key, ou l'e-mail du commit n'est pas un e-mail vérifié du compte", "Le dépôt est public", "Le commit est trop gros"]
    answer: 1
    explain: "GitHub vérifie que la clé de signature est enregistrée comme clé de signature et que l'e-mail du committer correspond à un e-mail vérifié du compte."
  - q: "Que fait pre-commit autoupdate ?"
    options: ["Il met à jour Git", "Il remplace les rev du fichier .pre-commit-config.yaml par les dernières versions publiées des dépôts de hooks", "Il lance tous les hooks", "Il installe le hook dans .git/hooks"]
    answer: 1
    explain: "Les versions sont épinglées pour la reproductibilité ; autoupdate les fait avancer, ce qui doit ensuite passer en revue comme toute mise à jour de dépendance."
---

## Le problème de départ

Une PR arrive avec des espaces en fin de ligne, un YAML invalide, un fichier `.env` contenant une clé d'API et un message de commit « fix ». La CI échoue dix minutes plus tard, le relecteur perd du temps, et le secret est déjà sur GitHub. L'idée : **attraper ces erreurs sur ton poste, en une seconde, avant même que le commit existe**. C'est le rôle des hooks.

## Les hooks Git natifs

Un hook est un **script exécutable** que Git lance à un moment précis. Ils vivent dans `.git/hooks/`, où `git init` dépose des exemples `*.sample` :

```bash
ls .git/hooks/
```

| Hook | Moment | Peut bloquer ? | Usage typique |
|---|---|---|---|
| `pre-commit` | Avant la création du commit | Oui | Lint, format, détection de secrets |
| `prepare-commit-msg` | Avant l'ouverture de l'éditeur | Oui | Préremplir le message (numéro de ticket) |
| `commit-msg` | Après la saisie du message | Oui | Valider le format du message |
| `post-commit` | Après le commit | Non | Notification |
| `pre-push` | Avant l'envoi au serveur | Oui | Tests rapides |
| `post-checkout`, `post-merge` | Après changement de branche ou fusion | Non | Réinstaller les dépendances |
| `pre-receive`, `update`, `post-receive` | Côté serveur | Oui pour les deux premiers | Politiques serveur (forges auto-hébergées) |

Un code de sortie non nul **annule** l'opération. Exemple : refuser tout commit qui contient un marqueur de conflit oublié.

```bash
cat > .git/hooks/pre-commit <<'EOF'
#!/usr/bin/env bash
# Refuse les marqueurs de conflit dans les fichiers indexés
if git diff --cached --name-only --diff-filter=ACM -z \
   | xargs -0 grep -lE '^(<<<<<<<|>>>>>>>)( |$)' 2>/dev/null; then
  echo "Marqueurs de conflit détectés dans les fichiers ci-dessus." >&2
  exit 1
fi
EOF
chmod +x .git/hooks/pre-commit
```

Deux limites importantes :

1. **`.git/hooks` n'est pas versionné** : un clone ne récupère pas les hooks. Pour partager, versionne un dossier et pointe Git dessus : `git config core.hooksPath .githooks` (chaque développeur doit quand même lancer cette commande une fois).
2. **Un hook se contourne** : `git commit --no-verify` (ou `-n`) saute `pre-commit` et `commit-msg`.

> [!IMPORTANT]
> Les hooks locaux sont un **confort** qui donne un retour immédiat, jamais une garantie. Tout contrôle important doit être **rejoué en CI**, et la protection de branche doit exiger que cette CI soit verte.

## Le framework pre-commit

Écrire et maintenir des scripts shell pour chaque contrôle devient vite pénible. Le framework **pre-commit** (écrit en Python, mais multi-langages) gère pour toi : installation des outils dans des environnements isolés, versions épinglées, exécution sur les seuls fichiers indexés, cache.

```bash
pipx install pre-commit      # ou : uv tool install pre-commit, ou pip install pre-commit dans un venv
pre-commit --version
```

Crée `.pre-commit-config.yaml` à la racine du dépôt :

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/pre-commit/pre-commit-hooks
    rev: v5.0.0
    hooks:
      - id: trailing-whitespace
      - id: end-of-file-fixer
      - id: check-yaml
        args: [--allow-multiple-documents]
      - id: check-json
      - id: check-merge-conflict
      - id: check-added-large-files
        args: [--maxkb=500]
      - id: detect-private-key

  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.18.0
    hooks:
      - id: gitleaks

  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.8.0
    hooks:
      - id: ruff
        args: [--fix]
      - id: ruff-format
```

```bash
pre-commit install                 # installe le hook dans .git/hooks/pre-commit
pre-commit run --all-files         # premier passage sur tout le dépôt
pre-commit autoupdate              # met les rev à jour vers les dernières versions publiées
git add .pre-commit-config.yaml && git commit -m "ci: add pre-commit hooks"
```

> [!NOTE]
> Les numéros de `rev` ci-dessus sont des exemples qui existent. Lance `pre-commit autoupdate` dès la création du fichier pour partir des dernières versions, puis traite les mises à jour suivantes comme n'importe quelle dépendance (Renovate et Dependabot savent le faire).

Comportement à connaître : un hook qui **modifie** des fichiers (comme `end-of-file-fixer` ou `ruff --fix`) fait échouer le commit. Les corrections sont dans ton répertoire de travail, tu relis, tu fais `git add` et tu recommites. C'est voulu : rien n'est commité sans que tu l'aies vu.

Pour un hook local spécifique au projet, sans dépôt externe :

```yaml
  - repo: local
    hooks:
      - id: no-todo-in-terraform
        name: Pas de TODO dans le Terraform
        entry: "TODO"
        language: pygrep
        files: \.tf$
```

### Rejouer en CI

La même configuration tourne en CI, ce qui supprime l'écart entre poste et pipeline :

```yaml
# .github/workflows/lint.yml
name: lint
on: [pull_request]
jobs:
  pre-commit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install pre-commit
      - run: pre-commit run --all-files --show-diff-on-failure
```

## Valider les messages de commit

Pour imposer Conventional Commits, deux outils courants :

**commitlint** (écosystème Node.js) :

```bash
npm install --save-dev @commitlint/cli @commitlint/config-conventional
echo "export default { extends: ['@commitlint/config-conventional'] };" > commitlint.config.mjs
echo "feat: add readyz" | npx commitlint           # OK
echo "fix" | npx commitlint                        # erreurs : subject-empty, type-empty
```

Branche-le sur le hook `commit-msg`, qui reçoit en argument le chemin du fichier contenant le message :

```bash
mkdir -p .githooks
cat > .githooks/commit-msg <<'EOF'
#!/usr/bin/env bash
npx --no -- commitlint --edit "$1"
EOF
chmod +x .githooks/commit-msg
git config core.hooksPath .githooks
```

En CI, on vérifie tous les commits de la PR : `npx commitlint --from origin/main --to HEAD --verbose`.

**Sans Node.js**, le framework pre-commit propose des hooks au stade `commit-msg` (par exemple `conventional-pre-commit` ou `commitizen`). Ils s'installent avec un type de hook explicite :

```bash
pre-commit install --hook-type pre-commit --hook-type commit-msg
```

> [!TIP]
> Si ton dépôt fusionne en *squash*, valide plutôt le **titre de la PR** en CI : c'est lui qui devient le commit sur main.

## Signer ses commits

Le champ `author` d'un commit est déclaratif : n'importe qui peut écrire `git config user.email ton-email` et commiter « en ton nom ». La **signature** prouve cryptographiquement qui a créé le commit. C'est une brique de la sécurité de la chaîne d'approvisionnement (on y revient dans la piste DevSecOps).

Depuis Git 2.34, tu peux signer avec ta **clé SSH**, sans GPG :

```bash
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true
git config --global tag.gpgsign true
```

Pour que Git puisse **vérifier** les signatures localement, déclare les clés de confiance :

```bash
echo "$(git config user.email) namespaces=\"git\" $(cat ~/.ssh/id_ed25519.pub)" >> ~/.ssh/allowed_signers
git config --global gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers

git commit --allow-empty -m "chore: test signature"
git log --show-signature -1
# Good "git" signature for ton-email@exemple.com with ED25519 key SHA256:...
git verify-commit HEAD
git tag -s v0.1.0 -m "v0.1.0" && git verify-tag v0.1.0
```

Côté GitHub : *Settings → SSH and GPG keys → New SSH key*, et choisis le type **Signing Key**. La même clé peut être enregistrée deux fois, une fois en *Authentication Key* et une fois en *Signing Key*. Pousse un commit signé : il affiche le badge **Verified**.

Conditions pour obtenir ce badge :

- la clé publique est enregistrée comme clé de signature sur le compte ;
- l'e-mail du committer est un **e-mail vérifié** du compte (l'adresse *noreply* fonctionne) ;
- la signature est valide pour le contenu du commit.

> [!WARNING]
> Les commits créés par l'interface web de GitHub (merge, squash, édition en ligne) sont signés par la clé de GitHub. Un *rebase and merge* fait côté serveur peut, lui, produire des commits non signés. Si la protection de branche exige des commits signés, vérifie quelles méthodes de fusion restent compatibles.

Active aussi le **vigilant mode** (*Settings → SSH and GPG keys → Flag unsigned commits as unverified*) : tes commits non signés apparaîtront comme *Unverified*, ce qui rend visible toute usurpation de ton identité.

## Assembler le tout

Une configuration solide pour un dépôt d'équipe :

| Où | Quoi |
|---|---|
| Poste du développeur | `pre-commit install --hook-type pre-commit --hook-type commit-msg`, commits signés |
| CI sur chaque PR | `pre-commit run --all-files`, validation des messages ou du titre de PR, tests |
| Protection de main | CI obligatoire, commits signés exigés, pas de force push |

## À retenir

- Un hook est un script lancé par Git à un moment précis ; un code de sortie non nul bloque l'opération.
- Les hooks ne sont ni clonés ni obligatoires : partage-les (`core.hooksPath`, pre-commit) et rejoue tout en CI.
- pre-commit gère les outils, les versions épinglées et l'exécution sur les fichiers indexés ; `autoupdate` fait avancer les versions.
- commitlint ou un hook `commit-msg` imposent Conventional Commits.
- Signer en SSH demande trois réglages Git et une *Signing Key* sur GitHub ; l'e-mail du commit doit être vérifié.
