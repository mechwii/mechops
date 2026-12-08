---
title: "Flotte de serveurs gérée par Ansible"
description: "Trois VM configurées de bout en bout par Ansible : rôles de durcissement, Nginx et relay, testés avec Molecule, secrets chiffrés avec Vault et exécution idempotente vérifiée en CI."
order: 5
level: intermediaire
duration: "2 semaines"
repo: "ansible-fleet"
tracks: ["ansible", "linux"]
stack: ["Ansible", "Molecule", "ansible-lint", "Ansible Vault", "Multipass ou Vagrant", "Nginx", "systemd", "UFW ou firewalld", "GitHub Actions"]
deliverables:
  - "Un inventaire de 3 VM (1 bastion/lb, 2 app) avec group_vars et host_vars"
  - "Un rôle hardening : utilisateurs, SSH par clé uniquement, pare-feu, mises à jour automatiques, sysctl"
  - "Un rôle nginx : reverse proxy et répartition de charge vers les deux nœuds relay, template Jinja2, handler de rechargement"
  - "Un rôle relay : utilisateur système, virtualenv, unité systemd, configuration par variables"
  - "Des scénarios Molecule pour chaque rôle et une CI ansible-lint + Molecule"
  - "Un playbook site.yml, des secrets dans Ansible Vault et un README avec démonstration"
acceptance:
  - "ansible-playbook site.yml s'exécute sans erreur sur 3 VM fraîches"
  - "Une seconde exécution consécutive affiche changed=0 sur tous les hôtes"
  - "curl sur le bastion alterne entre les hostnames des deux nœuds relay (champ hostname de GET /)"
  - "La connexion SSH par mot de passe et la connexion root directe sont refusées sur les trois VM"
  - "molecule test passe pour les trois rôles en local et en CI, ansible-lint ne remonte aucune violation"
  - "Aucun secret en clair dans le dépôt : les variables sensibles sont chiffrées avec ansible-vault"
  - "Arrêter relay sur un nœud n'interrompt pas le service vu depuis le bastion"
stretch:
  - "Provisionner les VM avec Terraform puis générer l'inventaire dynamiquement"
  - "Ajouter un rôle node_exporter et une cible Prometheus"
  - "Mise à jour progressive (serial: 1) avec retrait du nœud du load balancer pendant le déploiement"
  - "Publier un rôle sur Ansible Galaxy"
---

## Contexte

Un éditeur de logiciels lyonnais exploite ses applications sur des VM chez un hébergeur français. La configuration a été faite à la main il y a trois ans : une VM a encore l'authentification SSH par mot de passe, une autre n'a jamais reçu de mise à jour, et la procédure d'installation de l'application tient dans un document Word obsolète. Le responsable sécurité exige un durcissement homogène, et l'équipe veut pouvoir reconstruire un serveur en dix minutes. Tu vas tout décrire en Ansible, avec des rôles testés.

## Ce que tu vas construire

```text
              ton poste (contrôleur Ansible)
                         │ SSH (clé)
          ┌──────────────┼───────────────┐
          ▼              ▼               ▼
   ┌────────────┐  ┌───────────┐  ┌───────────┐
   │  bastion   │  │   app1    │  │   app2    │
   │ hardening  │  │ hardening │  │ hardening │
   │ nginx (LB) │──▶ relay     │  │ relay     │
   │            │──────────────────▶          │
   └────────────┘  └───────────┘  └───────────┘
         :80          :8080          :8080 (réseau privé uniquement)

roles/
├── hardening/   molecule/default/
├── nginx/       molecule/default/
└── relay/       molecule/default/
```

## Étapes guidées

1. **Les VM.** Crée trois VM gratuites en local avec Multipass ou Vagrant (2 Go de RAM chacune suffit). Tu peux faire passer les connexions par le bastion comme dans [/parcours/linux/16-lab-ssh-bastion/](/parcours/linux/16-lab-ssh-bastion/), avec `ProxyJump` dans la configuration SSH d'Ansible.
2. **Inventaire et premier playbook.** Écris `inventory/hosts.yml` avec les groupes `bastion` et `app`, vérifie avec `ansible all -m ping`.
3. **Rôle nginx.** Avec [/parcours/ansible/07-lab-nginx/](/parcours/ansible/07-lab-nginx/), crée le rôle : installation, template Jinja2 de l'`upstream` construit à partir du groupe `app`, handler `reload nginx`, validation de la configuration avant rechargement (`validate: nginx -t -c %s`).
4. **Rôle hardening.** Avec [/parcours/ansible/10-lab-role-durcissement/](/parcours/ansible/10-lab-role-durcissement/) : utilisateur d'administration, clés autorisées, `sshd_config` durci (avec `validate: sshd -t -f %s`), pare-feu, mises à jour automatiques de sécurité, quelques paramètres sysctl. Prends garde à ne pas te couper l'accès : teste d'abord sur une seule VM.
5. **Rôle relay.** Utilisateur système, code de relay, virtualenv, unité systemd templatisée, variables (`relay_port`, `relay_version`), handler de redémarrage, et attente de `/healthz` avec le module `uri` et `retries`.
6. **Tests Molecule.** Avec [/parcours/ansible/12-tests-molecule/](/parcours/ansible/12-tests-molecule/), ajoute un scénario par rôle (pilote Docker ou Podman), avec une étape `idempotence` et une étape `verify`.
7. **Secrets et CI.** Chiffre les variables sensibles avec `ansible-vault`. Ajoute une CI avec ansible-lint et Molecule (matrice par rôle).
8. **Démonstration.** Recrée les VM de zéro, lance `site.yml`, relance-le pour montrer `changed=0`, arrête relay sur `app1` et montre que le service reste disponible.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Idempotence | Deuxième exécution sans changement, aucun `shell` sans `changed_when` |
| Structure | Rôles autonomes, `defaults/` documentés, handlers, templates |
| Sécurité | SSH durci, pare-feu, secrets chiffrés, `no_log` sur les tâches sensibles |
| Tests | Molecule par rôle, ansible-lint propre, CI verte |
| Résilience | Le load balancer continue de servir avec un nœud arrêté |
| Documentation | README par rôle (variables, exemple), schéma global |

## Présenter ton projet

- **README** : schéma, tableau des rôles et de leurs variables principales, capture d'un `PLAY RECAP` avec `changed=0` à la seconde exécution.
- **Démo** : un enregistrement de `site.yml` sur des VM neuves, puis la boucle `curl` qui alterne entre `app1` et `app2`, puis l'arrêt d'un nœud.
- **En entretien** : explique l'idempotence avec un exemple concret, comment tu as évité de te couper l'accès SSH, la différence entre `vars` et `defaults`, et comment Molecule t'a fait trouver un bug.

## Pour aller plus loin

- Provisionner les VM avec Terraform et générer l'inventaire automatiquement.
- Déploiement progressif avec `serial: 1` et retrait temporaire du nœud du load balancer.
- Rôle `node_exporter` pour préparer le projet observabilité.
