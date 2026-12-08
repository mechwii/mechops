---
title: "Stockage : disques, partitions GPT, systèmes de fichiers, montage et fstab"
description: "Ajouter et exploiter un disque sur un serveur Linux : identifier les périphériques, partitionner en GPT, choisir entre ext4 et XFS, monter, rendre le montage permanent par UUID et surveiller l'espace."
track: linux
order: 11
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Identifier disques, partitions et systèmes de fichiers avec lsblk, blkid et findmnt"
  - "Créer une table GPT et une partition avec parted ou fdisk"
  - "Formater en ext4 ou XFS en connaissant leurs différences opérationnelles"
  - "Écrire une ligne fstab par UUID et la tester sans redémarrer"
  - "Analyser l'occupation disque avec df, du et ncdu"
prerequisites:
  - linux/03-arborescence-fhs
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Préparation LFCS"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/certifications/lfcs/"
    author: "Stéphane Robert"
  - title: "man 5 fstab"
    url: "https://man7.org/linux/man-pages/man5/fstab.5.html"
  - title: "Arch Wiki — Partitioning (référence très complète)"
    url: "https://wiki.archlinux.org/title/Partitioning"
videos:
  - title: "Partitionner et monter un disque sous Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=linux+partitionner+monter+disque+fstab"
    lang: fr
  - title: "Linux disks partitions mount fstab tutorial (search)"
    url: "https://www.youtube.com/results?search_query=linux+lsblk+fdisk+mkfs+mount+fstab+tutorial"
    lang: en
quiz:
  - q: "Pourquoi référencer un système de fichiers par UUID dans /etc/fstab plutôt que par /dev/sdb1 ?"
    options: ["C'est plus court", "Le nom /dev/sdX dépend de l'ordre de détection des disques et peut changer au redémarrage ; l'UUID est attaché au système de fichiers", "Les UUID sont plus rapides à monter", "fstab n'accepte pas /dev/sdb1"]
    answer: 1
    explain: "Ajoute un disque ou change de contrôleur, et sdb peut devenir sdc. Un montage par UUID (ou LABEL) reste stable."
  - q: "Quelle option de fstab évite qu'un serveur reste bloqué en mode urgence au boot si un disque de données est absent ?"
    options: ["defaults", "nofail", "noatime", "ro"]
    answer: 1
    explain: "Avec nofail, l'absence du périphérique n'empêche pas le démarrage. Indispensable pour les disques amovibles, réseau ou de données non critiques."
  - q: "Quelle différence opérationnelle majeure entre ext4 et XFS ?"
    options: ["XFS ne supporte pas les gros fichiers", "XFS ne peut pas être réduit, seulement agrandi ; ext4 peut être réduit hors ligne", "ext4 n'a pas de journal", "XFS ne fonctionne que sur RHEL"]
    answer: 1
    explain: "Les deux s'agrandissent à chaud. Seul ext4 peut être réduit (démonté). XFS est le défaut de RHEL, ext4 celui de Debian et Ubuntu."
  - q: "Après avoir modifié /etc/fstab, quelle commande teste la configuration sans redémarrer ?"
    options: ["mount -a (après un systemctl daemon-reload), puis findmnt --verify", "fsck -A", "update-grub", "lsblk -f"]
    answer: 0
    explain: "mount -a monte tout ce qui est déclaré et pas encore monté ; une erreur s'affiche immédiatement au lieu de bloquer le prochain boot. findmnt --verify contrôle la syntaxe."
---

## Le problème de départ

On t'ajoute un disque de 50 Go sur une VM pour héberger les données de PostgreSQL. Il faut le trouver, le partitionner, le formater, le monter au bon endroit, et s'assurer qu'il sera **remonté après chaque redémarrage**. Une erreur dans `/etc/fstab`, et le serveur ne redémarre plus : il reste bloqué en mode urgence, et sur un cloud sans console, c'est une vraie panne.

## Le modèle en couches

```text
 Fichiers et dossiers           /var/lib/postgresql/...
        ▲
 Point de montage               /var/lib/postgresql   (mount)
        ▲
 Système de fichiers            ext4 ou xfs           (mkfs)
        ▲
 Partition (ou volume LVM)      /dev/vdb1             (parted, fdisk)
        ▲
 Périphérique bloc              /dev/vdb              (disque physique ou virtuel)
```

Chaque couche a ses outils. LVM, que tu verras ensuite, s'insère entre la partition et le système de fichiers.

## Identifier les disques

Les noms dépendent du pilote : `/dev/sda` (SATA, SCSI, beaucoup de clouds), `/dev/vda` (virtio, KVM et Multipass), `/dev/nvme0n1` (NVMe, avec des partitions `nvme0n1p1`), `/dev/xvda` (anciennes instances Xen).

```bash
lsblk                         # arbre des périphériques et de leurs montages
lsblk -f                      # + type de système de fichiers, label, UUID
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINTS,MODEL
sudo blkid                    # UUID et types
findmnt                       # arbre de tout ce qui est monté
findmnt /var                  # quel système de fichiers porte /var ?
ls -l /dev/disk/by-id/ /dev/disk/by-uuid/   # noms stables
```

Sortie typique avec un disque neuf `vdb` :

```text
NAME    MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS
vda     252:0    0   10G  0 disk
├─vda1  252:1    0    9G  0 part /
├─vda15 252:15   0  106M  0 part /boot/efi
vdb     252:16   0   50G  0 disk
```

> [!CAUTION]
> Avant toute commande de partitionnement ou de formatage, vérifie **trois fois** le nom du disque avec `lsblk`. `mkfs` sur le mauvais périphérique efface les données sans confirmation. Un disque vierge n'a ni partition ni `MOUNTPOINTS`.

## Partitionner en GPT

**GPT** (*GUID Partition Table*) est le standard actuel : jusqu'à 128 partitions, des disques de plus de 2 To, et une copie de secours de la table en fin de disque. L'ancien **MBR** (*msdos*) est limité à 2 To et 4 partitions primaires : ne l'utilise que pour du matériel ancien.

### Avec parted (scriptable)

```bash
sudo parted /dev/vdb --script mklabel gpt
sudo parted /dev/vdb --script mkpart data ext4 1MiB 100%
sudo parted /dev/vdb --script print
lsblk /dev/vdb
```

Commencer à `1MiB` aligne la partition sur les blocs physiques, ce qui évite des pertes de performance.

### Avec fdisk (interactif)

```bash
sudo fdisk /dev/vdb
# g  -> nouvelle table GPT
# n  -> nouvelle partition (accepte les valeurs par défaut pour tout le disque)
# p  -> afficher
# w  -> écrire et quitter (rien n'est écrit avant)
```

Pour une partition destinée à LVM, on change son type avec `t` puis le type « Linux LVM ». Après modification d'un disque en cours d'utilisation, `sudo partprobe` demande au noyau de relire la table.

> [!TIP]
> Pour un disque de données entièrement dédié à un seul système de fichiers ou à LVM, tu peux aussi te passer de partition et formater `/dev/vdb` directement. Cependant, une table de partitions rend le disque lisible et identifiable par tous les outils : c'est le choix le plus sûr par défaut.

## Choisir et créer un système de fichiers

| | ext4 | XFS |
|---|---|---|
| Défaut de | Debian, Ubuntu | RHEL, Rocky, Alma |
| Agrandir | Oui, à chaud | Oui, à chaud |
| Réduire | Oui, **démonté** | **Impossible** |
| Inodes | Nombre fixé à la création | Allocation dynamique |
| Points forts | Polyvalent, outils matures, réparation simple | Très gros volumes, écritures parallèles, gros fichiers |
| Outils | `mkfs.ext4`, `resize2fs`, `e2fsck`, `tune2fs` | `mkfs.xfs`, `xfs_growfs`, `xfs_repair`, `xfs_admin` |

```bash
sudo mkfs.ext4 -L pgdata /dev/vdb1
# ou
sudo mkfs.xfs -L pgdata /dev/vdb1

sudo blkid /dev/vdb1
sudo tune2fs -l /dev/vdb1 | grep -Ei 'inode count|reserved block'   # ext4 uniquement
```

Sur ext4, **5 % des blocs sont réservés à root** par défaut, pour que le système reste utilisable quand un utilisateur remplit le disque. Sur un gros disque de données, on peut réduire cette réserve : `sudo tune2fs -m 1 /dev/vdb1`.

Il existe aussi **Btrfs** (snapshots et compression intégrés, défaut de Fedora et openSUSE) et **ZFS** (très utilisé en stockage, hors du noyau principal). Pour un serveur classique, ext4 ou XFS restent le choix standard.

## Monter

```bash
sudo mkdir -p /srv/data
sudo mount /dev/vdb1 /srv/data
findmnt /srv/data
df -h /srv/data
sudo umount /srv/data
```

Si `umount` répond « target is busy », un processus utilise le montage (souvent ton propre shell, positionné dedans) :

```bash
sudo lsof +f -- /srv/data        # ou : sudo fuser -vm /srv/data
```

Options de montage courantes : `noatime` (ne met pas à jour la date d'accès, gain d'IO), `ro` (lecture seule), `noexec`, `nosuid`, `nodev` (durcissement, par exemple pour `/tmp` ou un dossier d'upload).

## Rendre le montage permanent : /etc/fstab

Chaque ligne a six champs :

```text
# <périphérique>                          <point>    <type> <options>          <dump> <fsck>
UUID=3f2b6c1e-8d0a-4f5e-9b1c-2a7d9e0f4c11  /srv/data  ext4   defaults,noatime   0      2
```

- **périphérique** : toujours `UUID=` ou `LABEL=`, jamais `/dev/sdb1` ;
- **options** : `defaults` équivaut à `rw,suid,dev,exec,auto,nouser,async` ;
- **dump** : obsolète, mets `0` ;
- **fsck** : ordre de vérification au boot, `1` pour la racine, `2` pour les autres, `0` pour ne jamais vérifier (XFS : `0`, car il se vérifie lui-même).

### La procédure sûre

```bash
UUID=$(sudo blkid -s UUID -o value /dev/vdb1)
echo "UUID=$UUID  /srv/data  ext4  defaults,noatime,nofail  0  2" | sudo tee -a /etc/fstab
sudo findmnt --verify            # vérifie la syntaxe et l'existence des périphériques
sudo systemctl daemon-reload     # systemd génère des units .mount à partir de fstab
sudo mount -a                    # monte tout ce qui ne l'est pas encore : une erreur ici = corrige avant de redémarrer
findmnt /srv/data
```

> [!WARNING]
> Ne redémarre **jamais** un serveur après avoir modifié `/etc/fstab` sans avoir fait passer `mount -a`. Une ligne fausse (UUID erroné, type inexistant) fait échouer le boot et peut le laisser en **mode urgence**. L'option `nofail` sur les disques de données limite les dégâts : le serveur démarre même si le disque manque.

Sous systemd, chaque ligne de fstab devient une unit, par exemple `srv-data.mount` :

```bash
systemctl status srv-data.mount
systemctl list-units --type=mount
```

Tu peux faire dépendre un service de son montage avec `RequiresMountsFor=/srv/data` dans sa section `[Unit]`, pour qu'une base de données ne démarre jamais sur un dossier vide parce que le disque n'était pas monté.

## Swap

```bash
swapon --show
free -h
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Un peu de swap évite des OOM brutaux sur de petites VMs. Sur des nœuds Kubernetes, le swap est historiquement désactivé (le support existe désormais mais reste à configurer explicitement).

## Surveiller l'espace

```bash
df -hT                                  # espace par système de fichiers, avec le type
df -i                                   # inodes
sudo du -xh --max-depth=1 / | sort -h   # quels dossiers pèsent (-x : reste sur le même FS)
sudo du -sh /var/log/* | sort -h | tail
sudo ncdu -x /var                       # exploration interactive (paquet ncdu)
sudo find / -xdev -type f -size +500M -exec ls -lh {} + 2>/dev/null
```

Si `df` et `du` ne sont pas d'accord (df dit plein, du ne trouve rien), deux suspects : un **fichier supprimé encore ouvert** (`sudo lsof +L1`) ou des fichiers **cachés sous un point de montage** (écrits dans `/srv/data` avant que le disque y soit monté).

## Disques cloud : agrandir à chaud

Sur une VM cloud, on agrandit souvent un disque existant plutôt que d'en ajouter un :

```bash
sudo growpart /dev/vda 1          # étend la partition 1 jusqu'à la fin du disque (paquet cloud-guest-utils)
sudo resize2fs /dev/vda1          # ext4 : étend le système de fichiers
sudo xfs_growfs /                 # XFS : prend le POINT DE MONTAGE en argument
df -h /
```

## À retenir

- Couches : disque, partition (GPT), système de fichiers, point de montage ; vérifie toujours avec `lsblk` avant d'agir.
- ext4 se réduit (démonté) et pas XFS ; les deux s'agrandissent à chaud.
- fstab : `UUID=`, `nofail` pour les données, puis `findmnt --verify`, `daemon-reload` et `mount -a` avant tout reboot.
- `df -h`, `df -i`, `du -xh`, `lsof +L1` : la boîte à outils du « disque plein ».
- `RequiresMountsFor=` empêche un service de démarrer sans son disque.
