---
title: "Tester son code Ansible : lint, Molecule et CI"
description: "Mettre en place la chaîne qualité d'un rôle : yamllint et ansible-lint avec profils, tests Molecule dans des conteneurs (converge, idempotence, verify), puis exécution automatique dans GitHub Actions."
track: ansible
order: 12
kind: lesson
level: avance
duration: 45
objectives:
  - "Configurer yamllint et ansible-lint avec un profil adapté au projet"
  - "Créer un scénario Molecule avec le driver docker ou podman"
  - "Expliquer chaque étape de molecule test et écrire un verify.yml utile"
  - "Exécuter lint et Molecule dans une CI GitHub Actions avec une matrice de distributions"
prerequisites:
  - "ansible/10-lab-role-durcissement"
sources:
  - title: "Ansible : le parcours complet (tests et qualité)"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/parcours/"
    author: "Stéphane Robert"
  - title: "Molecule — documentation officielle"
    url: "https://ansible.readthedocs.io/projects/molecule/"
  - title: "Ansible Lint — documentation officielle"
    url: "https://ansible.readthedocs.io/projects/lint/"
  - title: "Ansible Lint — Profiles"
    url: "https://ansible.readthedocs.io/projects/lint/profiles/"
videos:
  - title: "Ansible : tester ses rôles avec Molecule (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+molecule"
    channel: "Xavki"
    lang: fr
  - title: "Testing Ansible roles with Molecule (search)"
    url: "https://www.youtube.com/results?search_query=jeff+geerling+molecule+ansible+testing"
    channel: "Jeff Geerling"
    lang: en
quiz:
  - q: "Quelle étape de molecule test échoue si une tâche renvoie changed au second passage ?"
    options: ["converge", "idempotence", "verify", "lint"]
    answer: 1
    explain: "L'étape idempotence rejoue le playbook converge et échoue si une tâche est encore changed. C'est le test « deuxième passage » automatisé."
  - q: "Pourquoi utiliser une image préparée (avec systemd et Python) plutôt que ubuntu:24.04 brute pour tester un rôle qui gère des services ?"
    options: ["Les images officielles sont payantes", "L'image brute n'a ni Python ni systemd comme PID 1, donc les modules service échouent", "Molecule refuse les images officielles", "Pour des raisons de licence"]
    answer: 1
    explain: "Un conteneur standard lance un seul processus, pas un init. Les images de test (par exemple celles de geerlingguy) démarrent systemd et embarquent Python, avec un conteneur privilégié ou des réglages cgroup."
  - q: "Que vérifie verify.yml que converge ne vérifie pas ?"
    options: ["La syntaxe YAML", "Le comportement réel obtenu : un port qui écoute, une configuration effective, un service qui répond", "La présence de tags", "Les performances"]
    answer: 1
    explain: "converge prouve que les tâches s'exécutent sans erreur. verify prouve qu'elles produisent le résultat attendu, par exemple avec sshd -T ou un appel HTTP."
---

## Le problème : « ça marchait sur ma machine »

Tu modifies une condition dans le rôle `hardening`. Le playbook passe sur tes VM Ubuntu. Une semaine plus tard, un collègue l'applique sur Debian 12 : le nom du paquet diffère, la tâche échoue au milieu, un serveur reste avec SSH reconfiguré mais sans pare-feu. Sans tests automatisés, chaque changement d'un rôle partagé est un pari.

La chaîne qualité d'un projet Ansible a trois niveaux :

```text
  rapide, statique                                        lent, dynamique
  yamllint ──▶ ansible-lint ──▶ --syntax-check ──▶ Molecule (vrai système jetable)
  secondes       secondes          secondes            minutes
```

## yamllint : la forme

`yamllint` vérifie la syntaxe et le style YAML : indentation, lignes trop longues, booléens ambigus, clés dupliquées. Une configuration compatible avec ansible-lint :

```yaml
# .yamllint
extends: default
rules:
  line-length:
    max: 160
  truthy:
    allowed-values: ["true", "false"]
  comments:
    min-spaces-from-content: 1
  comments-indentation: false
  braces:
    max-spaces-inside: 1
  octal-values:
    forbid-implicit-octal: true
    forbid-explicit-octal: true
ignore: |
  collections/
  .venv/
```

```bash
yamllint .
```

## ansible-lint : les bonnes pratiques

`ansible-lint` connaît Ansible : il signale les modules sans FQCN, les tâches sans nom, les `command` qui devraient être des modules, les permissions risquées, les variables de rôle mal préfixées, les `changed_when` manquants.

```bash
ansible-lint                            # tout le projet
ansible-lint roles/hardening
ansible-lint --profile production
ansible-lint -L                         # lister les règles
```

Les **profils** sont des paliers cumulatifs : `min` → `basic` → `moderate` → `safety` → `shared` → `production`. Commence au niveau où ton code passe, puis monte d'un cran à la fois.

```yaml
# .ansible-lint
profile: production
exclude_paths:
  - collections/
  - .github/
skip_list: []
warn_list:
  - experimental
# Pour une exception justifiée, préfère un commentaire sur la ligne concernée :
#   ansible.builtin.command: /opt/script.sh  # noqa: no-changed-when
```

Règles qui reviennent le plus souvent :

| Règle | Problème | Correction |
|---|---|---|
| `fqcn[action-core]` | `copy:` au lieu de `ansible.builtin.copy:` | Utiliser le nom complet |
| `name[missing]` | Tâche sans `name` | Nommer chaque tâche |
| `no-changed-when` | `command` sans `changed_when` | Ajouter `changed_when` ou `creates` |
| `risky-file-permissions` | Fichier créé sans `mode` | Toujours préciser `mode` |
| `var-naming[no-role-prefix]` | Variable de rôle sans préfixe | Préfixer par le nom du rôle |
| `package-latest` | `state: latest` | `state: present` et version maîtrisée |
| `no-free-form` | `command: chdir=/x cmd` | Arguments en YAML |

> [!TIP]
> Branche les deux outils dans `pre-commit` (`.pre-commit-config.yaml` avec les hooks officiels de yamllint et ansible-lint) : les erreurs sont bloquées avant même le commit.

## Molecule : tester sur un vrai système jetable

Molecule crée une ou plusieurs instances (conteneurs, VM), y applique ton rôle, vérifie l'idempotence, lance tes tests puis détruit tout.

```bash
pipx install molecule
pipx inject molecule "molecule-plugins[docker]" ansible-core
cd roles/hardening
molecule init scenario default --driver-name docker
```

> [!NOTE]
> Molecule a beaucoup évolué : `molecule init role` a disparu au profit de `ansible-galaxy role init`, les drivers vivent dans le paquet `molecule-plugins`, et les versions récentes encouragent aussi des scénarios où la création et la destruction des instances sont de simples playbooks Ansible. Vérifie la commande `init` exacte dans la documentation de ta version (`molecule --version`).

Le scénario vit dans `molecule/default/` :

```yaml
# roles/hardening/molecule/default/molecule.yml
driver:
  name: docker
platforms:
  - name: ubuntu2404
    image: geerlingguy/docker-ubuntu2404-ansible:latest
    pre_build_image: true
    privileged: true
    cgroupns_mode: host
    volumes:
      - /sys/fs/cgroup:/sys/fs/cgroup:rw
    command: ""
  - name: debian12
    image: geerlingguy/docker-debian12-ansible:latest
    pre_build_image: true
    privileged: true
    cgroupns_mode: host
    volumes:
      - /sys/fs/cgroup:/sys/fs/cgroup:rw
    command: ""
provisioner:
  name: ansible
  inventory:
    group_vars:
      all:
        hardening_firewall_enabled: false     # pas de netfilter fiable en conteneur
        hardening_admin_users:
          - name: alice
            pubkey: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITestKeyForMoleculeOnly alice@test"
verifier:
  name: ansible
```

Les images `geerlingguy/docker-*-ansible` démarrent systemd et contiennent Python, ce qui permet de tester les modules `service`. Le mode privilégié est acceptable sur un poste ou un runner CI jetable ; ne le fais pas sur une machine partagée.

Les images de test sont minimales : pas de serveur SSH. Un `prepare.yml` met l'instance dans l'état d'un serveur réel avant le rôle :

```yaml
# roles/hardening/molecule/default/prepare.yml
- name: Prepare
  hosts: all
  become: true
  tasks:
    - name: Installer le serveur SSH
      ansible.builtin.apt:
        name: openssh-server
        state: present
        update_cache: true

    - name: Créer le répertoire de séparation de privilèges
      ansible.builtin.file:
        path: /run/sshd
        state: directory
        mode: "0755"

    - name: Démarrer SSH
      ansible.builtin.service:
        name: ssh
        state: started
```

```yaml
# roles/hardening/molecule/default/converge.yml
- name: Converge
  hosts: all
  become: true
  roles:
    - role: hardening
```

```yaml
# roles/hardening/molecule/default/verify.yml
- name: Verify
  hosts: all
  become: true
  gather_facts: false
  tasks:
    - name: Lire la configuration SSH effective
      ansible.builtin.command: sshd -T
      register: sshd
      changed_when: false

    - name: Contrôler les directives SSH
      ansible.builtin.assert:
        that:
          - "'permitrootlogin no' in sshd.stdout_lines"
          - "'passwordauthentication no' in sshd.stdout_lines"
          - "'allowgroups sshusers' in sshd.stdout_lines"

    - name: Lire un paramètre noyau appliqué
      ansible.builtin.command: sysctl -n fs.protected_symlinks
      register: sysctl_symlinks
      changed_when: false

    - name: Vérifier le paramètre
      ansible.builtin.assert:
        that: sysctl_symlinks.stdout == "1"

    - name: Vérifier qu'alice existe et est dans les bons groupes
      ansible.builtin.command: id -nG alice
      register: alice_groups
      changed_when: false
      failed_when: "'sshusers' not in alice_groups.stdout.split()"
```

## Les étapes de molecule test

```bash
molecule test
```

| Étape | Rôle |
|---|---|
| `dependency` | Installe les rôles et collections de `requirements.yml` |
| `cleanup`, `destroy` | Part d'un état propre |
| `syntax` | `ansible-playbook --syntax-check` sur converge |
| `create` | Crée les instances |
| `prepare` | Playbook facultatif de préparation (`prepare.yml`) |
| `converge` | Applique le rôle |
| `idempotence` | Rejoue converge, échoue si une tâche est `changed` |
| `side_effect` | Facultatif : simule une panne, un redémarrage |
| `verify` | Lance `verify.yml` |
| `cleanup`, `destroy` | Supprime tout |

Pendant le développement, on découpe pour aller vite :

```bash
molecule create
molecule converge          # à relancer après chaque modification
molecule login -h debian12 # ouvrir un shell dans l'instance
molecule verify
molecule idempotence
molecule destroy
```

> [!WARNING]
> Un conteneur n'est pas une VM : pas de noyau propre, donc certains `sysctl` sont refusés ou partagés avec l'hôte, et le pare-feu ne se teste pas fidèlement. Désactive ces parties dans le scénario Docker, et ajoute un second scénario avec un driver VM (Vagrant, ou la création de VM par playbook) pour les couvrir, au moins avant chaque release.

## Dans GitHub Actions

```yaml
# .github/workflows/ansible.yml
name: ansible
on:
  pull_request:
  push:
    branches: [main]

jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install ansible-core ansible-lint yamllint
      - run: ansible-galaxy collection install -r ansible/requirements.yml
      - run: yamllint ansible/
      - run: cd ansible && ansible-lint --profile production

  molecule:
    needs: lint
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        role: [hardening]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install ansible-core molecule "molecule-plugins[docker]" docker
      - run: ansible-galaxy collection install -r ansible/requirements.yml
      - name: Molecule
        working-directory: ansible/roles/${{ matrix.role }}
        run: molecule test --all
        env:
          PY_COLORS: "1"
          ANSIBLE_FORCE_COLOR: "1"
```

La matrice teste chaque rôle en parallèle ; la liste des `platforms` dans `molecule.yml` couvre les distributions. Rends le job obligatoire dans la protection de branche : un rôle qui casse l'idempotence ne peut plus être fusionné.

## Au-delà de Molecule

- **Tests de playbooks complets** : un environnement de recette (staging) où la CI lance le playbook réel, puis des tests de fumée (`curl`, `uri`).
- **Tests d'infrastructure** : `testinfra` (pytest) ou `goss` vérifient l'état d'un serveur réel, de façon indépendante d'Ansible.
- **Mode check en CI** : `ansible-playbook -C --diff` sur la production, planifié chaque nuit, détecte la dérive de configuration sans rien modifier.

## À retenir

- yamllint pour la forme, ansible-lint pour les bonnes pratiques, avec un profil qu'on durcit progressivement.
- Molecule enchaîne create, converge, idempotence, verify, destroy sur des instances jetables.
- `verify.yml` teste le résultat réel (configuration effective, service qui répond), pas seulement l'exécution.
- Les conteneurs ne testent pas tout : noyau et pare-feu demandent des VM.
- En CI, lint puis Molecule en matrice, en contrôle obligatoire sur les pull requests.
