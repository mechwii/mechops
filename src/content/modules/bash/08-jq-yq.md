---
title: "JSON et YAML en ligne de commande avec jq et yq"
description: "Interroger et transformer du JSON avec jq (filtres, select, map, group_by, @csv), éditer du YAML avec yq, et exploiter une API publique comme celle de GitHub avec curl et jq."
track: bash
order: 8
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Extraire et filtrer des champs JSON avec les filtres jq de base, select et map"
  - "Produire du CSV, du TSV ou du texte formaté à partir de JSON"
  - "Lire et modifier un fichier YAML en place avec yq sans casser sa structure"
  - "Interroger une API REST avec curl et jq en gérant pagination et erreurs"
prerequisites:
  - "bash/05-scripts-robustes"
sources:
  - title: "JSON : le parcours"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/json/parcours/"
    author: "Stéphane Robert"
  - title: "YAML : le parcours"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/yaml/parcours/"
    author: "Stéphane Robert"
  - title: "jq Manual"
    url: "https://jqlang.org/manual/"
  - title: "yq (mikefarah) — documentation"
    url: "https://mikefarah.gitbook.io/yq"
  - title: "GitHub REST API — documentation"
    url: "https://docs.github.com/en/rest"
videos:
  - title: "jq : manipuler du JSON en ligne de commande (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+jq+json"
    channel: "Xavki"
    lang: fr
  - title: "jq tutorial for beginners (search)"
    url: "https://www.youtube.com/results?search_query=jq+command+line+json+tutorial"
    lang: en
quiz:
  - q: "Quelle est la différence entre `jq '.name'` et `jq -r '.name'` ?"
    options: ["Aucune", "-r affiche la chaîne brute, sans guillemets JSON", "-r trie le résultat", "-r lit récursivement les sous-objets"]
    answer: 1
    explain: "Sans -r, jq produit du JSON valide, donc une chaîne entre guillemets. Avec -r (raw output), la chaîne est affichée telle quelle, prête pour une variable shell."
  - q: "Que renvoie `jq '[.[] | select(.stars > 100)] | length'` ?"
    options: ["Le nombre total d'éléments", "Le nombre d'éléments dont stars dépasse 100", "La liste des étoiles", "Une erreur : select n'accepte pas >"]
    answer: 1
    explain: "select ne laisse passer que les éléments pour lesquels la condition est vraie ; on les regroupe dans un tableau [...] puis length les compte."
  - q: "Comment passer proprement une variable shell à jq ?"
    options: ["jq \".name == $NOM\"", "jq --arg nom \"$NOM\" '.name == $nom'", "jq -e $NOM", "export NOM puis jq '.NOM'"]
    answer: 1
    explain: "--arg injecte la valeur comme une chaîne JSON correctement échappée. L'interpolation shell dans le filtre casse dès qu'une valeur contient un guillemet, et ouvre la porte à l'injection."
  - q: "Pourquoi vérifier la version de yq installée ?"
    options: ["Les anciennes ne lisent pas le YAML", "Deux outils différents s'appellent yq (Go de mikefarah, Python de kislyuk) avec des syntaxes différentes", "yq n'existe que sur macOS", "Pour activer la couleur"]
    answer: 1
    explain: "Le yq Python est un wrapper autour de jq ; le yq Go a sa propre syntaxe proche de jq et des options comme -i. Les exemples de cette leçon utilisent le yq de mikefarah (v4)."
---

## Le problème de départ

Tout parle JSON aujourd'hui : les API REST, `docker inspect`, `kubectl get -o json`, `aws`, `terraform show -json`. Et toute la configuration est en YAML : Compose, Kubernetes, Ansible, GitHub Actions. Avec `grep` et `sed`, extraire une valeur imbriquée ou modifier une clé YAML est fragile et finit toujours par casser. Il faut des outils qui **comprennent la structure** : `jq` pour JSON, `yq` pour YAML.

```bash
sudo apt install -y jq          # macOS : brew install jq
jq --version
```

## Le modèle de jq

jq applique un **filtre** à chaque document JSON en entrée et produit zéro, un ou plusieurs documents en sortie. Les filtres se chaînent avec `|`, comme dans le shell.

Prépare un fichier d'exemple :

```bash
cat > services.json <<'EOF'
{
  "cluster": "prod-paris",
  "services": [
    {"name": "relay",    "replicas": 3, "port": 8080, "tags": ["api", "python"], "owner": {"team": "core"}},
    {"name": "postgres", "replicas": 1, "port": 5432, "tags": ["db"],            "owner": {"team": "data"}},
    {"name": "redis",    "replicas": 2, "port": 6379, "tags": ["cache"],         "owner": null},
    {"name": "frontend", "replicas": 4, "port": 3000, "tags": ["web", "node"],   "owner": {"team": "web"}}
  ]
}
EOF
```

### Naviguer

```bash
jq '.' services.json                    # pretty-print et validation
jq '.cluster' services.json             # "prod-paris"
jq -r '.cluster' services.json          # prod-paris (brut)
jq '.services[0]' services.json         # premier élément
jq '.services[-1].name' services.json   # dernier
jq '.services[1:3]' services.json       # tranche
jq '.services[].name' services.json     # itère : 4 sorties
jq '.services | length' services.json   # 4
jq '.services[0] | keys' services.json  # noms des clés
jq -c '.services[]' services.json       # une ligne compacte par élément
```

`.[]` « déplie » un tableau : chaque élément devient une sortie séparée. C'est la notion la plus importante de jq.

### Construire de nouveaux objets et tableaux

```bash
jq '.services[] | {name, port}' services.json
jq '[.services[] | .name]' services.json                  # tableau de noms
jq '.services[] | {svc: .name, url: "http://\(.name):\(.port)"}' services.json
```

`\(expr)` est l'interpolation de chaînes de jq.

### Filtrer avec select

```bash
jq '.services[] | select(.replicas > 1) | .name' services.json
jq '.services[] | select(.tags | contains(["api"]))' services.json     # tag présent
jq '.services[] | select(.name | test("^re"))' services.json          # regex
jq '.services[] | select(.owner == null) | .name' services.json       # sans propriétaire
```

### map, sort_by, group_by, add

```bash
jq '.services | map(.replicas) | add' services.json                 # total : 10
jq '.services | map(select(.port < 6000)) | map(.name)' services.json
jq '.services | sort_by(.replicas) | reverse | .[0].name' services.json  # le plus répliqué
jq '.services | max_by(.port).name' services.json
jq '[.services[].tags[]] | unique' services.json                    # tous les tags
jq '.services | group_by(.replicas > 1) | map({multi: (.[0].replicas > 1), n: length})' services.json
```

### Valeurs absentes et défauts

```bash
jq -r '.services[] | "\(.name)\t\(.owner.team // "aucune")"' services.json
```

`.owner.team` sur un `owner` nul renvoie `null` sans erreur ; l'opérateur `//` fournit une valeur par défaut. Pour ignorer les erreurs de type, ajoute `?` : `.foo[]?`.

### Sorties pour le shell

```bash
jq -r '.services[] | [.name, .replicas, .port] | @csv' services.json   # CSV avec guillemets
jq -r '.services[] | [.name, .port] | @tsv' services.json               # TSV, idéal pour read
jq -r '.services[] | "\(.name)=\(.port)"' services.json

while IFS=$'\t' read -r name port; do
  echo "Test de $name sur le port $port"
done < <(jq -r '.services[] | [.name, .port] | @tsv' services.json)
```

### Modifier du JSON

```bash
jq '.cluster = "prod-geneve"' services.json
jq '(.services[] | select(.name == "relay") | .replicas) = 5' services.json
jq '.services |= map(.replicas *= 2)' services.json
jq 'del(.services[] | select(.name == "redis"))' services.json
```

jq n'écrit jamais en place. Passe par un fichier temporaire :

```bash
tmp=$(mktemp) && jq '.cluster = "prod-geneve"' services.json > "$tmp" && mv "$tmp" services.json
```

### Variables shell et code de retour

```bash
svc="relay"
jq --arg s "$svc" '.services[] | select(.name == $s) | .port' services.json
jq --argjson n 2 '.services[] | select(.replicas >= $n) | .name' services.json
jq -n --arg v "1.4.0" --arg env prod '{version: $v, env: $env}'       # créer du JSON sûr

# -e : code de sortie 1 si le résultat est null ou false
if jq -e '.services[] | select(.name == "relay")' services.json >/dev/null; then echo "relay présent"; fi
```

> [!CAUTION]
> Ne construis jamais du JSON par concaténation de chaînes (`echo "{\"name\": \"$x\"}"`) : un guillemet ou un retour à la ligne dans `$x` produit du JSON invalide, voire injecte des champs. Utilise `jq -n --arg`.

## curl + jq : interroger une API

L'API GitHub est publique et accepte 60 requêtes par heure sans authentification :

```bash
# Les 5 dernières releases de Kubernetes : nom et date
curl -fsSL "https://api.github.com/repos/kubernetes/kubernetes/releases?per_page=5" \
  | jq -r '.[] | [.tag_name, .published_at[:10], (.prerelease | tostring)] | @tsv'

# Dernière version stable d'un outil, pour un script d'installation
version=$(curl -fsSL https://api.github.com/repos/opentofu/opentofu/releases/latest | jq -r '.tag_name')
echo "$version"

# Les dépôts publics d'une organisation, triés par étoiles
curl -fsSL "https://api.github.com/orgs/kubernetes/repos?per_page=100" \
  | jq -r 'sort_by(-.stargazers_count) | .[:5][] | "\(.stargazers_count)\t\(.full_name)"'

# Ton quota restant
curl -fsSL https://api.github.com/rate_limit | jq '.rate'
```

Bonnes pratiques pour un script :

- `curl -f` fait échouer la commande sur une réponse HTTP 4xx/5xx, au lieu de passer une page d'erreur à jq. Combine avec `set -o pipefail`.
- Ajoute `-H "Authorization: Bearer $GITHUB_TOKEN"` si un jeton est disponible (5 000 requêtes par heure) ; ne l'écris jamais en dur dans le script.
- Les listes sont **paginées** : `per_page` va jusqu'à 100, et l'en-tête `Link` indique la page suivante. `gh api --paginate` gère cela pour toi si la CLI GitHub est installée.
- Valide la forme de la réponse : `jq -e 'type == "array"'` avant de la traiter.

## yq : la même idée pour YAML

Installe le yq de mikefarah, écrit en Go et distribué en binaire unique :

```bash
# Ubuntu : le paquet snap est à jour ; sinon, télécharge le binaire depuis les releases GitHub
sudo snap install yq            # macOS : brew install yq
yq --version                    # doit mentionner mikefarah et une version 4.x
```

```bash
cat > compose.yaml <<'EOF'
services:
  relay:
    image: ghcr.io/demo/relay:1.2.0
    ports: ["8080:8080"]
    environment:
      LOG_LEVEL: info
  db:
    image: postgres:16
EOF

yq '.services.relay.image' compose.yaml                     # lire
yq '.services | keys' compose.yaml                          # lister les services
yq -i '.services.relay.image = "ghcr.io/demo/relay:1.3.0"' compose.yaml    # modifier en place
yq -i '.services.relay.environment.LOG_LEVEL = "debug"' compose.yaml
yq -i 'del(.services.db)' compose.yaml
yq -o json compose.yaml | jq '.services.relay.ports'       # YAML -> JSON
yq -p json -o yaml services.json                            # JSON -> YAML
```

Passer une variable d'environnement :

```bash
TAG="1.4.0" yq -i '.services.relay.image = "ghcr.io/demo/relay:" + strenv(TAG)' compose.yaml
```

Pour un fichier contenant **plusieurs documents** séparés par `---` (manifestes Kubernetes), yq applique le filtre à chacun :

```bash
yq 'select(.kind == "Deployment") | .spec.replicas' manifests.yaml
yq ea '. as $item ireduce ({}; . * $item)' base.yaml prod.yaml   # eval-all : fusionne deux fichiers, prod l'emporte
```

> [!NOTE]
> yq préserve les commentaires et l'ordre des clés lors d'une modification en place, ce que ne fait pas un aller-retour YAML vers JSON. C'est pour ça qu'on l'utilise dans les pipelines CI pour mettre à jour un tag d'image.

## À retenir

- `.[]` déplie un tableau ; `[ ... ]` recompose ; `|` chaîne les filtres.
- `select`, `map`, `sort_by`, `group_by`, `add` et `//` couvrent l'essentiel des besoins.
- `-r` et `@tsv`/`@csv` pour alimenter le shell ; `--arg` et `jq -n` pour produire du JSON sûr.
- `curl -fsSL` + `set -o pipefail` + `jq -e` : un appel d'API qui échoue proprement.
- yq (mikefarah, v4) lit, modifie en place (`-i`) et convertit le YAML en gardant les commentaires.
