---
title: "Paquets : apt, dpkg, dnf, rpm, dépôts signés et mises à jour de sécurité"
description: "Installer et maintenir des logiciels proprement sur Debian/Ubuntu et RHEL/Rocky : gestionnaires de paquets, dépôts tiers signés, épinglage de versions et application automatique des correctifs de sécurité."
track: linux
order: 8
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Expliquer la différence entre gestionnaire bas niveau (dpkg, rpm) et haut niveau (apt, dnf)"
  - "Installer, rechercher, inspecter et supprimer des paquets sur les deux familles"
  - "Ajouter un dépôt tiers avec une clé de signature limitée à ce dépôt"
  - "Figer une version avec apt-mark hold, le pinning ou dnf versionlock"
  - "Automatiser les mises à jour de sécurité et savoir quand redémarrer"
prerequisites:
  - linux/04-utilisateurs-groupes
sources:
  - title: "Parcours Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Exploitation des serveurs Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/parcours/"
    author: "Stéphane Robert"
  - title: "Debian Wiki — SecureApt"
    url: "https://wiki.debian.org/SecureApt"
  - title: "Debian Wiki — UnattendedUpgrades"
    url: "https://wiki.debian.org/UnattendedUpgrades"
  - title: "DNF documentation"
    url: "https://dnf.readthedocs.io/en/latest/"
videos:
  - title: "apt et gestion des paquets Debian (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+apt+paquets+debian"
    channel: "Xavki"
    lang: fr
  - title: "Linux package management apt dnf explained (search)"
    url: "https://www.youtube.com/results?search_query=linux+package+management+apt+dnf+explained"
    lang: en
quiz:
  - q: "Pourquoi dpkg -i paquet.deb échoue-t-il souvent alors que apt install ./paquet.deb réussit ?"
    options: ["dpkg ne sait pas lire les .deb", "dpkg n'installe pas les dépendances ; apt les résout et les télécharge depuis les dépôts", "apt ignore les signatures", "dpkg exige un redémarrage"]
    answer: 1
    explain: "dpkg est l'outil bas niveau qui installe un fichier. apt (comme dnf côté RPM) résout le graphe de dépendances et télécharge ce qui manque."
  - q: "Quelle est la bonne pratique actuelle pour la clé d'un dépôt APT tiers ?"
    options: ["apt-key add, qui l'ajoute au trousseau global", "Stocker la clé dans /etc/apt/keyrings et la référencer par signed-by dans la définition du dépôt", "Désactiver la vérification avec trusted=yes", "La copier dans /etc/ssl/certs"]
    answer: 1
    explain: "apt-key est obsolète : une clé dans le trousseau global pouvait signer n'importe quel dépôt. Avec signed-by, la clé ne vaut que pour ce dépôt."
  - q: "unattended-upgrades vient d'installer une nouvelle version d'OpenSSL. Le correctif est-il actif ?"
    options: ["Oui, immédiatement pour tous les processus", "Seulement pour les processus démarrés après la mise à jour ; les services en cours gardent l'ancienne bibliothèque en mémoire jusqu'à leur redémarrage", "Non, il faut réinstaller", "Seulement après un redémarrage du serveur, toujours"]
    answer: 1
    explain: "Une bibliothèque déjà chargée reste en mémoire. needrestart liste les services à redémarrer ; une mise à jour du noyau, elle, demande un reboot (signalé par /var/run/reboot-required sur Ubuntu)."
  - q: "Quelle commande montre de quel dépôt et dans quelle version un paquet serait installé sous Debian/Ubuntu ?"
    options: ["dpkg -l paquet", "apt-cache policy paquet", "apt list --installed", "which paquet"]
    answer: 1
    explain: "apt-cache policy affiche la version installée, la version candidate et toutes les versions disponibles avec leur priorité et leur dépôt. Indispensable pour déboguer un pinning."
---

## Le problème de départ

Installer un logiciel en téléchargeant une archive au hasard puis en copiant un binaire dans `/usr/bin`, c'est s'assurer qu'il ne sera **jamais mis à jour**, que personne ne saura d'où il vient, et qu'un autre paquet l'écrasera un jour. Un serveur sain installe ses logiciels par **paquets signés**, depuis des **dépôts identifiés**, et reçoit ses **correctifs de sécurité** automatiquement.

## Le modèle : paquets, dépôts, deux niveaux d'outils

Un **paquet** est une archive contenant des fichiers, des métadonnées (nom, version, dépendances) et des scripts d'installation. Un **dépôt** est un serveur qui publie un index de paquets **signé** cryptographiquement.

| | Famille Debian/Ubuntu | Famille Red Hat |
|---|---|---|
| Format | `.deb` | `.rpm` |
| Bas niveau (un fichier, pas de dépendances) | `dpkg` | `rpm` |
| Haut niveau (dépôts, dépendances) | `apt` | `dnf` (anciennement `yum`) |
| Définition des dépôts | `/etc/apt/sources.list.d/` | `/etc/yum.repos.d/` |
| Base des paquets installés | `/var/lib/dpkg/` | `/var/lib/rpm/` |

## Debian et Ubuntu : apt et dpkg

### Les gestes quotidiens

```bash
sudo apt update                       # rafraîchit les index des dépôts (ne met rien à jour)
apt list --upgradable                 # ce qui peut être mis à jour
sudo apt upgrade                      # met à jour sans supprimer de paquets
sudo apt full-upgrade                 # autorise ajouts/suppressions (changements de dépendances)
sudo apt install -y nginx             # installer
sudo apt install ./outil_1.2_amd64.deb   # installer un .deb local AVEC ses dépendances
sudo apt remove nginx                 # supprimer (garde la configuration)
sudo apt purge nginx                  # supprimer avec la configuration
sudo apt autoremove                   # retirer les dépendances devenues inutiles
```

> [!NOTE]
> `apt` est conçu pour l'humain (barre de progression, couleurs) et son interface peut évoluer. Dans les scripts, on utilise `apt-get` et `apt-cache`, dont la sortie est stable. Ajoute `DEBIAN_FRONTEND=noninteractive` pour éviter les questions interactives en CI ou dans un Dockerfile.

### Chercher et inspecter

```bash
apt search "web server"               # recherche dans noms et descriptions
apt show nginx                        # description, dépendances, taille
apt-cache policy nginx                # versions installée, candidate, dépôts et priorités
dpkg -l | grep nginx                  # paquets installés (ii = installé correctement)
dpkg -L nginx-common | head           # fichiers installés par un paquet
dpkg -S /usr/sbin/nginx               # quel paquet possède ce fichier
apt-file search bin/dig               # quel paquet FOURNIRAIT ce fichier (paquet apt-file)
```

### Les dépôts

Sur Ubuntu 24.04 et Debian récentes, les dépôts sont décrits au format **deb822**, dans des fichiers `.sources` :

```bash
cat /etc/apt/sources.list.d/ubuntu.sources
```

```text
Types: deb
URIs: http://archive.ubuntu.com/ubuntu/
Suites: noble noble-updates noble-backports
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: http://security.ubuntu.com/ubuntu/
Suites: noble-security
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
```

Note la suite **`-security`** : c'est elle qui apporte les correctifs de sécurité, publiés indépendamment des autres mises à jour.

### Ajouter un dépôt tiers proprement

Exemple avec le dépôt officiel de Docker, en suivant la méthode de sa documentation :

```bash
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt update
apt-cache policy docker-ce | head -5
```

L'option **`signed-by`** limite la confiance : cette clé ne pourra valider **que** ce dépôt.

> [!WARNING]
> `apt-key add` est obsolète et dangereux : il plaçait la clé dans un trousseau global, ce qui l'autorisait à signer n'importe quel dépôt, y compris les dépôts Ubuntu. Si tu le vois dans un tutoriel, le tutoriel est daté. Et n'utilise jamais `[trusted=yes]`, qui désactive toute vérification.

## RHEL, Rocky, Alma : dnf et rpm

```bash
sudo dnf check-update                 # mises à jour disponibles
sudo dnf upgrade                      # tout mettre à jour
sudo dnf install -y nginx
sudo dnf remove nginx
dnf search nginx; dnf info nginx
dnf provides /usr/bin/dig             # quel paquet fournit ce fichier
dnf repolist                          # dépôts actifs
rpm -qa | grep nginx                  # paquets installés
rpm -ql nginx | head                  # fichiers d'un paquet
rpm -qf /usr/sbin/nginx               # paquet propriétaire d'un fichier
rpm -V openssh-server                 # vérifie les fichiers installés contre la base (détecte une altération)
dnf history                           # historique des transactions
sudo dnf history undo 15              # annuler la transaction n°15
```

Beaucoup de paquets courants (htop, fail2ban…) sont dans **EPEL** : `sudo dnf install -y epel-release`. Un dépôt se décrit dans `/etc/yum.repos.d/*.repo` avec `gpgcheck=1` et `gpgkey=` : ne mets jamais `gpgcheck=0`.

## Figer une version

En production, tu veux parfois empêcher la mise à jour automatique d'un composant critique (moteur de conteneurs, base de données, kubelet) pour la faire **toi-même**, au bon moment.

```bash
# Debian/Ubuntu : le plus simple
sudo apt-mark hold docker-ce
apt-mark showhold
sudo apt-mark unhold docker-ce

# Debian/Ubuntu : pinning fin, par fichier de préférences
sudo tee /etc/apt/preferences.d/postgresql <<'EOF'
Package: postgresql-16*
Pin: version 16.*
Pin-Priority: 1001
EOF
apt-cache policy postgresql-16

# RHEL/Rocky
sudo dnf install -y python3-dnf-plugin-versionlock
sudo dnf versionlock add docker-ce
dnf versionlock list
```

Une priorité supérieure à 1000 autorise même une rétrogradation vers la version épinglée. Utilise le pinning avec parcimonie : un paquet figé **ne reçoit plus ses correctifs de sécurité**. Documente toujours pourquoi et jusqu'à quand.

## Mises à jour de sécurité automatiques

### Ubuntu et Debian : unattended-upgrades

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades       # active /etc/apt/apt.conf.d/20auto-upgrades
cat /etc/apt/apt.conf.d/20auto-upgrades
sudo unattended-upgrade --dry-run --debug | tail -20  # simuler
less /var/log/unattended-upgrades/unattended-upgrades.log
```

Par défaut, seule l'origine `-security` est appliquée. La configuration fine se fait dans `/etc/apt/apt.conf.d/50unattended-upgrades` : liste noire de paquets, envoi de rapports, et redémarrage automatique (`Unattended-Upgrade::Automatic-Reboot "true";` avec une heure définie) si ta stratégie le permet.

### RHEL et Rocky : dnf-automatic

```bash
sudo dnf install -y dnf-automatic
sudo sed -i 's/^upgrade_type.*/upgrade_type = security/; s/^apply_updates.*/apply_updates = yes/' /etc/dnf/automatic.conf
sudo systemctl enable --now dnf-automatic.timer
systemctl list-timers dnf-automatic.timer
```

### Mettre à jour ne suffit pas : redémarrer

Un processus garde en mémoire les bibliothèques chargées à son démarrage. Après une mise à jour d'OpenSSL ou de la glibc, les services en cours restent vulnérables jusqu'à leur redémarrage.

```bash
sudo apt install -y needrestart      # Ubuntu l'installe par défaut
sudo needrestart -r l                # liste les services à redémarrer
ls /var/run/reboot-required 2>/dev/null && cat /var/run/reboot-required.pkgs   # noyau : reboot nécessaire
sudo dnf needs-restarting -r         # équivalent RHEL (plugin dnf-utils/dnf-plugins-core)
```

> [!IMPORTANT]
> Une stratégie de patching professionnelle, c'est : correctifs de sécurité automatiques, mises à jour fonctionnelles planifiées et testées d'abord en préproduction, redémarrages programmés dans une fenêtre de maintenance (un serveur à la fois derrière un load balancer), et surveillance de l'indicateur « reboot requis ». Tu automatiseras tout cela avec Ansible.

## Autres formats que tu croiseras

- **Snap** (Ubuntu) et **Flatpak** : applications empaquetées avec leurs dépendances, isolées. Pratiques sur poste, à éviter en général pour les services serveur que tu veux maîtriser finement.
- **Binaires uniques** (Terraform, kubectl, Helm) : télécharge depuis la source officielle, **vérifie la somme de contrôle** (`sha256sum -c`) et la signature, installe dans `/usr/local/bin`. Ou mieux, utilise le dépôt APT/RPM officiel de l'éditeur quand il existe.
- **`curl ... | sudo bash`** : exécute un script inconnu en root sans possibilité de relecture. Télécharge, lis, puis exécute.

## À retenir

- `dpkg`/`rpm` installent un fichier ; `apt`/`dnf` gèrent dépôts et dépendances.
- `apt-cache policy` et `dnf info` expliquent quelle version sera installée et d'où.
- Dépôt tiers = clé dans `/etc/apt/keyrings` + `signed-by` ; jamais `apt-key`, `trusted=yes` ni `gpgcheck=0`.
- `apt-mark hold` ou `dnf versionlock` figent une version, au prix des correctifs : à documenter.
- Correctifs de sécurité automatiques, puis redémarrage des services (`needrestart`) et du noyau quand c'est requis.
