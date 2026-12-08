---
title: "Dotfiles et productivité : un terminal qui travaille pour toi"
description: "Versionner sa configuration dans un dépôt dotfiles, écrire des alias et fonctions utiles, choisir zsh ou Bash avec Starship, et adopter tmux, fzf, ripgrep et direnv au quotidien."
track: bash
order: 10
kind: lesson
level: avance
duration: 40
objectives:
  - "Organiser et versionner ses dotfiles avec un script d'installation idempotent"
  - "Configurer un prompt informatif (Starship) et un historique de shell efficace"
  - "Utiliser tmux pour des sessions persistantes sur un serveur distant"
  - "Accélérer recherche et navigation avec fzf, ripgrep et direnv"
prerequisites:
  - "bash/05-scripts-robustes"
sources:
  - title: "Parcours Linux (environnement de travail)"
    url: "https://www.stephane-robert.info/docs/admin-serveurs/linux/parcours/"
    author: "Stéphane Robert"
  - title: "Starship — documentation"
    url: "https://starship.rs/fr-FR/guide/"
  - title: "fzf — dépôt officiel"
    url: "https://github.com/junegunn/fzf"
  - title: "tmux — wiki officiel"
    url: "https://github.com/tmux/tmux/wiki"
  - title: "direnv — documentation"
    url: "https://direnv.net/"
videos:
  - title: "tmux pour les débutants (recherche)"
    url: "https://www.youtube.com/results?search_query=tmux+tutoriel+fran%C3%A7ais"
    lang: fr
  - title: "Dotfiles management tutorial (search)"
    url: "https://www.youtube.com/results?search_query=dotfiles+git+stow+tutorial"
    lang: en
  - title: "fzf fuzzy finder workflow (search)"
    url: "https://www.youtube.com/results?search_query=fzf+fuzzy+finder+terminal+workflow"
    lang: en
quiz:
  - q: "Pourquoi un alias ne fonctionne-t-il pas dans un script lancé avec `./script.sh` ?"
    options: ["Les alias sont réservés à zsh", "Les shells non interactifs ne chargent pas ~/.bashrc et n'étendent pas les alias par défaut", "Il faut redémarrer la machine", "Les alias ne marchent qu'avec sudo"]
    answer: 1
    explain: "Un script s'exécute dans un shell non interactif qui ne lit pas .bashrc, et Bash n'y développe pas les alias. Un script doit appeler les vraies commandes ou définir ses propres fonctions."
  - q: "Quel est l'intérêt principal de tmux sur un serveur distant ?"
    options: ["Colorer le terminal", "La session continue de tourner si la connexion SSH coupe ; on s'y rattache ensuite", "Chiffrer la connexion", "Remplacer SSH"]
    answer: 1
    explain: "Les processus tournent dans le serveur tmux, pas dans ta session SSH. Après une coupure, `tmux attach` te remet exactement où tu en étais."
  - q: "Que fait direnv quand tu entres dans un dossier contenant un `.envrc` autorisé ?"
    options: ["Il exécute le Makefile", "Il charge les variables d'environnement définies, et les décharge quand tu sors du dossier", "Il crée un virtualenv Python automatiquement", "Il commit le dossier"]
    answer: 1
    explain: "direnv modifie l'environnement du shell courant à l'entrée et le restaure à la sortie. Chaque .envrc doit être autorisé explicitement avec `direnv allow`."
  - q: "Que ne faut-il JAMAIS mettre dans un dépôt dotfiles public ?"
    options: ["Le fichier .tmux.conf", "Des alias Git", "Des jetons, mots de passe ou clés privées", "La configuration de Starship"]
    answer: 2
    explain: "Un dépôt public est lu par des robots qui cherchent les secrets en continu. Garde les secrets dans un fichier local non versionné (~/.secrets, ~/.bashrc.local) ou dans un gestionnaire de mots de passe."
---

## Le problème de départ

Tu tapes `kubectl get pods -n monitoring` quarante fois par jour, tu cherches une commande d'il y a trois jours en appuyant sur la flèche du haut, et chaque nouvelle VM ou nouveau poste te coûte une heure de configuration. Ton terminal est ton outil principal : le régler une bonne fois et **versionner ce réglage** fait gagner des heures chaque semaine.

## Le dépôt dotfiles

Les *dotfiles* sont les fichiers de configuration cachés de ton dossier personnel : `.bashrc`, `.zshrc`, `.gitconfig`, `.tmux.conf`, `.config/starship.toml`… Les mettre dans un dépôt Git apporte historique, synchronisation entre machines et installation en une commande.

```text
dotfiles/
├── install.sh
├── bash/.bashrc
├── zsh/.zshrc
├── git/.gitconfig
├── tmux/.tmux.conf
├── starship/.config/starship.toml
└── shell/aliases.sh          # commun à bash et zsh
```

Deux approches courantes pour poser les fichiers :

| Méthode | Principe | Avantage |
|---|---|---|
| Liens symboliques maison | `ln -sfn ~/dotfiles/bash/.bashrc ~/.bashrc` | aucune dépendance |
| GNU Stow | `stow bash git tmux` crée les liens depuis chaque dossier | propre, réversible (`stow -D`) |
| chezmoi | copie avec templates et secrets chiffrés | multi-machines hétérogènes |

Un `install.sh` idempotent suffit pour commencer :

```bash
#!/usr/bin/env bash
set -euo pipefail
DOT="$(cd "$(dirname "$0")" && pwd)"

link() {
  local src="$DOT/$1" dst="$HOME/$2"
  mkdir -p "$(dirname "$dst")"
  if [[ -e "$dst" && ! -L "$dst" ]]; then
    mv "$dst" "$dst.bak.$(date +%s)"       # sauvegarde un fichier existant non lié
  fi
  ln -sfn "$src" "$dst"
  echo "lien : $dst -> $src"
}

link bash/.bashrc            .bashrc
link git/.gitconfig          .gitconfig
link tmux/.tmux.conf         .tmux.conf
link starship/.config/starship.toml .config/starship.toml
```

> [!CAUTION]
> Ne versionne **aucun secret** : pas de jeton dans `.bashrc`, pas de `.aws/credentials`, pas de clé SSH privée. Termine ton `.bashrc` par `[[ -f ~/.bashrc.local ]] && source ~/.bashrc.local` et mets les réglages propres à une machine dans ce fichier non versionné.

## Alias et fonctions qui servent vraiment

```bash
# shell/aliases.sh
alias ll='ls -alh'
alias ..='cd ..'
alias gs='git status -sb'
alias gl='git log --oneline --graph --decorate -20'
alias k='kubectl'
alias dps='docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"'
alias ports='ss -tulpn'
alias myip='curl -fsS https://ifconfig.me; echo'

# Une fonction quand il faut des arguments au milieu
mkcd() { mkdir -p -- "$1" && cd -- "$1"; }
extract() {
  case "$1" in
    *.tar.gz|*.tgz) tar -xzf "$1" ;;
    *.tar.xz)       tar -xJf "$1" ;;
    *.zip)          unzip "$1" ;;
    *.gz)           gunzip "$1" ;;
    *) echo "format inconnu : $1" >&2; return 1 ;;
  esac
}
# Décoder un JWT sans l'envoyer sur un site web
jwt() {
  local p
  p=$(cut -d. -f2 <<< "$1" | tr '_-' '/+')
  while (( ${#p} % 4 )); do p+="="; done      # base64url n'a pas de padding
  base64 -d <<< "$p" | jq .
}
```

Règle : un alias pour un raccourci fixe, une fonction dès qu'il y a de la logique. Et un **vrai script** dans `~/.local/bin` dès que d'autres outils doivent pouvoir l'appeler.

## Un historique qui se souvient

L'historique est ta mémoire. Par défaut, Bash en garde peu et écrase celui des autres terminaux :

```bash
# ~/.bashrc
HISTSIZE=100000
HISTFILESIZE=200000
HISTCONTROL=ignoreboth:erasedups     # ignore doublons et commandes précédées d'un espace
HISTTIMEFORMAT='%F %T '
shopt -s histappend                  # ajoute au lieu d'écraser
PROMPT_COMMAND="history -a${PROMPT_COMMAND:+; $PROMPT_COMMAND}"   # écrit après chaque commande
```

Avec `ignoreboth`, une commande précédée d'un espace n'est pas enregistrée : pratique pour une commande contenant un secret. `Ctrl+R` lance la recherche inverse, que fzf rend bien plus confortable.

## zsh ou Bash, et un prompt utile

**Bash** est partout, c'est le shell des scripts et des serveurs. **zsh** est le shell par défaut de macOS, avec une meilleure complétion et des plugins. Le choix pour ton shell interactif importe peu ; tes **scripts**, eux, restent en Bash. Oh My Zsh est un framework populaire pour zsh, mais il peut ralentir le démarrage : n'active que les plugins dont tu te sers (`git`, `kubectl`, `docker`).

**Starship** est un prompt rapide qui marche avec Bash, zsh et fish. Il affiche le contexte utile : branche Git et état, contexte Kubernetes, version de Python ou Terraform, code de retour et durée de la dernière commande.

```bash
curl -sS https://starship.rs/install.sh | sh       # ou : brew install starship
echo 'eval "$(starship init bash)"' >> ~/.bashrc  # zsh : starship init zsh dans ~/.zshrc
```

```toml
# ~/.config/starship.toml
add_newline = false

[kubernetes]
disabled = false
format = '[⎈ $context/$namespace]($style) '

[cmd_duration]
min_time = 2000

[aws]
disabled = true
```

> [!TIP]
> Afficher le contexte Kubernetes dans le prompt évite l'erreur classique : appliquer en production un manifeste destiné à la préproduction.

## tmux : des sessions qui survivent

tmux multiplexe le terminal : plusieurs fenêtres et panneaux dans une seule connexion, et surtout des **sessions persistantes**. Lance une migration longue sur un serveur, la connexion SSH coupe : la migration continue.

```bash
sudo apt install -y tmux
tmux new -s deploy          # nouvelle session nommée
# ... travail ...  puis Ctrl+b d pour se détacher
tmux ls                     # lister les sessions
tmux attach -t deploy       # se rattacher
```

| Raccourci (préfixe `Ctrl+b`) | Action |
|---|---|
| `c` / `n` / `p` | nouvelle fenêtre / suivante / précédente |
| `%` / `"` | couper verticalement / horizontalement |
| flèches | changer de panneau |
| `z` | zoomer un panneau |
| `[` | mode défilement et copie (`q` pour sortir) |
| `d` | se détacher |

```text
# ~/.tmux.conf
set -g mouse on
set -g history-limit 50000
set -g base-index 1
setw -g pane-base-index 1
bind r source-file ~/.tmux.conf \; display "config rechargée"
bind | split-window -h -c "#{pane_current_path}"
bind - split-window -v -c "#{pane_current_path}"
```

Astuce : `setw synchronize-panes on` envoie la même frappe dans tous les panneaux, utile pour taper une commande sur plusieurs serveurs à la fois (avec prudence).

## fzf et ripgrep : trouver en une seconde

**fzf** est un filtre flou interactif : il lit des lignes et te laisse choisir en tapant quelques lettres.

```bash
sudo apt install -y fzf ripgrep    # macOS : brew install fzf ripgrep
```

Une fois ses raccourcis activés (voir la doc de ta version : `eval "$(fzf --bash)"` sur les versions récentes, ou les fichiers `key-bindings` fournis par le paquet sur les plus anciennes) :

- `Ctrl+R` : recherche floue dans l'historique ;
- `Ctrl+T` : insère un chemin de fichier ;
- `Alt+C` : `cd` dans un sous-dossier.

Et il se combine avec tout :

```bash
kubectl get pods -o name | fzf | xargs kubectl logs -f        # choisir un pod
git branch --format='%(refname:short)' | fzf | xargs git switch
ssh "$(grep -E '^Host ' ~/.ssh/config | awk '{print $2}' | fzf)"
```

**ripgrep** (`rg`) est un `grep -r` beaucoup plus rapide qui respecte `.gitignore` et ignore les binaires :

```bash
rg 'DATABASE_URL'                  # récursif par défaut
rg -t yaml 'image:'                # seulement les fichiers YAML
rg -l 'TODO' --glob '!vendor/*'    # noms de fichiers, en excluant vendor
rg -n -C2 'timeout' /etc/nginx     # numéros de ligne et contexte
```

Sur Debian/Ubuntu, le binaire de `fd-find` s'appelle `fdfind` ; `batcat` pour `bat`. Un alias règle la question.

## direnv : l'environnement par projet

direnv charge automatiquement des variables quand tu entres dans un dossier et les retire quand tu en sors :

```bash
sudo apt install -y direnv
echo 'eval "$(direnv hook bash)"' >> ~/.bashrc     # zsh : direnv hook zsh
cd ~/code/relay
cat > .envrc <<'EOF'
export APP_VERSION=dev
export DATABASE_URL=postgresql://relay:relay@localhost:5432/relay
export KUBECONFIG="$PWD/.kube/config"
PATH_add bin
EOF
direnv allow          # obligatoire : direnv refuse un .envrc non approuvé
echo "$DATABASE_URL"
cd .. && echo "${DATABASE_URL:-vide}"   # vide : déchargé
```

Ajoute `.envrc` au `.gitignore` s'il contient des valeurs sensibles, et fournis un `.envrc.example` versionné.

## À retenir

- Un dépôt `dotfiles` + un `install.sh` idempotent ; les secrets dans un fichier local non versionné.
- Alias pour les raccourcis, fonctions pour la logique, scripts dans `~/.local/bin` pour le reste.
- Historique long, partagé et horodaté ; `Ctrl+R` avec fzf.
- tmux pour tout travail long sur un serveur distant.
- ripgrep pour chercher, fzf pour choisir, direnv pour l'environnement par projet, Starship pour le contexte.
