---
title: "Lab — Dossier d'équipe avec SGID, ACL et sudo restreint"
description: "Construire un dossier d'équipe réaliste : utilisateurs et groupes, héritage par SGID, sticky bit, ACL par défaut pour un auditeur en lecture seule et sudo minimal, le tout vérifié par des tests."
track: linux
order: 6
kind: lab
level: intermediaire
duration: 75
objectives:
  - "Créer des utilisateurs et groupes pour une équipe et un auditeur"
  - "Configurer un dossier partagé où chaque fichier appartient au groupe de l'équipe"
  - "Donner un accès lecture seule hérité à un groupe tiers grâce aux ACL par défaut"
  - "Déléguer une seule action d'administration avec une règle sudoers validée"
  - "Prouver la configuration par une série de tests positifs et négatifs"
prerequisites:
  - linux/05-permissions
environment:
  name: "VM Ubuntu du homelab (lab1) ou Killercoda Ubuntu"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Gratuit. Il faut un compte avec sudo. Prends un snapshot avant de commencer si tu es sur Multipass."
tasks:
  - title: "Créer les groupes projet et audit, et les utilisateurs alice, bob et carol"
  - title: "Créer /srv/projet avec propriétaire root:projet, SGID et sticky bit"
  - title: "Poser les ACL d'accès et par défaut pour le groupe audit en lecture seule"
  - title: "Tester l'héritage de groupe et les droits de chaque utilisateur"
  - title: "Écrire une règle sudoers qui autorise seulement le redémarrage de cron"
  - title: "Donner à carol la lecture des journaux sans sudo"
  - title: "Faire passer le script de vérification complet"
quiz:
  - q: "Pourquoi les fichiers créés par alice dans /srv/projet appartiennent-ils au groupe projet et non au groupe alice ?"
    options: ["Grâce au sticky bit", "Grâce au bit SGID posé sur le répertoire", "Parce qu'alice a changé son umask", "Grâce à l'ACL du groupe audit"]
    answer: 1
    explain: "Le SGID sur un répertoire force le groupe des nouvelles entrées à être celui du répertoire. Les sous-dossiers créés héritent aussi du bit SGID."
  - q: "Quand un répertoire a une ACL par défaut, quel est l'effet de l'umask du créateur sur les nouveaux fichiers ?"
    options: ["Il s'applique normalement", "Il est ignoré : ce sont les entrées de l'ACL par défaut qui déterminent les droits", "Il s'applique deux fois", "Il ne s'applique qu'aux dossiers"]
    answer: 1
    explain: "En présence d'une ACL par défaut, le noyau n'applique pas l'umask ; les droits viennent de l'ACL par défaut combinée au mode demandé par le programme."
  - q: "Pourquoi éviter d'autoriser sudo less /var/log/syslog à un utilisateur ?"
    options: ["less est trop lent", "less permet de lancer un shell avec !sh, donc un shell root", "less ne sait pas lire les logs", "Ce n'est pas un chemin absolu"]
    answer: 1
    explain: "Les pagers, éditeurs et interpréteurs permettent d'exécuter des commandes. Pour lire des logs, mieux vaut un groupe dédié (adm, systemd-journal) sans sudo."
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Préparation LFCS"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/certifications/lfcs/"
    author: "Stéphane Robert"
  - title: "man 1 setfacl"
    url: "https://man7.org/linux/man-pages/man1/setfacl.1.html"
  - title: "GTFOBins (binaires détournables via sudo)"
    url: "https://gtfobins.github.io/"
videos:
  - title: "Dossier partagé Linux, SGID et ACL (recherche)"
    url: "https://www.youtube.com/results?search_query=linux+dossier+partag%C3%A9+sgid+acl"
    lang: fr
  - title: "Linux shared directory setgid ACL (search)"
    url: "https://www.youtube.com/results?search_query=linux+shared+directory+setgid+default+acl"
    lang: en
---

## Contexte

L'équipe projet (alice et bob) doit partager des fichiers dans `/srv/projet`. Les exigences :

1. alice et bob peuvent tous deux créer et **modifier** les fichiers de l'autre ;
2. personne ne peut **supprimer** le fichier d'un collègue ;
3. carol, auditrice, peut **tout lire** dans le dossier, y compris les futurs fichiers, mais **rien modifier** ;
4. les autres utilisateurs n'ont **aucun accès** ;
5. les membres de l'équipe peuvent redémarrer le service `cron`, et **rien d'autre** en root ;
6. carol peut lire les journaux système sans sudo.

C'est un scénario typique d'examen LFCS et de serveur partagé en entreprise.

> [!NOTE]
> Toutes les commandes d'administration se font avec ton compte sudo. Pour agir « en tant que » alice, bob ou carol, on utilise `sudo -u <nom> -i` ou `sudo -u <nom> <commande>`, ce qui évite de leur attribuer des mots de passe.

## Étape 1 — Utilisateurs et groupes

```bash
sudo apt update && sudo apt install -y acl
sudo groupadd projet
sudo groupadd audit
sudo useradd -m -s /bin/bash -G projet alice
sudo useradd -m -s /bin/bash -G projet bob
sudo useradd -m -s /bin/bash -G audit carol
id alice; id bob; id carol
```

Chaque utilisateur a son groupe principal personnel (`alice`, `bob`, `carol`) et un groupe secondaire. C'est précisément pourquoi il faut du SGID : sans lui, un fichier créé par alice appartiendrait au groupe `alice`, et bob ne pourrait pas le modifier.

## Étape 2 — Le dossier partagé

```bash
sudo mkdir -p /srv/projet
sudo chown root:projet /srv/projet
sudo chmod 3770 /srv/projet       # 2 (SGID) + 1 (sticky) = 3, puis rwx rwx ---
ls -ld /srv/projet
```

Attendu : `drwxrws--T`. Le `s` en position groupe est le SGID, le `T` majuscule est le sticky bit sans `x` pour les autres, ce qui est voulu ici puisque les autres n'ont aucun droit.

## Étape 3 — ACL pour l'auditrice et pour l'héritage

```bash
# Accès actuel : audit peut traverser et lire
sudo setfacl -m g:audit:rx /srv/projet

# Héritage pour tout ce qui sera créé dedans
sudo setfacl -d -m u::rwX,g::rwX,g:audit:rX,o::- /srv/projet

getfacl /srv/projet
```

Sortie attendue (extrait) :

```text
# owner: root
# group: projet
# flags: -st
user::rwx
group::rwx
group:audit:r-x
mask::rwx
other::---
default:user::rwx
default:group::rwx
default:group:audit:r-x
default:mask::rwx
default:other::---
```

Pourquoi des entrées par défaut pour `u::` et `g::` aussi ? Parce qu'en présence d'une ACL par défaut, **l'umask est ignoré** : sans `default:group::rwx`, l'équipe pourrait perdre le droit d'écriture selon le créateur.

> [!TIP]
> Le `X` majuscule dans `rX` donne `x` aux répertoires mais pas aux fichiers ordinaires : carol pourra entrer dans les sous-dossiers sans que les fichiers deviennent exécutables.

## Étape 4 — Tester l'héritage et les droits

```bash
sudo -u alice bash -c 'echo "plan v1" > /srv/projet/plan.md; mkdir /srv/projet/specs; touch /srv/projet/specs/api.md'
ls -l /srv/projet /srv/projet/specs
getfacl /srv/projet/plan.md
```

Tu dois voir `plan.md` et `specs/` appartenant à `alice:projet` (et non `alice:alice`), avec un `+` signalant l'ACL héritée. `specs/` a lui aussi le bit `s` : le SGID se propage aux sous-dossiers.

Maintenant, les tests de comportement :

```bash
# bob modifie le fichier d'alice : doit RÉUSSIR
sudo -u bob bash -c 'echo "relu par bob" >> /srv/projet/plan.md' && echo "OK bob écrit"

# bob supprime le fichier d'alice : doit ÉCHOUER (sticky)
sudo -u bob rm -f /srv/projet/plan.md || echo "OK bob ne peut pas supprimer"

# carol lit : doit RÉUSSIR
sudo -u carol cat /srv/projet/plan.md && sudo -u carol cat /srv/projet/specs/api.md && echo "OK carol lit"

# carol écrit : doit ÉCHOUER
sudo -u carol bash -c 'echo pirate >> /srv/projet/plan.md' || echo "OK carol ne peut pas écrire"

# un utilisateur quelconque : doit ÉCHOUER
sudo useradd -m -s /bin/bash intrus
sudo -u intrus ls /srv/projet || echo "OK intrus bloqué"
```

> [!WARNING]
> Le sticky bit ne protège que le **dossier où il est posé**. Le sous-dossier `specs/` n'a pas hérité du sticky (seul le SGID se propage) : bob pourrait y supprimer les fichiers d'alice. Corrige-le avec `sudo chmod +t /srv/projet/specs` si l'exigence 2 doit s'appliquer partout. On automatisera ce genre de règle avec Ansible plus tard.

## Étape 5 — sudo restreint pour l'équipe

```bash
sudo visudo -f /etc/sudoers.d/projet
```

Contenu :

```text
# Équipe projet : redémarrer cron et vérifier son état, rien d'autre
%projet ALL=(root) NOPASSWD: /usr/bin/systemctl restart cron, /usr/bin/systemctl is-active cron
```

```bash
sudo visudo -c
ls -l /etc/sudoers.d/projet          # doit être -r--r----- root root (0440)
sudo -l -U alice
```

Teste en tant qu'alice. `sudo -n` (non interactif) échoue au lieu de demander un mot de passe, ce qui rend le test lisible :

```bash
sudo -u alice sudo -n /usr/bin/systemctl restart cron && echo "OK restart autorisé"
sudo -u alice sudo -n /usr/bin/systemctl is-active cron
sudo -u alice sudo -n /usr/bin/systemctl restart ssh || echo "OK restart ssh refusé"
sudo -u alice sudo -n /usr/bin/cat /etc/shadow || echo "OK lecture shadow refusée"
```

Sur Rocky ou Alma, le service s'appelle `crond` : adapte la règle.

## Étape 6 — Journaux pour carol, sans sudo

Plutôt que d'autoriser `sudo journalctl` (qui ouvre un pager, donc potentiellement un shell root), on utilise les groupes prévus pour la lecture des logs :

```bash
sudo usermod -aG systemd-journal,adm carol
sudo -u carol -i journalctl -n 5 --no-pager      # journal système complet
sudo -u carol -i tail -n 3 /var/log/syslog       # fichier lisible par le groupe adm
```

`systemd-journal` donne la lecture de tout le journal, `adm` celle des fichiers de `/var/log` sur Debian et Ubuntu. Aucun des deux ne permet de modifier quoi que ce soit.

## Vérification

Enregistre ce script dans `~/verif-projet.sh`, puis exécute-le avec `bash ~/verif-projet.sh`. Toutes les lignes doivent afficher `PASS`.

```bash
#!/usr/bin/env bash
ok()   { echo "PASS  $1"; }
ko()   { echo "FAIL  $1"; }
check(){ if eval "$2" >/dev/null 2>&1; then ok "$1"; else ko "$1"; fi; }
deny() { if eval "$2" >/dev/null 2>&1; then ko "$1"; else ok "$1"; fi; }

sudo -u alice bash -c 'echo test > /srv/projet/verif-alice.txt'
check "groupe hérité = projet"     '[ "$(stat -c %G /srv/projet/verif-alice.txt)" = projet ]'
check "SGID et sticky sur le dossier" '[ "$(stat -c %a /srv/projet)" = 3770 ]'
check "bob modifie le fichier d alice" "sudo -u bob bash -c 'echo x >> /srv/projet/verif-alice.txt'"
deny  "bob ne supprime pas le fichier d alice" "sudo -u bob rm -f /srv/projet/verif-alice.txt"
check "carol lit"                  "sudo -u carol cat /srv/projet/verif-alice.txt"
deny  "carol n écrit pas"          "sudo -u carol bash -c 'echo x >> /srv/projet/verif-alice.txt'"
deny  "intrus ne liste pas"        "sudo -u intrus ls /srv/projet"
check "alice redémarre cron"       "sudo -u alice sudo -n /usr/bin/systemctl restart cron"
deny  "alice ne redémarre pas ssh" "sudo -u alice sudo -n /usr/bin/systemctl restart ssh"
check "carol lit le journal"       "sudo -u carol journalctl -n 1 --no-pager"
check "syntaxe sudoers valide"     "sudo visudo -c"
sudo rm -f /srv/projet/verif-alice.txt
```

<details>
<summary>Dépannage : bob ne peut pas modifier le fichier d'alice</summary>

1. `ls -l` sur le fichier : le groupe doit être `projet`. Sinon, le SGID n'était pas posé au moment de la création : `sudo chgrp -R projet /srv/projet` puis `sudo chmod g+s /srv/projet`.
2. `getfacl` sur le fichier : regarde la ligne `mask::`. Si le masque vaut `r--`, l'ACL par défaut du groupe propriétaire manque : relance la commande `setfacl -d` de l'étape 3 et recrée le fichier, ou corrige les fichiers existants avec `sudo setfacl -R -m g::rwX,m::rwX /srv/projet`.
3. `id bob` : bob est-il bien dans `projet` ?

</details>

<details>
<summary>Dépannage : sudo -n renvoie « a password is required »</summary>

1. La commande tapée doit correspondre **exactement** à la règle, chemin absolu compris : `/usr/bin/systemctl` et non `systemctl` si ton `PATH` mène ailleurs. Vérifie avec `command -v systemctl`.
2. `sudo -l -U alice` doit lister la règle. Si non, le nom du fichier contient peut-être un `.` ou un `~`, ou les droits ne sont pas `0440`.
3. Le mot-clé `NOPASSWD:` doit précéder la liste des commandes.

</details>

<details>
<summary>Solution complète en un seul bloc</summary>

```bash
sudo apt install -y acl
sudo groupadd projet; sudo groupadd audit
for u in alice bob; do sudo useradd -m -s /bin/bash -G projet "$u"; done
sudo useradd -m -s /bin/bash -G audit carol
sudo mkdir -p /srv/projet && sudo chown root:projet /srv/projet && sudo chmod 3770 /srv/projet
sudo setfacl -m g:audit:rx /srv/projet
sudo setfacl -d -m u::rwX,g::rwX,g:audit:rX,o::- /srv/projet
echo '%projet ALL=(root) NOPASSWD: /usr/bin/systemctl restart cron, /usr/bin/systemctl is-active cron' \
  | sudo tee /etc/sudoers.d/projet >/dev/null
sudo chmod 0440 /etc/sudoers.d/projet && sudo visudo -c
sudo usermod -aG systemd-journal,adm carol
```

</details>

Nettoyage :

```bash
sudo rm -rf /srv/projet /etc/sudoers.d/projet
for u in alice bob carol intrus; do sudo userdel -r "$u"; done
sudo groupdel projet; sudo groupdel audit
```

## Pour aller plus loin

- Pose le sticky bit sur tous les sous-dossiers existants avec `find /srv/projet -type d -exec chmod +t {} +`.
- Ajoute un quota disque par groupe (`quota`, `setquota`) pour que le dossier partagé ne remplisse pas `/srv`.
- Rends le script de vérification idempotent et versionne-le dans `devops-journey/labs/linux-06-permissions/`.
- Lis sur GTFOBins les fiches de `less`, `vim`, `find` et `tar` pour comprendre pourquoi on ne les autorise jamais en sudo.
