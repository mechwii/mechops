---
title: "Lab — Sauvetage : reflog, reset et bisect"
description: "Un script crée un dépôt sinistré : branche supprimée, reset destructeur, régression cachée parmi quarante commits. Tu récupères tout avec le reflog et trouves le coupable avec git bisect run."
track: git
order: 9
kind: lab
level: avance
duration: 60
objectives:
  - "Retrouver une branche supprimée grâce au reflog de HEAD"
  - "Annuler un reset --hard et récupérer un commit fait après l'erreur"
  - "Automatiser une recherche de régression avec git bisect run"
  - "Documenter l'enquête avec git bisect log et corriger par revert"
prerequisites:
  - git/08-reecrire-historique
environment:
  name: "Ton poste (macOS, Linux ou WSL2) avec Git et Bash"
  note: "Gratuit et hors ligne. Le dépôt est créé dans ~/labs/git-sauvetage et peut être régénéré à volonté."
tasks:
  - title: "Générer le dépôt sinistré et constater les dégâts"
  - title: "Recréer la branche feature/precieuse depuis le reflog"
  - title: "Annuler le reset --hard de main sans perdre le commit runbook"
  - title: "Écrire un script de test hors du dépôt"
  - title: "Trouver le premier commit fautif avec git bisect run"
  - title: "Corriger la régression par git revert et vérifier"
quiz:
  - q: "Une branche supprimée avec git branch -D : où retrouver ses commits ?"
    options: ["Dans le reflog de la branche supprimée", "Dans le reflog de HEAD, si tu as travaillé sur cette branche", "Sur le serveur uniquement", "Nulle part, ils sont effacés"]
    answer: 1
    explain: "Le reflog propre à la branche disparaît avec elle, mais celui de HEAD a enregistré chaque commit et chaque checkout effectués dessus."
  - q: "Après un git reset --hard HEAD~3, que vaut main@{1} ?"
    options: ["HEAD~3", "La valeur de main juste avant le reset", "Le premier commit", "origin/main"]
    answer: 1
    explain: "main@{n} est la n-ième valeur précédente de main dans son reflog. main@{1} est donc la position avant le dernier mouvement."
  - q: "Pourquoi le script de test de git bisect run est-il placé hors du dépôt ?"
    options: ["Pour aller plus vite", "Parce que bisect change de commit et qu'un script versionné pourrait différer ou ne pas exister dans les anciennes versions", "Parce que Git interdit les scripts dans le dépôt", "Pour éviter les conflits de merge"]
    answer: 1
    explain: "Le critère de test doit rester identique pendant toute la recherche. Un fichier non suivi ou hors du dépôt n'est pas modifié par les checkouts."
sources:
  - title: "Parcours Git"
    url: "https://www.stephane-robert.info/docs/developper/version/git/parcours/"
    author: "Stéphane Robert"
  - title: "Pro Git — Maintenance et récupération de données"
    url: "https://git-scm.com/book/fr/v2/Les-tripes-de-Git-Maintenance-et-r%C3%A9cup%C3%A9ration-de-donn%C3%A9es"
  - title: "Documentation git-reflog"
    url: "https://git-scm.com/docs/git-reflog"
  - title: "Documentation git-bisect"
    url: "https://git-scm.com/docs/git-bisect"
videos:
  - title: "Récupérer un commit perdu avec git reflog (recherche)"
    url: "https://www.youtube.com/results?search_query=git+reflog+r%C3%A9cup%C3%A9rer+commit+perdu"
    lang: fr
  - title: "git bisect run tutorial (search)"
    url: "https://www.youtube.com/results?search_query=git+bisect+run+tutorial"
    lang: en
---

## Contexte

Lundi matin. Un collègue a passé le week-end sur le dépôt et laissé trois catastrophes :

1. il a supprimé la branche `feature/precieuse`, qui contenait deux jours de travail jamais poussés ;
2. il a fait un `git reset --hard HEAD~3` sur `main` par erreur, puis commité un runbook par-dessus ;
3. le script `calc.sh` renvoie un résultat faux depuis « un certain temps », quelque part dans une quarantaine de commits.

Tout est récupérable. Tu vas le prouver sans jamais recloner.

## Étape 1 — Générer le dépôt sinistré

```bash
mkdir -p ~/labs && cat > ~/labs/mk-sauvetage.sh <<'SCRIPT'
#!/usr/bin/env bash
# Fabrique un dépôt « sinistré » pour le lab de sauvetage. Usage : mk-sauvetage.sh [dossier]
set -euo pipefail
LAB="${1:-$HOME/labs/git-sauvetage}"
rm -rf "$LAB" && mkdir -p "$LAB" && cd "$LAB"
git init -q -b main
git config user.name "Lab MechOps"
git config user.email "lab@mechops.local"

write_calc() {  # $1 = expression arithmétique, $2 = version
  {
    echo '#!/usr/bin/env bash'
    echo "# calc.sh - version $2"
    echo '#'
    echo '# Petite calculatrice pour les scripts d exploitation.'
    echo '#'
    echo "add() { echo \$(( $1 )); }"
    echo 'case "${1:-}" in'
    echo '  add) add "$2" "$3" ;;'
    echo '  *) echo "usage: $0 add A B" >&2; exit 2 ;;'
    echo 'esac'
  } > calc.sh
  chmod +x calc.sh
}

expr='$1 + $2'
ver="1.0"
write_calc "$expr" "$ver"
echo "Journal d'exploitation" > journal.txt
git add -A && git commit -qm "feat: initial calc.sh"

for i in $(seq 1 40); do
  if [ "$i" -eq 23 ]; then
    # La régression : un commit anodin en apparence, qui ne touche que la ligne add()
    expr='$1 + $3'
    write_calc "$expr" "$ver"
    msg="refactor: tidy calc.sh"
  elif [ $((i % 5)) -eq 0 ]; then
    ver="1.$i"
    write_calc "$expr" "$ver"
    msg="docs: bump calc.sh header to $ver"
  else
    echo "Entrée de journal $i" >> journal.txt
    msg="chore: journal entry $i"
  fi
  git add -A && git commit -qm "$msg"
  if [ "$i" -eq 10 ]; then git tag -a v1.0 -m "v1.0 stable"; fi
done

# Catastrophe 1 : travail précieux sur une branche, puis suppression
git switch -qc feature/precieuse
echo "algorithme de cache v1" > cache.txt && git add -A && git commit -qm "feat: cache algorithm draft"
echo "algorithme de cache v2, testé" > cache.txt && git commit -qam "feat: cache algorithm, tested"
git switch -q main
git branch -qD feature/precieuse

# Catastrophe 2 : trois commits importants, reset destructeur, puis un commit par-dessus
for n in 1 2 3; do
  echo "décision importante $n" > "important-$n.txt" && git add -A && git commit -qm "feat: important change $n"
done
git reset -q --hard HEAD~3
echo "Redémarrer relay : systemctl restart relay" > RUNBOOK.md
git add -A && git commit -qm "docs: add runbook"

echo "Dépôt sinistré prêt dans $LAB"
SCRIPT
chmod +x ~/labs/mk-sauvetage.sh
~/labs/mk-sauvetage.sh
cd ~/labs/git-sauvetage
```

Constate les dégâts :

```bash
git branch                       # seulement main
git log --oneline -5             # le runbook, puis des entrées de journal : plus de « important change »
ls important-*.txt               # No such file or directory
./calc.sh add 2 3                # erreur de syntaxe arithmétique au lieu de 5
git tag                          # v1.0
```

> [!NOTE]
> Tu peux relancer `~/labs/mk-sauvetage.sh` à tout moment pour repartir de zéro. Les empreintes changeront à chaque génération (les dates changent), adapte donc les commandes avec celles que **tu** vois.

## Étape 2 — Récupérer la branche supprimée

Le reflog de la branche est parti avec elle, mais celui de **HEAD** a tout vu :

```bash
git reflog | head -15
```

Cherche les lignes du type :

```text
...  HEAD@{6}: checkout: moving from feature/precieuse to main
...  HEAD@{7}: commit: feat: cache algorithm, tested
...  HEAD@{8}: commit: feat: cache algorithm draft
...  HEAD@{9}: checkout: moving from main to feature/precieuse
```

Le dernier commit de la branche est celui juste avant le retour sur main. Filtre pour aller plus vite, puis recrée la branche :

```bash
git reflog --format='%h %gs' | grep -m1 'cache algorithm, tested'
git branch feature/precieuse <empreinte>
git log --oneline main..feature/precieuse     # les deux commits de cache
git show feature/precieuse:cache.txt          # « algorithme de cache v2, testé »
```

> [!TIP]
> Le message de `git branch -D` affiche l'empreinte supprimée (`Deleted branch x (was 1a2b3c4)`). Si tu as encore cette sortie dans ton terminal, c'est la voie la plus rapide.

## Étape 3 — Annuler le reset destructeur

Regarde le reflog de **main** cette fois :

```bash
git reflog show main | head -6
```

```text
...  main@{0}: commit: docs: add runbook
...  main@{1}: reset: moving to HEAD~3
...  main@{2}: commit: feat: important change 3
...  main@{3}: commit: feat: important change 2
```

`main@{2}` est l'état d'avant le reset. Problème : le runbook a été commité **après** le reset, sur l'ancienne base. Un `reset --hard main@{2}` le ferait disparaître à son tour. La bonne séquence :

```bash
RUNBOOK=$(git rev-parse main)            # mémorise le commit runbook
git reset --hard main@{2}                # main retrouve les trois commits importants
git cherry-pick "$RUNBOOK"               # et on y rejoue le runbook
git log --oneline -5
ls important-*.txt RUNBOOK.md
```

> [!IMPORTANT]
> Avant toute manœuvre risquée, pose une branche de sauvegarde : `git branch backup-avant-sauvetage`. Elle ne coûte rien et te permet de recommencer si tu te trompes de numéro dans le reflog. Supprime-la à la fin.

## Étape 4 — Préparer le test de régression

Le comportement attendu est simple : `./calc.sh add 2 3` doit afficher `5`. Écris le test **hors du dépôt** :

```bash
cat > ~/labs/check-add.sh <<'EOF'
#!/usr/bin/env bash
# Code 0 si calc.sh additionne correctement, 1 sinon, 125 si non testable
[ -x ./calc.sh ] || exit 125
[ "$(./calc.sh add 2 3 2>/dev/null)" = "5" ]
EOF
chmod +x ~/labs/check-add.sh

~/labs/check-add.sh; echo "code: $?"       # 1 : main est cassée
git stash list                              # doit être vide avant un bisect
git status --short                          # idem : répertoire propre
```

Vérifie que le tag `v1.0` est bien sain, sinon bisect partirait d'une hypothèse fausse :

```bash
git switch --detach v1.0 -q && ~/labs/check-add.sh; echo "v1.0 code: $?"   # 0
git switch -q main
```

## Étape 5 — Lancer git bisect run

```bash
git bisect start main v1.0          # d'abord le mauvais, puis le bon
git bisect run ~/labs/check-add.sh
```

Git enchaîne les tests seul. Environ cinq étapes plus tard :

```text
a7b8c9d is the first bad commit
commit a7b8c9d...
    refactor: tidy calc.sh

 calc.sh | 2 +-
bisect found first bad commit
```

Conserve la trace de l'enquête, examine le coupable, puis termine :

```bash
git bisect log > ~/labs/bisect.log
git show refs/bisect/bad               # $1 + $2 est devenu $1 + $3
git bisect reset                        # retour sur main
```

> [!TIP]
> Pendant un bisect manuel, `git bisect visualize --oneline` affiche les commits encore suspects. Si un commit ne compile pas pour une raison sans rapport, `git bisect skip` l'écarte.

## Étape 6 — Corriger proprement

`main` est une branche partagée : on ne réécrit pas, on reverte.

```bash
BAD=$(grep -o 'first bad commit: \[[0-9a-f]*' ~/labs/bisect.log | grep -o '[0-9a-f]*$')
git show --stat "$BAD"
git revert --no-edit "$BAD"
./calc.sh add 2 3                       # 5
```

Le revert inverse la modification de `calc.sh` faite par ce commit. Les commits suivants n'ont touché que l'en-tête de version (quatre lignes plus haut) et le journal : il n'y a donc pas de conflit.

<details>
<summary>Si le revert produit un conflit</summary>

Ce n'est pas le cas avec le script fourni, mais c'est fréquent en vrai. Ouvre `calc.sh`, garde l'en-tête de version la plus récente et rétablis la ligne `add() { echo $(( $1 + $2 )); }`, puis `git add calc.sh && git revert --continue`. Une alternative honnête est un commit `fix:` qui corrige directement la ligne, avec un message qui cite l'empreinte trouvée par bisect.

</details>

## Vérification

```bash
cd ~/labs/git-sauvetage
git log --oneline main..feature/precieuse | wc -l          # 2
git ls-files | grep -c '^important-'                        # 3
git log --oneline -1 --grep 'add runbook'                    # présent
./calc.sh add 2 3                                            # 5
~/labs/check-add.sh && echo "test OK"
grep 'first bad commit' ~/labs/bisect.log                    # le commit refactor: tidy calc.sh
git log --oneline -1                                         # Revert "refactor: tidy calc.sh"
git bisect log 2>&1 | head -1                                # « not bisecting » : bisect bien terminé
```

<details>
<summary>Solution complète (empreintes à adapter)</summary>

```bash
cd ~/labs/git-sauvetage
git branch backup-avant-sauvetage
# 1. Branche supprimée
SHA=$(git reflog --format='%h %gs' | grep -m1 'cache algorithm, tested' | cut -d' ' -f1)
git branch feature/precieuse "$SHA"
# 2. Reset destructeur
RUNBOOK=$(git rev-parse main)
git reset --hard main@{2}
git cherry-pick "$RUNBOOK"
# 3. Régression
git bisect start main v1.0
git bisect run ~/labs/check-add.sh
git bisect log > ~/labs/bisect.log
BAD=$(git rev-parse refs/bisect/bad)
git bisect reset
git revert --no-edit "$BAD"
git branch -D backup-avant-sauvetage
```

</details>

<details>
<summary>Dépannage : main@{2} ne pointe pas sur « important change 3 »</summary>

Chaque commande qui déplace main ajoute une entrée : si tu as déjà fait un essai, les numéros ont glissé. Relis `git reflog show main` et repère l'entrée `commit: feat: important change 3` : utilise son empreinte plutôt que la notation `@{n}`. En cas de doute, régénère le dépôt.

</details>

<details>
<summary>Dépannage : bisect accuse un commit « chore: journal entry »</summary>

Ton script de test dépend probablement d'un état local : fichier non commité, script placé dans le dépôt, mauvais répertoire courant. `git bisect run` lance le script depuis la racine du dépôt. Fais `git bisect reset`, vérifie `git status`, teste le script sur `v1.0` (doit renvoyer 0) et sur `main` (doit renvoyer 1), puis recommence.

</details>

## Pour aller plus loin

- Simule une perte **sans reflog** : `git reflog expire --expire=now --all`, puis retrouve les commits de cache avec `git fsck --unreachable --no-reflogs`. Termine par `git gc --prune=now` et constate qu'ils ont cette fois disparu.
- Récupère un stash supprimé par erreur (`git stash drop`) : l'empreinte est affichée au moment du drop, et `git fsck --unreachable | grep commit` permet de le retrouver.
- Utilise des termes personnalisés pour un bisect qui ne cherche pas un bug : `git bisect start --term-old=lent --term-new=rapide`.
