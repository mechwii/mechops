---
title: "Lab — Monter son environnement Ansible"
description: "Installer Ansible avec pipx, créer trois machines gérées avec Multipass et cloud-init, configurer clés SSH, inventaire et ansible.cfg, puis faire répondre tout le parc à un ping."
track: ansible
order: 3
kind: lab
level: fondamental
duration: 60
objectives:
  - "Installer ansible-core et les collections avec pipx"
  - "Créer trois VM Ubuntu avec un utilisateur ansible et une clé SSH injectée par cloud-init"
  - "Écrire un inventaire YAML et un ansible.cfg de projet"
  - "Valider la connexion et l'élévation de privilèges sur tout le parc"
prerequisites:
  - "ansible/02-inventaires"
environment:
  name: "Ton poste (macOS, Linux ou WSL2) + Multipass"
  url: "https://canonical.com/multipass/install"
  note: "Gratuit. Prévoir environ 3 Go de RAM libres pour trois VM de 1 Go. Variante Docker sans VM fournie en fin de lab."
tasks:
  - title: "Installer pipx puis Ansible, vérifier ansible --version"
  - title: "Générer une clé SSH dédiée mechops_ansible"
  - title: "Créer node1, node2 et node3 avec Multipass et cloud-init"
  - title: "Écrire inventory/hosts.yml avec les groupes web et db"
  - title: "Écrire ansible.cfg et vérifier ansible-config dump --only-changed"
  - title: "Obtenir SUCCESS sur ansible all -m ansible.builtin.ping"
  - title: "Vérifier become avec une commande id en root"
  - title: "Pousser le dossier ansible/ dans devops-journey"
sources:
  - title: "Ansible : le parcours complet"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/parcours/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Installing Ansible (pipx)"
    url: "https://docs.ansible.com/ansible/latest/installation_guide/intro_installation.html"
  - title: "Ansible Docs — Ansible configuration settings"
    url: "https://docs.ansible.com/ansible/latest/reference_appendices/config.html"
  - title: "Multipass — Documentation"
    url: "https://canonical.com/multipass/docs"
videos:
  - title: "Ansible : installation et premier inventaire (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+installation+inventaire"
    channel: "Xavki"
    lang: fr
  - title: "Ansible lab setup with Multipass (search)"
    url: "https://www.youtube.com/results?search_query=ansible+lab+setup+multipass+ssh+keys"
    lang: en
quiz:
  - q: "Pourquoi installer Ansible avec pipx plutôt qu'avec sudo pip install ?"
    options: ["pipx est plus rapide", "pipx isole Ansible dans son propre environnement virtuel sans toucher au Python du système", "pip ne sait pas installer Ansible", "pipx installe aussi les VM"]
    answer: 1
    explain: "sudo pip install mélange les paquets avec ceux de la distribution et peut casser des outils système. Les distributions récentes le bloquent d'ailleurs (PEP 668). pipx crée un venv par application."
  - q: "Ton ansible.cfg est dans le dossier du projet, mais Ansible l'ignore et affiche un avertissement. Cause la plus probable ?"
    options: ["Le fichier doit s'appeler .ansible.cfg", "Le dossier est accessible en écriture par tous (world-writable), Ansible refuse de le charger", "Il manque une section [ssh]", "Ansible ne lit que /etc/ansible/ansible.cfg"]
    answer: 1
    explain: "Par sécurité, Ansible ignore un ansible.cfg situé dans un répertoire world-writable. C'est fréquent sur des dossiers partagés ou montés depuis Windows."
  - q: "Que prouve ansible all -m ansible.builtin.ping quand il renvoie pong ?"
    options: ["Que les machines répondent au ping ICMP", "Que la connexion SSH fonctionne et qu'un module Python s'exécute sur la cible", "Que sudo fonctionne", "Que le pare-feu est ouvert sur le port 80"]
    answer: 1
    explain: "Le module ping n'a rien à voir avec ICMP. Il teste toute la chaîne : SSH, authentification, Python distant. Pour sudo, il faut ajouter -b."
---

## Contexte

Tous les labs de la piste s'appuient sur le même petit parc :

```text
  Ton poste = control node
  (ansible, clé ~/.ssh/mechops_ansible)
           │ SSH utilisateur "ansible"
   ┌───────┼────────┬────────────┐
   ▼       ▼        ▼
 node1   node2    node3        Ubuntu 24.04, 1 vCPU, 1 Go
 [web]   [web]    [db]
```

On utilise **Multipass**, l'outil de Canonical qui lance des VM Ubuntu en une commande sur macOS, Linux et Windows. De vraies VM, avec systemd, un pare-feu et un noyau à elles : c'est indispensable pour les labs de déploiement et de durcissement. Tout se range dans `~/code/devops-journey/ansible/`.

> [!NOTE]
> Windows : installe Multipass côté Windows et Ansible dans WSL2. Si WSL ne joint pas les IP des VM, crée une quatrième VM `control` avec Multipass et fais le lab depuis elle (`multipass shell control`).

## Étape 1 — Installer Ansible

```bash
# macOS
brew install pipx
# Ubuntu / Debian / WSL
sudo apt update && sudo apt install -y pipx

pipx ensurepath          # puis ouvre un nouveau terminal
pipx install --include-deps ansible
pipx inject ansible jmespath   # dépendance de certains filtres (json_query)
ansible --version
ansible-galaxy collection list | grep -E "community.general|ansible.posix"
```

`ansible --version` affiche la version d'`ansible-core`, le chemin du Python utilisé et le fichier de configuration chargé. Garde cette commande en tête : c'est le premier réflexe de diagnostic.

Installe aussi les outils de qualité dont on se servira plus tard :

```bash
pipx install ansible-lint
pipx install yamllint
```

## Étape 2 — Une clé SSH dédiée

N'utilise pas ta clé GitHub. Une clé par usage, c'est une clé qu'on peut révoquer sans tout casser.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/mechops_ansible -C "mechops-ansible-lab" -N ""
cat ~/.ssh/mechops_ansible.pub
```

> [!WARNING]
> Ici la clé est sans passphrase pour simplifier un lab local jetable. En entreprise, protège-la par une passphrase et charge-la dans `ssh-agent`.

## Étape 3 — Créer les trois VM

Installe Multipass (`brew install --cask multipass` sur macOS, `sudo snap install multipass` sur Linux, l'installeur officiel sur Windows). Prépare un fichier cloud-init qui crée l'utilisateur `ansible` avec ta clé et un `sudo` sans mot de passe :

```bash
mkdir -p ~/code/devops-journey/ansible && cd ~/code/devops-journey/ansible

cat > cloud-init.yaml <<EOF
#cloud-config
users:
  - default
  - name: ansible
    shell: /bin/bash
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    ssh_authorized_keys:
      - $(cat ~/.ssh/mechops_ansible.pub)
package_update: true
packages:
  - python3
EOF
cat cloud-init.yaml
```

Lance les VM :

```bash
for n in node1 node2 node3; do
  multipass launch 24.04 --name "$n" --cpus 1 --memory 1G --disk 8G --cloud-init cloud-init.yaml
done
multipass list
```

Note les adresses IPv4 affichées (souvent en `192.168.64.x` sur macOS, `10.x.x.x` sur Linux). Teste une connexion à la main :

```bash
ssh -i ~/.ssh/mechops_ansible ansible@<IP_node1> 'hostname && sudo -n true && echo sudo-ok'
```

## Étape 4 — L'inventaire

Génère-le automatiquement depuis Multipass pour éviter les fautes de frappe (`jq` requis) :

```bash
ip() { multipass info "$1" --format json | jq -r ".info.\"$1\".ipv4[0]"; }
mkdir -p inventory/group_vars
cat > inventory/hosts.yml <<EOF
all:
  children:
    web:
      hosts:
        node1:
          ansible_host: $(ip node1)
        node2:
          ansible_host: $(ip node2)
    db:
      hosts:
        node3:
          ansible_host: $(ip node3)
    lab:
      children:
        web:
        db:
EOF

cat > inventory/group_vars/all.yml <<'EOF'
ansible_user: ansible
ansible_ssh_private_key_file: ~/.ssh/mechops_ansible
ansible_python_interpreter: /usr/bin/python3
EOF

ansible-inventory -i inventory/hosts.yml --graph
```

## Étape 5 — Le fichier ansible.cfg

Ansible cherche sa configuration dans cet ordre : variable `ANSIBLE_CONFIG`, `./ansible.cfg`, `~/.ansible.cfg`, `/etc/ansible/ansible.cfg`. Le premier trouvé gagne, **sans fusion**. Un `ansible.cfg` dans le projet rend donc ton dépôt autonome.

```bash
cat > ansible.cfg <<'EOF'
[defaults]
inventory = inventory/hosts.yml
forks = 10
callback_result_format = yaml
retry_files_enabled = False
# Lab uniquement : les VM sont recréées souvent, leurs clés d'hôte changent.
host_key_checking = False

[privilege_escalation]
become_method = sudo

[ssh_connection]
pipelining = True
ssh_args = -o ControlMaster=auto -o ControlPersist=60s
EOF

ansible --version | grep "config file"
ansible-config dump --only-changed
```

> [!CAUTION]
> `host_key_checking = False` désactive la protection contre l'usurpation de serveur. Acceptable sur des VM locales jetables, jamais en production : là, on peuple `known_hosts` (avec `ssh-keyscan` ou le module `ansible.builtin.known_hosts`).

## Étape 6 — Ping de tout le parc

```bash
ansible all -m ansible.builtin.ping
ansible web --list-hosts
ansible all -m ansible.builtin.setup -a "filter=ansible_distribution*"
```

## Étape 7 — Vérifier l'élévation de privilèges

`-b` (`--become`) exécute le module via `sudo` :

```bash
ansible all -m ansible.builtin.command -a "id -un"        # ansible
ansible all -b -m ansible.builtin.command -a "id -un"     # root
```

## Étape 8 — Versionner

```bash
cat > .gitignore <<'EOF'
*.retry
.vault_pass*
EOF
cd ~/code/devops-journey
git add ansible/
git commit -m "ansible: control node config and lab inventory"
git push
```

## Vérification

Le lab est réussi si ces trois commandes donnent le résultat attendu :

```bash
cd ~/code/devops-journey/ansible
ansible all -m ansible.builtin.ping -o
# node1 | SUCCESS => {... "ping": "pong"}   (une ligne par nœud, trois au total)
ansible all -b -m ansible.builtin.command -a "whoami" -o
# node1 | CHANGED | rc=0 | (stdout) root   (x3)
ansible-inventory --graph
# @web contient node1 et node2, @db contient node3
```

<details>
<summary>Dépannage : « UNREACHABLE! Permission denied (publickey) »</summary>

1. Teste en direct : `ssh -i ~/.ssh/mechops_ansible -v ansible@<IP>`.
2. Vérifie que cloud-init a bien tourné : `multipass exec node1 -- cloud-init status --wait` puis `multipass exec node1 -- sudo cat /home/ansible/.ssh/authorized_keys`.
3. Si le fichier est vide, la clé n'a pas été interpolée dans `cloud-init.yaml` (heredoc entre guillemets simples par erreur). Corrige, puis `multipass delete --purge node1` et relance.

</details>

<details>
<summary>Dépannage : « ansible.cfg ignoré » ou mauvais inventaire</summary>

`ansible --version` indique la ligne `config file = …`. Si elle pointe ailleurs que ton projet, vérifie que tu es dans le bon dossier, que `ANSIBLE_CONFIG` n'est pas définie (`env | grep ANSIBLE`) et que le dossier n'est pas world-writable (`chmod o-w .`).

</details>

<details>
<summary>Variante sans VM : trois conteneurs Docker avec sshd</summary>

Si tu ne peux pas lancer de VM, des conteneurs suffisent pour les modules ad-hoc, les playbooks simples et les variables. Ils ne conviennent pas aux labs qui touchent systemd, le pare-feu ou sysctl.

```dockerfile
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends openssh-server python3 sudo \
 && useradd -m -s /bin/bash ansible \
 && echo "ansible ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/ansible \
 && mkdir -p /run/sshd /home/ansible/.ssh
COPY mechops_ansible.pub /home/ansible/.ssh/authorized_keys
RUN chown -R ansible:ansible /home/ansible/.ssh && chmod 600 /home/ansible/.ssh/authorized_keys
CMD ["/usr/sbin/sshd", "-D", "-e"]
```

```bash
cp ~/.ssh/mechops_ansible.pub .
docker build -t ansible-node .
for i in 1 2 3; do docker run -d --name node$i -p 222$i:22 ansible-node; done
```

Dans l'inventaire, utilise `ansible_host: 127.0.0.1` et `ansible_port: 2221` (puis 2222, 2223).

</details>

## Pour aller plus loin

- Ajoute un alias dans `~/.ssh/config` pour chaque nœud et compare le confort d'utilisation.
- Remplace `host_key_checking = False` par une tâche qui alimente `known_hosts` avec `ssh-keyscan`.
- Pour arrêter ou supprimer le parc : `multipass stop --all`, puis `multipass delete --all && multipass purge` en fin de piste.
