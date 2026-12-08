---
title: "Le shell sans magie : flux, redirections, expansions et quoting"
description: "Comprendre ce que Bash fait de ta ligne avant d'exécuter quoi que ce soit : flux standard, redirections, pipes, expansions et règles de quoting qui évitent les bugs."
track: bash
order: 1
kind: lesson
level: fondamental
duration: 40
objectives:
  - "Rediriger stdout et stderr séparément ou ensemble, dans le bon ordre"
  - "Enchaîner des commandes avec des pipes et lire leur code de retour"
  - "Prévoir le résultat des expansions (globbing, accolades, variables, substitution)"
  - "Choisir entre guillemets simples, doubles et absence de guillemets"
prerequisites:
  - "linux/02-lab-premiers-pas"
sources:
  - title: "Parcours Linux (shell et scripting)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "GNU Bash Reference Manual — Shell Expansions"
    url: "https://www.gnu.org/software/bash/manual/html_node/Shell-Expansions.html"
  - title: "GNU Bash Reference Manual — Redirections"
    url: "https://www.gnu.org/software/bash/manual/html_node/Redirections.html"
  - title: "The Linux Command Line (livre gratuit)"
    url: "https://linuxcommand.org/tlcl.php"
videos:
  - title: "Redirections et pipes sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+bash+redirection+pipe"
    channel: "Xavki"
    lang: fr
  - title: "Bash quoting and expansions explained (search)"
    url: "https://www.youtube.com/results?search_query=bash+quoting+expansion+explained"
    lang: en
quiz:
  - q: "Que fait `cmd 2>&1 > out.log` ?"
    options: ["stdout et stderr vont dans out.log", "stdout va dans out.log, stderr reste sur le terminal", "stderr va dans out.log, stdout sur le terminal", "Erreur de syntaxe"]
    answer: 1
    explain: "Les redirections sont lues de gauche à droite. `2>&1` copie la destination actuelle de stdout (le terminal) vers stderr, puis `> out.log` ne change que stdout. Il faut écrire `> out.log 2>&1`."
  - q: "Que renvoie `echo '$HOME'` ?"
    options: ["Le chemin de ton répertoire personnel", "La chaîne littérale $HOME", "Une chaîne vide", "Une erreur"]
    answer: 1
    explain: "Entre guillemets simples, aucune expansion n'a lieu. Il faut des guillemets doubles pour que `$HOME` soit remplacé."
  - q: "Dans un dossier vide, que donne `echo *.log` par défaut dans Bash ?"
    options: ["Rien", "Une erreur « no match »", "La chaîne littérale *.log", "Tous les fichiers du dossier parent"]
    answer: 2
    explain: "Sans correspondance, Bash laisse le motif tel quel (sauf si `nullglob` ou `failglob` sont activés). C'est une source classique de bugs dans les boucles."
  - q: "Pourquoi écrire `rm -- \"$f\"` plutôt que `rm $f` ?"
    options: ["C'est plus rapide", "Pour éviter le découpage en mots, le globbing et un nom commençant par un tiret", "Parce que rm exige des guillemets", "Pour activer le mode verbeux"]
    answer: 1
    explain: "Sans guillemets, un nom avec espaces devient plusieurs arguments et un `*` est développé. Le `--` marque la fin des options, donc un fichier nommé `-rf` n'est pas pris pour une option."
---

## Le problème de départ

Tu tapes `rm $fichier` dans un script et tu supprimes trois fichiers au lieu d'un. Tu rediriges les logs d'un cron et le fichier reste vide alors que la commande a affiché des erreurs. Ces deux incidents ont la même cause : **le shell transforme ta ligne avant de lancer la commande**, et tu ne savais pas comment.

Bash n'est pas qu'un lanceur de programmes. C'est un interpréteur qui lit ta ligne, la découpe, la développe, branche les flux, puis seulement exécute. Comprendre cet ordre, c'est ce qui sépare celui qui « essaie des trucs » de celui qui sait ce qui va se passer.

## Trois flux par processus

Tout processus Unix démarre avec trois descripteurs de fichiers ouverts :

| Descripteur | Nom | Par défaut | Usage |
|---|---|---|---|
| 0 | stdin | clavier | données en entrée |
| 1 | stdout | terminal | résultat normal |
| 2 | stderr | terminal | erreurs et diagnostics |

Séparer stdout et stderr est volontaire : tu peux envoyer le résultat dans un fichier ou un autre programme tout en voyant les erreurs à l'écran. Un bon outil en ligne de commande respecte cette convention, et tes scripts aussi devront le faire.

```bash
ls /etc/hostname /nexiste/pas
# /etc/hostname                         <- stdout
# ls: cannot access '/nexiste/pas': ... <- stderr
ls /etc/hostname /nexiste/pas > ok.txt  # seul stderr reste à l'écran
```

## Redirections

```bash
cmd > fichier        # stdout écrase le fichier
cmd >> fichier       # stdout ajoute à la fin
cmd 2> erreurs.log   # stderr seul
cmd > all.log 2>&1   # stdout ET stderr dans all.log (forme portable)
cmd &> all.log       # raccourci Bash équivalent
cmd 2>/dev/null      # jeter les erreurs
cmd < entree.txt     # stdin depuis un fichier
```

La notation `2>&1` signifie « fais pointer le descripteur 2 là où pointe **actuellement** le descripteur 1 ». Les redirections sont traitées **de gauche à droite**, d'où le piège :

```bash
cmd > out.log 2>&1   # correct : stdout -> fichier, puis stderr -> même endroit
cmd 2>&1 > out.log   # faux : stderr -> terminal (ancienne cible de stdout), puis stdout -> fichier
```

Deux redirections d'entrée très utiles en script :

```bash
# here-document : un bloc de texte envoyé sur stdin
cat <<EOF > /tmp/app.conf
port=8080
host=$(hostname)
EOF

# here-string : une seule chaîne sur stdin
tr 'a-z' 'A-Z' <<< "bonjour"
```

> [!TIP]
> `<<'EOF'` (délimiteur entre guillemets) désactive les expansions dans le bloc. Indispensable quand tu génères un script qui contient lui-même des `$`.

## Pipes et codes de retour

Le pipe `|` relie le stdout d'une commande au stdin de la suivante. Les commandes tournent **en parallèle**, chacune dans son propre processus :

```bash
ps aux | grep nginx | wc -l
```

Chaque commande renvoie un **code de retour** : `0` pour succès, autre chose pour échec. `$?` contient celui de la dernière commande. Dans un pipeline, `$?` ne reflète que la **dernière** commande :

```bash
false | true; echo $?            # 0 : l'échec de false est masqué
false | true; echo "${PIPESTATUS[@]}"   # 1 0 : le détail par commande
set -o pipefail; false | true; echo $?  # 1
```

Les opérateurs `&&` et `||` exploitent ces codes : `mkdir -p /srv/app && cd /srv/app` ne change de dossier que si la création a réussi. `grep -q motif f || echo "absent"` affiche un message seulement en cas d'échec.

Le pipe ne transporte que stdout. Pour faire passer aussi stderr, utilise `cmd 2>&1 | less` ou le raccourci Bash `cmd |& less`.

## L'ordre des expansions

Avant d'exécuter, Bash applique ces étapes, dans cet ordre :

```text
1. expansion des accolades       {a,b}  {1..5}
2. tilde                         ~  ~alice
3. paramètres et variables       $VAR  ${VAR:-defaut}
   substitution de commande      $(cmd)
   arithmétique                  $((1+2))
4. découpage en mots             (sur les résultats NON entre guillemets)
5. globbing                      *  ?  [abc]
6. suppression des guillemets
```

### Accolades

Elles génèrent du texte, sans regarder le disque :

```bash
echo app-{dev,staging,prod}.conf   # app-dev.conf app-staging.conf app-prod.conf
mkdir -p projet/{src,tests,docs}
echo {01..05}                      # 01 02 03 04 05
cp nginx.conf{,.bak}               # cp nginx.conf nginx.conf.bak
```

### Variables et paramètres

```bash
nom="relay"
echo "${nom}-v2"                 # accolades pour délimiter le nom
echo "${PORT:-8080}"             # valeur par défaut si vide ou non définie
echo "${DB_URL:?variable requise}"  # erreur et arrêt si absente
fichier="/var/log/app/access.log"
echo "${fichier##*/}"            # access.log (supprime le plus long préfixe */)
echo "${fichier%/*}"             # /var/log/app (supprime le plus court suffixe /*)
echo "${fichier%.log}.gz"        # /var/log/app/access.gz
echo "${#nom}"                   # 5 : longueur
```

### Substitution de commande et arithmétique

```bash
today=$(date +%F)
echo "Sauvegarde du $today, $(nproc) CPU"
echo $(( 1024 * 4 ))
```

Préfère `$(...)` aux backquotes : c'est lisible et ça s'imbrique sans échappement.

### Globbing

Le shell développe les motifs **à partir des fichiers existants** : `*` (n'importe quelle suite), `?` (un caractère), `[0-9]` (une classe). Les fichiers cachés ne sont pas inclus par `*`. S'il n'y a aucune correspondance, Bash laisse le motif littéral, sauf avec `shopt -s nullglob` (motif remplacé par rien) ou `shopt -s failglob` (erreur).

```bash
ls /var/log/*.log
shopt -s globstar; ls **/*.yaml    # récursif
```

> [!WARNING]
> Le globbing et les regex ne sont pas la même chose. Dans `ls *.log`, `*` veut dire « n'importe quoi » ; dans `grep 'a*'`, il veut dire « zéro ou plusieurs a ». Mets toujours le motif d'un `grep` ou d'un `find -name` entre guillemets pour que le shell ne le développe pas avant.

## Quoting : la règle qui évite 80 % des bugs

| Forme | Expansions | Découpage et globbing |
|---|---|---|
| `'texte'` | aucune | non |
| `"texte"` | `$var`, `$(cmd)`, `$((…))`, `\` partiel | non |
| sans guillemets | toutes | **oui** |

Démonstration du découpage en mots :

```bash
f="mon rapport.txt"
touch "$f"
ls $f      # ls reçoit 2 arguments : "mon" et "rapport.txt" -> erreur
ls "$f"    # 1 argument : correct
```

Règle de praticien : **mets des guillemets doubles autour de chaque expansion** (`"$var"`, `"$(cmd)"`, `"${tab[@]}"`), sauf si tu veux explicitement le découpage. Pour itérer sur des fichiers, laisse le glob nu et cite la variable :

```bash
for f in /var/log/*.log; do
  [[ -e "$f" ]] || continue     # protège du cas « aucun fichier »
  gzip -k -- "$f"
done
```

`$'...'` (ANSI-C quoting) interprète les séquences comme `\n` ou `\t` : `IFS=$'\n'`.

## Voir ce que voit Bash

Deux outils pour arrêter de deviner :

```bash
set -x                      # affiche chaque commande après expansion
cp nginx.conf{,.bak}
# + cp nginx.conf nginx.conf.bak
set +x

printf '[%s]\n' $f          # un crochet par argument : révèle le découpage
type ls cd ll               # alias, builtin ou binaire ?
```

## À retenir

- Trois flux : stdin (0), stdout (1), stderr (2). Les redirections se lisent de gauche à droite : `> f 2>&1`, jamais l'inverse.
- `$?` ne donne que le code de la dernière commande d'un pipe ; utilise `PIPESTATUS` ou `set -o pipefail`.
- Ordre des expansions : accolades, tilde, variables/substitution/arithmétique, découpage en mots, globbing, suppression des guillemets.
- Guillemets doubles autour de toute expansion ; guillemets simples pour du texte littéral.
- `set -x` et `printf '[%s]\n'` montrent exactement ce que la commande reçoit.
