---
title: "Lab — Résoudre des conflits de merge et de rebase"
description: "Un script fabrique un dépôt piégé : tu résous un conflit de merge, un conflit de rebase, tu configures un outil de fusion et tu laisses rerere rejouer tes résolutions."
track: git
order: 4
kind: lab
level: intermediaire
duration: 75
objectives:
  - "Lire des marqueurs de conflit et identifier les côtés ours, theirs et base"
  - "Résoudre un conflit de merge puis le finaliser ou l'abandonner"
  - "Résoudre un conflit pendant un rebase en tenant compte de l'inversion ours/theirs"
  - "Configurer et utiliser git mergetool"
  - "Activer rerere pour réutiliser automatiquement une résolution"
prerequisites:
  - git/03-branches-merge-rebase
environment:
  name: "Ton poste (macOS, Linux ou WSL2) avec Git 2.35 ou plus récent"
  note: "Gratuit. VS Code est facultatif : vimdiff fonctionne partout. Le dépôt est créé dans ~/labs/git-conflits."
tasks:
  - title: "Générer le dépôt du lab avec le script et activer rerere"
  - title: "Fusionner feature/port dans main et résoudre le conflit"
  - title: "Annuler la fusion et la refaire : rerere résout seul"
  - title: "Rebaser docs/readme sur main et résoudre le conflit"
  - title: "Résoudre le conflit de feature/log-level avec git mergetool"
  - title: "Vérifier l'état final avec les commandes de la section Vérification"
quiz:
  - q: "Pendant un git rebase main lancé depuis ta branche, que désigne --ours ?"
    options: ["Ton commit en cours de rejeu", "La version de la nouvelle base (main et les commits déjà rejoués)", "La base commune", "Le dépôt distant"]
    answer: 1
    explain: "Le rebase se place sur main puis rejoue tes commits. HEAD, donc ours, c'est la base en construction. Ton commit est theirs. C'est l'inverse du merge."
  - q: "Que fait rerere quand il reconnaît un conflit déjà résolu ?"
    options: ["Il crée le commit automatiquement", "Il applique la résolution enregistrée dans le répertoire de travail ; tu vérifies puis tu fais git add", "Il annule la fusion", "Il pousse la résolution sur le serveur"]
    answer: 1
    explain: "Par défaut rerere réécrit le fichier mais le laisse en conflit dans l'index pour que tu valides. rerere.autoUpdate=true fait aussi le git add."
  - q: "Tu es perdu au milieu d'une fusion conflictuelle. Quelle commande revient exactement à l'état d'avant ?"
    options: ["git reset --soft HEAD~1", "git merge --abort", "git restore .", "git commit --amend"]
    answer: 1
    explain: "git merge --abort restaure l'état d'avant la fusion. Pour un rebase, l'équivalent est git rebase --abort."
  - q: "Pourquoi configurer merge.conflictStyle à zdiff3 ?"
    options: ["Pour éviter les conflits", "Pour afficher aussi la version de la base commune entre les deux côtés", "Pour résoudre automatiquement", "Pour compresser les marqueurs"]
    answer: 1
    explain: "Voir la base permet de comprendre ce que chaque côté a changé, et donc de combiner les intentions au lieu de choisir un côté au hasard."
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git — Fusions avancées"
    url: "https://git-scm.com/book/fr/v2/Utilitaires-Git-Fusion-avanc%C3%A9e"
  - title: "Pro Git — Rerere"
    url: "https://git-scm.com/book/fr/v2/Utilitaires-Git-Rerere"
  - title: "Documentation git-mergetool"
    url: "https://git-scm.com/docs/git-mergetool"
videos:
  - title: "Résoudre un conflit Git (recherche)"
    url: "https://www.youtube.com/results?search_query=r%C3%A9soudre+conflit+git+merge+rebase"
    lang: fr
  - title: "Resolve git merge conflicts in VS Code (search)"
    url: "https://www.youtube.com/results?search_query=resolve+git+merge+conflicts+vscode+merge+editor"
    lang: en
---

## Contexte

Un conflit n'est pas une erreur : c'est Git qui te demande une décision qu'il ne peut pas prendre seul, parce que deux branches ont modifié la même zone d'un fichier. Tu vas travailler sur un dépôt fabriqué par un script, avec quatre branches :

| Branche | Modifie | Conflit attendu avec main |
|---|---|---|
| `feature/port` | `port` et `backend` dans `app.conf` | Oui, sur `port` |
| `docs/readme` | La section « Lancer » du README, puis ajoute CONTRIBUTING.md | Oui, pendant le rebase |
| `feature/log-level` | `level` dans `app.conf` | Oui, sur `level` |

## Étape 1 — Générer le dépôt

Crée le script hors du futur dépôt :

```bash
mkdir -p ~/labs && cat > ~/labs/mk-conflits.sh <<'SCRIPT'
#!/usr/bin/env bash
# Fabrique un dépôt avec des branches en conflit. Usage : mk-conflits.sh [dossier]
set -euo pipefail
LAB="${1:-$HOME/labs/git-conflits}"
rm -rf "$LAB" && mkdir -p "$LAB" && cd "$LAB"
git init -q -b main
git config user.name "Lab MechOps"
git config user.email "lab@mechops.local"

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
EOF
cat > README.md <<'EOF'
# relay

Petite API de démonstration.

## Lancer

python -m relay
EOF
git add . && git commit -qm "chore: initial config and readme"

# feature/port : change le port et le backend
git switch -qc feature/port
sed -i.bak 's/^port = 8080/port = 9000/' app.conf
git commit -qam "feat: listen on port 9000"
sed -i.bak 's/^backend = memory/backend = postgres/' app.conf
git commit -qam "feat: use postgres backend"

# feature/log-level : passe les logs en debug
git switch -q main && git switch -qc feature/log-level
sed -i.bak 's/^level = info/level = debug/' app.conf
git commit -qam "chore: debug logs"

# docs/readme : réécrit la commande de lancement, puis ajoute un fichier
git switch -q main && git switch -qc docs/readme
sed -i.bak 's/^python -m relay$/PORT=8080 python -m relay/' README.md
git commit -qam "docs: document PORT variable"
printf '# Contribuer\n\nOuvre une PR depuis une branche courte.\n' > CONTRIBUTING.md
git add CONTRIBUTING.md && git commit -qm "docs: add CONTRIBUTING"

# main avance de son côté
git switch -q main
sed -i.bak 's/^port = 8080/port = 8081/' app.conf
sed -i.bak 's/^level = info/level = warning/' app.conf
git commit -qam "fix: port 8081 and quieter logs"
sed -i.bak 's/^python -m relay$/pip install -r requirements.txt \&\& python -m relay/' README.md
git commit -qam "docs: install dependencies before running"
rm -f ./*.bak
echo "Dépôt prêt dans $LAB"
SCRIPT
chmod +x ~/labs/mk-conflits.sh
~/labs/mk-conflits.sh
cd ~/labs/git-conflits
git log --oneline --graph --all
```

Configure le dépôt pour la suite :

```bash
git config rerere.enabled true          # enregistre et rejoue les résolutions
git config merge.conflictStyle zdiff3   # affiche la base commune dans les marqueurs
```

> [!NOTE]
> `zdiff3` existe depuis Git 2.35. Sur une version plus ancienne, utilise `diff3`, qui affiche la même information de façon un peu plus verbeuse.

## Étape 2 — Conflit de merge

```bash
git switch main
git merge feature/port
# Auto-merging app.conf
# CONFLICT (content): Merge conflict in app.conf
# Recorded preimage for 'app.conf'
# Automatic merge failed; fix conflicts and then commit the result.
git status
```

La ligne `Recorded preimage` vient de rerere : il mémorise la forme du conflit. Inspecte le terrain avant de toucher quoi que ce soit :

```bash
git diff --name-only --diff-filter=U    # fichiers en conflit
git diff                                 # diff « combiné » des deux côtés
git log --merge --oneline                # commits des deux côtés qui touchent les fichiers en conflit
git ls-files -s app.conf                 # trois entrées : étapes 1 (base), 2 (ours), 3 (theirs)
cat app.conf
```

Tu dois voir :

```text
[server]
host = 0.0.0.0
<<<<<<< HEAD
port = 8081
||||||| 1b2c3d4
port = 8080
=======
port = 9000
>>>>>>> feature/port
workers = 2

[log]
level = warning
format = text

[storage]
backend = postgres
path = /var/lib/relay
```

Lis-le comme un récit : à la base le port valait 8080 ; `main` (HEAD, *ours*) l'a passé à 8081 ; `feature/port` (*theirs*) à 9000. Le reste s'est fusionné **tout seul** : `level = warning` vient de main, `backend = postgres` vient de la branche, car ces zones n'ont été touchées que d'un seul côté.

Décision : l'équipe garde **9000**. Édite le fichier pour supprimer les trois marqueurs et ne garder que `port = 9000`, puis :

```bash
grep -c -E '^(<<<<<<<|=======|>>>>>>>|\|\|\|\|\|\|\|)' app.conf   # doit afficher 0
git add app.conf
git commit --no-edit
# Recorded resolution for 'app.conf'.
git log --oneline --graph -5
```

> [!TIP]
> Pour un fichier où tu veux un côté entier, pas besoin d'éditer : `git checkout --ours app.conf` ou `git checkout --theirs app.conf`, puis `git add`. Si tu as massacré le fichier, `git checkout --conflict=zdiff3 app.conf` recrée les marqueurs d'origine.

## Étape 3 — rerere rejoue ta résolution

Imagine que la fusion doive être refaite (branche recréée, test d'intégration, rebase d'une longue branche). Annule le commit de merge et recommence :

```bash
git reset --hard HEAD~1         # main revient avant la fusion
git merge feature/port
# CONFLICT (content): Merge conflict in app.conf
# Resolved 'app.conf' using previous resolution.
grep '^port' app.conf           # port = 9000, sans marqueurs
git diff --staged --stat        # rien d'indexé pour app.conf : à toi de valider
git add app.conf
git commit --no-edit
```

Git signale encore le conflit, mais le fichier contient déjà ta résolution. Tu vérifies, tu indexes, tu commites. Les résolutions sont stockées dans `.git/rr-cache` :

```bash
ls .git/rr-cache/
git rerere status    # vide quand tout est commité
```

> [!WARNING]
> rerere peut rejouer une résolution qui n'a plus de sens dans un nouveau contexte. Relis toujours le résultat. Pour oublier une résolution précise pendant un conflit : `git rerere forget app.conf`.

## Étape 4 — Conflit pendant un rebase

`docs/readme` a deux commits. Tu vas les rejouer sur main pour obtenir un historique linéaire :

```bash
git switch docs/readme
git rebase main
# CONFLICT (content): Merge conflict in README.md
# error: could not apply 1a2b3c4... docs: document PORT variable
git status          # « interactive rebase in progress » / « You are currently rebasing »
cat README.md
```

```text
## Lancer

<<<<<<< HEAD
pip install -r requirements.txt && python -m relay
||||||| parent of 1a2b3c4 (docs: document PORT variable)
python -m relay
=======
PORT=8080 python -m relay
>>>>>>> 1a2b3c4 (docs: document PORT variable)
```

> [!IMPORTANT]
> Pendant un rebase, les rôles sont **inversés** par rapport au merge. Git s'est placé sur main et rejoue tes commits : **HEAD (ours) = main**, **theirs = ton commit**. Un `git checkout --theirs` garde donc ta version, pas celle de main.

Ici, il faut combiner les deux intentions : installer les dépendances **et** documenter `PORT`. Remplace le bloc en conflit par :

```text
pip install -r requirements.txt && PORT=8080 python -m relay
```

Puis continue le rebase (`GIT_EDITOR=true` évite l'ouverture de l'éditeur pour le message) :

```bash
git add README.md
GIT_EDITOR=true git rebase --continue
# Successfully rebased and updated refs/heads/docs/readme.
git log --oneline --graph --all -8
```

Le second commit (CONTRIBUTING.md) s'est rejoué sans conflit. Intègre la branche en fast-forward :

```bash
git switch main
git merge --ff-only docs/readme
```

> [!TIP]
> Au milieu d'un rebase : `git rebase --abort` revient à l'état initial, `git rebase --skip` abandonne le commit en cours. `git status` te rappelle toujours où tu en es.

## Étape 5 — Utiliser un outil de fusion

Configure un outil graphique ou en terminal. Choisis **une** des deux options :

```bash
# Option A : VS Code (son éditeur de fusion à trois panneaux)
git config --global merge.tool vscode
git config --global mergetool.vscode.cmd 'code --wait --merge "$REMOTE" "$LOCAL" "$BASE" "$MERGED"'

# Option B : vimdiff, disponible partout
git config --global merge.tool vimdiff

# Dans les deux cas : ne pas laisser de fichiers .orig
git config --global mergetool.keepBackup false
```

Lance la dernière fusion :

```bash
git merge feature/log-level
git mergetool
```

`LOCAL` est main (`level = warning`), `REMOTE` est la branche (`level = debug`), `BASE` la version commune (`info`), `MERGED` le fichier à produire. Décision : garde `level = warning` en production. Dans VS Code, choisis la version courante puis clique sur *Complete Merge* et ferme l'onglet. Dans vimdiff, place-toi dans le panneau du bas, tape `:diffget LOCAL`, puis `:wqa`.

```bash
git status            # app.conf est marqué résolu par mergetool
git commit --no-edit
```

## Vérification

```bash
cd ~/labs/git-conflits
git status --short                                   # vide
grep -E '^(port|level|backend)' app.conf             # port = 9000, level = warning, backend = postgres
grep 'python -m relay' README.md                     # pip install ... && PORT=8080 python -m relay
ls CONTRIBUTING.md
grep -rc -E '^(<<<<<<<|>>>>>>>)' app.conf README.md  # 0 pour chaque fichier
git log --oneline --graph -12                        # deux commits de merge, docs linéaires
git branch --merged main                             # les trois branches apparaissent, plus main
```

<details>
<summary>Solution : contenu final attendu de app.conf</summary>

```text
[server]
host = 0.0.0.0
port = 9000
workers = 2

[log]
level = warning
format = text

[storage]
backend = postgres
path = /var/lib/relay
```

</details>

<details>
<summary>Dépannage : « You have not concluded your merge (MERGE_HEAD exists) »</summary>

Une fusion précédente est restée ouverte. Soit tu la termines (`git add` des fichiers résolus puis `git commit`), soit tu l'abandonnes avec `git merge --abort`. Pour tout recommencer à zéro, relance simplement `~/labs/mk-conflits.sh`.

</details>

<details>
<summary>Dépannage : rerere ne dit rien à l'étape 3</summary>

rerere doit être activé **avant** la première résolution, et la résolution n'est enregistrée qu'au moment du commit (« Recorded resolution »). Vérifie `git config rerere.enabled`, régénère le dépôt et reprends à l'étape 1.

</details>

<details>
<summary>Dépannage : code --wait ne fonctionne pas</summary>

La commande `code` doit être dans le PATH. Dans VS Code, ouvre la palette (`Cmd/Ctrl+Shift+P`) et lance *Shell Command: Install 'code' command in PATH*. Sous WSL, lance VS Code au moins une fois depuis le terminal Ubuntu avec `code .`.

</details>

## Pour aller plus loin

- Rejoue tout le lab avec `git config rerere.autoUpdate true` et observe la différence à l'étape 3.
- Regarde les stratégies de fusion : `git merge -X ours feature/log-level` résout automatiquement **les zones en conflit** en faveur de main, tandis que `git merge -s ours` ignore **tout** le contenu de la branche. Compare les deux résultats sur une copie du dépôt.
- Ajoute à ton `.gitconfig` global `rerere.enabled true` et `merge.conflictStyle zdiff3` : ce sont deux réglages que beaucoup d'experts activent partout.
