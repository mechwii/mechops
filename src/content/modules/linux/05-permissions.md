---
title: "Permissions : rwx, octal, umask, bits spéciaux, ACL et attributs"
description: "Maîtriser le modèle de droits Linux de bout en bout : rwx sur fichiers et dossiers, notation octale, chmod, chown, umask, SUID, SGID, sticky bit, ACL POSIX et attributs immuables."
track: linux
order: 5
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Interpréter rwx différemment pour un fichier et pour un répertoire"
  - "Convertir des droits entre notation symbolique et octale et les appliquer avec chmod et chown"
  - "Prédire les droits d'un nouveau fichier à partir de l'umask"
  - "Utiliser SUID, SGID et sticky bit à bon escient"
  - "Poser et lire des ACL POSIX, y compris par défaut, et comprendre le masque"
prerequisites:
  - linux/04-utilisateurs-groupes
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Linux : notions de base"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/fondamentaux/decouvrir-linux/notions/"
    author: "Stéphane Robert"
  - title: "man 5 acl"
    url: "https://man7.org/linux/man-pages/man5/acl.5.html"
  - title: "man 1 chattr"
    url: "https://man7.org/linux/man-pages/man1/chattr.1.html"
videos:
  - title: "Droits et permissions Linux, chmod, chown (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+linux+droits+chmod+chown"
    channel: "Xavki"
    lang: fr
  - title: "Linux ACL setfacl getfacl explained (search)"
    url: "https://www.youtube.com/results?search_query=linux+acl+setfacl+getfacl+explained"
    lang: en
quiz:
  - q: "Un dossier a les droits drwxr-x--x et appartient à root:root. Que peut faire un autre utilisateur ?"
    options: ["Lister le contenu", "Rien du tout", "Traverser le dossier pour accéder à un fichier dont il connaît le nom, sans pouvoir lister", "Créer des fichiers"]
    answer: 2
    explain: "Sur un répertoire, x permet de le traverser, r de lister les noms. Avec x seul, on peut ouvrir /dossier/fichier connu (si les droits du fichier le permettent) mais pas faire ls."
  - q: "Avec un umask 027, quels droits aura un nouveau fichier créé par un éditeur ?"
    options: ["750", "640", "027", "644"]
    answer: 1
    explain: "Les fichiers partent de 666 (les programmes ne demandent pas x pour un fichier normal), on retire 027 : 640. Un dossier partirait de 777 et donnerait 750."
  - q: "À quoi sert le bit SGID posé sur un répertoire partagé ?"
    options: ["Les fichiers créés dedans s'exécutent avec les droits du groupe", "Les fichiers créés dedans héritent du groupe du répertoire au lieu du groupe principal de leur créateur", "Seul le propriétaire peut supprimer ses fichiers", "Le dossier devient invisible"]
    answer: 1
    explain: "C'est la base des dossiers d'équipe. Le sticky bit, lui, empêche de supprimer les fichiers des autres, comme dans /tmp."
  - q: "Après setfacl -m u:bob:rwx fichier puis chmod 640 fichier, bob n'a plus que r. Pourquoi ?"
    options: ["chmod supprime les ACL", "Sur un fichier avec ACL, les bits de groupe affichés par ls représentent le masque ACL, qui limite les droits effectifs de bob", "bob n'est pas dans le groupe", "Les ACL ne fonctionnent pas en ext4"]
    answer: 1
    explain: "chmod g=r règle le masque à r--. getfacl affiche alors user:bob:rwx #effective:r--. Le masque plafonne toutes les entrées nommées et le groupe propriétaire."
  - q: "Quel est le risque principal d'un binaire SUID root mal écrit ?"
    options: ["Il consomme trop de mémoire", "Il s'exécute avec les droits de root quel que soit l'utilisateur qui le lance, donc une faille permet une élévation de privilèges", "Il ne peut pas être supprimé", "Il bloque les mises à jour"]
    answer: 1
    explain: "C'est pourquoi on audite régulièrement les SUID avec find / -perm -4000 et qu'on n'en ajoute jamais soi-même sans raison très forte."
---

## Le problème de départ

« Permission denied ». C'est probablement le message d'erreur que tu verras le plus souvent sur un serveur. La réponse du débutant est `chmod 777`, qui « marche » et ouvre une faille. La réponse du professionnel est de lire les droits, comprendre **quel processus**, avec **quel utilisateur**, essaie de faire **quelle opération** sur **quel fichier**, puis de donner le minimum nécessaire.

## Le modèle de base : trois classes, trois droits

```text
-rw-r-----  1  alice  dev  2048  ...  rapport.txt
│└┬┘└┬┘└┬┘     └─┬─┘  └┬┘
│ u  g  o    proprio groupe
type
```

Le noyau vérifie les droits **dans l'ordre** et s'arrête à la première classe qui correspond :

1. tu es le **propriétaire** (u) : seuls les droits u s'appliquent ;
2. sinon, tu es dans le **groupe** (g) : seuls les droits g s'appliquent ;
3. sinon, ce sont les droits des **autres** (o).

Conséquence surprenante : avec `----rw-rw-`, le propriétaire n'a **aucun** accès, même si les autres en ont. root, lui, contourne les droits de lecture et d'écriture.

### Le sens de r, w, x dépend du type

| Droit | Sur un fichier | Sur un répertoire |
|---|---|---|
| `r` | Lire le contenu | Lister les noms (`ls`) |
| `w` | Modifier le contenu | Créer, supprimer, renommer des entrées |
| `x` | Exécuter | Traverser (`cd`, accéder à un chemin dessous) |

Deux conséquences essentielles :

- **Supprimer un fichier dépend des droits du répertoire**, pas du fichier. Avec `w` sur le dossier, tu peux supprimer un fichier en lecture seule appartenant à quelqu'un d'autre (sauf sticky bit).
- Pour lire `/srv/app/config.yml`, il faut `x` sur `/`, `/srv` et `/srv/app`, **et** `r` sur le fichier. `namei -l` affiche toute la chaîne :

```bash
namei -l /srv/app/config.yml
```

## Notation octale et chmod

Chaque droit vaut un poids : `r=4`, `w=2`, `x=1`. On additionne par classe.

| Octal | Symbolique | Usage typique |
|---|---|---|
| `600` | `rw-------` | Clé privée SSH, fichier de secrets |
| `640` | `rw-r-----` | Config lisible par le groupe du service |
| `644` | `rw-r--r--` | Fichier public standard |
| `700` | `rwx------` | Dossier privé (`~/.ssh`) |
| `750` | `rwxr-x---` | Dossier d'application lisible par le groupe |
| `755` | `rwxr-xr-x` | Exécutable, dossier public |

```bash
chmod 640 config.yml               # octal : définit tout d'un coup
chmod u+x script.sh                # symbolique : ajoute x au propriétaire
chmod g-w,o= partage/              # retire w au groupe, tout aux autres
chmod -R u=rwX,g=rX,o= projet/     # X majuscule : x seulement sur les dossiers
                                   # (et les fichiers déjà exécutables)
```

Le `X` majuscule est le bon moyen de corriger récursivement une arborescence sans rendre tous les fichiers exécutables.

### chown et chgrp

```bash
sudo chown alice rapport.txt          # change le propriétaire
sudo chown alice:dev rapport.txt      # propriétaire et groupe
sudo chown -R www-data: /srv/site     # "user:" = user et son groupe principal
chgrp dev rapport.txt                 # un utilisateur peut changer vers un de SES groupes
```

Seul root peut donner un fichier à quelqu'un d'autre (sinon on pourrait contourner les quotas).

## umask : les droits par défaut

Quand un programme crée un fichier, il demande en général `666` (fichier) ou `777` (dossier). Le noyau **retire** les bits de l'**umask** du processus.

```bash
umask            # 0002 sur Ubuntu pour un utilisateur, souvent 0022 pour root
umask -S         # forme symbolique : u=rwx,g=rwx,o=rx
```

| umask | Nouveau fichier | Nouveau dossier |
|---|---|---|
| `022` | `644` | `755` |
| `002` | `664` | `775` |
| `027` | `640` | `750` |
| `077` | `600` | `700` |

L'umask se règle par session (`~/.bashrc`), globalement (`/etc/login.defs`, PAM) et **par service** avec la directive `UMask=` de systemd. Un service qui écrit des fichiers sensibles devrait avoir `UMask=0077`.

## Les bits spéciaux

Un quatrième chiffre octal, placé devant : `SUID=4`, `SGID=2`, `sticky=1`.

| Bit | Sur un fichier exécutable | Sur un répertoire | Affichage |
|---|---|---|---|
| **SUID** (4) | S'exécute avec l'UID du **propriétaire** | (ignoré sous Linux) | `rws` dans u |
| **SGID** (2) | S'exécute avec le GID du groupe | Les nouveaux fichiers **héritent du groupe du dossier** | `rws` dans g |
| **Sticky** (1) | (obsolète) | Seul le propriétaire d'un fichier peut le supprimer | `rwt` dans o |

```bash
ls -l /usr/bin/passwd      # -rwsr-xr-x root : passwd doit écrire /etc/shadow
ls -ld /tmp                # drwxrwxrwt : tout le monde écrit, personne ne supprime le fichier d'autrui
sudo chmod 2770 /srv/equipe     # SGID + rwx pour proprio et groupe
sudo chmod +t /srv/depot        # sticky
```

Une majuscule (`S` ou `T`) signifie que le bit spécial est posé **sans** le `x` correspondant : c'est presque toujours une erreur.

> [!WARNING]
> Un binaire **SUID root** s'exécute en root pour n'importe qui. Une seule faille dedans donne root. Audite-les régulièrement et ne pose jamais de SUID sur un script ou un interpréteur :
>
> ```bash
> sudo find / -xdev -perm -4000 -type f 2>/dev/null
> ```

## ACL POSIX : quand u/g/o ne suffit pas

Le modèle u/g/o ne permet qu'**un** groupe par fichier. Si l'équipe `dev` doit écrire et l'équipe `audit` seulement lire, il faut des **ACL** (*Access Control Lists*). Elles sont supportées par ext4 et XFS. Sur Debian/Ubuntu, installe le paquet `acl` si `setfacl` manque.

```bash
setfacl -m g:audit:rx /srv/projet            # ajoute une entrée pour le groupe audit
setfacl -m u:bob:rw /srv/projet/plan.md      # et pour un utilisateur précis
getfacl /srv/projet/plan.md
ls -l /srv/projet/plan.md                    # un "+" après les droits signale une ACL
setfacl -x u:bob /srv/projet/plan.md         # retire l'entrée de bob
setfacl -b /srv/projet/plan.md               # retire toutes les ACL
```

### ACL par défaut : l'héritage

Une ACL posée sur un dossier ne s'applique qu'au dossier. Pour que les **nouveaux** fichiers en héritent, il faut une **ACL par défaut** (`-d`) :

```bash
setfacl -R -m g:audit:rX /srv/projet          # existant
setfacl -R -d -m g:audit:rX /srv/projet       # futur
getfacl /srv/projet
```

### Le masque

Dès qu'il y a des ACL nommées, apparaît une entrée `mask::` qui **plafonne** les droits de toutes les entrées nommées et du groupe propriétaire. Et sur un fichier avec ACL, les bits de groupe affichés par `ls -l` sont ceux du **masque**. Donc un `chmod g=r` réduit le masque et peut couper silencieusement les droits que tu croyais avoir donnés :

```text
user:bob:rw-        #effective:r--
mask::r--
```

> [!TIP]
> Après tout `chmod` sur un fichier qui a des ACL, relis `getfacl`. La mention `#effective` te dit ce qui s'applique réellement.

## Attributs étendus : chattr

Au-delà des droits, ext4 offre des **attributs** que même root doit retirer explicitement avant d'agir :

```bash
sudo chattr +i /etc/resolv.conf     # immuable : ni modification, ni suppression, ni renommage
lsattr /etc/resolv.conf             # ----i---------e------- /etc/resolv.conf
sudo chattr -i /etc/resolv.conf
sudo chattr +a /var/log/audit-app.log   # append-only : on ne peut qu'ajouter
```

Utile pour protéger un fichier critique d'une modification automatique, mais **source de casse-tête** : si root obtient « Operation not permitted », pense à `lsattr`.

## Méthode de diagnostic d'un « Permission denied »

1. **Qui** ? Quel utilisateur exécute le processus : `ps -o user,group,cmd -p <PID>`, ou `User=` du service systemd.
2. **Quoi** ? Quel chemin exact, quelle opération (lecture, écriture, création, exécution).
3. **Chaîne** : `namei -l /chemin/complet` pour voir le `x` manquant sur un parent.
4. **ACL et attributs** : `getfacl`, `lsattr`.
5. **Au-delà des droits** : montage en `noexec` ou `ro` (`findmnt`), SELinux (`ls -Z`, `ausearch -m avc`) ou AppArmor (`dmesg | grep -i apparmor`).
6. Donne le **minimum** : ajouter l'utilisateur au bon groupe vaut mieux qu'ouvrir à `o`.

## À retenir

- Le noyau teste u, puis g, puis o, et s'arrête à la première classe qui correspond.
- Sur un dossier, `x` = traverser, `r` = lister, `w` = créer et supprimer ; supprimer dépend du dossier.
- umask retire des bits à 666/777 ; `UMask=` le règle par service systemd.
- SGID sur dossier = héritage de groupe ; sticky = chacun ne supprime que ses fichiers ; SUID root = à auditer.
- ACL pour plusieurs groupes, `-d` pour l'héritage, et attention au masque après un `chmod`.
