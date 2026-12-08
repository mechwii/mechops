---
title: "Playbooks : plays, tâches et handlers"
description: "Écrire des playbooks lisibles et idempotents : structure d'un play, become, handlers déclenchés par notify, tags, statut changed, et les options d'ansible-playbook qui sécurisent chaque exécution."
track: ansible
order: 5
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Structurer un playbook en plays et tâches nommées"
  - "Déclencher des redémarrages uniquement quand c'est nécessaire avec les handlers"
  - "Utiliser become, tags et --limit pour cibler précisément une exécution"
  - "Contrôler l'idempotence d'un playbook et l'exécuter en mode check et diff"
prerequisites:
  - "ansible/04-modules-adhoc"
sources:
  - title: "Ansible : les handlers"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/ecrire-code/playbooks/handlers/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Ansible playbooks"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_intro.html"
  - title: "Ansible Docs — Handlers: running operations on change"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_handlers.html"
  - title: "Ansible Docs — Tags"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_tags.html"
videos:
  - title: "Ansible : premiers playbooks (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+playbook"
    channel: "Xavki"
    lang: fr
  - title: "Ansible playbooks tutorial (search)"
    url: "https://www.youtube.com/results?search_query=ansible+playbook+handlers+tutorial"
    lang: en
quiz:
  - q: "Trois tâches modifient la configuration nginx et notifient toutes le handler « recharger nginx ». Combien de fois nginx est-il rechargé ?"
    options: ["Trois fois, après chaque tâche", "Une seule fois, à la fin du play (ou au prochain flush_handlers)", "Zéro fois si la dernière tâche est ok", "Cela dépend du nombre de forks"]
    answer: 1
    explain: "Un handler notifié plusieurs fois ne s'exécute qu'une fois, à la fin du bloc de tâches du play. C'est tout son intérêt : regrouper les redémarrages."
  - q: "Une tâche échoue sur node2 après que node2 a modifié sa configuration et notifié un handler. Que devient le handler sur node2 par défaut ?"
    options: ["Il s'exécute quand même", "Il n'est pas exécuté, sauf avec --force-handlers ou force_handlers: true", "Il est exécuté sur tous les hôtes", "Il est mis en file pour la prochaine exécution"]
    answer: 1
    explain: "Un hôte en échec sort du play, ses handlers en attente sont perdus. La nouvelle configuration est en place mais le service tourne avec l'ancienne. --force-handlers évite ce décalage."
  - q: "Que fait ansible-playbook site.yml --tags config --skip-tags restart ?"
    options: ["Exécute toutes les tâches", "Exécute seulement les tâches taguées config, sauf celles aussi taguées restart", "Exécute les tâches non taguées", "Erreur : on ne peut pas combiner les deux"]
    answer: 1
    explain: "--tags sélectionne, --skip-tags retire. Les tâches taguées always s'exécutent quand même, sauf si on les exclut explicitement."
  - q: "Où placer become: true pour qu'il s'applique à toutes les tâches d'un play ?"
    options: ["Dans le PLAY RECAP", "Au niveau du play, à côté de hosts", "Uniquement dans ansible.cfg", "Dans chaque handler"]
    answer: 1
    explain: "become se positionne au niveau du play, d'un bloc ou d'une tâche. Le niveau le plus précis l'emporte. Le mettre dans ansible.cfg l'active partout, ce qui est rarement souhaitable."
---

## Le problème : rejouer une configuration complète

Une commande ad-hoc fait une chose. Configurer un serveur web en demande dix : installer des paquets, déposer des fichiers, créer un utilisateur, ouvrir un port, démarrer un service, le redémarrer **seulement** si la configuration a changé. Il faut que cette suite soit relisible, versionnée, et sûre à relancer à tout moment. C'est le rôle du **playbook**.

## Anatomie d'un playbook

Un playbook est une **liste de plays**. Chaque play associe un groupe d'hôtes à une liste de tâches.

```yaml
# site.yml
- name: Configurer les serveurs web
  hosts: web
  become: true
  vars:
    motd_message: "Serveur géré par Ansible, ne pas modifier à la main"

  tasks:
    - name: Installer nginx
      ansible.builtin.apt:
        name: nginx
        state: present
        update_cache: true
        cache_valid_time: 3600

    - name: Déposer la configuration principale
      ansible.builtin.template:
        src: templates/nginx.conf.j2
        dest: /etc/nginx/nginx.conf
        owner: root
        group: root
        mode: "0644"
        validate: nginx -t -c %s
      notify: Recharger nginx

    - name: Message d'accueil
      ansible.builtin.copy:
        content: "{{ motd_message }}\n"
        dest: /etc/motd
        mode: "0644"

    - name: Démarrer nginx au boot
      ansible.builtin.service:
        name: nginx
        state: started
        enabled: true

  handlers:
    - name: Recharger nginx
      ansible.builtin.service:
        name: nginx
        state: reloaded

- name: Préparer la base
  hosts: db
  become: true
  tasks:
    - name: Installer PostgreSQL
      ansible.builtin.apt:
        name: postgresql
        state: present
```

Règles de lisibilité :

- **Chaque tâche a un `name`** qui dit ce qui doit être vrai, pas comment. Il apparaît dans la sortie et dans les logs.
- Un module par tâche, des arguments en YAML (pas en `cle=valeur` sur une ligne).
- Les tâches s'exécutent **dans l'ordre**, chacune sur tous les hôtes avant de passer à la suivante (stratégie `linear`).

## become : l'élévation de privilèges

`become: true` exécute les tâches via `sudo` (par défaut vers `root`). Place-le au niveau le plus restreint qui a du sens :

```yaml
- name: Déployer relay
  hosts: web
  become: true                  # tout le play en root…
  tasks:
    - name: Cloner le code en tant qu'utilisateur applicatif
      ansible.builtin.git:
        repo: https://github.com/mechwii/mechops.git
        dest: /opt/relay/src
        version: main
      become_user: relay        # …sauf ici, en tant que relay
```

Si `sudo` demande un mot de passe, ajoute `-K` (`--ask-become-pass`) à la commande.

## Les handlers : redémarrer seulement quand il faut

Un handler est une tâche qui ne s'exécute **que si elle est notifiée** par une tâche au statut `changed`. Elle s'exécute **une seule fois**, à la fin du play, même si dix tâches l'ont notifiée.

```text
tâche template nginx.conf  ── changed ──▶ notify "Recharger nginx"
tâche template site.conf   ── changed ──▶ notify "Recharger nginx"
tâche copy motd            ── ok
...fin des tâches...
RUNNING HANDLER [Recharger nginx]   (une fois)
```

Quelques subtilités à connaître :

- Les handlers s'exécutent dans l'**ordre où ils sont définis** dans `handlers:`, pas dans l'ordre des notifications.
- `listen` permet à plusieurs handlers de répondre à un même sujet :

```yaml
handlers:
  - name: Tester la configuration nginx
    ansible.builtin.command: nginx -t
    changed_when: false
    listen: nginx modifié

  - name: Recharger nginx
    ansible.builtin.service:
      name: nginx
      state: reloaded
    listen: nginx modifié
```

- Pour forcer l'exécution des handlers en attente au milieu d'un play (par exemple avant un test de santé), insère `- ansible.builtin.meta: flush_handlers`.
- Si un hôte échoue après une notification, ses handlers sont perdus. Lance avec `--force-handlers` ou mets `force_handlers: true` dans le play pour éviter un service qui tourne avec une configuration obsolète.

> [!IMPORTANT]
> Ne remplace jamais un handler par une tâche `state: restarted` en fin de play. Elle redémarrerait le service à **chaque** exécution, coupure comprise, et ton playbook ne serait plus idempotent.

## Les tags : exécuter une partie du playbook

```yaml
- name: Déposer la configuration principale
  ansible.builtin.template:
    src: templates/nginx.conf.j2
    dest: /etc/nginx/nginx.conf
    mode: "0644"
  tags: [nginx, config]
```

```bash
ansible-playbook site.yml --list-tags
ansible-playbook site.yml --tags config
ansible-playbook site.yml --skip-tags packages
```

Deux tags spéciaux : `always` (s'exécute même si on filtre) et `never` (ne s'exécute que si on le demande explicitement, utile pour une tâche destructive comme une purge).

## Idempotence et statut changed

Lance le playbook deux fois :

```bash
ansible-playbook site.yml
ansible-playbook site.yml
```

Le second `PLAY RECAP` doit afficher `changed=0` partout. Si une tâche reste `changed` :

1. C'est un `command` ou `shell` sans `creates` ni `changed_when` ;
2. Un template contient une valeur qui change à chaque rendu (une date, `ansible_date_time`) ;
3. Un module est utilisé avec `state: latest` ou `restarted`.

Ce test de « deuxième passage » est automatisé par Molecule (étape *idempotence*), qu'on verra plus loin.

## Les options d'ansible-playbook à connaître

| Option | Usage |
|---|---|
| `--syntax-check` | Vérifie la syntaxe sans se connecter |
| `--list-hosts` / `--list-tasks` | Ce qui serait touché et exécuté |
| `-C --diff` | Simulation avec différentiel |
| `-l node1` | Limiter à un hôte ou un groupe |
| `--start-at-task "Nom"` | Reprendre à une tâche précise |
| `--step` | Confirmer chaque tâche interactivement |
| `-e var=valeur` | Variable extra (priorité maximale) |
| `-v` à `-vvvv` | Verbosité croissante |
| `--force-handlers` | Exécuter les handlers même en cas d'échec |

La séquence sûre avant toute intervention en production :

```bash
ansible-playbook site.yml --syntax-check
ansible-lint site.yml
ansible-playbook site.yml -l web --list-hosts
ansible-playbook site.yml -l node1 -C --diff     # un canari en simulation
ansible-playbook site.yml -l node1               # un canari pour de vrai
ansible-playbook site.yml -l web                 # le reste
```

> [!TIP]
> Dans un play, `gather_facts: false` accélère nettement l'exécution quand tu n'utilises aucun fact. À l'inverse, s'il te faut seulement quelques facts, `gather_subset: [min, network]` limite la collecte.

## À retenir

- Un playbook est une liste de plays ; un play cible des hôtes et enchaîne des tâches nommées, dans l'ordre.
- Les handlers ne tournent que sur notification d'une tâche `changed`, une seule fois, en fin de play.
- `become` au niveau le plus restreint, `become_user` pour agir en utilisateur applicatif.
- Les tags et `--limit` découpent une exécution ; `--list-hosts` et `-C --diff` la sécurisent.
- Un deuxième passage à `changed=0` est la preuve d'un playbook idempotent.
