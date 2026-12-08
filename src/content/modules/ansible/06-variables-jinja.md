---
title: "Variables, facts et templates Jinja2"
description: "D'où viennent les variables Ansible et laquelle gagne, comment exploiter facts, register et variables magiques, puis générer des fichiers de configuration avec les templates et filtres Jinja2."
track: ansible
order: 6
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Situer une variable dans l'ordre de priorité et diagnostiquer laquelle s'applique"
  - "Exploiter facts, register, set_fact et variables magiques comme hostvars et groups"
  - "Écrire un template Jinja2 avec conditions, boucles et filtres"
  - "Éviter les pièges classiques de typage, de valeurs par défaut et d'espaces"
prerequisites:
  - "ansible/05-playbooks"
sources:
  - title: "Ansible : le parcours complet"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/parcours/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Using variables (precedence)"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_variables.html"
  - title: "Ansible Docs — Using filters to manipulate data"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_filters.html"
  - title: "Ansible Docs — Special variables"
    url: "https://docs.ansible.com/ansible/latest/reference_appendices/special_variables.html"
videos:
  - title: "Ansible : variables et templates Jinja2 (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+variables+jinja"
    channel: "Xavki"
    lang: fr
  - title: "Ansible variables precedence and Jinja2 (search)"
    url: "https://www.youtube.com/results?search_query=ansible+variables+precedence+jinja2+templates"
    lang: en
quiz:
  - q: "Une variable relay_port vaut 8080 dans les defaults du rôle, 9000 dans group_vars/web.yml et 7000 via -e relay_port=7000. Quelle valeur s'applique ?"
    options: ["8080", "9000", "7000", "Erreur de conflit"]
    answer: 2
    explain: "Les extra vars (-e) ont la priorité la plus haute. Les defaults de rôle sont tout en bas : c'est pour cela qu'on y met les valeurs destinées à être surchargées."
  - q: "Comment lire l'adresse IP de node3 depuis une tâche qui s'exécute sur node1 ?"
    options: ["ansible_default_ipv4.address", "hostvars['node3']['ansible_default_ipv4']['address']", "groups['node3'].ip", "C'est impossible, chaque hôte est isolé"]
    answer: 1
    explain: "hostvars donne accès aux variables et facts de tous les hôtes du play. Il faut que les facts de node3 aient été collectés (dans ce play ou via le cache)."
  - q: "Pourquoi « {{ port | default(8080) }} » ne protège-t-il pas contre une variable définie mais vide ?"
    options: ["default ne fonctionne que sur les listes", "default ne s'applique que si la variable est indéfinie, sauf avec default(8080, true)", "Il faut écrire default=8080", "Une variable vide est toujours indéfinie"]
    answer: 1
    explain: "Par défaut, le filtre ne remplace que les variables non définies. Le second argument true étend le remplacement aux valeurs « fausses » comme une chaîne vide."
  - q: "Que contient une variable enregistrée avec register sur une tâche ansible.builtin.command ?"
    options: ["Seulement la sortie standard", "Un dictionnaire avec stdout, stderr, rc, changed, stdout_lines, etc.", "Un booléen", "Le texte du playbook"]
    answer: 1
    explain: "register capture le résultat complet du module. On accède ensuite à result.stdout, result.rc ou result.stdout_lines."
---

## Le problème : un seul code, des contextes différents

Ton playbook déploie `relay` sur trois environnements. Le port, le nombre de workers, l'URL de la base et le niveau de log changent. Les adresses des autres machines (le proxy doit connaître ses backends) ne sont connues qu'à l'exécution. Écrire un playbook par environnement serait absurde. Les **variables** séparent le *quoi* (le code) du *combien* (les valeurs), et les **templates** transforment ces valeurs en fichiers de configuration.

## Où définir une variable

```yaml
# 1. Dans le play
- hosts: web
  vars:
    relay_port: 8080
  vars_files:
    - vars/relay.yml

# 2. Dans l'inventaire : group_vars/web.yml, host_vars/node1.yml
# 3. Dans un rôle : defaults/main.yml (à surcharger), vars/main.yml (interne)
# 4. À l'exécution
#    ansible-playbook site.yml -e relay_port=9090 -e @vars/prod.yml
```

Noms de variables : lettres minuscules, chiffres et `_`, préfixées par le nom du rôle (`relay_port` plutôt que `port`) pour éviter les collisions. Pas de tirets : `relay-port` serait lu comme une soustraction dans Jinja2.

## L'ordre de priorité

Ansible fusionne les variables venues de plus de vingt sources. Tu n'as pas besoin de toutes les retenir, mais tu dois connaître l'ossature, du **moins prioritaire** au **plus prioritaire** :

| Rang | Source |
|---|---|
| Bas | Defaults de rôle (`roles/x/defaults/main.yml`) |
| | Inventaire : `group_vars/all`, puis groupes parents, puis groupes enfants |
| | Inventaire : `host_vars` |
| | Facts de l'hôte |
| | `vars` du play, `vars_prompt`, `vars_files` |
| | Vars de rôle (`roles/x/vars/main.yml`) |
| | Vars de bloc, puis vars de tâche |
| | `include_vars`, puis `set_fact` et `register` |
| | Paramètres de rôle et d'include |
| Haut | Extra vars (`-e`) : gagnent toujours |

Pour savoir quelle valeur s'applique réellement :

```bash
ansible-inventory --host node1                       # vue inventaire
ansible node1 -m ansible.builtin.debug -a "var=relay_port"
```

> [!TIP]
> Règle de conception : les valeurs **destinées à être changées** vont dans `defaults/` du rôle ; les valeurs **propres à un environnement ou un groupe** vont dans `group_vars/` ; `-e` est réservé aux surcharges ponctuelles (une version à déployer). Si tu dois utiliser `-e` en permanence, ta structure est à revoir.

## Les facts

Au début de chaque play, le module `ansible.builtin.setup` collecte des **facts** : OS, interfaces réseau, CPU, mémoire, disques. Ils sont rangés dans `ansible_facts` :

```yaml
- name: Afficher quelques facts
  ansible.builtin.debug:
    msg: >-
      {{ ansible_facts['hostname'] }} tourne sous
      {{ ansible_facts['distribution'] }} {{ ansible_facts['distribution_version'] }}
      avec {{ ansible_facts['memtotal_mb'] }} Mo et l'IP
      {{ ansible_facts['default_ipv4']['address'] }}
```

Explore-les avec `ansible node1 -m ansible.builtin.setup | less`. Tu peux aussi définir des **facts locaux** : un fichier `/etc/ansible/facts.d/relay.fact` (INI ou JSON) sur la cible apparaît dans `ansible_facts['ansible_local']['relay']`.

## register et set_fact

`register` capture le résultat d'une tâche :

```yaml
- name: Lire la version de Python
  ansible.builtin.command: python3 --version
  register: py
  changed_when: false

- name: Afficher le résultat
  ansible.builtin.debug:
    msg: "rc={{ py.rc }} sortie={{ py.stdout }}"
```

`set_fact` calcule une variable pendant l'exécution, au niveau de l'hôte :

```yaml
- name: Calculer le nombre de workers
  ansible.builtin.set_fact:
    relay_workers: "{{ [ansible_facts['processor_vcpus'] * 2, 8] | min }}"
```

## Les variables magiques

Ansible fournit des variables que tu ne peux pas redéfinir :

| Variable | Contenu |
|---|---|
| `inventory_hostname` | Nom de l'hôte dans l'inventaire |
| `group_names` | Groupes de l'hôte courant |
| `groups` | Dictionnaire groupe → liste d'hôtes |
| `hostvars` | Variables et facts de **tous** les hôtes |
| `ansible_play_hosts` | Hôtes encore actifs dans le play |
| `ansible_check_mode` | `true` si on est en `--check` |
| `playbook_dir`, `role_path` | Chemins utiles pour les fichiers |

C'est ce qui permet à un hôte de connaître les autres :

```yaml
- name: Lister les backends web
  ansible.builtin.debug:
    msg: "{{ groups['web'] | map('extract', hostvars, 'ansible_host') | list }}"
```

## Les templates Jinja2

Un template est un fichier texte `.j2` interprété sur le control node avant d'être copié. Trois délimiteurs :

- `{{ expression }}` : affiche une valeur ;
- `{% instruction %}` : `if`, `for`, `set` ;
- `{# commentaire #}` : n'apparaît pas dans le résultat.

```jinja
{# templates/relay.env.j2 #}
# {{ ansible_managed }}
PORT={{ relay_port }}
APP_VERSION={{ relay_version }}
LOG_LEVEL={{ relay_log_level | default('INFO') | upper }}
{% if relay_database_url is defined %}
DATABASE_URL={{ relay_database_url }}
{% endif %}
```

Et une boucle sur des hôtes, pour un proxy :

```jinja
{# templates/upstream.conf.j2 #}
upstream relay_backends {
{% for host in groups['web'] | sort %}
    server {{ hostvars[host]['ansible_host'] }}:{{ relay_port }} max_fails=3;
{% endfor %}
}
```

```yaml
- name: Configurer l'upstream
  ansible.builtin.template:
    src: upstream.conf.j2
    dest: /etc/nginx/conf.d/upstream.conf
    mode: "0644"
  notify: Recharger nginx
```

`{{ ansible_managed }}` insère un bandeau « fichier géré par Ansible » : un avertissement utile pour l'administrateur tenté d'éditer à la main.

> [!NOTE]
> Les espaces et retours à la ligne autour des balises `{% %}` se retrouvent dans le fichier. Utilise `{%- ... -%}` pour les supprimer, ou l'option `trim_blocks` (active par défaut dans le module template).

## Les filtres indispensables

| Filtre | Exemple | Résultat |
|---|---|---|
| `default` | `{{ x \| default('a') }}` | Valeur de repli |
| `mandatory` | `{{ db_url \| mandatory }}` | Échoue si non défini |
| `bool` / `int` | `{{ "yes" \| bool }}` | Conversion de type |
| `upper`, `lower`, `replace`, `regex_replace` | `{{ name \| regex_replace('-', '_') }}` | Chaînes |
| `join`, `sort`, `unique`, `min`, `max` | `{{ ports \| sort \| join(',') }}` | Listes |
| `selectattr`, `map` | `{{ users \| selectattr('admin') \| map(attribute='name') \| list }}` | Filtrage |
| `combine` | `{{ defaults \| combine(overrides, recursive=true) }}` | Fusion de dictionnaires |
| `dict2items` / `items2dict` | `{{ sysctl \| dict2items }}` | Itérer sur un dictionnaire |
| `to_nice_yaml`, `to_json`, `from_json` | `{{ config \| to_nice_yaml }}` | Sérialisation |
| `password_hash` | `{{ pw \| password_hash('sha512') }}` | Mot de passe pour `user` |
| `b64encode`, `hash('sha256')` | `{{ s \| b64encode }}` | Encodage |

Pour tester un filtre sans écrire de playbook :

```bash
ansible localhost -m ansible.builtin.debug -a "msg={{ [3,1,2] | sort | join('-') }}"
```

## Les pièges classiques

- **Les guillemets** : une valeur YAML qui commence par `{{` doit être entre guillemets (`port: "{{ relay_port }}"`), sinon YAML croit lire un dictionnaire.
- **Les types** : `-e relay_debug=false` donne la **chaîne** `"false"`, qui est vraie en Jinja2. Utilise `when: relay_debug | bool`, ou passe du JSON : `-e '{"relay_debug": false}'`.
- **Les variables indéfinies** : Ansible échoue par défaut, ce qui est une bonne chose. N'abuse pas de `default()` pour masquer des oublis ; utilise `mandatory` pour les valeurs critiques.
- **Les secrets dans les templates** : `--diff` les affiche. Ajoute `diff: false` sur la tâche.

## À retenir

- Les defaults de rôle sont tout en bas, les extra vars tout en haut ; une variable doit vivre à un seul endroit.
- Facts, `register` et `set_fact` produisent des variables à l'exécution ; `hostvars` et `groups` font communiquer les hôtes.
- Un template `.j2` est rendu sur le control node : `{{ }}` pour afficher, `{% %}` pour la logique.
- `default`, `mandatory`, `bool`, `combine`, `dict2items` et `selectattr` couvrent l'essentiel des besoins.
- Méfie-toi des chaînes `"false"`, des valeurs non quotées et des secrets affichés par `--diff`.
