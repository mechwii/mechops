---
title: "Inventaires : décrire son parc"
description: "Écrire des inventaires INI et YAML, organiser groupes et sous-groupes, ranger les variables dans host_vars et group_vars, puis passer à l'inventaire dynamique avec les plugins."
track: ansible
order: 2
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Écrire un même inventaire en INI et en YAML"
  - "Structurer des groupes imbriqués avec children et cibler des hôtes par motif"
  - "Placer les variables au bon endroit dans host_vars et group_vars"
  - "Configurer un plugin d'inventaire dynamique et vérifier le résultat avec ansible-inventory"
prerequisites:
  - "ansible/01-ansible-architecture"
sources:
  - title: "Ansible : le parcours complet"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/parcours/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — How to build your inventory"
    url: "https://docs.ansible.com/ansible/latest/inventory_guide/intro_inventory.html"
  - title: "Ansible Docs — Working with dynamic inventory"
    url: "https://docs.ansible.com/ansible/latest/inventory_guide/intro_dynamic_inventory.html"
  - title: "Ansible Docs — Patterns: targeting hosts and groups"
    url: "https://docs.ansible.com/ansible/latest/inventory_guide/intro_patterns.html"
videos:
  - title: "Ansible : les inventaires (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+inventaire"
    channel: "Xavki"
    lang: fr
  - title: "Ansible dynamic inventory (search)"
    url: "https://www.youtube.com/results?search_query=ansible+dynamic+inventory+plugin+tutorial"
    lang: en
quiz:
  - q: "Un hôte web1 est dans le groupe web, lui-même enfant du groupe prod. Où une variable définie dans group_vars/prod.yml s'applique-t-elle ?"
    options: ["Nulle part, children n'hérite pas", "À tous les hôtes de prod, donc aussi à web1", "Seulement aux hôtes listés directement dans prod", "Uniquement si web1 a la même variable dans host_vars"]
    answer: 1
    explain: "Un hôte appartient à tous les groupes ancêtres. Les variables du parent s'appliquent, mais un groupe enfant plus spécifique (web) l'emporte sur son parent en cas de conflit."
  - q: "Quel nom de fichier active le plugin d'inventaire amazon.aws.aws_ec2 ?"
    options: ["inventory.ini", "n'importe quel nom en .yml", "un nom se terminant par aws_ec2.yml ou aws_ec2.yaml", "hosts.json"]
    answer: 2
    explain: "La plupart des plugins d'inventaire vérifient le suffixe du fichier. Un fichier nommé prod.aws_ec2.yml contenant plugin: amazon.aws.aws_ec2 est accepté, prod.yml est ignoré."
  - q: "Que cible le motif web:&prod:!web3 ?"
    options: ["Les hôtes de web ou prod, plus web3", "Les hôtes à la fois dans web et dans prod, sauf web3", "Les hôtes de web uniquement", "C'est une syntaxe invalide"]
    answer: 1
    explain: "':' fait l'union, ':&' l'intersection et ':!' l'exclusion. Le motif lit : (web) ∩ (prod) − web3."
  - q: "Où mettre l'adresse IP réelle d'un hôte dont le nom d'inventaire est web1 ?"
    options: ["Dans la variable ansible_host", "Dans la variable inventory_hostname", "Dans /etc/hosts uniquement", "Dans ansible.cfg"]
    answer: 0
    explain: "inventory_hostname est le nom logique (web1). ansible_host indique l'adresse à laquelle se connecter. Cela permet de garder des noms parlants même sans DNS."
---

## Le problème : savoir sur quoi on agit

Ansible n'agit que sur ce que l'inventaire lui décrit. Un inventaire mal pensé donne des playbooks pleins de conditions (« si le nom contient `prd`… »), des variables dupliquées et des erreurs graves, comme un redémarrage lancé sur la prod au lieu de la préprod. Un bon inventaire, c'est un parc lisible : **qui** sont les machines, **quel rôle** elles jouent, **dans quel environnement**, avec **quels paramètres**.

## Le format INI

Le plus ancien et le plus compact :

```ini
# inventory/hosts.ini
[web]
web1 ansible_host=192.168.64.11
web2 ansible_host=192.168.64.12

[db]
db1 ansible_host=192.168.64.13 ansible_user=admin

[prod:children]
web
db

[all:vars]
ansible_python_interpreter=/usr/bin/python3
```

Trois choses à noter :

- `web1` est le **nom d'inventaire** (`inventory_hostname`). `ansible_host` dit où se connecter.
- `[prod:children]` crée un groupe composé d'autres groupes.
- Deux groupes existent toujours implicitement : `all` (tous les hôtes) et `ungrouped` (ceux qui ne sont dans aucun groupe).

Les plages sont acceptées : `web[01:20].example.com` déclare vingt hôtes.

## Le format YAML

Même inventaire, plus verbeux mais plus structuré, et c'est celui qu'on retrouve dans la plupart des projets récents :

```yaml
# inventory/hosts.yml
all:
  vars:
    ansible_python_interpreter: /usr/bin/python3
  children:
    prod:
      children:
        web:
          hosts:
            web1:
              ansible_host: 192.168.64.11
            web2:
              ansible_host: 192.168.64.12
        db:
          hosts:
            db1:
              ansible_host: 192.168.64.13
              ansible_user: admin
```

> [!WARNING]
> En YAML, un hôte sans variable s'écrit `web3:` (avec les deux-points et rien derrière). Oublier les deux-points ou mélanger listes et dictionnaires donne une erreur de parsing peu explicite. Vérifie toujours avec `ansible-inventory --graph`.

## Vérifier ce qu'Ansible comprend

`ansible-inventory` est ton meilleur ami : il affiche l'inventaire tel qu'Ansible l'a **interprété**, variables fusionnées incluses.

```bash
ansible-inventory -i inventory/hosts.yml --graph
# @all:
#   |--@ungrouped:
#   |--@prod:
#   |  |--@web:
#   |  |  |--web1
#   |  |  |--web2
#   |  |--@db:
#   |  |  |--db1

ansible-inventory -i inventory/hosts.yml --graph --vars   # avec les variables
ansible-inventory -i inventory/hosts.yml --host web1      # variables finales d'un hôte
ansible-inventory -i inventory/hosts.yml --list           # tout en JSON
```

Pour lister les hôtes qu'un motif touche **sans rien exécuter** :

```bash
ansible 'web:&prod:!web2' -i inventory/hosts.yml --list-hosts
```

| Motif | Sens |
|---|---|
| `web` | Le groupe web |
| `web:db` | Union : web ou db |
| `prod:&web` | Intersection : dans prod et dans web |
| `web:!web2` | Exclusion : web sauf web2 |
| `web[0]` | Premier hôte du groupe |
| `~web\d+` | Expression régulière |

> [!TIP]
> Avant toute commande risquée, lance-la avec `--list-hosts`. Tu sauras exactement quelles machines seront touchées.

## Ranger les variables : host_vars et group_vars

Mettre les variables dans le fichier d'inventaire devient vite illisible. Ansible charge automatiquement deux dossiers **placés à côté du fichier d'inventaire** (ou à côté du playbook) :

```text
inventory/
├── hosts.yml
├── group_vars/
│   ├── all.yml           # tous les hôtes
│   ├── prod.yml          # environnement
│   ├── web.yml           # rôle fonctionnel
│   └── db/               # un dossier = plusieurs fichiers fusionnés
│       ├── main.yml
│       └── vault.yml     # secrets chiffrés (voir le module Vault)
└── host_vars/
    └── db1.yml           # spécificités d'un hôte
```

```yaml
# inventory/group_vars/web.yml
nginx_worker_connections: 1024
relay_port: 8080
```

L'ordre de priorité va du plus général au plus spécifique : `all` < groupe parent < groupe enfant < `host_vars`. Quand deux groupes de même niveau définissent la même variable, le dernier dans l'ordre alphabétique l'emporte, sauf si tu fixes `ansible_group_priority`. La règle pratique : **une variable n'est définie qu'à un seul niveau**. Si tu dois la surcharger partout, elle est mal placée.

## Les variables de connexion

| Variable | Rôle |
|---|---|
| `ansible_host` | Adresse IP ou nom DNS réel |
| `ansible_port` | Port SSH (22 par défaut) |
| `ansible_user` | Utilisateur SSH |
| `ansible_ssh_private_key_file` | Clé privée à utiliser |
| `ansible_become` / `ansible_become_method` | Élévation de privilèges (`sudo` par défaut) |
| `ansible_connection` | `ssh` (défaut), `local`, `community.docker.docker`, `winrm`, `network_cli`… |
| `ansible_python_interpreter` | Chemin de Python sur la cible |

`ansible_connection: local` est pratique pour agir sur le control node lui-même, et `community.docker.docker` permet de piloter un conteneur sans SSH.

## Organiser par environnement

Deux écoles :

1. **Un inventaire par environnement** : `inventories/staging/` et `inventories/prod/`, chacun avec ses `group_vars`. On choisit avec `-i inventories/prod`. C'est la plus sûre : impossible de toucher la prod par un motif mal écrit.
2. **Un inventaire unique** avec des groupes `staging` et `prod`. Plus simple, mais un `--limit` oublié peut coûter cher.

Pour un parc réel, préfère la première. Les groupes fonctionnels (`web`, `db`) restent identiques dans chaque environnement, seules les valeurs changent.

## L'inventaire dynamique

Dans le cloud, les machines naissent et meurent. Tenir un fichier à jour à la main est impossible. Les **plugins d'inventaire** interrogent une source (API cloud, Proxmox, Docker, Netbox…) et construisent l'inventaire à la volée.

```yaml
# inventories/aws/prod.aws_ec2.yml
plugin: amazon.aws.aws_ec2
regions:
  - eu-west-3
filters:
  instance-state-name: running
  tag:Environment: prod
keyed_groups:
  - key: tags.Role          # crée un groupe par valeur du tag Role
    prefix: role
hostnames:
  - private-ip-address
compose:
  ansible_host: private_ip_address
```

Le même principe existe pour d'autres sources : `community.docker.docker_containers`, `community.general.proxmox`, `kubernetes.core.k8s`, `google.cloud.gcp_compute`. La plupart exigent que le nom du fichier se termine par le nom du plugin (`*.aws_ec2.yml`, `*.docker.yml`…). Vérifie que le plugin est autorisé dans `ansible.cfg` :

```ini
[inventory]
enable_plugins = host_list, script, auto, yaml, ini, amazon.aws.aws_ec2
```

Tu peux combiner plusieurs sources en passant un **dossier** à `-i` : Ansible fusionne fichiers statiques et plugins, et `group_vars` s'applique aux groupes générés. Les options `keyed_groups`, `groups` et `compose` sont communes à presque tous les plugins et transforment des tags ou labels en groupes Ansible.

> [!NOTE]
> Les anciens scripts d'inventaire (un exécutable qui répond à `--list`) fonctionnent toujours, mais les plugins sont la méthode recommandée : cache intégré, configuration en YAML, maintenance par les collections.

## À retenir

- `inventory_hostname` est un nom logique, `ansible_host` l'adresse réelle.
- Groupes fonctionnels (`web`, `db`) et groupes d'environnement (`prod`) se combinent avec `children`.
- Variables dans `group_vars/` et `host_vars/`, chacune définie à un seul niveau.
- `ansible-inventory --graph` et `--list-hosts` avant toute action : tu vois ce qu'Ansible a compris.
- Dans le cloud, un plugin d'inventaire dynamique remplace le fichier statique.
