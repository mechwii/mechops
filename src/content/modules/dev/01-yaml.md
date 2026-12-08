---
title: "YAML sans pièges"
description: "La syntaxe YAML que tu vas écrire tous les jours (Compose, Kubernetes, Ansible, CI) : scalaires, listes, maps, blocs multilignes, ancres, le problème de la Norvège et la validation avec yamllint."
track: dev
order: 1
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Écrire des listes, des maps et des structures imbriquées valides"
  - "Prédire le type d'un scalaire et forcer une chaîne quand c'est nécessaire"
  - "Choisir entre les blocs multilignes | et > et leurs indicateurs de fin de ligne"
  - "Factoriser une configuration avec ancres, alias et clé de fusion"
  - "Valider des fichiers avec yamllint et un fichier de configuration adapté"
sources:
  - title: "Parcours YAML"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/yaml/parcours/"
    author: "Stéphane Robert"
  - title: "Spécification YAML 1.2.2"
    url: "https://yaml.org/spec/1.2.2/"
  - title: "Documentation yamllint"
    url: "https://yamllint.readthedocs.io/"
videos:
  - title: "Apprendre YAML (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+yaml+tutoriel"
    channel: "Xavki"
    lang: fr
  - title: "YAML tutorial for DevOps (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+yaml+tutorial"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Avec un parseur YAML 1.1 comme PyYAML, que vaut la valeur country: NO ?"
    options: ["La chaîne NO", "Le booléen false", "null", "Une erreur de syntaxe"]
    answer: 1
    explain: "En YAML 1.1, yes/no/on/off (et variantes de casse) sont des booléens. Il faut écrire country: \"NO\" pour obtenir une chaîne."
  - q: "Quelle est la différence entre | et > pour un bloc multiligne ?"
    options: ["Aucune", "| conserve les retours à la ligne, > les replie en espaces", "| supprime l'indentation, > la garde", "> est réservé aux commentaires"]
    answer: 1
    explain: "| (literal) garde chaque ligne telle quelle, idéal pour un script. > (folded) joint les lignes par des espaces, idéal pour un long texte."
  - q: "Pourquoi version: 1.10 est-il dangereux ?"
    options: ["Les versions sont interdites en YAML", "C'est lu comme le nombre décimal 1.1", "Le point est un caractère spécial", "Ce n'est pas dangereux"]
    answer: 1
    explain: "Sans guillemets, 1.10 est un float, et 1.10 == 1.1. Toute version, tout code postal ou identifiant numérique doit être mis entre guillemets."
  - q: "Que se passe-t-il si tu indentes un fichier YAML avec une tabulation ?"
    options: ["La tabulation compte pour 4 espaces", "C'est une erreur : l'indentation YAML n'accepte que des espaces", "La tabulation est ignorée", "Cela crée une liste"]
    answer: 1
    explain: "La spécification interdit les tabulations pour l'indentation. Configure ton éditeur pour insérer des espaces dans les fichiers .yml et .yaml."
---

## Le problème de départ

En DevOps, tu écris plus de YAML que de n'importe quel langage : `docker-compose.yml`, manifestes Kubernetes, playbooks Ansible, workflows GitHub Actions, `.gitlab-ci.yml`, values Helm. YAML a l'air simple, et c'est précisément son piège : un espace de trop, un `NO` non protégé ou une version mal écrite produisent un fichier **valide** qui ne fait pas ce que tu crois. L'erreur apparaît alors en production, pas à l'écriture.

## Les trois briques

Tout document YAML se ramène à trois structures : des **scalaires** (valeurs simples), des **séquences** (listes) et des **mappings** (dictionnaires clé-valeur). L'imbrication se fait **par l'indentation, avec des espaces uniquement**.

```yaml
# Un mapping (dictionnaire)
service: relay
replicas: 3
debug: false

# Une séquence (liste)
ports:
  - 8080
  - 9090

# Imbrication : liste de mappings
containers:
  - name: relay
    image: ghcr.io/moi/relay:1.4.0
    env:
      - name: LOG_LEVEL
        value: info
  - name: sidecar
    image: busybox:1.36
```

Règles à connaître :

- l'indentation est libre (deux espaces est l'usage), mais **cohérente** à l'intérieur d'un même bloc ;
- les **tabulations sont interdites** pour indenter ;
- `clé: valeur` exige un **espace après les deux-points** ;
- `#` démarre un commentaire (précédé d'un espace s'il est en fin de ligne) ;
- `---` sépare plusieurs documents dans un même fichier, très courant en Kubernetes.

Il existe aussi une syntaxe « en ligne » (*flow*), compatible JSON :

```yaml
ports: [8080, 9090]
labels: {app: relay, tier: backend}
```

> [!NOTE]
> Tout JSON valide est un YAML 1.2 valide. C'est pour cela que `kubectl` accepte indifféremment les deux formats.

## Les scalaires et leurs types

Un scalaire sans guillemets est **interprété** par le parseur. C'est la source de presque tous les bugs YAML.

```yaml
string: bonjour
integer: 42
float: 3.14
bool: true
nothing: null      # ou ~ ou une valeur vide
date: 2026-12-08   # certains parseurs en font un objet date
quoted: "42"       # chaîne, pas un entier
single: 'il a dit "oui"'
escaped: "ligne 1\nligne 2"   # les échappements ne marchent qu'entre guillemets doubles
```

| Guillemets | Échappements (`\n`, `\t`) | Usage |
|---|---|---|
| Aucun | Non | Mots simples sans ambiguïté |
| Simples `'...'` | Non (`''` pour une apostrophe) | Chaînes littérales, motifs, regex |
| Doubles `"..."` | Oui | Chaînes avec caractères spéciaux |

## Le problème de la Norvège et ses cousins

YAML 1.1 (2005), encore implémenté par des parseurs très répandus comme **PyYAML** (utilisé par Ansible et une grande partie de l'outillage Python), reconnaît beaucoup plus de formes « magiques » que YAML 1.2 (2009) :

```yaml
countries: [FR, CH, NO]   # NO devient false : le « Norway problem »
enabled: on               # true
mode: 0755                # octal en YAML 1.1 : vaut 493
version: 1.10             # float 1.1
duration: 22:22           # sexagésimal en YAML 1.1 : vaut 1342
zipcode: 01000            # octal ou entier selon le parseur, le zéro est perdu
```

Vérifie par toi-même avec PyYAML :

```bash
python3 -c 'import yaml; print(yaml.safe_load("a: NO\nb: on\nc: 0755\nd: 1.10\ne: 22:22"))'
# {'a': False, 'b': True, 'c': 493, 'd': 1.1, 'e': 1342}
```

> [!IMPORTANT]
> Règle simple : **toute valeur qui doit rester une chaîne mais pourrait ressembler à autre chose se met entre guillemets**. Versions, codes pays, codes postaux, droits de fichiers, heures, identifiants numériques, `yes`/`no`/`on`/`off`.

```yaml
countries: ["FR", "CH", "NO"]
mode: "0755"
version: "1.10"
image_tag: "1.4.0"
```

Un cas célèbre : la clé `on:` des workflows GitHub Actions. Lue par PyYAML, elle devient le booléen `True`. GitHub l'interprète correctement, mais un script Python qui analyse tes workflows verra `True` comme nom de clé. yamllint la signale, d'où le réglage `check-keys: false` vu plus bas.

## Les blocs multilignes

Deux indicateurs pour écrire du texte sur plusieurs lignes :

```yaml
# | (literal) : retours à la ligne conservés. Pour les scripts, certificats, fichiers.
script: |
  set -e
  pip install -r requirements.txt
  pytest -q

# > (folded) : les lignes sont jointes par des espaces. Pour les longs textes.
description: >
  Relay est une petite API de démonstration
  utilisée comme fil rouge dans MechOps.
```

Un **indicateur de fin** (*chomping*) contrôle le dernier retour à la ligne :

| Écriture | Effet sur la fin du texte | Résultat pour `a\nb` suivi d'une ligne vide |
|---|---|---|
| `\|` ou `>` | Un seul retour final (*clip*) | `"a\nb\n"` |
| `\|-` ou `>-` | Aucun retour final (*strip*) | `"a\nb"` |
| `\|+` ou `>+` | Tous les retours finaux conservés (*keep*) | `"a\nb\n\n"` |

```yaml
# Typique en Kubernetes : une ConfigMap qui embarque un fichier
data:
  app.conf: |
    [server]
    port = 8080
  token: |-
    pas-de-retour-final
```

> [!TIP]
> Avec `>`, une ligne vide produit un vrai retour à la ligne, et une ligne plus indentée est conservée telle quelle. Si tu n'es pas sûr du résultat, vérifie avec un parseur plutôt que de deviner.

## Ancres, alias et clé de fusion

Pour éviter de répéter un bloc, YAML permet de **nommer** un nœud avec `&` (ancre) et de le **réutiliser** avec `*` (alias). La clé spéciale `<<` fusionne un mapping dans un autre :

```yaml
x-defaults: &defaults        # ancre
  restart: unless-stopped
  logging:
    driver: json-file
    options:
      max-size: "10m"

services:
  relay:
    <<: *defaults            # fusion du bloc
    image: ghcr.io/moi/relay:1.4.0
  worker:
    <<: *defaults
    image: ghcr.io/moi/relay:1.4.0
    restart: always          # une clé locale l'emporte sur la clé fusionnée
```

Docker Compose ignore les clés qui commencent par `x-`, ce qui en fait l'endroit idéal pour définir des ancres. GitLab CI les utilise aussi beaucoup.

> [!WARNING]
> La clé `<<` vient de YAML 1.1 et ne fait pas partie de YAML 1.2 : elle est très largement supportée, mais pas partout. Certains outils refusent même les ancres. Les ancres ne traversent pas non plus les fichiers : impossible de référencer une ancre définie dans un autre fichier.

## Les pièges d'indentation

```yaml
# Piège 1 : la liste est-elle dans env ou au même niveau ?
env:
- name: A        # valide : les tirets peuvent être au niveau de la clé parente
  value: "1"

# Piège 2 : un espace de moins, et value devient une clé du mapping parent
env:
  - name: A
   value: "1"    # ERREUR : indentation incohérente

# Piège 3 : clé dupliquée, la seconde écrase souvent la première sans erreur
image: relay:1.0
image: relay:2.0

# Piège 4 : deux-points dans une valeur
command: echo "status: ok"     # valide car entre guillemets
message: status: ok            # ERREUR : mapping imbriqué inattendu
```

Pour les explorer, `yq` (version de Mike Farah) affiche la structure interprétée et permet de requêter un fichier :

```bash
yq '.services.relay' docker-compose.yml
yq -o=json '.' deployment.yaml          # montre exactement ce que le parseur a compris
```

## Valider avec yamllint

`yamllint` vérifie la syntaxe **et** le style : indentation, clés dupliquées, valeurs booléennes ambiguës, longueur de ligne.

```bash
pipx install yamllint        # ou pip install yamllint dans un venv
yamllint .
```

```text
./compose.yml
  3:1       warning  missing document start "---"  (document-start)
  7:12      warning  truthy value should be one of [false, true]  (truthy)
  12:5      error    duplication of key "image" in mapping  (key-duplicates)
```

Adapte les règles au projet avec un fichier `.yamllint` à la racine :

```yaml
extends: default
rules:
  line-length:
    max: 120
  document-start: disable
  truthy:
    check-keys: false    # tolère on: dans les workflows GitHub Actions
ignore: |
  .venv/
  node_modules/
```

Ajoute ensuite yamllint à ton `.pre-commit-config.yaml` et à ta CI : un YAML cassé ne doit jamais atteindre `main`.

> [!TIP]
> Dans VS Code, l'extension YAML de Red Hat valide aussi contre des **schémas** (Kubernetes, Compose, GitHub Actions) et complète les clés. Une ligne `# yaml-language-server: $schema=<url>` en tête de fichier force un schéma précis.

## À retenir

- YAML = scalaires, listes et maps, imbriqués par indentation en **espaces**.
- Les valeurs sans guillemets sont interprétées : mets entre guillemets versions, codes, droits, `yes`/`no`/`on`/`off`.
- `|` garde les retours à la ligne, `>` les replie ; `-` et `+` contrôlent la fin.
- Ancres `&`, alias `*` et fusion `<<` factorisent, mais restent locales au fichier et pas universellement supportées.
- `yamllint` en pre-commit et en CI attrape les erreurs avant la production.
