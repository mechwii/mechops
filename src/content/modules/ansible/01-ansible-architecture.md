---
title: "Ansible : gestion de configuration sans agent"
description: "Pourquoi gérer la configuration en code, comment Ansible pousse des modules par SSH sans agent, et ce qui le distingue de Puppet, Chef et Salt. Le modèle mental de toute la piste."
track: ansible
order: 1
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Expliquer le problème de la dérive de configuration et ce que la gestion de configuration résout"
  - "Décrire le rôle du control node, des managed nodes, de l'inventaire et des modules"
  - "Expliquer ce qui se passe sur le réseau quand Ansible exécute une tâche"
  - "Définir l'idempotence et la reconnaître dans une sortie Ansible"
  - "Comparer Ansible à Puppet, Chef et Salt selon le modèle push/pull et agent/sans agent"
prerequisites:
  - "demarrer/04-lab-poste-de-travail"
sources:
  - title: "Ansible : le parcours complet"
    url: "https://www.stephane-robert.info/docs/infra-as-code/gestion-de-configuration/ansible/parcours/"
    author: "Stéphane Robert"
  - title: "Ansible Docs — Getting started"
    url: "https://docs.ansible.com/ansible/latest/getting_started/index.html"
  - title: "Ansible Docs — Installation guide"
    url: "https://docs.ansible.com/ansible/latest/installation_guide/index.html"
videos:
  - title: "Ansible : introduction et architecture (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ansible+introduction"
    channel: "Xavki"
    lang: fr
  - title: "Ansible in 100 seconds / explained (search)"
    url: "https://www.youtube.com/results?search_query=ansible+explained+for+beginners"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Que faut-il installer sur un serveur Linux pour qu'Ansible puisse le gérer ?"
    options: ["L'agent ansible-agent et un certificat", "Un serveur SSH accessible et un interpréteur Python", "Ansible lui-même, dans la même version que le control node", "Rien du tout, même pas SSH"]
    answer: 1
    explain: "Ansible est sans agent : il se connecte en SSH et exécute des modules Python qu'il copie à la volée. Seul le module raw fonctionne sans Python, ce qui sert justement à installer Python."
  - q: "Tu lances deux fois de suite le même playbook sur un serveur. La seconde exécution affiche changed=0. Qu'est-ce que cela prouve ?"
    options: ["Que le playbook n'a rien fait du tout", "Que les tâches sont idempotentes : l'état voulu était déjà atteint", "Qu'Ansible a perdu la connexion", "Que le mode check était activé"]
    answer: 1
    explain: "Chaque module compare l'état réel à l'état demandé et n'agit que s'il y a un écart. Un second passage à changed=0 est le test d'idempotence le plus simple."
  - q: "Quelle différence fondamentale sépare Ansible de Puppet dans son mode de fonctionnement par défaut ?"
    options: ["Ansible pousse depuis un control node par SSH, Puppet repose sur un agent qui tire sa configuration d'un serveur", "Puppet est sans agent, Ansible non", "Ansible ne fonctionne que sur le cloud", "Puppet n'est pas déclaratif"]
    answer: 0
    explain: "Puppet installe un agent qui interroge périodiquement un serveur (pull). Ansible est déclenché depuis le control node (push), sans démon résident sur les cibles."
  - q: "Pourquoi le control node ne peut-il pas être un Windows natif ?"
    options: ["Parce que Windows n'a pas de SSH", "Parce qu'Ansible repose sur des fonctionnalités POSIX (fork, etc.) absentes de Windows ; on passe par WSL", "Parce que la licence l'interdit", "Il peut, sans restriction"]
    answer: 1
    explain: "La documentation officielle ne supporte pas Windows comme control node. WSL2 fournit un Linux complet et règle la question. Windows reste en revanche gérable comme managed node."
---

## Le problème : la dérive de configuration

Imagine dix serveurs web installés à la main sur deux ans. Sur l'un, quelqu'un a augmenté `worker_connections` pendant un incident. Sur un autre, une version de paquet a été épinglée « temporairement ». Un troisième n'a jamais reçu le correctif de `sshd_config`. Personne ne sait exactement ce qui tourne où. C'est la **dérive de configuration** (*configuration drift*), et elle produit les serveurs « flocons de neige » : uniques, fragiles, impossibles à reconstruire.

Les scripts Bash lancés en boucle par SSH ne règlent pas le problème. Un script dit **comment** faire (`apt install`, `echo >> fichier`), pas **ce qui doit être vrai**. Relancé deux fois, il ajoute deux fois la même ligne. S'il plante à mi-chemin, tu ne sais pas dans quel état est la machine.

La gestion de configuration renverse la logique : tu décris l'**état voulu** (« nginx est installé, ce fichier a ce contenu, ce service tourne »), et l'outil fait converger chaque machine vers cet état, autant de fois que nécessaire.

> [!NOTE]
> Terraform et Ansible se complètent. Terraform **provisionne** (crée la VM, le réseau, le DNS). Ansible **configure** ce qui tourne dedans (paquets, fichiers, services, utilisateurs). Les deux se recoupent un peu, mais garde cette frontière en tête.

## Le modèle d'Ansible

```text
          Control node (ton poste, un runner CI, AWX)
          ┌─────────────────────────────────────────┐
          │ ansible-core + collections              │
          │ inventaire  ─ playbooks ─ ansible.cfg   │
          └───────────────┬─────────────────────────┘
                          │ SSH (port 22), en parallèle
        ┌─────────────────┼──────────────────┐
        ▼                 ▼                  ▼
   web1 (Python)     web2 (Python)      db1 (Python)
   managed node      managed node       managed node
```

Les briques, une par une :

- **Control node** : la machine où Ansible est installé et d'où tu lances les commandes. Linux ou macOS ; sous Windows, WSL2.
- **Managed nodes** : les machines gérées. Elles n'ont besoin que d'un serveur SSH et de Python. **Aucun agent**, aucun démon Ansible.
- **Inventaire** : la liste des managed nodes, rangés en groupes (`web`, `db`, `prod`). Fichier statique ou plugin dynamique qui interroge un cloud.
- **Module** : une unité de travail qui sait atteindre un état. `ansible.builtin.package` installe un paquet, `ansible.builtin.copy` dépose un fichier, `ansible.builtin.service` gère un service. Il en existe des milliers, rangés en **collections**.
- **Tâche** : un appel à un module avec ses paramètres.
- **Playbook** : un fichier YAML qui enchaîne des tâches sur des groupes d'hôtes.
- **Rôle** : un paquet réutilisable de tâches, templates, variables et handlers.

## Ce qui se passe vraiment quand une tâche s'exécute

Prenons cette tâche :

```yaml
- name: Installer nginx
  ansible.builtin.package:
    name: nginx
    state: present
```

Pour chaque hôte, en parallèle (5 hôtes à la fois par défaut, réglable avec `forks`) :

1. Ansible ouvre une connexion SSH (réutilisée grâce à `ControlPersist`).
2. Il emballe le code du module et ses arguments dans un petit programme Python autonome (*AnsiballZ*).
3. Il le copie dans un répertoire temporaire de l'hôte (`~/.ansible/tmp/...`), ou l'envoie directement sur l'entrée standard si le *pipelining* est activé.
4. Il l'exécute avec l'interpréteur Python distant, en `root` via `sudo` si tu as demandé `become`.
5. Le module compare l'état réel à l'état demandé, agit si besoin et renvoie un JSON : `changed`, `failed`, et des données.
6. Le fichier temporaire est supprimé. Rien ne reste sur la machine.

Tu peux le voir toi-même avec `-vvv`, qui affiche les commandes SSH exécutées :

```bash
ansible web1 -m ansible.builtin.ping -vvv
```

> [!TIP]
> Le module `ansible.builtin.raw` est l'exception : il envoie une commande brute par SSH, sans Python. On l'utilise pour amorcer une machine minimale, par exemple `ansible all -m ansible.builtin.raw -a "apt-get install -y python3" -b`.

## L'idempotence, au cœur de tout

Une opération est **idempotente** si l'appliquer une ou dix fois produit le même résultat. C'est la propriété qui rend Ansible sûr à relancer. Chaque module rapporte un statut :

| Statut | Signification |
|---|---|
| `ok` | L'état était déjà bon, rien n'a été touché |
| `changed` | Ansible a modifié quelque chose pour atteindre l'état voulu |
| `failed` | La tâche a échoué, l'hôte sort du jeu pour la suite du play |
| `skipped` | La tâche a été ignorée (condition `when` fausse) |
| `unreachable` | Impossible de se connecter à l'hôte |

Le récapitulatif final (`PLAY RECAP`) donne ces compteurs par hôte. **Le test d'idempotence de base : relancer le playbook et obtenir `changed=0`.** Si ce n'est pas le cas, une tâche ment sur son état ou n'est pas écrite de façon déclarative.

> [!WARNING]
> Les modules `ansible.builtin.command` et `ansible.builtin.shell` ne savent pas ce que fait ta commande. Ils renvoient `changed` à chaque fois. C'est à toi de les rendre idempotents (`creates:`, `removes:`, `changed_when:`), ou mieux, d'utiliser un vrai module.

## Push sans agent : forces et limites

**Forces** :

- Rien à installer ni à mettre à jour sur les cibles, aucun port supplémentaire à ouvrir, l'authentification réutilise SSH et `sudo`.
- Courbe d'apprentissage douce : du YAML lisible, des modules aux noms explicites.
- Polyvalent : serveurs Linux, Windows (WinRM ou SSH), équipements réseau (`network_cli`), API cloud, Kubernetes.

**Limites** :

- Pas de convergence continue : si personne ne relance le playbook, la dérive revient. On compense avec un lancement planifié (cron, CI, AWX) ou en mode *pull* (`ansible-pull`).
- Plus lent qu'un agent sur des milliers de nœuds, car chaque tâche passe par SSH. Le réglage des `forks`, le pipelining et le cache de facts aident beaucoup (voir le module sur Ansible à l'échelle).
- L'ordre compte : un playbook s'exécute de haut en bas, ce n'est pas un graphe de dépendances comme Puppet.

## Ansible face à Puppet, Chef et Salt

| Outil | Modèle | Agent | Langage | Point fort |
|---|---|---|---|---|
| Ansible | Push (et pull possible) | Non, SSH | YAML + Jinja2 | Simplicité, polyvalence, adoption massive |
| Puppet | Pull périodique | Oui | DSL déclaratif propre | Convergence continue, gros parcs historiques |
| Chef | Pull périodique | Oui | Ruby | Flexibilité de code pour les profils développeurs |
| Salt | Push via bus d'événements (ZeroMQ) | Oui (minion), mode SSH possible | YAML + Jinja2 | Rapidité d'exécution, réactivité événementielle |

Sur le marché français et suisse, Ansible domine très largement les offres DevOps, et c'est l'outil évalué par la certification Red Hat RHCE. Puppet reste présent dans les grandes infrastructures historiques. Connaître le modèle pull/agent te permettra de t'y adapter vite.

## Installer Ansible

Deux paquets PyPI existent :

- `ansible-core` : le moteur, les commandes et la collection `ansible.builtin`.
- `ansible` : `ansible-core` plus une sélection de collections communautaires (`community.general`, `ansible.posix`, `community.docker`…).

La méthode propre est **pipx**, qui isole chaque outil dans son propre environnement virtuel :

```bash
pipx install --include-deps ansible
ansible --version
ansible-galaxy collection list | head
```

Le lab suivant te fait installer tout cela et monter trois machines gérées.

## À retenir

- La gestion de configuration décrit un état voulu et fait converger les machines, ce qui supprime la dérive.
- Ansible est sans agent : un control node pousse des modules Python par SSH vers des managed nodes.
- Inventaire, modules, tâches, playbooks et rôles sont les cinq briques à maîtriser.
- Idempotence : relancer un playbook doit donner `changed=0`. `command` et `shell` brisent cette garantie si tu ne la reconstruis pas.
- Push sans agent = simple à démarrer, mais il faut relancer régulièrement pour corriger la dérive.
