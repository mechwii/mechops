---
title: "Lab — Écrire un rôle de durcissement Linux"
description: "Construire un rôle hardening complet et paramétrable : comptes admin, SSH durci, pare-feu ufw ou firewalld, mises à jour automatiques et sysctl, avec contrat argument_specs, puis l'appliquer au parc."
track: ansible
order: 10
kind: lab
level: avance
duration: 120
objectives:
  - "Concevoir l'interface d'un rôle avec defaults et argument_specs"
  - "Durcir SSH sans se couper l'accès grâce à validate et à des garde-fous assert"
  - "Configurer pare-feu, mises à jour automatiques et paramètres noyau de façon idempotente"
  - "Prouver le durcissement par des tests depuis l'extérieur et un second passage à changed=0"
prerequisites:
  - "ansible/09-roles-collections"
  - "ansible/07-lab-nginx"
environment:
  name: "Parc Multipass du lab 03 (node1, node2, node3)"
  note: "Gratuit et local. Garde un terminal ouvert sur un nœud pendant les essais SSH ; au pire, recrée la VM avec multipass delete --purge."
tasks:
  - title: "Générer le squelette du rôle et écrire defaults/main.yml"
  - title: "Écrire meta/argument_specs.yml et vérifier qu'un mauvais type est rejeté"
  - title: "Écrire les tâches comptes et SSH avec validation et garde-fous"
  - title: "Écrire les tâches pare-feu, mises à jour automatiques et sysctl"
  - title: "Appliquer le rôle sur le groupe lab avec des ports différents pour web"
  - title: "Vérifier depuis ton poste : root refusé, mot de passe refusé, port 8080 fermé"
  - title: "Obtenir changed=0 au second passage et pousser le rôle"
sources:
  - title: "Ansible : argument_specs dans les rôles"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/roles/argument-specs/"
    author: "Stéphane Robert"
  - title: "Ansible : le module user"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/modules/utilisateurs/module-user/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — community.general.ufw module"
    url: "https://docs.ansible.com/ansible/latest/collections/community/general/ufw_module.html"
  - title: "Ansible Docs — ansible.posix.sysctl module"
    url: "https://docs.ansible.com/ansible/latest/collections/ansible/posix/sysctl_module.html"
  - title: "ANSSI — Recommandations de configuration d'un système GNU/Linux"
    url: "https://cyber.gouv.fr/publications/recommandations-de-securite-relatives-un-systeme-gnulinux"
videos:
  - title: "Ansible : rôle de durcissement Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=ansible+r%C3%B4le+durcissement+linux+ssh+ufw"
    lang: fr
  - title: "Ansible server hardening role (search)"
    url: "https://www.youtube.com/results?search_query=ansible+server+hardening+role+ssh+firewall"
    lang: en
quiz:
  - q: "Pourquoi nommer le fichier de configuration 00-hardening.conf plutôt que hardening.conf dans /etc/ssh/sshd_config.d/ ?"
    options: ["Par convention esthétique", "Parce que sshd garde la première valeur lue pour chaque directive, et les fichiers inclus sont lus par ordre alphabétique", "Parce que sshd ignore les fichiers sans chiffre", "Pour que cloud-init le supprime"]
    answer: 1
    explain: "Pour la plupart des directives, sshd retient la première occurrence. Un 50-cloud-init.conf qui autorise les mots de passe serait lu avant hardening.conf et gagnerait."
  - q: "Dans quel ordre configurer ufw pour ne pas perdre la connexion SSH ?"
    options: ["Activer ufw puis ajouter la règle SSH", "Ajouter la règle autorisant SSH, puis fixer la politique par défaut et activer", "L'ordre n'a pas d'importance", "Désactiver SSH pendant la configuration"]
    answer: 1
    explain: "Activer d'abord avec une politique deny coupe les nouvelles connexions SSH, donc les tâches suivantes d'Ansible. On autorise toujours l'accès d'administration en premier."
  - q: "Que fait le paramètre validate: /usr/sbin/sshd -t -f %s sur la tâche template ?"
    options: ["Il redémarre sshd", "Il teste le fichier rendu avant de le mettre en place et annule la tâche s'il est invalide", "Il chiffre le fichier", "Il compare avec la version précédente"]
    answer: 1
    explain: "%s est remplacé par le chemin du fichier temporaire. Si la commande échoue, le fichier de destination n'est pas modifié. C'est la protection principale contre une configuration SSH cassée."
---

## Contexte

Un serveur fraîchement installé n'est pas prêt pour Internet : connexion root possible, authentification par mot de passe parfois active, aucun pare-feu, mises à jour de sécurité manuelles, paramètres réseau du noyau trop permissifs. Tu vas écrire un rôle `hardening` qui corrige tout cela, que tu réutiliseras sur chaque machine de la suite du parcours (homelab compris).

Le rôle traite cinq sujets :

```text
roles/hardening
├── comptes      groupe sshusers, admins avec clé SSH, sudo via un groupe
├── ssh          clés uniquement, pas de root, AllowGroups, timeouts
├── pare-feu     ufw (Debian/Ubuntu) ou firewalld (Red Hat), deny par défaut
├── mises à jour unattended-upgrades pour les correctifs de sécurité
└── sysctl       redirections ICMP, rp_filter, restrictions noyau
```

> [!CAUTION]
> Un rôle de durcissement peut te couper l'accès à tes serveurs. Chaque étape ci-dessous contient un garde-fou. Ne les retire pas, et fais toujours un premier passage avec `-l node3` avant le reste du parc.

## Étape 1 — Squelette et interface

```bash
cd ~/code/devops-journey/ansible
ansible-galaxy role init roles/hardening
rm -rf roles/hardening/{files,tests,vars}
mkdir -p roles/hardening/vars
```

L'interface publique du rôle :

```yaml
# roles/hardening/defaults/main.yml
# Comptes
hardening_admin_group: admins
hardening_sudo_nopasswd: false
hardening_admin_users: []          # liste de { name, pubkey }
hardening_ssh_group: sshusers
hardening_ssh_group_members: []    # comptes existants qui gardent l'accès SSH

# SSH
hardening_ssh_port: 22
hardening_ssh_permit_root_login: "no"
hardening_ssh_password_authentication: false
hardening_ssh_max_auth_tries: 3

# Pare-feu
hardening_firewall_enabled: true
hardening_firewall_allowed_tcp_ports: [22]

# Mises à jour
hardening_unattended_upgrades: true
hardening_unattended_reboot: false

# Noyau
hardening_sysctl:
  net.ipv4.conf.all.accept_redirects: 0
  net.ipv4.conf.default.accept_redirects: 0
  net.ipv4.conf.all.send_redirects: 0
  net.ipv4.conf.all.accept_source_route: 0
  net.ipv4.conf.all.log_martians: 1
  net.ipv4.icmp_echo_ignore_broadcasts: 1
  net.ipv4.tcp_syncookies: 1
  net.ipv6.conf.all.accept_redirects: 0
  kernel.kptr_restrict: 2
  kernel.dmesg_restrict: 1
  fs.protected_hardlinks: 1
  fs.protected_symlinks: 1
  fs.suid_dumpable: 0
```

> [!NOTE]
> On ne touche pas à `net.ipv4.ip_forward` : Docker et Kubernetes (k3s dans la piste plateforme) en ont besoin. Un durcissement aveugle qui le passe à 0 casse le réseau des conteneurs.

Les constantes internes :

```yaml
# roles/hardening/vars/main.yml
hardening_ssh_service:
  Debian: ssh
  RedHat: sshd
```

## Étape 2 — Le contrat argument_specs

```yaml
# roles/hardening/meta/argument_specs.yml
argument_specs:
  main:
    short_description: Durcissement de base d'un serveur Linux
    options:
      hardening_admin_group:
        type: str
        default: admins
      hardening_sudo_nopasswd:
        type: bool
        default: false
      hardening_admin_users:
        type: list
        elements: dict
        default: []
        options:
          name:
            type: str
            required: true
          pubkey:
            type: str
            required: true
      hardening_ssh_group:
        type: str
        default: sshusers
      hardening_ssh_group_members:
        type: list
        elements: str
        default: []
      hardening_ssh_port:
        type: int
        default: 22
      hardening_ssh_permit_root_login:
        type: str
        choices: ["no", "prohibit-password"]
        default: "no"
      hardening_ssh_password_authentication:
        type: bool
        default: false
      hardening_ssh_max_auth_tries:
        type: int
        default: 3
      hardening_firewall_enabled:
        type: bool
        default: true
      hardening_firewall_allowed_tcp_ports:
        type: list
        elements: int
        default: [22]
      hardening_unattended_upgrades:
        type: bool
        default: true
      hardening_unattended_reboot:
        type: bool
        default: false
      hardening_sysctl:
        type: dict
        default: {}
```

Vérifie la documentation générée :

```bash
ansible-doc -t role -r roles hardening
```

## Étape 3 — Comptes et SSH

```yaml
# roles/hardening/tasks/main.yml
- name: Vérifier les préconditions
  ansible.builtin.assert:
    that:
      - hardening_ssh_port in hardening_firewall_allowed_tcp_ports
      - ansible_facts['os_family'] in ['Debian', 'RedHat']
    fail_msg: "Le port SSH doit être ouvert dans le pare-feu, et seules les familles Debian et RedHat sont supportées."

- name: Comptes
  ansible.builtin.import_tasks: users.yml
  tags: [hardening, users]

- name: SSH
  ansible.builtin.import_tasks: ssh.yml
  tags: [hardening, ssh]

- name: Pare-feu
  ansible.builtin.import_tasks: firewall.yml
  when: hardening_firewall_enabled
  tags: [hardening, firewall]

- name: Mises à jour automatiques
  ansible.builtin.import_tasks: updates.yml
  when: hardening_unattended_upgrades and ansible_facts['os_family'] == 'Debian'
  tags: [hardening, updates]

- name: Noyau
  ansible.builtin.import_tasks: sysctl.yml
  tags: [hardening, sysctl]
```

```yaml
# roles/hardening/tasks/users.yml
- name: Créer les groupes d'accès
  ansible.builtin.group:
    name: "{{ item }}"
    state: present
  loop:
    - "{{ hardening_ssh_group }}"
    - "{{ hardening_admin_group }}"

- name: Garder l'accès SSH du compte Ansible et des comptes listés
  ansible.builtin.user:
    name: "{{ item }}"
    groups: "{{ hardening_ssh_group }}"
    append: true
  loop: "{{ ([ansible_user | default(ansible_facts['user_id'])] + hardening_ssh_group_members) | unique }}"

- name: Créer les administrateurs
  ansible.builtin.user:
    name: "{{ item.name }}"
    groups: ["{{ hardening_ssh_group }}", "{{ hardening_admin_group }}"]
    append: true
    shell: /bin/bash
    password: "!"
    update_password: on_create
  loop: "{{ hardening_admin_users }}"
  loop_control:
    label: "{{ item.name }}"

- name: Installer leurs clés SSH
  ansible.posix.authorized_key:
    user: "{{ item.name }}"
    key: "{{ item.pubkey }}"
    state: present
  loop: "{{ hardening_admin_users }}"
  loop_control:
    label: "{{ item.name }}"

- name: Donner sudo au groupe d'administration
  ansible.builtin.template:
    src: sudoers-admins.j2
    dest: "/etc/sudoers.d/{{ hardening_admin_group }}"
    owner: root
    group: root
    mode: "0440"
    validate: visudo -cf %s
```

```text
# roles/hardening/templates/sudoers-admins.j2
# {{ ansible_managed }}
%{{ hardening_admin_group }} ALL=(ALL:ALL) {{ 'NOPASSWD: ' if hardening_sudo_nopasswd else '' }}ALL
```

Le mot de passe `!` verrouille l'authentification par mot de passe : ces comptes n'entrent que par clé.

```yaml
# roles/hardening/tasks/ssh.yml
- name: Déposer la configuration SSH durcie
  ansible.builtin.template:
    src: sshd-hardening.conf.j2
    dest: /etc/ssh/sshd_config.d/00-hardening.conf
    owner: root
    group: root
    mode: "0600"
    validate: /usr/sbin/sshd -t -f %s
  notify: Recharger sshd
```

```text
# roles/hardening/templates/sshd-hardening.conf.j2
# {{ ansible_managed }}
# Préfixe 00 : sshd garde la première valeur lue, ce fichier doit passer avant les autres.
Port {{ hardening_ssh_port }}
PermitRootLogin {{ hardening_ssh_permit_root_login }}
PasswordAuthentication {{ 'yes' if hardening_ssh_password_authentication else 'no' }}
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitEmptyPasswords no
MaxAuthTries {{ hardening_ssh_max_auth_tries }}
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
AllowGroups {{ hardening_ssh_group }}
```

```yaml
# roles/hardening/handlers/main.yml
- name: Recharger sshd
  ansible.builtin.service:
    name: "{{ hardening_ssh_service[ansible_facts['os_family']] }}"
    state: reloaded
```

> [!WARNING]
> Sur Ubuntu 24.04, SSH est activé par socket systemd : changer `Port` demande aussi un `systemctl daemon-reload` et un redémarrage de `ssh.socket`. Garde le port 22 dans ce lab ; le changement de port apporte peu de sécurité réelle face à une authentification par clé bien configurée.

## Étape 4 — Pare-feu, mises à jour, noyau

```yaml
# roles/hardening/tasks/firewall.yml
- name: Pare-feu ufw (famille Debian)
  when: ansible_facts['os_family'] == 'Debian'
  block:
    - name: Installer ufw
      ansible.builtin.apt:
        name: ufw
        state: present

    - name: Autoriser SSH avec limitation de débit (AVANT l'activation)
      community.general.ufw:
        rule: limit
        port: "{{ hardening_ssh_port | string }}"
        proto: tcp

    - name: Autoriser les autres ports TCP
      community.general.ufw:
        rule: allow
        port: "{{ item | string }}"
        proto: tcp
      loop: "{{ hardening_firewall_allowed_tcp_ports | difference([hardening_ssh_port]) }}"

    - name: Refuser par défaut et activer
      community.general.ufw:
        state: enabled
        policy: deny
        direction: incoming

- name: Pare-feu firewalld (famille Red Hat)
  when: ansible_facts['os_family'] == 'RedHat'
  block:
    - name: Installer et démarrer firewalld
      ansible.builtin.dnf:
        name: firewalld
        state: present

    - name: Démarrer firewalld
      ansible.builtin.service:
        name: firewalld
        state: started
        enabled: true

    - name: Ouvrir les ports TCP
      ansible.posix.firewalld:
        port: "{{ item }}/tcp"
        permanent: true
        immediate: true
        state: enabled
      loop: "{{ hardening_firewall_allowed_tcp_ports }}"
```

```yaml
# roles/hardening/tasks/updates.yml
- name: Installer unattended-upgrades
  ansible.builtin.apt:
    name: unattended-upgrades
    state: present

- name: Activer les mises à jour périodiques
  ansible.builtin.copy:
    dest: /etc/apt/apt.conf.d/20auto-upgrades
    content: |
      APT::Periodic::Update-Package-Lists "1";
      APT::Periodic::Unattended-Upgrade "1";
      APT::Periodic::AutocleanInterval "7";
    owner: root
    group: root
    mode: "0644"

- name: Régler le redémarrage automatique
  ansible.builtin.copy:
    dest: /etc/apt/apt.conf.d/52mechops-unattended
    content: |
      Unattended-Upgrade::Automatic-Reboot "{{ hardening_unattended_reboot | lower }}";
      Unattended-Upgrade::Automatic-Reboot-Time "04:00";
      Unattended-Upgrade::Remove-Unused-Dependencies "true";
    owner: root
    group: root
    mode: "0644"
```

```yaml
# roles/hardening/tasks/sysctl.yml
- name: Appliquer les paramètres noyau
  ansible.posix.sysctl:
    name: "{{ item.key }}"
    value: "{{ item.value | string }}"
    sysctl_file: /etc/sysctl.d/99-hardening.conf
    state: present
    reload: true
  loop: "{{ hardening_sysctl | dict2items }}"
  loop_control:
    label: "{{ item.key }}={{ item.value }}"
```

## Étape 5 — Appliquer au parc

Ajoute les collections au projet et les variables propres au groupe web :

```yaml
# requirements.yml
collections:
  - name: ansible.posix
  - name: community.general
```

```yaml
# inventory/group_vars/web.yml (ajoute à la fin)
hardening_firewall_allowed_tcp_ports: [22, 80]
```

```yaml
# playbooks/hardening.yml
- name: Durcir le parc
  hosts: lab
  become: true
  roles:
    - role: hardening
      vars:
        hardening_sudo_nopasswd: true          # lab uniquement
        hardening_ssh_group_members: [ubuntu]  # garde multipass shell comme accès de secours
        hardening_admin_users:
          - name: alice
            pubkey: "{{ lookup('ansible.builtin.file', '~/.ssh/mechops_ansible.pub') }}"
```

> [!IMPORTANT]
> `multipass shell` se connecte en SSH avec l'utilisateur `ubuntu`. Sans `hardening_ssh_group_members: [ubuntu]`, `AllowGroups` le bloquerait et tu perdrais ton accès de secours.

Teste le contrat, puis applique d'abord sur un seul nœud :

```bash
ansible-galaxy collection install -r requirements.yml
ansible-playbook playbooks/hardening.yml -l node3 -e hardening_ssh_max_auth_tries=beaucoup
# ÉCHEC attendu sur « Validating arguments against arg spec main » : mauvais type

ansible-playbook playbooks/hardening.yml -l node3 -C --diff
ansible-playbook playbooks/hardening.yml -l node3
ansible node3 -m ansible.builtin.ping           # toujours joignable ?
ansible-playbook playbooks/hardening.yml        # tout le parc
```

## Étape 6 — Tester depuis l'extérieur

```bash
IP1=$(multipass info node1 --format json | jq -r '.info.node1.ipv4[0]')

# Connexion root refusée
ssh -i ~/.ssh/mechops_ansible -o BatchMode=yes root@"$IP1" true; echo "root: rc=$?"
# Authentification par mot de passe refusée (seul publickey est proposé)
ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password -o BatchMode=yes ansible@"$IP1" true 2>&1 | tail -1
# alice entre par clé et a sudo
ssh -i ~/.ssh/mechops_ansible alice@"$IP1" 'sudo -n id -un'
# nginx accessible, relay non exposé directement
curl -s -o /dev/null -w "port 80: %{http_code}\n" "http://$IP1/relay/healthz"
curl -s --max-time 3 "http://$IP1:8080/healthz" || echo "port 8080: bloqué"
```

## Étape 7 — Idempotence et livraison

```bash
ansible-playbook playbooks/hardening.yml | grep -E "^node"
# changed=0 sur les trois nœuds
ansible-lint roles/hardening playbooks/hardening.yml
cd ~/code/devops-journey && git add ansible/ && git commit -m "ansible: hardening role" && git push
```

## Vérification

```bash
cd ~/code/devops-journey/ansible
ansible lab -b -m ansible.builtin.shell -a "sshd -T | grep -E '^(permitrootlogin|passwordauthentication|allowgroups)'" -o
# permitrootlogin no / passwordauthentication no / allowgroups sshusers sur chaque nœud
ansible lab -b -m ansible.builtin.command -a "ufw status verbose" | grep -E "Status|Default"
# Status: active / Default: deny (incoming)
ansible lab -m ansible.builtin.command -a "sysctl -n kernel.dmesg_restrict net.ipv4.conf.all.accept_redirects" -o
# 1 et 0
ansible lab -b -m ansible.builtin.command -a "apt-config dump APT::Periodic::Unattended-Upgrade" -o
# APT::Periodic::Unattended-Upgrade "1";
```

`sshd -T` affiche la configuration **effective**, après fusion de tous les fichiers : c'est la seule preuve fiable.

<details>
<summary>Dépannage : je n'ai plus accès en SSH à un nœud</summary>

1. Essaie `multipass shell node3` (utilisateur `ubuntu`, si tu l'as gardé dans `hardening_ssh_group_members`).
2. Sinon, `multipass exec` passe aussi par SSH. Dernier recours : `multipass delete --purge node3`, relance-le avec le cloud-init du lab 03, mets à jour l'IP dans l'inventaire.
3. Cause habituelle : le compte de connexion n'est pas dans `sshusers` (variable `ansible_user` absente), ou ufw activé avant la règle SSH.
4. Refus temporaires (`Connection refused` ou délai) après une rafale de connexions : c'est la règle `limit` d'ufw, qui bloque une IP au-delà de 6 connexions en 30 secondes. Attends 30 secondes ; `ControlPersist` dans `ansible.cfg` évite d'ouvrir une connexion par tâche.

</details>

<details>
<summary>Dépannage : sshd -T montre encore passwordauthentication yes</summary>

Un autre fichier de `/etc/ssh/sshd_config.d/` est lu avant le tien. Liste-les avec `ls /etc/ssh/sshd_config.d/`. Ton fichier doit commencer par `00-`. Vérifie aussi que `/etc/ssh/sshd_config` contient bien `Include /etc/ssh/sshd_config.d/*.conf` en tête de fichier.

</details>

<details>
<summary>Solution : arborescence finale du rôle</summary>

```text
roles/hardening/
├── README.md
├── defaults/main.yml
├── handlers/main.yml
├── meta/{main.yml,argument_specs.yml}
├── tasks/{main.yml,users.yml,ssh.yml,firewall.yml,updates.yml,sysctl.yml}
├── templates/{sshd-hardening.conf.j2,sudoers-admins.j2}
└── vars/main.yml
```

Si `ansible-lint` signale `var-naming[no-role-prefix]`, c'est qu'une variable ne commence pas par `hardening_` : renomme-la.

</details>

## Pour aller plus loin

- Ajoute `fail2ban` ou `auditd` avec des règles minimales, et `dnf-automatic` pour la famille Red Hat.
- Compare ton rôle aux recommandations de l'ANSSI pour la configuration d'un système GNU/Linux et au benchmark CIS ; mesure l'écart avec `lynis audit system`.
- Écris des tests Molecule pour ce rôle au module suivant.
