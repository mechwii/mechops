---
title: "Rôles et collections : du playbook au code réutilisable"
description: "Découper son code en rôles, distinguer defaults et vars, valider les entrées avec argument_specs, puis consommer et publier rôles et collections via Galaxy et un requirements.yml versionné."
track: ansible
order: 9
kind: lesson
level: avance
duration: 45
objectives:
  - "Créer un rôle avec ansible-galaxy et en connaître chaque répertoire"
  - "Choisir entre defaults et vars, et entre import_role et include_role"
  - "Valider les paramètres d'un rôle avec meta/argument_specs.yml"
  - "Installer rôles et collections de façon reproductible avec requirements.yml"
prerequisites:
  - "ansible/08-controle-flux"
sources:
  - title: "Ansible : argument_specs dans les rôles"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/roles/argument-specs/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Roles"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_reuse_roles.html"
  - title: "Ansible Docs — Using Ansible collections"
    url: "https://docs.ansible.com/ansible/latest/collections_guide/index.html"
  - title: "Ansible Galaxy"
    url: "https://galaxy.ansible.com/"
videos:
  - title: "Ansible : créer des rôles (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+r%C3%B4les"
    channel: "Xavki"
    lang: fr
  - title: "Ansible collections and Galaxy (search)"
    url: "https://www.youtube.com/results?search_query=ansible+collections+galaxy+requirements.yml"
    lang: en
quiz:
  - q: "Tu veux qu'un utilisateur de ton rôle puisse changer le port d'écoute via group_vars. Où définir la valeur par défaut ?"
    options: ["roles/relay/vars/main.yml", "roles/relay/defaults/main.yml", "roles/relay/meta/main.yml", "Dans le template"]
    answer: 1
    explain: "defaults a la priorité la plus basse : n'importe quelle source (inventaire, play, -e) la surcharge. vars a une priorité élevée qui écraserait les group_vars de l'utilisateur."
  - q: "Quand meta/argument_specs.yml est présent, que se passe-t-il au lancement du rôle ?"
    options: ["Rien, c'est de la documentation", "Ansible insère une tâche de validation qui échoue si un paramètre requis manque ou a un mauvais type", "Le rôle est publié sur Galaxy", "Les defaults sont ignorés"]
    answer: 1
    explain: "Depuis ansible-core 2.11, la validation s'exécute automatiquement en début de rôle. Elle sert aussi de documentation lisible avec ansible-doc -t role."
  - q: "Quelle différence entre import_role et include_role ?"
    options: ["Aucune", "import_role est statique (résolu au parsing, tags et when propagés aux tâches), include_role est dynamique (résolu à l'exécution, utilisable dans une boucle)", "include_role est obsolète", "import_role ne fonctionne qu'avec Galaxy"]
    answer: 1
    explain: "Un import est remplacé par ses tâches avant l'exécution : --list-tasks les voit. Un include est évalué au moment où il est atteint, ce qui permet loop et des noms de rôle variables."
  - q: "Comment référencer le module ufw de la collection community.general ?"
    options: ["ufw", "community.general.ufw", "general.ufw", "galaxy.community.ufw"]
    answer: 1
    explain: "Un FQCN suit la forme namespace.collection.module. Le nom court peut fonctionner mais devient ambigu dès que deux collections exposent le même nom."
---

## Le problème : le playbook de 600 lignes

Le playbook du lab précédent fonctionne. Puis on ajoute HAProxy, PostgreSQL, le durcissement, la supervision. Six mois plus tard, `site.yml` fait 600 lignes, chaque équipe en a une copie légèrement différente, et corriger un bug demande de le faire en cinq endroits. Il faut des **unités réutilisables, paramétrables et testables** : les rôles. Et pour les partager entre projets, les **collections**.

## L'anatomie d'un rôle

```bash
ansible-galaxy role init roles/relay
```

```text
roles/relay/
├── defaults/main.yml        # paramètres publics, faible priorité, à surcharger
├── vars/main.yml            # constantes internes, haute priorité
├── tasks/main.yml           # point d'entrée des tâches
├── handlers/main.yml        # handlers du rôle
├── templates/               # fichiers .j2 (cherchés ici par template:)
├── files/                   # fichiers statiques (cherchés ici par copy:)
├── meta/main.yml            # auteur, plateformes, dépendances
├── meta/argument_specs.yml  # contrat d'entrée, validé à l'exécution
├── tests/                   # inventaire et playbook de test minimal
└── README.md
```

Seuls les dossiers utiles sont nécessaires. Un rôle simple peut se contenter de `defaults`, `tasks`, `handlers`, `templates` et `meta`.

Découpe `tasks/main.yml` en fichiers thématiques :

```yaml
# roles/relay/tasks/main.yml
- name: Installer relay
  ansible.builtin.import_tasks: install.yml

- name: Configurer relay
  ansible.builtin.import_tasks: config.yml

- name: Gérer le service relay
  ansible.builtin.import_tasks: service.yml
```

## defaults ou vars : la question qui compte

| | `defaults/main.yml` | `vars/main.yml` |
|---|---|---|
| Priorité | La plus basse de toutes | Plus haute que l'inventaire et le play |
| Rôle | Interface publique du rôle | Détails internes |
| Exemple | `relay_port: 8080` | `relay_packages_debian: [python3-venv, git]` |
| Surchargeable par group_vars | Oui | Non (en pratique) |

```yaml
# roles/relay/defaults/main.yml
relay_version: "1.0.0"
relay_port: 8080
relay_log_level: INFO
relay_home: /opt/relay
relay_repo: https://github.com/mechwii/mechops.git
relay_repo_version: main
relay_database_url: ""
```

Préfixe **toutes** les variables par le nom du rôle. Deux rôles qui définissent chacun `port` se marchent dessus, et le bug est pénible à trouver.

Les variables propres à une distribution se chargent dynamiquement :

```yaml
- name: Charger les variables de la distribution
  ansible.builtin.include_vars: "{{ item }}"
  with_first_found:
    - "{{ ansible_facts['distribution'] }}-{{ ansible_facts['distribution_major_version'] }}.yml"
    - "{{ ansible_facts['os_family'] }}.yml"
    - default.yml
```

## Le contrat d'entrée : argument_specs

Un rôle mal paramétré échoue souvent loin de la cause : une variable mal typée casse un template à la vingtième tâche. `meta/argument_specs.yml` déclare les paramètres attendus, et Ansible les **valide avant la première tâche** :

```yaml
# roles/relay/meta/argument_specs.yml
argument_specs:
  main:
    short_description: Déploie l'API relay comme service systemd
    options:
      relay_version:
        type: str
        required: true
        description: Version annoncée par l'application.
      relay_port:
        type: int
        default: 8080
        description: Port d'écoute local.
      relay_log_level:
        type: str
        choices: [DEBUG, INFO, WARNING, ERROR]
        default: INFO
      relay_database_url:
        type: str
        default: ""
        no_log: true
        description: URL PostgreSQL, vide pour le stockage en mémoire.
```

```bash
ansible-doc -t role -r roles relay      # la documentation générée
```

Avec `relay_port: "huit mille"`, le play échoue immédiatement sur la tâche `Validating arguments against arg spec main`, avec un message clair. Les `default` déclarés ici servent à la documentation ; garde-les **identiques** à `defaults/main.yml`, qui reste la source effective.

## Utiliser un rôle

Trois façons, à choisir selon le besoin :

```yaml
- name: Serveurs web
  hosts: web
  become: true
  roles:                                   # 1. classique, statique
    - role: relay
      vars:
        relay_version: "1.1.0"

  tasks:
    - name: Rôle statique au milieu des tâches
      ansible.builtin.import_role:         # 2. statique : tags et when propagés
        name: nginx

    - name: Rôle dynamique, conditionnel ou en boucle
      ansible.builtin.include_role:        # 3. dynamique : évalué à l'exécution
        name: "{{ item }}"
      loop: [node_exporter, promtail]
      when: monitoring_enabled | bool
```

Ordre d'exécution d'un play : `pre_tasks` → handlers → `roles` → `tasks` → handlers → `post_tasks` → handlers.

Les **dépendances** se déclarent dans `meta/main.yml` (`dependencies: [{ role: common }]`). Elles s'exécutent avant le rôle, une seule fois par jeu de paramètres. Utilise-les avec parcimonie : des dépendances implicites rendent l'ordre d'exécution difficile à suivre. Lister les rôles explicitement dans le playbook est souvent plus clair.

## Les collections

Depuis Ansible 2.10, les modules, plugins et rôles sont distribués en **collections**, nommées `namespace.collection` : `ansible.builtin` (livrée avec ansible-core), `ansible.posix`, `community.general`, `community.docker`, `amazon.aws`, `kubernetes.core`…

```bash
ansible-galaxy collection list
ansible-galaxy collection install community.general
ansible-doc -l community.general | wc -l
```

Une collection peut contenir des modules, des plugins (filtres, lookups, inventaires, callbacks), des rôles et des playbooks. Les collections sont installées par défaut dans `~/.ansible/collections`, ou dans le chemin défini par `collections_path` dans `ansible.cfg`.

## requirements.yml : des dépendances reproductibles

Ne compte jamais sur « ce qui est installé sur ma machine ». Déclare tout :

```yaml
# requirements.yml
collections:
  - name: community.general
    version: ">=9.0.0,<11.0.0"
  - name: ansible.posix
  - name: community.docker
  - name: https://github.com/mon-org/mon-namespace-infra.git
    type: git
    version: v1.4.0

roles:
  - name: geerlingguy.docker
    version: "<tag publié sur Galaxy>"   # fixe la version que tu as testée
  - name: hardening
    src: https://github.com/mon-org/ansible-role-hardening.git
    scm: git
    version: v2.0.0
```

```bash
ansible-galaxy install -r requirements.yml                # rôles et collections
ansible-galaxy collection install -r requirements.yml -p ./collections
```

> [!TIP]
> Pour des exécutions reproductibles en CI, fixe des versions (ou des plages bornées) et installe les collections dans le projet (`-p ./collections` + `collections_path = ./collections` dans `ansible.cfg`). Les environnements d'exécution (voir le module sur Ansible à l'échelle) poussent cette logique jusqu'à l'image de conteneur.

## Choisir un rôle sur Galaxy

[Galaxy](https://galaxy.ansible.com/) héberge des milliers de rôles et collections communautaires. Avant d'en adopter un :

1. Regarde la date du dernier commit, les issues ouvertes et le nombre de téléchargements.
2. Lis `defaults/main.yml` : c'est son interface. Un rôle sans variables bien nommées sera pénible.
3. Vérifie la présence de tests Molecule et d'une CI.
4. Lis les tâches : un rôle tiers s'exécute en root sur tes serveurs.

Les rôles de Jeff Geerling (`geerlingguy.*`) et les collections certifiées ou validées par Red Hat sont des valeurs sûres. Pour du code critique (durcissement, sécurité), beaucoup d'équipes préfèrent forker ou écrire leur propre rôle.

## Créer sa propre collection

Quand tu as plusieurs rôles et quelques filtres maison :

```bash
ansible-galaxy collection init monorg.infra
# monorg/infra/{galaxy.yml, roles/, plugins/, playbooks/, meta/runtime.yml}
ansible-galaxy collection build monorg/infra
ansible-galaxy collection install monorg-infra-1.0.0.tar.gz
```

On appelle ensuite `monorg.infra.relay` comme n'importe quel rôle. La publication peut se faire sur Galaxy, sur un Automation Hub privé, ou simplement depuis un dépôt Git référencé dans `requirements.yml`.

## Une arborescence de projet qui tient la route

```text
ansible/
├── ansible.cfg
├── requirements.yml
├── inventories/{staging,prod}/{hosts.yml,group_vars/,host_vars/}
├── playbooks/{site.yml,web.yml,hardening.yml}
├── roles/{relay,nginx,hardening}/
└── collections/            # installées, ignorées par Git
```

## À retenir

- Un rôle encapsule tâches, templates, handlers et variables derrière une interface : `defaults/main.yml`.
- `defaults` pour ce qui se surcharge, `vars` pour l'interne ; toujours préfixer par le nom du rôle.
- `meta/argument_specs.yml` valide les entrées avant la première tâche et documente le rôle.
- `import_*` est statique, `include_*` dynamique (boucles, conditions, noms variables).
- `requirements.yml` versionné rend rôles et collections reproductibles ; audite tout rôle tiers avant usage.
