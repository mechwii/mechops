---
title: "SSH en profondeur : clés, config client, agent, bastion, tunnels et durcissement"
description: "Utiliser SSH comme un administrateur : authentification par clé, fichier ssh_config, agent et forwarding, ProxyJump via un bastion, tunnels local et distant, transferts scp et rsync, et durcissement de sshd."
track: linux
order: 15
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Expliquer l'échange de clés, la vérification de l'hôte et l'authentification par clé"
  - "Organiser ses connexions dans ~/.ssh/config avec alias et ProxyJump"
  - "Créer des tunnels local, distant et dynamique pour atteindre un service privé"
  - "Transférer des fichiers efficacement avec scp et rsync"
  - "Durcir sshd et valider la configuration sans se verrouiller dehors"
prerequisites:
  - linux/04-utilisateurs-groupes
  - demarrer/04-lab-poste-de-travail
sources:
  - title: "SSH : administration et sécurisation"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/exploiter/ssh/"
    author: "Stéphane Robert"
  - title: "Exploitation des serveurs Linux"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/parcours/"
    author: "Stéphane Robert"
  - title: "OpenSSH manual pages"
    url: "https://www.openssh.com/manual.html"
  - title: "ANSSI — Recommandations pour un usage sécurisé d'OpenSSH"
    url: "https://cyber.gouv.fr/publications/usage-securise-dopenssh"
videos:
  - title: "SSH : clés, config et tunnels (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+ssh+cl%C3%A9s+tunnel"
    channel: "Xavki"
    lang: fr
  - title: "SSH ProxyJump and tunneling explained (search)"
    url: "https://www.youtube.com/results?search_query=ssh+proxyjump+port+forwarding+explained"
    lang: en
quiz:
  - q: "Au premier contact, SSH affiche l'empreinte de la clé du serveur et demande confirmation. Que protège cette étape ?"
    options: ["Ta clé privée", "Contre une attaque de l'homme du milieu : tu vérifies que tu parles au bon serveur avant d'y envoyer quoi que ce soit", "Contre le brute force", "Rien, c'est cosmétique"]
    answer: 1
    explain: "L'empreinte est ensuite enregistrée dans known_hosts. Un changement inattendu (« REMOTE HOST IDENTIFICATION HAS CHANGED ») doit être investigué, pas contourné."
  - q: "Pourquoi préférer ProxyJump à ForwardAgent pour passer par un bastion ?"
    options: ["ProxyJump est plus rapide", "Avec ProxyJump, la connexion vers la cible est chiffrée de bout en bout depuis ton poste et le bastion ne peut pas utiliser ton agent ; avec ForwardAgent, root sur le bastion peut utiliser tes clés", "ForwardAgent ne fonctionne pas avec ed25519", "ProxyJump ne nécessite pas de clé"]
    answer: 1
    explain: "Le bastion ne fait que relayer un flux TCP chiffré. Ta clé privée et ton agent restent sur ton poste."
  - q: "Que fait ssh -L 5433:db.interne:5432 bastion ?"
    options: ["Ouvre le port 5432 du bastion sur Internet", "Écoute sur le port 5433 de ton poste et relaie vers db.interne:5432 en passant par le bastion", "Copie la base de données", "Redirige le port 5433 du serveur vers ton poste"]
    answer: 1
    explain: "Tunnel local : localhost:5433 sur ton poste devient un accès à la base privée, vue depuis le bastion."
  - q: "Après avoir modifié sshd_config, quelle séquence est la plus sûre ?"
    options: ["Redémarrer sshd et fermer sa session", "sshd -t pour valider, recharger le service, puis tester une NOUVELLE connexion sans fermer la session actuelle", "Redémarrer le serveur", "Supprimer known_hosts"]
    answer: 1
    explain: "Les sessions existantes survivent à un rechargement. Tant que la nouvelle connexion n'a pas réussi, garde l'ancienne ouverte pour pouvoir corriger."
---

## Le problème de départ

SSH est la porte d'entrée de tous tes serveurs, et donc la cible numéro un des attaquants : un serveur exposé sur Internet reçoit des tentatives de connexion dans les minutes qui suivent sa création. C'est aussi ton outil quotidien : connexion, transfert de fichiers, accès à des bases privées, Ansible. Bien le maîtriser te fait gagner du temps **et** ferme des portes.

## Comment fonctionne une connexion SSH

```text
 Client                                              Serveur (sshd)
   │ 1. Négociation des algorithmes                     │
   │ 2. Échange de clés (ECDH) ──▶ clé de session        │
   │ 3. Le serveur prouve son identité avec sa CLÉ D'HÔTE│
   │    → le client compare avec ~/.ssh/known_hosts      │
   │ 4. Authentification de l'utilisateur :              │
   │    le client signe un défi avec sa CLÉ PRIVÉE       │
   │    → le serveur vérifie avec ~/.ssh/authorized_keys │
   │ 5. Canal chiffré : shell, commandes, tunnels        │
```

Deux paires de clés sont en jeu :

- la **clé d'hôte** du serveur (`/etc/ssh/ssh_host_ed25519_key`), qui prouve que tu parles au bon serveur ;
- **ta clé utilisateur** (`~/.ssh/id_ed25519`), qui prouve qui tu es.

La clé privée ne quitte jamais ton poste : seule une **signature** est envoyée.

### known_hosts et le message qui fait peur

```text
@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @
@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
```

Cause légitime : le serveur a été réinstallé ou une nouvelle VM a récupéré la même IP. Cause malveillante : interception. Vérifie l'empreinte par un autre canal (console du cloud, `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` sur le serveur), puis retire l'ancienne entrée proprement :

```bash
ssh-keygen -R 192.168.64.5
```

> [!CAUTION]
> `StrictHostKeyChecking no` et `UserKnownHostsFile /dev/null` désactivent cette protection. On les voit dans des scripts et des tutoriels : ne les utilise que sur des VMs jetables de lab, jamais sur une infrastructure réelle. En CI, pré-remplis `known_hosts` avec `ssh-keyscan` dont tu as vérifié la sortie.

## Les clés utilisateur

```bash
ssh-keygen -t ed25519 -C "alice@laptop-2026" -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519.pub alice@serveur     # ajoute la clé à authorized_keys
ssh-keygen -lf ~/.ssh/id_ed25519.pub                   # empreinte
ssh-keygen -p -f ~/.ssh/id_ed25519                     # changer la passphrase
```

Droits exigés (sinon sshd **ignore** la clé, sans message clair côté client) :

```bash
chmod 700 ~/.ssh
chmod 600 ~/.ssh/id_ed25519 ~/.ssh/authorized_keys ~/.ssh/config
chmod 644 ~/.ssh/id_ed25519.pub
```

Une ligne d'`authorized_keys` peut être **restreinte** par des options :

```text
from="10.0.0.0/8",no-agent-forwarding,no-port-forwarding,command="/usr/local/bin/backup-receive" ssh-ed25519 AAAA... backup@nas
```

Cette clé ne peut se connecter que depuis le réseau interne et n'exécute qu'une seule commande, quoi que demande le client : idéal pour une sauvegarde automatisée.

> [!TIP]
> Pour aller plus loin, les **clés matérielles FIDO2** (`ssh-keygen -t ed25519-sk`) exigent la présence physique d'une clé de sécurité, et les **certificats SSH** (`ssh-keygen -s`) remplacent la gestion de milliers de lignes `authorized_keys` par une autorité de certification. Des outils comme Teleport, HashiCorp Vault ou Smallstep s'appuient dessus.

## L'agent SSH

L'agent garde tes clés déchiffrées en mémoire : tu tapes la passphrase une fois par session.

```bash
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/id_ed25519
ssh-add -l                    # clés chargées
ssh-add -t 4h ~/.ssh/id_ed25519   # expiration automatique
ssh-add -D                    # tout décharger
```

Le **forwarding d'agent** (`ssh -A`, `ForwardAgent yes`) rend ton agent utilisable depuis le serveur distant. Pratique, mais **root sur ce serveur peut alors utiliser tes clés** tant que tu es connecté. À éviter : `ProxyJump` résout la plupart des cas d'usage sans ce risque.

## ~/.ssh/config : arrête de taper des options

```text
# Valeurs par défaut pour tous les hôtes
Host *
    AddKeysToAgent yes
    IdentitiesOnly yes
    ServerAliveInterval 30
    ServerAliveCountMax 3

Host bastion
    HostName 203.0.113.10
    User alice
    IdentityFile ~/.ssh/id_ed25519

Host app-* db-*
    User alice
    ProxyJump bastion
    IdentityFile ~/.ssh/id_ed25519

Host app-1
    HostName 10.0.1.11
Host db-1
    HostName 10.0.2.21
```

Le premier bloc qui définit une option l'emporte : mets les blocs spécifiques **avant** `Host *` si tu veux qu'ils prennent le dessus sur les valeurs générales. `IdentitiesOnly yes` évite que le client présente toutes les clés de l'agent les unes après les autres, ce qui peut faire échouer la connexion sur un serveur qui limite le nombre d'essais (`MaxAuthTries`).

```bash
ssh -G db-1 | grep -Ei '^(hostname|user|proxyjump|identityfile) '   # configuration effective
ssh db-1                                                          # passe par le bastion automatiquement
```

## Bastion et ProxyJump

Un **bastion** (*jump host*) est le seul serveur exposé ; les autres n'acceptent SSH que depuis lui.

```text
 Poste ──SSH──▶ bastion (IP publique) ──SSH──▶ app-1, db-1 (réseau privé)
         └────────── chiffré de bout en bout jusqu'à la cible ──────────┘
```

```bash
ssh -J alice@203.0.113.10 alice@10.0.1.11          # en ligne de commande
ssh -J bastion1,bastion2 cible                     # plusieurs sauts
```

Avec `ProxyJump`, ton client ouvre une connexion vers le bastion, lui demande un simple relais TCP vers la cible, puis négocie **une seconde session SSH directement avec la cible** à travers ce relais. Le bastion ne voit qu'un flux chiffré et n'a jamais accès à ta clé. Sur le bastion, on peut donc interdire le shell aux utilisateurs et n'autoriser que le relais.

## Tunnels

| Type | Option | Usage |
|---|---|---|
| Local | `-L port_local:cible:port` | Accéder depuis ton poste à un service privé (base, interface web d'admin) |
| Distant | `-R port_distant:cible:port` | Exposer un service de ton poste sur le serveur (démo, webhook) |
| Dynamique | `-D port` | Proxy SOCKS : naviguer « depuis » le serveur |

```bash
# Base PostgreSQL privée, accessible sur localhost:5433 depuis ton poste
ssh -N -L 5433:10.0.2.21:5432 bastion
psql -h localhost -p 5433 -U app

# Grafana interne dans ton navigateur
ssh -N -L 3000:localhost:3000 app-1          # puis http://localhost:3000

# Proxy SOCKS
ssh -N -D 1080 bastion
```

`-N` n'ouvre pas de shell, `-f` passe en arrière-plan. Par défaut, un tunnel local n'écoute que sur `127.0.0.1` : c'est voulu.

## Transférer des fichiers

```bash
scp rapport.pdf app-1:/tmp/                 # copie simple (utilise le protocole SFTP sur les OpenSSH récents)
scp -r app-1:/var/log/nginx ./logs-app1/    # récursif, du serveur vers le poste
rsync -avz --progress ./site/ app-1:/srv/site/          # synchronisation incrémentale
rsync -avz --delete --dry-run ./site/ app-1:/srv/site/  # TOUJOURS simuler avant --delete
rsync -a -e "ssh -J bastion" ./data/ db-1:/srv/import/   # à travers le bastion
sftp app-1                                  # session interactive
```

Attention à la barre oblique finale avec rsync : `./site/` copie le **contenu** de `site`, `./site` copie le **dossier** lui-même. `rsync` ne retransfère que les différences et reprend après une coupure : pour plus de quelques fichiers, c'est l'outil à utiliser.

## Durcir sshd

Les réglages vont dans un drop-in, pour survivre aux mises à jour du paquet (Ubuntu et Debian incluent `/etc/ssh/sshd_config.d/*.conf` en tête du fichier principal, et la première valeur lue l'emporte) :

```text
# /etc/ssh/sshd_config.d/10-hardening.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
MaxAuthTries 3
LoginGraceTime 30
AllowGroups ssh-users
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
```

Sur un bastion, on autorisera `AllowTcpForwarding yes` (nécessaire à ProxyJump) mais on peut restreindre la destination avec `PermitOpen`.

### Appliquer sans se verrouiller dehors

```bash
sudo groupadd -f ssh-users && sudo usermod -aG ssh-users "$USER"   # AVANT d'activer AllowGroups
sudo sshd -t                           # valide la syntaxe : aucune sortie = OK
sudo sshd -T | grep -Ei 'permitrootlogin|passwordauthentication|allowgroups'   # configuration effective
sudo systemctl reload ssh              # "sshd" sur RHEL
# NE FERME PAS cette session. Dans un AUTRE terminal :
ssh -v serveur
```

> [!IMPORTANT]
> Règle d'or : **garde ta session ouverte** jusqu'à ce qu'une nouvelle connexion ait réussi. Si quelque chose est cassé, tu corriges depuis la session existante. Sur le cloud, sache aussi où trouver la console série ou la console web de secours.

Autres mesures complémentaires :

- **fail2ban** bannit temporairement les IP qui accumulent les échecs (tu le mettras en place dans le lab suivant) ;
- un **pare-feu** (ufw, nftables, security groups cloud) qui n'ouvre SSH qu'à des IP connues ou au seul bastion ;
- changer le port réduit le bruit dans les logs, mais **n'est pas** une mesure de sécurité en soi ;
- l'outil `ssh-audit` évalue les algorithmes proposés par un serveur.

### Déboguer une connexion qui échoue

```bash
ssh -vvv app-1                             # côté client : quelles clés sont proposées, où ça s'arrête
sudo journalctl -u ssh -f                  # côté serveur ("sshd" sur RHEL)
sudo grep sshd /var/log/auth.log | tail    # "Authentication refused: bad ownership or modes" = droits ~/.ssh
```

## À retenir

- Clé d'hôte (known_hosts) = le serveur prouve son identité ; clé utilisateur (authorized_keys) = tu prouves la tienne.
- `~/.ssh/config` avec alias, `IdentitiesOnly` et `ProxyJump` : préfère ProxyJump à l'agent forwarding.
- Tunnels : `-L` pour atteindre un service privé, `-R` pour exposer, `-D` pour un proxy SOCKS ; rsync pour transférer.
- Durcissement : pas de root, pas de mot de passe, `AllowGroups`, drop-in dans `sshd_config.d`, puis `sshd -t`.
- Jamais de modification SSH sans une session de secours ouverte et un test de nouvelle connexion.
