---
title: "Contrôle de flux : conditions, boucles, erreurs et rolling updates"
description: "Maîtriser when, loop, block/rescue/always, failed_when et changed_when, déléguer avec delegate_to et run_once, et orchestrer des mises à jour progressives sans interruption avec serial."
track: ansible
order: 8
kind: lesson
level: avance
duration: 45
objectives:
  - "Écrire des conditions when robustes et des boucles loop avec loop_control"
  - "Gérer les erreurs avec block, rescue et always, et redéfinir échec et changement"
  - "Déléguer une tâche à un autre hôte et l'exécuter une seule fois"
  - "Orchestrer une mise à jour progressive avec serial, max_fail_percentage et des tests de santé"
prerequisites:
  - "ansible/07-lab-nginx"
sources:
  - title: "Ansible : le parcours complet"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/parcours/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Conditionals"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_conditionals.html"
  - title: "Ansible Docs — Loops"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_loops.html"
  - title: "Ansible Docs — Controlling playbook execution: strategies and more"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_strategies.html"
  - title: "Ansible Docs — Error handling in playbooks"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_error_handling.html"
videos:
  - title: "Ansible : boucles, conditions et blocks (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+boucles+conditions+block"
    channel: "Xavki"
    lang: fr
  - title: "Ansible rolling updates with serial (search)"
    url: "https://www.youtube.com/results?search_query=ansible+rolling+update+serial+delegate_to"
    lang: en
quiz:
  - q: "Avec serial: [1, \"50%\"] sur 10 hôtes, comment se découpent les lots ?"
    options: ["10 lots de 1", "Un lot de 1, puis des lots de 5 jusqu'à épuisement", "Un lot de 1 puis un lot de 9", "Deux lots de 5"]
    answer: 1
    explain: "Le dernier élément de la liste se répète. On a donc 1 (canari), puis 5, puis les 4 restants."
  - q: "Dans un bloc avec rescue, une tâche du bloc échoue et la section rescue réussit. Quel est l'état final de l'hôte ?"
    options: ["failed", "L'hôte continue le play ; l'échec est considéré comme rattrapé", "unreachable", "Le play s'arrête pour tous les hôtes"]
    answer: 1
    explain: "rescue fonctionne comme un catch : si elle se termine sans erreur, l'hôte n'est plus en échec et poursuit le play. Le récapitulatif compte l'échec dans rescued."
  - q: "Que fait delegate_to: localhost combiné à run_once: true sur un play de 20 hôtes ?"
    options: ["Exécute la tâche 20 fois sur le control node", "Exécute la tâche une seule fois, sur le control node", "Exécute la tâche sur le premier hôte uniquement, à distance", "Erreur de syntaxe"]
    answer: 1
    explain: "delegate_to change la machine qui exécute, run_once limite à une exécution. Utile pour un appel d'API ou une notification en début ou fin de déploiement."
  - q: "Pourquoi « when: relay_enabled » peut-il donner un résultat faux quand la variable vient de -e relay_enabled=false ?"
    options: ["when ne lit pas les extra vars", "-e passe la chaîne \"false\", qui est vraie ; il faut écrire when: relay_enabled | bool", "false n'est pas un mot-clé YAML", "when doit être entre accolades"]
    answer: 1
    explain: "Une extra var en cle=valeur est toujours une chaîne. Une chaîne non vide est vraie. Le filtre bool interprète correctement false, no, 0 et off."
---

## Le problème : le monde réel n'est pas linéaire

Un parc mélange Ubuntu et Rocky Linux. Il faut créer quinze utilisateurs. Une migration de base doit être annulée si elle échoue. Une mise à jour de relay ne doit jamais couper le service : un serveur à la fois, retiré du load balancer, mis à jour, testé, remis en ligne. Tout cela demande de contrôler **quand**, **combien de fois**, **où** et **dans quel ordre** une tâche s'exécute.

## Conditions avec when

`when` prend une expression Jinja2 **sans accolades** :

```yaml
- name: Installer les paquets sur Debian et Ubuntu
  ansible.builtin.apt:
    name: nginx
    state: present
  when: ansible_facts['os_family'] == "Debian"

- name: Installer les paquets sur la famille Red Hat
  ansible.builtin.dnf:
    name: nginx
    state: present
  when: ansible_facts['os_family'] == "RedHat"

- name: Activer le mode debug
  ansible.builtin.lineinfile:
    path: /etc/relay/relay.env
    regexp: "^LOG_LEVEL="
    line: "LOG_LEVEL=DEBUG"
  when:
    - relay_debug | bool          # une liste = ET logique
    - "'staging' in group_names"
```

Tests utiles : `is defined`, `is not defined`, `is succeeded`, `is failed`, `is changed`, `is skipped`, `in`, `is version('2.0', '>=')`.

```yaml
- name: Vérifier si relay est déjà installé
  ansible.builtin.stat:
    path: /opt/relay/venv/bin/python
  register: venv

- name: Créer le virtualenv
  ansible.builtin.command: python3 -m venv /opt/relay/venv
  when: not venv.stat.exists
```

## Boucles avec loop

`loop` est la syntaxe moderne. Elle remplace la plupart des `with_*` (`with_items`, `with_dict`…), qui restent supportés mais ne sont plus recommandés.

```yaml
- name: Créer les comptes d'administration
  ansible.builtin.user:
    name: "{{ item.name }}"
    groups: "{{ item.groups }}"
    append: true
    shell: /bin/bash
  loop: "{{ admin_users }}"
  loop_control:
    label: "{{ item.name }}"     # sortie lisible, sans afficher tout le dictionnaire
```

```yaml
# group_vars/all.yml
admin_users:
  - { name: alice, groups: [sudo] }
  - { name: bob, groups: [sudo, adm] }
```

Itérer sur un dictionnaire se fait avec `dict2items` :

```yaml
- name: Régler les paramètres noyau
  ansible.posix.sysctl:
    name: "{{ item.key }}"
    value: "{{ item.value }}"
    state: present
  loop: "{{ sysctl_settings | dict2items }}"
```

Équivalences des anciennes syntaxes :

| Ancienne forme | Forme moderne |
|---|---|
| `with_items: "{{ l }}"` | `loop: "{{ l \| flatten(levels=1) }}"` |
| `with_dict: "{{ d }}"` | `loop: "{{ d \| dict2items }}"` |
| `with_subelements` | `loop: "{{ l \| subelements('cle') }}"` |
| `with_nested` | `loop: "{{ a \| product(b) \| list }}"` |
| `with_fileglob` | `loop: "{{ query('fileglob', 'files/*.conf') }}"` |

`loop_control` propose aussi `index_var` (numéro d'itération), `loop_var` (renommer `item`, indispensable dans les boucles imbriquées via `include_tasks`) et `pause` (secondes entre deux itérations).

> [!TIP]
> Quand un module accepte une liste, passe-la directement plutôt que de boucler : `ansible.builtin.apt: name: [nginx, git, curl]` fait une seule transaction apt au lieu de trois.

## Réessayer : until

Pour attendre qu'un service soit prêt :

```yaml
- name: Attendre que relay réponde
  ansible.builtin.uri:
    url: "http://127.0.0.1:8080/readyz"
  register: ready
  until: ready.status == 200
  retries: 20
  delay: 3
```

Pour un port TCP, `ansible.builtin.wait_for` est plus simple : `ansible.builtin.wait_for: port=8080 timeout=60`.

## Redéfinir l'échec et le changement

Par défaut, une tâche échoue si le module le dit (pour `command`, si le code retour est non nul) et elle est `changed` si le module le dit. Tu peux réécrire ces deux règles :

```yaml
- name: Lire l'état des migrations
  ansible.builtin.command: /opt/relay/venv/bin/python -m relay.migrate --status
  register: mig
  changed_when: false                    # lecture seule : jamais changed
  failed_when: mig.rc not in [0, 3]      # 3 = migrations en attente, pas une erreur

- name: Appliquer les migrations
  ansible.builtin.command: /opt/relay/venv/bin/python -m relay.migrate
  register: apply
  changed_when: "'Applied' in apply.stdout"
  when: mig.rc == 3
```

`ignore_errors: true` laisse le play continuer malgré un échec, mais l'erreur reste rouge dans la sortie et masque souvent un vrai problème. Préfère `failed_when` qui exprime précisément ce que tu acceptes.

## block, rescue, always

Un `block` regroupe des tâches pour leur appliquer des propriétés communes (`when`, `become`, `tags`) et pour gérer les erreurs comme un `try/catch/finally` :

```yaml
- name: Déployer une nouvelle version de relay
  block:
    - name: Basculer le lien vers la nouvelle version
      ansible.builtin.file:
        src: "/opt/relay/releases/{{ relay_version }}"
        dest: /opt/relay/current
        state: link
    - name: Redémarrer relay
      ansible.builtin.systemd_service:
        name: relay
        state: restarted
    - name: Contrôler la santé
      ansible.builtin.uri:
        url: http://127.0.0.1:8080/healthz
      register: h
      until: h.status == 200
      retries: 10
      delay: 2
  rescue:
    - name: Revenir à la version précédente
      ansible.builtin.file:
        src: "/opt/relay/releases/{{ relay_previous_version }}"
        dest: /opt/relay/current
        state: link
    - name: Redémarrer sur l'ancienne version
      ansible.builtin.systemd_service:
        name: relay
        state: restarted
    - name: Signaler l'échec
      ansible.builtin.fail:
        msg: "Déploiement de {{ relay_version }} annulé : {{ ansible_failed_task.name }}"
  always:
    - name: Journaliser la tentative
      ansible.builtin.lineinfile:
        path: /var/log/relay-deploy.log
        line: "{{ relay_version }} tenté par Ansible"
        create: true
        mode: "0644"
```

Dans `rescue`, `ansible_failed_task` et `ansible_failed_result` décrivent la tâche fautive. Le `fail` final est volontaire : on a restauré le service, mais le déploiement doit rester marqué en échec pour que la CI le signale.

## delegate_to et run_once

`delegate_to` exécute une tâche **pour** l'hôte courant mais **sur** une autre machine. `run_once` l'exécute une seule fois pour tout le lot.

```yaml
- name: Retirer le serveur du load balancer
  community.general.haproxy:
    state: disabled
    host: "{{ inventory_hostname }}"
    backend: relay_backends
    socket: /run/haproxy/admin.sock
  delegate_to: "{{ item }}"
  loop: "{{ groups['lb'] }}"

- name: Annoncer le déploiement
  ansible.builtin.uri:
    url: "{{ chat_webhook_url }}"
    method: POST
    body_format: json
    body: { text: "Déploiement relay {{ relay_version }} en cours" }
  delegate_to: localhost
  run_once: true
```

Attention : les facts utilisés dans une tâche déléguée restent ceux de l'hôte courant, pas ceux de la machine déléguée (sauf avec `delegate_facts: true` sur une collecte de facts).

## Rolling update avec serial

Par défaut, chaque tâche s'exécute sur **tous** les hôtes avant la suivante. Pour un déploiement, c'est dangereux : si la nouvelle version est cassée, tout le parc l'est en même temps. `serial` découpe le play en lots qui le traversent **entièrement** l'un après l'autre.

```yaml
- name: Mise à jour progressive de relay
  hosts: web
  become: true
  serial:
    - 1          # un canari
    - "50%"      # puis 50 % du nombre total d'hôtes par lot
  max_fail_percentage: 0
  pre_tasks:
    - name: Sortir l'hôte du pool
      community.general.haproxy:
        state: disabled
        host: "{{ inventory_hostname }}"
        backend: relay_backends
        socket: /run/haproxy/admin.sock
      delegate_to: "{{ groups['lb'][0] }}"
  roles:
    - relay
  post_tasks:
    - name: Vérifier la santé locale
      ansible.builtin.uri:
        url: http://127.0.0.1:8080/healthz
      register: h
      until: h.status == 200
      retries: 15
      delay: 2
    - name: Remettre l'hôte dans le pool
      community.general.haproxy:
        state: enabled
        host: "{{ inventory_hostname }}"
        backend: relay_backends
        socket: /run/haproxy/admin.sock
        wait: true
      delegate_to: "{{ groups['lb'][0] }}"
```

```text
lot 1 : node1           → retiré, mis à jour, testé, remis   (canari)
lot 2 : node2, node3    → idem
lot 3 : node4, node5    → idem
Un échec dans un lot (max_fail_percentage: 0) arrête tout : les lots suivants ne sont pas touchés.
```

Les options associées :

| Option | Effet |
|---|---|
| `serial` | Taille des lots (nombre, pourcentage ou liste progressive) |
| `max_fail_percentage` | Seuil d'échec qui arrête le play, évalué par lot |
| `any_errors_fatal: true` | Le moindre échec arrête tout immédiatement |
| `throttle: 2` | Limite le parallélisme d'**une** tâche (une migration, un appel d'API) |
| `order: shuffle` | Ordre des hôtes (`inventory`, `sorted`, `reverse_inventory`, `shuffle`) |

> [!IMPORTANT]
> Les handlers tournent à la fin de **chaque lot**, pas à la fin du play. C'est ce qu'on veut : chaque serveur est redémarré et vérifié avant de passer au lot suivant.

## À retenir

- `when` sans accolades, avec `| bool` pour toute variable qui peut arriver sous forme de chaîne.
- `loop` + `loop_control.label` remplacent les `with_*` ; passe les listes directement aux modules qui les acceptent.
- `failed_when` et `changed_when` disent la vérité sur une commande ; `ignore_errors` la cache.
- `block/rescue/always` permet un retour arrière propre, terminé par un `fail` explicite.
- `serial` + tests de santé + `delegate_to` vers le load balancer = déploiement sans interruption.
