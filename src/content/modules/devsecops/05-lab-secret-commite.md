---
title: "Lab — Un secret a été commité : détecter, révoquer, purger, prévenir"
description: "Dans un dépôt jetable, commiter un faux secret, le détecter avec gitleaks, simuler sa rotation, purger l'historique avec git filter-repo, puis bloquer la récidive avec un hook pre-commit et un contrôle en CI."
track: devsecops
order: 5
kind: lab
level: intermediaire
duration: 75
objectives:
  - "Détecter un secret dans l'historique Git avec gitleaks et une règle personnalisée"
  - "Appliquer la procédure de réponse : révoquer, remplacer, purger"
  - "Réécrire l'historique avec git filter-repo et vérifier le résultat"
  - "Bloquer les secrets avant le commit avec pre-commit et en CI avec GitHub Actions"
prerequisites:
  - devsecops/04-gestion-secrets
  - demarrer/04-lab-poste-de-travail
environment:
  name: "Ton poste avec Git, Python et un compte GitHub"
  note: "Gratuit. Le dépôt est jetable et les secrets sont faux, générés aléatoirement. Ne fais jamais ce lab avec un vrai secret ni dans un dépôt partagé."
tasks:
  - title: "Créer un dépôt jetable et y commiter un faux secret enfoui dans l'historique"
  - title: "Installer gitleaks et détecter le secret avec une règle personnalisée"
  - title: "Simuler la révocation et passer la configuration en variable d'environnement"
  - title: "Purger l'historique avec git filter-repo et revérifier"
  - title: "Installer un hook pre-commit gitleaks et constater le blocage"
  - title: "Ajouter un workflow GitHub Actions gitleaks et le voir passer"
quiz:
  - q: "Tu as purgé un secret de l'historique et forcé le push. Le secret est-il sûr ?"
    options: ["Oui, il a disparu de Git", "Non : il a pu être copié pendant l'exposition (clones, forks, caches, robots), il doit être révoqué quoi qu'il arrive", "Oui si le dépôt est privé", "Oui après 24 heures"]
    answer: 1
    explain: "La purge réduit l'exposition future, elle n'annule pas l'exposition passée. La révocation est la seule mesure qui neutralise le secret."
  - q: "Pourquoi git filter-repo recommande-t-il de travailler sur un clone frais ?"
    options: ["Pour aller plus vite", "Parce que la réécriture est destructive : un clone frais garantit une copie de secours et évite de mélanger avec un travail local non poussé", "Parce qu'il ne lit pas les dépôts existants", "Pour contourner les hooks"]
    answer: 1
    explain: "filter-repo réécrit tous les commits concernés et supprime les références d'origine. Travailler sur un clone frais protège l'original en cas d'erreur."
  - q: "Quel est l'intérêt d'avoir à la fois un hook pre-commit et un contrôle en CI ?"
    options: ["Aucun, c'est redondant", "Le hook arrête la fuite au plus tôt sur le poste, la CI garantit le contrôle même si le hook n'est pas installé ou est contourné avec --no-verify", "La CI est plus rapide", "Le hook ne fonctionne que sous Linux"]
    answer: 1
    explain: "Le hook est un confort qu'on peut contourner. La CI, couplée à une protection de branche, est le contrôle qui fait foi."
sources:
  - title: "Parcours gestion des secrets"
    url: "https://www.stephane-robert.info/docs/securiser/secrets/parcours/"
    author: "Stéphane Robert"
  - title: "gitleaks"
    url: "https://github.com/gitleaks/gitleaks"
  - title: "git filter-repo"
    url: "https://github.com/newren/git-filter-repo"
  - title: "GitHub Docs — Removing sensitive data from a repository"
    url: "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository"
videos:
  - title: "gitleaks pre-commit (recherche)"
    url: "https://www.youtube.com/results?search_query=gitleaks+pre-commit+secrets+git"
    lang: en
  - title: "Secrets dans Git (recherche)"
    url: "https://www.youtube.com/results?search_query=supprimer+secret+historique+git+filter-repo"
    lang: fr
---

## Contexte

Le scénario arrive dans toutes les équipes : une clé d'API a été commitée il y a plusieurs commits, quelqu'un s'en aperçoit. Tu vas dérouler la procédure complète sur un dépôt **jetable**, avec un **faux** secret généré aléatoirement :

```text
 Détecter ──▶ Révoquer & remplacer ──▶ Purger l'historique ──▶ Prévenir (hook + CI)
 gitleaks     (fournisseur du secret)   git filter-repo         pre-commit, Actions
```

Pour rendre la détection déterministe, on invente un format de clé propre à `relay` (`rly_live_` suivi de 32 caractères) et on apprend à gitleaks à le reconnaître.

## Étape 1 — Le dépôt jetable

```bash
mkdir -p ~/tmp/secret-lab && cd ~/tmp/secret-lab
git init -b main
git config user.email "lab@example.com" && git config user.name "Lab"

echo "# secret-lab" > README.md
git add README.md && git commit -m "init"

FAKE_KEY="rly_live_$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32)"
echo "Faux secret généré : $FAKE_KEY"
echo "$FAKE_KEY" > ~/tmp/fake-key.txt        # pour la purge plus tard, hors du dépôt

cat > settings.py <<EOF
import os
SERVICE_NAME = "relay"
PAYMENT_API_KEY = "$FAKE_KEY"
EOF
cat > .env <<'EOF'
DATABASE_URL=postgresql://relay:Sup3r-Faux-Mdp-2026@db:5432/relay
EOF
git add settings.py .env && git commit -m "feat: add payment settings"

echo "print('hello')" > app.py
git add app.py && git commit -m "feat: app entrypoint"
echo "- doc" >> README.md && git commit -am "docs: update readme"
git log --oneline
```

Le secret est maintenant enfoui deux commits sous `HEAD`.

## Étape 2 — Détecter avec gitleaks

Installe gitleaks :

```bash
# macOS ou Linux avec Homebrew
brew install gitleaks
# Sinon : télécharge l'archive de ta plateforme depuis
# https://github.com/gitleaks/gitleaks/releases, extrais-la et place le binaire dans ~/.local/bin
gitleaks version
```

Ajoute la règle personnalisée, en conservant toutes les règles par défaut :

```toml
# ~/tmp/secret-lab/.gitleaks.toml
title = "Configuration gitleaks du lab relay"

[extend]
useDefault = true

[[rules]]
id = "relay-api-key"
description = "Clé d'API relay"
regex = '''rly_(?:live|test)_[A-Za-z0-9]{32}'''
keywords = ["rly_"]
```

Analyse tout l'historique :

```bash
cd ~/tmp/secret-lab
gitleaks git -v --config .gitleaks.toml .
echo "code de sortie : $?"
```

Tu dois obtenir au moins une découverte `relay-api-key` dans `settings.py`, avec le commit, l'auteur et la date, et un code de sortie `1`. Selon la version, le mot de passe dans `DATABASE_URL` peut aussi être signalé par une règle générique.

Produis un rapport exploitable :

```bash
gitleaks git --config .gitleaks.toml --report-format json --report-path ~/tmp/leaks.json .
python3 -c "import json; [print(f['RuleID'], f['File'], f['Commit'][:8]) for f in json.load(open('$HOME/tmp/leaks.json'))]"
```

> [!NOTE]
> Les versions de gitleaks antérieures à la 8.19 utilisent `gitleaks detect --source .` au lieu de `gitleaks git .`, et `gitleaks protect --staged` pour le pre-commit.

## Étape 3 — Révoquer et remplacer

Dans la vraie vie, **c'est l'étape la plus urgente** : tu te connectes chez le fournisseur du secret (console de paiement, base de données, cloud), tu révoques la clé, tu en crées une nouvelle et tu vérifies dans les journaux du fournisseur si l'ancienne a été utilisée pendant l'exposition. Ici, le secret est faux : note simplement la procédure dans un fichier.

Corrige ensuite le code pour ne plus jamais embarquer de secret :

```bash
cat > settings.py <<'EOF'
import os
SERVICE_NAME = "relay"
PAYMENT_API_KEY = os.environ["PAYMENT_API_KEY"]   # injecté à l'exécution
EOF
git rm --cached .env
cat > .gitignore <<'EOF'
.env
*.pem
*.key
EOF
echo "PAYMENT_API_KEY=" > .env.example
echo "DATABASE_URL=" >> .env.example
git add settings.py .gitignore .env.example .gitleaks.toml
git commit -m "fix: load secrets from environment"
gitleaks git --config .gitleaks.toml . ; echo "code : $?"
```

Le dernier commit est propre, mais gitleaks trouve toujours le secret : **il est dans l'historique**.

## Étape 4 — Purger l'historique

Installe `git filter-repo` (un seul script Python) :

```bash
pipx install git-filter-repo || python3 -m pip install --user git-filter-repo
git filter-repo --version
```

Travaille sur un **clone frais**, l'original servant de sauvegarde :

```bash
cd ~/tmp
git clone --no-local secret-lab secret-lab-clean
cd secret-lab-clean

# Remplacer la valeur du secret partout dans l'historique
printf '%s==>***REMOVED***\n' "$(cat ~/tmp/fake-key.txt)" > ~/tmp/replacements.txt
printf 'Sup3r-Faux-Mdp-2026==>***REMOVED***\n' >> ~/tmp/replacements.txt

git filter-repo --replace-text ~/tmp/replacements.txt
# Supprimer complètement le fichier .env de tout l'historique
git filter-repo --path .env --invert-paths --force

git log --oneline
git log -p --all | grep -c "$(cat ~/tmp/fake-key.txt)"      # attendu : 0
gitleaks git -v --config .gitleaks.toml . ; echo "code : $?"   # attendu : 0
```

Les identifiants de commits ont changé : c'est une réécriture d'historique. Sur un vrai dépôt distant, il faudrait ensuite :

1. pousser en force toutes les branches et tags (`git push --force --all && git push --force --tags`) ;
2. demander à chaque collaborateur de **recloner** (un ancien clone réintroduirait le secret au prochain push) ;
3. sur GitHub, les anciens commits peuvent rester accessibles via les pull requests et les caches : la documentation GitHub décrit la procédure, qui peut nécessiter le support ;
4. **et surtout** : le secret a déjà été révoqué à l'étape 3.

> [!WARNING]
> N'utilise plus `git filter-branch` ni BFG pour ce besoin : `git filter-repo` est l'outil recommandé par le projet Git lui-même, plus rapide et plus sûr.

## Étape 5 — Prévenir sur le poste avec pre-commit

```bash
pipx install pre-commit || python3 -m pip install --user pre-commit
cd ~/tmp/secret-lab-clean
cat > .pre-commit-config.yaml <<'EOF'
repos:
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.21.2
    hooks:
      - id: gitleaks
EOF
pre-commit autoupdate          # passe à la dernière version publiée
pre-commit install
git add .pre-commit-config.yaml && git commit -m "chore: add gitleaks pre-commit hook"
```

Tente maintenant de commiter un nouveau faux secret :

```bash
echo "BACKUP_KEY = \"rly_test_$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32)\"" > backup.py
git add backup.py
git commit -m "feat: backup"     # doit être REFUSÉ par le hook gitleaks
git restore --staged backup.py && rm backup.py
```

Le hook lit `.gitleaks.toml` à la racine du dépôt, d'où la détection de la règle personnalisée.

## Étape 6 — Contrôler en CI

Crée sur GitHub un dépôt **privé** `secret-lab` (vide), puis pousse la version purgée :

```bash
cd ~/tmp/secret-lab-clean
git remote add origin git@github.com:<ton-pseudo>/secret-lab.git
mkdir -p .github/workflows
cat > .github/workflows/gitleaks.yml <<'EOF'
name: secrets
on:
  push:
  pull_request:
permissions:
  contents: read
jobs:
  gitleaks:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0            # tout l'historique, pas seulement le dernier commit
      - uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
EOF
git add .github && git commit -m "ci: gitleaks scan"
git push -u origin main
```

L'action lit automatiquement `.gitleaks.toml` à la racine. Elle est gratuite pour les comptes personnels ; pour un dépôt d'organisation, elle demande une clé de licence gratuite (`GITLEAKS_LICENSE`), sinon lance directement le binaire gitleaks dans une étape `run`.

Pour que la CI fasse foi, active dans *Settings → Branches* une règle de protection sur `main` qui exige le statut `gitleaks`.

## Vérification

```bash
cd ~/tmp/secret-lab-clean
gitleaks git --config .gitleaks.toml . && echo "historique propre"
git log -p --all | grep -c 'rly_live_'          # 0
cat .git/hooks/pre-commit | grep -c pre-commit   # au moins 1 : hook installé
gh run list --limit 1                            # dernier run « completed success » (si gh est installé)
```

Dans l'onglet *Actions* du dépôt, le workflow `secrets` doit être vert.

<details>
<summary>Dépannage : gitleaks ne détecte rien à l'étape 2</summary>

1. Vérifie que la clé a bien 32 caractères après `rly_live_` : `grep -o 'rly_live_[A-Za-z0-9]*' settings.py | wc -c` doit afficher 42 (41 caractères + retour ligne).
2. Vérifie que tu passes bien `--config .gitleaks.toml` et que tu es à la racine du dépôt.
3. Avec une version ancienne (`gitleaks version` inférieure à 8.19), remplace `gitleaks git .` par `gitleaks detect --source .`.

</details>

<details>
<summary>Dépannage : filter-repo refuse avec « this does not look like a fresh clone »</summary>

C'est un garde-fou. Clone d'abord avec `git clone --no-local`, ou, sur un dépôt réellement jetable, ajoute `--force`. N'utilise jamais `--force` sur ton seul exemplaire d'un dépôt réel.

</details>

<details>
<summary>Solution : bloquer aussi les fichiers sensibles par leur nom</summary>

Ajoute le hook `detect-private-key` et un contrôle des fichiers `.env` dans `.pre-commit-config.yaml` :

```yaml
  - repo: https://github.com/pre-commit/pre-commit-hooks
    rev: v5.0.0
    hooks:
      - id: detect-private-key
      - id: check-added-large-files
  - repo: local
    hooks:
      - id: no-dotenv
        name: Interdire les fichiers .env
        entry: Les fichiers .env ne doivent pas être commités
        language: fail
        files: '(^|/)\.env$'
```

</details>

## Pour aller plus loin

- Lance `trufflehog git file://.` sur le dépôt original et compare avec gitleaks.
- Active *Secret scanning* et *Push protection* dans les paramètres du dépôt GitHub.
- Ajoute le hook gitleaks au dépôt `devops-journey` et au dépôt de `relay`.
- Nettoyage : supprime le dépôt GitHub `secret-lab` (*Settings → Delete this repository*) et `rm -rf ~/tmp/secret-lab* ~/tmp/fake-key.txt ~/tmp/replacements.txt ~/tmp/leaks.json`.
