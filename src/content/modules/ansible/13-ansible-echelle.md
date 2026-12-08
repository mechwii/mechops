---
title: "Ansible à l'échelle : AWX, environnements d'exécution et performance"
description: "Passer d'Ansible sur un poste à une automatisation d'équipe : AWX et AAP, environnements d'exécution avec ansible-builder et ansible-navigator, réglages de performance, stratégies et Event-Driven Ansible."
track: ansible
order: 13
kind: lesson
level: expert
duration: 45
objectives:
  - "Expliquer ce qu'apportent AWX et Ansible Automation Platform par rapport à la ligne de commande"
  - "Construire un environnement d'exécution avec ansible-builder et l'utiliser avec ansible-navigator"
  - "Accélérer un playbook avec forks, pipelining, cache de facts et choix de stratégie"
  - "Décrire le fonctionnement d'Event-Driven Ansible et écrire un rulebook simple"
prerequisites:
  - "ansible/12-tests-molecule"
sources:
  - title: "Ansible : AWX"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/awx/"
    author: "Stéphane Robert"
  - title: "Ansible : préparer la certification RHCE"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/certifications/rhce/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Execution environments"
    url: "https://docs.ansible.com/ansible/latest/getting_started_ee/index.html"
  - title: "Ansible Docs — Event-Driven Ansible (ansible-rulebook)"
    url: "https://ansible.readthedocs.io/projects/rulebook/en/latest/"
  - title: "Ansible Docs — Controlling playbook execution: strategies"
    url: "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_strategies.html"
videos:
  - title: "AWX : installer et utiliser (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+awx+ansible"
    channel: "Xavki"
    lang: fr
  - title: "Ansible execution environments and navigator (search)"
    url: "https://www.youtube.com/results?search_query=ansible+builder+execution+environment+navigator"
    lang: en
  - title: "Event-Driven Ansible (search)"
    url: "https://www.youtube.com/results?search_query=event+driven+ansible+rulebook+demo"
    lang: en
quiz:
  - q: "Quel problème un environnement d'exécution (EE) résout-il en premier lieu ?"
    options: ["La lenteur de SSH", "Le « ça marche sur mon poste » : versions d'ansible-core, collections et bibliothèques Python figées dans une image de conteneur", "Le chiffrement des secrets", "L'inventaire dynamique"]
    answer: 1
    explain: "Un EE est une image de conteneur qui contient ansible-core, les collections et leurs dépendances. Le même playbook s'exécute à l'identique sur un poste, en CI et dans AWX."
  - q: "Que fait pipelining = True dans la section [ssh_connection] ?"
    options: ["Il exécute les hôtes en série", "Il envoie le module sur l'entrée standard de Python au lieu de copier un fichier temporaire, ce qui réduit le nombre d'opérations SSH par tâche", "Il compresse les facts", "Il active Mitogen"]
    answer: 1
    explain: "Sans pipelining, chaque tâche implique création de répertoire, transfert de fichier, exécution et nettoyage. Avec, une seule exécution suffit. Il faut que sudo n'exige pas de tty (requiretty)."
  - q: "Avec strategy: free, comment s'exécutent les tâches ?"
    options: ["Chaque tâche attend que tous les hôtes l'aient terminée", "Chaque hôte avance dans la liste des tâches à son propre rythme, sans attendre les autres", "Les tâches s'exécutent dans un ordre aléatoire", "Ansible saute les tâches lentes"]
    answer: 1
    explain: "La stratégie linear (par défaut) synchronise les hôtes tâche par tâche. free laisse les hôtes rapides terminer sans attendre les lents, au prix d'une sortie moins lisible."
  - q: "Dans un rulebook Event-Driven Ansible, quel élément reçoit les événements extérieurs ?"
    options: ["Les handlers", "Les sources (sources), par exemple un webhook ou Alertmanager", "L'inventaire", "Les tags"]
    answer: 1
    explain: "Un rulebook associe des sources d'événements à des règles (condition + action). L'action lance typiquement un playbook ou un job template AWX."
---

## Le problème : Ansible sur le poste de quelqu'un

Ton équipe a cinquante rôles et cinq environnements. Les playbooks se lancent depuis les postes des admins : chacun a sa version d'ansible-core, ses collections, son mot de passe vault dans un fichier. Personne ne sait qui a lancé quoi mardi à 16 h. Un playbook sur 800 serveurs prend 40 minutes. Et quand une alerte tombe la nuit, quelqu'un doit se lever pour lancer la remédiation à la main.

Quatre réponses : une **plateforme centrale** (AWX/AAP), des **environnements d'exécution** reproductibles, du **réglage de performance**, et de l'**automatisation événementielle**.

## AWX et Ansible Automation Platform

**AWX** est le projet open source amont ; **Ansible Automation Platform** (AAP) est le produit Red Hat supporté qui en dérive, avec l'Automation Hub, le contrôleur EDA et d'autres composants. Ils apportent :

| Besoin | Réponse AWX / AAP |
|---|---|
| Qui peut lancer quoi | RBAC par organisation, équipe, inventaire, job template |
| Où sont les secrets | *Credentials* chiffrés en base, jamais visibles par l'utilisateur qui lance le job |
| Qu'est-ce qui a été fait | Historique complet de chaque job, sortie, utilisateur, variables |
| Libre-service | *Job templates* avec formulaire (*survey*) : un développeur relance relay sans accès SSH |
| Enchaînements | *Workflows* : provisionner, configurer, tester, notifier, avec branches succès / échec |
| Planification | Exécutions périodiques (correction de dérive nocturne) |
| Intégration | API REST complète, appelée par la CI ou un outil de ticketing |

Les objets de base : une **organisation** contient des **projets** (un dépôt Git synchronisé), des **inventaires** (statiques, ou sources dynamiques), des **credentials** (SSH, vault, cloud) et des **job templates** qui assemblent projet + playbook + inventaire + credentials + environnement d'exécution.

AWX s'installe aujourd'hui sur Kubernetes via l'**AWX Operator** : on déploie l'operator, puis une ressource `AWX` décrit l'instance. Un cluster k3s ou kind suffit pour un lab.

```yaml
apiVersion: awx.ansible.com/v1beta1
kind: AWX
metadata:
  name: awx
  namespace: awx
spec:
  service_type: nodeport
```

> [!TIP]
> Gère la configuration d'AWX elle-même en code avec la collection `awx.awx` (ou `ansible.controller` pour AAP) : projets, inventaires et job templates décrits dans un playbook versionné plutôt que cliqués dans l'interface.

## Les environnements d'exécution

Un **environnement d'exécution** (EE) est une image de conteneur qui contient ansible-core, ansible-runner, des collections et leurs dépendances Python et système. AWX exécute chaque job dans un EE ; sur ton poste, **ansible-navigator** fait de même. Le playbook s'exécute partout avec exactement les mêmes versions.

On le construit avec **ansible-builder** :

```yaml
# execution-environment.yml
version: 3
images:
  base_image:
    name: quay.io/fedora/fedora:latest
dependencies:
  python_interpreter:
    package_system: python3
    python_path: /usr/bin/python3
  ansible_core:
    package_pip: ansible-core
  ansible_runner:
    package_pip: ansible-runner
  galaxy: requirements.yml          # collections
  python:
    - hvac                          # pour community.hashi_vault
    - jmespath
  system:
    - openssh-clients [platform:rpm]
    - git [platform:rpm]
additional_build_steps:
  append_final:
    - RUN ansible-galaxy collection list
```

```bash
pipx install ansible-builder
pipx install ansible-navigator
ansible-builder build -t ghcr.io/<pseudo>/ee-mechops:1.0 -f execution-environment.yml
podman push ghcr.io/<pseudo>/ee-mechops:1.0      # ou docker push
```

Puis on exécute avec ansible-navigator :

```bash
ansible-navigator run playbooks/web.yml \
  --eei ghcr.io/<pseudo>/ee-mechops:1.0 \
  --mode stdout \
  -i inventory/hosts.yml
ansible-navigator collections --eei ghcr.io/<pseudo>/ee-mechops:1.0   # explorer le contenu
```

ansible-navigator a aussi un mode interactif (`--mode interactive`) qui permet de naviguer dans les plays, tâches et résultats, et produit des *artifacts* JSON rejouables. Sa configuration va dans `ansible-navigator.yml` à la racine du projet.

> [!NOTE]
> L'EE se construit en CI à chaque modification de `requirements.yml`, avec un tag versionné, et AWX référence ce tag. Mettre à jour une collection devient une pull request relue et testée, plus une installation manuelle sur un serveur.

## Performance : où passe le temps

Avant d'optimiser, mesure. Le callback `profile_tasks` affiche la durée de chaque tâche :

```ini
# ansible.cfg
[defaults]
callbacks_enabled = ansible.posix.profile_tasks, ansible.posix.timer
```

### Forks

`forks` est le nombre d'hôtes traités en parallèle (5 par défaut). Sur 800 serveurs, c'est 160 vagues par tâche. Monte-le en fonction du CPU et de la mémoire du control node (chaque fork est un processus) : 25 à 100 est courant.

```ini
[defaults]
forks = 50
```

### Pipelining et ControlPersist

```ini
[ssh_connection]
pipelining = True
ssh_args = -o ControlMaster=auto -o ControlPersist=60s
```

Le pipelining réduit le nombre d'allers-retours SSH par tâche ; ControlPersist réutilise la connexion entre tâches. Ensemble, ils divisent souvent le temps d'exécution par deux ou plus. Le pipelining exige que `requiretty` soit désactivé dans sudoers (c'est le cas par défaut sur les distributions récentes).

### Facts : collecter moins, ou une seule fois

La collecte des facts coûte une à plusieurs secondes par hôte et par play.

```ini
[defaults]
gathering = smart
fact_caching = ansible.builtin.jsonfile
fact_caching_connection = ~/.ansible/facts_cache
fact_caching_timeout = 7200
```

Avec `gathering = smart`, les facts ne sont recollectés que s'ils ne sont pas en cache. En équipe ou dans AWX, un cache partagé (`community.general.redis`) est plus adapté. Dans les plays qui n'en ont pas besoin, `gather_facts: false` ; sinon `gather_subset: [min, network]`.

### Tâches et modules

- Passer des listes aux modules (`apt: name: [a, b, c]`) au lieu de boucler.
- `async` + `poll: 0` pour lancer une tâche longue en parallèle, puis `ansible.builtin.async_status` pour attendre.
- Éviter les `include_*` dynamiques dans de grandes boucles : chaque inclusion a un coût.

### Mitogen : prudence

**Mitogen for Ansible** est un plugin de stratégie tiers qui remplace le mécanisme d'exécution des modules et peut accélérer fortement les playbooks. Mais il n'est pas maintenu par le projet Ansible, son support des nouvelles versions d'ansible-core arrive souvent avec retard, et certains modules ou modes de connexion se comportent différemment. Ne l'adopte qu'après avoir épuisé les réglages standards, et vérifie sa compatibilité avec ta version d'ansible-core.

## Les stratégies d'exécution

| Stratégie | Comportement | Usage |
|---|---|---|
| `linear` (défaut) | Tous les hôtes terminent une tâche avant la suivante | Comportement prévisible, sortie lisible |
| `free` | Chaque hôte avance à son rythme | Tâches indépendantes entre hôtes, parc hétérogène |
| `host_pinned` | Comme `free`, mais un fork reste attaché à un hôte jusqu'au bout | Limiter le nombre d'hôtes en cours simultanément |
| `debug` | Débogueur interactif en cas d'échec | Mise au point |

```yaml
- name: Mettre à jour les agents de supervision
  hosts: all
  strategy: free
  tasks: []
```

À combiner avec `serial` (lots), `throttle` (limiter une tâche précise) et `run_once`, vus au module sur le contrôle de flux.

## Event-Driven Ansible

Jusqu'ici, Ansible est déclenché par un humain, une CI ou un planning. **Event-Driven Ansible** (EDA) le déclenche à partir d'**événements** : une alerte Prometheus, un webhook Git, un message Kafka. Le moteur est `ansible-rulebook` ; dans AAP, le contrôleur EDA l'héberge et l'intègre aux job templates.

Un **rulebook** associe des **sources** à des **règles** (condition + action) :

```yaml
# rulebooks/relay-remediation.yml
- name: Remédiation automatique de relay
  hosts: web
  sources:
    - ansible.eda.alertmanager:
        host: 0.0.0.0
        port: 5000
  rules:
    - name: Redémarrer relay quand il ne répond plus
      condition: >-
        event.alert.labels.alertname == "RelayDown"
        and event.alert.status == "firing"
      action:
        run_playbook:
          name: playbooks/restart-relay.yml
          extra_vars:
            target_host: "{{ event.alert.labels.instance }}"

    - name: Tracer les autres alertes
      condition: event.alert.status == "firing"
      action:
        debug:
          msg: "Alerte reçue sans remédiation : {{ event.alert.labels.alertname }}"
```

```bash
pipx install ansible-rulebook        # nécessite aussi un JDK (moteur de règles Drools)
ansible-galaxy collection install ansible.eda
ansible-rulebook --rulebook rulebooks/relay-remediation.yml -i inventory/hosts.yml --verbose
```

Côté Alertmanager, un *receiver* de type webhook pointe vers `http://<hôte-eda>:5000/`.

> [!CAUTION]
> Une remédiation automatique peut aggraver un incident : redémarrer en boucle un service qui plante à cause de sa base de données ne règle rien et masque la cause. Commence par des actions sans risque (collecte de diagnostics, ouverture de ticket), limite le nombre d'exécutions, et garde un humain informé de chaque déclenchement.

## Vers la certification

Ce que tu as vu dans cette piste couvre l'essentiel de l'examen **RHCE** (EX294), entièrement pratique : inventaires, playbooks, rôles, Vault, templates, collections, sur des systèmes RHEL. Entraîne-toi sur des VM Rocky Linux ou AlmaLinux avec `dnf`, `firewalld` et SELinux.

## À retenir

- AWX/AAP centralisent l'exécution : RBAC, credentials protégés, historique, libre-service par job templates et API.
- Un environnement d'exécution fige ansible-core, collections et dépendances dans une image, construite par ansible-builder et utilisée par ansible-navigator et AWX.
- Mesure avec `profile_tasks`, puis règle forks, pipelining, ControlPersist et cache de facts ; Mitogen en dernier recours.
- `linear`, `free` et `host_pinned` changent la synchronisation des hôtes, à combiner avec `serial` et `throttle`.
- Event-Driven Ansible relie événements et playbooks via des rulebooks ; commence par des remédiations sans risque.
