---
title: "Lab — Premiers commits et exploration de .git"
description: "Créer un dépôt, composer des commits atomiques avec git add -p, lire l'historique, annuler proprement, ignorer des fichiers et disséquer .git/objects avec git cat-file."
track: git
order: 2
kind: lab
level: fondamental
duration: 60
objectives:
  - "Initialiser un dépôt et configurer l'identité locale"
  - "Composer des commits atomiques avec git add -p"
  - "Lire l'historique et les différences entre les trois zones"
  - "Annuler une modification avec git restore et ignorer des fichiers"
  - "Retrouver blobs, trees et commits dans .git/objects"
prerequisites:
  - git/01-modele-git
environment:
  name: "Ton poste (macOS, Linux ou WSL2) avec Git 2.30 ou plus récent"
  note: "Aucun coût, aucun compte requis. Tout se passe dans ~/labs/git-premiers-commits."
tasks:
  - title: "Créer le dépôt et vérifier la configuration"
  - title: "Faire un premier commit et lire git log"
  - title: "Découper deux modifications en deux commits avec git add -p"
  - title: "Annuler une modification indexée et une modification locale avec git restore"
  - title: "Écrire un .gitignore et le vérifier avec git check-ignore"
  - title: "Remonter d'un commit jusqu'à un blob avec git cat-file"
quiz:
  - q: "Tu as indexé config.yml par erreur. Quelle commande le retire de l'index sans perdre tes modifications ?"
    options: ["git restore config.yml", "git restore --staged config.yml", "git rm config.yml", "git reset --hard"]
    answer: 1
    explain: "git restore --staged copie la version de HEAD dans l'index, le répertoire de travail n'est pas touché. Sans --staged, tu écraserais tes modifications locales."
  - q: "Un fichier .env est déjà suivi par Git. Tu l'ajoutes au .gitignore. Que se passe-t-il ?"
    options: ["Git l'oublie immédiatement", "Rien : .gitignore ne concerne que les fichiers non suivis, il faut git rm --cached .env", "Git le supprime du disque", "Git refuse le .gitignore"]
    answer: 1
    explain: ".gitignore n'agit que sur les fichiers non suivis. Il faut retirer le fichier de l'index (git rm --cached), et s'il contenait un secret, le considérer comme compromis."
  - q: "Que montre git diff sans argument ?"
    options: ["Les différences entre HEAD et le répertoire de travail", "Les différences entre l'index et le répertoire de travail", "Les différences entre HEAD et l'index", "Les différences avec origin/main"]
    answer: 1
    explain: "git diff compare l'index au répertoire de travail, donc ce qui n'est pas encore indexé. git diff --staged compare HEAD à l'index."
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git — Enregistrer des modifications dans le dépôt"
    url: "https://git-scm.com/book/fr/v2/Les-bases-de-Git-Enregistrer-des-modifications-dans-le-d%C3%A9p%C3%B4t"
  - title: "Documentation officielle de gitignore"
    url: "https://git-scm.com/docs/gitignore"
videos:
  - title: "Git : premiers pas, add, commit, log (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+git+add+commit+log"
    channel: "Xavki"
    lang: fr
  - title: "git add -p interactive staging (search)"
    url: "https://www.youtube.com/results?search_query=git+add+-p+interactive+staging"
    lang: en
---

## Contexte

Tu vas créer un petit dépôt de configuration, y faire des commits propres, apprendre à annuler sans rien casser, puis ouvrir le capot pour retrouver à la main les objets décrits dans la leçon précédente. Toutes les commandes sont à taper : ne copie pas en bloc, lis les sorties.

> [!NOTE]
> Vérifie ta version avec `git --version`. Les commandes `git switch` et `git restore` existent depuis Git 2.23. Tout Git récent convient.

## Étape 1 — Créer le dépôt

```bash
mkdir -p ~/labs/git-premiers-commits && cd ~/labs/git-premiers-commits
git init
git config user.name      # doit afficher ton nom (configuré globalement au lab de démarrage)
git config user.email
git status
ls -la .git
```

`git init` a créé le dossier `.git` : `objects/` (la base d'objets, encore vide), `refs/` (les références), `HEAD` et `config`. Regarde HEAD :

```bash
cat .git/HEAD
# ref: refs/heads/main
ls .git/refs/heads/      # vide : la branche main n'existe pas encore
```

La branche n'existe qu'à partir du premier commit, puisqu'une branche est un pointeur vers un commit.

> [!TIP]
> Si `cat .git/HEAD` affiche `master`, lance `git config --global init.defaultBranch main` puis recommence l'étape (supprime le dossier et refais `git init`).

## Étape 2 — Premier commit

```bash
cat > app.conf <<'EOF'
[server]
host = 0.0.0.0
port = 8080
workers = 2

[log]
level = info
format = text

[storage]
backend = memory
path = /var/lib/relay

[features]
metrics = true
notes = true
visits = false
EOF

git status                 # app.conf est « Untracked »
git add app.conf
git status                 # « Changes to be committed »
git commit -m "chore: add initial relay configuration"
git log
git log --oneline
```

Ajoute un second fichier et observe l'historique sous forme de graphe :

```bash
printf '# relay config\n\nConfiguration de démonstration.\n' > README.md
git add README.md
git commit -m "docs: add README"
git log --oneline --graph --decorate --all
git show --stat HEAD
```

`git show` affiche le dernier commit et son diff. `--stat` résume les fichiers touchés.

## Étape 3 — Des commits atomiques avec git add -p

Tu vas faire **deux modifications sans rapport** dans le même fichier : passer le port à 9000 (en haut) et activer les visites (en bas).

```bash
sed -i.bak 's/^port = 8080/port = 9000/' app.conf
sed -i.bak 's/^visits = false/visits = true/' app.conf
rm app.conf.bak
git diff
```

`git diff` montre deux blocs (*hunks*), séparés parce que les lignes modifiées sont éloignées. Un bon historique les sépare en deux commits. Lance l'indexation interactive :

```bash
git add -p app.conf
```

Git présente le premier bloc (le port) et demande `Stage this hunk [y,n,q,a,d,j,J,g,/,e,?]?`. Réponds :

- `y` pour le premier bloc (le port) ;
- `n` pour le second (les visites).

Vérifie que l'index ne contient que le port :

```bash
git diff --staged          # HEAD contre index : seulement le port
git diff                   # index contre répertoire de travail : seulement les visites
git commit -m "feat: listen on port 9000"
git add app.conf
git commit -m "feat: enable visit counter"
git log --oneline
```

> [!TIP]
> Les touches utiles de `git add -p` : `s` découpe un bloc trop gros en blocs plus petits, `e` ouvre le bloc dans l'éditeur pour choisir ligne par ligne, `q` quitte. `git add -p` est aussi ta dernière relecture avant commit : prends l'habitude de l'utiliser.

## Étape 4 — Annuler avec git restore

Simule une modification que tu regrettes, indexée par erreur :

```bash
echo "debug = true" >> app.conf
git add app.conf
git status
git restore --staged app.conf     # retire de l'index, garde la modification sur disque
git status                        # « Changes not staged »
git diff
git restore app.conf              # écrase le fichier par la version de l'index
git status                        # « nothing to commit, working tree clean »
```

> [!CAUTION]
> `git restore <fichier>` sans `--staged` jette définitivement les modifications non indexées : elles n'ont jamais été écrites dans `.git/objects`, aucun reflog ne les sauvera.

Tu peux aussi restaurer un fichier depuis n'importe quel commit :

```bash
git restore --source=HEAD~2 app.conf   # récupère la version d'il y a deux commits
grep '^port' app.conf                   # port = 8080
git restore app.conf                    # reviens à la version courante
```

## Étape 5 — Ignorer des fichiers

```bash
mkdir -p logs .venv
echo "secret=hunter2" > .env
echo "boot" > logs/app.log
touch .venv/pyvenv.cfg notes.tmp
git status          # tout apparaît en « Untracked »

cat > .gitignore <<'EOF'
# Secrets locaux : jamais dans Git
.env
# Fichiers générés
logs/
*.tmp
# Environnements Python
.venv/
EOF

git status          # seul .gitignore apparaît
git check-ignore -v .env logs/app.log notes.tmp
git add .gitignore
git commit -m "chore: ignore secrets, logs and virtualenvs"
```

`git check-ignore -v` indique quel fichier et quelle ligne provoquent l'exclusion : indispensable quand un fichier « refuse » d'apparaître.

Cas classique : un fichier déjà suivi qu'on veut désormais ignorer. `.gitignore` ne suffit pas :

```bash
echo "token=abc" > local.ini
git add local.ini && git commit -m "chore: add local.ini (erreur)"
echo "local.ini" >> .gitignore
git rm --cached local.ini         # arrête le suivi, garde le fichier sur disque
git add .gitignore
git commit -m "chore: stop tracking local.ini"
ls local.ini && git ls-files | grep -c local.ini   # le fichier existe, mais 0 fichier suivi
```

> [!WARNING]
> Le token reste dans l'historique (commit précédent). Pour un vrai secret, considère-le comme compromis et révoque-le. Nettoyer l'historique ne suffit pas une fois le dépôt poussé.

## Étape 6 — Disséquer .git/objects

Remonte du commit jusqu'au contenu d'un fichier, avec les commandes de plomberie :

```bash
git rev-parse HEAD                    # empreinte complète du dernier commit
git cat-file -t HEAD                  # commit
git cat-file -p HEAD                  # tree, parent, author, committer, message
git cat-file -p 'HEAD^{tree}'         # le tree racine : mode, type, empreinte, nom
git cat-file -p HEAD:app.conf         # le blob de app.conf, donc son contenu
git rev-parse HEAD:app.conf           # l'empreinte de ce blob
```

Retrouve le fichier physique : les deux premiers caractères de l'empreinte forment le dossier, les 38 autres le nom de fichier.

```bash
BLOB=$(git rev-parse HEAD:app.conf)
ls -l .git/objects/${BLOB:0:2}/${BLOB:2}
find .git/objects -type f | grep -v -e pack -e info | wc -l   # nombre d'objets non compactés
git count-objects -v
```

Prouve que l'empreinte dépend uniquement du contenu :

```bash
git hash-object app.conf              # même valeur que git rev-parse HEAD:app.conf
cp app.conf copie.conf
git hash-object copie.conf            # identique : un seul blob serait stocké
rm copie.conf
```

Enfin, regarde l'index et la référence de branche :

```bash
git ls-files -s                       # mode, empreinte de blob, numéro d'étape, chemin
cat .git/refs/heads/main              # l'empreinte de HEAD
git cat-file -p HEAD~1 | head -3      # la ligne parent chaîne les commits
```

## Vérification

Tu as réussi si :

```bash
cd ~/labs/git-premiers-commits
git log --oneline | wc -l                       # au moins 6 commits
git log --oneline --grep 'port 9000'            # un commit dédié au port
git log --oneline --grep 'visit counter'        # un commit distinct pour les visites
git status --short                              # vide
git check-ignore -q .env && echo ".env ignoré"
[ "$(git hash-object app.conf)" = "$(git rev-parse HEAD:app.conf)" ] && echo "blob cohérent"
```

<details>
<summary>Solution : pourquoi git add -p n'a proposé qu'un seul bloc</summary>

Git regroupe les lignes modifiées séparées par moins de six lignes inchangées (trois lignes de contexte de chaque côté). Si tes deux modifications sont proches, utilise `s` pour scinder le bloc. Si `s` n'est pas proposé (lignes adjacentes), utilise `e` : dans l'éditeur, transforme en ligne de contexte (remplace le `-` initial par un espace, ou supprime la ligne `+`) ce que tu ne veux pas indexer.

</details>

<details>
<summary>Dépannage : « fatal: Not a valid object name HEAD^{tree} » ou erreur zsh</summary>

Sous zsh, les accolades et le `^` sont interprétés par le shell. Mets l'argument entre guillemets simples : `git cat-file -p 'HEAD^{tree}'`. L'erreur `Not a valid object name HEAD` signifie qu'aucun commit n'existe encore.

</details>

<details>
<summary>Dépannage : l'éditeur s'ouvre et tu ne sais pas en sortir</summary>

Git a ouvert vim parce que tu as oublié `-m`. Tape `Échap`, puis `:wq` et `Entrée` pour valider, ou `:cq` pour annuler le commit. Pour utiliser VS Code : `git config --global core.editor "code --wait"`.

</details>

## Pour aller plus loin

- Crée un commit **sans porcelaine** : `git hash-object -w`, `git update-index --add --cacheinfo`, `git write-tree`, `git commit-tree`, puis `git update-ref refs/heads/main <empreinte>`. Le chapitre 10 de Pro Git détaille la recette.
- Configure un `.gitignore` global pour les fichiers de ton système (`.DS_Store`, `*.swp`) avec `git config --global core.excludesFile ~/.gitignore_global`.
- Ajoute un alias : `git config --global alias.lg "log --oneline --graph --decorate --all"`.
