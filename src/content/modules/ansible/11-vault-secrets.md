---
title: "Secrets : Ansible Vault et HashiCorp Vault"
description: "Chiffrer fichiers et variables avec ansible-vault, gérer plusieurs environnements avec les vault IDs, fournir le mot de passe en CI, aller chercher les secrets dans HashiCorp Vault et ne jamais les afficher."
track: ansible
order: 11
kind: lesson
level: avance
duration: 40
objectives:
  - "Chiffrer un fichier de variables et une variable isolée avec ansible-vault"
  - "Séparer les secrets par environnement avec les vault IDs et des fichiers ou scripts de mot de passe"
  - "Lire un secret dans HashiCorp Vault à l'exécution avec la collection community.hashi_vault"
  - "Empêcher les fuites de secrets dans les logs avec no_log et diff: false"
prerequisites:
  - "ansible/09-roles-collections"
sources:
  - title: "Ansible : gérer les secrets avec Vault"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/secrets-vault/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Protecting sensitive data with Ansible vault"
    url: "https://docs.ansible.com/ansible/latest/vault_guide/index.html"
  - title: "Ansible Docs — community.hashi_vault collection"
    url: "https://docs.ansible.com/ansible/latest/collections/community/hashi_vault/index.html"
videos:
  - title: "Ansible Vault : chiffrer ses secrets (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+vault"
    channel: "Xavki"
    lang: fr
  - title: "Ansible Vault tutorial (search)"
    url: "https://www.youtube.com/results?search_query=ansible+vault+encrypt_string+vault+id+tutorial"
    lang: en
quiz:
  - q: "Pourquoi séparer vars.yml (en clair) et vault.yml (chiffré) dans group_vars/db/ ?"
    options: ["Ansible ne sait pas lire un fichier partiellement chiffré", "Pour garder les noms de variables lisibles et recherchables (grep) tout en chiffrant seulement les valeurs sensibles", "Pour accélérer le chiffrement", "C'est imposé par ansible-lint"]
    answer: 1
    explain: "db_password: \"{{ vault_db_password }}\" en clair indique où vit le secret. Un fichier entièrement chiffré empêche de savoir quelles variables il contient sans le déchiffrer."
  - q: "Que signifie --vault-id prod@~/.vault_pass_prod ?"
    options: ["Le fichier prod est chiffré avec le nom d'utilisateur", "Utiliser le mot de passe lu dans ~/.vault_pass_prod pour les contenus étiquetés prod", "Créer un nouveau coffre nommé prod", "Envoyer le mot de passe à HashiCorp Vault"]
    answer: 1
    explain: "Un vault ID associe une étiquette à une source de mot de passe (prompt, fichier, script). L'étiquette est écrite dans l'en-tête des contenus chiffrés, ce qui permet de gérer plusieurs mots de passe en même temps."
  - q: "Une tâche crée un utilisateur PostgreSQL avec un mot de passe et échoue. Que risque-t-on sans no_log: true ?"
    options: ["Rien", "Le message d'erreur et les paramètres du module, mot de passe compris, s'affichent dans la sortie et les logs de CI", "Le mot de passe est changé", "Vault se verrouille"]
    answer: 1
    explain: "Ansible affiche les arguments d'une tâche en échec et avec -v. no_log masque le résultat de la tâche. Les modules marquent certains paramètres comme sensibles, mais pas tous, surtout avec command ou shell."
  - q: "Quel avantage décisif HashiCorp Vault apporte-t-il par rapport à ansible-vault ?"
    options: ["Il est plus rapide", "Les secrets ne sont plus dans Git : accès audité, révocable, et possibilité de secrets dynamiques à durée de vie courte", "Il chiffre en AES-256", "Il ne nécessite aucune authentification"]
    answer: 1
    explain: "ansible-vault chiffre des secrets statiques dans le dépôt. Un gestionnaire de secrets centralisé ajoute audit, rotation, politiques d'accès et identifiants générés à la demande."
---

## Le problème : un mot de passe dans Git

Ton playbook a besoin du mot de passe PostgreSQL de `relay`, d'un jeton d'API et d'une clé TLS. Les mettre en clair dans `group_vars/` revient à les donner à toute personne qui a accès au dépôt, à ses forks, à ses sauvegardes et à l'historique Git pour toujours. Un secret commité, même supprimé ensuite, doit être considéré comme compromis et changé.

Deux approches complémentaires :

1. **Ansible Vault** : chiffrer les secrets **dans** le dépôt, avec un mot de passe partagé.
2. **Un gestionnaire de secrets externe** (HashiCorp Vault, OpenBao, un coffre cloud) : les secrets ne sont jamais dans Git, Ansible les lit à l'exécution.

## ansible-vault : chiffrer des fichiers

`ansible-vault` chiffre en AES-256 avec une clé dérivée de ton mot de passe.

```bash
ansible-vault create inventory/group_vars/db/vault.yml     # crée et ouvre l'éditeur
ansible-vault edit inventory/group_vars/db/vault.yml       # modifie
ansible-vault view inventory/group_vars/db/vault.yml       # affiche
ansible-vault encrypt fichier.yml                           # chiffre un fichier existant
ansible-vault decrypt fichier.yml                           # déchiffre (à éviter)
ansible-vault rekey inventory/group_vars/db/vault.yml       # change le mot de passe
```

Le fichier chiffré ressemble à ceci :

```text
$ANSIBLE_VAULT;1.1;AES256
62313365396662343061393464336163383764373764613633653634306231386433626436623361
...
```

Ansible le déchiffre **en mémoire** à l'exécution si tu fournis le mot de passe :

```bash
ansible-playbook site.yml --ask-vault-pass
ansible-playbook site.yml --vault-password-file ~/.vault_pass
```

### Le motif vars + vault

Ne chiffre pas tout le fichier de variables d'un groupe. Sépare noms et valeurs :

```yaml
# inventory/group_vars/db/vars.yml (en clair, lisible, recherchable)
relay_db_name: relay
relay_db_user: relay
relay_db_password: "{{ vault_relay_db_password }}"
```

```yaml
# inventory/group_vars/db/vault.yml (chiffré)
vault_relay_db_password: "Zr7-k2pQ-uXw9-4Lm1"
```

Un `grep -r relay_db_password` trouve immédiatement où la variable est définie et d'où vient sa valeur, sans déchiffrer quoi que ce soit.

## Chiffrer une seule valeur : encrypt_string

Pour un secret isolé dans un fichier par ailleurs lisible :

```bash
ansible-vault encrypt_string --name 'relay_api_token' 'tok_8f2b1c...'
```

```yaml
relay_api_token: !vault |
  $ANSIBLE_VAULT;1.1;AES256
  3961393866316234353436613332633765343161396237623436313862653061...
```

Pratique, mais `rekey` ne traite pas ces valeurs en ligne : il faut les rechiffrer une par une. Au-delà de quelques secrets, le fichier `vault.yml` est plus simple à maintenir.

> [!WARNING]
> Taper le secret en argument de commande le laisse dans l'historique du shell. Utilise `--stdin-name` et colle-le sur l'entrée standard : `ansible-vault encrypt_string --stdin-name relay_api_token`, puis Ctrl-D.

## Les vault IDs : un mot de passe par environnement

Avec un seul mot de passe, quiconque déploie en staging peut aussi déchiffrer les secrets de prod. Les **vault IDs** étiquettent chaque contenu chiffré :

```bash
ansible-vault create --vault-id staging@prompt inventories/staging/group_vars/all/vault.yml
ansible-vault create --vault-id prod@prompt    inventories/prod/group_vars/all/vault.yml
head -1 inventories/prod/group_vars/all/vault.yml
# $ANSIBLE_VAULT;1.2;AES256;prod
```

À l'exécution, on fournit un ou plusieurs IDs, chacun avec sa source :

```bash
ansible-playbook -i inventories/prod site.yml --vault-id prod@~/.vault_pass_prod
ansible-playbook -i inventories/staging site.yml --vault-id staging@prompt
```

| Source | Syntaxe | Usage |
|---|---|---|
| Invite interactive | `prod@prompt` | Poste de travail |
| Fichier | `prod@~/.vault_pass_prod` | Poste ou CI, fichier en `0600` hors du dépôt |
| Script client | `prod@./vault-pass-client.py` | Lit le mot de passe dans un trousseau, un gestionnaire de mots de passe ou un coffre |

Un script dont le nom se termine par `-client` reçoit `--vault-id <étiquette>` en argument et doit afficher le mot de passe sur sa sortie standard. Exemple minimal qui lit le trousseau macOS ou le Secret Service Linux via le paquet `keyring` :

```python
#!/usr/bin/env python3
# vault-pass-client.py : affiche le mot de passe vault de l'étiquette demandée
import argparse
import keyring

p = argparse.ArgumentParser()
p.add_argument("--vault-id", default="default")
args = p.parse_args()
print(keyring.get_password("ansible-vault", args.vault_id))
```

Dans `ansible.cfg`, `vault_identity_list = staging@prompt, prod@~/.vault_pass_prod` évite de répéter les options.

### En CI

Le mot de passe vault devient un **secret de la CI** (variable masquée et protégée), écrit dans un fichier temporaire le temps du job :

```yaml
# extrait d'un job GitHub Actions
- name: Déployer
  env:
    VAULT_PASS: ${{ secrets.ANSIBLE_VAULT_PASS_PROD }}
  run: |
    umask 077
    printf '%s' "$VAULT_PASS" > .vault_pass
    ansible-playbook -i inventories/prod site.yml --vault-id prod@.vault_pass
    rm -f .vault_pass
```

Ajoute `.vault_pass*` au `.gitignore`, et un hook `pre-commit` qui refuse tout fichier `vault.yml` non chiffré (le dépôt `pre-commit-hooks` fournit des détecteurs de secrets, et des outils comme `gitleaks` complètent le contrôle).

## HashiCorp Vault : les secrets hors du dépôt

ansible-vault a des limites : un mot de passe partagé à distribuer, pas d'audit de qui a lu quoi, une rotation manuelle. Un gestionnaire de secrets centralisé règle ces points. La collection `community.hashi_vault` permet de lire un secret à l'exécution :

```bash
ansible-galaxy collection install community.hashi_vault
pipx inject ansible hvac          # bibliothèque cliente requise sur le control node
export VAULT_ADDR=https://vault.example.internal:8200
export VAULT_TOKEN=...            # ou une méthode d'authentification AppRole, JWT, etc.
```

```yaml
- name: Configurer relay avec un secret lu dans Vault
  hosts: web
  become: true
  vars:
    relay_db: "{{ lookup('community.hashi_vault.vault_kv2_get', 'relay/database', engine_mount_point='secret') }}"
  tasks:
    - name: Écrire la configuration de relay
      ansible.builtin.template:
        src: relay.env.j2
        dest: /etc/relay/relay.env
        owner: root
        group: relay
        mode: "0640"
      diff: false
      no_log: true
```

```jinja
DATABASE_URL=postgresql://{{ relay_db.secret.username }}:{{ relay_db.secret.password }}@db1:5432/relay
```

Le lookup s'exécute **sur le control node** : c'est lui qui doit pouvoir joindre Vault et s'y authentifier, pas les serveurs gérés. En CI, l'authentification **JWT/OIDC** permet au runner de prouver son identité sans aucun jeton stocké.

Pour aller plus loin, le moteur `database` de Vault génère des identifiants PostgreSQL **à la demande**, avec une durée de vie limitée : il n'existe plus de mot de passe permanent à voler.

## no_log et diff : ne pas afficher ce qu'on protège

Chiffrer ne sert à rien si le secret s'affiche ensuite dans la sortie d'Ansible, dans un log de CI conservé 90 jours.

```yaml
- name: Créer l'utilisateur PostgreSQL de relay
  community.postgresql.postgresql_user:
    name: "{{ relay_db_user }}"
    password: "{{ relay_db_password }}"
  become: true
  become_user: postgres
  no_log: true
```

- `no_log: true` remplace le résultat de la tâche par un message générique, y compris en cas d'échec. Sur une boucle, chaque itération est masquée.
- `diff: false` empêche `--diff` d'afficher le contenu d'un template qui contient un secret.
- Le débogage devient plus difficile : rends `no_log` conditionnel pendant la mise au point, par exemple `no_log: "{{ not (debug_secrets | default(false) | bool) }}"`, sans jamais l'activer en CI.

> [!CAUTION]
> `-vvv` affiche les arguments des modules. Ne lance jamais un playbook manipulant des secrets en mode très verbeux dans une CI dont les logs sont partagés.

## Quelle solution choisir

| Contexte | Recommandation |
|---|---|
| Projet perso, petite équipe | ansible-vault, vault IDs par environnement, mot de passe dans un gestionnaire |
| Équipe moyenne avec CI | ansible-vault + mot de passe en secret CI, détection de secrets en pre-commit |
| Organisation, conformité, audit | HashiCorp Vault ou OpenBao, authentification JWT de la CI, secrets dynamiques |

## À retenir

- Un secret commité en clair est compromis, même supprimé ensuite : change-le.
- Motif `vars.yml` en clair qui référence `vault_*` dans `vault.yml` chiffré.
- Les vault IDs séparent les mots de passe par environnement ; en CI, le mot de passe est un secret masqué écrit dans un fichier temporaire.
- `community.hashi_vault` lit les secrets à l'exécution depuis le control node, sans rien stocker dans Git.
- `no_log: true` et `diff: false` sur toute tâche qui manipule un secret.
