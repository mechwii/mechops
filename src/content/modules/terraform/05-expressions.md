---
title: "Expressions HCL : count, for_each, dynamic, fonctions et lifecycle"
description: "Multiplier les ressources avec count ou for_each, transformer des collections avec for, générer des blocs dynamiques, utiliser conditions et fonctions, et contrôler le cycle de vie avec lifecycle."
track: terraform
order: 5
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Choisir entre count et for_each et expliquer l'impact sur les adresses dans le state"
  - "Transformer des listes et des maps avec des expressions for et des fonctions intégrées"
  - "Générer des blocs imbriqués avec dynamic et des ressources optionnelles avec une condition"
  - "Protéger et piloter les remplacements avec create_before_destroy, prevent_destroy et ignore_changes"
prerequisites:
  - terraform/04-hcl-bases
sources:
  - title: "HCL — le parcours"
    url: "https://www.stephane-robert.info/docs/developper/autres-langages/hcl/parcours/"
    author: "Stéphane Robert"
  - title: "Terraform — The for_each meta-argument"
    url: "https://developer.hashicorp.com/terraform/language/meta-arguments/for_each"
  - title: "Terraform — The lifecycle meta-argument"
    url: "https://developer.hashicorp.com/terraform/language/meta-arguments/lifecycle"
  - title: "OpenTofu — Built-in functions"
    url: "https://opentofu.org/docs/language/functions/"
videos:
  - title: "Terraform count et for_each (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+terraform+for_each+count"
    channel: "Xavki"
    lang: fr
  - title: "Terraform for_each vs count (search)"
    url: "https://www.youtube.com/results?search_query=terraform+for_each+vs+count+explained"
    lang: en
quiz:
  - q: "Avec `count = length(var.names)` et names = [\"a\", \"b\", \"c\"], tu retires \"a\". Que se passe-t-il ?"
    options: ["Seule la ressource a est détruite", "Les ressources sont décalées : b passe à l'index 0, c à l'index 1, et Terraform modifie ou recrée b et c puis détruit l'index 2", "Rien", "Terraform refuse le plan"]
    answer: 1
    explain: "count identifie les instances par leur position. Retirer un élément en tête décale tout. for_each identifie par clé et ne touche qu'à l'instance retirée."
  - q: "Quelle option de lifecycle fait échouer un plan qui voudrait détruire une base de production ?"
    options: ["create_before_destroy", "ignore_changes", "prevent_destroy", "replace_triggered_by"]
    answer: 2
    explain: "prevent_destroy = true provoque une erreur dès que le plan prévoit la destruction de la ressource, y compris lors d'un remplacement."
  - q: "Pourquoi `for_each` refuse-t-il parfois une valeur avec « The for_each value depends on resource attributes that cannot be determined until apply » ?"
    options: ["Le provider est trop ancien", "Les clés de for_each doivent être connues au plan ; elles ne peuvent pas venir d'un attribut calculé à l'apply", "for_each n'accepte que des listes", "Il faut utiliser count à la place dans tous les cas"]
    answer: 1
    explain: "Terraform doit connaître les adresses des instances au moment du plan. Les clés doivent venir de variables ou de valeurs statiques, pas d'un ID généré par l'API."
  - q: "Un outil externe modifie les labels d'un conteneur à chaque déploiement. Comment éviter que Terraform les remette sans cesse ?"
    options: ["lifecycle { ignore_changes = [labels] }", "lifecycle { prevent_destroy = true }", "depends_on = [labels]", "sensitive = true"]
    answer: 0
    explain: "ignore_changes demande à Terraform de ne pas corriger la dérive sur ces attributs après la création. À utiliser avec parcimonie, car cela masque du drift."
---

## Le problème : répéter sans copier-coller

Tu veux trois instances de `relay`, chacune avec son port, plus une base de données seulement en production. Écrire trois blocs `resource` identiques ne passe pas à l'échelle. HCL n'est pas un langage de programmation complet, mais il offre ce qu'il faut : **méta-arguments** (`count`, `for_each`, `lifecycle`, `depends_on`), **expressions `for`**, **blocs `dynamic`**, **conditions** et une bibliothèque de **fonctions**.

## count : multiplier par un nombre

```hcl
resource "docker_container" "relay" {
  count = 3
  name  = "relay-${count.index}"
  image = docker_image.relay.image_id

  ports {
    internal = 8080
    external = 8080 + count.index
  }
}
```

Les instances ont pour adresse `docker_container.relay[0]`, `[1]`, `[2]`. On référence toutes les instances avec le *splat* : `docker_container.relay[*].name`.

`count` sert aussi à rendre une ressource **optionnelle** :

```hcl
resource "docker_container" "db" {
  count = var.enable_db ? 1 : 0
  # …
}

output "db_name" {
  value = one(docker_container.db[*].name) # null si absente
}
```

## for_each : multiplier par une clé

```hcl
variable "relays" {
  type = map(object({
    port    = number
    version = string
  }))
  default = {
    blue  = { port = 8081, version = "1.0.0" }
    green = { port = 8082, version = "1.1.0" }
  }
}

resource "docker_container" "relay" {
  for_each = var.relays

  name  = "relay-${each.key}"
  image = docker_image.relay.image_id
  env   = ["APP_VERSION=${each.value.version}"]

  ports {
    internal = 8080
    external = each.value.port
  }
}
```

Adresses : `docker_container.relay["blue"]`, `docker_container.relay["green"]`. `for_each` accepte une **map** ou un **set de strings** (`toset(var.names)`), pas une liste.

### Le choix qui compte

```text
count, names = ["a","b","c"]        retire "a"       ["b","c"]
  [0]=a  [1]=b  [2]=c     ───▶     [0]=b (a→b : modifié/recréé)
                                   [1]=c (b→c : modifié/recréé)
                                   [2]   (détruit)

for_each, toset(["a","b","c"])      retire "a"
  ["a"] ["b"] ["c"]       ───▶     ["a"] détruit, b et c intacts
```

| Situation | Choix |
|---|---|
| N copies strictement identiques | `count` |
| Ressource optionnelle (0 ou 1) | `count` |
| Instances qui ont une identité (nom, environnement, utilisateur) | `for_each` |
| Liste susceptible de changer au milieu | `for_each` |

> [!WARNING]
> Les clés de `for_each` doivent être **connues au plan**. Tu ne peux pas boucler sur des ID générés par le cloud. Si tu dois passer de `count` à `for_each` sur du code existant, utilise des blocs `moved` (leçon sur le state) pour éviter la destruction.

## Expressions for

Elles transforment une collection en une autre, comme une compréhension de liste en Python.

```hcl
locals {
  # liste -> liste
  names_upper = [for n in var.names : upper(n)]

  # map -> map, avec filtre
  prod_relays = { for k, v in var.relays : k => v if v.version != "dev" }

  # liste d'objets -> map indexée par nom (idéal pour for_each)
  users_by_name = { for u in var.users : u.name => u }

  # URLs de toutes les instances
  relay_urls = { for k, c in docker_container.relay : k => "http://localhost:${c.ports[0].external}" }
}
```

Le suffixe `...` regroupe les valeurs quand plusieurs éléments ont la même clé : `{ for u in var.users : u.team => u.name... }` donne une map de listes.

## Conditions

```hcl
locals {
  replicas  = var.environment == "prod" ? 3 : 1
  log_level = var.debug ? "DEBUG" : "INFO"
}
```

Les deux branches doivent avoir un type compatible. Pour une valeur par défaut, préfère `coalesce(var.custom_name, "relay")` ou `try(var.config.port, 8080)`.

## Blocs dynamic

Certains arguments sont des **blocs imbriqués** répétables (`ports`, `labels`, `ingress`…). `dynamic` les génère :

```hcl
variable "extra_ports" {
  type    = list(object({ internal = number, external = number }))
  default = [{ internal = 9090, external = 19090 }]
}

resource "docker_container" "relay" {
  name  = "relay"
  image = docker_image.relay.image_id

  dynamic "ports" {
    for_each = var.extra_ports
    content {
      internal = ports.value.internal
      external = ports.value.external
    }
  }
}
```

L'itérateur porte le nom du bloc (`ports.value`, `ports.key`), ou celui donné par `iterator = p`.

> [!TIP]
> N'abuse pas de `dynamic` : un module truffé de blocs dynamiques devient illisible. Il sert à exposer un nombre **variable** de blocs, pas à éviter d'en écrire deux.

## Fonctions utiles

Il n'existe pas de fonction définie par l'utilisateur en HCL classique (OpenTofu et Terraform récents ajoutent des *provider-defined functions*), mais la bibliothèque intégrée couvre l'essentiel :

| Famille | Fonctions | Exemple |
|---|---|---|
| Chaînes | `format`, `join`, `split`, `lower`, `replace`, `trimspace` | `format("relay-%02d", 3)` → `"relay-03"` |
| Collections | `length`, `merge`, `concat`, `flatten`, `keys`, `values`, `lookup`, `contains`, `distinct` | `merge(local.common_labels, { tier = "api" })` |
| Encodage | `jsonencode`, `yamlencode`, `base64encode` | Politiques IAM, cloud-init |
| Fichiers | `file`, `templatefile`, `fileexists` | `templatefile("cloud-init.yaml.tftpl", { port = 8080 })` |
| Réseau | `cidrsubnet`, `cidrhost` | `cidrsubnet("10.0.0.0/16", 8, 1)` → `"10.0.1.0/24"` |
| Robustesse | `try`, `can`, `coalesce`, `one` | `can(regex("^[a-z]+$", var.name))` dans une validation |

`templatefile` est la bonne façon de générer un fichier de configuration : le modèle reste lisible et versionné à part.

## lifecycle : piloter le cycle de vie

```hcl
resource "docker_container" "relay" {
  # …
  lifecycle {
    create_before_destroy = true
    ignore_changes        = [labels]
    replace_triggered_by  = [terraform_data.release]
  }
}

resource "docker_volume" "pgdata" {
  name = "pgdata"
  lifecycle {
    prevent_destroy = true
  }
}
```

| Option | Effet | Cas d'usage |
|---|---|---|
| `create_before_destroy` | Crée la nouvelle instance avant de détruire l'ancienne (`+/-`) | Réduire la coupure ; attention aux noms uniques en conflit |
| `prevent_destroy` | Erreur si le plan détruit la ressource | Bases, volumes, buckets de données |
| `ignore_changes` | Ignore la dérive de certains attributs | Valeur modifiée par un autoscaler ou un outil externe |
| `replace_triggered_by` | Force le remplacement quand une autre ressource change | Redémarrer un service quand sa config change |

Terraform et OpenTofu proposent aussi `precondition` et `postcondition` dans `lifecycle` pour vérifier une hypothèse (par exemple qu'une image trouvée par une data source est bien en `x86_64`).

> [!CAUTION]
> `prevent_destroy` ne protège que contre **Terraform** : si tu supprimes le bloc de ressource du code, la protection disparaît avec lui. Pour les données critiques, combine-le avec la protection native du fournisseur (deletion protection, versioning, sauvegardes).

## depends_on, en dernier recours

Terraform déduit l'ordre des références. `depends_on` n'est utile que pour une dépendance **invisible** dans le code (par exemple une politique IAM qui doit exister avant qu'une application l'utilise). Chaque `depends_on` injustifié ralentit et rend les plans plus conservateurs.

## À retenir

- `count` indexe par position, `for_each` par clé : pour des objets ayant une identité, choisis `for_each`.
- Les clés de `for_each` doivent être connues au plan.
- `for` transforme les collections, `dynamic` génère des blocs imbriqués, `? :` rend une valeur conditionnelle.
- `templatefile`, `cidrsubnet`, `merge`, `try` et `jsonencode` couvrent la plupart des besoins réels.
- `lifecycle` protège (`prevent_destroy`), adoucit (`create_before_destroy`) et tolère (`ignore_changes`).
