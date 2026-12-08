---
title: "Lab — Monter son lab gratuit : VMs locales, Killercoda et Codespaces"
description: "Créer deux VMs Ubuntu avec Multipass (ou Vagrant), s'y connecter en SSH, les faire communiquer, prendre des snapshots, puis connaître les plans B gratuits Killercoda et Codespaces."
track: demarrer
order: 5
kind: lab
level: fondamental
duration: 75
objectives:
  - "Créer deux VMs Ubuntu reproductibles avec Multipass et cloud-init"
  - "Se connecter aux VMs en SSH avec sa propre clé et les faire communiquer"
  - "Prendre et restaurer un snapshot pour revenir à un état propre"
  - "Utiliser Killercoda ou Codespaces quand le poste local ne suffit pas"
  - "Nettoyer intégralement son lab pour récupérer l'espace disque"
prerequisites:
  - demarrer/04-lab-poste-de-travail
environment:
  name: "Ton poste avec Multipass (ou VirtualBox + Vagrant), sinon Killercoda"
  url: "https://multipass.run/install"
  note: "Gratuit. Prévois 8 Go de RAM et 20 Go de disque libres. Sans virtualisation possible, fais les étapes 6 et 7 sur Killercoda."
tasks:
  - title: "Installer Multipass et vérifier qu'il fonctionne"
    detail: "multipass version doit répondre sans erreur."
  - title: "Écrire un fichier cloud-init qui injecte ta clé SSH publique"
  - title: "Lancer deux VMs Ubuntu lab1 et lab2"
  - title: "Se connecter en SSH à lab1 et pinguer lab2 par son IP"
  - title: "Prendre un snapshot de lab1, casser la VM, puis la restaurer"
  - title: "Ouvrir un playground Ubuntu Killercoda et y lancer une commande"
  - title: "Documenter le lab dans devops-journey puis savoir tout supprimer"
quiz:
  - q: "Pourquoi injecter sa clé SSH via cloud-init plutôt que de se connecter avec multipass shell ?"
    options: ["multipass shell ne fonctionne pas sous Linux", "Pour travailler comme sur un vrai serveur distant, avec ssh, scp et plus tard Ansible", "Parce que cloud-init accélère la VM", "Pour désactiver le pare-feu"]
    answer: 1
    explain: "multipass shell est pratique, mais les outils de la suite (scp, rsync, Ansible, ProxyJump) passent par SSH. Autant prendre l'habitude dès maintenant."
  - q: "Que fait multipass purge ?"
    options: ["Arrête toutes les VMs", "Supprime définitivement les VMs déjà marquées supprimées avec multipass delete", "Vide le cache des images Ubuntu", "Réinitialise Multipass"]
    answer: 1
    explain: "multipass delete place la VM dans un état « Deleted » encore récupérable avec multipass recover. purge libère réellement le disque."
  - q: "Dans quel état doit être une VM Multipass pour prendre un snapshot ?"
    options: ["En cours d'exécution", "Arrêtée", "Suspendue uniquement", "N'importe lequel"]
    answer: 1
    explain: "Multipass exige que l'instance soit arrêtée (multipass stop) pour créer un snapshot cohérent."
  - q: "Quelle limite faut-il garder en tête avec GitHub Codespaces ?"
    options: ["Il n'y a pas de terminal", "C'est un conteneur avec un quota gratuit mensuel : pas de systemd complet et il faut arrêter le codespace après usage", "Il faut une carte bancaire pour l'ouvrir", "Il ne supporte que Windows"]
    answer: 1
    explain: "Codespaces est parfait pour coder, Git, Docker et Terraform, mais ce n'est pas une VM : systemd, le stockage bloc ou le noyau ne se manipulent pas comme sur un vrai serveur."
sources:
  - title: "Homelab : construire son lab DevOps"
    url: "https://www.stephane-robert.info/docs/homelab/"
    author: "Stéphane Robert"
  - title: "Les labs de Stéphane Robert"
    url: "https://www.stephane-robert.info/labs/"
    author: "Stéphane Robert"
  - title: "Documentation Multipass"
    url: "https://multipass.run/docs"
  - title: "Killercoda — Ubuntu playground"
    url: "https://killercoda.com/playgrounds/scenario/ubuntu"
  - title: "Documentation cloud-init"
    url: "https://cloudinit.readthedocs.io/en/latest/"
videos:
  - title: "Multipass, des VMs Ubuntu en une commande (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+multipass"
    channel: "Xavki"
    lang: fr
  - title: "Vagrant tutorial for beginners (search)"
    url: "https://www.youtube.com/results?search_query=vagrant+virtualbox+tutorial+beginners"
    lang: en
---

## Contexte

La moitié des labs Linux de MechOps demandent de **casser des choses** : remplir un disque, modifier `sshd_config`, ajouter des volumes LVM. Tu ne veux pas faire ça sur ton ordinateur principal. Il te faut des machines jetables, recréables en une commande, et gratuites.

Ce lab met en place trois options, par ordre de préférence :

| Option | Avantages | Limites |
|---|---|---|
| **Multipass** (local) | VMs Ubuntu complètes, rapides, snapshots, gratuites, macOS (Intel et Apple Silicon), Linux, Windows | Consomme la RAM de ton poste |
| **VirtualBox + Vagrant** (local) | Toutes distributions, fichier `Vagrantfile` versionnable | Support Apple Silicon limité, plus lourd |
| **Killercoda** (navigateur) | Zéro installation, vraie VM Ubuntu avec root | Session de durée limitée, tout est perdu à la fin |
| **GitHub Codespaces** (navigateur) | Environnement de dev complet avec Docker | Conteneur et non VM, quota mensuel gratuit |

> [!NOTE]
> Si ton poste a moins de 8 Go de RAM ou si la virtualisation est désactivée (BIOS, poste d'entreprise verrouillé), passe directement à l'étape 6 et fais tous les labs Linux sur Killercoda.

## Étape 1 — Installer Multipass

```bash
# macOS
brew install --cask multipass

# Ubuntu / Debian (et WSL2 n'est PAS supporté : sous Windows, utilise l'installeur Windows)
sudo snap install multipass

# Windows : télécharge l'installeur depuis https://multipass.run/install
# (Hyper-V sur Windows Pro, sinon VirtualBox comme backend)
```

Vérifie :

```bash
multipass version
multipass find        # liste les images disponibles (versions LTS d'Ubuntu notamment)
```

## Étape 2 — Un fichier cloud-init pour injecter ta clé

**cloud-init** est le standard qui configure une VM à son premier démarrage. On l'utilise pour créer un utilisateur avec ta clé SSH publique et installer quelques outils.

```bash
mkdir -p ~/code/devops-journey/labs/homelab && cd ~/code/devops-journey/labs/homelab
cat > cloud-init.yaml <<EOF
#cloud-config
users:
  - default
  - name: devops
    groups: [sudo]
    shell: /bin/bash
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    ssh_authorized_keys:
      - $(cat ~/.ssh/id_ed25519.pub)
package_update: true
packages:
  - curl
  - tree
  - htop
  - net-tools
timezone: Europe/Paris
EOF
cat cloud-init.yaml
```

> [!WARNING]
> Le heredoc n'est **pas** entre guillemets (`<<EOF` et non `<<'EOF'`) pour que `$(cat ...)` soit remplacé par ta clé. Vérifie avec `cat` que la ligne `ssh_authorized_keys` contient bien `ssh-ed25519 AAAA...` et non la commande elle-même.

`NOPASSWD` est acceptable sur une VM de lab jetable, **jamais** sur un serveur réel. On verra `sudoers` proprement dans la piste Linux.

## Étape 3 — Lancer deux VMs

```bash
multipass launch 24.04 --name lab1 --cpus 1 --memory 1G --disk 10G --cloud-init cloud-init.yaml
multipass launch 24.04 --name lab2 --cpus 1 --memory 1G --disk 10G --cloud-init cloud-init.yaml
multipass list
```

Si `24.04` n'est plus proposée par `multipass find`, prends la LTS la plus récente listée (par exemple avec l'alias `lts`). La sortie de `multipass list` ressemble à :

```text
Name    State     IPv4            Image
lab1    Running   192.168.64.5    Ubuntu 24.04 LTS
lab2    Running   192.168.64.6    Ubuntu 24.04 LTS
```

Note les deux adresses IP, elles seront différentes chez toi.

## Étape 4 — SSH et communication entre VMs

```bash
LAB1=$(multipass info lab1 --format csv | tail -1 | cut -d, -f3)
LAB2=$(multipass info lab2 --format csv | tail -1 | cut -d, -f3)
echo "lab1=$LAB1 lab2=$LAB2"

ssh devops@"$LAB1" 'hostname; whoami; cloud-init status'
```

`cloud-init status` doit afficher `status: done`. Si c'est `running`, attends une minute (il installe les paquets).

Ajoute des alias dans `~/.ssh/config` de ton poste pour ne plus manipuler d'IP :

```bash
cat >> ~/.ssh/config <<EOF

Host lab1
  HostName $LAB1
  User devops
Host lab2
  HostName $LAB2
  User devops
EOF
ssh lab1 "ping -c 3 $LAB2"
```

Les deux VMs sont sur le même réseau privé virtuel : le ping doit répondre.

> [!TIP]
> `multipass shell lab1` et `multipass exec lab1 -- commande` restent utiles en dépannage, par exemple si tu as cassé la config SSH de la VM.

## Étape 5 — Snapshots : ton bouton « annuler »

Un snapshot fige l'état du disque. Avant chaque lab destructif, tu en prends un.

```bash
multipass stop lab1
multipass snapshot lab1 --name propre --comment "Ubuntu fraîche + cloud-init"
multipass list --snapshots
multipass start lab1
```

Maintenant, casse quelque chose volontairement :

```bash
ssh lab1 'sudo rm -f /usr/bin/htop && which htop || echo "htop a disparu"'
```

Puis restaure :

```bash
multipass stop lab1
multipass restore lab1.propre --destructive
multipass start lab1
ssh lab1 'which htop'
```

`--destructive` évite que Multipass te propose de sauvegarder l'état courant avant de restaurer.

> [!NOTE]
> Les snapshots nécessitent une version récente de Multipass. Si la commande `snapshot` n'existe pas chez toi, mets Multipass à jour. À défaut, la recette de secours est simple : `multipass delete lab1 && multipass purge`, puis relancer l'étape 3. C'est tout l'intérêt du fichier cloud-init.

## Étape 6 — Plan B dans le navigateur : Killercoda

1. Ouvre [le playground Ubuntu de Killercoda](https://killercoda.com/playgrounds/scenario/ubuntu) et connecte-toi (compte gratuit, GitHub ou Google).
2. Un terminal root sur une VM Ubuntu apparaît. Teste :

```bash
cat /etc/os-release | head -3
nproc; free -h; df -h /
systemctl is-system-running
```

`systemctl` fonctionne : c'est une vraie VM, utilisable pour tous les labs systemd, LVM (avec des disques loop) et SSH de la piste Linux.

> [!CAUTION]
> Une session Killercoda a une **durée limitée** et tout est détruit à la fin. Garde tes scripts et notes dans ton dépôt `devops-journey`, et récupère-les sur la VM avec `git clone` (en HTTPS pour un dépôt public) en début de session.

## Étape 7 — Plan C : GitHub Codespaces

Sur la page GitHub de ton dépôt `devops-journey` : bouton **Code → Codespaces → Create codespace on main**. Un VS Code s'ouvre dans le navigateur avec un terminal Linux.

```bash
cat /etc/os-release | head -2
docker version            # Docker est disponible dans l'image par défaut
ps -p 1 -o comm=          # ce n'est pas systemd : c'est un conteneur
```

Codespaces est idéal pour les pistes Git, Python, Docker, Terraform et pour Kubernetes avec kind. Il ne remplace pas une VM pour systemd ou le stockage.

> [!WARNING]
> Les comptes personnels ont un quota gratuit mensuel d'heures et de stockage. Arrête le codespace quand tu as fini (**Codespaces → Stop**), supprime ceux dont tu n'as plus besoin, et règle le délai d'arrêt automatique au plus court dans tes paramètres GitHub.

## Étape 8 — Documenter et savoir nettoyer

Enregistre ton lab dans ton dépôt :

```bash
cd ~/code/devops-journey/labs/homelab
cat > README.md <<'EOF'
# Homelab Multipass

Recréer le lab :

    multipass launch 24.04 --name lab1 --cpus 1 --memory 1G --disk 10G --cloud-init cloud-init.yaml
    multipass launch 24.04 --name lab2 --cpus 1 --memory 1G --disk 10G --cloud-init cloud-init.yaml

Détruire le lab :

    multipass delete lab1 lab2 && multipass purge
EOF
git add . && git commit -m "labs: homelab multipass reproductible" && git push
```

La clé publique dans `cloud-init.yaml` n'est pas un secret, tu peux la publier. Ne commit jamais une clé **privée**.

Quand tu veux libérer la RAM sans tout perdre : `multipass stop --all`. Pour tout détruire :

```bash
multipass delete --all
multipass purge
multipass list          # doit afficher "No instances found."
```

Pense à retirer les blocs `Host lab1` et `Host lab2` de `~/.ssh/config`, et les anciennes empreintes avec `ssh-keygen -R <ip>`, car une nouvelle VM réutilisant la même IP aura une autre clé d'hôte.

## Vérification

Avant le nettoyage final, ces commandes prouvent que le lab est prêt :

```bash
multipass list                          # lab1 et lab2 en état Running
multipass list --snapshots              # le snapshot "propre" de lab1
ssh lab1 'hostname && cloud-init status' # lab1 / status: done
ssh lab2 'sudo -n true && echo sudo-ok'  # sudo-ok
ssh lab1 "ping -c1 -W2 $(ssh lab2 hostname -I | awk '{print $1}') >/dev/null && echo reseau-ok"
```

<details>
<summary>Dépannage : « launch failed: timed out waiting for response »</summary>

1. Le premier lancement télécharge l'image : relance la commande, elle reprend souvent.
2. Sur macOS, un VPN d'entreprise ou un pare-feu bloque parfois le réseau des VMs : désactive-le le temps du test.
3. Consulte les logs : `multipass info lab1` puis, sur Linux, `journalctl -u snap.multipass.multipassd -n 50`.
4. Dernier recours : `multipass delete lab1 && multipass purge` puis relance.

</details>

<details>
<summary>Dépannage : « Permission denied (publickey) » en SSH</summary>

1. Vérifie le fichier : `multipass exec lab1 -- sudo cat /home/devops/.ssh/authorized_keys`. S'il est vide, ta clé n'était pas dans `cloud-init.yaml`.
2. cloud-init ne s'exécute qu'au **premier** démarrage : corrige le fichier, supprime et recrée la VM.
3. Vérifie que tu te connectes bien avec l'utilisateur `devops` et non `ubuntu`.

</details>

<details>
<summary>Alternative complète : VirtualBox + Vagrant</summary>

Installe [VirtualBox](https://www.virtualbox.org/) et [Vagrant](https://developer.hashicorp.com/vagrant/install), puis crée ce `Vagrantfile` :

```ruby
Vagrant.configure("2") do |config|
  config.vm.box = "bento/ubuntu-24.04"
  %w[lab1 lab2].each_with_index do |name, i|
    config.vm.define name do |node|
      node.vm.hostname = name
      node.vm.network "private_network", ip: "192.168.56.#{11 + i}"
      node.vm.provider "virtualbox" do |vb|
        vb.memory = 1024
        vb.cpus = 1
      end
    end
  end
end
```

```bash
vagrant up
vagrant ssh lab1 -c "ping -c 3 192.168.56.12"
vagrant snapshot save lab1 propre
vagrant snapshot restore lab1 propre
vagrant destroy -f
```

`vagrant ssh-config >> ~/.ssh/config` génère les alias SSH. Sur Mac Apple Silicon, préfère Multipass.

</details>

## Pour aller plus loin

- Ajoute une troisième VM et un script `up.sh` / `down.sh` qui crée et détruit tout le lab.
- Lis la doc cloud-init sur `write_files` et `runcmd` pour préconfigurer davantage tes VMs.
- Explore les idées de homelab de Stéphane Robert (Proxmox, Incus) quand tu auras une machine dédiée.
