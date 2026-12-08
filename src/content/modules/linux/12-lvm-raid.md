---
title: "LVM et RAID logiciel : volumes souples, snapshots et redondance"
description: "Gérer le stockage comme un administrateur expérimenté : volumes physiques, groupes et volumes logiques LVM, extension à chaud, snapshots, migration de disque, puis RAID logiciel avec mdadm et ses modes de panne."
track: linux
order: 12
kind: lesson
level: avance
duration: 45
objectives:
  - "Expliquer les couches PV, VG, LV et la notion d'extent"
  - "Créer, étendre à chaud et réduire un volume logique avec son système de fichiers"
  - "Utiliser un snapshot LVM pour une sauvegarde cohérente ou un retour arrière"
  - "Choisir un niveau RAID selon la capacité, la performance et la tolérance aux pannes"
  - "Créer, surveiller et réparer une grappe RAID mdadm"
prerequisites:
  - linux/11-stockage
sources:
  - title: "LVM : gestion des volumes logiques"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/stockage/lvm/"
    author: "Stéphane Robert"
  - title: "Préparation LFCS"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/certifications/lfcs/"
    author: "Stéphane Robert"
  - title: "man 8 lvm"
    url: "https://man7.org/linux/man-pages/man8/lvm.8.html"
  - title: "Linux RAID wiki (kernel.org)"
    url: "https://raid.wiki.kernel.org/index.php/Linux_Raid"
videos:
  - title: "LVM sous Linux, PV VG LV (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+lvm+linux"
    channel: "Xavki"
    lang: fr
  - title: "mdadm software RAID tutorial (search)"
    url: "https://www.youtube.com/results?search_query=mdadm+software+raid+linux+tutorial"
    lang: en
quiz:
  - q: "Quelle commande étend un volume logique de 5 Go ET son système de fichiers en une seule opération ?"
    options: ["lvresize -L 5G vg/lv", "lvextend -r -L +5G vg/lv", "vgextend vg +5G", "resize2fs -L +5G"]
    answer: 1
    explain: "-L +5G ajoute 5 Go (sans le +, on fixe la taille totale) et -r appelle l'outil de redimensionnement adapté (resize2fs ou xfs_growfs)."
  - q: "Un snapshot LVM classique de 1 Go est pris sur un volume de 100 Go très actif. Quel est le risque ?"
    options: ["Aucun", "Le snapshot ne stocke que les blocs modifiés depuis sa création ; s'il dépasse 1 Go de changements, il devient invalide", "Le volume d'origine devient lecture seule", "Le snapshot copie immédiatement 100 Go"]
    answer: 1
    explain: "C'est du copy-on-write. Surveille la colonne Data% de lvs et dimensionne selon le volume de modifications attendu pendant la vie du snapshot."
  - q: "Quel niveau RAID offre 50 % de capacité utile et survit à la perte d'un disque par paire miroir, avec de bonnes performances en écriture ?"
    options: ["RAID 0", "RAID 5", "RAID 10", "RAID 6"]
    answer: 2
    explain: "RAID 10 combine miroirs et stripping. RAID 5 et 6 offrent plus de capacité mais des écritures plus coûteuses (calcul de parité) et des reconstructions longues."
  - q: "Pourquoi un RAID 1 ne remplace-t-il pas une sauvegarde ?"
    options: ["Parce qu'il est trop lent", "Parce qu'une suppression, une corruption logicielle ou un rançongiciel sont répliqués instantanément sur tous les disques", "Parce qu'il ne fonctionne qu'avec deux disques", "Il la remplace"]
    answer: 1
    explain: "Le RAID protège contre la panne d'un disque, pas contre les erreurs humaines ou logicielles. Une sauvegarde est une copie séparée, versionnée et idéalement hors site."
---

## Le problème de départ

Le disque de données de 50 Go est plein à 95 %. Avec des partitions classiques, l'agrandir veut souvent dire arrêter le service, recopier les données ailleurs, recréer la partition. Et quand un disque physique meurt, le serveur meurt avec lui. **LVM** répond au premier problème (la souplesse), le **RAID** au second (la redondance).

## LVM : le modèle en trois couches

LVM (*Logical Volume Manager*) ajoute une couche d'abstraction entre les disques et les systèmes de fichiers.

```text
  Systèmes de fichiers      /var/lib/postgresql        /srv/backup
                                   │                        │
  Volumes logiques (LV)       lv_pgdata (30G)          lv_backup (40G)
                                   └──────────┬─────────────┘
  Groupe de volumes (VG)               vg_data (100G)
                                   ┌──────────┴─────────────┐
  Volumes physiques (PV)       /dev/vdb1 (50G)        /dev/vdc1 (50G)
```

- **PV** (*Physical Volume*) : un disque ou une partition initialisé pour LVM.
- **VG** (*Volume Group*) : un réservoir d'espace qui agrège un ou plusieurs PV.
- **LV** (*Logical Volume*) : un « disque virtuel » découpé dans le VG, sur lequel on crée un système de fichiers. Il apparaît sous `/dev/vg_data/lv_pgdata` et `/dev/mapper/vg_data-lv_pgdata`.

L'espace est découpé en **extents** (4 Mio par défaut). Un LV est une liste d'extents qui peuvent être répartis sur plusieurs disques, et même **déplacés à chaud**.

### Observer

```bash
sudo pvs; sudo vgs; sudo lvs          # résumé
sudo pvdisplay /dev/vdb1              # détail
sudo vgdisplay vg_data
sudo lvs -o +devices                  # sur quels PV repose chaque LV
lsblk                                 # les LV apparaissent sous le disque, en type "lvm"
```

Sur Ubuntu Server installé avec les options par défaut, la racine est souvent déjà un LV (`ubuntu-vg/ubuntu-lv`) qui n'occupe qu'une partie du VG : un classique à agrandir.

## Les opérations courantes

### Créer

```bash
sudo pvcreate /dev/vdb1 /dev/vdc1
sudo vgcreate vg_data /dev/vdb1 /dev/vdc1
sudo lvcreate -n lv_pgdata -L 30G vg_data         # taille fixe
sudo lvcreate -n lv_backup -l 50%FREE vg_data     # pourcentage de l'espace libre
sudo mkfs.ext4 /dev/vg_data/lv_pgdata
```

Dans fstab, tu peux référencer un LV par UUID ou par son chemin `/dev/mapper/vg_data-lv_pgdata`, qui est stable (il dépend du nom, pas de l'ordre des disques).

### Étendre à chaud

C'est la raison d'être de LVM. Sans démonter, sans arrêter le service :

```bash
sudo lvextend -r -L +10G vg_data/lv_pgdata        # +10 Go et agrandit le FS (-r)
sudo lvextend -r -l +100%FREE vg_data/lv_pgdata   # tout l'espace libre restant
df -h /var/lib/postgresql
```

Le VG est plein ? Ajoute un disque au réservoir :

```bash
sudo pvcreate /dev/vdd
sudo vgextend vg_data /dev/vdd
sudo vgs                                           # VFree a augmenté
```

> [!IMPORTANT]
> N'oublie pas `-r` (ou `--resizefs`). Sans lui, le LV grandit mais le système de fichiers garde son ancienne taille : `df` ne montre aucun changement. Le rattrapage est possible avec `resize2fs /dev/vg_data/lv_pgdata` (ext4) ou `xfs_growfs /point/de/montage` (XFS).

### Réduire (ext4 uniquement, avec précaution)

```bash
sudo umount /srv/backup
sudo lvreduce -r -L 20G vg_data/lv_backup         # -r : vérifie et réduit le FS AVANT le LV
sudo mount /srv/backup
```

Réduire est une opération risquée : fais une sauvegarde avant. XFS ne se réduit pas : il faut sauvegarder, recréer, restaurer.

### Remplacer un disque sans interruption

```bash
sudo pvmove /dev/vdb1              # déplace tous les extents de vdb1 vers les autres PV du VG
sudo vgreduce vg_data /dev/vdb1    # retire le PV du VG
sudo pvremove /dev/vdb1            # efface l'étiquette LVM
```

`pvmove` fonctionne à chaud : c'est ainsi qu'on migre vers un disque plus rapide sans couper le service.

## Snapshots LVM

Un snapshot fige l'état d'un LV à un instant. Le snapshot classique est **copy-on-write** : il ne stocke que les blocs du volume d'origine **modifiés après sa création**.

```bash
sudo lvcreate -s -n snap_pg -L 2G vg_data/lv_pgdata
sudo lvs vg_data                    # colonne Data% : remplissage du snapshot
```

Deux usages :

**1. Sauvegarde cohérente** : on monte le snapshot en lecture seule et on sauvegarde depuis lui, pendant que l'application continue d'écrire sur l'original.

```bash
sudo mkdir -p /mnt/snap
sudo mount -o ro /dev/vg_data/snap_pg /mnt/snap      # pour XFS ajoute nouuid
sudo tar czf /srv/backup/pg-$(date +%F).tgz -C /mnt/snap .
sudo umount /mnt/snap && sudo lvremove -y vg_data/snap_pg
```

**2. Filet de sécurité avant une opération risquée** (mise à jour majeure, migration) : si ça tourne mal, on fusionne le snapshot pour revenir en arrière.

```bash
sudo umount /var/lib/postgresql
sudo lvconvert --merge vg_data/snap_pg     # l'original revient à l'état du snapshot
sudo mount /var/lib/postgresql
```

> [!WARNING]
> Si les modifications dépassent la taille réservée, le snapshot devient **invalide** et inutilisable. Surveille `Data%` et supprime les snapshots dès qu'ils ne servent plus : chaque écriture sur l'original coûte une copie supplémentaire, donc un snapshot oublié dégrade les performances.

Pour une base de données, un snapshot de stockage n'est cohérent que si la base sait redémarrer après un arrêt brutal (c'est le cas de PostgreSQL grâce à son journal). L'outil de sauvegarde natif de la base reste la référence.

### Thin provisioning

LVM sait aussi créer un **pool fin** (`lvcreate --type thin-pool`) dans lequel des volumes n'occupent que l'espace réellement écrit, et dont les snapshots sont plus efficaces. Puissant, mais un pool sur-alloué qui se remplit bloque **tous** ses volumes : à surveiller de près.

## RAID logiciel avec mdadm

Le RAID combine plusieurs disques pour la **performance**, la **redondance**, ou les deux.

| Niveau | Disques min. | Capacité utile | Tolérance | Usage |
|---|---|---|---|---|
| RAID 0 | 2 | 100 % | **Aucune** : un disque perdu = tout perdu | Cache, scratch, jamais de données précieuses |
| RAID 1 | 2 | 50 % (taille d'un disque) | Tous les disques sauf un | Système, petits serveurs |
| RAID 5 | 3 | (n-1)/n | 1 disque | Stockage en lecture, à éviter avec de gros disques |
| RAID 6 | 4 | (n-2)/n | 2 disques | Archivage, gros volumes |
| RAID 10 | 4 | 50 % | 1 disque par miroir | Bases de données, charges mixtes |

Avec des disques de plusieurs To, la reconstruction d'un RAID 5 dure des heures, pendant lesquelles un second incident fait tout perdre : on lui préfère RAID 6 ou 10.

### Créer et surveiller

```bash
sudo apt install -y mdadm
sudo mdadm --create /dev/md0 --level=1 --raid-devices=2 /dev/vdb /dev/vdc
cat /proc/mdstat                         # état et progression de la synchronisation
sudo mdadm --detail /dev/md0
sudo mkfs.ext4 /dev/md0
```

Rendre la grappe persistante au démarrage :

```bash
sudo mdadm --detail --scan | sudo tee -a /etc/mdadm/mdadm.conf    # /etc/mdadm.conf sur RHEL
sudo update-initramfs -u                                          # dracut -f sur RHEL
```

### Simuler et réparer une panne

```bash
sudo mdadm /dev/md0 --fail /dev/vdc      # déclare le disque défaillant
cat /proc/mdstat                         # [U_] : un membre manquant, grappe "degraded"
sudo mdadm /dev/md0 --remove /dev/vdc
sudo mdadm /dev/md0 --add /dev/vdd       # nouveau disque : reconstruction automatique
watch cat /proc/mdstat
```

La surveillance est essentielle : un RAID dégradé fonctionne **sans alerter personne** jusqu'à la panne du disque suivant. Configure `MAILADDR` dans `mdadm.conf` (le service `mdmonitor` envoie un mail), ou mieux, exporte l'état vers ton monitoring (le *node_exporter* de Prometheus expose les métriques `node_md_*`).

### RAID et LVM ensemble

L'architecture classique d'un serveur physique : RAID pour la redondance, LVM par-dessus pour la souplesse.

```text
 /dev/sda + /dev/sdb  →  /dev/md0 (RAID 1)  →  PV  →  vg_sys  →  lv_root, lv_var, lv_log
```

LVM sait aussi faire du RAID lui-même (`lvcreate --type raid1`), mais `mdadm` reste plus répandu et mieux connu. Dans le cloud, la redondance des disques est assurée par le fournisseur : tu y utilises LVM pour la souplesse, rarement le RAID.

> [!CAUTION]
> **Le RAID n'est pas une sauvegarde.** Un `rm -rf` accidentel, une corruption applicative ou un chiffrement par rançongiciel sont répliqués instantanément sur tous les membres. Applique la règle 3-2-1 : trois copies, sur deux supports différents, dont une hors site.

## À retenir

- LVM : PV, regroupés en VG, découpés en LV ; l'espace se déplace et s'agrandit à chaud.
- `lvextend -r` agrandit le LV **et** le système de fichiers ; `vgextend` ajoute un disque au réservoir ; `pvmove` migre à chaud.
- Un snapshot classique est copy-on-write : dimensionne-le, surveille `Data%` et supprime-le vite.
- RAID 1/10 pour les données actives, RAID 6 pour les gros volumes, RAID 0 jamais pour des données précieuses.
- Un RAID dégradé est silencieux : surveille `/proc/mdstat`, et garde des sauvegardes séparées.
