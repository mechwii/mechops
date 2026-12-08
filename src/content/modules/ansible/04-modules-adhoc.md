---
title: "Commandes ad-hoc et modules essentiels"
description: "Agir sur tout un parc en une ligne avec les commandes ad-hoc, maîtriser les modules du quotidien, choisir entre command et shell, et prévisualiser chaque changement avec check et diff."
track: ansible
order: 4
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Lancer une commande ad-hoc ciblée avec module, arguments, become et limit"
  - "Utiliser les modules package, copy, template, file, service, user et lineinfile"
  - "Choisir entre command, shell et un module dédié, et rendre une commande idempotente"
  - "Prévisualiser une modification avec --check et --diff"
prerequisites:
  - "ansible/03-lab-environnement"
sources:
  - title: "Ansible : le module user"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/modules/utilisateurs/module-user/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Introduction to ad hoc commands"
    url: "https://docs.ansible.com/ansible/latest/command_guide/intro_adhoc.html"
  - title: "Ansible Docs — ansible.builtin collection index"
    url: "https://docs.ansible.com/ansible/latest/collections/ansible/builtin/index.html"
  - title: "Ansible Docs — Validating tasks: check mode and diff mode"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_checkmode.html"
videos:
  - title: "Ansible : commandes ad-hoc et modules (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+ad-hoc+modules"
    channel: "Xavki"
    lang: fr
  - title: "Ansible ad hoc commands (search)"
    url: "https://www.youtube.com/results?search_query=ansible+ad+hoc+commands+tutorial"
    lang: en
quiz:
  - q: "Tu dois lancer « ps aux | grep nginx » sur tes serveurs. Quel module ?"
    options: ["ansible.builtin.command", "ansible.builtin.shell", "ansible.builtin.raw", "ansible.builtin.service"]
    answer: 1
    explain: "command n'invoque pas de shell : les pipes, redirections et variables d'environnement ne sont pas interprétés. shell passe par /bin/sh. Pour connaître l'état d'un service, ansible.builtin.service_facts serait encore mieux."
  - q: "Que fait l'option creates sur une tâche ansible.builtin.command ?"
    options: ["Elle crée le fichier indiqué après la commande", "Elle saute la commande si le fichier indiqué existe déjà", "Elle force le statut changed", "Elle crée un utilisateur"]
    answer: 1
    explain: "creates rend la commande idempotente : si le fichier témoin existe, Ansible considère le travail fait et renvoie ok sans rien exécuter. removes fait l'inverse."
  - q: "Quelle différence entre ansible.builtin.copy et ansible.builtin.template ?"
    options: ["copy est plus rapide sur les gros fichiers uniquement", "template interprète le fichier source avec Jinja2 sur le control node avant de l'envoyer", "template s'exécute sur la cible avec Jinja2 installé", "Aucune"]
    answer: 1
    explain: "template rend le fichier .j2 sur le control node (variables, boucles, conditions), puis le copie. La cible n'a pas besoin de Jinja2."
  - q: "Ton module ne supporte pas le check mode. Que se passe-t-il avec --check ?"
    options: ["La tâche s'exécute pour de vrai", "La tâche est ignorée (skipped) avec un message", "Le playbook échoue", "Ansible simule le résultat"]
    answer: 1
    explain: "Un module sans support du check mode est sauté. command et shell sont dans ce cas, sauf si tu les marques check_mode: false, ce qui les exécute réellement : à utiliser seulement pour des commandes en lecture."
---

## Le problème : une action rapide sur tout le parc

Une faille OpenSSL tombe un vendredi. Tu dois savoir quelle version tourne sur 80 serveurs, puis mettre à jour le paquet sur ceux qui sont vulnérables. Ouvrir 80 sessions SSH n'est pas une option. Écrire un playbook complet pour une question ponctuelle non plus. C'est exactement l'usage des **commandes ad-hoc** : une tâche unique, lancée en une ligne, sur un motif d'hôtes.

## Anatomie d'une commande ad-hoc

```bash
ansible <motif> -m <module> -a "<arguments>" [options]
```

```bash
ansible web -m ansible.builtin.package -a "name=openssl state=latest" -b --limit node1
```

| Option | Rôle |
|---|---|
| `-m` | Module (par défaut `ansible.builtin.command`) |
| `-a` | Arguments, en `cle=valeur` ou en JSON |
| `-b` | `become` : sudo vers root |
| `-K` | Demander le mot de passe sudo |
| `-u` | Utilisateur SSH |
| `-l` / `--limit` | Restreindre le motif |
| `-f` | Nombre de forks (parallélisme) |
| `-o` | Sortie sur une ligne par hôte |
| `-C` / `-D` | Check mode / diff mode |
| `-e` | Variables supplémentaires |

Pour lire la documentation d'un module **hors ligne**, avec des exemples :

```bash
ansible-doc ansible.builtin.lineinfile
ansible-doc -s ansible.builtin.user     # résumé des paramètres
ansible-doc -l | grep -i firewall       # chercher un module
```

> [!TIP]
> Utilise toujours le nom complet (FQCN) : `ansible.builtin.copy` plutôt que `copy`. Cela évite qu'une collection installée ne masque un module, et `ansible-lint` l'exige en profil production.

## Les modules du quotidien

### Paquets

```bash
ansible all -b -m ansible.builtin.package -a "name=htop state=present"
ansible web -b -m ansible.builtin.apt -a "update_cache=yes cache_valid_time=3600 upgrade=dist"
```

`ansible.builtin.package` choisit le gestionnaire de la distribution. `ansible.builtin.apt` et `ansible.builtin.dnf` exposent des options propres (`cache_valid_time`, `autoremove`…). `state` vaut `present`, `absent` ou `latest`. Préfère `present` en production : `latest` change la version au gré des dépôts, donc l'exécution n'est plus reproductible.

### Fichiers

```bash
# Déposer un fichier du control node
ansible web -b -m ansible.builtin.copy -a "src=./motd dest=/etc/motd owner=root group=root mode=0644"
# Contenu en ligne
ansible web -b -m ansible.builtin.copy -a "content='Géré par Ansible\n' dest=/etc/motd mode=0644"
# Dossier, lien, suppression
ansible web -b -m ansible.builtin.file -a "path=/opt/relay state=directory owner=ansible mode=0755"
ansible web -b -m ansible.builtin.file -a "src=/opt/relay/current dest=/opt/relay/live state=link"
ansible web -b -m ansible.builtin.file -a "path=/tmp/vieux.log state=absent"
```

`ansible.builtin.template` fonctionne comme `copy`, mais le fichier source `.j2` est rendu avec Jinja2 sur le control node. On le voit en détail dans le module sur les variables.

> [!WARNING]
> Donne toujours `mode` en chaîne ou avec un zéro initial (`"0644"` ou `0644`). Écrit `644` dans un playbook YAML, c'est un entier décimal, et tu obtiens des permissions absurdes. `ansible-lint` signale ce piège (`risky-octal`).

### Modifier une ligne

```bash
ansible all -b -m ansible.builtin.lineinfile \
  -a "path=/etc/ssh/sshd_config regexp='^#?PermitRootLogin' line='PermitRootLogin no' validate='/usr/sbin/sshd -t -f %s'" -D
```

`lineinfile` remplace la ligne qui correspond à `regexp`, ou l'ajoute si aucune ne correspond. `validate` teste le fichier temporaire **avant** de l'installer : une faute de syntaxe ne te coupe pas l'accès. Pour un bloc de plusieurs lignes, utilise `ansible.builtin.blockinfile`. Et si tu modifies plus de trois lignes d'un fichier, gère plutôt le fichier entier avec `template` : c'est plus lisible et plus prévisible.

### Services

```bash
ansible web -b -m ansible.builtin.service -a "name=nginx state=started enabled=true"
ansible web -b -m ansible.builtin.systemd_service -a "name=relay state=restarted daemon_reload=true"
```

`state` peut valoir `started`, `stopped`, `restarted` ou `reloaded`. Seuls `started` et `stopped` sont idempotents ; `restarted` agit à chaque fois, d'où l'intérêt des handlers dans les playbooks.

### Utilisateurs

```bash
ansible all -b -m ansible.builtin.user -a "name=deploy groups=sudo append=true shell=/bin/bash"
ansible all -b -m ansible.posix.authorized_key -a "user=deploy key='{{ lookup(\"file\", \"~/.ssh/id_ed25519.pub\") }}'"
ansible all -b -m ansible.builtin.user -a "name=ancien state=absent remove=true"
```

Sans `append=true`, `groups` **remplace** la liste des groupes secondaires : l'utilisateur sort de tous les autres groupes. C'est un classique des incidents.

### Collecter des informations

```bash
ansible all -m ansible.builtin.setup -a "filter=ansible_memtotal_mb"
ansible all -b -m ansible.builtin.service_facts
ansible all -b -m ansible.builtin.package_facts -a "manager=auto"
```

## command, shell, raw : à utiliser en dernier recours

| Module | Passe par un shell | Pipes, `>`, `$VAR` | Usage |
|---|---|---|---|
| `ansible.builtin.command` | Non | Non | Lancer un binaire avec ses arguments |
| `ansible.builtin.shell` | Oui (`/bin/sh`) | Oui | Pipes et redirections indispensables |
| `ansible.builtin.raw` | SSH brut | Selon le shell distant | Amorcer une machine sans Python |

```bash
ansible all -m ansible.builtin.command -a "uptime"
ansible all -m ansible.builtin.shell -a "df -h / | tail -1"
```

`command` est plus sûr : pas d'injection de shell possible via une variable. Choisis `shell` seulement si tu en as besoin. Et avant les deux, cherche un module : il existe presque toujours (`ansible.builtin.get_url` plutôt que `curl`, `ansible.builtin.unarchive` plutôt que `tar`, `ansible.builtin.cron` plutôt qu'un `echo` dans crontab).

Ces modules renvoient toujours `changed`. Pour les rendre idempotents :

```bash
ansible node1 -b -m ansible.builtin.command \
  -a "python3 -m venv /opt/relay/venv creates=/opt/relay/venv/bin/python"
```

Au premier passage, le venv est créé (`changed`). Au second, le fichier témoin existe et la tâche renvoie `ok` sans rien lancer.

## Prévisualiser : --check et --diff

Avant de toucher la production, demande à Ansible ce qu'il **ferait** :

```bash
ansible web -b -m ansible.builtin.lineinfile \
  -a "path=/etc/motd line='Bienvenue sur {{ inventory_hostname }}'" --check --diff
```

- `--check` (`-C`) : les modules qui le supportent calculent s'ils changeraient quelque chose, sans rien modifier.
- `--diff` (`-D`) : affiche le différentiel des fichiers modifiés.

Le duo `-C -D` est le réflexe avant chaque intervention. Deux limites : un module sans support du check mode est sauté, et une tâche qui dépend du résultat d'une tâche précédente (un paquet pas encore installé) peut échouer en simulation alors qu'elle passerait réellement.

> [!CAUTION]
> `--diff` affiche le contenu des fichiers. Sur un fichier de secrets, ajoute `diff: false` à la tâche (dans un playbook) ou `no_log: true`, sinon le mot de passe se retrouve dans les logs de ta CI.

## Quand passer au playbook

Une commande ad-hoc est parfaite pour interroger, dépanner ou agir en urgence. Dès que tu enchaînes plus de deux commandes, ou que tu veux pouvoir rejouer l'action, écris un playbook : il est versionné, relu en pull request et testable.

## À retenir

- `ansible <motif> -m <module> -a "<args>" -b` : une tâche sur tout un parc, en une ligne.
- `ansible-doc` donne la doc et les exemples de chaque module, hors ligne.
- Un module dédié vaut toujours mieux que `command` ou `shell`, qui renvoient `changed` à chaque fois.
- `creates`, `removes` et `validate` rendent les actions idempotentes et sûres.
- `--check --diff` avant toute modification réelle, en gardant `no_log` pour les secrets.
