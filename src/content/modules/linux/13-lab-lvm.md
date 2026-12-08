---
title: "Lab — LVM sur disques loop : créer, étendre à chaud, snapshot et migration"
description: "Pratiquer LVM sans disque supplémentaire grâce à des fichiers en périphériques loop : créer un VG, étendre un volume sous charge, récupérer par snapshot, revenir en arrière et migrer à chaud."
track: linux
order: 13
kind: lab
level: avance
duration: 75
objectives:
  - "Simuler des disques avec des fichiers et losetup"
  - "Créer PV, VG et LV puis monter un système de fichiers ext4"
  - "Étendre un volume et son système de fichiers pendant qu'une application écrit dedans"
  - "Récupérer un fichier depuis un snapshot puis restaurer tout le volume par fusion"
  - "Vider un disque à chaud avec pvmove et le retirer du groupe"
prerequisites:
  - linux/12-lvm-raid
environment:
  name: "VM Ubuntu du homelab (lab1) ou Killercoda Ubuntu"
  url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  note: "Gratuit. Nécessite les droits root et environ 3 Go libres dans /var/tmp. Les disques loop ne survivent pas à un redémarrage : fais le lab d'une traite."
tasks:
  - title: "Créer trois disques virtuels de 1 Go avec truncate et losetup"
  - title: "Créer le VG vg_lab sur deux disques et un LV lv_data ext4 monté sur /srv/lab"
  - title: "Écrire des données de référence et leur empreinte sha256"
  - title: "Étendre lv_data à chaud pendant qu'un processus écrit dedans"
  - title: "Ajouter le troisième disque au VG avec vgextend"
  - title: "Prendre un snapshot, simuler un accident, récupérer un fichier puis fusionner"
  - title: "Vider le premier disque avec pvmove et le retirer du VG"
quiz:
  - q: "Pourquoi utiliser truncate -s 1G plutôt que dd pour créer les fichiers-disques ?"
    options: ["truncate chiffre le fichier", "truncate crée un fichier creux (sparse) instantanément, qui n'occupe de la place que lorsqu'on y écrit", "dd ne crée pas de fichiers", "LVM refuse les fichiers créés par dd"]
    answer: 1
    explain: "Un fichier sparse annonce 1 Go mais n'occupe presque rien. Compare ls -lh (taille apparente) et du -h (taille réelle)."
  - q: "Pendant lvconvert --merge, pourquoi démonter le volume d'origine ?"
    options: ["Ce n'est jamais nécessaire", "Si l'origine est utilisée, la fusion est reportée à la prochaine activation du volume ; démonté, elle démarre immédiatement", "Pour libérer de la RAM", "Parce que le snapshot est en ext2"]
    answer: 1
    explain: "LVM ne peut pas remplacer le contenu d'un volume en cours d'utilisation. Pour un volume racine, la fusion a lieu au prochain redémarrage."
  - q: "Après pvmove /dev/loop0, que faut-il encore faire avant de pouvoir détacher ce disque ?"
    options: ["Rien", "vgreduce pour le retirer du VG, puis pvremove pour effacer l'étiquette LVM", "Reformater le LV", "Redémarrer"]
    answer: 1
    explain: "pvmove ne fait que déplacer les extents. Le PV fait toujours partie du VG tant qu'on ne l'a pas retiré avec vgreduce."
sources:
  - title: "LVM : gestion des volumes logiques"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/stockage/lvm/"
    author: "Stéphane Robert"
  - title: "Préparation LFCS"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/certifications/lfcs/"
    author: "Stéphane Robert"
  - title: "man 8 lvconvert"
    url: "https://man7.org/linux/man-pages/man8/lvconvert.8.html"
  - title: "man 8 losetup"
    url: "https://man7.org/linux/man-pages/man8/losetup.8.html"
videos:
  - title: "LVM, étendre un volume et snapshot (recherche)"
    url: "https://www.youtube.com/results?search_query=lvm+lvextend+snapshot+linux+tuto"
    lang: fr
  - title: "LVM snapshots and pvmove tutorial (search)"
    url: "https://www.youtube.com/results?search_query=lvm+snapshot+merge+pvmove+tutorial"
    lang: en
---

## Contexte

Tu n'as pas trois disques à brancher sur ta VM ? Pas besoin. Linux sait présenter un **fichier** comme un **périphérique bloc** grâce aux *loop devices*. C'est exactement ce qu'on fait ici : trois fichiers de 1 Go deviennent trois « disques », sur lesquels tu vas dérouler les opérations LVM qu'on te demandera en production et à l'examen LFCS.

Scénario : `/srv/lab` héberge les données d'une application. Il va se remplir, il faudra l'agrandir sans couper le service, réparer une erreur humaine grâce à un snapshot, puis retirer un disque « vieillissant ».

> [!NOTE]
> Toutes les commandes nécessitent root. Pour éviter de taper `sudo` partout, ouvre un shell root avec `sudo -i` au début du lab. Garde un second terminal ouvert, lui aussi en root, pour l'étape 4.

## Étape 1 — Trois disques virtuels

```bash
sudo -i
apt install -y lvm2            # déjà présent sur Ubuntu Server en général
mkdir -p /var/tmp/lvm-lab
for i in 1 2 3; do truncate -s 1G /var/tmp/lvm-lab/disk$i.img; done
ls -lh /var/tmp/lvm-lab        # 1,0G apparent
du -h /var/tmp/lvm-lab         # quasiment 0 réel : fichiers creux

LOOP1=$(losetup -f --show /var/tmp/lvm-lab/disk1.img)
LOOP2=$(losetup -f --show /var/tmp/lvm-lab/disk2.img)
LOOP3=$(losetup -f --show /var/tmp/lvm-lab/disk3.img)
printf 'LOOP1=%s\nLOOP2=%s\nLOOP3=%s\n' "$LOOP1" "$LOOP2" "$LOOP3" | tee /root/lvm-lab.env
losetup -l | grep lvm-lab
lsblk "$LOOP1" "$LOOP2" "$LOOP3"
```

Le fichier `/root/lvm-lab.env` garde les noms des périphériques : si tu ouvres un nouveau shell, fais `source /root/lvm-lab.env`.

## Étape 2 — PV, VG, LV et montage

```bash
pvcreate "$LOOP1" "$LOOP2"
vgcreate vg_lab "$LOOP1" "$LOOP2"
vgs vg_lab                                  # VSize proche de 2 Go
lvcreate -n lv_data -L 600M vg_lab
mkfs.ext4 -q -L labdata /dev/vg_lab/lv_data
mkdir -p /srv/lab
mount /dev/vg_lab/lv_data /srv/lab
df -h /srv/lab
lvs -o +devices vg_lab                      # lv_data repose sur LOOP1
```

## Étape 3 — Des données de référence

```bash
mkdir -p /srv/lab/important
for n in $(seq 1 20); do echo "facture $n - $(date +%s%N)" > /srv/lab/important/facture-$n.txt; done
dd if=/dev/urandom of=/srv/lab/gros.bin bs=1M count=400 status=progress
cd /srv/lab && sha256sum gros.bin important/* > /root/manifest.sha256 && cd /
df -h /srv/lab                               # environ 70 % utilisés
```

Le manifeste `/root/manifest.sha256` est stocké **hors** du volume : il servira à prouver qu'une restauration a rendu exactement les mêmes données.

## Étape 4 — Étendre à chaud, sous charge

Dans le **second terminal** (en root), lance un écrivain qui ajoute une ligne horodatée par seconde, pour simuler une application :

```bash
while true; do date +%T >> /srv/lab/heartbeat.log; sleep 1; done
```

Dans le premier terminal, remplis encore le volume, puis agrandis-le :

```bash
dd if=/dev/zero of=/srv/lab/remplissage.bin bs=1M count=120 status=none
df -h /srv/lab                               # presque plein
lvextend -r -L +500M vg_lab/lv_data
df -h /srv/lab                               # environ 1,1 Go, sans démontage
tail -n 5 /srv/lab/heartbeat.log
```

Le heartbeat a continué sans interruption pendant l'opération : vérifie qu'il n'y a pas de trou dans les secondes autour du moment de l'extension. La sortie de `lvextend` mentionne `resize2fs` : c'est l'option `-r` qui a agrandi le système de fichiers.

```bash
lvs -o +devices vg_lab                       # lv_data déborde maintenant sur LOOP2
rm /srv/lab/remplissage.bin
```

## Étape 5 — Ajouter un disque au réservoir

```bash
pvcreate "$LOOP3"
vgextend vg_lab "$LOOP3"
vgs vg_lab                                   # VSize ~3 Go, VFree a augmenté
pvs
```

L'espace est disponible pour n'importe quel LV du groupe, sans rien démonter.

## Étape 6 — Snapshot, accident, récupération, retour arrière

Arrête l'écrivain du second terminal (Ctrl+C) : on veut un état stable pour la démonstration.

```bash
lvcreate -s -n snap_data -L 300M vg_lab/lv_data
lvs vg_lab                                   # snap_data, Origin = lv_data, Data% faible
```

L'accident : un script mal écrit supprime les factures et corrompt le gros fichier.

```bash
rm -f /srv/lab/important/facture-*.txt
dd if=/dev/zero of=/srv/lab/gros.bin bs=1M count=50 conv=notrunc status=none
ls /srv/lab/important | wc -l                # 0
lvs vg_lab                                   # Data% du snapshot a augmenté
```

**Récupération ciblée** : on monte le snapshot en lecture seule et on recopie un fichier.

```bash
mkdir -p /mnt/snap
mount -o ro /dev/vg_lab/snap_data /mnt/snap
ls /mnt/snap/important | wc -l               # 20 : le snapshot a tout
cp -a /mnt/snap/important/facture-1.txt /srv/lab/important/
umount /mnt/snap
```

**Retour arrière complet** : on fusionne le snapshot dans l'origine.

```bash
umount /srv/lab
lvconvert --merge vg_lab/snap_data
lvs -a vg_lab                                # le snapshot disparaît une fois la fusion terminée
mount /dev/vg_lab/lv_data /srv/lab
cd /srv/lab && sha256sum -c /root/manifest.sha256 | tail -3 && cd /
```

Toutes les lignes doivent indiquer `OK` : le volume est revenu exactement à l'état du snapshot, factures et `gros.bin` compris.

> [!WARNING]
> La fusion annule **toutes** les modifications faites depuis le snapshot, y compris les bonnes. En production, on préfère d'abord la récupération ciblée, et on réserve la fusion au retour arrière d'une opération entière (mise à jour ratée).

## Étape 7 — Retirer un disque à chaud avec pvmove

On veut retirer `LOOP1`, le « disque vieillissant », sans démonter `/srv/lab`.

```bash
lvs -o +devices vg_lab                       # lv_data utilise LOOP1 et LOOP2
pvmove "$LOOP1"                              # déplace ses extents vers LOOP2 et LOOP3
lvs -o +devices vg_lab                       # plus aucune trace de LOOP1
vgreduce vg_lab "$LOOP1"
pvremove "$LOOP1"
pvs
df -h /srv/lab && ls /srv/lab/important | wc -l
```

`/srv/lab` est resté monté et lisible pendant toute l'opération.

## Vérification

```bash
source /root/lvm-lab.env
vgs vg_lab -o vg_name,pv_count,vg_size     # 2 PV
lvs vg_lab -o lv_name,lv_size              # lv_data ~1,1 Go, pas de snapshot restant
pvs | grep -c "$LOOP1"                     # 0 : LOOP1 n'est plus un PV
findmnt /srv/lab                           # monté depuis /dev/mapper/vg_lab-lv_data
cd /srv/lab && sha256sum -c --quiet /root/manifest.sha256 && echo "DONNÉES INTACTES"; cd /
```

<details>
<summary>Dépannage : « Insufficient free space » lors du snapshot ou de pvmove</summary>

`vgs vg_lab` montre `VFree`. Un snapshot de 300M demande 300M libres dans le VG ; `pvmove` demande autant d'espace libre sur les autres PV que ce qui est utilisé sur le PV à vider. Ajoute un disque loop supplémentaire (`truncate`, `losetup`, `pvcreate`, `vgextend`) ou réduis la taille demandée.

</details>

<details>
<summary>Dépannage : « Can't open /dev/loopX exclusively. Mounted filesystem? »</summary>

Le périphérique est utilisé ailleurs, ou tu t'es trompé de numéro. Vérifie avec `losetup -l` et `lsblk`, puis `source /root/lvm-lab.env` pour retrouver les bonnes variables. Ne lance jamais `pvcreate` sur un loop qui porte autre chose (sur Ubuntu, des loops sont aussi utilisés par snap).

</details>

<details>
<summary>Dépannage : la fusion ne démarre pas (« Merging of volume ... started » absent)</summary>

L'origine est encore utilisée : un shell positionné dans `/srv/lab`, ou l'écrivain de l'étape 4 toujours actif. Vérifie avec `fuser -vm /srv/lab`, ferme ce qui l'utilise, démonte, puis relance `lvconvert --merge`. Si la fusion a été programmée pendant que le volume était actif, une désactivation et réactivation suffit : `lvchange -an vg_lab/lv_data && lvchange -ay vg_lab/lv_data`.

</details>

Nettoyage complet :

```bash
source /root/lvm-lab.env
umount /srv/lab
lvremove -y vg_lab
vgremove vg_lab
pvremove "$LOOP2" "$LOOP3"
losetup -d "$LOOP1" "$LOOP2" "$LOOP3"
rm -rf /var/tmp/lvm-lab /root/lvm-lab.env /root/manifest.sha256
rmdir /srv/lab /mnt/snap
```

## Pour aller plus loin

- Refais le lab avec un LV en **XFS** : `lvextend -r` fonctionne, mais essaie `lvreduce -r` et observe le refus.
- Crée un **thin pool** de 1 Go et trois volumes fins de 800M chacun : que se passe-t-il quand tu écris réellement plus de 1 Go ?
- Rends un volume persistant au redémarrage : écris l'entrée fstab avec `nofail` (les loops devront être recréés par un service systemd avant le montage, un bon exercice de dépendances `Before=`).
- Écris un script `lvm-lab.sh up|down` dans `devops-journey/labs/linux-13-lvm/` qui monte et démonte tout le lab.
