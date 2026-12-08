---
title: "Utilisateurs, groupes, sudo et su"
description: "Comprendre comment Linux identifie les utilisateurs via passwd, shadow et group, gérer comptes humains et comptes de service, et déléguer les droits root proprement avec sudo et sudoers."
track: linux
order: 4
kind: lesson
level: fondamental
duration: 40
objectives:
  - "Lire les champs de /etc/passwd, /etc/shadow et /etc/group"
  - "Créer, modifier, verrouiller et supprimer des comptes et des groupes"
  - "Créer un compte de service sans shell ni mot de passe"
  - "Écrire une règle sudoers restreinte et la valider avec visudo"
  - "Expliquer la différence entre su, su - et sudo -i"
prerequisites:
  - linux/03-arborescence-fhs
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Préparation LFCS"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/certifications/lfcs/"
    author: "Stéphane Robert"
  - title: "man 5 sudoers"
    url: "https://man7.org/linux/man-pages/man5/sudoers.5.html"
  - title: "man 5 shadow"
    url: "https://man7.org/linux/man-pages/man5/shadow.5.html"
videos:
  - title: "Gestion des utilisateurs et sudo sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+linux+utilisateurs+groupes+sudo"
    channel: "Xavki"
    lang: fr
  - title: "Linux users, groups and sudoers (search)"
    url: "https://www.youtube.com/results?search_query=linux+users+groups+sudoers+tutorial"
    lang: en
quiz:
  - q: "Que fait usermod -G docker alice si alice était déjà dans les groupes sudo et dev ?"
    options: ["Elle est ajoutée à docker en plus de sudo et dev", "Elle est retirée de sudo et dev et ne garde que docker comme groupe secondaire", "La commande échoue", "Elle change de groupe principal"]
    answer: 1
    explain: "Sans -a (append), -G remplace la liste complète des groupes secondaires. La forme correcte est usermod -aG docker alice. Erreur classique qui retire des droits sudo."
  - q: "Quel est l'intérêt de visudo par rapport à un éditeur normal ?"
    options: ["Il colore la syntaxe", "Il verrouille le fichier et vérifie la syntaxe avant d'enregistrer, ce qui évite de perdre l'accès sudo", "Il redémarre sudo", "Il chiffre le fichier"]
    answer: 1
    explain: "Une erreur de syntaxe dans sudoers peut rendre sudo inutilisable. visudo refuse d'enregistrer un fichier invalide. Pour un fichier de sudoers.d : visudo -f /etc/sudoers.d/xxx, ou visudo -c pour vérifier."
  - q: "Alice vient d'être ajoutée au groupe docker, mais docker ps lui renvoie toujours « permission denied ». Pourquoi ?"
    options: ["Il faut redémarrer le serveur", "Les groupes d'un processus sont fixés à la connexion : elle doit se reconnecter (ou utiliser newgrp)", "Le groupe docker n'existe pas", "Il faut aussi l'ajouter dans /etc/shadow"]
    answer: 1
    explain: "Le shell déjà ouvert garde la liste de groupes du moment de la connexion. id dans ce shell ne montre pas encore docker. Une nouvelle session corrige."
  - q: "Quel shell donner à un compte de service qui exécute seulement un démon ?"
    options: ["/bin/bash", "/usr/sbin/nologin", "/bin/sh", "Aucun, le champ peut être vide"]
    answer: 1
    explain: "nologin refuse toute session interactive. Le démon tourne quand même sous ce compte car il est lancé par systemd, pas par une connexion."
---

## Le problème de départ

Sur un serveur partagé par une équipe, qui a le droit de faire quoi ? Qui a redémarré nginx hier soir ? Pourquoi l'application tourne-t-elle en root ? Linux répond à ces questions avec un modèle simple : **chaque processus et chaque fichier appartiennent à un utilisateur et à un groupe**, identifiés par des numéros. Bien gérer les comptes est la base de la sécurité et de la traçabilité.

## Le modèle : des numéros, pas des noms

Le noyau ne connaît que des **UID** (*user ID*) et des **GID** (*group ID*). Les noms sont une traduction faite par les bibliothèques système à partir de fichiers texte.

```bash
id                       # uid=1000(alice) gid=1000(alice) groups=1000(alice),27(sudo)
id root
getent passwd alice      # interroge la base utilisateurs (fichiers, LDAP, SSSD...)
```

| Plage d'UID | Usage |
|---|---|
| 0 | `root`, tous les droits |
| 1 à 999 | Comptes système et de service (`www-data`, `postgres`, `sshd`) |
| 1000 et plus | Comptes humains |

Les bornes exactes sont dans `/etc/login.defs` (`UID_MIN`, `SYS_UID_MAX`).

> [!NOTE]
> `getent` est préférable à `cat /etc/passwd` : en entreprise, les comptes viennent souvent d'un annuaire (LDAP, Active Directory via SSSD) et n'apparaissent pas dans les fichiers locaux.

## Les trois fichiers

### /etc/passwd : l'identité (lisible par tous)

```text
alice:x:1000:1000:Alice Martin,,,:/home/alice:/bin/bash
  │   │  │    │        │              │           │
 nom  │ UID  GID     GECOS          home        shell
      └─ "x" : le mot de passe est dans /etc/shadow
```

### /etc/shadow : les secrets (root seulement)

```text
alice:$y$j9T$...:20065:0:99999:7:::
  │      │        │    │   │   │
 nom   hash    dernier min max avertissement (jours)
              changement (jours depuis 1970)
```

Le préfixe du hash indique l'algorithme : `$y$` pour yescrypt (défaut sur les Debian et Ubuntu récentes), `$6$` pour SHA-512 (courant côté RHEL). Un `!` ou `*` en tête signifie « mot de passe verrouillé ou absent » : connexion par mot de passe impossible, mais une clé SSH peut encore fonctionner.

```bash
sudo chage -l alice      # politique d'expiration lisible
ls -l /etc/passwd /etc/shadow
```

### /etc/group : les groupes

```text
sudo:x:27:alice,bob
dev:x:1001:alice
```

Chaque utilisateur a **un groupe principal** (le GID de `/etc/passwd`, utilisé pour les fichiers qu'il crée) et des **groupes secondaires** (listés dans `/etc/group`).

> [!CAUTION]
> Ne modifie jamais ces fichiers à la main avec un éditeur ordinaire : une ligne mal formée peut empêcher toute connexion. Utilise les commandes ci-dessous, ou `vipw` et `vigr` qui verrouillent le fichier.

## Gérer les comptes

### Créer

```bash
# Compte humain : home créé (-m), shell bash, commentaire, groupes secondaires
sudo useradd -m -s /bin/bash -c "Alice Martin" -G sudo,dev alice
sudo passwd alice

# Compte de service : UID système, pas de home de connexion, pas de shell
sudo useradd --system --no-create-home --shell /usr/sbin/nologin relay
getent passwd relay
```

Sur Debian et Ubuntu, `adduser` est un script interactif plus convivial qui appelle `useradd`. Dans les scripts et avec Ansible, on utilise `useradd` (ou le module `user`), qui est identique partout.

Le contenu de `/etc/skel` est copié dans chaque nouveau home : c'est là qu'on place un `.bashrc` standard.

### Modifier

```bash
sudo usermod -aG docker alice        # AJOUTER un groupe secondaire (-a indispensable)
sudo usermod -s /bin/zsh alice       # changer de shell
sudo usermod -L alice                # verrouiller le mot de passe
sudo usermod -U alice                # déverrouiller
sudo usermod -e 2026-12-31 alice     # expiration du compte (prestataire, stagiaire)
sudo chage -M 90 alice               # mot de passe valable 90 jours
sudo gpasswd -d alice dev            # retirer alice du groupe dev
```

> [!WARNING]
> `usermod -G groupe` **sans `-a`** remplace tous les groupes secondaires. C'est l'erreur qui retire le groupe `sudo` à un administrateur et le bloque hors de la machine. Tape toujours `-aG`.

Après un ajout de groupe, l'utilisateur doit **ouvrir une nouvelle session** : les groupes d'un processus sont figés à la connexion.

### Groupes et suppression

```bash
sudo groupadd projet-x
sudo gpasswd -a bob projet-x
getent group projet-x
sudo userdel -r stagiaire            # -r supprime aussi le home et le spool mail
sudo find / -xdev -nouser 2>/dev/null   # fichiers orphelins après suppression
```

Avant de supprimer un compte en production, préfère **verrouiller** (`usermod -L` et expiration) : tu gardes la traçabilité et tu évites de laisser des fichiers appartenant à un UID qui pourrait être réattribué.

## Devenir root : su et sudo

Travailler en root en permanence est dangereux et efface la traçabilité. Deux mécanismes permettent d'élever ses droits ponctuellement.

### su : changer d'utilisateur

```bash
su - bob          # demande le mot de passe DE BOB, ouvre un shell de connexion complet
su bob            # sans "-" : garde ton environnement (PATH, dossier courant)
su -              # devient root, demande le mot de passe DE ROOT
```

Le `-` compte : sans lui, tu gardes tes variables d'environnement, ce qui donne des comportements surprenants. Sur Ubuntu, le compte root n'a pas de mot de passe par défaut, donc `su -` ne fonctionne pas : on passe par `sudo`.

### sudo : déléguer finement

`sudo` exécute une commande en tant qu'un autre utilisateur (root par défaut) après avoir demandé **ton propre** mot de passe, selon des règles définies dans `/etc/sudoers`. Chaque utilisation est **journalisée**.

```bash
sudo -l                       # ce que j'ai le droit de faire
sudo systemctl restart nginx  # une commande en root
sudo -u postgres psql         # une commande en tant que postgres
sudo -i                       # shell root de connexion (équivalent de su - mais avec ton mot de passe)
sudo journalctl _COMM=sudo -n 20    # qui a fait quoi avec sudo
```

Sur Debian et Ubuntu, les membres du groupe `sudo` ont tous les droits ; sur RHEL et Rocky, c'est le groupe `wheel`.

### Écrire une règle sudoers

N'édite pas `/etc/sudoers` directement : ajoute un fichier dans `/etc/sudoers.d/`, toujours avec `visudo`.

```bash
sudo visudo -f /etc/sudoers.d/deploy
```

Format d'une règle : `qui  où=(en_tant_que)  commandes`.

```text
# Le groupe deploy peut redémarrer et consulter relay, rien d'autre, sans mot de passe
%deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart relay, /usr/bin/systemctl status relay

# bob peut lire les logs système
bob ALL=(root) /usr/bin/journalctl
```

```bash
sudo visudo -c                       # vérifie la syntaxe de tous les fichiers
sudo -l -U bob                       # ce que bob a le droit de faire
```

Règles de prudence :

- **Chemins absolus** obligatoires pour les commandes.
- N'autorise jamais un éditeur (`vim`, `less`), un interpréteur (`python`, `bash`), `find` ou `tar` en root : ils permettent d'ouvrir un shell root (voir GTFOBins). Pour éditer un fichier, utilise `sudoedit`.
- Les noms de fichiers dans `sudoers.d` ne doivent contenir ni `.` ni `~`, sinon ils sont ignorés.
- Le fichier doit avoir les droits `0440`.

> [!TIP]
> Garde toujours **une deuxième session root ouverte** quand tu modifies sudoers ou la configuration SSH. Si tu te verrouilles dehors, tu peux réparer depuis cette session.

## À retenir

- Le noyau ne connaît que des UID et GID ; `passwd`, `shadow` et `group` font la traduction.
- `useradd --system --shell /usr/sbin/nologin` pour les comptes de service, jamais de service en root sans raison.
- `usermod -aG` : sans `-a`, tu effaces les groupes existants ; un changement de groupe demande une nouvelle session.
- `sudo` délègue finement et journalise ; règles dans `/etc/sudoers.d/` via `visudo`, chemins absolus, pas d'éditeur ni d'interpréteur.
- `su -` et `sudo -i` donnent un shell de connexion complet ; préfère `sudo commande` ponctuel.
