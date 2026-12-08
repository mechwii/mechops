---
title: "JSON, JSON Schema, TOML, INI, HCL et .env : choisir et valider ses formats"
description: "Les formats de configuration qu'un Ops rencontre chaque jour, leurs règles et leurs pièges, la validation par JSON Schema et une grille pour choisir le bon format selon l'usage."
track: dev
order: 2
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Écrire du JSON strictement valide et le manipuler avec jq"
  - "Valider un fichier JSON ou YAML avec un JSON Schema"
  - "Lire et écrire du TOML, de l'INI et un fichier .env"
  - "Reconnaître la structure d'un fichier HCL"
  - "Choisir un format adapté à un besoin donné et justifier ce choix"
prerequisites:
  - dev/01-yaml
sources:
  - title: "Parcours JSON"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/json/parcours/"
    author: "Stéphane Robert"
  - title: "Parcours HCL"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/hcl/parcours/"
    author: "Stéphane Robert"
  - title: "JSON Schema — Getting started"
    url: "https://json-schema.org/learn/getting-started-step-by-step"
  - title: "Spécification TOML"
    url: "https://toml.io/en/v1.0.0"
videos:
  - title: "JSON Schema tutorial (search)"
    url: "https://www.youtube.com/results?search_query=json+schema+validation+tutorial"
    lang: en
  - title: "JSON, YAML, TOML : quelles différences (recherche)"
    url: "https://www.youtube.com/results?search_query=json+yaml+toml+diff%C3%A9rences"
    lang: fr
quiz:
  - q: "Lequel de ces fragments est du JSON valide ?"
    options: ["{'port': 8080}", "{\"port\": 8080,}", "{\"port\": 8080, \"debug\": false}", "{port: 8080} // commentaire"]
    answer: 2
    explain: "JSON exige des guillemets doubles autour des clés et des chaînes, interdit la virgule finale et n'a pas de commentaires."
  - q: "Dans un JSON Schema, que garantit additionalProperties: false ?"
    options: ["Que toutes les propriétés sont obligatoires", "Qu'aucune clé non déclarée dans properties n'est acceptée", "Que les valeurs sont non nulles", "Que le fichier est trié"]
    answer: 1
    explain: "C'est ce qui attrape les fautes de frappe dans les noms de clés (porrt au lieu de port). Les clés obligatoires se déclarent avec required."
  - q: "Pourquoi ne faut-il jamais commiter un fichier .env de production ?"
    options: ["Parce qu'il est trop gros", "Parce qu'il contient en général des secrets, qui resteraient dans l'historique Git", "Parce que Git ne sait pas le lire", "Parce que le format est instable"]
    answer: 1
    explain: "On commite un .env.example avec des valeurs factices, et on ignore .env. Les vrais secrets viennent d'un gestionnaire de secrets ou des variables de la CI."
  - q: "Quel module Python de la bibliothèque standard lit le TOML depuis Python 3.11 ?"
    options: ["toml", "tomllib", "configparser", "json"]
    answer: 1
    explain: "tomllib est en lecture seule. Pour écrire du TOML, il faut une bibliothèque tierce comme tomli-w ou tomlkit."
---

## Le problème de départ

Une même journée d'Ops peut faire passer par un `package.json`, un `pyproject.toml`, un fichier `.ini` de PostgreSQL ou de `pip`, un `main.tf`, un `.env` de Docker Compose et une réponse d'API en JSON. Chaque format a ses règles et ses pièges, et une erreur de syntaxe dans une configuration se paie souvent par un service qui ne démarre pas. Il faut savoir les lire, les valider automatiquement et, quand c'est toi qui conçois l'outil, choisir le bon.

## JSON : strict et universel

JSON est le format d'échange des API et le format interne de nombreux outils (state Terraform, `docker inspect`, `kubectl get -o json`). Sa grammaire tient sur une page, et elle est **stricte** :

```json
{
  "service": "relay",
  "port": 8080,
  "debug": false,
  "tags": ["api", "demo"],
  "database": null,
  "limits": {"cpu": 0.5, "memory_mb": 256}
}
```

- clés et chaînes entre **guillemets doubles** uniquement ;
- **pas de virgule finale** après le dernier élément ;
- **pas de commentaires** ;
- six types : objet, tableau, chaîne, nombre, booléen, `null`. Pas de date : on utilise des chaînes au format ISO 8601.

Valider et formater :

```bash
python3 -m json.tool config.json            # valide et indente, erreur précise sinon
jq . config.json                            # idem avec jq
jq -e '.port > 1024' config.json            # -e : code de sortie selon le résultat, utile en script
jq -r '.tags[]' config.json                 # -r : chaînes brutes, une par ligne
jq '.limits.memory_mb = 512' config.json > tmp.json && mv tmp.json config.json
```

> [!TIP]
> Certains outils acceptent des variantes avec commentaires (JSONC pour les réglages de VS Code, JSON5). Ce ne sont **pas** du JSON : `jq` et `json.tool` les refuseront.

## JSON Schema : valider la structure, pas seulement la syntaxe

Un fichier syntaxiquement valide peut rester faux : port sous forme de chaîne, clé mal orthographiée, valeur hors limites. **JSON Schema** décrit la forme attendue d'un document, et des outils vérifient la conformité. Il s'applique aussi au YAML, puisque YAML et JSON partagent le même modèle de données.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Configuration relay",
  "type": "object",
  "required": ["service", "port"],
  "additionalProperties": false,
  "properties": {
    "service": {"type": "string", "pattern": "^[a-z][a-z0-9-]*$"},
    "port": {"type": "integer", "minimum": 1, "maximum": 65535},
    "debug": {"type": "boolean", "default": false},
    "log_level": {"enum": ["debug", "info", "warning", "error"]},
    "tags": {"type": "array", "items": {"type": "string"}, "uniqueItems": true}
  }
}
```

Valide en ligne de commande avec `check-jsonschema` :

```bash
pipx install check-jsonschema
check-jsonschema --schemafile relay.schema.json config.json
check-jsonschema --schemafile relay.schema.json config.yaml     # marche aussi pour le YAML
```

```text
Schema validation errors were encountered.
  config.json::$.port: '8080' is not of type 'integer'
  config.json::$: Additional properties are not allowed ('porrt' was unexpected)
```

`check-jsonschema` connaît aussi des schémas publics (`--builtin-schema vendor.github-workflows` pour les workflows GitHub Actions) et fournit des hooks pre-commit. Le catalogue **SchemaStore** référence des centaines de schémas que VS Code utilise automatiquement.

> [!IMPORTANT]
> Dès qu'un outil que tu écris lit une configuration, publie son schéma et valide-le au démarrage et en CI. C'est la différence entre « le service plante en prod sur une faute de frappe » et « la PR est bloquée avec un message clair ».

## TOML : lisible et typé

TOML est le format de `pyproject.toml`, de Cargo (Rust), de la configuration de nombreux outils (Ruff, Hugo, Netlify, containerd). Il ressemble à de l'INI, mais avec des types précis et une spécification stricte.

```toml
# pyproject.toml (extrait)
[project]
name = "relay"
version = "1.4.0"                 # une chaîne : pas de piège à la YAML
requires-python = ">=3.11"
dependencies = ["flask>=3.0", "prometheus-client>=0.20"]

[tool.ruff]
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "B"]

# Tableau de tables : une liste d'objets
[[servers]]
name = "web-1"
ip = "10.0.0.11"

[[servers]]
name = "web-2"
ip = "10.0.0.12"

[maintenance]
window = 2026-12-08T02:00:00+01:00   # vrai type date-heure
```

- `[a.b]` ouvre une table imbriquée, `[[x]]` ajoute un élément à un tableau de tables ;
- les chaînes sont toujours entre guillemets, ce qui supprime les ambiguïtés de type ;
- une clé ne peut être définie qu'une fois.

```bash
python3 -c 'import tomllib; print(tomllib.load(open("pyproject.toml","rb"))["project"]["version"])'
```

> [!NOTE]
> `tomllib` (Python 3.11+) ne fait que lire, et exige un fichier ouvert en mode binaire. Pour écrire en conservant les commentaires, utilise `tomlkit`.

## INI : l'ancêtre sans norme

Le format INI n'a **pas de spécification unique** : chaque programme a ses règles (commentaires `;` ou `#`, guillemets, valeurs multilignes, sections dupliquées). On le retrouve dans `php.ini`, `setup.cfg`, `pip.conf`, `my.cnf`, et sous une forme proche dans `.gitconfig` et les unités systemd.

```ini
; relay.ini
[server]
host = 0.0.0.0
port = 8080

[database]
url = postgresql://relay@db:5432/relay
pool_size = 5
```

```python
import configparser

cfg = configparser.ConfigParser()
cfg.read("relay.ini")
port = cfg.getint("server", "port")         # tout est chaîne, la conversion est explicite
pool = cfg["database"].getint("pool_size", fallback=5)
```

Tout est une chaîne : c'est au programme de convertir. Pratique pour une configuration plate, insuffisant dès qu'il faut des listes ou de l'imbrication.

## HCL : la configuration qui calcule

HCL (*HashiCorp Configuration Language*) est le langage de Terraform, OpenTofu, Packer, Nomad et Vault. Contrairement aux formats précédents, il contient des **expressions** : références, fonctions, conditions, boucles.

```hcl
variable "environment" {
  type    = string
  default = "dev"
}

locals {
  name = "relay-${var.environment}"
  tags = { app = "relay", env = var.environment }
}

resource "docker_container" "relay" {
  name  = local.name
  image = "ghcr.io/moi/relay:1.4.0"

  ports {
    internal = 8080
    external = var.environment == "prod" ? 80 : 8080
  }
}
```

La structure : des **blocs** (`type "label" "label" { ... }`) qui contiennent des **attributs** (`nom = expression`) et d'autres blocs. Tu l'étudieras en profondeur dans la piste Terraform. Retiens dès maintenant les outils de base : `terraform fmt` formate, `terraform validate` vérifie.

## .env : des variables, pas un format

Un fichier `.env` liste des variables d'environnement. Il est lu par Docker Compose, par des bibliothèques comme `python-dotenv`, ou chargé dans un shell.

```bash
# .env.example : versionné, valeurs factices
PORT=8080
APP_VERSION=dev
LOG_LEVEL=info
DATABASE_URL=postgresql://relay:changeme@localhost:5432/relay
```

```bash
cp .env.example .env              # puis renseigne les vraies valeurs, jamais commitées
set -a && source .env && set +a   # exporte toutes les variables dans le shell courant
env | grep -E '^(PORT|LOG_LEVEL)='
```

Pièges :

- il n'existe **pas de norme** : guillemets, espaces autour du `=`, interpolation `${VAR}` et multilignes varient selon l'outil ;
- toutes les valeurs sont des **chaînes**, à convertir et valider dans l'application ;
- un `.env` commité par erreur fuit ses secrets dans l'historique : `.env` va dans `.gitignore`, seul `.env.example` est versionné.

Ce mode de configuration par variables d'environnement est l'un des principes des applications *Twelve-Factor* : le même artefact tourne dans tous les environnements, seule la configuration change. C'est exactement ce que fera l'application `relay` avec `PORT`, `APP_VERSION` et `DATABASE_URL`.

## Choisir un format

| Besoin | Format conseillé | Pourquoi |
|---|---|---|
| Échange entre programmes, API | JSON | Universel, strict, outillé partout |
| Configuration écrite par des humains, imbriquée | YAML (avec schéma et yamllint) | Lisible, standard de Kubernetes et des CI |
| Configuration d'un outil ou d'un projet Python, Rust | TOML | Lisible et typé, sans piège de type |
| Configuration plate et héritée | INI | Simple, mais à éviter pour un nouvel outil |
| Infrastructure déclarative avec logique | HCL | Références, fonctions, modules |
| Paramètres d'exécution et secrets injectés | Variables d'environnement | Indépendant de l'artefact, Twelve-Factor |

> [!TIP]
> Pour convertir d'un format à l'autre en ligne de commande : `yq -o=json` (YAML vers JSON), `yq -p=json -o=yaml` (l'inverse), `yq -p=toml` pour lire du TOML. Pratique pour passer un fichier YAML dans `jq` ou dans un validateur JSON.

## À retenir

- JSON est strict : guillemets doubles, pas de virgule finale, pas de commentaires. `jq` est ton outil.
- JSON Schema valide la **structure** (types, clés obligatoires, clés inconnues) d'un JSON comme d'un YAML.
- TOML est lisible et typé, INI est simple mais sans norme, HCL ajoute des expressions pour l'IaC.
- `.env` : uniquement `.env.example` dans Git, des chaînes à valider dans l'application.
- Choisis le format selon qui l'écrit, qui le lit et s'il faut de la logique.
