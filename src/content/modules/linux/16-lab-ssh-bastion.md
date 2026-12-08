---
title: "Lab — Bastion SSH, serveur privé, sshd durci et fail2ban"
description: "Mettre en place l'architecture d'accès classique d'une infra : un bastion durci comme unique point d'entrée, un serveur privé qui n'accepte que le bastion, ProxyJump, tunnel vers un service interne et fail2ban."
track: linux
order: 16
kind: lab
level: avance
duration: 90
objectives:
  - "Configurer son client SSH pour atteindre un serveur privé via ProxyJump"
  - "Restreindre un serveur pour qu'il n'accepte SSH que depuis le bastion"
  - "Durcir le sshd du bastion et limiter les relais autorisés avec PermitOpen"
  - "Accéder à un service interne par un tunnel local à travers le bastion"
  - "Bloquer automatiquement les attaques par force brute avec fail2ban"
prerequisites:
  - linux/15-ssh
  - demarrer/05-lab-homelab-gratuit
environment:
  name: "Deux VMs Multipass lab1 (bastion) et lab2 (privé) du lab homelab"
  url: "https://multipass.run/install"
  note: "Gratuit. Sans Multipass, utilise Vagrant (voir le lab homelab) ou le playground Kubernetes de Killercoda, qui fournit deux nœuds Ubuntu."
tasks:
  - title: "Configurer les alias bastion et prive avec ProxyJump dans ~/.ssh/config"
  - title: "Restreindre prive : SSH accepté uniquement depuis l'IP du bastion"
  - title: "Durcir le sshd du bastion (AllowGroups, pas de mot de passe, PermitOpen)"
  - title: "Ouvrir un tunnel local vers un service qui n'écoute que sur localhost de prive"
  - title: "Installer fail2ban sur le bastion et provoquer un bannissement"
  - title: "Valider l'ensemble avec les commandes de vérification"
quiz:
  - q: "Sur le bastion, PermitOpen lab2:22 est configuré. Que se passe-t-il si un utilisateur tente ssh -L 8080:intranet:80 bastion ?"
    options: ["Le tunnel fonctionne", "La connexion SSH est acceptée mais l'ouverture du canal vers intranet:80 est refusée (administratively prohibited)", "Le bastion redémarre", "L'utilisateur est banni par fail2ban"]
    answer: 1
    explain: "PermitOpen limite les destinations des relais TCP (tunnels locaux et ProxyJump). Le bastion ne peut servir qu'à atteindre le port SSH du serveur privé."
  - q: "Dans sshd_config, que signifie AllowUsers devops@192.168.64.5 ?"
    options: ["devops peut se connecter depuis n'importe où", "devops ne peut se connecter que depuis l'adresse 192.168.64.5", "Seul 192.168.64.5 peut héberger devops", "La règle est ignorée"]
    answer: 1
    explain: "Le motif user@host restreint l'origine de la connexion. Tout utilisateur non listé dans AllowUsers est refusé."
  - q: "Pourquoi lancer l'attaque de test fail2ban depuis lab2 plutôt que depuis ton poste ?"
    options: ["lab2 est plus rapide", "Pour ne pas bannir l'IP de ton propre poste et perdre l'accès au bastion", "fail2ban ignore les IP privées", "Ton poste n'a pas SSH"]
    answer: 1
    explain: "fail2ban bannit l'adresse source. Tester depuis son propre poste est le meilleur moyen de se verrouiller dehors. En production, ajoute tes IP d'administration à ignoreip."
sources:
  - title: "SSH : administration et sécurisation"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/exploiter/ssh/"
    author: "Stéphane Robert"
  - title: "Homelab : construire son lab DevOps"
    url: "https://www.stephane-robert.info/docs/homelab/"
    author: "Stéphane Robert"
  - title: "man 5 sshd_config"
    url: "https://man.openbsd.org/sshd_config"
  - title: "fail2ban (dépôt officiel)"
    url: "https://github.com/fail2ban/fail2ban"
videos:
  - title: "Bastion SSH et ProxyJump (recherche)"
    url: "https://www.youtube.com/results?search_query=bastion+ssh+proxyjump+tuto"
    lang: fr
  - title: "fail2ban setup SSH (search)"
    url: "https://www.youtube.com/results?search_query=fail2ban+ssh+setup+ubuntu"
    lang: en
---

## Contexte

Dans une infrastructure sérieuse, les serveurs applicatifs ne sont **pas** joignables en SSH depuis Internet. Un seul point d'entrée, le **bastion**, est exposé et fortement durci. Les administrateurs passent par lui avec ProxyJump, et c'est sur lui qu'on concentre la surveillance.

Architecture du lab :

```text
 Ton poste ──SSH──▶ lab1 = bastion ──SSH (port 22 seulement)──▶ lab2 = prive
                    durci, fail2ban                              n'accepte que le bastion
                                                                 service web sur 127.0.0.1:8000
```

On réutilise les VMs `lab1` et `lab2` du lab homelab, avec l'utilisateur `devops` et ta clé injectée par cloud-init. Le compte `ubuntu` de Multipass reste autorisé partout : c'est ta **porte de secours** via `multipass shell`.

> [!IMPORTANT]
> Avant de commencer : `multipass stop lab1 lab2`, puis `multipass snapshot lab1 --name avant-bastion` et `multipass snapshot lab2 --name avant-bastion`, puis `multipass start lab1 lab2`. Si tu te verrouilles dehors, `multipass shell lab1` ou une restauration de snapshot te sauvent.

## Étape 1 — Client SSH et ProxyJump

Sur **ton poste** :

```bash
multipass start lab1 lab2
LAB1=$(multipass info lab1 --format csv | tail -1 | cut -d, -f3)
LAB2=$(multipass info lab2 --format csv | tail -1 | cut -d, -f3)
echo "bastion=$LAB1 prive=$LAB2"
```

Édite `~/.ssh/config` : retire les anciens blocs `lab1`/`lab2` du lab homelab s'ils existent, et ajoute (avec tes IP) :

```text
Host bastion
    HostName 192.168.64.5
    User devops
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes

Host prive
    HostName 192.168.64.6
    User devops
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes
    ProxyJump bastion
```

```bash
ssh bastion hostname                  # lab1
ssh prive hostname                    # lab2, via le bastion
ssh prive 'echo $SSH_CONNECTION'      # la 1re IP doit être celle du BASTION, pas de ton poste
```

`SSH_CONNECTION` contient « IP client, port client, IP serveur, port serveur ». Vu de `prive`, le client est le bastion : la preuve que tu passes bien par lui.

## Étape 2 — Le serveur privé n'accepte que le bastion

Sur `prive`, on crée un drop-in de durcissement. Remplace `IP_BASTION` par l'IP de lab1 :

```bash
ssh prive
sudo tee /etc/ssh/sshd_config.d/10-prive.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
AuthenticationMethods publickey
MaxAuthTries 3
LoginGraceTime 30
# devops uniquement depuis le bastion ; ubuntu = porte de secours Multipass
AllowUsers devops@IP_BASTION ubuntu
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding local
EOF
sudo sed -i "s/IP_BASTION/$(echo $SSH_CONNECTION | awk '{print $1}')/" /etc/ssh/sshd_config.d/10-prive.conf
grep AllowUsers /etc/ssh/sshd_config.d/10-prive.conf
sudo sshd -t && sudo systemctl restart ssh
```

Le `sed` utilise l'IP vue dans `SSH_CONNECTION` : comme tu es arrivé par le bastion, c'est bien la sienne. Vérifie la ligne affichée. Un redémarrage de `ssh` ne coupe pas les sessions existantes.

**Sans fermer cette session**, depuis un autre terminal de ton poste :

```bash
ssh prive hostname                                    # via le bastion : OK
ssh -o ProxyJump=none devops@"$LAB2" hostname         # direct : doit être REFUSÉ
```

Le second essai échoue avec `Permission denied (publickey)` : la clé est bonne, mais l'origine n'est pas autorisée. Côté `prive`, `sudo journalctl -u ssh -n 5` montre la raison (`not allowed because not listed in AllowUsers`).

> [!NOTE]
> Ici la restriction est faite par sshd. En production, on la double au niveau **réseau** : pare-feu local (nftables, ufw) et surtout groupes de sécurité du cloud, pour que le port 22 de `prive` ne soit même pas joignable autrement que depuis le bastion.

## Étape 3 — Durcir le bastion

Sur le bastion, on autorise uniquement un groupe, on interdit tout sauf la clé, et on limite les relais au port SSH du serveur privé.

```bash
ssh bastion
sudo groupadd -f ssh-users
sudo usermod -aG ssh-users devops
sudo usermod -aG ssh-users ubuntu            # porte de secours Multipass
sudo tee /etc/ssh/sshd_config.d/10-bastion.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
AuthenticationMethods publickey
MaxAuthTries 3
LoginGraceTime 30
MaxSessions 4
AllowGroups ssh-users
X11Forwarding no
AllowAgentForwarding no
# Indispensable pour ProxyJump, mais limité au SSH du serveur privé
AllowTcpForwarding yes
PermitOpen IP_PRIVE:22
ClientAliveInterval 300
ClientAliveCountMax 2
EOF
```

Remplace `IP_PRIVE` par l'IP de lab2 (par exemple avec `sudo sed -i 's/IP_PRIVE/192.168.64.6/' /etc/ssh/sshd_config.d/10-bastion.conf`), puis :

```bash
sudo sshd -t && sudo systemctl restart ssh
sudo sshd -T | grep -Ei '^(permitrootlogin|passwordauthentication|allowgroups|permitopen|allowtcpforwarding) '
```

Depuis ton poste, **dans un nouveau terminal** :

```bash
ssh bastion hostname                       # OK
ssh prive hostname                         # OK : relais vers IP_PRIVE:22 autorisé
ssh -W 1.1.1.1:443 bastion                 # relais vers une autre destination : REFUSÉ
```

La dernière commande affiche `open failed: administratively prohibited`. Le bastion ne peut pas servir de rebond vers autre chose que le serveur privé.

## Étape 4 — Tunnel vers un service interne

Sur `prive`, lance un service web qui n'écoute que sur **localhost** : il est invisible depuis le réseau.

```bash
ssh prive
mkdir -p ~/site && echo "<h1>Service interne de $(hostname)</h1>" > ~/site/index.html
cd ~/site && nohup python3 -m http.server 8000 --bind 127.0.0.1 > /tmp/http.log 2>&1 &
ss -tlnp | grep 8000                       # 127.0.0.1:8000 seulement
exit
```

Depuis ton poste :

```bash
curl -s --max-time 3 "http://$LAB2:8000" || echo "Inaccessible directement : normal"
ssh -f -N -L 8000:127.0.0.1:8000 prive     # tunnel local, à travers le bastion
curl -s http://localhost:8000
```

Le tunnel fonctionne car `prive` autorise `AllowTcpForwarding local` et la destination `127.0.0.1:8000` est résolue **sur prive**. Ferme le tunnel :

```bash
pkill -f "ssh -f -N -L 8000"
```

## Étape 5 — fail2ban sur le bastion

```bash
ssh bastion
sudo apt update && sudo apt install -y fail2ban
sudo tee /etc/fail2ban/jail.d/sshd.local >/dev/null <<'EOF'
[sshd]
enabled  = true
backend  = systemd
maxretry = 3
findtime = 10m
bantime  = 15m
ignoreip = 127.0.0.1/8 ::1
EOF
sudo systemctl enable --now fail2ban
sudo systemctl restart fail2ban
sudo fail2ban-client status sshd
```

On ne modifie jamais `jail.conf` (écrasé par les mises à jour) : les surcharges vont dans `jail.d/*.local`. En production, ajoute l'IP de ton poste ou de ton VPN d'administration à `ignoreip`.

Simule une attaque **depuis lab2** (pour ne pas bannir ton poste), via la porte de secours Multipass :

```bash
multipass exec lab2 -- bash -c 'for i in 1 2 3 4 5; do ssh -o BatchMode=yes -o StrictHostKeyChecking=no -o ConnectTimeout=3 pirate@'"$LAB1"' true; done'
ssh bastion 'sudo fail2ban-client status sshd'
```

`Currently banned: 1` et l'IP de lab2 dans `Banned IP list`. Regarde la règle de pare-feu créée et les logs :

```bash
ssh bastion 'sudo nft list ruleset 2>/dev/null | grep -A3 -i f2b || sudo iptables -S | grep -i f2b'
ssh bastion 'sudo grep -E "Ban|Found" /var/log/fail2ban.log | tail -5'
```

Lève le bannissement pour pouvoir continuer :

```bash
ssh bastion "sudo fail2ban-client set sshd unbanip $LAB2"
```

## Vérification

Depuis ton poste :

```bash
ssh prive 'echo OK-via-bastion'                                   # OK-via-bastion
ssh -o ProxyJump=none -o BatchMode=yes devops@"$LAB2" true; echo "direct: code $?"   # code 255 (refusé)
ssh -W 1.1.1.1:443 bastion </dev/null 2>&1 | grep -q prohibited && echo "PermitOpen OK"
ssh bastion 'sudo sshd -T | grep -E "^(permitrootlogin|passwordauthentication) "'      # no / no
ssh bastion 'sudo fail2ban-client status sshd | grep -E "Total (failed|banned)"'
ssh prive 'sudo sshd -T | grep -i ^allowusers'                    # devops@IP_BASTION et ubuntu
```

<details>
<summary>Dépannage : je me suis verrouillé dehors</summary>

1. `multipass shell lab1` (ou `lab2`) : le compte `ubuntu` est autorisé partout dans ce lab.
2. Corrige le drop-in dans `/etc/ssh/sshd_config.d/`, puis `sudo sshd -t && sudo systemctl restart ssh`.
3. Si `ubuntu` est lui aussi bloqué (oubli dans `ssh-users`, faute de frappe dans `AllowUsers`) : `multipass stop lab1 && multipass restore lab1.avant-bastion --destructive && multipass start lab1`.

</details>

<details>
<summary>Dépannage : ssh prive échoue avec « channel 0: open failed: administratively prohibited »</summary>

La valeur de `PermitOpen` sur le bastion ne correspond pas à la destination demandée. `ProxyJump` demande au bastion d'ouvrir `HostName:22` tel qu'écrit dans ton `~/.ssh/config` : si tu as mis un nom d'hôte côté client et une IP dans `PermitOpen` (ou l'inverse), la comparaison échoue. Utilise la même IP des deux côtés.

</details>

<details>
<summary>Dépannage : fail2ban ne bannit rien</summary>

1. `sudo fail2ban-client status sshd` : le filtre voit-il des échecs (`Total failed`) ?
2. Vérifie que les tentatives arrivent bien dans le journal : `sudo journalctl -u ssh -n 20` doit montrer `Invalid user pirate`.
3. `sudo fail2ban-client -d` affiche la configuration effective ; `backend = systemd` doit apparaître pour la jail `sshd`.
4. Consulte `/var/log/fail2ban.log` pour une erreur au démarrage.

</details>

Nettoyage : `pkill -f http.server` sur prive, ou restaure les snapshots `avant-bastion` des deux VMs.

## Pour aller plus loin

- Ajoute un pare-feu nftables sur `prive` qui n'accepte le port 22 que depuis le bastion et le réseau de gestion de Multipass.
- Active le journal des commandes sur le bastion (`auditd` avec une règle sur `execve`) et transfère-le vers un collecteur.
- Remplace les clés par des **certificats SSH** signés par une CA (`ssh-keygen -s`, `TrustedUserCAKeys`) valables 8 heures.
- Passe `ssh-audit` sur le bastion et supprime les algorithmes signalés comme faibles.
- Versionne tes drop-in dans `devops-journey/labs/linux-16-bastion/` : ils deviendront un rôle Ansible.
