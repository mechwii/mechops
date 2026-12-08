---
title: "La boîte à outils texte : grep, sed, awk et leurs amis"
description: "Chercher, filtrer, transformer et agréger du texte avec grep, sed, awk, cut, sort, uniq, tr, wc, xargs, find et tee, et les combiner en pipelines fiables."
track: bash
order: 2
kind: lesson
level: fondamental
duration: 45
objectives:
  - "Écrire des expressions régulières étendues avec grep -E"
  - "Remplacer et supprimer des lignes avec sed sans casser un fichier"
  - "Agréger des colonnes avec awk (sommes, moyennes, regroupements)"
  - "Composer find, xargs, sort et uniq pour traiter des milliers de fichiers"
prerequisites:
  - "bash/01-shell-fondamentaux"
sources:
  - title: "Parcours Linux (outils en ligne de commande)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "GNU grep manual"
    url: "https://www.gnu.org/software/grep/manual/grep.html"
  - title: "GNU sed manual"
    url: "https://www.gnu.org/software/sed/manual/sed.html"
  - title: "The GNU Awk User's Guide"
    url: "https://www.gnu.org/software/gawk/manual/gawk.html"
videos:
  - title: "awk et sed pour les sysadmins (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+awk+sed"
    channel: "Xavki"
    lang: fr
  - title: "Learning awk is essential for Linux users (search)"
    url: "https://www.youtube.com/results?search_query=learning+awk+linux+tutorial"
    lang: en
quiz:
  - q: "Pourquoi `sort | uniq -c` et pas `uniq -c` seul ?"
    options: ["uniq ne compte que les lignes vides", "uniq ne fusionne que les doublons adjacents", "sort ajoute des numéros de ligne", "uniq -c n'existe pas"]
    answer: 1
    explain: "uniq compare chaque ligne à la précédente uniquement. Sans tri préalable, deux occurrences séparées sont comptées à part."
  - q: "Que fait `awk -F: '$3 >= 1000 {print $1}' /etc/passwd` ?"
    options: ["Affiche les lignes 1000 et suivantes", "Affiche le nom des comptes dont l'UID est au moins 1000", "Compte les utilisateurs", "Affiche le troisième champ des 1000 premières lignes"]
    answer: 1
    explain: "-F: fixe le séparateur, $3 est l'UID et $1 le nom. Sur la plupart des distributions, les comptes humains commencent à l'UID 1000."
  - q: "Pourquoi préférer `find . -name '*.log' -print0 | xargs -0 rm` à `find . -name '*.log' | xargs rm` ?"
    options: ["C'est plus rapide", "Les noms contenant espaces ou retours à la ligne sont traités correctement", "xargs exige -0", "Pour supprimer aussi les dossiers"]
    answer: 1
    explain: "Par défaut xargs découpe sur les blancs. Avec -print0 / -0, le séparateur est le caractère NUL, qui ne peut pas apparaître dans un nom de fichier."
  - q: "Quelle option de grep affiche seulement la partie qui correspond au motif ?"
    options: ["-v", "-c", "-o", "-l"]
    answer: 2
    explain: "-o (only-matching) imprime chaque correspondance sur sa propre ligne. -v inverse, -c compte, -l liste les fichiers."
---

## Le problème de départ

Un serveur produit des gigaoctets de logs, de CSV, de sorties de commandes. Ouvrir tout ça dans un éditeur n'est pas une option, et écrire un programme Python pour chaque question non plus. La philosophie Unix propose autre chose : **des petits outils qui font une seule chose et qui se branchent par des pipes**. Avec une douzaine de commandes, tu réponds en une ligne à la plupart des questions d'exploitation.

Pour tous les exemples, crée ce fichier :

```bash
cat > ventes.csv <<'EOF'
date,ville,produit,quantite,prix
2025-03-01,Paris,clavier,3,49.90
2025-03-01,Lyon,souris,10,19.90
2025-03-02,Paris,souris,4,19.90
2025-03-02,Geneve,ecran,1,229.00
2025-03-03,Lyon,clavier,2,49.90
2025-03-03,Paris,ecran,2,229.00
EOF
```

## grep : trouver des lignes

```bash
grep Paris ventes.csv              # lignes contenant Paris
grep -i paris ventes.csv           # insensible à la casse
grep -v '^date' ventes.csv         # inverse : tout sauf l'en-tête
grep -c Lyon ventes.csv            # nombre de lignes correspondantes
grep -n ecran ventes.csv           # avec numéros de ligne
grep -rn 'listen' /etc/nginx/      # récursif dans un dossier
grep -l 'TODO' *.sh                # seulement le nom des fichiers
grep -A2 -B1 'ERROR' app.log       # 2 lignes après, 1 avant (contexte)
```

### Les expressions régulières

`grep` utilise par défaut les regex **basiques** (BRE), où `+`, `?`, `|` et `()` doivent être échappés. Prends l'habitude de `grep -E` (regex **étendues**) :

| Motif | Sens |
|---|---|
| `^` / `$` | début / fin de ligne |
| `.` | n'importe quel caractère |
| `*` `+` `?` | 0 ou plus, 1 ou plus, 0 ou 1 |
| `{3}` `{2,5}` | répétition exacte, intervalle |
| `[0-9]` `[^,]` | classe, classe négative |
| `(a\|b)` | alternative et groupe |
| `\b` | frontière de mot (GNU) |

```bash
grep -E '^2025-03-0[12],' ventes.csv           # les deux premiers jours
grep -Eo '([0-9]{1,3}\.){3}[0-9]{1,3}' auth.log | sort -u   # extraire des IPv4
grep -E ' (4|5)[0-9]{2} ' access.log           # codes HTTP 4xx et 5xx
grep -F '1.2.3.4' access.log                   # chaîne fixe : pas de regex, plus rapide
```

> [!TIP]
> `-o` n'affiche que la partie qui correspond : c'est la façon la plus simple d'**extraire** une valeur d'une ligne. `-q` n'affiche rien et sert uniquement pour le code de retour dans un `if`.

## cut, tr, wc : découper et compter

```bash
cut -d, -f2 ventes.csv              # 2e colonne
cut -d, -f1,3 ventes.csv            # colonnes 1 et 3
cut -c1-10 ventes.csv               # 10 premiers caractères
tr ',' '\t' < ventes.csv            # remplace les virgules par des tabulations
tr -d '\r' < windows.txt > unix.txt # supprime les CR de fin de ligne Windows
tr -s ' ' < f.txt                   # compresse les espaces répétés
echo "Relay" | tr 'a-z' 'A-Z'
wc -l ventes.csv                    # lignes ; -w mots ; -c octets
```

`cut` ne sait gérer qu'un séparateur d'un seul caractère et ne fusionne pas les espaces multiples. Pour la sortie de `ps` ou `df`, passe directement à `awk`.

## sort et uniq : classer et dédoublonner

```bash
cut -d, -f2 ventes.csv | tail -n +2 | sort | uniq -c | sort -rn
#   3 Paris
#   2 Lyon
#   1 Geneve
sort -t, -k4,4n ventes.csv          # tri numérique sur la colonne 4
sort -t, -k5,5nr -k2,2 ventes.csv   # prix décroissant, puis ville
du -sh /var/log/* | sort -h         # tri des tailles « humaines » (K, M, G)
sort -u fichier                     # trié et unique
```

Le motif `sort | uniq -c | sort -rn | head` est **le** top-N du shell. Retiens-le par cœur.

## sed : éditer un flux

`sed` lit ligne par ligne et applique des commandes. La plus courante est la substitution `s/motif/remplacement/drapeaux` :

```bash
sed 's/Geneve/Genève/' ventes.csv           # première occurrence par ligne
sed 's/,/;/g' ventes.csv                    # toutes les occurrences (g)
sed -n '2,4p' ventes.csv                    # n'affiche que les lignes 2 à 4
sed '1d' ventes.csv                         # supprime l'en-tête
sed '/^#/d; /^$/d' nginx.conf               # supprime commentaires et lignes vides
sed -E 's/([0-9]{4})-([0-9]{2})-([0-9]{2})/\3\/\2\/\1/' ventes.csv   # date AAAA-MM-JJ -> JJ/MM/AAAA
sed 's|/var/www|/srv/www|g' site.conf       # autre délimiteur quand le motif contient des /
```

Pour modifier un fichier en place, `-i` réécrit le fichier :

```bash
sed -i.bak 's/^PermitRootLogin .*/PermitRootLogin no/' /etc/ssh/sshd_config
```

> [!WARNING]
> `sed -i` n'a pas la même syntaxe partout : GNU accepte `-i` seul, BSD/macOS exige un argument (`-i ''`). La forme `-i.bak` (suffixe collé) fonctionne sur les deux et garde une copie de secours. Teste toujours sans `-i` d'abord.

## awk : un mini-langage pour les colonnes

`awk` découpe chaque ligne en champs `$1`, `$2`… (`$0` est la ligne entière, `NF` le nombre de champs, `NR` le numéro de ligne). Un programme awk est une liste de `motif { action }` :

```bash
awk -F, 'NR > 1 {print $2, $4 * $5}' ventes.csv          # ville et chiffre d'affaires de la ligne
awk -F, 'NR > 1 && $2 == "Paris"' ventes.csv             # motif seul : imprime la ligne
awk -F, 'NR > 1 {ca += $4 * $5} END {printf "%.2f\n", ca}' ventes.csv   # total
```

Les **tableaux associatifs** font d'awk un outil d'agrégation :

```bash
# chiffre d'affaires par ville
awk -F, 'NR > 1 {ca[$2] += $4 * $5}
         END {for (v in ca) printf "%-8s %8.2f\n", v, ca[v]}' ventes.csv | sort -k2 -rn

# moyenne de la colonne 4
awk -F, 'NR > 1 {s += $4; n++} END {print s / n}' ventes.csv

# colonnes séparées par des espaces multiples : awk gère tout seul
df -h | awk 'NR > 1 && $5+0 > 80 {print $6, $5}'   # partitions remplies à plus de 80 %
```

`$5+0` force la conversion numérique de `85%` en `85`. Tu peux passer des variables du shell avec `-v` : `awk -v seuil="$SEUIL" '$5+0 > seuil'`.

## find : sélectionner des fichiers

```bash
find /var/log -name '*.log' -type f                 # par nom
find . -type f -size +100M                          # plus de 100 Mo
find /tmp -type f -mtime +7                         # modifiés il y a plus de 7 jours
find . -type d -empty                               # dossiers vides
find /etc -newer /etc/hostname -type f              # plus récents qu'un fichier
find /srv -name '*.tmp' -mtime +2 -delete           # supprime (vérifie d'abord sans -delete)
find . -name '*.sh' -exec shellcheck {} +           # {} + : un seul appel avec tous les fichiers
```

## xargs : transformer des lignes en arguments

Certaines commandes n'acceptent pas stdin mais des arguments. `xargs` fait le pont :

```bash
find . -name '*.log' -print0 | xargs -0 gzip              # sûr avec espaces
cat hosts.txt | xargs -I{} ssh {} uptime                   # une commande par ligne
find . -name '*.png' -print0 | xargs -0 -P4 -n10 optipng   # 4 processus en parallèle, 10 fichiers par appel
```

## tee : voir et enregistrer

`tee` écrit son entrée à la fois sur stdout et dans un fichier. Deux usages fréquents :

```bash
./deploy.sh 2>&1 | tee -a deploy.log        # suivre à l'écran et garder une trace
echo "10.0.0.5 db" | sudo tee -a /etc/hosts # écrire dans un fichier root
```

Le second contourne le piège `sudo echo ... >> /etc/hosts`, qui échoue parce que la redirection est faite par **ton** shell, sans privilèges.

## Composer un pipeline

Construis toujours un pipeline **pas à pas**, en ajoutant une commande à la fois et en regardant la sortie avec `head` :

```bash
# Les 5 IP qui ont le plus échoué en SSH
sudo journalctl -u ssh --since today 2>/dev/null \
  | grep 'Failed password' \
  | grep -Eo 'from ([0-9.]+)' \
  | awk '{print $2}' \
  | sort | uniq -c | sort -rn | head -5
```

Sur une distribution qui écrit encore dans `/var/log/auth.log`, remplace la première ligne par `sudo cat /var/log/auth.log`. Le service s'appelle `ssh` sur Debian/Ubuntu et `sshd` sur RHEL.

## À retenir

- `grep -E` pour des regex lisibles, `-o` pour extraire, `-q` pour tester.
- `sort | uniq -c | sort -rn | head` est le top-N universel ; `uniq` exige une entrée triée.
- `sed` substitue et supprime des lignes ; teste sans `-i`, puis utilise `-i.bak`.
- `awk` est l'outil des colonnes et des agrégations (tableaux associatifs, `END`).
- `find -print0 | xargs -0` ou `find -exec … {} +` pour traiter des fichiers en toute sécurité.
