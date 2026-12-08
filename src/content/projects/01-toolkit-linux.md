---
title: "Boîte à outils sysadmin"
description: "Tes dotfiles et trois scripts Bash d'exploitation (sauvegarde, inventaire, healthcheck), testés avec bats et validés par ShellCheck dans une CI GitHub Actions."
order: 1
level: fondamental
duration: "1 à 2 semaines"
repo: "sysadmin-toolkit"
tracks: ["linux", "bash", "git"]
stack: ["Bash", "bats-core", "ShellCheck", "shfmt", "GitHub Actions", "pre-commit", "systemd", "rsync"]
deliverables:
  - "Un dépôt sysadmin-toolkit avec dotfiles/ (bash, git, ssh/config d'exemple, tmux ou vim) et un script install.sh idempotent"
  - "bin/backup.sh : sauvegarde rsync avec rotation et code de sortie significatif"
  - "bin/inventory.sh : inventaire machine (OS, CPU, RAM, disques, services) en texte ou JSON"
  - "bin/healthcheck.sh : vérification HTTP, disque et services, sortie lisible et code de sortie 0/1/2"
  - "Tests bats dans tests/ et un workflow CI ShellCheck + shfmt + bats"
  - "Un README avec démonstration (GIF ou asciinema) et une unité systemd timer d'exemple pour la sauvegarde"
acceptance:
  - "shellcheck bin/*.sh install.sh ne remonte aucun avertissement"
  - "bats tests/ passe en local et dans la CI, avec au moins 12 tests au total"
  - "Relancer install.sh deux fois de suite ne modifie rien la seconde fois (idempotence) et ne détruit aucun fichier existant sans sauvegarde"
  - "Chaque script affiche une aide avec -h, utilise set -euo pipefail et renvoie un code non nul en cas d'échec"
  - "inventory.sh --json produit un JSON valide (vérifié par jq dans un test)"
  - "Le badge CI du README est vert sur main et l'historique utilise des Conventional Commits"
stretch:
  - "Publier les scripts sous forme de paquet .deb construit en CI"
  - "Ajouter un mode --dry-run à backup.sh et le tester"
  - "Envoyer le résultat du healthcheck vers un webhook (Discord, Slack, ntfy)"
  - "Faire tourner les tests sur Ubuntu et Rocky Linux via une matrice CI dans des conteneurs"
---

## Contexte

Tu rejoins une petite équipe d'exploitation qui gère une vingtaine de serveurs Linux pour une PME lyonnaise. Chacun a ses propres scripts copiés-collés dans son `$HOME`, aucun n'est testé, et la sauvegarde du serveur de fichiers repose sur un script que personne n'ose modifier. Ton responsable te demande de poser les bases : une boîte à outils commune, versionnée, testée, que n'importe qui peut installer sur un poste ou un serveur en une commande.

C'est le premier projet de ton portfolio. Il est modeste, mais il montre exactement ce qu'un recruteur veut voir chez un junior : du shell propre, des tests et une CI.

## Ce que tu vas construire

```text
sysadmin-toolkit/
├── dotfiles/               .bashrc, .gitconfig, .tmux.conf, ssh_config.example
├── install.sh              liens symboliques idempotents (+ sauvegarde de l'existant)
├── bin/
│   ├── backup.sh           rsync → /srv/backup/<date>, rotation N jours
│   ├── inventory.sh        texte ou --json
│   └── healthcheck.sh      HTTP + disque + services → code 0/1/2
├── systemd/
│   ├── backup.service
│   └── backup.timer
├── tests/                  *.bats
├── .pre-commit-config.yaml shellcheck + shfmt
└── .github/workflows/ci.yml

  git push ──▶ GitHub Actions ──▶ shellcheck ──▶ shfmt -d ──▶ bats ──▶ badge vert
```

## Étapes guidées

1. **Prendre ses marques sur Linux.** Si les permissions, les processus et la navigation ne sont pas encore fluides, refais [/parcours/linux/02-lab-premiers-pas/](/parcours/linux/02-lab-premiers-pas/). Crée le dépôt `sysadmin-toolkit`, avec une branche `main` protégée.
2. **Dotfiles et installation.** Suis [/parcours/bash/10-dotfiles-productivite/](/parcours/bash/10-dotfiles-productivite/). Écris `install.sh` : pour chaque fichier, s'il existe et n'est pas déjà le bon lien, le renommer en `.bak-<date>` puis créer le lien. Teste-le deux fois de suite.
3. **Script de sauvegarde.** Pars de [/parcours/bash/06-lab-script-backup/](/parcours/bash/06-lab-script-backup/). Ajoute des options (`-s source`, `-d destination`, `-k jours`), un verrou (`flock`) pour éviter deux exécutions simultanées et des logs horodatés.
4. **Inventaire.** Pars de [/parcours/bash/09-lab-cli-inventaire/](/parcours/bash/09-lab-cli-inventaire/). Produis une sortie texte et une sortie `--json` construite avec `jq -n` plutôt qu'à la main.
5. **Healthcheck et timer systemd.** `healthcheck.sh` vérifie une URL (`curl -fsS --max-time 5`), l'espace disque et une liste de services. Code 0 si tout va bien, 1 en avertissement, 2 en critique. Écris l'unité `backup.service` et son `backup.timer` en t'appuyant sur [/parcours/linux/10-lab-service-systemd/](/parcours/linux/10-lab-service-systemd/).
6. **Tests bats.** Installe `bats-core`, écris au moins quatre tests par script : aide, option invalide, cas nominal dans un répertoire temporaire (`mktemp -d`), cas d'échec.
7. **Hooks et CI.** Ajoute `pre-commit` avec ShellCheck et shfmt, comme dans [/parcours/git/10-hooks-precommit-signature/](/parcours/git/10-hooks-precommit-signature/). Puis un workflow GitHub Actions qui installe les outils et lance les trois vérifications sur chaque push et pull request.
8. **Finitions.** README, démonstration enregistrée, badge CI, tag `v1.0.0`.

## Critères d'évaluation

| Critère | Attendu |
|---|---|
| Qualité du shell | `set -euo pipefail`, variables quotées, fonctions, `trap` de nettoyage, zéro avertissement ShellCheck |
| Tests | Cas nominaux et cas d'erreur, exécution isolée dans des répertoires temporaires |
| Idempotence | `install.sh` et `backup.sh` relançables sans effet de bord |
| CI | Déclenchée sur push et PR, échoue réellement si un test casse |
| Documentation | Installation en une commande, exemple de sortie de chaque script |
| Historique Git | Petits commits explicites, au moins deux PR fusionnées |

## Présenter ton projet

- **README** : une phrase de présentation, la commande d'installation, un tableau « script / rôle / exemple », la section tests, les limites connues (par exemple : `backup.sh` ne gère pas encore les sauvegardes distantes chiffrées).
- **Démo** : enregistre `inventory.sh` puis `healthcheck.sh` avec asciinema ou en GIF (vhs, peek) et intègre-la en haut du README.
- **En entretien** : raconte un bug que les tests ont attrapé, explique pourquoi `set -o pipefail` compte, et comment tu as rendu `install.sh` idempotent. Ces détails prouvent que tu as réellement écrit le code.

## Pour aller plus loin

- Une matrice CI qui teste sur plusieurs distributions dans des conteneurs.
- Un paquet `.deb` construit et attaché automatiquement à chaque release.
- Réécrire `inventory.sh` en Python avec des tests pytest, et comparer les deux approches dans un ADR.
