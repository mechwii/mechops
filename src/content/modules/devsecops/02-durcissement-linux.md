---
title: "Durcissement Linux : CIS, ANSSI et réduction de surface"
description: "Durcir un serveur Linux avec méthode : référentiels CIS et ANSSI BP-028, surface d'attaque minimale, correctifs, sysctl, SSH, auditd et contrôle d'accès obligatoire avec SELinux ou AppArmor."
track: devsecops
order: 2
kind: lesson
level: fondamental
duration: 40
objectives:
  - "Situer les référentiels CIS Benchmarks et ANSSI BP-028 et leurs niveaux"
  - "Réduire la surface d'attaque d'un serveur (services, paquets, ports, comptes)"
  - "Appliquer des paramètres sysctl et une configuration SSH durcie"
  - "Mettre en place une journalisation d'audit avec auditd"
  - "Expliquer le rôle de SELinux et AppArmor et vérifier leur état"
prerequisites:
  - devsecops/01-devsecops-intro
sources:
  - title: "Parcours durcissement"
    url: "https://www.stephane-robert.info/docs/securiser/durcissement/parcours/"
    author: "Stéphane Robert"
  - title: "ANSSI BP-028 expliqué"
    url: "https://www.stephane-robert.info/docs/securiser/durcissement/anssi-bp-28/"
    author: "Stéphane Robert"
  - title: "CIS Benchmarks expliqués"
    url: "https://www.stephane-robert.info/docs/securiser/durcissement/cis-benchmarks/"
    author: "Stéphane Robert"
  - title: "ANSSI — Recommandations de configuration d'un système GNU/Linux"
    url: "https://cyber.gouv.fr/publications/recommandations-de-securite-relatives-un-systeme-gnulinux"
  - title: "CIS Benchmarks"
    url: "https://www.cisecurity.org/cis-benchmarks"
videos:
  - title: "Durcissement Linux (recherche)"
    url: "https://www.youtube.com/results?search_query=durcissement+serveur+linux+s%C3%A9curit%C3%A9"
    lang: fr
  - title: "Linux hardening (search)"
    url: "https://www.youtube.com/results?search_query=linux+server+hardening+cis+benchmark"
    lang: en
quiz:
  - q: "Quelle est la mesure de durcissement la plus efficace, avant tout réglage fin ?"
    options: ["Changer le port SSH", "Réduire la surface : désinstaller les paquets et désactiver les services inutiles, fermer les ports non nécessaires", "Installer un antivirus", "Désactiver les journaux"]
    answer: 1
    explain: "Ce qui n'est pas installé ou pas exposé ne peut pas être attaqué. Changer le port SSH réduit le bruit des scanners, mais ne protège pas d'un attaquant ciblé."
  - q: "Que fait le paramètre sysctl kernel.kptr_restrict=2 ?"
    options: ["Il désactive le pare-feu", "Il masque les adresses des pointeurs noyau dans /proc et les journaux, ce qui complique l'exploitation de failles noyau", "Il restreint la mémoire des processus", "Il interdit le chargement de modules"]
    answer: 1
    explain: "Connaître les adresses noyau aide à contourner les protections comme KASLR. Avec 2, elles sont masquées même pour root."
  - q: "SELinux est en mode permissive. Qu'est-ce que cela signifie ?"
    options: ["SELinux bloque tout", "SELinux journalise les violations de politique sans les bloquer", "SELinux est désinstallé", "Seul root est contrôlé"]
    answer: 1
    explain: "Le mode permissive sert à préparer une politique : on lit les refus dans les journaux d'audit sans casser l'application. En production, on vise enforcing."
  - q: "Quel est l'intérêt de l'option -e 2 à la fin des règles auditd ?"
    options: ["Elle active le chiffrement", "Elle rend la configuration d'audit immuable jusqu'au prochain redémarrage", "Elle double la verbosité", "Elle envoie les journaux par e-mail"]
    answer: 1
    explain: "Un attaquant devenu root ne peut plus désactiver ou modifier les règles d'audit sans redémarrer la machine, ce qui est visible."
---

## Le problème : l'installation par défaut n'est pas faite pour la production

Une distribution Linux fraîchement installée vise la compatibilité, pas la sécurité : services réseau activés « au cas où », paramètres noyau permissifs, connexion SSH par mot de passe, aucune journalisation d'audit. Exposée sur Internet, une telle machine reçoit des tentatives de connexion SSH dans les minutes qui suivent sa mise en ligne.

Le **durcissement** (*hardening*) consiste à réduire ce qui peut être attaqué et à rendre plus difficile l'exploitation de ce qui reste. Il doit être **méthodique** (fondé sur un référentiel), **automatisé** (Ansible, image de base durcie) et **vérifié** (audit régulier).

## Deux référentiels de référence

### CIS Benchmarks

Le *Center for Internet Security* publie des guides de configuration pour chaque distribution (Ubuntu, RHEL, Debian...), Docker, Kubernetes et les principaux clouds. Chaque recommandation est numérotée, justifiée, avec une procédure d'audit et de correction. Deux niveaux :

- **Level 1** : mesures de bon sens, peu d'impact fonctionnel. À appliquer partout.
- **Level 2** : défense en profondeur pour les environnements sensibles, avec un risque de casser des usages.

Les benchmarks sont téléchargeables gratuitement (PDF, après inscription), et des outils comme OpenSCAP, Lynis ou des rôles Ansible communautaires automatisent l'audit.

### ANSSI BP-028

L'ANSSI publie le guide *Recommandations de configuration d'un système GNU/Linux* (référence BP-028). Il définit quatre niveaux de durcissement cumulatifs :

| Niveau | Pour qui | Exemples de mesures |
|---|---|---|
| **Minimal** | Tout système | Mises à jour, partitionnement, mots de passe, services minimaux |
| **Intermédiaire** | La plupart des serveurs | Options de montage, sysctl réseau et noyau, journalisation |
| **Renforcé** | Systèmes sensibles | MAC (SELinux/AppArmor), auditd complet, restrictions sudo |
| **Élevé** | Systèmes très exposés | Matériel de confiance, noyau durci, mesures contraignantes |

En France, le guide ANSSI est souvent exigé dans les marchés publics et les environnements régulés. Le CIS est plus courant dans les audits internationaux et les outils du marché. Ils se recoupent largement.

> [!TIP]
> Ne vise pas 100 % de conformité d'emblée. Applique le niveau 1 du CIS ou le niveau intermédiaire ANSSI partout, documente les exceptions, puis monte en niveau sur les systèmes qui le justifient.

## 1. Réduire la surface d'attaque

C'est la mesure la plus rentable. Fais l'inventaire :

```bash
# Services actifs et ports en écoute
systemctl list-units --type=service --state=running
sudo ss -tulpn

# Paquets installés (Debian/Ubuntu)
dpkg -l | wc -l
apt list --installed 2>/dev/null | grep -Ei 'telnet|rsh|ftp|xinetd|avahi|cups'

# Comptes avec un shell de connexion
awk -F: '$7 !~ /(nologin|false)$/ {print $1, $7}' /etc/passwd
```

Puis supprime et désactive ce qui ne sert pas :

```bash
sudo apt purge -y telnet avahi-daemon cups
sudo systemctl disable --now rpcbind.service rpcbind.socket 2>/dev/null
```

Ajoute un pare-feu en **refus par défaut** :

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw enable
sudo ufw status verbose
```

## 2. Mises à jour et correctifs

La majorité des compromissions exploitent des vulnérabilités **connues et corrigées**. Automatise les correctifs de sécurité :

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
cat /etc/apt/apt.conf.d/20auto-upgrades
# APT::Periodic::Update-Package-Lists "1";
# APT::Periodic::Unattended-Upgrade "1";
```

Sur RHEL et dérivés, l'équivalent est `dnf-automatic`. Surveille aussi le besoin de redémarrage (`/var/run/reboot-required`) : un noyau corrigé mais non chargé ne protège rien. Dans un monde de conteneurs et d'immutabilité, on remplace plutôt les machines par une image à jour.

## 3. SSH

```text
# /etc/ssh/sshd_config.d/50-hardening.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
AllowGroups ssh-users
```

```bash
sudo sshd -t && sudo systemctl reload ssh
```

> [!CAUTION]
> Garde une session SSH ouverte pendant que tu modifies la configuration, et teste une nouvelle connexion depuis un second terminal avant de fermer la première. Une erreur peut te verrouiller hors de la machine.

## 4. Paramètres noyau (sysctl)

```text
# /etc/sysctl.d/90-hardening.conf
# Réseau
net.ipv4.ip_forward = 0
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.all.log_martians = 1
net.ipv4.tcp_syncookies = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv6.conf.all.accept_redirects = 0
# Noyau
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
kernel.yama.ptrace_scope = 1
kernel.unprivileged_bpf_disabled = 1
kernel.randomize_va_space = 2
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
fs.suid_dumpable = 0
```

```bash
sudo sysctl --system
sysctl kernel.kptr_restrict net.ipv4.conf.all.accept_redirects
```

> [!WARNING]
> `ip_forward = 0` casse un hôte Docker ou un nœud Kubernetes, qui ont besoin du routage. Adapte chaque mesure au rôle de la machine : c'est pour ça que les référentiels prévoient des exceptions documentées.

## 5. Systèmes de fichiers et droits

- Partitions séparées pour `/tmp`, `/var`, `/var/log`, `/home` avec les options `nodev`, `nosuid` et, si possible, `noexec` sur `/tmp`.
- Recherche des binaires SUID et des fichiers modifiables par tous :

```bash
sudo find / -xdev -perm -4000 -type f 2>/dev/null
sudo find / -xdev -type f -perm -0002 2>/dev/null
```

- `umask 027` pour les comptes de service, `sudo` avec des règles nominatives plutôt que `ALL=(ALL) NOPASSWD: ALL`.

## 6. Journalisation et auditd

`auditd` enregistre au niveau noyau les événements sensibles : modification des fichiers d'identité, usage de `sudo`, chargement de modules, changement d'heure.

```bash
sudo apt install -y auditd
```

```text
# /etc/audit/rules.d/50-hardening.rules
-w /etc/passwd -p wa -k identity
-w /etc/shadow -p wa -k identity
-w /etc/group -p wa -k identity
-w /etc/sudoers -p wa -k privilege
-w /etc/sudoers.d/ -p wa -k privilege
-w /etc/ssh/sshd_config -p wa -k sshd
-a always,exit -F arch=b64 -S init_module,finit_module,delete_module -k modules
-a always,exit -F arch=b64 -S adjtimex,settimeofday,clock_settime -k time
-a always,exit -F arch=b64 -F euid=0 -F auid>=1000 -F auid!=4294967295 -S execve -k root_commands
-e 2
```

```bash
sudo augenrules --load
sudo auditctl -l
sudo ausearch -k identity --start today
```

Les journaux locaux ne suffisent pas : un attaquant root peut les effacer. Envoie-les vers un collecteur central (rsyslog, journald remote, agent de collecte) auquel la machine n'a qu'un accès en écriture.

## 7. Contrôle d'accès obligatoire : SELinux et AppArmor

Les droits Unix classiques (DAC) laissent un processus compromis faire tout ce que son utilisateur peut faire. Le **contrôle d'accès obligatoire** (MAC) confine chaque programme à ce que sa politique autorise, même s'il tourne en root.

| | SELinux | AppArmor |
|---|---|---|
| Distributions | RHEL, Fedora, Rocky, Alma | Ubuntu, Debian, SUSE |
| Modèle | Étiquettes (contextes) sur fichiers et processus | Profils par chemin d'exécutable |
| Modes | `enforcing`, `permissive`, `disabled` | `enforce`, `complain` |
| Vérifier | `getenforce`, `sestatus` | `sudo aa-status` |
| Diagnostiquer | `ausearch -m avc`, `audit2why` | `journalctl -k | grep apparmor` |

```bash
# AppArmor (Ubuntu)
sudo aa-status | head
# SELinux (RHEL)
getenforce
sudo ls -Z /var/www/html
```

Le réflexe à proscrire : désactiver SELinux dès qu'une application ne démarre pas. Lis le refus, corrige le contexte (`restorecon`, `semanage fcontext`) ou ajuste un booléen (`setsebool -P httpd_can_network_connect on`).

## Automatiser et vérifier

Un durcissement fait à la main dérive en quelques mois. La bonne pratique :

1. Écrire le durcissement en **code** (rôle Ansible, voir la piste Ansible) ou le cuire dans une **image de base** (Packer).
2. **Auditer** régulièrement avec Lynis ou OpenSCAP, et suivre le score dans le temps.
3. Traiter les écarts comme de la dette technique : ticket, priorité, échéance.

C'est exactement ce que tu feras dans le lab suivant.

## À retenir

- Le durcissement suit un référentiel : CIS (Level 1/2) ou ANSSI BP-028 (minimal à élevé).
- La réduction de surface (services, paquets, ports, comptes) passe avant tout réglage fin.
- Correctifs automatiques, SSH par clé uniquement, sysctl adaptés au rôle de la machine.
- auditd trace les actions sensibles, et les journaux partent vers un système central.
- SELinux et AppArmor confinent les processus : on corrige la politique, on ne les désactive pas.
