---
title: "Lab — Préparer son poste de travail"
description: "Installer un terminal correct, un éditeur, Git, et générer ses clés SSH reliées à GitHub. Le socle de tous les labs suivants."
track: demarrer
order: 4
kind: lab
level: fondamental
duration: 60
objectives:
  - "Disposer d'un terminal Unix (macOS, Linux ou WSL2)"
  - "Installer et configurer Git et VS Code"
  - "Générer une clé SSH ed25519 et l'enregistrer sur GitHub"
  - "Créer son dépôt de travail devops-journey"
prerequisites:
  - demarrer/01-culture-devops
environment:
  name: "Ton propre poste (macOS, Linux ou Windows + WSL2)"
  note: "Aucun coût. Sous Windows, WSL2 est obligatoire pour suivre les labs."
tasks:
  - title: "Ouvrir un terminal Unix fonctionnel"
    detail: "macOS : Terminal ou iTerm2. Windows : WSL2 + Ubuntu. Linux : ton terminal habituel."
  - title: "Installer Git et configurer user.name / user.email"
  - title: "Installer VS Code avec les extensions YAML, Docker, Remote-SSH"
  - title: "Générer une clé SSH ed25519 protégée par une passphrase"
  - title: "Ajouter la clé publique sur GitHub et tester `ssh -T git@github.com`"
  - title: "Créer le dépôt `devops-journey` et y pousser un README"
quiz:
  - q: "Quel fichier faut-il partager avec GitHub ?"
    options: ["~/.ssh/id_ed25519", "~/.ssh/id_ed25519.pub", "~/.ssh/known_hosts", "~/.ssh/config"]
    answer: 1
    explain: "Seule la clé publique (.pub) se partage. La clé privée ne quitte jamais ta machine."
  - q: "Pourquoi préférer ed25519 à RSA 2048 ?"
    options: ["C'est plus coloré", "Clés courtes, rapides et sûres par défaut", "GitHub refuse RSA", "Ça évite la passphrase"]
    answer: 1
    explain: "ed25519 offre une sécurité élevée avec des clés courtes et des opérations rapides. RSA reste accepté, mais il faut au moins 3072 bits."
sources:
  - title: "Pro Git (livre gratuit, en français)"
    url: "https://git-scm.com/book/fr/v2"
  - title: "GitHub Docs — Connecting with SSH"
    url: "https://docs.github.com/en/authentication/connecting-to-github-with-ssh"
  - title: "Microsoft — Installer WSL"
    url: "https://learn.microsoft.com/fr-fr/windows/wsl/install"
videos:
  - title: "Configurer une clé SSH pour GitHub (recherche)"
    url: "https://www.youtube.com/results?search_query=cl%C3%A9+ssh+github+tutoriel"
    lang: fr
---

## Contexte

Tous les labs de MechOps se font **dans un terminal Unix**. Ce lab installe ce socle une fois pour toutes. Compte une heure, et ne saute aucune étape : une mauvaise configuration de Git ou de SSH te coûtera bien plus de temps plus tard.

> [!NOTE]
> Coche les tâches à droite au fur et à mesure. Ta progression est enregistrée automatiquement.

## Étape 1 — Un terminal Unix

**macOS** : le Terminal intégré suffit. Installe [Homebrew](https://brew.sh), le gestionnaire de paquets de référence :

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew --version
```

**Windows** : ouvre PowerShell **en administrateur** :

```powershell
wsl --install -d Ubuntu
```

Redémarre, puis ouvre « Ubuntu » depuis le menu Démarrer. **Tous les labs se font dans WSL, pas dans PowerShell.**

**Linux** : rien à faire, tu es chez toi.

## Étape 2 — Git

```bash
# macOS
brew install git
# Ubuntu / WSL
sudo apt update && sudo apt install -y git

git config --global user.name "Prénom Nom"
git config --global user.email "ton-email@exemple.com"
git config --global init.defaultBranch main
git config --global pull.rebase true
git config --list --global
```

> [!TIP]
> Utilise l'adresse *noreply* que GitHub fournit (Settings → Emails) pour ne pas exposer ton e-mail dans l'historique public.

## Étape 3 — L'éditeur

Installe [VS Code](https://code.visualstudio.com/) puis ces extensions : **YAML** (Red Hat), **Docker**, **Remote - SSH**, **HashiCorp Terraform**, **ShellCheck**. Sous Windows, ajoute **WSL** et ouvre tes dossiers avec `code .` depuis le terminal Ubuntu.

## Étape 4 — Clé SSH

```bash
ssh-keygen -t ed25519 -C "laptop-$(date +%Y)"
# Accepte le chemin par défaut, et MET UNE PASSPHRASE.
ls -l ~/.ssh/
cat ~/.ssh/id_ed25519.pub
```

Pour ne pas retaper la passphrase à chaque fois, charge la clé dans l'agent :

```bash
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/id_ed25519      # macOS : ssh-add --apple-use-keychain ~/.ssh/id_ed25519
```

Copie le contenu du `.pub` dans GitHub → *Settings → SSH and GPG keys → New SSH key*, puis teste :

```bash
ssh -T git@github.com
# Hi <ton-pseudo>! You've successfully authenticated...
```

> [!CAUTION]
> Ne copie **jamais** le fichier sans `.pub`. S'il fuit, supprime la clé sur GitHub immédiatement et régénère-en une.

## Étape 5 — Ton dépôt de travail

Crée sur GitHub un dépôt public `devops-journey`. Il va recevoir tes notes, scripts et preuves de labs.

```bash
mkdir -p ~/code && cd ~/code
git clone git@github.com:<ton-pseudo>/devops-journey.git
cd devops-journey
echo "# DevOps journey" > README.md
echo "Démarré le $(date +%F). Objectif : ingénieur DevOps." >> README.md
git add README.md
git commit -m "docs: start my DevOps journey"
git push
```

## Vérification

Tu as terminé si les trois commandes suivantes répondent sans erreur :

```bash
git --version
ssh -T git@github.com
git -C ~/code/devops-journey log --oneline -1
```

<details>
<summary>Dépannage : « Permission denied (publickey) »</summary>

1. Vérifie que l'agent a bien chargé la clé : `ssh-add -l`.
2. Vérifie que tu as collé la clé **publique** sur GitHub.
3. Lance `ssh -vT git@github.com` : la sortie détaillée indique quelles clés sont proposées.
4. Si le dépôt a été cloné en HTTPS, passe en SSH : `git remote set-url origin git@github.com:<pseudo>/devops-journey.git`.

</details>

## Pour aller plus loin

- Ajoute un fichier `~/.ssh/config` avec un alias `Host github.com`.
- Signe tes commits avec ta clé SSH (`git config --global gpg.format ssh`). On y revient dans la piste Git.
