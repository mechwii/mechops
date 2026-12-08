---
title: "Lab — Déployer nginx et relay sur le groupe web"
description: "Écrire un playbook complet qui installe nginx, publie un site généré par template et fait tourner relay comme service systemd derrière un reverse proxy, puis prouver son idempotence."
track: ansible
order: 7
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Écrire un playbook multi-tâches structuré avec variables de groupe et templates"
  - "Déployer une application Python dans un virtualenv sous un utilisateur dédié"
  - "Gérer un service systemd et des handlers chaînés avec listen et flush_handlers"
  - "Démontrer l'idempotence avec un second passage à changed=0"
prerequisites:
  - "ansible/03-lab-environnement"
  - "ansible/06-variables-jinja"
environment:
  name: "Parc Multipass du lab 03 (node1 et node2 dans le groupe web)"
  note: "Gratuit et local. Les VM doivent avoir accès à Internet pour apt et GitHub."
tasks:
  - title: "Déclarer les variables de relay dans group_vars/web.yml"
  - title: "Écrire les quatre templates : site nginx, page d'accueil, fichier d'environnement, unité systemd"
  - title: "Écrire le playbook playbooks/web.yml avec ses handlers"
  - title: "Passer --syntax-check, ansible-lint puis un essai en -C --diff sur node1"
  - title: "Exécuter le playbook sur le groupe web"
  - title: "Vérifier avec curl la page d'accueil et /relay/healthz sur les deux nœuds"
  - title: "Relancer le playbook et obtenir changed=0 partout"
  - title: "Changer relay_version et constater que seul relay redémarre"
sources:
  - title: "Ansible : les handlers"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/ecrire-code/playbooks/handlers/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — ansible.builtin.template module"
    url: "https://docs.ansible.com/ansible/latest/collections/ansible/builtin/template_module.html"
  - title: "Ansible Docs — ansible.builtin.systemd_service module"
    url: "https://docs.ansible.com/ansible/latest/collections/ansible/builtin/systemd_service_module.html"
  - title: "Ansible Docs — ansible.builtin.pip module"
    url: "https://docs.ansible.com/ansible/latest/collections/ansible/builtin/pip_module.html"
videos:
  - title: "Ansible : déployer nginx avec un playbook (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+nginx+playbook+template"
    channel: "Xavki"
    lang: fr
  - title: "Ansible deploy web app systemd nginx (search)"
    url: "https://www.youtube.com/results?search_query=ansible+deploy+python+app+systemd+nginx"
    lang: en
quiz:
  - q: "Pourquoi faut-il recharger systemd (daemon-reload) après avoir modifié relay.service ?"
    options: ["Pour recharger nginx", "Parce que systemd garde en mémoire l'ancienne définition de l'unité tant qu'on ne lui demande pas de relire les fichiers", "Pour réinstaller Python", "Ce n'est jamais nécessaire"]
    answer: 1
    explain: "systemd lit les unités au démarrage ou sur daemon-reload. Sans cela, un restart relance le service avec l'ancienne définition. Le module systemd_service le fait avec daemon_reload: true."
  - q: "Ta page d'accueil affiche l'heure de génération via ansible_date_time. Quel effet sur l'idempotence ?"
    options: ["Aucun", "Le template change à chaque exécution, la tâche est toujours changed et déclenche ses handlers", "Le playbook échoue", "Seul le check mode est affecté"]
    answer: 1
    explain: "Toute valeur qui varie à chaque exécution casse l'idempotence. Le fichier est réécrit, nginx rechargé, et le test changed=0 échoue."
  - q: "À quoi sert ansible.builtin.meta: flush_handlers avant le test de santé ?"
    options: ["À supprimer les handlers", "À exécuter tout de suite les handlers notifiés, pour tester l'application avec sa nouvelle configuration", "À vider le cache de facts", "À relancer le play"]
    answer: 1
    explain: "Sans flush, les handlers tournent en fin de play, après le test. On vérifierait alors l'ancienne version de l'application."
---

## Contexte

Tu as un parc, un inventaire et des notions de playbook. Il est temps de livrer quelque chose de réel : l'application fil rouge `relay` en production sur les deux serveurs du groupe `web`, derrière nginx.

```text
          client (ton poste)
              │ HTTP :80
   ┌──────────▼──────────────┐   (même chose sur node2)
   │ node1                   │
   │ nginx                   │
   │  ├─ /         → /var/www/mechops/index.html
   │  └─ /relay/   → 127.0.0.1:8080
   │ relay.service (systemd, user relay)
   │  └─ /opt/relay/venv/bin/python -m relay
   └─────────────────────────┘
```

Le code de `relay` est cloné depuis le dépôt MechOps (`workspace/relay`). Si tu as ton propre fork, change simplement la variable `relay_repo`. Tout se passe dans `~/code/devops-journey/ansible/`.

## Étape 1 — Les variables du groupe web

```yaml
# inventory/group_vars/web.yml
relay_repo: https://github.com/mechwii/mechops.git
relay_repo_version: main
relay_app_subdir: workspace/relay
relay_port: 8080
relay_version: "1.0.0"
relay_log_level: INFO
relay_home: /opt/relay
```

## Étape 2 — Les templates

```bash
mkdir -p playbooks/templates
```

La page d'accueil, générée à partir des facts :

```html
<!-- playbooks/templates/index.html.j2 -->
<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><title>{{ inventory_hostname }}</title></head>
<body>
  <h1>{{ inventory_hostname }}</h1>
  <ul>
    <li>Système : {{ ansible_facts['distribution'] }} {{ ansible_facts['distribution_version'] }}</li>
    <li>Adresse : {{ ansible_facts['default_ipv4']['address'] }}</li>
    <li>Groupes : {{ group_names | join(', ') }}</li>
    <li>relay : version {{ relay_version }}, <a href="/relay/">/relay/</a></li>
  </ul>
</body>
</html>
```

Le site nginx :

```nginx
# playbooks/templates/relay-site.conf.j2
# {{ ansible_managed }}
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name {{ inventory_hostname }};

    root /var/www/mechops;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    location /relay/ {
        proxy_pass http://127.0.0.1:{{ relay_port }}/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Le `/` final de `proxy_pass` retire le préfixe : `/relay/healthz` arrive sur relay en `/healthz`.

Les variables d'environnement de relay :

```text
# playbooks/templates/relay.env.j2
# {{ ansible_managed }}
PORT={{ relay_port }}
APP_VERSION={{ relay_version }}
LOG_LEVEL={{ relay_log_level }}
```

L'unité systemd, avec un minimum de confinement :

```ini
# playbooks/templates/relay.service.j2
# {{ ansible_managed }}
[Unit]
Description=relay API (MechOps)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=relay
Group=relay
WorkingDirectory={{ relay_app_dir }}
EnvironmentFile=/etc/relay/relay.env
ExecStart={{ relay_venv }}/bin/python -m relay
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

> [!NOTE]
> N'ajoute **jamais** `{{ ansible_date_time.iso8601 }}` ou un horodatage dans un template : le fichier changerait à chaque passage et ton playbook ne serait plus idempotent.

## Étape 3 — Le playbook

```yaml
# playbooks/web.yml
- name: Déployer nginx et relay sur le groupe web
  hosts: web
  become: true
  vars:
    relay_src: "{{ relay_home }}/src"
    relay_app_dir: "{{ relay_src }}/{{ relay_app_subdir }}"
    relay_venv: "{{ relay_home }}/venv"

  tasks:
    - name: Installer les paquets système
      ansible.builtin.apt:
        name: [nginx, git, python3-venv, python3-setuptools]
        state: present
        update_cache: true
        cache_valid_time: 3600
      tags: [packages]

    # --- relay -----------------------------------------------------------
    - name: Créer l'utilisateur système relay
      ansible.builtin.user:
        name: relay
        system: true
        home: "{{ relay_home }}"
        create_home: false
        shell: /usr/sbin/nologin
      tags: [relay]

    - name: Créer le répertoire de relay
      ansible.builtin.file:
        path: "{{ relay_home }}"
        state: directory
        owner: relay
        group: relay
        mode: "0755"
      tags: [relay]

    - name: Récupérer le code de relay
      ansible.builtin.git:
        repo: "{{ relay_repo }}"
        dest: "{{ relay_src }}"
        version: "{{ relay_repo_version }}"
        depth: 1
      become_user: relay
      notify: Redémarrer relay
      tags: [relay]

    - name: Installer les dépendances Python dans un virtualenv
      ansible.builtin.pip:
        requirements: "{{ relay_app_dir }}/requirements.txt"
        virtualenv: "{{ relay_venv }}"
        virtualenv_command: python3 -m venv
      become_user: relay
      notify: Redémarrer relay
      tags: [relay]

    - name: Créer /etc/relay
      ansible.builtin.file:
        path: /etc/relay
        state: directory
        owner: root
        group: relay
        mode: "0750"
      tags: [relay]

    - name: Déposer la configuration de relay
      ansible.builtin.template:
        src: relay.env.j2
        dest: /etc/relay/relay.env
        owner: root
        group: relay
        mode: "0640"
      notify: Redémarrer relay
      tags: [relay, config]

    - name: Déposer l'unité systemd de relay
      ansible.builtin.template:
        src: relay.service.j2
        dest: /etc/systemd/system/relay.service
        owner: root
        group: root
        mode: "0644"
      notify: Redémarrer relay
      tags: [relay, config]

    - name: Activer et démarrer relay
      ansible.builtin.systemd_service:
        name: relay
        state: started
        enabled: true
        daemon_reload: true
      tags: [relay]

    # --- nginx -----------------------------------------------------------
    - name: Retirer le site par défaut
      ansible.builtin.file:
        path: /etc/nginx/sites-enabled/default
        state: absent
      notify: nginx modifié
      tags: [nginx]

    - name: Créer la racine du site
      ansible.builtin.file:
        path: /var/www/mechops
        state: directory
        mode: "0755"
      tags: [nginx]

    - name: Publier la page d'accueil
      ansible.builtin.template:
        src: index.html.j2
        dest: /var/www/mechops/index.html
        mode: "0644"
      tags: [nginx]

    - name: Déposer le site relay
      ansible.builtin.template:
        src: relay-site.conf.j2
        dest: /etc/nginx/sites-available/relay.conf
        mode: "0644"
      notify: nginx modifié
      tags: [nginx, config]

    - name: Activer le site relay
      ansible.builtin.file:
        src: /etc/nginx/sites-available/relay.conf
        dest: /etc/nginx/sites-enabled/relay.conf
        state: link
      notify: nginx modifié
      tags: [nginx]

    - name: Démarrer nginx
      ansible.builtin.service:
        name: nginx
        state: started
        enabled: true
      tags: [nginx]

    # --- vérification ----------------------------------------------------
    - name: Appliquer maintenant les changements en attente
      ansible.builtin.meta: flush_handlers

    - name: Vérifier que relay répond derrière nginx
      ansible.builtin.uri:
        url: "http://127.0.0.1/relay/healthz"
        status_code: 200
      register: health
      until: health.status == 200
      retries: 10
      delay: 3
      tags: [always]

  handlers:
    - name: Redémarrer relay
      ansible.builtin.systemd_service:
        name: relay
        state: restarted
        daemon_reload: true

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

Points à remarquer :

- Les trois tâches qui touchent au code, aux dépendances et à la configuration de relay notifient **le même** handler : un seul redémarrage même si tout change.
- Le site nginx est testé (`nginx -t`) avant d'être rechargé : les deux handlers écoutent `nginx modifié` et s'exécutent dans leur ordre de définition. Si le test échoue, le rechargement n'a pas lieu et nginx continue de servir l'ancienne configuration.
- `become_user: relay` fait cloner et installer le code par l'utilisateur applicatif, pas par root.

## Étape 4 — Valider avant d'exécuter

```bash
ansible-playbook playbooks/web.yml --syntax-check
ansible-lint playbooks/web.yml
ansible-playbook playbooks/web.yml --list-tasks
ansible-playbook playbooks/web.yml -l node1 -C --diff
```

En check mode, certaines tâches échouent ou sont sautées parce qu'elles dépendent d'un paquet pas encore installé (le `pip` n'a pas de virtualenv, `nginx -t` n'existe pas). C'est attendu au premier passage : le check mode est fiable sur un serveur déjà configuré, beaucoup moins sur une machine vierge.

## Étape 5 — Déployer

```bash
ansible-playbook playbooks/web.yml
```

Le premier passage prend quelques minutes (apt, git, pip). Observe l'ordre : tâches, puis `RUNNING HANDLER` au moment du `flush_handlers`, puis le test de santé.

## Étape 6 — Tester depuis ton poste

```bash
for h in node1 node2; do
  ip=$(multipass info "$h" --format json | jq -r ".info.\"$h\".ipv4[0]")
  echo "== $h ($ip)"
  curl -s "http://$ip/" | grep '<h1>'
  curl -s "http://$ip/relay/" ; echo
  curl -s -o /dev/null -w "healthz %{http_code}\n" "http://$ip/relay/healthz"
done
```

`/relay/` renvoie un JSON du type `{"service": "relay", "version": "1.0.0", "hostname": "node1"}`.

## Étape 7 — Le test d'idempotence

```bash
ansible-playbook playbooks/web.yml | tee /tmp/run2.log | tail -5
grep -E "changed=[1-9]" /tmp/run2.log && echo "NON IDEMPOTENT" || echo "IDEMPOTENT"
```

Le `PLAY RECAP` doit afficher `changed=0` pour node1 et node2.

## Étape 8 — Un changement ciblé

Passe `relay_version` à `"1.1.0"` dans `group_vars/web.yml`, puis :

```bash
ansible-playbook playbooks/web.yml --tags config --diff
```

Seul `relay.env` change, seul le handler `Redémarrer relay` s'exécute, nginx n'est pas touché. `curl http://<ip>/relay/` affiche la nouvelle version. Commit le tout :

```bash
cd ~/code/devops-journey
git add ansible/ && git commit -m "ansible: deploy nginx and relay on web group" && git push
```

## Vérification

```bash
cd ~/code/devops-journey/ansible
ansible web -b -m ansible.builtin.command -a "systemctl is-active relay nginx" -o
# node1 | CHANGED | rc=0 | (stdout) active\nactive   (idem node2)
ansible web -m ansible.builtin.uri -a "url=http://127.0.0.1/relay/healthz" -o | grep -c '"status": 200'
# 2
ansible-playbook playbooks/web.yml | grep -E "^node[12]"
# node1 : ok=... changed=0 unreachable=0 failed=0 ...
# node2 : ok=... changed=0 unreachable=0 failed=0 ...
```

<details>
<summary>Dépannage : la tâche git ou pip échoue avec become_user relay</summary>

Quand Ansible devient un utilisateur non privilégié, il doit lui rendre lisible le module temporaire. Avec `pipelining = True` (configuré au lab 03), le problème ne se pose pas. Sans pipelining, installe le paquet `acl` sur les cibles ou active le pipelining. Vérifie aussi que `/opt/relay` appartient bien à `relay`.

</details>

<details>
<summary>Dépannage : le test de santé échoue après 10 essais</summary>

1. Regarde le service : `ansible node1 -b -m ansible.builtin.command -a "systemctl status relay --no-pager"`.
2. Lis ses logs : `ansible node1 -b -m ansible.builtin.command -a "journalctl -u relay -n 30 --no-pager"`.
3. Erreur `No module named relay` : `WorkingDirectory` ne pointe pas vers le dossier qui contient le paquet ; vérifie `relay_app_subdir`.
4. 502 côté nginx mais relay actif : vérifie le port dans `relay.env` et dans `proxy_pass`.

</details>

<details>
<summary>Solution : le second passage n'est pas à changed=0</summary>

Lance `ansible-playbook playbooks/web.yml -v` et repère la tâche `changed`. Causes fréquentes : un `mode` non quoté qui ne correspond pas, un template contenant une valeur variable, ou une tâche `command` ajoutée sans `changed_when`. Le test `nginx -t` est marqué `changed_when: false` justement pour ne pas fausser le décompte.

</details>

## Pour aller plus loin

- Ajoute un troisième play qui installe HAProxy sur node3 et répartit la charge entre node1 et node2 avec une boucle sur `groups['web']`.
- Ajoute la variable `DATABASE_URL` vers un PostgreSQL installé sur node3 (le secret viendra au module Vault).
- Transforme ce playbook en deux rôles, `nginx` et `relay`, au module suivant.
